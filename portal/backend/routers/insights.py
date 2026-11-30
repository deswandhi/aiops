"""AI Insights feed: automatically detected anomalies, their origin, impact, evidence and AI narrative."""
import datetime as dt
import json
import time
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

import alerting
import insights as engine
import store
from auth import session_info
from db import ro_rows
from masking import mask
from routers.apm import NOT_PROBE

router = APIRouter()

RANK = {"critical": 3, "high": 2, "medium": 1}
SERVICE_KINDS = {"error_rate", "latency", "traffic_drop", "log_surge", "new_log_pattern"}


def _public(row: dict, with_series: bool = True) -> dict:
    data = row["data"] if isinstance(row["data"], dict) else json.loads(row["data"] or "{}")
    out = {k: v for k, v in row.items() if k not in ("data", "fingerprint")}
    out["data"] = data if with_series else {k: v for k, v in data.items() if k != "series"}
    out["duration_s"] = (row["end_ts"] - row["start_ts"]) if row["kind"] != "capacity_forecast" else None
    out["series"] = data.get("series", []) if with_series else None
    return out


@router.get("")
async def list_insights(
    hours: int = Query(24, ge=1, le=336),
    status: Literal["all", "ongoing", "resolved"] = "all",
    category: str = "",
    severity: str = "",
    service: str = "",
    include_muted: bool = False,
):
    await run_in_threadpool(engine.maybe_scan)
    clauses, params = ["end_ts >= ?"], [time.time() - hours * 3600]
    if status != "all":
        clauses.append("ongoing = ?"); params.append(1 if status == "ongoing" else 0)
    for col, val in (("category", category), ("severity", severity), ("service", service)):
        if val:
            clauses.append(f"{col} = ?"); params.append(val)
    if not include_muted:
        clauses.append("state != 'muted'")
    rows = store.rows(f"SELECT * FROM insights WHERE {' AND '.join(clauses)}", params)
    rows.sort(key=lambda r: (-r["ongoing"], -r["start_ts"]))
    items = [_public(r) for r in rows]
    # Facets and headline numbers come from the unfiltered window, like a search sidebar.
    window = [r for r in store.rows("SELECT * FROM insights WHERE end_ts >= ? AND state != 'muted'",
                                    (time.time() - hours * 3600,))]
    facets = {k: {} for k in ("category", "severity", "service")}
    for r in window:
        for k in facets:
            facets[k][r[k]] = facets[k].get(r[k], 0) + 1
    groups = {}
    for r in window:
        g = (r["data"] or {}).get("group") if isinstance(r["data"], dict) else None
        if g:
            groups.setdefault(g, []).append(r)
    return {
        "insights": items,
        "summary": {
            "total": len(window),
            "ongoing": sum(r["ongoing"] for r in window),
            "critical": sum(1 for r in window if r["severity"] == "critical"),
            "services_affected": len({r["service"] for r in window if r["kind"] in SERVICE_KINDS}),
            "correlated_groups": sum(1 for g in groups.values() if len(g) > 1),
            "noise_reduction": f"{len(window)} signals → {len(groups) or len(window)} stories",
        },
        "facets": facets,
        "scanned_at": engine.last_scan(),
        "hours": hours,
    }


@router.post("/scan")
async def run_scan():
    return await run_in_threadpool(engine.scan)


def _insight_or_404(iid: int) -> dict:
    row = engine.get(iid)
    if not row:
        raise HTTPException(404, "Insight not found")
    return row


def _evidence(row: dict) -> dict:
    """Live evidence around the episode: failing operations, slow operations, error logs, example traces."""
    pad = 300
    params = {"start": int(row["start_ts"] - pad), "end": int(row["end_ts"] + 60), "svc": row["service"]}
    window = "Timestamp >= toDateTime({start:UInt32}) AND Timestamp <= toDateTime({end:UInt32})"
    ev: dict = {}
    if row["kind"] in ("error_rate", "latency", "traffic_drop", "log_surge"):
        ev["operations"] = ro_rows(f"""
            SELECT SpanName AS operation, count() AS calls, countIf(StatusCode = 'STATUS_CODE_ERROR') AS errors,
                   round(quantile(0.95)(Duration) / 1e6, 1) AS p95_ms, any(StatusMessage) AS sample_message
            FROM otel.otel_traces WHERE {window} AND ServiceName = {{svc:String}} AND {NOT_PROBE}
            GROUP BY operation ORDER BY {'errors' if row['kind'] != 'latency' else 'p95_ms'} DESC LIMIT 6""", params)
        order = "Duration DESC" if row["kind"] == "latency" else "Timestamp DESC"
        status = "" if row["kind"] == "latency" else "AND StatusCode = 'STATUS_CODE_ERROR'"
        ev["traces"] = ro_rows(f"""
            SELECT TraceId AS trace_id, SpanName AS operation, round(Duration / 1e6, 1) AS duration_ms,
                   StatusCode = 'STATUS_CODE_ERROR' AS error, toString(Timestamp) AS ts, StatusMessage AS message
            FROM otel.otel_traces WHERE {window} AND ServiceName = {{svc:String}} {status}
              AND Timestamp >= toDateTime({{start:UInt32}} + {pad}) AND {NOT_PROBE}
            ORDER BY {order} LIMIT 6""", params)
        # Downstream calls made by this service during the episode: where did its time and errors go?
        ev["downstream"] = ro_rows(f"""
            SELECT child.ServiceName AS service, child.SpanName AS operation, count() AS calls,
                   countIf(child.StatusCode = 'STATUS_CODE_ERROR') AS errors, round(quantile(0.95)(child.Duration) / 1e6, 1) AS p95_ms
            FROM (SELECT TraceId, ParentSpanId, ServiceName, SpanName, StatusCode, Duration FROM otel.otel_traces
                  WHERE {window} AND ParentSpanId != '') AS child
            INNER JOIN (SELECT TraceId, SpanId, ServiceName FROM otel.otel_traces WHERE {window} AND ServiceName = {{svc:String}}) AS parent
              ON child.TraceId = parent.TraceId AND child.ParentSpanId = parent.SpanId
            WHERE child.ServiceName != {{svc:String}}
            GROUP BY service, operation ORDER BY errors DESC, p95_ms DESC LIMIT 5""", params)
    if row["kind"] in ("error_rate", "latency", "log_surge", "new_log_pattern", "traffic_drop"):
        logs = ro_rows(f"""
            SELECT replaceRegexpAll(Body, '[0-9]+', '#') AS pattern, upper(SeverityText) AS severity, count() AS count,
                   any(Body) AS sample, any(TraceId) AS trace_id
            FROM otel.otel_logs WHERE {window} AND ResourceAttributes['service.name'] = {{svc:String}}
              AND upper(SeverityText) IN ('ERROR', 'FATAL', 'WARN', 'WARNING')
            GROUP BY pattern, severity ORDER BY count DESC LIMIT 6""", params)
        for l in logs:
            l["pattern"] = mask(l["pattern"])[:240]
            l["sample"] = mask(str(l["sample"]))[:400]
        ev["logs"] = logs
    for op in ev.get("operations", []):
        op["sample_message"] = mask(op["sample_message"] or "")[:200]
    for t in ev.get("traces", []):
        t["message"] = mask(t["message"] or "")[:200]
    ev["changes"] = store.rows(
        """SELECT ts, type, title, service FROM events WHERE ts BETWEEN ? AND ? AND type LIKE 'change.%'
           AND (service = ? OR service = '') ORDER BY ts DESC LIMIT 5""",
        (row["start_ts"] - 3600, row["end_ts"], row["service"]))
    return ev


NEXT_STEPS = {
    "error_rate": ["Open the failing operations below and read the error messages on the example traces.",
                   "Check the origin service's dependencies (database, payment gateway, cache) for errors in the same window.",
                   "If a deployment or config change happened just before the start, roll it back first.",
                   "Declare an incident if customer-facing checkout is affected."],
    "latency": ["Look at the slowest example traces to see which span adds the time.",
               "Compare the downstream p95 of the origin service with its usual value.",
               "Check host CPU/memory and connection pools of the origin service.",
               "Consider scaling out or shedding load while the cause is fixed."],
    "traffic_drop": ["Confirm whether upstream clients or the load balancer stopped sending traffic.",
                     "Check synthetic checks and DNS/ingress health for the service.",
                     "Verify that the service did not crash or restart (pod/container events)."],
    "log_surge": ["Review the top error log patterns below and their linked traces.",
                  "Correlate with the error rate of the same service in the same window.",
                  "Create a log monitor for the dominant pattern if it is a known failure mode."],
    "new_log_pattern": ["Read the sample message — new patterns often follow a release or new dependency failure.",
                        "Check recent changes in the event stream for this service.",
                        "If expected, mute this insight; otherwise create a log monitor for it."],
    "host_load": ["Identify the processes or containers consuming CPU on this host.",
                  "Check whether request volume rose at the same time (expected load) or not (runaway process)."],
    "host_memory": ["Find the container whose memory grew; look for leaks or oversized caches.",
                    "Compare with recent deployments on this host."],
    "capacity_forecast": ["Plan capacity before the projected date: add memory or rebalance workloads.",
                          "Look for a leak if growth is linear without a matching traffic increase.",
                          "Create a monitor on memory usage at 85% to get an early warning."],
}


@router.get("/{iid}")
async def get_insight(iid: int):
    row = _insight_or_404(iid)
    out = _public(row)
    try:
        out["evidence"] = await run_in_threadpool(_evidence, row)
    except Exception as exc:
        out["evidence"] = {"error": str(exc)}
    group = out["data"].get("group")
    related = [r for r in store.rows("SELECT * FROM insights WHERE id != ? AND start_ts <= ? AND end_ts >= ?",
                                     (iid, row["end_ts"] + 300, row["start_ts"] - 300))
               if isinstance(r["data"], dict) and r["data"].get("group") == group] if group else []
    out["related"] = [_public(r, with_series=False) for r in sorted(related, key=lambda r: -RANK.get(r["severity"], 0))]
    out["next_steps"] = NEXT_STEPS.get(row["kind"], [])
    if row["incident_id"]:
        out["incident"] = store.one("SELECT id, title, status, severity FROM incidents WHERE id = ?", (row["incident_id"],))
    return out


def _wib(ts: float) -> str:
    return dt.datetime.fromtimestamp(ts, dt.timezone(dt.timedelta(hours=7))).strftime("%d %b %H:%M WIB")


def _rules_explanation(row: dict, ev: dict) -> str:
    d = row["data"]
    rc = d.get("root_cause") or {}
    when = f"{_wib(row['start_ts'])} – {'now' if row['ongoing'] else _wib(row['end_ts'])}"
    lines = [f"What happened: {row['summary']} ({when})."]
    if rc.get("service"):
        lines.append(f"Likely origin: {rc['service']}. {rc.get('reason', '')}")
    ops = [o for o in ev.get("operations", []) if o.get("errors")] or ev.get("operations", [])
    if ops:
        o = ops[0]
        msg = f" — “{o['sample_message']}”" if o.get("sample_message") else ""
        lines.append(f"Main signal: {o['operation']} ({o['errors']} errors, p95 {o['p95_ms']} ms){msg}.")
    dn = [x for x in ev.get("downstream", []) if x.get("errors")]
    if dn:
        lines.append(f"Downstream: {dn[0]['service']} / {dn[0]['operation']} failed {dn[0]['errors']} times.")
    if ev.get("logs"):
        lines.append(f"Top log pattern ({ev['logs'][0]['count']}x): {ev['logs'][0]['pattern'][:160]}")
    if d.get("impacted_services"):
        lines.append(f"Impact: callers {', '.join(d['impacted_services'])} are exposed to this.")
    return "\n".join(lines)


@router.post("/{iid}/explain")
async def explain(iid: int, refresh: bool = False):
    """Root-cause narrative: Gemini over the evidence when configured, rules otherwise. Cached per insight."""
    from routers.chatbot import call_gemini
    row = _insight_or_404(iid)
    if row["explanation"] and not refresh:
        return {"explanation": row["explanation"], "engine": row["explanation_engine"], "cached": True}
    ev = await run_in_threadpool(_evidence, row)
    text, eng = _rules_explanation(row, ev), "rules"
    try:
        facts = {k: row[k] for k in ("title", "summary", "service", "severity", "kind", "baseline", "peak", "unit")}
        facts.update(start=_wib(row["start_ts"]), end="ongoing" if row["ongoing"] else _wib(row["end_ts"]),
                     root_cause=row["data"].get("root_cause"), impacted=row["data"].get("impacted_services"))
        related = [{"title": r["title"], "summary": r["summary"]} for r in store.rows(
            "SELECT title, summary, data FROM insights WHERE id != ? AND start_ts <= ? AND end_ts >= ?",
            (iid, row["end_ts"] + 300, row["start_ts"] - 300))][:8]
        text = await call_gemini(f"""You are the AIOps assistant of an observability platform, explaining an automatically detected anomaly to an on-call engineer.
All times are Asia/Jakarta (WIB). Use only the evidence below; say so when it is inconclusive.
Anomaly: {json.dumps(facts, default=str)}
Other anomalies at the same time: {json.dumps(related, default=str)}
Evidence (operations, example traces, downstream calls, error logs, recent changes): {json.dumps(ev, default=str)[:12000]}

Answer in plain text with exactly these headings, under 220 words in total:
Summary: one sentence.
Probable root cause: cite the specific operation, dependency or log message.
Impact: who or what is affected.
Recommended actions: 3 numbered, concrete steps.""", max_tokens=1200, thinking_budget=0)
        if not text.strip():
            raise ValueError("empty LLM answer")
        eng = "gemini"
    except HTTPException:
        pass
    except Exception:
        pass
    store.execute("UPDATE insights SET explanation = ?, explanation_engine = ? WHERE id = ?", (text, eng, iid))
    return {"explanation": text, "engine": eng, "cached": False}


class StateIn(BaseModel):
    state: Literal["open", "acknowledged", "muted"]


@router.patch("/{iid}")
def set_state(iid: int, body: StateIn, request: Request):
    row = _insight_or_404(iid)
    store.execute("UPDATE insights SET state = ? WHERE id = ?", (body.state, iid))
    store.add_event("user", f"insight.{body.state}", f"Insight “{row['title']}” {body.state} by {session_info(request)[0]}",
                    service=row["service"], data={"insight_id": iid})
    return _public(_insight_or_404(iid), with_series=False)


@router.post("/{iid}/incident")
def declare_incident(iid: int, request: Request):
    row = _insight_or_404(iid)
    if row["incident_id"]:
        return store.one("SELECT * FROM incidents WHERE id = ?", (row["incident_id"],))
    now = time.time()
    sev = {"critical": "critical", "high": "high"}.get(row["severity"], "medium")
    rc = (row["data"].get("root_cause") or {}).get("service")
    desc = row["summary"] + (f"\nLikely origin (AI Insights): {rc}." if rc else "") + \
        (f"\n\nAI analysis:\n{row['explanation']}" if row["explanation"] else "")
    with store.transaction() as conn:
        incident_id = conn.execute(
            """INSERT INTO incidents (fingerprint, title, service, severity, description, rca, opened_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (f"insight:{iid}", row["title"], row["service"], sev, desc, row["explanation"] or "", now, now)).lastrowid
        conn.execute("UPDATE insights SET incident_id = ?, state = 'acknowledged' WHERE id = ?", (incident_id, iid))
        store.add_event("ai", "incident.opened", f"Incident declared from AI insight by {session_info(request)[0]}",
                        severity=sev, service=row["service"], incident_id=incident_id, data={"insight_id": iid}, conn=conn)
    incident = store.one("SELECT * FROM incidents WHERE id = ?", (incident_id,))
    alerting.notify(incident, "opened")
    return incident
