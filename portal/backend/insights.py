"""AI Insights engine: always-on, unsupervised detection over all telemetry.

Works like the "watchdog" feeds of global AIOps platforms: nobody configures a
threshold. Every scan learns a rolling baseline for each signal (service RED
metrics, error logs, host resources), finds the windows that leave the expected
band, merges them into episodes, groups episodes that overlap in time, and uses
the service call graph to name the most likely origin and the impacted callers.

Episodes are persisted (SQLite) so the feed keeps history, shows ongoing vs.
resolved, and remembers user actions (acknowledge, mute, declare incident).
"""
from __future__ import annotations

import json
import logging
import threading
import time
from dataclasses import dataclass, field

import numpy as np

import store
from db import ro_rows
from routers.apm import NOT_PROBE, requests_rollup

log = logging.getLogger("aiops.insights")

LOOKBACK_HOURS = 24
BUCKET = 120            # seconds per point
BASELINE_POINTS = 45    # rolling baseline: previous 90 minutes
MIN_EPISODE_POINTS = 2  # an anomaly must persist for at least 4 minutes
MERGE_GAP = 2           # flagged points separated by <= 2 normal points are one episode
SCAN_MAX_AGE = 150      # seconds before a feed request triggers a fresh scan

SCHEMA = """
CREATE TABLE IF NOT EXISTS insights (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fingerprint TEXT NOT NULL,
    kind TEXT NOT NULL,
    category TEXT NOT NULL,
    severity TEXT NOT NULL,
    service TEXT NOT NULL DEFAULT '',
    metric TEXT NOT NULL DEFAULT '',
    unit TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    start_ts REAL NOT NULL,
    end_ts REAL NOT NULL,
    ongoing INTEGER NOT NULL DEFAULT 0,
    baseline REAL,
    peak REAL,
    data TEXT NOT NULL DEFAULT '{}',
    state TEXT NOT NULL DEFAULT 'open',
    incident_id INTEGER,
    explanation TEXT NOT NULL DEFAULT '',
    explanation_engine TEXT NOT NULL DEFAULT '',
    detected_at REAL NOT NULL,
    updated_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS insights_fp ON insights(fingerprint, end_ts);
CREATE INDEX IF NOT EXISTS insights_start ON insights(start_ts);
"""

CATEGORY = {
    "error_rate": "Errors", "latency": "Performance", "traffic_spike": "Traffic", "traffic_drop": "Traffic",
    "log_surge": "Logs", "new_log_pattern": "Logs", "host_load": "Infrastructure",
    "host_memory": "Infrastructure", "capacity_forecast": "Forecast",
}

_scan_lock = threading.Lock()
_last_scan = 0.0
_ensured = False


def ensure_schema():
    global _ensured
    if not _ensured:
        with store._lock:
            store._db().executescript(SCHEMA)
        _ensured = True


# ─────────────────────────────────────────────────────────────
# Baseline + episode detection
# ─────────────────────────────────────────────────────────────
@dataclass
class Signal:
    """One time series on a fixed bucket grid; values may be NaN where there is no data."""
    ts: np.ndarray
    values: np.ndarray
    weight: np.ndarray | None = None  # e.g. request count, used to ignore thin buckets


def rolling_band(values: np.ndarray, k: float, rel_floor: float, abs_floor: float):
    """Expected value and upper/lower band from the preceding BASELINE_POINTS (median ± k·MAD)."""
    n = len(values)
    base = np.full(n, np.nan)
    sigma = np.full(n, np.nan)
    for i in range(n):
        lo = max(0, i - BASELINE_POINTS)
        window = values[lo:i]
        window = window[~np.isnan(window)]
        if len(window) < 8:
            continue
        med = float(np.median(window))
        mad = float(np.median(np.abs(window - med))) * 1.4826
        base[i] = med
        sigma[i] = max(mad, abs(med) * rel_floor, abs_floor)
    return base, base + k * sigma, base - k * sigma


def episodes(flags: np.ndarray) -> list[tuple[int, int]]:
    """Merge flagged indexes into [start, end] runs, tolerating short gaps."""
    out: list[list[int]] = []
    for i in np.flatnonzero(flags):
        if out and i - out[-1][1] <= MERGE_GAP + 1:
            out[-1][1] = int(i)
        else:
            out.append([int(i), int(i)])
    return [(a, b) for a, b in out if int(flags[a:b + 1].sum()) >= MIN_EPISODE_POINTS]


@dataclass
class Finding:
    kind: str
    service: str
    metric: str
    unit: str
    severity: str
    title: str
    summary: str
    start_ts: float
    end_ts: float
    ongoing: bool
    baseline: float | None
    peak: float | None
    data: dict = field(default_factory=dict)

    @property
    def fingerprint(self) -> str:
        return f"{self.kind}|{self.service}|{self.metric}"


def _grid(start: float, end: float) -> np.ndarray:
    first = int(start // BUCKET * BUCKET)
    return np.arange(first, int(end // BUCKET * BUCKET), BUCKET, dtype=float)


def _align(grid: np.ndarray, points: dict[float, float]) -> np.ndarray:
    return np.array([points.get(t, np.nan) for t in grid], dtype=float)


def fmt_value(v: float | None, unit: str) -> str:
    if v is None or v != v:
        return "—"
    if unit == "%":
        return f"{v:.1f}%"
    if unit == "ms":
        return f"{v / 1000:.2f} s" if v >= 1000 else f"{v:.0f} ms"
    if unit == "req/min":
        return f"{v:.1f} req/min"
    if unit == "logs/min":
        return f"{v:.1f} logs/min"
    return f"{v:.2f}"


def series_slice(grid, v, base, upper, a: int, b: int, before: int = 30, after: int = 15) -> list:
    """Compact [ts, value, expected, upper] rows around an episode, for the feed and detail charts."""
    lo, hi = max(0, a - before), min(len(grid), b + after + 1)
    def r(x):
        return None if x is None or x != x else round(float(x), 3)
    return [[int(grid[i]), r(v[i]), r(base[i]), r(upper[i])] for i in range(lo, hi)]


def _change(peak: float, base: float) -> str:
    if not base:
        return "from near zero"
    pct = (peak - base) / abs(base) * 100
    return f"{'+' if pct >= 0 else ''}{pct:.0f}%"


def detect(sig: Signal, *, direction: str, k: float, rel_floor: float, abs_floor: float,
           min_abs: float = 0.0, min_ratio: float = 0.0, min_weight: float = 0.0):
    """Return (episodes, base, upper, lower) for points outside the band in `direction`."""
    v = sig.values
    base, upper, lower = rolling_band(v, k, rel_floor, abs_floor)
    with np.errstate(invalid="ignore"):
        if direction == "up":
            flags = (v > upper) & (v - base >= min_abs)
            if min_ratio:
                flags &= v >= base * min_ratio
        else:
            flags = (v < lower) & (base - v >= min_abs)
            if min_ratio:
                flags &= v <= base * min_ratio
    flags &= ~np.isnan(v) & ~np.isnan(base)
    if sig.weight is not None and min_weight:
        flags &= np.nan_to_num(sig.weight) >= min_weight
    return episodes(flags), base, upper, lower


# ─────────────────────────────────────────────────────────────
# Detectors
# ─────────────────────────────────────────────────────────────
def _service_series(start: float, end: float, service: str | None = None, bucket: int = BUCKET) -> dict[str, dict]:
    params = {"start": int(start), "end": int(end), "b": bucket, "svc": service or ""}
    window = "Timestamp >= toDateTime({start:UInt32}) AND Timestamp < toDateTime({end:UInt32})"
    svc = "AND ServiceName = {svc:String}" if service else ""
    rows = ro_rows(f"""
        SELECT ServiceName AS s, toUnixTimestamp(toStartOfInterval(ts, INTERVAL {{b:UInt32}} SECOND)) AS t,
               sum(req) AS n, sumIf(req, err) AS e, quantile(0.95)(dur) / 1e6 AS p95
        FROM ({requests_rollup(window, svc)}) GROUP BY s, t ORDER BY s, t""", params)
    out: dict[str, dict] = {}
    for r in rows:
        d = out.setdefault(r["s"], {"n": {}, "e": {}, "p95": {}})
        d["n"][float(r["t"])] = float(r["n"])
        d["e"][float(r["t"])] = float(r["e"])
        d["p95"][float(r["t"])] = float(r["p95"])
    return out


def service_signals(raw: dict, grid: np.ndarray, bucket: int = BUCKET) -> dict[str, Signal]:
    n = _align(grid, raw["n"])
    e = _align(grid, raw["e"])
    p95 = _align(grid, raw["p95"])
    with np.errstate(invalid="ignore", divide="ignore"):
        rate = np.where(n > 0, e / n * 100, np.nan)
    n0 = np.nan_to_num(n)
    return {
        "error_rate": Signal(grid, rate, n0),
        "latency": Signal(grid, np.where(n0 >= 3, p95, np.nan), n0),
        "throughput": Signal(grid, n0 / (bucket / 60), n0),
    }


SERVICE_RULES = {
    # kind: (signal, direction, k, rel_floor, abs_floor, min_abs, min_ratio, min_weight)
    "error_rate": ("error_rate", "up", 4.0, 0.25, 1.0, 5.0, 2.0, 5),
    "latency": ("latency", "up", 4.0, 0.15, 10.0, 80.0, 1.5, 5),
    "traffic_drop": ("throughput", "down", 5.0, 0.15, 1.0, 3.0, 0.4, 0),
}


def _service_findings(now: float) -> list[Finding]:
    start = now - LOOKBACK_HOURS * 3600
    end = now // BUCKET * BUCKET  # drop the incomplete bucket
    grid = _grid(start, end)
    findings = []
    for service, raw in _service_series(start, end).items():
        sigs = service_signals(raw, grid)
        n = np.nan_to_num(_align(grid, raw["n"]))
        e = np.nan_to_num(_align(grid, raw["e"]))
        for kind, (sname, direction, k, rel, absf, min_abs, ratio, min_w) in SERVICE_RULES.items():
            sig = sigs[sname]
            if kind == "traffic_drop" and np.nanmedian(sig.values) < 4:
                continue  # too little traffic to call a drop
            eps, base, upper, lower = detect(sig, direction=direction, k=k, rel_floor=rel, abs_floor=absf,
                                             min_abs=min_abs, min_ratio=ratio, min_weight=min_w)
            for a, b in eps:
                seg = sig.values[a:b + 1]
                peak = float(np.nanmax(seg) if direction == "up" else np.nanmin(seg))
                baseline = float(np.nanmedian(base[a:b + 1]))
                requests = int(n[a:b + 1].sum())
                errors = int(e[a:b + 1].sum())
                ongoing = b >= len(grid) - 2
                f = _service_finding(kind, service, peak, baseline, requests, errors,
                                     float(grid[a]), float(grid[b] + BUCKET), ongoing)
                f.data["series"] = series_slice(grid, sig.values, base, upper if direction == "up" else lower, a, b)
                findings.append(f)
    return findings


def _service_finding(kind, service, peak, baseline, requests, errors, s, e, ongoing) -> Finding:
    unit = {"error_rate": "%", "latency": "ms"}.get(kind, "req/min")
    metric = {"error_rate": "error_rate", "latency": "p95_latency"}.get(kind, "throughput")
    ratio = peak / baseline if baseline else float("inf")
    if kind == "error_rate":
        sev = "critical" if peak >= 25 else "high" if peak >= 10 else "medium"
        title = f"Error rate spike on {service}"
        summary = (f"{service} failed {fmt_value(peak, unit)} of requests at peak against an expected "
                   f"{fmt_value(baseline, unit)}; {errors:,} of {requests:,} requests failed during the episode.")
    elif kind == "latency":
        sev = "critical" if ratio >= 4 else "high" if ratio >= 2 else "medium"
        title = f"Latency increase on {service}"
        summary = (f"p95 latency on {service} reached {fmt_value(peak, unit)} ({_change(peak, baseline)}) against "
                   f"an expected {fmt_value(baseline, unit)}; {requests:,} requests were served slower than usual.")
    elif kind == "traffic_spike":
        sev = "medium" if ratio < 4 else "high"
        title = f"Traffic surge on {service}"
        summary = (f"Throughput on {service} rose to {fmt_value(peak, unit)} ({_change(peak, baseline)}) against "
                   f"an expected {fmt_value(baseline, unit)}.")
    else:
        sev = "high" if peak < baseline * 0.2 else "medium"
        title = f"Traffic drop on {service}"
        summary = (f"Throughput on {service} fell to {fmt_value(peak, unit)} ({_change(peak, baseline)}) against "
                   f"an expected {fmt_value(baseline, unit)} — check upstream callers and load balancers.")
    return Finding(kind, service, metric, unit, sev, title, summary, s, e, ongoing, baseline, peak,
                   {"requests": requests, "errors": errors})


def _log_findings(now: float) -> list[Finding]:
    start = now - LOOKBACK_HOURS * 3600
    end = now // BUCKET * BUCKET
    grid = _grid(start, end)
    rows = ro_rows("""
        SELECT ResourceAttributes['service.name'] AS s,
               toUnixTimestamp(toStartOfInterval(Timestamp, INTERVAL {b:UInt32} SECOND)) AS t, count() AS c
        FROM otel.otel_logs
        WHERE Timestamp >= toDateTime({start:UInt32}) AND Timestamp < toDateTime({end:UInt32})
          AND upper(SeverityText) IN ('ERROR', 'FATAL', 'CRITICAL')
        GROUP BY s, t""", {"start": int(start), "end": int(end), "b": BUCKET})
    per: dict[str, dict] = {}
    for r in rows:
        per.setdefault(r["s"], {})[float(r["t"])] = float(r["c"])
    findings = []
    for service, pts in per.items():
        # Missing bucket = zero error logs, not missing data.
        v = np.nan_to_num(_align(grid, pts)) / (BUCKET / 60)
        eps, base, upper, _ = detect(Signal(grid, v), direction="up", k=5.0, rel_floor=0.3, abs_floor=0.5,
                                     min_abs=3.0, min_ratio=3.0)
        for a, b in eps:
            peak = float(v[a:b + 1].max())
            baseline = float(np.nanmedian(base[a:b + 1]))
            total = int(v[a:b + 1].sum() * BUCKET / 60)
            sev = "high" if peak >= max(baseline * 10, 20) else "medium"
            findings.append(Finding(
                "log_surge", service, "error_logs", "logs/min", sev, f"Error log surge on {service}",
                f"{service} wrote {total:,} error logs in this episode, peaking at {fmt_value(peak, 'logs/min')} "
                f"against an expected {fmt_value(baseline, 'logs/min')}.",
                float(grid[a]), float(grid[b] + BUCKET), b >= len(grid) - 2, baseline, peak,
                {"logs": total, "series": series_slice(grid, v, base, upper, a, b)}))
    # Error patterns never seen in the previous 7 days.
    new = ro_rows("""
        SELECT s, pattern, first_seen, last_seen, n, sample FROM (
            SELECT ResourceAttributes['service.name'] AS s,
                   replaceRegexpAll(replaceRegexpAll(Body, '[0-9a-fA-F]{8,}|[0-9a-fA-F-]{36}', '<id>'), '[0-9]+(\\\\.[0-9]+)?', '<n>') AS pattern,
                   toUnixTimestamp(min(Timestamp)) AS first_seen, toUnixTimestamp(max(Timestamp)) AS last_seen,
                   count() AS n, any(Body) AS sample
            FROM otel.otel_logs
            WHERE Timestamp >= now() - INTERVAL 8 DAY AND upper(SeverityText) IN ('ERROR', 'FATAL', 'CRITICAL', 'WARN', 'WARNING')
            GROUP BY s, pattern)
        WHERE first_seen >= toUnixTimestamp(now() - INTERVAL {h:UInt32} HOUR)
          AND first_seen >= (SELECT toUnixTimestamp(min(Timestamp)) + 86400 FROM otel.otel_logs)
          AND n >= 3
        ORDER BY n DESC LIMIT 20""", {"h": LOOKBACK_HOURS})
    from masking import mask
    for r in new:
        pattern = mask(r["pattern"])[:300]
        findings.append(Finding(
            "new_log_pattern", r["s"], f"pattern:{abs(hash(pattern)) % 10**10}", "logs", "medium",
            f"New error pattern in {r['s']} logs",
            f"A log pattern not seen in the previous 7 days appeared {r['n']:,} times: “{pattern[:140]}”.",
            float(r["first_seen"]), float(r["last_seen"]) + 60, now - float(r["last_seen"]) < 600, 0.0, float(r["n"]),
            {"pattern": pattern, "sample": mask(str(r["sample"]))[:500], "logs": int(r["n"])}))
    return findings


def _host_series(start: float, end: float, bucket: int = BUCKET) -> dict[str, dict[str, dict[float, float]]]:
    rows = ro_rows("""
        SELECT host, t,
               avgIf(Value, MetricName = 'node_load1') AS load1,
               100 - avgIf(Value, MetricName = 'node_memory_MemAvailable_bytes')
                     / nullIf(avgIf(Value, MetricName = 'node_memory_MemTotal_bytes'), 0) * 100 AS mem_used
        FROM (
            SELECT coalesce(nullIf(ResourceAttributes['host.name'], ''), nullIf(ResourceAttributes['service.instance.id'], ''),
                            nullIf(Attributes['instance'], ''), 'host') AS host,
                   toUnixTimestamp(toStartOfInterval(TimeUnix, INTERVAL {b:UInt32} SECOND)) AS t, MetricName, Value
            FROM otel.otel_metrics_gauge
            WHERE MetricName IN ('node_load1', 'node_memory_MemAvailable_bytes', 'node_memory_MemTotal_bytes')
              AND TimeUnix >= toDateTime({start:UInt32}) AND TimeUnix < toDateTime({end:UInt32}))
        GROUP BY host, t ORDER BY host, t""", {"start": int(start), "end": int(end), "b": bucket})
    out: dict[str, dict] = {}
    for r in rows:
        d = out.setdefault(r["host"], {"load1": {}, "mem_used": {}})
        for key in ("load1", "mem_used"):
            if r[key] is not None and r[key] == r[key]:
                d[key][float(r["t"])] = float(r[key])
    return out


def _host_findings(now: float) -> list[Finding]:
    start = now - LOOKBACK_HOURS * 3600
    end = now // BUCKET * BUCKET
    grid = _grid(start, end)
    findings = []
    for host, d in _host_series(start, end).items():
        load = _align(grid, d["load1"])
        eps, base, upper, _ = detect(Signal(grid, load), direction="up", k=5.0, rel_floor=0.2, abs_floor=0.2,
                                     min_abs=1.0, min_ratio=1.8)
        for a, b in eps:
            peak, baseline = float(np.nanmax(load[a:b + 1])), float(np.nanmedian(base[a:b + 1]))
            findings.append(Finding(
                "host_load", host, "node_load1", "", "high" if peak >= 8 else "medium", f"CPU load anomaly on {host}",
                f"1-minute load average on {host} reached {peak:.2f} against an expected {baseline:.2f}.",
                float(grid[a]), float(grid[b] + BUCKET), b >= len(grid) - 2, baseline, peak,
                {"series": series_slice(grid, load, base, upper, a, b)}))
        mem = _align(grid, d["mem_used"])
        eps, base, upper, _ = detect(Signal(grid, mem), direction="up", k=5.0, rel_floor=0.03, abs_floor=0.5,
                                     min_abs=5.0)
        for a, b in eps:
            peak, baseline = float(np.nanmax(mem[a:b + 1])), float(np.nanmedian(base[a:b + 1]))
            findings.append(Finding(
                "host_memory", host, "memory_used_pct", "%", "high" if peak >= 90 else "medium",
                f"Memory usage anomaly on {host}",
                f"Memory in use on {host} reached {peak:.1f}% against an expected {baseline:.1f}%.",
                float(grid[a]), float(grid[b] + BUCKET), b >= len(grid) - 2, baseline, peak,
                {"series": series_slice(grid, mem, base, upper, a, b)}))
        findings.extend(_forecast(host, grid, mem, now))
    return findings


def _forecast(host: str, grid: np.ndarray, mem: np.ndarray, now: float) -> list[Finding]:
    """Linear trend over the last 6 hours: will memory reach 95% within 48 hours?"""
    recent = grid >= now - 6 * 3600
    x, y = grid[recent], mem[recent]
    ok = ~np.isnan(y)
    if ok.sum() < 30:
        return []
    slope, intercept = np.polyfit(x[ok], y[ok], 1)
    current = float(slope * now + intercept)
    limit = 95.0
    if slope <= 0 or current >= limit:
        return []
    eta = (limit - current) / slope
    if eta > 48 * 3600:
        return []
    hours = eta / 3600
    day = int(now // 86400 * 86400)
    return [Finding(
        "capacity_forecast", host, "memory_used_pct", "%", "high" if hours < 12 else "medium",
        f"Memory on {host} forecast to reach {limit:.0f}% in ~{hours:.0f} h",
        f"Memory in use on {host} is {current:.1f}% and growing {slope * 3600:.2f} pp/hour; at this rate it "
        f"reaches {limit:.0f}% around {time.strftime('%d %b %H:%M', time.gmtime(now + eta + 7 * 3600))} WIB.",
        float(day), now, True, current, limit,
        {"eta_seconds": eta, "slope_per_hour": slope * 3600, "current": current, "limit": limit,
         "series": [[int(t), None if v != v else round(float(v), 3), round(float(slope * t + intercept), 3), limit]
                    for t, v in zip(x[::3], y[::3])]
                   + [[int(now + h * 3600), None, round(float(current + slope * h * 3600), 3), limit]
                      for h in range(1, int(hours) + 2)]})]


# ─────────────────────────────────────────────────────────────
# Correlation: group overlapping episodes, find the origin
# ─────────────────────────────────────────────────────────────
def call_edges(hours: int = LOOKBACK_HOURS) -> list[dict]:
    return ro_rows("""
        SELECT parent.ServiceName AS source, child.ServiceName AS target, count() AS calls
        FROM (SELECT TraceId, ParentSpanId, ServiceName FROM otel.otel_traces
              WHERE Timestamp >= now() - INTERVAL {h:UInt32} HOUR AND ParentSpanId != '') AS child
        INNER JOIN (SELECT TraceId, SpanId, ServiceName FROM otel.otel_traces
              WHERE Timestamp >= now() - INTERVAL {h:UInt32} HOUR) AS parent
          ON child.TraceId = parent.TraceId AND child.ParentSpanId = parent.SpanId
        WHERE parent.ServiceName != child.ServiceName GROUP BY source, target""", {"h": hours})


def _callers(service: str, edges: list[dict]) -> list[str]:
    """Every service upstream of `service` (transitively)."""
    seen, todo = set(), [service]
    while todo:
        cur = todo.pop()
        for e in edges:
            if e["target"] == cur and e["source"] not in seen and e["source"] != service:
                seen.add(e["source"])
                todo.append(e["source"])
    return sorted(seen)


def correlate(findings: list[Finding], edges: list[dict]):
    """Attach group, origin and impact to each finding (in place)."""
    order = sorted(range(len(findings)), key=lambda i: findings[i].start_ts)
    groups: list[list[int]] = []
    group_end = -1.0
    for i in order:
        f = findings[i]
        if f.kind == "capacity_forecast":
            groups.append([i])
            continue
        if groups and f.start_ts <= group_end + 300 and findings[groups[-1][0]].kind != "capacity_forecast":
            groups[-1].append(i)
            group_end = max(group_end, f.end_ts)
        else:
            groups.append([i])
            group_end = f.end_ts
    services = {e["source"] for e in edges} | {e["target"] for e in edges}
    for g in groups:
        members = [findings[i] for i in g]
        faulty = {f.service for f in members if f.service in services and f.kind in ("error_rate", "latency", "log_surge")}
        # Origin = faulty service that does not call another faulty service (deepest in the call chain).
        leaves = [s for s in faulty if not any(e["source"] == s and e["target"] in faulty for e in edges)]
        rank = {"critical": 3, "high": 2, "medium": 1}
        # Ties: the service whose symptoms started first is the likelier cause.
        origin = max(leaves or faulty, key=lambda s: (max(rank.get(f.severity, 0) for f in members if f.service == s),
                                                      -min(f.start_ts for f in members if f.service == s)),
                     default=None)
        chain = []
        if origin:
            chain = [origin]
            cur = origin
            while True:
                nxt = [e["source"] for e in edges if e["target"] == cur and e["source"] in faulty and e["source"] not in chain]
                if not nxt:
                    break
                cur = nxt[0]
                chain.append(cur)
        gid = f"g{int(min(f.start_ts for f in members))}"
        for f in members:
            impacted = _callers(f.service, edges) if f.service in services else []
            f.data.update({
                "group": gid,
                "group_size": len(members),
                "root_cause": ({"service": origin, "chain": list(reversed(chain)), "is_origin": f.service == origin,
                                "reason": _origin_reason(origin, faulty, edges)} if origin else None),
                "impacted_services": impacted,
            })


def _origin_reason(origin: str, faulty: set, edges: list[dict]) -> str:
    upstream = [s for s in faulty if s != origin]
    if not upstream:
        return f"{origin} is the only service with anomalous errors or latency in this time window."
    return (f"{origin} is the deepest anomalous service in the call graph; "
            f"{', '.join(sorted(upstream))} call it and show symptoms at the same time.")


# ─────────────────────────────────────────────────────────────
# Scan + persistence
# ─────────────────────────────────────────────────────────────
def scan(now: float | None = None) -> dict:
    """Run every detector and upsert episodes. Safe to call concurrently (one scan at a time)."""
    global _last_scan
    ensure_schema()
    if not _scan_lock.acquire(blocking=False):
        return {"skipped": True}
    try:
        now = now or time.time()
        findings: list[Finding] = []
        errors = []
        for detector in (_service_findings, _log_findings, _host_findings):
            try:
                findings.extend(detector(now))
            except Exception as exc:  # one broken source must not hide the others
                log.exception("insight detector %s failed", detector.__name__)
                errors.append(f"{detector.__name__}: {exc}")
        try:
            correlate(findings, call_edges())
        except Exception as exc:
            log.exception("insight correlation failed")
            errors.append(f"correlate: {exc}")
        created = sum(_upsert(f, now) for f in findings)
        # Episodes that were ongoing but no longer detected are over.
        store.execute("UPDATE insights SET ongoing = 0 WHERE ongoing = 1 AND updated_at < ?", (now - 1,))
        store.execute("DELETE FROM insights WHERE end_ts < ? AND incident_id IS NULL", (now - 14 * 86400,))
        _last_scan = time.time()
        return {"findings": len(findings), "created": created, "errors": errors, "scanned_at": _last_scan}
    finally:
        _scan_lock.release()


def _upsert(f: Finding, now: float) -> int:
    with store.transaction() as conn:
        row = conn.execute(
            """SELECT * FROM insights WHERE fingerprint = ? AND end_ts >= ? AND start_ts <= ?
               ORDER BY end_ts DESC LIMIT 1""",
            (f.fingerprint, f.start_ts - 600, f.end_ts + 600)).fetchone()
        if f.kind == "capacity_forecast" and row is None:
            row = conn.execute("SELECT * FROM insights WHERE fingerprint = ? AND ongoing = 1 LIMIT 1",
                               (f.fingerprint,)).fetchone()
        if row:
            data = {**json.loads(row["data"] or "{}"), **f.data}
            rank = {"medium": 1, "high": 2, "critical": 3}
            severity = max(row["severity"], f.severity, key=lambda s: rank.get(s, 0))
            conn.execute("""UPDATE insights SET start_ts = ?, end_ts = ?, ongoing = ?, severity = ?, title = ?,
                            summary = ?, baseline = ?, peak = ?, data = ?, updated_at = ? WHERE id = ?""",
                         (min(row["start_ts"], f.start_ts) if f.kind != "capacity_forecast" else f.start_ts,
                          max(row["end_ts"], f.end_ts), int(f.ongoing), severity, f.title, f.summary,
                          f.baseline, f.peak, json.dumps(data, default=float), now, row["id"]))
            return 0
        iid = conn.execute(
            """INSERT INTO insights (fingerprint, kind, category, severity, service, metric, unit, title, summary,
                                     start_ts, end_ts, ongoing, baseline, peak, data, detected_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (f.fingerprint, f.kind, CATEGORY[f.kind], f.severity, f.service, f.metric, f.unit, f.title, f.summary,
             f.start_ts, f.end_ts, int(f.ongoing), f.baseline, f.peak, json.dumps(f.data, default=float), now, now)
        ).lastrowid
        store.add_event("ai", f"insight.{f.kind}", f.title, severity=f.severity, service=f.service,
                        message=f.summary, data={"insight_id": iid}, ts=f.start_ts, conn=conn)
        return 1


def maybe_scan(max_age: float = SCAN_MAX_AGE):
    if time.time() - _last_scan > max_age:
        scan()


def get(iid: int) -> dict | None:
    ensure_schema()
    row = store.one("SELECT * FROM insights WHERE id = ?", (iid,))
    if row and isinstance(row["data"], str):
        row["data"] = json.loads(row["data"] or "{}")
    return row


def last_scan() -> float:
    return _last_scan
