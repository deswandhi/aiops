"""Synthetic HTTP checks: scheduled probes with uptime and latency history."""
import time
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, field_validator

import alerting
import store

router = APIRouter()


class CheckIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    url: str = Field(min_length=8, max_length=2000)
    method: Literal["GET", "HEAD", "POST"] = "GET"
    expected_status: int = Field(200, ge=100, le=599)
    body_contains: str = Field("", max_length=500)
    timeout_seconds: float = Field(10, gt=0, le=60)
    interval_seconds: int = Field(60, ge=30, le=86400)
    service: str = Field("", max_length=200)
    enabled: bool = True

    @field_validator("url")
    @classmethod
    def http_only(cls, v: str) -> str:
        if not v.startswith(("http://", "https://")):
            raise ValueError("URL must start with http:// or https://")
        return v


def _check_or_404(check_id: int) -> dict:
    check = store.one("SELECT * FROM synthetics WHERE id = ?", (check_id,))
    if not check:
        raise HTTPException(404, "Synthetic check not found")
    return check


def _stats(check_id: int, hours: int) -> dict:
    since = time.time() - hours * 3600
    row = store.one("""SELECT count(*) AS runs, sum(ok) AS ok, avg(latency_ms) AS avg_ms, max(latency_ms) AS max_ms
                       FROM synthetic_results WHERE check_id = ? AND ts >= ?""", (check_id, since))
    runs = row["runs"] or 0
    return {"runs": runs, "uptime_pct": round(row["ok"] / runs * 100, 2) if runs else None,
            "avg_latency_ms": round(row["avg_ms"], 1) if row["avg_ms"] is not None else None,
            "max_latency_ms": row["max_ms"]}


@router.get("")
def list_checks(hours: int = Query(24, ge=1, le=168)):
    checks = store.rows("SELECT * FROM synthetics ORDER BY id")
    for c in checks:
        c.update(_stats(c["id"], hours))
        c["recent"] = store.rows("""SELECT ts, ok, latency_ms FROM synthetic_results WHERE check_id = ?
                                    ORDER BY ts DESC LIMIT 30""", (c["id"],))[::-1]
    return {"checks": checks, "hours": hours}


@router.get("/{check_id}")
def get_check(check_id: int, hours: int = Query(24, ge=1, le=168)):
    check = _check_or_404(check_id)
    check.update(_stats(check_id, hours))
    check["results"] = store.rows("""SELECT * FROM synthetic_results WHERE check_id = ? AND ts >= ?
                                     ORDER BY ts DESC LIMIT 500""", (check_id, time.time() - hours * 3600))
    return check


@router.post("")
def create_check(body: CheckIn):
    check_id = store.execute(
        """INSERT INTO synthetics (name, url, method, expected_status, body_contains, timeout_seconds,
           interval_seconds, service, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (body.name, body.url, body.method, body.expected_status, body.body_contains, body.timeout_seconds,
         body.interval_seconds, body.service, int(body.enabled), time.time()))
    return _check_or_404(check_id)


@router.put("/{check_id}")
def update_check(check_id: int, body: CheckIn):
    _check_or_404(check_id)
    store.execute(
        """UPDATE synthetics SET name = ?, url = ?, method = ?, expected_status = ?, body_contains = ?,
           timeout_seconds = ?, interval_seconds = ?, service = ?, enabled = ? WHERE id = ?""",
        (body.name, body.url, body.method, body.expected_status, body.body_contains, body.timeout_seconds,
         body.interval_seconds, body.service, int(body.enabled), check_id))
    return _check_or_404(check_id)


@router.delete("/{check_id}")
def delete_check(check_id: int):
    _check_or_404(check_id)
    with store.transaction() as conn:
        conn.execute("DELETE FROM synthetic_results WHERE check_id = ?", (check_id,))
        conn.execute("DELETE FROM synthetics WHERE id = ?", (check_id,))
    return {"ok": True}


@router.post("/{check_id}/run")
def run_now(check_id: int):
    return alerting.run_check(_check_or_404(check_id))
