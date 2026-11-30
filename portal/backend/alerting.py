"""Monitor evaluation, alert convergence into incidents, notifications, and synthetic checks.

Convergence: every monitor that fires for the same service joins one open
incident (fingerprint ``service:<name>``) instead of opening its own. The
incident resolves itself when all of its monitors have recovered.
"""
import json
import logging
import threading
import time

import httpx

import store
from config import get_settings
from db import ro_scalar
from routers.apm import TRAFFIC, requests_rollup

log = logging.getLogger("aiops.alerting")
SEVERITY_RANK = {"info": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}
COMPARATORS = {">": lambda v, t: v > t, ">=": lambda v, t: v >= t,
               "<": lambda v, t: v < t, "<=": lambda v, t: v <= t}
METRIC_TABLES = {"sum": "otel_metrics_sum", "gauge": "otel_metrics_gauge", "histogram": "otel_metrics_histogram"}
MONITOR_KINDS = ("error_rate", "latency", "log_count", "metric", "synthetic")
_tick_lock = threading.Lock()


# ─────────────────────────────────────────────────────────────
# MONITOR QUERIES — each returns a single number for the window
# ─────────────────────────────────────────────────────────────
def measure(kind: str, config: dict, service: str, window_minutes: int) -> float | None:
    params = {"m": window_minutes, "svc": service, "op": config.get("operation", "")}
    svc = "AND ServiceName = {svc:String}" if service else ""
    op = "AND SpanName = {op:String}" if config.get("operation") else ""
    if kind == "error_rate":
        rollup = requests_rollup("Timestamp >= now() - INTERVAL {m:UInt32} MINUTE", svc, op)
        return ro_scalar(f"SELECT if(sum(req) = 0, NULL, sumIf(req, err) / sum(req) * 100) FROM ({rollup})", params)
    if kind == "latency":
        params["q"] = float(config.get("percentile", 0.95))
        return ro_scalar(f"""
            SELECT if(count() = 0, NULL, quantile({{q:Float64}})(Duration) / 1e6)
            FROM otel.otel_traces
            WHERE Timestamp >= now() - INTERVAL {{m:UInt32}} MINUTE AND {TRAFFIC} {svc} {op}""", params)
    if kind == "log_count":
        params["sev"] = [s.strip().upper() for s in config.get("severity", "ERROR").split(",") if s.strip()]
        params["q"] = config.get("query", "")
        return ro_scalar(f"""
            SELECT count() FROM otel.otel_logs
            WHERE Timestamp >= now() - INTERVAL {{m:UInt32}} MINUTE {svc}
              AND (empty({{sev:Array(String)}}) OR upper(SeverityText) IN {{sev:Array(String)}})
              AND (empty({{q:String}}) OR positionCaseInsensitive(Body, {{q:String}}) > 0)""", params)
    if kind == "metric":
        table = METRIC_TABLES[config.get("type", "gauge")]
        agg = config.get("agg", "avg")
        params["name"] = config["metric"]
        msvc = "AND ResourceAttributes['service.name'] = {svc:String}" if service else ""
        where = f"MetricName = {{name:String}} AND TimeUnix >= now() - INTERVAL {{m:UInt32}} MINUTE {msvc}"
        if table == "otel_metrics_histogram":
            expr = {"avg": "sum(Sum) / nullIf(sum(Count), 0)", "max": "max(Max)", "min": "min(Min)",
                    "sum": "sum(Count)", "rate": "sum(Count) / ({m:UInt32} * 60)"}[agg]
            return ro_scalar(f"SELECT {expr} FROM otel.{table} WHERE {where}", params)
        if agg in ("rate", "increase"):
            divisor = "({m:UInt32} * 60)" if agg == "rate" else "1"
            return ro_scalar(f"""
                SELECT sum(inc) / {divisor} FROM (
                    SELECT greatest(max(Value) - min(Value), 0) AS inc FROM otel.{table}
                    WHERE {where} GROUP BY cityHash64(Attributes, ResourceAttributes))""", params)
        expr = {"avg": "avg(Value)", "max": "max(Value)", "min": "min(Value)", "sum": "sum(Value)"}[agg]
        return ro_scalar(f"SELECT {expr} FROM otel.{table} WHERE {where}", params)
    if kind == "synthetic":
        row = store.one("""SELECT count(*) AS n, sum(1 - ok) AS failed FROM synthetic_results
                           WHERE check_id = ? AND ts >= ?""",
                        (int(config["check_id"]), time.time() - window_minutes * 60))
        return None if not row or not row["n"] else row["failed"] / row["n"] * 100
    raise ValueError(f"Unknown monitor kind: {kind}")


def describe(monitor: dict) -> str:
    unit = {"error_rate": "%", "latency": " ms", "synthetic": "% failed"}.get(monitor["kind"], "")
    return f"{monitor['comparator']} {monitor['threshold']}{unit} over {monitor['window_minutes']}m"


# ─────────────────────────────────────────────────────────────
# NOTIFICATIONS (Slack-compatible webhook payload)
# ─────────────────────────────────────────────────────────────
def notify(incident: dict, action: str, webhook_url: str = ""):
    url = webhook_url or get_settings().alert_webhook_url
    if not url:
        return
    icon = {"opened": ":rotating_light:", "resolved": ":white_check_mark:",
            "escalated": ":warning:", "acknowledged": ":eyes:", "reopened": ":repeat:"}.get(action, ":bell:")
    text = (f"{icon} [{incident['severity'].upper()}] Incident #{incident['id']} {action}: {incident['title']}"
            + (f" (service: {incident['service']})" if incident.get("service") else ""))
    payload = {"text": text, "action": action,
               "incident": {k: incident.get(k) for k in ("id", "title", "service", "severity", "status",
                                                          "alert_count", "opened_at", "resolved_at")}}
    try:
        httpx.post(url, json=payload, timeout=5).raise_for_status()
        store.add_event("notification", "notification.sent", f"Webhook sent: incident {action}",
                        service=incident.get("service", ""), incident_id=incident["id"])
    except Exception as exc:  # notification failures must never stop evaluation
        store.add_event("notification", "notification.failed", f"Webhook failed: {type(exc).__name__}",
                        severity="medium", service=incident.get("service", ""), incident_id=incident["id"],
                        message=str(exc)[:300])


# ─────────────────────────────────────────────────────────────
# CONVERGENCE / INCIDENT LIFECYCLE
# ─────────────────────────────────────────────────────────────
def _open_incident_for(fingerprint: str, conn) -> dict | None:
    row = conn.execute("""SELECT * FROM incidents WHERE fingerprint = ? AND status != 'resolved'
                          ORDER BY id DESC LIMIT 1""", (fingerprint,)).fetchone()
    return store._row(row)


# A breach soon after auto-recovery reopens the same incident instead of opening
# a new one, so a flapping signal stays one incident (manual resolves are final).
REOPEN_WINDOW_SECONDS = 15 * 60


def _recently_auto_resolved(fingerprint: str, now: float, conn) -> dict | None:
    row = conn.execute("""SELECT i.* FROM incidents i WHERE i.fingerprint = ? AND i.status = 'resolved'
                            AND i.resolved_at >= ?
                            AND (SELECT e.source FROM events e WHERE e.incident_id = i.id
                                   AND e.type = 'incident.resolved' ORDER BY e.id DESC LIMIT 1) = 'monitor'
                          ORDER BY i.id DESC LIMIT 1""", (fingerprint, now - REOPEN_WINDOW_SECONDS)).fetchone()
    return store._row(row)


def apply_result(monitor: dict, value: float | None, error: str = "") -> str:
    """Record a measurement and drive the incident lifecycle. Returns the new monitor state."""
    now = time.time()
    if error:
        state = "error"
    elif value is None:
        state = "no_data"
    else:
        state = "alert" if COMPARATORS[monitor["comparator"]](value, monitor["threshold"]) else "ok"
    fingerprint = f"service:{monitor['service'] or 'global'}"
    notifications = []
    with store.transaction() as conn:
        conn.execute("""UPDATE monitors SET state = ?, last_value = ?, last_eval_at = ?, last_error = ?
                        WHERE id = ?""", (state, value, now, error[:500], monitor["id"]))
        incident = _open_incident_for(fingerprint, conn)
        member = incident is not None and monitor["id"] in incident["active_monitors"]
        shown = "no data" if value is None else f"{value:.2f}"
        if state == "alert" and not member:
            if incident is None:
                incident = _recently_auto_resolved(fingerprint, now, conn)
                if incident is not None:
                    conn.execute("""UPDATE incidents SET status = 'open', resolved_at = NULL, active_monitors = '[]',
                                    updated_at = ? WHERE id = ?""", (now, incident["id"]))
                    incident["active_monitors"] = []
                    store.add_event("monitor", "incident.reopened",
                                    f"Incident reopened: {monitor['name']} fired again within "
                                    f"{REOPEN_WINDOW_SECONDS // 60} minutes of recovery",
                                    severity=monitor["severity"], service=monitor["service"],
                                    incident_id=incident["id"], monitor_id=monitor["id"], conn=conn)
                    notifications.append((incident["id"], "reopened"))
            if incident is None:
                cur = conn.execute("""INSERT INTO incidents (fingerprint, title, service, severity, status,
                        description, alert_count, active_monitors, opened_at, updated_at)
                        VALUES (?, ?, ?, ?, 'open', ?, 1, ?, ?, ?)""",
                    (fingerprint, monitor["name"], monitor["service"], monitor["severity"],
                     f"{monitor['name']}: {shown} {describe(monitor)}", json.dumps([monitor["id"]]), now, now))
                incident_id = cur.lastrowid
                store.add_event("monitor", "incident.opened", f"Incident opened: {monitor['name']}",
                                severity=monitor["severity"], service=monitor["service"],
                                incident_id=incident_id, monitor_id=monitor["id"], conn=conn)
                notifications.append((incident_id, "opened"))
            else:
                incident_id = incident["id"]
                active = incident["active_monitors"] + [monitor["id"]]
                severity = max(incident["severity"], monitor["severity"], key=lambda s: SEVERITY_RANK.get(s, 0))
                conn.execute("""UPDATE incidents SET active_monitors = ?, alert_count = alert_count + 1,
                                severity = ?, updated_at = ? WHERE id = ?""",
                             (json.dumps(active), severity, now, incident_id))
                if severity != incident["severity"]:
                    notifications.append((incident_id, "escalated"))
            store.add_event("monitor", "alert.triggered", f"{monitor['name']} triggered",
                            severity=monitor["severity"], service=monitor["service"],
                            message=f"value {shown} {describe(monitor)}",
                            incident_id=incident_id, monitor_id=monitor["id"], data={"value": value}, conn=conn)
        elif state == "ok" and member:
            active = [m for m in incident["active_monitors"] if m != monitor["id"]]
            store.add_event("monitor", "alert.recovered", f"{monitor['name']} recovered",
                            service=monitor["service"], message=f"value {shown}",
                            incident_id=incident["id"], monitor_id=monitor["id"], conn=conn)
            if active:
                conn.execute("UPDATE incidents SET active_monitors = ?, updated_at = ? WHERE id = ?",
                             (json.dumps(active), now, incident["id"]))
            else:
                conn.execute("""UPDATE incidents SET active_monitors = '[]', status = 'resolved',
                                resolved_at = ?, updated_at = ? WHERE id = ?""", (now, now, incident["id"]))
                store.add_event("monitor", "incident.resolved", "Incident auto-resolved: all alerts recovered",
                                service=monitor["service"], incident_id=incident["id"], conn=conn)
                notifications.append((incident["id"], "resolved"))
    for incident_id, action in notifications:
        notify(store.one("SELECT * FROM incidents WHERE id = ?", (incident_id,)), action, monitor["webhook_url"])
    return state


def evaluate(monitor: dict) -> dict:
    try:
        value = measure(monitor["kind"], monitor["config"], monitor["service"], monitor["window_minutes"])
        value = None if value is None or value != value else float(value)
        state = apply_result(monitor, value)
        return {"state": state, "value": value}
    except Exception as exc:
        log.warning("monitor %s failed: %s", monitor["id"], exc)
        apply_result(monitor, None, error=str(exc) or type(exc).__name__)
        return {"state": "error", "value": None, "error": str(exc)[:300]}


# ─────────────────────────────────────────────────────────────
# SYNTHETIC CHECKS
# ─────────────────────────────────────────────────────────────
def run_check(check: dict) -> dict:
    started = time.perf_counter()
    status_code, error = None, ""
    try:
        resp = httpx.request(check["method"], check["url"], timeout=check["timeout_seconds"], follow_redirects=False)
        status_code = resp.status_code
        ok = status_code == check["expected_status"]
        if ok and check["body_contains"] and check["body_contains"] not in resp.text:
            ok, error = False, "Response body did not contain the expected text"
        elif not ok:
            error = f"Expected HTTP {check['expected_status']}, got {status_code}"
    except Exception as exc:
        ok, error = False, f"{type(exc).__name__}: {exc}"[:300]
    latency = round((time.perf_counter() - started) * 1000, 2)
    now = time.time()
    with store.transaction() as conn:
        conn.execute("""INSERT INTO synthetic_results (check_id, ts, ok, status_code, latency_ms, error)
                        VALUES (?, ?, ?, ?, ?, ?)""", (check["id"], now, int(ok), status_code, latency, error))
        conn.execute("UPDATE synthetics SET last_run_at = ?, last_ok = ? WHERE id = ?", (now, int(ok), check["id"]))
        if check.get("last_ok") is not None and bool(check["last_ok"]) != ok:
            store.add_event("synthetics", "synthetic.recovered" if ok else "synthetic.failed",
                            f"Synthetic '{check['name']}' {'recovered' if ok else 'failing'}",
                            severity="info" if ok else "high", service=check["service"], message=error, conn=conn)
    return {"ok": ok, "status_code": status_code, "latency_ms": latency, "error": error, "ts": now}


# ─────────────────────────────────────────────────────────────
# SCHEDULER TICK (called from the app's background loop)
# ─────────────────────────────────────────────────────────────
def tick():
    if not _tick_lock.acquire(blocking=False):
        return
    try:
        now = time.time()
        for check in store.rows("SELECT * FROM synthetics WHERE enabled = 1"):
            if check["last_run_at"] is None or now - check["last_run_at"] >= check["interval_seconds"]:
                run_check(check)
        for monitor in store.rows("SELECT * FROM monitors WHERE enabled = 1"):
            evaluate(monitor)
        week_ago = now - 7 * 86400
        store.execute("DELETE FROM synthetic_results WHERE ts < ?", (week_ago,))
        store.execute("DELETE FROM events WHERE ts < ? AND incident_id IS NULL", (now - 30 * 86400,))
    finally:
        _tick_lock.release()


# ─────────────────────────────────────────────────────────────
# DEFAULTS FOR THE DEMO STACK (only when the store is empty)
# ─────────────────────────────────────────────────────────────
DEFAULT_MONITORS = [
    ("Payment error rate high", "error_rate", {}, ">", 10, 5, "critical", "payment-service"),
    ("Order error rate high", "error_rate", {}, ">", 10, 5, "high", "order-service"),
    ("Order p95 latency high", "latency", {"percentile": 0.95}, ">", 2000, 5, "high", "order-service"),
    ("Inventory p95 latency high", "latency", {"percentile": 0.95}, ">", 1500, 5, "medium", "inventory-service"),
    ("Payment error log burst", "log_count", {"severity": "ERROR"}, ">", 200, 5, "high", "payment-service"),
    ("Host load average high", "metric", {"metric": "node_load1", "type": "gauge", "agg": "avg"}, ">", 4, 5, "medium", ""),
]
DEFAULT_CHECKS = [
    ("Order service health", "http://order-service:8000/health", "order-service"),
    ("Inventory service health", "http://inventory-service:8001/health", "inventory-service"),
    ("Payment service health", "http://payment-service:8002/health", "payment-service"),
]
DEFAULT_SLOS = [
    ("Checkout availability", "order-service", "POST /orders", "availability", 99.0, 0, 1),
    ("Checkout latency under 1s", "order-service", "POST /orders", "latency", 95.0, 1000, 1),
    ("Payment availability", "payment-service", "POST /charge", "availability", 95.0, 0, 1),
]


def seed_defaults():
    now = time.time()
    if not store.one("SELECT id FROM monitors LIMIT 1"):
        for name, kind, cfg, cmp, thr, win, sev, svc in DEFAULT_MONITORS:
            store.execute("""INSERT INTO monitors (name, kind, config, comparator, threshold, window_minutes,
                             severity, service, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                          (name, kind, json.dumps(cfg), cmp, thr, win, sev, svc, now, now))
    if not store.one("SELECT id FROM synthetics LIMIT 1"):
        for name, url, svc in DEFAULT_CHECKS:
            store.execute("""INSERT INTO synthetics (name, url, service, created_at) VALUES (?, ?, ?, ?)""",
                          (name, url, svc, now))
    if not store.one("SELECT id FROM slos LIMIT 1"):
        for name, svc, span, sli, target, latency, days in DEFAULT_SLOS:
            store.execute("""INSERT INTO slos (name, service, span_name, sli, target, latency_ms, window_days,
                             created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                          (name, svc, span, sli, target, latency, days, now))
