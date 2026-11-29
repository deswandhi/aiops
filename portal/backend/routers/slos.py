"""Service level objectives computed from server spans, with error budget and burn rate."""
import time
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, model_validator

import store
from db import ro_rows
from routers.apm import requests_rollup

router = APIRouter()


class SloIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    service: str = Field(min_length=1, max_length=200)
    span_name: str = Field("", max_length=300)
    sli: Literal["availability", "latency"] = "availability"
    target: float = Field(gt=0, lt=100)
    latency_ms: float = Field(0, ge=0)
    window_days: int = Field(1, ge=1, le=30)

    @model_validator(mode="after")
    def latency_needs_threshold(self):
        if self.sli == "latency" and self.latency_ms <= 0:
            raise ValueError("latency SLOs need latency_ms > 0")
        return self


def _good_expr(slo: dict) -> str:
    if slo["sli"] == "latency":
        return "dur <= {lat_ns:UInt64}"
    return "NOT err"


def evaluate(slo: dict, with_series: bool = False) -> dict:
    params = {"svc": slo["service"], "op": slo["span_name"], "days": slo["window_days"],
              "lat_ns": int(slo["latency_ms"] * 1e6)}
    op = "AND SpanName = {op:String}" if slo["span_name"] else ""
    requests = requests_rollup("Timestamp >= now() - INTERVAL {days:UInt32} DAY",
                               "AND ServiceName = {svc:String}", op)
    good = _good_expr(slo)
    row = ro_rows(f"""
        SELECT count() AS total, countIf({good}) AS good,
               countIf(ts >= now() - INTERVAL 1 HOUR) AS total_1h,
               countIf({good} AND ts >= now() - INTERVAL 1 HOUR) AS good_1h,
               toUnixTimestamp(min(ts)) AS oldest
        FROM ({requests})
    """, params)[0]
    allowed = 1 - slo["target"] / 100
    sli = row["good"] / row["total"] * 100 if row["total"] else None
    sli_1h = row["good_1h"] / row["total_1h"] * 100 if row["total_1h"] else None
    consumed = (1 - sli / 100) / allowed if sli is not None else None
    burn_1h = (1 - sli_1h / 100) / allowed if sli_1h is not None else None
    remaining = None if consumed is None else round((1 - consumed) * 100, 2)
    if sli is None:
        status = "no_data"
    elif sli < slo["target"]:
        status = "breached"
    elif (burn_1h or 0) > 2 or (remaining is not None and remaining < 25):
        status = "at_risk"
    else:
        status = "healthy"
    covered_hours = (time.time() - row["oldest"]) / 3600 if row["total"] else 0
    out = {**slo, "current": None if sli is None else round(sli, 3),
           "current_1h": None if sli_1h is None else round(sli_1h, 3),
           "error_budget_remaining_pct": remaining, "burn_rate_1h": None if burn_1h is None else round(burn_1h, 2),
           "total_events": row["total"], "bad_events": row["total"] - row["good"],
           "allowed_bad_events": round(row["total"] * allowed), "status": status,
           "data_coverage_hours": round(min(covered_hours, slo["window_days"] * 24), 1)}
    if with_series:
        series = ro_rows(f"""
            SELECT toString(toStartOfHour(ts)) AS hour, count() AS total, countIf({good}) AS good
            FROM ({requests}) GROUP BY hour ORDER BY hour""", params)
        burned = 0
        budget = max(row["total"] * allowed, 1)
        for p in series:
            p["ts"] = p.pop("hour")
            p["sli"] = round(p["good"] / p["total"] * 100, 3) if p["total"] else None
            burned += p["total"] - p["good"]
            p["budget_remaining_pct"] = round((1 - burned / budget) * 100, 2)
        out["series"] = series
    return out


@router.get("")
def list_slos():
    return {"slos": [evaluate(s) for s in store.rows("SELECT * FROM slos ORDER BY id")]}


@router.get("/{slo_id}")
def get_slo(slo_id: int):
    slo = store.one("SELECT * FROM slos WHERE id = ?", (slo_id,))
    if not slo:
        raise HTTPException(404, "SLO not found")
    return evaluate(slo, with_series=True)


@router.post("")
def create_slo(body: SloIn):
    slo_id = store.execute(
        """INSERT INTO slos (name, service, span_name, sli, target, latency_ms, window_days, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (body.name, body.service, body.span_name, body.sli, body.target, body.latency_ms, body.window_days, time.time()))
    return get_slo(slo_id)


@router.delete("/{slo_id}")
def delete_slo(slo_id: int):
    if not store.one("SELECT id FROM slos WHERE id = ?", (slo_id,)):
        raise HTTPException(404, "SLO not found")
    store.execute("DELETE FROM slos WHERE id = ?", (slo_id,))
    return {"ok": True}
