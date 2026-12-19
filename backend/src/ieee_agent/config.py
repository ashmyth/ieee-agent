"""Application configuration using pydantic-settings with SecretStr protection."""

import os
from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


def _repo_root() -> Path:
    # backend/src/ieee_agent/config.py -> parents[3] is repo root
    return Path(__file__).resolve().parents[3]


def _package_assets_dir() -> Path:
    return Path(__file__).resolve().parent / "assets"


def _is_serverless() -> bool:
    return os.environ.get("VERCEL") == "1" or bool(os.environ.get("AWS_LAMBDA_FUNCTION_NAME"))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(_repo_root() / ".env") if not _is_serverless() else None,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    app_name: str = "IEEE Chapter Operations Agent"

    # LLM Provider Credentials (never serialized in logs or API responses)
    gemini_api_key: SecretStr = SecretStr("")
    groq_api_key: SecretStr = SecretStr("")

    # OpenCode CLI Provider (uses local `opencode run` when enabled & installed)
    enable_opencode_provider: bool = True
    opencode_model: str = "opencode-go/gemini-4-argon"
    opencode_fallback_model: str = "opencode-go/deepseek-v4.1-flash"
    opencode_server_url: str = ""
    opencode_timeout_sec: float = 90.0
    prefer_opencode: bool = False

    # Security & Audit Secrets
    audit_hmac_secret: SecretStr = SecretStr("dev-insecure-hmac-secret-change-in-prod-32b")
    ieee_agent_api_key: SecretStr = SecretStr("dev-local-api-key")

    # Execution Budgets (Denial-of-Wallet Protection)
    max_llm_calls_per_run: int = 3
    max_input_tokens_per_run: int = 6000
    max_output_tokens_per_run: int = 1500
    llm_wall_timeout_sec: float = Field(default_factory=lambda: 15.0 if _is_serverless() else 25.0)
    max_extraction_retries: int = 2
    max_planner_retries: int = 2

    # Upload Limits (aligned with Vercel 4.5 MB request cap in serverless)
    max_csv_bytes: int = Field(default_factory=lambda: 1_500_000 if _is_serverless() else 5 * 1024 * 1024)
    max_image_bytes: int = Field(default_factory=lambda: 3_000_000 if _is_serverless() else 10 * 1024 * 1024)
    max_image_pixels: int = 25_000_000

    # Persistence & Paths (read-only /var/task in serverless -> /tmp/ieee_agent)
    app_db_path: str = Field(
        default_factory=lambda: "/tmp/ieee_agent/app.db" if _is_serverless() else "data/runtime/app.db"
    )
    checkpoint_db_path: str = Field(
        default_factory=lambda: "/tmp/ieee_agent/checkpoints.db" if _is_serverless() else "data/runtime/checkpoints.db"
    )
    audit_ledger_path: str = Field(
        default_factory=lambda: "/tmp/ieee_agent/audit_ledger.jsonl" if _is_serverless() else "data/runtime/audit_ledger.jsonl"
    )
    vtools_cache_path: str = Field(
        default_factory=lambda: "/tmp/ieee_agent/vtools_last_live.json" if _is_serverless() else "data/cache/vtools_last_live.json"
    )
    vtools_snapshot_path: str = "data/snapshots/vtools_kerala_2026_snapshot.json"
    vtools_offline_only: bool = False

    # CORS
    cors_allow_origins: str = "http://localhost:5173,http://localhost:8000,http://127.0.0.1:8000"

    @property
    def is_serverless(self) -> bool:
        return _is_serverless()

    @property
    def repo_root(self) -> Path:
        return _repo_root()

    def resolve_path(self, rel_or_abs: str) -> Path:
        p = Path(rel_or_abs)
        if p.is_absolute():
            return p
        candidate = self.repo_root / p
        if candidate.exists():
            return candidate
        if rel_or_abs.startswith("data/"):
            asset_candidate = _package_assets_dir() / rel_or_abs[len("data/"):]
            if asset_candidate.exists():
                return asset_candidate
        return candidate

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
