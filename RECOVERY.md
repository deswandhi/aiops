# Recovered AIOps deployment — 16 November 2026

This deployment was recovered from pre-migration-crm-ai-beta-jumper, including
the existing AIOps state, Grafana database, telemetry volumes and credentials.
External ClickHouse remains on the Airflow VM at 35.219.122.85.

Use the recovered Compose file for this VM:

    cd /home/wandhi/aiops
    docker compose -p aiops -f compose.recovered.json ps
    docker compose -p aiops -f compose.recovered.json up -d --no-build --pull never

The host Caddy service owns ports 80/443 for CRM, AIOps and AIOps Grafana.
AIOps frontend binds 127.0.0.1:13001; Grafana binds 127.0.0.1:13000.
The old Compose proxy service is replaced by this host Caddy configuration.
Do not start compose.deployment.yaml on this VM: its published proxy/UI ports
overlap with the active deployment. The original files remain as source references.

Images are preserved under aiops-recovery/*:20261116. Payment uses
aiops-recovery/payment-service:20261116-fixed, which changes the invalid
Prometheus metric unit "$" to "USD". Dockerfile.recovery and the prior main.py
are retained under observability/payment-service/.

Evidence and Caddy rollback configuration are kept root-only under
/var/backups/aiops-recovery-20261116/. No service depends on the temporary disk.
Existing passwords and API credentials were preserved; no credential values
were exported to the recovery report. The source VM and original disk remain.
