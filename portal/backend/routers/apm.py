"""APM: service catalogue with RED metrics (rate, errors, duration) from server spans."""
from fastapi import APIRouter, HTTPException, Query
from db import ro_rows

router = APIRouter()

# Prometheus scrapes and health probes are server spans but not user traffic. Some
# instrumentations name them just "GET", so check the HTTP target too.
NOT_PROBE = ("SpanName NOT LIKE '%/metrics%' AND SpanName NOT LIKE '%/health%' "
             "AND SpanAttributes['http.target'] NOT LIKE '/metrics%' "
             "AND SpanAttributes['http.target'] NOT LIKE '/health%'")
TRAFFIC = f"SpanKind = 'SPAN_KIND_SERVER' AND {NOT_PROBE}"


def step_seconds(minutes: int, points: int = 60) -> int:
    return max(60, (minutes * 60) // points // 60 * 60)


def requests_rollup(window: str, extra: str = "", req_filter: str = "") -> str:
    """One row per (trace, service) that served a request.

    A request has failed when any span of that service in the same trace errored:
    many services record failures on internal or client spans while the server
    span itself stays OK.
    """
    served = f"{TRAFFIC} {req_filter}"
    return f"""
        SELECT TraceId, ServiceName, minIf(Timestamp, {served}) AS ts, countIf({served}) AS req,
               max(StatusCode = 'STATUS_CODE_ERROR') AS err, maxIf(Duration, {served}) AS dur
        FROM otel.otel_traces
        WHERE {window} {extra}
        GROUP BY TraceId, ServiceName
        HAVING req > 0"""


def counter_rate_sql(table: str, where: str, label: str = "") -> str:
    """Per-second rate of cumulative counters: last value per series per bucket, differenced
    against the previous bucket, summed across series. Resets count the new value.
    With `label`, also returns an `svc` column grouped by that expression."""
    lab, sel = (", svc", f", {label} AS svc") if label else ("", "")
    return f"""
        SELECT toString(b) AS ts{lab}, sum(if(d < 0, v, d)) / {{s:UInt32}} AS value FROM (
            SELECT b{lab}, v, v - lagInFrame(v, 1, v) OVER (PARTITION BY sid ORDER BY b) AS d FROM (
                SELECT toStartOfInterval(TimeUnix, INTERVAL {{s:UInt32}} SECOND) AS b{sel},
                       cityHash64(Attributes, ResourceAttributes) AS sid, max(Value) AS v
                FROM otel.{table} WHERE {where}
                GROUP BY b{lab}, sid))
        GROUP BY b{lab} ORDER BY b"""


@router.get("/services")
def list_services(minutes: int = Query(60, ge=5, le=10080)):
    """Every service seen in traces, with throughput, error rate, and latency percentiles."""
    window = "Timestamp >= now() - INTERVAL {m:UInt32} MINUTE"
    params = {"m": minutes, "s": step_seconds(minutes, 30)}
    rows = ro_rows("""
        SELECT ServiceName AS service, count() AS spans, uniqExact(SpanName) AS operations,
               toString(max(Timestamp)) AS last_seen
        FROM otel.otel_traces WHERE Timestamp >= now() - INTERVAL {m:UInt32} MINUTE
        GROUP BY service""", params)
    red = {r["service"]: r for r in ro_rows(f"""
        SELECT ServiceName AS service, sum(req) AS requests, sumIf(req, err) AS errors,
               quantile(0.5)(dur) / 1e6 AS p50_ms, quantile(0.95)(dur) / 1e6 AS p95_ms,
               quantile(0.99)(dur) / 1e6 AS p99_ms
        FROM ({requests_rollup(window)}) GROUP BY service""", params)}
    spark = ro_rows(f"""
        SELECT ServiceName AS service, toString(toStartOfInterval(ts, INTERVAL {{s:UInt32}} SECOND)) AS bucket,
               sum(req) AS requests, sumIf(req, err) AS errors
        FROM ({requests_rollup(window)}) GROUP BY service, bucket ORDER BY bucket""", params)
    series: dict[str, list] = {}
    for p in spark:
        series.setdefault(p["service"], []).append({"ts": p["bucket"], "requests": p["requests"], "errors": p["errors"]})
    for r in rows:
        r.update(red.get(r["service"], {"requests": 0, "errors": 0, "p50_ms": None, "p95_ms": None, "p99_ms": None}))
        req = r["requests"] or 0
        r["error_rate"] = round(r["errors"] / req * 100, 2) if req else 0.0
        r["rpm"] = round(req / minutes, 2)
        for k in ("p50_ms", "p95_ms", "p99_ms"):
            r[k] = round(float(r[k]), 2) if r[k] is not None and r[k] == r[k] else None
        r["status"] = "critical" if r["error_rate"] >= 10 else "warning" if r["error_rate"] >= 2 else "ok"
        r["sparkline"] = series.get(r["service"], [])
    rows.sort(key=lambda r: -r["requests"])
    return {"minutes": minutes, "services": rows}


@router.get("/services/{service}")
def service_detail(service: str, minutes: int = Query(60, ge=5, le=10080)):
    """Timeseries, operations, dependencies, and recent errors for one service."""
    params = {"svc": service, "m": minutes, "s": step_seconds(minutes)}
    window = "Timestamp >= now() - INTERVAL {m:UInt32} MINUTE"
    timeline = ro_rows(f"""
        SELECT toString(toStartOfInterval(ts, INTERVAL {{s:UInt32}} SECOND)) AS bucket, sum(req) AS requests,
               sumIf(req, err) AS errors, quantile(0.95)(dur) / 1e6 AS p95_ms, quantile(0.5)(dur) / 1e6 AS p50_ms
        FROM ({requests_rollup(window, "AND ServiceName = {svc:String}")})
        GROUP BY bucket ORDER BY bucket
    """, params)
    if not timeline and not ro_rows("""SELECT 1 FROM otel.otel_traces WHERE ServiceName = {svc:String}
            AND Timestamp >= now() - INTERVAL {m:UInt32} MINUTE LIMIT 1""", params):
        raise HTTPException(404, f"No spans for service '{service}' in the last {minutes} minutes")
    operations = ro_rows("""
        SELECT SpanName AS operation, SpanKind AS kind, count() AS calls,
               countIf(StatusCode = 'STATUS_CODE_ERROR') AS errors,
               round(quantile(0.5)(Duration) / 1e6, 2) AS p50_ms,
               round(quantile(0.95)(Duration) / 1e6, 2) AS p95_ms,
               round(quantile(0.99)(Duration) / 1e6, 2) AS p99_ms
        FROM otel.otel_traces
        WHERE ServiceName = {svc:String} AND Timestamp >= now() - INTERVAL {m:UInt32} MINUTE
        GROUP BY operation, kind ORDER BY calls DESC LIMIT 50
    """, params)
    for op in operations:
        op["error_rate"] = round(op["errors"] / op["calls"] * 100, 2) if op["calls"] else 0.0
    # Cross-service edges touching this service, via parent span lookups.
    deps = ro_rows("""
        SELECT parent.ServiceName AS source, child.ServiceName AS target, count() AS calls,
               countIf(child.StatusCode = 'STATUS_CODE_ERROR') AS errors,
               round(avg(child.Duration) / 1e6, 2) AS avg_ms
        FROM (SELECT TraceId, SpanId, ParentSpanId, ServiceName, StatusCode, Duration FROM otel.otel_traces
              WHERE Timestamp >= now() - INTERVAL {m:UInt32} MINUTE AND ParentSpanId != '') AS child
        INNER JOIN (SELECT TraceId, SpanId, ServiceName FROM otel.otel_traces
              WHERE Timestamp >= now() - INTERVAL {m:UInt32} MINUTE) AS parent
          ON child.TraceId = parent.TraceId AND child.ParentSpanId = parent.SpanId
        WHERE parent.ServiceName != child.ServiceName
          AND (parent.ServiceName = {svc:String} OR child.ServiceName = {svc:String})
        GROUP BY source, target
    """, params)
    errors = ro_rows("""
        SELECT TraceId AS trace_id, SpanName AS operation, StatusMessage AS message,
               round(Duration / 1e6, 2) AS duration_ms, toString(Timestamp) AS ts
        FROM otel.otel_traces
        WHERE ServiceName = {svc:String} AND Timestamp >= now() - INTERVAL {m:UInt32} MINUTE
          AND StatusCode = 'STATUS_CODE_ERROR'
        ORDER BY Timestamp DESC LIMIT 20
    """, params)
    for t in timeline:
        t["ts"] = t.pop("bucket")
        t["p95_ms"] = round(float(t["p95_ms"]), 2)
        t["p50_ms"] = round(float(t["p50_ms"]), 2)
    return {"service": service, "minutes": minutes, "timeline": timeline,
            "operations": operations, "dependencies": deps, "recent_errors": errors}
