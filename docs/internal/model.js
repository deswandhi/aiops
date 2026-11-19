/* Single source of truth for the documentation diagrams.
   COMPONENTS: what the inspector shows when a box is clicked.
   DIAGRAMS:   box positions, connections and step-through flows.
   Facts are taken from compose.recovered.json (the live deployment),
   /etc/caddy/Caddyfile, observability/*, and portal/* as of 2026-11-19. */
window.COMPONENTS = {
  /* ── people and external systems ── */
  browser: { name: "Portal users (browser)", type: "Actor", role: "SREs and NOC staff sign in to the Sahabat Ops portal. <b>admin</b> can change monitors, incidents, SLOs and checks; <b>viewer</b> is read-only.",
    tech: "Any modern browser", network: "HTTPS to aiops.iohtechco.com and grafana.aiops.iohtechco.com" },
  cicd: { name: "CI/CD pipeline", type: "Actor", role: "Marks deployments and changes on the event stream with <code>POST /api/events</code> so they appear next to alerts.",
    network: "HTTPS through Caddy", config: "Needs an admin session cookie (there are no API tokens yet)." },
  letsencrypt: { name: "Let's Encrypt (ACME)", type: "External service", role: "Issues and renews the TLS certificates Caddy serves for both domains.",
    network: "Outbound HTTPS from Caddy; inbound HTTP-01 / TLS-ALPN-01 validation on ports 80/443", data: "Certificates stored in the host Caddy data directory (<code>/var/lib/caddy</code>)" },
  gemini: { name: "Google Gemini API", type: "External SaaS", role: "LLM used for NL→SQL chat, incident summaries and RCA narration. Optional: without a key, RCA falls back to the rule-based summary and chat is unavailable.",
    tech: "gemini-2.5-flash, REST <code>generateContent</code>", network: "Outbound HTTPS 443 to generativelanguage.googleapis.com", config: "<code>GEMINI_API_KEY</code>",
    notes: "Prompts include telemetry samples (rows, log patterns, span names). Review data-sharing policy before enabling in production.", risk: true },
  slack: { name: "Slack-compatible webhook", type: "External service", role: "Receives incident notifications: opened, escalated, acknowledged, resolved.",
    network: "Outbound HTTPS POST (5 s timeout)", config: "<code>ALERT_WEBHOOK_URL</code> globally, or <code>webhook_url</code> per monitor" },
  clickhouse: { name: "ClickHouse — otel database", type: "Data store (external VM)", role: "System of record for all telemetry: traces, logs and metrics written by the OTel Collector. The portal only reads from it.",
    tech: "ClickHouse (25.3 in the local profile)", image: "clickhouse/clickhouse-server:25.3 (local-db profile only)",
    ports: "9000 native TCP (collector writes) · 8123 HTTP (backend reads)", network: "Deployed host: remote server set by <code>CLICKHOUSE_HOST</code> / <code>CLICKHOUSE_ENDPOINT</code> in .env. Standalone: container <code>clickhouse</code>.",
    data: "<code>otel_traces</code>, <code>otel_logs</code>, <code>otel_metrics_sum|gauge|histogram</code> (+ summary/exp-histogram). Live TTL is 3 days.",
    config: "<code>CLICKHOUSE_USER</code>, <code>CLICKHOUSE_PASSWORD</code>", notes: "Traffic between the VM and the external ClickHouse host leaves the Docker network. Confirm it is on a private network or firewalled to this VM only.", risk: true },

  /* ── edge & presentation ── */
  caddy: { name: "Caddy reverse proxy (host)", type: "systemd service · edge", role: "Runs on the VM itself, not in Docker. Terminates TLS, compresses responses (zstd/gzip) and routes by host name: <code>aiops.iohtechco.com → 127.0.0.1:13001</code> (aiops-frontend; <code>/docs/*</code> → these docs from <code>/var/www/aiops-docs</code>; <code>/docs/internal/*</code> behind basic auth), <code>grafana.aiops.iohtechco.com → 127.0.0.1:13000</code> (Grafana).",
    tech: "Caddy v2.11.2", ports: "80, 443/tcp, 443/udp (HTTP/3) on the host", source: "/etc/caddy/Caddyfile (managed on the host, outside the repo)", data: "Certificates in /var/lib/caddy",
    notes: "Shared with other sites on this VM (CRM and sahabat-docs.iohtechco.com). Reload with <code>sudo systemctl reload caddy</code> after <code>caddy validate</code>; a bad config affects every site." },
  portal: { name: "Portal UI (aiops-frontend)", type: "Container · presentation", role: "Next.js 16 / React 19 app exported as static files and served by nginx. <code>/</code> is the public product homepage; <code>/login</code> is the signed-in portal. nginx also proxies <code>/api/*</code> to the backend so UI and API share one origin (required by the cookie and origin checks).",
    tech: "Next.js 16.2 (output: export), React 19.2, Tailwind 4, Chart.js 4, lucide-react", image: "aiops-recovery/aiops-frontend:20261119-landing (built from portal/frontend, node:20-alpine → nginx:alpine)",
    ports: "80 in container · host 127.0.0.1:13001", source: "portal/frontend/src, portal/frontend/nginx.conf",
    config: "No runtime config. API base is the relative path <code>/api</code>." },
  grafana: { name: "Grafana", type: "Container · presentation", role: "Custom dashboards and ad-hoc exploration over Prometheus, Tempo and Loki, with trace↔log↔metric links provisioned.",
    image: "aiops-recovery/grafana:20261116 (Grafana 10.3.0)", ports: "3000 in container · host 127.0.0.1:13000", data: "Volume grafana-data", source: "observability/grafana/provisioning",
    config: "<code>GRAFANA_ADMIN_PASSWORD</code>; anonymous access enabled with role Viewer; root URL https://grafana.aiops.iohtechco.com/",
    notes: "Anonymous Viewer access is on, and the domain is public. Anyone who can reach it can read dashboards and query telemetry.", risk: true },

  /* ── backend modules ── */
  platform: { name: "Sahabat Ops AIOps platform", type: "System", role: "One Docker Compose deployment on a single VM: the Sahabat Ops portal (UI + FastAPI backend), Grafana with Prometheus/Tempo/Loki, the OpenTelemetry Collector, and demo workloads. Telemetry is warehoused in ClickHouse.",
    source: "compose.recovered.json (project aiops)" },
  backend: { name: "aiops-backend", type: "Container · application", role: "FastAPI app (single uvicorn worker) serving every <code>/api/*</code> route, plus the background evaluator loop. Reads ClickHouse, keeps platform state in SQLite, calls Gemini and webhooks.",
    tech: "Python 3.11, FastAPI 0.110, uvicorn 0.29, pydantic 2.6, clickhouse-connect 0.7, Prophet 1.1.5 + CmdStan, scikit-learn 1.3, Drain3, httpx", image: "aiops-recovery/aiops-backend:20261116 (built from portal/backend)",
    ports: "8080 (internal only)", data: "Volumes aiops-data (/data/aiops.db), cmdstan-cache (/root/.cmdstan)", source: "portal/backend",
    config: "CLICKHOUSE_*, GEMINI_API_KEY, PORTAL_*, ALERT_WEBHOOK_URL, MASK_SENSITIVE_DATA, AIOPS_DB_PATH",
    notes: "Must run as exactly one worker and one replica: sessions are in memory and SQLite is opened by one process." },
  mw: { name: "HTTP middleware (main.py · protect_api)", type: "Backend module", role: "Runs on every <code>/api/*</code> request: validates the session cookie, rejects cross-origin writes, enforces the viewer role (read-only except three read-only POSTs), writes the audit row for every change, and sets <code>Cache-Control: no-store</code>.",
    source: "portal/backend/main.py, auth.py", config: "Public paths: /api/auth/login, /session, /logout" },
  authapi: { name: "Auth API (/api/auth)", type: "Backend router", role: "Login, session lookup and logout. Credentials come from environment variables; comparisons are constant-time over SHA-256 digests. 10 attempts per 5 minutes per client address.",
    source: "portal/backend/auth.py", config: "<code>PORTAL_USERNAME/PASSWORD</code> (admin), <code>PORTAL_VIEWER_USERNAME/PASSWORD</code> (viewer), <code>PORTAL_COOKIE_SECURE</code>" },
  session: { name: "Session store (in-memory)", type: "Backend state", role: "Python dict of token → (user, expiry, role). Tokens are 32-byte URL-safe random values in an HttpOnly, SameSite=Strict cookie scoped to <code>/api</code>, valid 8 hours.",
    source: "portal/backend/auth.py", notes: "Lost on restart (everyone is signed out). Forces a single uvicorn worker and a single replica." },
  observe: { name: "Observe APIs", type: "Backend routers", role: "APM service catalogue (RED metrics), trace / log / metric explorers, host infrastructure. Every query is parameterized and read-only; log bodies and attributes are masked.",
    source: "routers/apm.py, explorer.py, infra.py, health.py", config: "<code>MASK_SENSITIVE_DATA</code>" },
  ai: { name: "AI Insights APIs", type: "Backend routers", role: "Predictive (Prophet forecasts of memory, CPU, traffic), Detective (Isolation Forest anomalies, Drain3 log patterns, trace-shape outliers), Diagnostic (causal service graph, telemetry correlation, Gemini incident summary) and Chat (NL→SQL).",
    tech: "Prophet 1.1.5 + CmdStan, scikit-learn 1.3, Drain3 0.9, pandas 2.2", source: "routers/predictive.py, detective.py, diagnostic.py, chatbot.py",
    notes: "These original pages are still coupled to the demo's metric and service names." },
  respond: { name: "Respond APIs", type: "Backend routers", role: "CRUD for monitors, incidents (status, assignee, notes, AI RCA), events (incl. CI/CD changes), SLOs and synthetic checks.",
    source: "routers/monitors.py, slos.py, synthetics.py" },
  evaluator: { name: "Evaluator loop", type: "Background task", role: "asyncio task started at app startup. Every 60 s (min 15 s) it runs due synthetic checks, evaluates every enabled monitor, converges alerts into incidents, sends webhooks and prunes old rows.",
    source: "main.py · evaluator_loop, alerting.py · tick", config: "<code>AIOPS_EVALUATOR_ENABLED</code>, <code>AIOPS_EVALUATOR_INTERVAL_SECONDS</code>",
    notes: "Synthetic checks are sent from the backend container, so they can reach internal service names. Monitor queries go through the read-only query guard." },
  govern: { name: "Govern APIs", type: "Backend routers", role: "Sensitive-data scanner over recent logs and span attributes, the audit trail, and data usage (rows, compression, TTL, ingestion by service and signal).",
    source: "routers/security.py, usage.py" },
  guard: { name: "Query guard (db.py)", type: "Backend library", role: "All new code uses <code>ro_rows / ro_scalar / ro_df</code>: server-side parameter binding only, and ClickHouse settings <code>readonly=1</code>, <code>max_execution_time=20</code>, <code>max_result_rows=10000</code>. LLM-written SQL must also pass <code>validate_select</code> (single SELECT/WITH, no DDL/DML keywords or table functions).",
    tech: "clickhouse-connect 0.7 over HTTP 8123", source: "portal/backend/db.py",
    notes: "Legacy helpers (<code>query_df</code>, <code>get_metric_timeseries</code>…) used by the original AI pages still format SQL with f-strings and run without readonly. Their inputs are server-side constants or integers today." },
  llm: { name: "LLM client", type: "Backend library", role: "<code>call_gemini()</code> posts prompts (with optional system prompt and last 6 chat turns) to Gemini. Responses shown in the UI are HTML-escaped.",
    source: "routers/chatbot.py · call_gemini, diagnostic.py · summarize", config: "<code>GEMINI_API_KEY</code>" },
  store: { name: "Platform store (store.py)", type: "Backend library", role: "Thread-safe SQLite access (one RLock, WAL journal). Holds monitors, incidents, events, SLOs, synthetic checks and results, and the audit trail. ClickHouse is never written by the portal.",
    source: "portal/backend/store.py", config: "<code>AIOPS_DB_PATH</code> (default /data/aiops.db)" },
  notifier: { name: "Notifier", type: "Backend library", role: "Builds a Slack-compatible JSON payload (<code>text</code> + incident fields) and posts it. Success and failure are both recorded as events; a failure never stops evaluation.",
    source: "alerting.py · notify" },
  masking: { name: "Masking engine", type: "Backend library", role: "Seven regex rules: email, payment card (Luhn-checked), Indonesian NIK, phone (+62/08), bearer/API tokens, JWT, IPv4. Used to mask explorer output and by the scanner.",
    source: "portal/backend/masking.py" },
  sqlite: { name: "SQLite aiops.db", type: "Data store", role: "Platform state on the <code>aiops-data</code> Docker volume. Synthetic results are kept 7 days; events without an incident are kept 30 days.",
    data: "monitors, incidents, events, slos, synthetics, synthetic_results, audit", source: "store.py · SCHEMA" },

  /* ── telemetry ── */
  collector: { name: "OpenTelemetry Collector", type: "Container · collection", role: "Receives OTLP from the services, scrapes node-exporter every 15 s, adds <code>deployment.environment=demo</code>, batches (1 s / 1024) and fans out: traces → Tempo + ClickHouse; metrics → Prometheus exporter + ClickHouse; logs → Loki + ClickHouse.",
    image: "aiops-recovery/otel-collector:20261116 (contrib 0.96.0)", ports: "4317 OTLP gRPC · 4318 OTLP HTTP · 8888 own metrics · 8889 Prometheus exporter (internal)",
    source: "observability/otel-collector/config.yaml", config: "<code>CLICKHOUSE_ENDPOINT/USER/PASSWORD</code>; exporter ttl_days 30, retry up to 300 s",
    notes: "A <code>debug</code> exporter is in all three pipelines; it writes a line per batch to the collector log." },
  nodeexp: { name: "node-exporter", type: "Container · collection", role: "Host metrics (CPU, memory, disk, network, load) read from the host's /proc, /sys and / mounted read-only, with host PID namespace.",
    image: "aiops-recovery/node-exporter:20261116 (v1.7.0)", ports: "9100 (internal only)" },
  grafstores: { name: "Grafana stores", type: "Data stores", role: "Tempo (traces, 48 h block retention, generates span metrics and service graphs into Prometheus), Prometheus (scrapes collector :8889, services /metrics, Tempo; remote-write receiver on), Loki (logs, filesystem TSDB).",
    image: "aiops-recovery/{tempo,prometheus,loki}:20261116 (2.4.0 · 2.50.0 · 2.9.0)", ports: "3200 · 9090 · 3100", data: "Volumes tempo-data, prometheus-data, loki-data (external, reused from the original project)",
    notes: "Prometheus retention is the default (15 days); Loki has no retention configured, so logs grow until the disk fills." , risk: true },
  prometheus: { name: "Prometheus", type: "Container · store", role: "Metrics for Grafana. Scrapes otel-collector:8889, order/inventory/payment <code>/metrics</code> and Tempo every 15 s; receives Tempo's span-metrics via remote write.",
    image: "aiops-recovery/prometheus:20261116 (v2.50.0)", ports: "9090", data: "prometheus-data", source: "observability/grafana/prometheus/prometheus.yml",
    notes: "The payment-service scrape fails: its histogram unit <code>$</code> yields an invalid metric name." },
  tempo: { name: "Tempo", type: "Container · store", role: "Trace store for Grafana. OTLP gRPC in from the collector. Metrics generator (service-graphs, span-metrics) remote-writes to Prometheus.",
    image: "aiops-recovery/tempo:20261116 (2.4.0)", ports: "3200 HTTP API · 4317 internal", data: "tempo-data, 48 h retention", source: "observability/grafana/tempo/config.yaml" },
  loki: { name: "Loki", type: "Container · store", role: "Log store for Grafana; collector pushes to <code>/loki/api/v1/push</code>. Single-binary, filesystem TSDB schema v13.",
    image: "aiops-recovery/loki:20261116 (2.9.0)", ports: "3100", data: "loki-data", source: "observability/grafana/loki/config.yaml" },

  /* ── demo workloads ── */
  loadgen: { name: "Load generator", type: "Container · workload", role: "Sends bursts of 3–8 orders, switching between patterns: normal, busy, degraded, payment_issues (70% forced payment failures) and quiet. Drives the demo incidents.",
    image: "aiops-recovery/load-generator:20261116", source: "observability/load-generator/main.py", ports: "none" },
  order: { name: "order-service", type: "Container · workload", role: "<code>POST /orders</code>: checks stock with inventory-service, charges payment-service, stores the order in Postgres. Emits orders_total, order_errors_total, order_duration_seconds.",
    tech: "FastAPI + OTel SDK (FastAPI, httpx, SQLAlchemy, logging auto-instrumentation)", image: "aiops-recovery/order-service:20261116", ports: "8000", source: "observability/order-service/main.py" },
  inventory: { name: "inventory-service", type: "Container · workload", role: "<code>GET /stock/{item}</code> with a Redis cache; the <code>slow_query</code> scenario sleeps 2 s to simulate a slow DB lookup.",
    tech: "FastAPI + OTel SDK (Redis instrumentation)", image: "aiops-recovery/inventory-service:20261116", ports: "8001", source: "observability/inventory-service/main.py" },
  payment: { name: "payment-service", type: "Container · workload", role: "<code>POST /charge</code>; fails when <code>fail_payment</code> is set or at a configurable random rate (<code>/demo/failure-rate</code>).",
    tech: "FastAPI + OTel SDK", image: "aiops-recovery/payment-service:20261116-fixed (metric unit fix)", ports: "8002", source: "observability/payment-service/main.py" },
  postgres: { name: "PostgreSQL", type: "Container · workload data", role: "Order records for order-service.", image: "aiops-recovery/postgres:20261116 (PostgreSQL 15)", ports: "5432 (internal only)", config: "demo / demo (demo credentials, internal network only)" },
  redis: { name: "Redis", type: "Container · workload data", role: "Stock cache for inventory-service.", image: "aiops-recovery/redis:20261116 (Redis 7)", ports: "6379 (internal only)" },
  services: { name: "Demo services", type: "Containers · workload", role: "order-service :8000, inventory-service :8001, payment-service :8002. Each exposes /health (synthetic checks) and /metrics (Prometheus).", ports: "8000 · 8001 · 8002 (internal only)" },
  obs: { name: "Prometheus · Loki · Tempo", type: "Containers · stores", role: "Grafana's data stores.", ports: "9090 · 3100 · 3200 · 8888 (internal only)" },
  anyhost: { name: "Any internet host", type: "Unknown client", role: "Only Caddy listens publicly (80/443). No AIOps container publishes a port on 0.0.0.0; the portal and Grafana are bound to 127.0.0.1.",
    notes: "OTLP 4317/4318, Prometheus, Loki, Tempo, the backend and the demo services are reachable only inside the Docker network. Onboarding an external service needs an explicit, authenticated OTLP ingress." },

  /* host published ports (network view) */
  p443: { name: "Host :80 / :443", type: "Published port", role: "Intended public entry point. Caddy redirects HTTP to HTTPS and serves HTTP/3 on 443/udp.", ports: "80/tcp, 443/tcp, 443/udp" },
  p13001: { name: "127.0.0.1:13001 → aiops-frontend:80", type: "Loopback port", role: "Caddy's upstream for aiops.iohtechco.com. Not reachable from outside the VM.", ports: "127.0.0.1:13001/tcp" },
  p13000: { name: "127.0.0.1:13000 → grafana:3000", type: "Loopback port", role: "Caddy's upstream for grafana.aiops.iohtechco.com. Not reachable from outside the VM.", ports: "127.0.0.1:13000/tcp" },
  othersites: { name: "Other sites on this Caddy", type: "Neighbour workloads", role: "The same host Caddy also serves the CRM stack and sahabat-docs.iohtechco.com (127.0.0.1:18000). They are not part of Sahabat Ops but share the edge.", notes: "A Caddyfile mistake or reload failure takes every site down together." }
};

(function () {
  var C = [30, 220, 410, 600, 790, 980], W = 170, H = 48;
  function n(id, col, y, label, sub, kind, extra) {
    var o = { id: id, x: C[col], y: y, w: W, h: H, label: label, sub: sub, kind: kind };
    for (var k in extra || {}) o[k] = extra[k];
    return o;
  }
  var cx = function (col) { return C[col] + W / 2; };

  /* ───────── logical architecture (also the HLD runtime view) ───────── */
  var arch = {
    title: "Logical architecture — layers and main dependencies",
    width: 1185, height: 752,
    legend: [["user", "actor"], ["edge", "edge / UI"], ["app", "AIOps backend"], ["data", "data store"], ["obs", "telemetry"], ["work", "workload"], ["ext", "external"]],
    groups: [
      { x: 15, y: 10, w: 1150, h: 80, label: "Users" },
      { x: 15, y: 102, w: 1150, h: 80, label: "Edge & presentation" },
      { x: 15, y: 194, w: 1150, h: 236, label: "AIOps backend · FastAPI", note: "single uvicorn worker · port 8080" },
      { x: 15, y: 442, w: 1150, h: 80, label: "Data stores & external services" },
      { x: 15, y: 534, w: 1150, h: 80, label: "Telemetry collection" },
      { x: 15, y: 626, w: 1150, h: 112, label: "Demo workloads" }
    ],
    nodes: [
      n("browser", 1, 32, "Portal users", "admin · viewer", "user"),
      n("cicd", 3, 32, "CI/CD pipeline", "deployment events", "user"),
      n("caddy", 0, 124, "Caddy", "TLS · host routing", "edge"),
      n("portal", 1, 124, "Portal UI", "Next.js static · nginx", "edge"),
      n("grafana", 5, 124, "Grafana", "dashboards", "edge"),
      { id: "mw", x: 30, y: 222, w: 1120, h: 34, label: "HTTP middleware — session · origin check · RBAC · audit · no-store", kind: "app" },
      n("authapi", 0, 276, "Auth API", "/api/auth", "app"),
      n("observe", 1, 276, "Observe", "APM · explorers · infra", "app"),
      n("ai", 2, 276, "AI Insights", "predict · detect · chat", "app"),
      n("respond", 3, 276, "Respond", "monitors · incidents · SLOs", "app"),
      n("evaluator", 4, 276, "Evaluator loop", "every 60 s", "app"),
      n("govern", 5, 276, "Govern", "scanner · audit · usage", "app"),
      n("session", 0, 362, "Session store", "in-memory, 8 h", "mod"),
      n("guard", 1, 362, "Query guard", "db.py · readonly=1", "mod"),
      n("llm", 2, 362, "LLM client", "call_gemini()", "mod"),
      n("store", 3, 362, "Platform store", "store.py · SQLite", "mod"),
      n("notifier", 4, 362, "Notifier", "webhook POST", "mod"),
      n("masking", 5, 362, "Masking engine", "7 regex rules", "mod"),
      n("clickhouse", 1, 464, "ClickHouse otel", "external host", "data"),
      n("gemini", 2, 464, "Gemini API", "gemini-2.5-flash", "ext"),
      n("sqlite", 3, 464, "SQLite aiops.db", "aiops-data volume", "data"),
      n("slack", 4, 464, "Slack webhook", "ChatOps", "ext"),
      n("grafstores", 5, 464, "Tempo · Prom · Loki", "Grafana stores", "data"),
      n("collector", 3, 556, "OTel Collector", "contrib 0.96", "obs"),
      n("nodeexp", 5, 556, "node-exporter", "host metrics", "obs"),
      n("loadgen", 0, 658, "Load generator", "traffic patterns", "work"),
      n("inventory", 1, 658, "inventory-service", ":8001", "work"),
      n("order", 2, 658, "order-service", ":8000", "work"),
      n("payment", 3, 658, "payment-service", ":8002", "work"),
      n("postgres", 4, 658, "PostgreSQL", "orders", "work"),
      n("redis", 5, 658, "Redis", "stock cache", "work")
    ],
    edges: [
      { from: "browser", to: "caddy", label: "HTTPS 443", labelAt: [262, 100] },
      { from: "cicd", to: "caddy", fromPt: [685, 80], via: [[685, 96], [170, 96]], toPt: [170, 124], label: "POST /api/events", labelAt: [520, 92] },
      { from: "caddy", to: "portal" },
      { from: "caddy", to: "grafana", fromPt: [185, 172], via: [[185, 187], [cx(5), 187]], toPt: [cx(5), 172], label: "grafana.aiops.*", labelAt: [820, 183] },
      { from: "portal", to: "mw", fromPt: [cx(1), 172], toPt: [cx(1), 222], label: "/api/* proxy", labelAt: [cx(1) + 46, 200] },
      { from: "mw", to: "authapi", fromPt: [cx(0), 256], toPt: [cx(0), 276] },
      { from: "mw", to: "observe", fromPt: [cx(1), 256], toPt: [cx(1), 276] },
      { from: "mw", to: "ai", fromPt: [cx(2), 256], toPt: [cx(2), 276] },
      { from: "mw", to: "respond", fromPt: [cx(3), 256], toPt: [cx(3), 276] },
      { from: "mw", to: "govern", fromPt: [cx(5), 256], toPt: [cx(5), 276] },
      { from: "authapi", to: "session" },
      { from: "observe", to: "guard" },
      { from: "ai", to: "guard" },
      { from: "ai", to: "llm" },
      { from: "respond", to: "store" },
      { from: "respond", to: "llm", label: "RCA" },
      { from: "evaluator", to: "store" },
      { from: "evaluator", to: "notifier" },
      { from: "evaluator", to: "guard", fromPt: [830, 324], via: [[830, 343], [340, 343]], toPt: [340, 362], label: "monitor queries", labelAt: [560, 339] },
      { from: "govern", to: "masking" },
      { from: "guard", to: "clickhouse", label: "HTTP 8123" },
      { from: "llm", to: "gemini", label: "HTTPS" },
      { from: "store", to: "sqlite" },
      { from: "notifier", to: "slack", label: "HTTPS" },
      { from: "grafana", to: "grafstores", fromPt: [1150, 148], via: [[1174, 148], [1174, 488]], toPt: [1150, 488] },
      { from: "collector", to: "clickhouse", label: "TCP 9000", labelAt: [470, 540] },
      { from: "collector", to: "grafstores", label: "OTLP · push · :8889", labelAt: [905, 540] },
      { from: "collector", to: "nodeexp", label: "scrape 15 s" },
      { from: "loadgen", to: "order", fromPt: [cx(0), 706], via: [[cx(0), 724], [470, 724]], toPt: [470, 706], label: "POST /orders", labelAt: [300, 720] },
      { from: "order", to: "inventory" },
      { from: "order", to: "payment" },
      { from: "order", to: "postgres", fromPt: [540, 706], via: [[540, 726], [cx(4), 726]], toPt: [cx(4), 706], label: "SQL", labelAt: [700, 722] },
      { from: "inventory", to: "redis", fromPt: [cx(1), 658], via: [[cx(1), 646], [cx(5), 646]], toPt: [cx(5), 658], label: "cache", labelAt: [960, 642] },
      { from: "order", to: "collector", label: "" },
      { from: "inventory", to: "collector", label: "" },
      { from: "payment", to: "collector", label: "OTLP gRPC :4317", labelAt: [760, 630] }
    ]
  };

  var flows = {
    ingest: { title: "Telemetry ingest", intro: "How a demo order becomes traces, logs and metrics in both stores.", steps: [
      { t: "Traffic is generated", d: "The load generator picks a pattern (normal, busy, degraded, payment_issues, quiet) and sends a burst of <code>POST /orders</code>.", nodes: ["loadgen", "order"], edges: ["loadgen>order"] },
      { t: "The order fans out", d: "order-service checks stock (inventory-service → Redis; a slow-query flag sleeps 2 s), charges payment-service (may fail on purpose) and writes the order to Postgres. httpx, SQLAlchemy and Redis instrumentation create child spans and propagate the trace context.", nodes: ["order", "inventory", "payment", "postgres", "redis"], edges: ["order>inventory", "order>payment", "order>postgres", "inventory>redis"] },
      { t: "Services export OTLP", d: "Each service's OTel SDK batches spans, metrics and logs and sends them over OTLP gRPC to <code>otel-collector:4317</code>.", nodes: ["order", "inventory", "payment", "collector"], edges: ["order>collector", "inventory>collector", "payment>collector"] },
      { t: "Host metrics are scraped", d: "The collector's Prometheus receiver scrapes node-exporter every 15 s, so host metrics enter the same pipeline.", nodes: ["collector", "nodeexp"], edges: ["collector>nodeexp"] },
      { t: "Fan-out to ClickHouse", d: "After the <code>resource</code> (adds deployment.environment) and <code>batch</code> processors, all three signals are written to the <code>otel</code> database over native TCP 9000, with retry for up to 5 minutes.", nodes: ["collector", "clickhouse"], edges: ["collector>clickhouse"] },
      { t: "Fan-out to the Grafana stores", d: "Traces go to Tempo (OTLP), logs to Loki (push API), metrics to the collector's Prometheus exporter on :8889, which Prometheus scrapes. Tempo also generates span metrics into Prometheus.", nodes: ["collector", "grafstores"], edges: ["collector>grafstores"] }
    ] },
    page: { title: "Portal request", intro: "What happens when a signed-in user opens Observe → Services (APM).", steps: [
      { t: "Browser to Caddy", d: "The SPA calls <code>GET /api/apm/services?minutes=60</code> on the same origin. Caddy terminates TLS for aiops.iohtechco.com.", nodes: ["browser", "caddy"], edges: ["browser>caddy"] },
      { t: "Caddy to nginx", d: "Caddy (on the host) reverse-proxies to <code>127.0.0.1:13001</code>, which Docker forwards to <code>aiops-frontend:80</code>. nginx serves static files for everything except <code>/api/</code>, which it proxies to <code>aiops-backend:8080</code>.", nodes: ["caddy", "portal"], edges: ["caddy>portal"] },
      { t: "Middleware checks", d: "<code>protect_api</code> looks up the <code>aiops_session</code> cookie (401 if missing/expired). For non-GET requests it also checks the Origin header and the role (403 for viewers).", nodes: ["portal", "mw", "session", "authapi"], edges: ["portal>mw", "mw>authapi", "authapi>session"] },
      { t: "Router builds a guarded query", d: "The APM router builds the requests rollup (one row per trace × service; a request fails if any span of that service in the trace errored) and calls <code>ro_rows</code> with bound parameters.", nodes: ["mw", "observe", "guard"], edges: ["mw>observe", "observe>guard"] },
      { t: "ClickHouse executes read-only", d: "The query runs over HTTP 8123 with <code>readonly=1</code>, 20 s time limit and 10 000-row cap.", nodes: ["guard", "clickhouse"], edges: ["guard>clickhouse"] },
      { t: "Response", d: "The JSON goes back with <code>Cache-Control: no-store</code>. GET requests are not audited; every write is. The Overview page refreshes these calls every 30–60 s.", nodes: ["browser", "caddy", "portal", "mw", "observe"], edges: ["browser>caddy", "caddy>portal", "portal>mw", "mw>observe"] }
    ] },
    alert: { title: "Alert → incident", intro: "The background loop that turns telemetry into incidents and notifications.", steps: [
      { t: "Tick", d: "Every 60 s the evaluator runs in a worker thread. A lock makes sure ticks never overlap.", nodes: ["evaluator"] },
      { t: "Synthetic checks", d: "Due HTTP checks run from the backend container (e.g. <code>http://order-service:8000/health</code>). Results go to <code>synthetic_results</code>; a state change emits a synthetic.failed/recovered event.", nodes: ["evaluator", "store", "sqlite", "order", "inventory", "payment"], edges: ["evaluator>store", "store>sqlite"] },
      { t: "Measure each monitor", d: "Each enabled monitor runs one read-only query for its window: error rate %, latency percentile in ms, log count, metric aggregate, or synthetic failure %.", nodes: ["evaluator", "guard", "clickhouse"], edges: ["evaluator>guard", "guard>clickhouse"] },
      { t: "Converge", d: "State becomes alert/ok/no_data/error. Alerts for the same service join one open incident (fingerprint <code>service:&lt;name&gt;</code>), adding to alert_count and escalating severity. When all member monitors recover, the incident auto-resolves.", nodes: ["evaluator", "store", "sqlite"], edges: ["evaluator>store", "store>sqlite"] },
      { t: "Notify", d: "On opened, escalated, acknowledged or resolved, the notifier posts to the monitor's webhook or the global one. The outcome is recorded as an event.", nodes: ["evaluator", "notifier", "slack"], edges: ["evaluator>notifier", "notifier>slack"] },
      { t: "Users see it", d: "The Command Center polls active incidents every 30 s; the incident page shows the timeline from the events table.", nodes: ["browser", "caddy", "portal", "mw", "respond", "store"], edges: ["browser>caddy", "caddy>portal", "portal>mw", "mw>respond", "respond>store"] }
    ] },
    rca: { title: "Incident RCA", intro: "Admin clicks Analyse on an incident: POST /api/incidents/{id}/rca.", steps: [
      { t: "Request", d: "An admin triggers RCA. The middleware requires the admin role (RCA is not one of the viewer-allowed POSTs) and audits the call.", nodes: ["browser", "caddy", "portal", "mw", "respond"], edges: ["browser>caddy", "caddy>portal", "portal>mw", "mw>respond"] },
      { t: "Collect evidence", d: "Five read-only queries over [opened − 15 min, resolved or now]: RED per service, top failing operations, error-log patterns (digits → #), and cross-service call edges from parent/child spans.", nodes: ["respond", "guard", "clickhouse"] },
      { t: "Find the likely origin", d: "Of the services with failing spans, the origin is the deepest one: it does not call another failing service. Ties are broken by error count. A rule-based summary is written first.", nodes: ["respond"] },
      { t: "Narrate with Gemini (optional)", d: "If a key is set, the incident, the last 30 timeline events and the evidence are sent to Gemini for a 250-word RCA. Any provider error keeps the rule-based text.", nodes: ["respond", "llm", "gemini"], edges: ["respond>llm", "llm>gemini"] },
      { t: "Store", d: "The summary is saved on the incident and an <code>incident.rca</code> event is added to its timeline.", nodes: ["respond", "store", "sqlite"], edges: ["respond>store", "store>sqlite"] }
    ] },
    chat: { title: "AIOps chat (NL→SQL)", intro: "A user asks a question in plain language; viewers may use this.", steps: [
      { t: "Question", d: "<code>POST /api/chatbot/chat</code> with the message and up to 6 previous turns.", nodes: ["browser", "caddy", "portal", "mw", "ai"], edges: ["browser>caddy", "caddy>portal", "portal>mw", "mw>ai"] },
      { t: "Generate SQL", d: "The system prompt describes the otel schema. Gemini replies with an explanation and a <code>```sql</code> block.", nodes: ["ai", "llm", "gemini"], edges: ["ai>llm", "llm>gemini"] },
      { t: "Validate and run read-only", d: "<code>validate_select</code> accepts a single SELECT/WITH without DDL/DML keywords or table functions; it then runs with readonly=1 and limits. Invalid SQL is shown but not executed.", nodes: ["ai", "guard", "clickhouse"], edges: ["ai>guard", "guard>clickhouse"] },
      { t: "Interpret", d: "Up to 10 result rows go back to Gemini for a 1–2 sentence business interpretation.", nodes: ["ai", "llm", "gemini"], edges: ["ai>llm", "llm>gemini"] },
      { t: "Render safely", d: "Interpretation, explanation, SQL and the result table are HTML-escaped before the UI renders them.", nodes: ["browser", "ai"] }
    ] },
    change: { title: "CI/CD change event", intro: "A pipeline records a deployment.", steps: [
      { t: "POST /api/events", d: "Body: <code>{type: 'change.deployment', title, service, severity, message, data}</code>. Needs an admin session cookie and a same-origin (or absent) Origin header.", nodes: ["cicd", "caddy", "portal", "mw", "respond"], edges: ["cicd>caddy", "caddy>portal", "portal>mw", "mw>respond"] },
      { t: "Store and show", d: "The event is stored with source <code>user</code>/CI and appears in Respond → Events next to alerts, so responders can correlate changes with incidents.", nodes: ["respond", "store", "sqlite"], edges: ["respond>store", "store>sqlite"] }
    ] },
    grafana: { title: "Grafana query", intro: "Dashboards and Explore use the Grafana stores, not ClickHouse.", steps: [
      { t: "Open Grafana", d: "grafana.aiops.iohtechco.com via Caddy. Anonymous users get the Viewer role; admins sign in.", nodes: ["browser", "caddy", "grafana"], edges: ["browser>caddy", "caddy>grafana"] },
      { t: "Query the stores", d: "PromQL to Prometheus, TraceQL/ID lookups to Tempo, LogQL to Loki. Provisioned links jump trace → logs, trace → metrics, metric exemplar → trace, log → trace.", nodes: ["grafana", "grafstores"], edges: ["grafana>grafstores"] }
    ] }
  };

  var hld = {};
  for (var key in arch) hld[key] = arch[key];
  hld.title = "Runtime view — pick a flow and step through it";
  hld.flows = flows;

  /* ───────── system context ───────── */
  var context = {
    title: "System context — who and what the platform talks to",
    width: 1000, height: 440, minWidth: 700,
    legend: [["user", "actor"], ["app", "this system"], ["work", "monitored systems"], ["data", "data store"], ["ext", "external"]],
    nodes: [
      { id: "browser", x: 30, y: 70, w: 220, h: 56, label: "Ops engineers / SRE", sub: "admin role", kind: "user" },
      { id: "viewer", x: 30, y: 190, w: 220, h: 56, label: "Stakeholders / NOC", sub: "viewer role", kind: "user", c: "browser" },
      { id: "cicd", x: 30, y: 310, w: 220, h: 56, label: "CI/CD pipeline", sub: "change events", kind: "user" },
      { id: "platform", x: 370, y: 160, w: 260, h: 110, label: "Sahabat Ops AIOps platform", sub: "portal · backend · Grafana · collector", kind: "app", c: "platform" },
      { id: "apps", x: 370, y: 350, w: 260, h: 56, label: "Instrumented applications", sub: "OpenTelemetry SDKs / OTLP", kind: "work", c: "services" },
      { id: "letsencrypt", x: 400, y: 30, w: 200, h: 50, label: "Let's Encrypt", sub: "ACME", kind: "ext" },
      { id: "clickhouse", x: 750, y: 70, w: 220, h: 56, label: "ClickHouse (otel)", sub: "telemetry warehouse", kind: "data" },
      { id: "gemini", x: 750, y: 190, w: 220, h: 56, label: "Google Gemini", sub: "LLM API", kind: "ext" },
      { id: "slack", x: 750, y: 310, w: 220, h: 56, label: "Slack / ChatOps", sub: "incoming webhook", kind: "ext" }
    ],
    edges: [
      { from: "browser", to: "platform", label: "investigate · configure" },
      { from: "viewer", to: "platform", label: "read-only" },
      { from: "cicd", to: "platform", label: "POST /api/events" },
      { from: "apps", to: "platform", label: "OTLP traces · metrics · logs" },
      { from: "platform", to: "clickhouse", label: "write & query", both: true },
      { from: "platform", to: "gemini", label: "prompts" },
      { from: "platform", to: "slack", label: "incident notices" },
      { from: "platform", to: "letsencrypt", label: "certificates" }
    ]
  };

  /* ───────── software topology (containers) ───────── */
  var X = [220, 400, 580, 760], R = [70, 160, 250, 340, 430, 520], SW = 160, SH = 52;
  function c(id, col, row, label, sub, kind, extra) {
    var o = { id: id, x: X[col], y: R[row], w: SW, h: SH, label: label, sub: sub, kind: kind };
    for (var k in extra || {}) o[k] = extra[k];
    return o;
  }
  var mid = function (col) { return X[col] + SW / 2; };
  var software = {
    title: "Software topology — host Caddy, containers and protocols (deployed host)",
    width: 1180, height: 610,
    legend: [["user", "client"], ["edge", "edge / UI"], ["app", "AIOps"], ["data", "store"], ["obs", "telemetry"], ["work", "workload"], ["ext", "external"]],
    groups: [
      { x: 10, y: 30, w: 175, h: 560, label: "Internet" },
      { x: 200, y: 30, w: 760, h: 560, label: "VM · host Caddy + Docker", note: "compose project aiops · network aiops_demo-net" },
      { x: 975, y: 30, w: 195, h: 560, label: "External" }
    ],
    nodes: [
      { id: "letsencrypt", x: 20, y: 70, w: 155, h: SH, label: "Let's Encrypt", sub: "ACME", kind: "ext" },
      { id: "browser", x: 20, y: 160, w: 155, h: SH, label: "Browsers", sub: "admin · viewer", kind: "user" },
      { id: "cicd", x: 20, y: 250, w: 155, h: SH, label: "CI/CD", sub: "events API", kind: "user" },
      c("caddy", 0, 0, "Caddy (host)", "systemd · v2.11.2", "edge"),
      c("portal", 1, 0, "aiops-frontend", "nginx:alpine + Next", "edge"),
      c("backend", 2, 0, "aiops-backend", "python:3.11 FastAPI", "app"),
      c("grafana", 1, 2, "grafana", "grafana:10.3.0", "edge"),
      c("prometheus", 2, 1, "prometheus", "v2.50.0", "data"),
      c("tempo", 2, 2, "tempo", "2.4.0", "data"),
      c("loki", 2, 3, "loki", "2.9.0", "data"),
      c("nodeexp", 3, 1, "node-exporter", "v1.7.0", "obs"),
      c("collector", 3, 2, "otel-collector", "contrib 0.96.0", "obs"),
      c("inventory", 0, 4, "inventory-service", "FastAPI :8001", "work"),
      c("order", 1, 4, "order-service", "FastAPI :8000", "work"),
      c("payment", 2, 4, "payment-service", "FastAPI :8002", "work"),
      c("redis", 0, 5, "redis", "7-alpine", "work"),
      c("loadgen", 1, 5, "load-generator", "python", "work"),
      c("postgres", 2, 5, "postgres", "15-alpine", "work"),
      { id: "gemini", x: 990, y: 70, w: 165, h: SH, label: "Gemini API", sub: "HTTPS 443", kind: "ext" },
      { id: "slack", x: 990, y: 160, w: 165, h: SH, label: "Slack webhook", sub: "HTTPS 443", kind: "ext" },
      { id: "clickhouse", x: 990, y: 250, w: 165, h: SH, label: "ClickHouse", sub: "remote host", kind: "data" }
    ],
    edges: [
      { from: "caddy", to: "letsencrypt", label: "ACME" },
      { from: "browser", to: "caddy", label: "443" },
      { from: "cicd", to: "caddy", fromPt: [175, 266] },
      { from: "caddy", to: "portal", label: ":13001" },
      { from: "caddy", to: "grafana", label: ":13000" },
      { from: "portal", to: "backend" },
      { from: "backend", to: "gemini", label: "HTTPS" },
      { from: "backend", to: "slack", label: "HTTPS" },
      { from: "backend", to: "clickhouse", fromPt: [740, 110], via: [[948, 110], [948, 290]], toPt: [990, 290], label: "HTTP 8123", labelAt: [900, 106] },
      { from: "grafana", to: "prometheus" },
      { from: "grafana", to: "tempo" },
      { from: "grafana", to: "loki" },
      { from: "collector", to: "tempo" },
      { from: "collector", to: "loki", label: "push" },
      { from: "prometheus", to: "collector", label: "scrape :8889" },
      { from: "tempo", to: "prometheus", label: "remote write" },
      { from: "collector", to: "nodeexp", label: ":9100" },
      { from: "collector", to: "clickhouse", label: "TCP 9000" },
      { from: "inventory", to: "collector", fromPt: [mid(0), R[4]], via: [[mid(0), 410], [850, 410]], toPt: [850, R[2] + SH] },
      { from: "order", to: "collector", fromPt: [mid(1), R[4]], via: [[mid(1), 410], [850, 410]], toPt: [850, R[2] + SH] },
      { from: "payment", to: "collector", fromPt: [mid(2), R[4]], via: [[mid(2), 410], [850, 410]], toPt: [850, R[2] + SH], label: "OTLP gRPC :4317", labelAt: [780, 404] },
      { from: "order", to: "inventory" },
      { from: "order", to: "payment" },
      { from: "order", to: "postgres", label: "5432" },
      { from: "inventory", to: "redis", label: "6379" },
      { from: "loadgen", to: "order" }
    ]
  };

  /* ───────── network topology (exposure) ───────── */
  var PY = [92, 152, 212, 272, 332, 392, 452], PH = 44;
  function p(id, i, label, kind) { return { id: id, x: 220, y: PY[i], w: 160, h: PH, label: label, kind: kind || "ext" }; }
  function k(id, i, label, sub, kind, c) { return { id: id, x: 420, y: PY[i], w: 160, h: PH, label: label, sub: sub, kind: kind, c: c }; }
  var network = {
    title: "Network topology — ingress, loopback ports and egress",
    width: 1180, height: 500,
    legend: [["edge", "public entry"], ["obs", "loopback port"], ["app", "container"], ["work", "internal only"], ["ext", "external"]],
    groups: [
      { x: 10, y: 30, w: 180, h: 450, label: "Internet" },
      { x: 200, y: 30, w: 770, h: 450, label: "GCE VM crm-ai-beta-jumper", note: "35.219.90.43 · only Caddy listens publicly" },
      { x: 400, y: 56, w: 560, h: 412, label: "Docker bridge aiops_demo-net", note: "no ports on 0.0.0.0" },
      { x: 985, y: 30, w: 185, h: 450, label: "Egress targets" }
    ],
    nodes: [
      { id: "browser", x: 20, y: 92, w: 160, h: PH, label: "Users", sub: "DNS → 35.219.90.43", kind: "user" },
      { id: "cicd", x: 20, y: 172, w: 160, h: PH, label: "CI/CD", kind: "user" },
      { id: "anyhost", x: 20, y: 300, w: 160, h: 56, label: "Any internet host", sub: "only :80/:443 open", kind: "ext" },
      p("p443", 0, ":80 · :443", "edge"),
      p("caddy", 1, "Caddy (host)", "edge"),
      p("p13001", 2, "127.0.0.1:13001", "obs"),
      p("p13000", 3, "127.0.0.1:13000", "obs"),
      p("othersites", 5, "Other sites", "work"),
      k("portal", 2, "aiops-frontend", "nginx :80", "app"),
      k("grafana", 3, "grafana", ":3000", "app"),
      k("backend", 1, "aiops-backend", "uvicorn :8080", "app"),
      k("collector", 4, "otel-collector", "OTLP :4317", "app"),
      k("obs", 5, "prometheus·loki·tempo", "internal", "app"),
      k("services", 6, "demo services", "order·inventory·payment", "app"),
      { id: "nodeexp", x: 610, y: PY[4], w: 160, h: PH, label: "node-exporter", sub: ":9100", kind: "work" },
      { id: "postgres", x: 610, y: PY[6], w: 160, h: PH, label: "postgres", sub: ":5432", kind: "work" },
      { id: "loadgen", x: 790, y: PY[5], w: 155, h: PH, label: "load-generator", sub: "no ports", kind: "work" },
      { id: "redis", x: 790, y: PY[6], w: 155, h: PH, label: "redis", sub: ":6379", kind: "work" },
      { id: "letsencrypt", x: 20, y: 232, w: 160, h: PH, label: "Let's Encrypt", sub: "ACME 443", kind: "ext" },
      { id: "gemini", x: 995, y: 92, w: 165, h: PH, label: "Gemini API", sub: "443", kind: "ext" },
      { id: "slack", x: 995, y: 172, w: 165, h: PH, label: "Slack webhook", sub: "443", kind: "ext" },
      { id: "clickhouse", x: 995, y: 252, w: 165, h: PH, label: "ClickHouse host", sub: "9000 · 8123", kind: "data" }
    ],
    edges: [
      { from: "browser", to: "p443", label: "HTTPS" },
      { from: "cicd", to: "p443" },
      { from: "anyhost", to: "p443", dash: true },
      { from: "p443", to: "caddy" },
      { from: "caddy", to: "p13001", fromPt: [260, PY[1] + PH], toPt: [260, PY[2]] },
      { from: "caddy", to: "p13000", fromPt: [380, PY[1] + PH / 2], via: [[390, PY[1] + PH / 2], [390, PY[3] + PH / 2]], toPt: [380, PY[3] + PH / 2] },
      { from: "p13001", to: "portal" },
      { from: "p13000", to: "grafana" },
      { from: "portal", to: "backend", fromPt: [580, PY[2] + PH / 2], via: [[598, PY[2] + PH / 2], [598, PY[1] + PH / 2]], toPt: [580, PY[1] + PH / 2], label: "/api", labelAt: [618, PY[1] + PH + 10] },
      { from: "caddy", to: "letsencrypt", fromPt: [220, PY[1] + PH / 2], via: [[195, PY[1] + PH / 2], [195, 254]], toPt: [180, 254] },
      { from: "backend", to: "gemini", label: "HTTPS" },
      { from: "backend", to: "slack" },
      { from: "backend", to: "clickhouse", toPt: [995, 262], label: "HTTP 8123" },
      { from: "collector", to: "clickhouse", toPt: [995, 286], label: "TCP 9000" },
      { from: "collector", to: "nodeexp" },
      { from: "services", to: "collector", label: "OTLP" },
      { from: "services", to: "postgres" }
    ]
  };

  /* ───────── incident lifecycle (state machine) ───────── */
  var lifecycle = {
    title: "Incident lifecycle and alert convergence", inspect: false, hint: "Hover a state to highlight its transitions",
    width: 1000, height: 270, minWidth: 720,
    nodes: [
      { id: "none", x: 20, y: 100, w: 180, h: 56, label: "No open incident", sub: "for service:<name>", kind: "work" },
      { id: "open", x: 280, y: 100, w: 180, h: 56, label: "open", sub: "alert_count ≥ 1", kind: "ext" },
      { id: "ack", x: 540, y: 100, w: 180, h: 56, label: "acknowledged", sub: "someone is on it", kind: "data" },
      { id: "resolved", x: 800, y: 100, w: 180, h: 56, label: "resolved", sub: "resolved_at set", kind: "app" }
    ],
    edges: [
      { from: "none", to: "open", label: "monitor → alert", labelAt: [240, 90] },
      { from: "open", to: "ack", label: "admin acknowledges", labelAt: [500, 90] },
      { from: "ack", to: "resolved", label: "all monitors ok / admin", labelAt: [760, 90] },
      { from: "open", to: "resolved", fromPt: [370, 100], via: [[370, 50], [890, 50]], toPt: [890, 100], label: "auto-resolve: every member monitor recovered (or admin resolves)", labelAt: [630, 45] },
      { from: "open", to: "open", fromPt: [330, 156], via: [[330, 196], [410, 196]], toPt: [410, 156], label: "another monitor on the same service fires → join, alert_count+1, escalate severity", labelAt: [470, 214] },
      { from: "resolved", to: "none", fromPt: [890, 156], via: [[890, 246], [110, 246]], toPt: [110, 156], label: "a monitor still (or again) alerting on the next tick opens a NEW incident", labelAt: [500, 241] }
    ]
  };

  window.DIAGRAMS = { arch: arch, hld: hld, context: context, software: software, network: network, lifecycle: lifecycle };
})();
