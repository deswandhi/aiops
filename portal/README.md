# web-portal-for-grafana-otel-demo
### Portal sign-in

The landing page requires sign-in before mounting the dashboard. All telemetry API
routes require a valid server-side session. Configure the repository root `.env`:

```dotenv
PORTAL_USERNAME=admin
PORTAL_PASSWORD=<unique-strong-password>
PORTAL_COOKIE_SECURE=true
```

Both Compose configurations read these values on the backend only. Never use a
`NEXT_PUBLIC_` variable for credentials. Set `PORTAL_COOKIE_SECURE=false` only when
testing over local HTTP; the HTTPS deployment should keep it `true`. Recreate the
backend after changing credentials. Missing credentials disable login.

Sessions expire after eight hours and are revoked on sign-out. Sessions are kept
in memory, so restarting the backend signs everyone out. Run one backend worker;
multiple workers or replicas require a shared session store. Login attempts are
limited to ten per five minutes per connecting address (the frontend proxy shares
an address). Frontend and API must be served through the same origin via nginx.
The standalone backend uses `.env` in its working directory when run without Compose.

Build the updated portal with `docker compose up -d --build aiops-backend aiops-frontend`.

### Roles and audit

`PORTAL_USERNAME` is the **admin** account. Set `PORTAL_VIEWER_USERNAME` and
`PORTAL_VIEWER_PASSWORD` to add a **viewer** account. Viewers can open every page but
cannot create, change, or delete anything. The backend enforces this; read-only POST
endpoints (chat, AI summary, monitor preview) stay available to viewers. Every change
and every login attempt is recorded in the audit trail (Govern → Security).

### Monitors, incidents, and notifications

A background loop in the backend evaluates enabled monitors and synthetic checks every
`AIOPS_EVALUATOR_INTERVAL_SECONDS` (default 60). Alerts for the same service converge
into one incident; it resolves itself when all of its monitors recover. Set
`ALERT_WEBHOOK_URL` (or a per-monitor webhook) to a Slack-compatible incoming webhook to
be notified when incidents open, escalate, are acknowledged, or resolve. Platform state
is stored in SQLite at `AIOPS_DB_PATH` (default `/data/aiops.db`, on the `aiops-data`
volume). CI/CD can mark deployments with `POST /api/events` using an admin session.

Synthetic checks are sent from the backend container, so they can reach internal
service names. Only admins can create them.

### Tests

Run `python -m unittest test_auth test_platform` in the backend environment. The tests
use an in-memory store and do not need ClickHouse.
