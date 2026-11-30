import asyncio
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from auth import router as auth_router, session_info, check_origin
from fastapi import HTTPException
from dotenv import load_dotenv

import alerting
import insights
import store
from config import get_settings
from routers import health, predictive, detective, diagnostic, chatbot
from routers import apm, explorer, infra, monitors, slos, synthetics, security, usage
from routers import insights as insights_router

load_dotenv()
log = logging.getLogger("aiops")


async def evaluator_loop():
    interval = max(15, get_settings().aiops_evaluator_interval_seconds)
    while True:
        try:
            await run_in_threadpool(alerting.tick)
        except Exception:
            log.exception("evaluator tick failed")
        try:
            # Always-on AI Insights: re-learn baselines and detect anomalies across all telemetry.
            await run_in_threadpool(insights.maybe_scan, 110)
        except Exception:
            log.exception("insights scan failed")
        await asyncio.sleep(interval)


@asynccontextmanager
async def lifespan(app: FastAPI):
    store.connect()
    alerting.seed_defaults()
    task = asyncio.create_task(evaluator_loop()) if get_settings().aiops_evaluator_enabled else None
    yield
    if task:
        task.cancel()


app = FastAPI(
    title="Tando API",
    description="Tando membantu tim memahami sinyal, mengenali gangguan, dan mengambil tindakan melalui AIOps. Pahami sinyal, tangani lebih awal.",
    version="2.0.0",
    lifespan=lifespan,
)

app.include_router(auth_router, prefix="/api/auth", tags=["Authentication"])

PUBLIC = {"/api/auth/login", "/api/auth/session", "/api/auth/logout"}
# POST endpoints that only read data, so viewers may call them.
VIEWER_POSTS = {"/api/chatbot/chat", "/api/diagnostic/summarize", "/api/monitors/preview"}
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def _audit(request: Request, username: str, role: str, status: int):
    try:
        store.execute("""INSERT INTO audit (ts, username, role, method, path, status, address)
                         VALUES (?, ?, ?, ?, ?, ?, ?)""",
                      (time.time(), username, role, request.method, request.url.path, status,
                       request.client.host if request.client else ""))
    except Exception:
        log.exception("audit write failed")


@app.middleware("http")
async def protect_api(request: Request, call_next):
    path = request.url.path
    username, role = "-", "-"
    viewer_post = path in VIEWER_POSTS or (path.startswith("/api/insights/") and path.endswith("/explain"))
    if path.startswith("/api/") and path not in PUBLIC:
        try:
            username, role = session_info(request)
            if request.method not in SAFE_METHODS:
                check_origin(request)
                if role != "admin" and not viewer_post:
                    raise HTTPException(403, "Your role is read-only")
        except HTTPException as exc:
            if exc.status_code == 403:
                _audit(request, username, role, 403)
            return JSONResponse({"detail": exc.detail}, status_code=exc.status_code)
    response = await call_next(request)
    if path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
        if request.method not in SAFE_METHODS and path != "/api/auth/login":  # login audits itself
            _audit(request, username, role, response.status_code)
    return response


# ── Routers ───────────────────────────────────────────────────
app.include_router(health.router,      prefix="/api/health",      tags=["Health"])
app.include_router(predictive.router,  prefix="/api/predictive",  tags=["Predictive"])
app.include_router(detective.router,   prefix="/api/detective",   tags=["Detective"])
app.include_router(diagnostic.router,  prefix="/api/diagnostic",  tags=["Diagnostic"])
app.include_router(chatbot.router,     prefix="/api/chatbot",     tags=["Chatbot"])
app.include_router(insights_router.router, prefix="/api/insights", tags=["AI Insights"])
app.include_router(apm.router,         prefix="/api/apm",         tags=["APM"])
app.include_router(explorer.router,    prefix="/api/explorer",    tags=["Explorer"])
app.include_router(infra.router,       prefix="/api/infra",       tags=["Infrastructure"])
app.include_router(monitors.monitors,  prefix="/api/monitors",    tags=["Monitors"])
app.include_router(monitors.incidents, prefix="/api/incidents",   tags=["Incidents"])
app.include_router(monitors.events,    prefix="/api/events",      tags=["Events"])
app.include_router(slos.router,        prefix="/api/slos",        tags=["SLOs"])
app.include_router(synthetics.router,  prefix="/api/synthetics",  tags=["Synthetics"])
app.include_router(security.router,    prefix="/api/security",    tags=["Security"])
app.include_router(usage.router,       prefix="/api/usage",       tags=["Usage"])


@app.get("/")
async def root():
    return {
        "service": "Tando API",
        "version": "2.0.0",
        "pages": {
            "predictive":  "/api/predictive",
            "detective":   "/api/detective",
            "diagnostic":  "/api/diagnostic",
            "chatbot":     "/api/chatbot",
            "apm":         "/api/apm/services",
            "explorer":    "/api/explorer",
            "infra":       "/api/infra/hosts",
            "monitors":    "/api/monitors",
            "incidents":   "/api/incidents",
            "events":      "/api/events",
            "slos":        "/api/slos",
            "synthetics":  "/api/synthetics",
            "security":    "/api/security/scan",
            "usage":       "/api/usage",
        }
    }
