"""Application configuration using pydantic-settings with SecretStr protection."""

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


def _repo_root() -> Path:
    # backend/src/ieee_agent/config.py -> parents[3] is repo root
    return Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    app_name: str = "IEEE Chapter Operations Agent"

    # LLM Provider Credentials (never serialized in logs or API responses)
    gemini_api_key: SecretStr = SecretStr("")
    groq_api_key: SecretStr = SecretStr("")

    # Security & Audit Secrets
    audit_hmac_secret: SecretStr = SecretStr("dev-insecure-hmac-secret-change-in-prod-32b")
    ieee_agent_api_key: SecretStr = SecretStr("dev-local-api-key")

    # Execution Budgets (Denial-of-Wallet Protection)
    max_llm_calls_per_run: int = 3
    max_input_tokens_per_run: int = 6000
    max_output_tokens_per_run: int = 1500
    llm_wall_timeout_sec: float = 25.0
    max_extraction_retries: int = 2
    max_planner_retries: int = 2

    # Upload Limits
    max_csv_bytes: int = 5 * 1024 * 1024
    max_image_bytes: int = 10 * 1024 * 1024
    max_image_pixels: int = 25_000_000

    # Persistence & Paths
    app_db_path: str = "data/runtime/app.db"
    checkpoint_db_path: str = "data/runtime/checkpoints.db"
    audit_ledger_path: str = "data/runtime/audit_ledger.jsonl"
    vtools_cache_path: str = "data/cache/vtools_last_live.json"
    vtools_snapshot_path: str = "data/snapshots/vtools_kerala_2026_snapshot.json"
    vtools_offline_only: bool = False

    # CORS
    cors_allow_origins: str = "http://localhost:5173,http://localhost:8000,http://127.0.0.1:8000"

    @property
    def repo_root(self) -> Path:
        return _repo_root()

    def resolve_path(self, rel_or_abs: str) -> Path:
        p = Path(rel_or_abs)
        return p if p.is_absolute() else self.repo_root / p

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_allow_origins.split(",") if o.strip()]

    @property
    def has_live_llm_key(self) -> bool:
        return bool(
            self.gemini_api_key.get_secret_value().strip()
            or self.groq_api_key.get_secret_value().strip()
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
