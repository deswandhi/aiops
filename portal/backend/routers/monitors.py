"""Monitors, converged incidents, and the unified event stream."""
import datetime as dt
import json
import time
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator, model_validator

import alerting
import store
from auth import session_info
from db import ro_rows
from routers.apm import NOT_PROBE, TRAFFIC

monitors = APIRouter()
incidents = APIRouter()
events = APIRouter()

Severity = Literal["info", "low", "medium", "high", "critical"]


def _http_url(value: str) -> str:
    if value and not value.startswith(("http://", "https://")):
        raise ValueError("URL must start with http:// or https://")
    return value


# ─────────────────────────────────────────────────────────────
# MONITORS
# ─────────────────────────────────────────────────────────────
class MonitorIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    kind: Literal["error_rate", "latency", "log_count", "metric", "synthetic"]
    config: dict = {}
    comparator: Literal[">", ">=", "<", "<="] = ">"
    threshold: float
    window_minutes: int = Field(5, ge=1, le=1440)
    severity: Severity = "high"
    service: str = Field("", max_length=200)
    webhook_url: str = Field("", max_length=2000)
    enabled: bool = True

    @field_validator("webhook_url")
    @classmethod
    def check_url(cls, v: str) -> str:
        return _http_url(v)

    @model_validator(mode="after")
    def check_config(self):
        cfg = self.config
        if self.kind == "metric":
            if not cfg.get("metric"):
                raise ValueError("metric monitors need config.metric")
            if cfg.get("type", "gauge") not in alerting.METRIC_TABLES:
                raise ValueError("config.type must be sum, gauge, or histogram")
            if cfg.get("agg", "avg") not in ("avg", "max", "min", "sum", "rate", "increase"):
                raise ValueError("config.agg must be avg, max, min, sum, rate, or increase")
        if self.kind == "synthetic" and not store.one("SELECT id FROM synthetics WHERE id = ?",
                                                      (int(cfg.get("check_id") or 0),)):
            raise ValueError("synthetic monitors need a valid config.check_id")
        if self.kind == "latency" and not 0 < float(cfg.get("percentile", 0.95)) < 1:
            raise ValueError("config.percentile must be between 0 and 1")
        return self


def _monitor_or_404(monitor_id: int) -> dict:
    monitor = store.one("SELECT * FROM monitors WHERE id = ?", (monitor_id,))
    if not monitor:
        raise HTTPException(404, "Monitor not found")
    return monitor


@monitors.get("")
def list_monitors():
    rows = store.rows("SELECT * FROM monitors ORDER BY id")
    for m in rows:
        m["condition"] = alerting.describe(m)
    return {"monitors": rows, "kinds": alerting.MONITOR_KINDS}


@monitors.post("")
def create_monitor(body: MonitorIn):
    now = time.time()
    monitor_id = store.execute(
        """INSERT INTO monitors (name, kind, config, comparator, threshold, window_minutes, severity, service,
           webhook_url, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (body.name, body.kind, json.dumps(body.config), body.comparator, body.threshold, body.window_minutes,
         body.severity, body.service, body.webhook_url, int(body.enabled), now, now))
    return _monitor_or_404(monitor_id)


@monitors.put("/{monitor_id}")
def update_monitor(monitor_id: int, body: MonitorIn):
    _monitor_or_404(monitor_id)
    store.execute(
        """UPDATE monitors SET name = ?, kind = ?, config = ?, comparator = ?, threshold = ?, window_minutes = ?,
           severity = ?, service = ?, webhook_url = ?, enabled = ?, updated_at = ? WHERE id = ?""",
        (body.name, body.kind, json.dumps(body.config), body.comparator, body.threshold, body.window_minutes,
         body.severity, body.service, body.webhook_url, int(body.enabled), time.time(), monitor_id))
    return _monitor_or_404(monitor_id)


@monitors.delete("/{monitor_id}")
def delete_monitor(monitor_id: int):
    _monitor_or_404(monitor_id)
    store.execute("DELETE FROM monitors WHERE id = ?", (monitor_id,))
    return {"ok": True}


@monitors.post("/{monitor_id}/evaluate")
def evaluate_monitor(monitor_id: int):
    """Evaluate now (same path as the background loop, so it can open or resolve incidents)."""
    return alerting.evaluate(_monitor_or_404(monitor_id))


@monitors.post("/preview")
def preview_monitor(body: MonitorIn):
    """Measure a monitor definition without saving it or touching incidents."""
    try:
        value = alerting.measure(body.kind, body.config, body.service, body.window_minutes)
    except Exception as exc:
        raise HTTPException(422, f"Query failed: {exc}"[:300])
    value = None if value is None or value != value else float(value)
    breach = value is not None and alerting.COMPARATORS[body.comparator](value, body.threshold)
    return {"value": value, "would_alert": breach}


# ─────────────────────────────────────────────────────────────
# INCIDENTS
# ─────────────────────────────────────────────────────────────
class IncidentIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    service: str = Field("", max_length=200)
    severity: Severity = "high"
    description: str = Field("", max_length=5000)
    assignee: str = Field("", max_length=200)


class IncidentPatch(BaseModel):
    status: Literal["open", "acknowledged", "resolved"] | None = None
    assignee: str | None = Field(None, max_length=200)
    severity: Severity | None = None


class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


def _incident_or_404(incident_id: int) -> dict:
    incident = store.one("SELECT * FROM incidents WHERE id = ?", (incident_id,))
    if not incident:
        raise HTTPException(404, "Incident not found")
    return incident


@incidents.get("")
def list_incidents(status: str = Query("", pattern="^(|open|acknowledged|resolved|active)$"),
                   limit: int = Query(200, ge=1, le=1000)):
    if status == "active":
        rows = store.rows("SELECT * FROM incidents WHERE status != 'resolved' ORDER BY opened_at DESC LIMIT ?", (limit,))
    elif status:
        rows = store.rows("SELECT * FROM incidents WHERE status = ? ORDER BY opened_at DESC LIMIT ?", (status, limit))
    else:
        rows = store.rows("SELECT * FROM incidents ORDER BY opened_at DESC LIMIT ?", (limit,))
    counts = {r["status"]: r["n"] for r in store.rows("SELECT status, count(*) AS n FROM incidents GROUP BY status")}
    alerts = store.one("SELECT coalesce(sum(alert_count), 0) AS a FROM incidents")["a"]
    return {"incidents": rows, "counts": counts,
            "convergence": {"alerts": alerts, "incidents": sum(counts.values())}}


@incidents.post("")
def create_incident(body: IncidentIn, request: Request):
    now = time.time()
    with store.transaction() as conn:
        incident_id = conn.execute(
            """INSERT INTO incidents (fingerprint, title, service, severity, description, assignee, opened_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (f"manual:{now}", body.title, body.service, body.severity, body.description, body.assignee, now, now)).lastrowid
        store.add_event("user", "incident.opened", f"Incident opened by {session_info(request)[0]}",
                        severity=body.severity, service=body.service, incident_id=incident_id, conn=conn)
    incident = _incident_or_404(incident_id)
    alerting.notify(incident, "opened")
    return incident


@incidents.get("/{incident_id}")
def get_incident(incident_id: int):
    incident = _incident_or_404(incident_id)
    incident["timeline"] = store.rows("SELECT * FROM events WHERE incident_id = ? ORDER BY ts", (incident_id,))
    ids = incident["active_monitors"] or [0]
    incident["monitors"] = store.rows(
        f"SELECT id, name, kind, state, last_value, threshold, comparator, window_minutes FROM monitors "
        f"WHERE id IN ({','.join('?' * len(ids))})", ids)
    return incident


@incidents.patch("/{incident_id}")
def update_incident(incident_id: int, body: IncidentPatch, request: Request):
    incident = _incident_or_404(incident_id)
    user = session_info(request)[0]
    now = time.time()
    with store.transaction() as conn:
        if body.status and body.status != incident["status"]:
            extra = {"acknowledged": ", acknowledged_at = ?", "resolved": ", resolved_at = ?, active_monitors = '[]'"}
            sql = f"UPDATE incidents SET status = ?, updated_at = ?{extra.get(body.status, ', resolved_at = NULL')} WHERE id = ?"
            params = (body.status, now, now, incident_id) if body.status in extra else (body.status, now, incident_id)
            conn.execute(sql, params)
            store.add_event("user", f"incident.{body.status}", f"Status set to {body.status} by {user}",
                            service=incident["service"], incident_id=incident_id, conn=conn)
        if body.assignee is not None and body.assignee != incident["assignee"]:
            conn.execute("UPDATE incidents SET assignee = ?, updated_at = ? WHERE id = ?", (body.assignee, now, incident_id))
            store.add_event("user", "incident.assigned", f"Assigned to {body.assignee or 'nobody'} by {user}",
                            service=incident["service"], incident_id=incident_id, conn=conn)
        if body.severity and body.severity != incident["severity"]:
            conn.execute("UPDATE incidents SET severity = ?, updated_at = ? WHERE id = ?", (body.severity, now, incident_id))
            store.add_event("user", "incident.severity", f"Severity set to {body.severity} by {user}",
                            service=incident["service"], incident_id=incident_id, conn=conn)
    updated = _incident_or_404(incident_id)
    if body.status in ("acknowledged", "resolved") and body.status != incident["status"]:
        alerting.notify(updated, body.status)
    return updated


@incidents.post("/{incident_id}/notes")
def add_note(incident_id: int, body: NoteIn, request: Request):
    incident = _incident_or_404(incident_id)
    store.add_event("user", "incident.note", f"Note from {session_info(request)[0]}", message=body.text,
                    service=incident["service"], incident_id=incident_id)
    store.execute("UPDATE incidents SET updated_at = ? WHERE id = ?", (time.time(), incident_id))
    return {"ok": True}


def _rca_context(incident: dict) -> dict:
    """Deterministic evidence gathered around the incident window."""
    start = incident["opened_at"] - 15 * 60
    end = incident["resolved_at"] or time.time()
    params = {"start": int(start), "end": int(end), "svc": incident["service"]}
    svc = "AND ServiceName = {svc:String}" if incident["service"] else ""
    window = "Timestamp >= toDateTime({start:UInt32}) AND Timestamp <= toDateTime({end:UInt32})"
    red = ro_rows(f"""
        SELECT ServiceName AS service, count() AS requests, countIf(StatusCode = 'STATUS_CODE_ERROR') AS errors,
               round(quantile(0.95)(Duration) / 1e6, 1) AS p95_ms
        FROM otel.otel_traces WHERE {window} AND {TRAFFIC} GROUP BY service ORDER BY errors DESC""", params)
    failing_ops = ro_rows(f"""
        SELECT ServiceName AS service, SpanName AS operation, count() AS errors, any(StatusMessage) AS sample_message
        FROM otel.otel_traces WHERE {window} AND StatusCode = 'STATUS_CODE_ERROR'
          AND {NOT_PROBE}
        GROUP BY service, operation ORDER BY errors DESC LIMIT 8""", params)
    error_logs = ro_rows(f"""
        SELECT ServiceName AS service, replaceRegexpAll(Body, '[0-9]+', '#') AS pattern, count() AS count
        FROM otel.otel_logs WHERE {window} AND upper(SeverityText) IN ('ERROR', 'FATAL') {svc}
        GROUP BY service, pattern ORDER BY count DESC LIMIT 8""", params)
    # The likely origin is the deepest failing service: one that does not call another failing service.
    edges = ro_rows(f"""
        SELECT parent.ServiceName AS source, child.ServiceName AS target, count() AS calls,
               countIf(child.StatusCode = 'STATUS_CODE_ERROR') AS errors
        FROM (SELECT TraceId, ParentSpanId, ServiceName, StatusCode FROM otel.otel_traces
              WHERE {window} AND ParentSpanId != '') AS child
        INNER JOIN (SELECT TraceId, SpanId, ServiceName FROM otel.otel_traces WHERE {window}) AS parent
          ON child.TraceId = parent.TraceId AND child.ParentSpanId = parent.SpanId
        WHERE parent.ServiceName != child.ServiceName GROUP BY source, target ORDER BY calls DESC""", params)
    errors_by_service: dict[str, int] = {}
    for r in failing_ops:
        errors_by_service[r["service"]] = errors_by_service.get(r["service"], 0) + r["errors"]
    failing = set(errors_by_service)
    leaf = [s for s in failing if not any(e["source"] == s and e["target"] in failing for e in edges)]
    origin = max(leaf or failing, key=lambda s: errors_by_service[s]) if failing else None
    return {"window": {"start": start, "end": end}, "red": red, "failing_operations": failing_ops,
            "error_log_patterns": error_logs, "call_edges": edges, "likely_origin": origin}


def _deterministic_summary(incident: dict, ctx: dict) -> str:
    lines = [f"Incident #{incident['id']}: {incident['title']} ({incident['severity']})"]
    if ctx["likely_origin"]:
        lines.append(f"Likely origin: {ctx['likely_origin']} — deepest service with failing spans in the error path.")
    for op in ctx["failing_operations"][:3]:
        msg = f" — {op['sample_message']}" if op["sample_message"] else ""
        lines.append(f"• {op['service']} / {op['operation']}: {op['errors']} errors{msg}")
    for pat in ctx["error_log_patterns"][:3]:
        lines.append(f"• log ({pat['service']}, {pat['count']}x): {pat['pattern'][:160]}")
    if len(lines) == 1:
        lines.append("No failing spans or error logs were found in the incident window.")
    return "\n".join(lines)


def _wib(ts: float | None) -> str | None:
    """Epoch seconds as a readable Asia/Jakarta time for LLM prompts (models misread raw epochs)."""
    if ts is None:
        return None
    return dt.datetime.fromtimestamp(ts, dt.timezone(dt.timedelta(hours=7))).strftime("%Y-%m-%d %H:%M WIB")


@incidents.post("/{incident_id}/rca")
async def root_cause_analysis(incident_id: int, request: Request):
    """Evidence-based RCA, narrated by Gemini when an API key is configured."""
    from routers.chatbot import call_gemini
    incident = _incident_or_404(incident_id)
    ctx = await run_in_threadpool(_rca_context, incident)
    summary = _deterministic_summary(incident, ctx)
    engine = "rules"
    timeline = store.rows("SELECT ts, type, title, message FROM events WHERE incident_id = ? ORDER BY ts", (incident_id,))
    try:
        facts = {k: incident[k] for k in ('title', 'service', 'severity', 'status', 'description')}
        facts.update(opened=_wib(incident["opened_at"]), resolved=_wib(incident["resolved_at"]))
        events = [{**e, "ts": _wib(e["ts"])} for e in timeline[-30:]]
        evidence = {**ctx, "window": {k: _wib(v) for k, v in ctx["window"].items()}}
        summary = await call_gemini(f"""You are an SRE writing a root cause analysis for an incident.
All times are Asia/Jakarta (WIB, UTC+7); quote them exactly as given.
Incident: {json.dumps(facts)}
Timeline: {json.dumps(events, default=str)}
Evidence from traces and logs in the incident window: {json.dumps(evidence, default=str)}

Write: 1) What happened 2) Most likely root cause, citing the evidence 3) Impact 4) Three next steps.
Plain text, under 250 words. Never use placeholders such as [timestamp]. Say so when the evidence is inconclusive.""")
        engine = "gemini"
    except HTTPException:
        pass  # no key or provider error: keep the rule-based summary
    store.execute("UPDATE incidents SET rca = ?, updated_at = ? WHERE id = ?", (summary, time.time(), incident_id))
    store.add_event("ai", "incident.rca", f"Root cause analysis generated ({engine}) for {session_info(request)[0]}",
                    service=incident["service"], incident_id=incident_id)
    return {"summary": summary, "engine": engine, "evidence": ctx}


# ─────────────────────────────────────────────────────────────
# EVENTS (alerts, incidents, synthetics, deployments/changes)
# ─────────────────────────────────────────────────────────────
class EventIn(BaseModel):
    type: str = Field("change.deployment", pattern=r"^[a-z0-9_.-]{1,64}$")
    title: str = Field(min_length=1, max_length=300)
    service: str = Field("", max_length=200)
    severity: Severity = "info"
    message: str = Field("", max_length=5000)
    data: dict = {}


@events.get("")
def list_events(hours: int = Query(24, ge=1, le=720), source: str = "", service: str = "",
                type_prefix: str = Query("", alias="type"), limit: int = Query(300, ge=1, le=2000)):
    clauses, params = ["ts >= ?"], [time.time() - hours * 3600]
    for col, val in (("source", source), ("service", service)):
        if val:
            clauses.append(f"{col} = ?"); params.append(val)
    if type_prefix:
        clauses.append("type LIKE ?"); params.append(type_prefix + "%")
    params.append(limit)
    rows = store.rows(f"SELECT * FROM events WHERE {' AND '.join(clauses)} ORDER BY ts DESC LIMIT ?", params)
    return {"events": rows}


@events.post("")
def create_event(body: EventIn, request: Request):
    """Record a change (deployment, config change, feature flag) or any custom event."""
    user = session_info(request)[0]
    event_id = store.add_event(f"user:{user}", body.type, body.title, severity=body.severity,
                               service=body.service, message=body.message, data=body.data)
    return store.one("SELECT * FROM events WHERE id = ?", (event_id,))
