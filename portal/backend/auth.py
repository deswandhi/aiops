"""Environment-backed login with revocable, eight-hour server-side sessions and admin/viewer roles."""
import hashlib
import secrets
import time
from collections import defaultdict

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from config import get_settings

router = APIRouter()
COOKIE = "aiops_session"
TTL = 8 * 60 * 60
sessions = {}
attempts = defaultdict(list)


class Credentials(BaseModel):
    username: str = Field(max_length=256)
    password: str = Field(max_length=1024)


def session_info(request: Request) -> tuple[str, str]:
    """Return (username, role) for a valid session; sessions without a role are admins."""
    token = request.cookies.get(COOKIE, "")
    session = sessions.get(token)
    if not session or session[1] <= time.time():
        sessions.pop(token, None)
        raise HTTPException(401, "Please sign in to continue")
    return session[0], session[2] if len(session) > 2 else "admin"


def require_session(request: Request):
    return session_info(request)[0]


def check_origin(request: Request):
    # Same-origin browser requests only; never trust forwarded host headers.
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/") not in {
        f"http://{request.headers.get('host')}",
        f"https://{request.headers.get('host')}",
    }:
        raise HTTPException(403, "Origin not allowed")


def _audit_login(request: Request, username: str, role: str, status: int):
    import store  # imported lazily: store depends on settings, auth is imported first
    try:
        store.execute("""INSERT INTO audit (ts, username, role, method, path, status, address)
                         VALUES (?, ?, ?, 'POST', '/api/auth/login', ?, ?)""",
                      (time.time(), username[:256], role, status, request.client.host if request.client else ""))
    except Exception:
        pass


@router.post("/login")
def login(credentials: Credentials, request: Request, response: Response):
    try:
        result = _login(credentials, request, response)
    except HTTPException as exc:
        _audit_login(request, credentials.username, "-", exc.status_code)
        raise
    _audit_login(request, credentials.username, result["role"], 200)
    return result


def _login(credentials: Credentials, request: Request, response: Response):
    check_origin(request)
    settings = get_settings()
    if not settings.portal_username or not settings.portal_password:
        raise HTTPException(503, "Portal login is not configured")
    now = time.time()
    for key in list(attempts):
        attempts[key] = [stamp for stamp in attempts[key] if stamp > now - 300]
        if not attempts[key]:
            del attempts[key]
    address = request.client.host if request.client else "unknown"
    if len(attempts[address]) >= 10:
        raise HTTPException(429, "Too many attempts. Try again in five minutes.")
    attempts[address].append(now)
    digest = lambda value: hashlib.sha256(value.encode()).digest()
    accounts = [(settings.portal_username, settings.portal_password, "admin")]
    if settings.portal_viewer_username and settings.portal_viewer_password:
        accounts.append((settings.portal_viewer_username, settings.portal_viewer_password, "viewer"))
    role = None
    for username, password, account_role in accounts:
        valid_user = secrets.compare_digest(digest(credentials.username), digest(username))
        valid_password = secrets.compare_digest(digest(credentials.password), digest(password))
        if valid_user and valid_password:
            role = account_role
    if role is None:
        raise HTTPException(401, "Incorrect username or password")
    for token, session in list(sessions.items()):
        if session[1] <= now:
            del sessions[token]
    sessions.pop(request.cookies.get(COOKIE, ""), None)
    token = secrets.token_urlsafe(32)
    sessions[token] = (credentials.username, now + TTL, role)
    response.set_cookie(COOKIE, token, max_age=TTL, httponly=True,
                        secure=settings.portal_cookie_secure, samesite="strict", path="/api")
    response.headers["Cache-Control"] = "no-store"
    return {"username": credentials.username, "role": role}


@router.get("/session")
def session(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    username, role = session_info(request)
    return {"username": username, "role": role}


@router.post("/logout")
def logout(request: Request, response: Response):
    check_origin(request)
    sessions.pop(request.cookies.get(COOKIE, ""), None)
    response.delete_cookie(COOKIE, path="/api")
    return {"ok": True}
