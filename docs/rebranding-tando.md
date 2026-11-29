# Tando release — 26 November 2026

Public URL: https://tando.iohtechco.com

**Pahami sinyal, tangani lebih awal.**

Tando mengusung gagasan tanda: setiap sinyal operasional membawa informasi. Tando membantu tim memahami sinyal, mengenali gangguan, dan mengambil tindakan melalui AIOps.

## Audit and scope

The VM uses `compose.recovered.json`, project `aiops`, frontend port 127.0.0.1:13001 and host Caddy. Do not deploy the original compose.deployment.yaml on this VM. Existing uncommitted recovery/platform work was preserved. The release changes only the two application image references in the recovered Compose configuration; environments, secrets, mounts, networks and service identifiers compare identical to the pre-release backup.

Updated landing page, login, sidebar, dashboard titles, assistant identity, metadata, icon, documentation and presentation text. The supplied public/Tando-v2.png is copied unchanged to frontend and documentation assets. Logo containers preserve its full aspect ratio. Entry-page surfaces, focus visibility, mobile layout and reduced-motion support were refined. Indosat Business attribution remains as the provider, not the product name.

Backend runtime is based on the previously deployed image; comparing main.py to the old running container shows only product title, description and root service metadata changed. API routes, schema, version 2.0.0, authentication and operational algorithms remain unchanged.

## Deployment and DNS

Authoritative DNS for tando.iohtechco.com already resolved to 35.219.90.43, the same VM as the previous portal hostname, so no DNS record mutation was necessary. Host Caddy now serves Tando with valid HTTPS and redirects browser pages on the old portal hostname using HTTP 308 with the original path/query. Legacy /api/* requests continue to proxy directly on the original hostname to preserve API consumers and origin checks. Grafana retains its existing hostname.

Concurrent Lontara work replaced the shared Caddy configuration during verification. Tando routes were merged into the latest configuration, retaining Lontara and its legacy routes; validation and reload succeeded. Both public sites returned HTTP 200 afterward.

Builds completed before recreation of only frontend/backend containers with --no-deps --no-build --pull never. Monitoring services were not restarted. Caddy was reloaded, not stopped. A precise downtime duration was not measured. Existing login sessions require a fresh sign-in after backend recreation/domain migration.

Images: tando/frontend:20261126 and tando/backend:20261126. Rebuild frontend with its normal Dockerfile; use portal/backend/Dockerfile.rebrand for this metadata-only release against the preserved runtime image. compose.tando.yaml documents release image selection.

## Verification

- Next.js production build, static export and TypeScript: passed.
- Existing backend test_auth + test_platform: 22 tests passed in an isolated temporary database.
- Browser landing/login at 1440px and 390px: passed on preview and production, no JavaScript exceptions, broken images or horizontal overflow.
- Real production login: passed. All 17 dashboard navigation destinations render; dashboard at 1440px and 390px has no horizontal overflow.
- Public HTTPS: 200. Old /login URL: 308 to new /login. Internal docs without credentials: 401.
- SQLite integrity_check: ok. Before and after counts: 6 monitors, 4,616 incidents, 3 SLOs and 3 synthetics.
- Logout verification timed out while API requests were stalled by the dependency outage; successful session revocation is covered by isolated backend tests, but production logout is not verified.
- Live telemetry API smoke test: NOT passed. External ClickHouse at 35.219.122.85:8123 times out. Existing synchronous queries in async handlers also delay unrelated API responses during this outage. The configuration and ClickHouse host were preserved. No false claim of a healthy monitoring pipeline should be made.
- Cloud-side diagnosis was limited: gcloud could not access its credentials database under the current OS permissions. Restoring external ClickHouse connectivity requires follow-up on that VM/network.

The checked-in scripts/smoke-tando.cjs runs browser login, API reads, navigation and logout using credentials from a private JSON file; it prints endpoint statuses without credential values and returns nonzero on failed dependency checks. Playwright must be available through NODE_PATH.

## Retained identifiers and follow-up

- aiops Compose project, aiops-backend / aiops-frontend DNS names, aiops_* volumes/network, /data/aiops.db and AIOPS_* environment settings.
- aiops_session cookie and all /api/* contracts.
- grafana.aiops.iohtechco.com and configured monitoring integration endpoints.
- /var/www/aiops-docs and historical aiops-recovery image tags.
- indosat-* theme tokens and corporate attribution, which remain valid internal design/provider identifiers.
- Other-product domains such as sahabat-docs.iohtechco.com are not Tando identifiers and must not be globally replaced.
- Historical Sahabat-Ops PowerPoint source artifacts and old logo assets remain for compatibility/history. Published downloads use Tando filenames, text and supplied logo. Embedded historical screenshots still show the previous UI; documentation explicitly labels them historical. Recapture data-rich screenshots and rebuild decks after ClickHouse is reachable.

Renaming internal identifiers is a separate coordinated migration involving volume mapping, cookie/session behavior and integration configuration. It is not required to use Tando publicly.

## Backup and rollback

Private backup directory: /home/wandhi/aiops/backups/tando-20261126 (mode 700, gitignored).
Contains pre-change source/config including resolved Compose, consistent SQLite backup, original Caddy configuration, later concurrent Caddy configuration, and pre-change published docs. Do not publish these archives: they contain secrets and operational data.

Rollback images: tando/rollback-frontend:20261126 and tando/rollback-backend:20261126.
Change only the two image references in compose.recovered.json to these tags, then run:

```sh
docker compose -p aiops -f compose.recovered.json up -d --no-deps --no-build --pull never aiops-backend aiops-frontend
```

Keep the current SQLite volume; a branding rollback requires no data restore. For routing rollback, merge only Tando/aiops blocks into the current /etc/caddy/Caddyfile, validate and reload. Do not overwrite the whole shared file from a historical backup because Lontara was updated concurrently. Published docs can be restored from the archive, preserving the internal-docs authentication boundary.
