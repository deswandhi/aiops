"""Unified explorers for logs, traces, and metrics, with sensitive data masking."""
from fastapi import APIRouter, HTTPException, Query
from config import get_settings
from db import ro_rows
from masking import mask, mask_map
from routers.apm import NOT_PROBE, counter_rate_sql, step_seconds

router = APIRouter()

METRIC_TABLES = {"sum": "otel_metrics_sum", "gauge": "otel_metrics_gauge", "histogram": "otel_metrics_histogram"}


def _mask(text: str) -> str:
    return mask(text) if get_settings().mask_sensitive_data else text


def _mask_map(values: dict) -> dict:
    return mask_map(values) if get_settings().mask_sensitive_data else dict(values or {})


# ─────────────────────────────────────────────────────────────
# LOGS
# ─────────────────────────────────────────────────────────────
def _log_filters(service: str, severity: str, q: str, trace_id: str) -> tuple[str, dict]:
    clauses, params = ["Timestamp >= now() - INTERVAL {m:UInt32} MINUTE"], {}
    if service:
        clauses.append("ServiceName = {svc:String}"); params["svc"] = service
    if severity:
        clauses.append("upper(SeverityText) IN {sev:Array(String)}")
        params["sev"] = [s.strip().upper() for s in severity.split(",") if s.strip()]
    if q:
        clauses.append("positionCaseInsensitive(Body, {q:String}) > 0"); params["q"] = q
    if trace_id:
        clauses.append("TraceId = {tid:String}"); params["tid"] = trace_id
    return " AND ".join(clauses), params


@router.get("/logs")
def search_logs(minutes: int = Query(60, ge=1, le=10080), service: str = "", severity: str = "",
                q: str = Query("", max_length=500), trace_id: str = "", limit: int = Query(200, ge=1, le=1000)):
    """Search logs with facets and a volume histogram. Bodies are masked."""
    where, params = _log_filters(service, severity, q, trace_id)
    params.update({"m": minutes, "lim": limit, "s": step_seconds(minutes)})
    logs = ro_rows(f"""
        SELECT toString(Timestamp) AS ts, SeverityText AS severity, ServiceName AS service,
               Body AS body, TraceId AS trace_id, SpanId AS span_id, LogAttributes AS attributes
        FROM otel.otel_logs WHERE {where}
        ORDER BY Timestamp DESC LIMIT {{lim:UInt32}}
    """, params)
    for row in logs:
        row["body"] = _mask(row["body"])
        row["attributes"] = _mask_map(row["attributes"])
    histogram = ro_rows(f"""
        SELECT toString(toStartOfInterval(Timestamp, INTERVAL {{s:UInt32}} SECOND)) AS ts,
               countIf(upper(SeverityText) IN ('ERROR', 'FATAL', 'CRITICAL')) AS errors,
               countIf(upper(SeverityText) IN ('WARN', 'WARNING')) AS warnings,
               count() AS total
        FROM otel.otel_logs WHERE {where} GROUP BY ts ORDER BY ts
    """, params)
    facets = ro_rows(f"""
        SELECT ServiceName AS service, upper(SeverityText) AS severity, count() AS count
        FROM otel.otel_logs WHERE {where} GROUP BY service, severity ORDER BY count DESC
    """, params)
    return {"logs": logs, "histogram": histogram, "facets": facets,
            "total": sum(f["count"] for f in facets), "masked": get_settings().mask_sensitive_data}


# ─────────────────────────────────────────────────────────────
# TRACES
# ─────────────────────────────────────────────────────────────
@router.get("/traces")
def search_traces(minutes: int = Query(60, ge=1, le=10080), service: str = "", status: str = "",
                  operation: str = Query("", max_length=300), min_ms: float = Query(0, ge=0),
                  limit: int = Query(100, ge=1, le=500)):
    """Find root spans (one row per trace) by service, status, operation, and duration."""
    clauses = ["Timestamp >= now() - INTERVAL {m:UInt32} MINUTE", "ParentSpanId = ''", NOT_PROBE]
    params: dict = {"m": minutes, "lim": limit}
    if service:
        clauses.append("ServiceName = {svc:String}"); params["svc"] = service
    # A trace is failed when any of its spans errored, not only the root.
    failed = ("TraceId IN (SELECT TraceId FROM otel.otel_traces WHERE StatusCode = 'STATUS_CODE_ERROR' "
              "AND Timestamp >= now() - INTERVAL {m:UInt32} MINUTE - INTERVAL 5 MINUTE)")
    if status == "error":
        clauses.append(failed)
    elif status == "ok":
        clauses.append("NOT " + failed)
    if operation:
        clauses.append("positionCaseInsensitive(SpanName, {op:String}) > 0"); params["op"] = operation
    if min_ms:
        clauses.append("Duration >= {min_ns:UInt64}"); params["min_ns"] = int(min_ms * 1e6)
    where = " AND ".join(clauses)
    traces = ro_rows(f"""
        SELECT TraceId AS trace_id, ServiceName AS service, SpanName AS operation,
               round(Duration / 1e6, 2) AS duration_ms,
               toString(Timestamp) AS ts
        FROM otel.otel_traces WHERE {where}
        ORDER BY Timestamp DESC LIMIT {{lim:UInt32}}
    """, params)
    if traces:
        counts = ro_rows("""
            SELECT TraceId AS trace_id, count() AS spans, uniqExact(ServiceName) AS services,
                   countIf(StatusCode = 'STATUS_CODE_ERROR') AS error_spans
            FROM otel.otel_traces
            WHERE Timestamp >= now() - INTERVAL {m:UInt32} MINUTE - INTERVAL 5 MINUTE
              AND TraceId IN {ids:Array(String)}
            GROUP BY trace_id
        """, {"m": minutes, "ids": [t["trace_id"] for t in traces]})
        by_id = {c["trace_id"]: c for c in counts}
        for t in traces:
            t.update({k: by_id.get(t["trace_id"], {}).get(k, 0) for k in ("spans", "services", "error_spans")})
            t["error"] = t["error_spans"] > 0
    return {"traces": traces}


@router.get("/traces/{trace_id}")
def trace_detail(trace_id: str):
    """All spans of a trace (for a waterfall view) plus the logs emitted inside it."""
    spans = ro_rows("""
        SELECT SpanId AS span_id, ParentSpanId AS parent_id, ServiceName AS service, SpanName AS name,
               SpanKind AS kind, StatusCode AS status, StatusMessage AS status_message,
               toUnixTimestamp64Nano(Timestamp) AS start_ns, Duration AS duration_ns,
               SpanAttributes AS attributes, Events.Name AS event_names
        FROM otel.otel_traces
        WHERE TraceId = {tid:String} AND Timestamp >= now() - INTERVAL 30 DAY
        ORDER BY Timestamp ASC LIMIT 2000
    """, {"tid": trace_id})
    if not spans:
        raise HTTPException(404, "Trace not found")
    t0 = min(s["start_ns"] for s in spans)
    end = max(s["start_ns"] + s["duration_ns"] for s in spans)
    for s in spans:
        s["offset_ms"] = round((s["start_ns"] - t0) / 1e6, 3)
        s["duration_ms"] = round(s["duration_ns"] / 1e6, 3)
        s["attributes"] = _mask_map(s["attributes"])
        s["status_message"] = _mask(s["status_message"])
        del s["start_ns"], s["duration_ns"]
    logs = ro_rows("""
        SELECT toString(Timestamp) AS ts, SeverityText AS severity, ServiceName AS service,
               Body AS body, SpanId AS span_id
        FROM otel.otel_logs
        WHERE TraceId = {tid:String} AND Timestamp >= now() - INTERVAL 30 DAY
        ORDER BY Timestamp ASC LIMIT 500
    """, {"tid": trace_id})
    for row in logs:
        row["body"] = _mask(row["body"])
    return {"trace_id": trace_id, "duration_ms": round((end - t0) / 1e6, 3),
            "services": sorted({s["service"] for s in spans}), "spans": spans, "logs": logs}


# ─────────────────────────────────────────────────────────────
# METRICS
# ─────────────────────────────────────────────────────────────
@router.get("/metrics/names")
def metric_names(q: str = Query("", max_length=200), minutes: int = Query(60, ge=5, le=10080)):
    """Metric catalogue across sum, gauge, and histogram tables."""
    parts = [f"""SELECT MetricName AS name, '{kind}' AS type, any(MetricDescription) AS description,
                    any(MetricUnit) AS unit, uniqExact(ResourceAttributes['service.name']) AS services
                 FROM otel.{table}
                 WHERE TimeUnix >= now() - INTERVAL {{m:UInt32}} MINUTE
                   AND positionCaseInsensitive(MetricName, {{q:String}}) > 0
                 GROUP BY name""" for kind, table in METRIC_TABLES.items()]
    rows = ro_rows(" UNION ALL ".join(parts) + " ORDER BY name LIMIT 500", {"q": q, "m": minutes})
    return {"metrics": rows}


@router.get("/metrics/series")
def metric_series(name: str, type: str = Query("gauge", pattern="^(sum|gauge|histogram)$"),
                  agg: str = Query("avg", pattern="^(avg|max|min|sum|rate|p95)$"),
                  minutes: int = Query(60, ge=5, le=10080), service: str = "",
                  group_by_service: bool = False):
    """One metric as a timeseries. Counters support `rate` (per-second increase per series)."""
    table = METRIC_TABLES[type]
    params = {"name": name, "m": minutes, "s": step_seconds(minutes), "svc": service}
    svc_filter = "AND ResourceAttributes['service.name'] = {svc:String}" if service else ""
    group = ", svc" if group_by_service else ""
    svc_col = ", ResourceAttributes['service.name'] AS svc" if group_by_service else ""
    if type == "histogram":
        if agg == "p95":
            raise HTTPException(422, "p95 is not available for histogram metrics; use avg, max, min, sum, or rate")
        value = {"avg": "sum(Sum) / nullIf(sum(Count), 0)", "max": "max(Max)", "min": "min(Min)",
                 "sum": "sum(Count)", "rate": "sum(Count) / {s:UInt32}"}[agg]
    elif agg == "rate":
        where = f"MetricName = {{name:String}} AND TimeUnix >= now() - INTERVAL {{m:UInt32}} MINUTE {svc_filter}"
        sql = counter_rate_sql(table, where, "ResourceAttributes['service.name']" if group_by_service else "")
        value = None
    else:
        value = {"avg": "avg(Value)", "max": "max(Value)", "min": "min(Value)", "sum": "sum(Value)",
                 "p95": "quantile(0.95)(Value)"}[agg]
    if value is not None:
        sql = f"""SELECT toStartOfInterval(TimeUnix, INTERVAL {{s:UInt32}} SECOND) AS b, toString(b) AS ts{svc_col}, {value} AS value
                  FROM otel.{table}
                  WHERE MetricName = {{name:String}} AND TimeUnix >= now() - INTERVAL {{m:UInt32}} MINUTE {svc_filter}
                  GROUP BY b{group} ORDER BY b"""
    points = ro_rows(sql, params)
    series: dict[str, list] = {}
    for p in points:
        key = p.get("svc", name) if group_by_service else name
        v = p["value"]
        series.setdefault(key or "unknown", []).append({"ts": p["ts"], "value": None if v is None or v != v else round(float(v), 6)})
    return {"name": name, "type": type, "agg": agg, "step_seconds": params["s"],
            "series": [{"label": k, "points": v} for k, v in series.items()]}
