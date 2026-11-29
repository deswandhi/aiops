from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    # ClickHouse
    clickhouse_host:     str = "clickhouse"
    clickhouse_port:     int = 8123
    clickhouse_user:     str = "default"
    clickhouse_password: str = ""
    clickhouse_database: str = "otel"

    # Gemini API
    gemini_api_key: str = ""

    # App
    debug: bool = False
    portal_username: str = ""
    portal_password: str = ""
    portal_cookie_secure: bool = True
    # Optional read-only account (RBAC "viewer" role)
    portal_viewer_username: str = ""
    portal_viewer_password: str = ""

    # Platform state (monitors, incidents, SLOs, synthetics, audit)
    aiops_db_path: str = "/data/aiops.db"
    # Background monitor + synthetic check evaluation loop
    aiops_evaluator_enabled: bool = True
    aiops_evaluator_interval_seconds: int = 60
    # Default Slack-compatible webhook for incident notifications
    alert_webhook_url: str = ""
    # Mask sensitive data (emails, cards, IDs, tokens) in explorer output
    mask_sensitive_data: bool = True

    class Config:
        env_file = ".env"
        extra = "ignore"


@lru_cache()
def get_settings() -> Settings:
    return Settings()
