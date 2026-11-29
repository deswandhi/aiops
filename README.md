# Tando — AIOps & Observability

**Pahami sinyal, tangani lebih awal.**

Tando mengusung gagasan tanda: setiap sinyal operasional membawa informasi. Tando membantu tim memahami sinyal, mengenali gangguan, dan mengambil tindakan melalui AIOps.

> VM aktif menggunakan `compose.recovered.json` dan Caddy host; jangan menjalankan overlay deployment asli pada VM ini. Lihat `RECOVERY.md` dan [laporan rilis Tando](docs/rebranding-tando.md).

This repository combines the existing OpenTelemetry/Grafana demo and AIOps portal as a starting point for a later generic AIOps platform. The current portal still assumes the demo's ClickHouse `otel` schema and order-service metrics.

The documentation has two parts, published at `https://tando.iohtechco.com/docs/`:

- **Public** ([docs/index.html](docs/index.html)): product overview, capabilities with live screens, user guide, and resources (sales deck, glossary, release history). Keep hostnames, IPs, ports, image tags and risks out of these pages.
- **Internal** ([docs/internal/index.html](docs/internal/index.html), behind the docs sign-in): architecture, topology, high-level and low-level design, operations guidance, engineering notes, and the technical deck. Diagram content and component details are kept in `docs/internal/model.js`.

Open the files in a browser; the diagrams are interactive and work offline. On the live host, publish changes with `docs/publish.sh`, which copies `docs/` to the directory the host Caddy serves and places the technical deck in the internal area.

The portal follows the capability model in `docs/TrueWatch Observability_261001_105514.pdf`. [docs/truewatch-capability-alignment.md](docs/truewatch-capability-alignment.md) (also on the public Capabilities page) maps each TrueWatch capability to what is implemented, partial, or still missing. In summary, the portal now has:

- **Observe**: service catalogue (APM), trace explorer with waterfall, log explorer, metrics explorer, host infrastructure, and synthetic HTTP checks.
- **AI insights**: the existing forecasting, anomaly detection, causal graph, and chat pages, plus per-incident root cause analysis.
- **Respond**: monitors evaluated every minute, alert convergence into incidents, incident lifecycle and timeline, webhook notifications, SLOs with error budgets, and an event stream that also records deployments.
- **Govern**: sensitive data scanning and masking, admin and viewer roles, an audit trail, and data volume and retention.

## Layout

| Path | Purpose |
| --- | --- |
| `compose.yaml` | Combined local stack and shared Docker network |
| `observability/` | Demo services, load generator, OTel Collector, Grafana configuration |
| `portal/backend/` | FastAPI analytics and AI endpoints |
| `portal/frontend/` | Next.js static UI served by nginx |
| `portal/frontend_old/` | Earlier HTML portal, retained for reference |
| `observability/other-non-included-services/` | Original standalone ClickHouse reference configuration |

## Run locally

1. Copy `.env.example` to `.env` and replace both example passwords. Add `GEMINI_API_KEY` if using the chat and AI incident summary features.
2. Run `docker compose -f compose.yaml up --build -d` from this directory. The backend image compiles CmdStan and may take time to build.
3. Open the portal at `http://localhost:3001`, Grafana at `http://localhost:3000`, and the API docs at `http://localhost:8080/docs`.

The portal's nginx proxy sends browser `/api/` requests to the backend. ClickHouse, the collector, and the backend communicate by service name on the shared Docker network. Grafana provisions the demo dashboard from `observability/grafana/provisioning/dashboards/otel-demo.json`.

The nested Compose files are preserved as source references. Use the root `compose.yaml` for the combined stack. This copy contains no backend `.env` file or source Git metadata.

## Existing host deployment

> **Current host (since 16 Nov 2026):** the stack runs on `crm-ai-beta-jumper` from `compose.recovered.json` (git-ignored; it holds secrets) behind the host Caddy (`/etc/caddy/Caddyfile`). Do not start `compose.deployment.yaml` there. See `RECOVERY.md` and the internal docs (Operations guidance → Deploy). The rest of this section describes the original deployment overlay.

The current VM uses `compose.deployment.yaml` with the root Compose file. It reuses the original Grafana, Tempo, Loki, Prometheus, and CmdStan volumes, and connects to the existing external ClickHouse database through values in the ignored `.env` file. It also names the existing Python images so the cutover does not depend on rebuilding their large dependency sets. The frontend image is built from `portal/frontend/` in this repo.

The deployment overlay runs Caddy on ports 80 and 443. Its `Caddyfile` routes `https://tando.iohtechco.com` to the portal and `https://grafana.aiops.iohtechco.com` to Grafana. It also serves the docs at `https://tando.iohtechco.com/docs/` directly from `docs/` (read-only mount, so edits are live without a rebuild): the public pages without sign-in, and `/docs/internal/` behind basic auth set by `DOCS_USERNAME` and `DOCS_PASSWORD_HASH` in `.env` (create the hash with `docker run --rm caddy:2.10.2 caddy hash-password`, and single-quote it in `.env`). Caddy obtains and renews the certificates automatically; its certificate data is stored in the `aiops_caddy-data` Docker volume. Both DNS names must point to this VM, and ports 80 and 443 must remain reachable for certificate renewal.

```bash
docker compose -f compose.yaml -f compose.deployment.yaml ps
docker compose -f compose.yaml -f compose.deployment.yaml up -d --no-build
```

The standalone deployment uses `docker compose -f compose.yaml up --build -d` and its own local ClickHouse volume. Do not run both forms together on the same host because they publish the same ports.

## Source snapshots

- `observability/` came from `/home/jonathan_jordy/grafana-otel-demo` at `003a74c1195ed8320ae90040470143854d505f98` (`main`, clean).
- `portal/` came from `/home/jonathan_jordy/web-portal-for-grafana-otel-demo` at `10b94513fd94e4e67eed7a51dc1fffd4dd0f7977` (`antigravity`). Its source `backend/.env` had local modifications and was deliberately excluded.

## Deploying portal changes to the existing host

The deployment overlay pins the backend to the prebuilt image `web-portal-for-grafana-otel-demo-aiops-backend:latest` and starts with `--no-build`, so new backend code is not picked up until that image is rebuilt. The Dockerfile copies the source last, so a rebuild reuses the dependency layers when they are cached on the host. Without that cache, the build reinstalls Prophet and recompiles CmdStan, which takes much longer.

```bash
docker compose -f compose.yaml -f compose.deployment.yaml build aiops-backend aiops-frontend
docker compose -f compose.yaml -f compose.deployment.yaml up -d --no-build aiops-backend aiops-frontend
```

The backend creates the `aiops-data` volume for its SQLite store and, on first start, seeds default monitors, synthetic checks, and SLOs. Recreating the backend signs everyone out because sessions are held in memory.

## Current limits

The original AI pages (predictive, detective, diagnostic) remain coupled to the demo's metric and service names. The newer pages discover services, operations, metrics, and hosts from the data, and work with any OpenTelemetry source that writes to the same `otel` tables. The original demo documentation may describe its standalone deployment; this root README and `compose.yaml` define the combined deployment. The running services at `35.219.90.43` were not changed by this copy.
