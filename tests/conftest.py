"""Shared pytest fixtures ensuring runtime files never pollute the repository."""

from pathlib import Path

import pytest
from ieee_agent.config import get_settings


@pytest.fixture(autouse=True)
def _isolate_runtime_paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Redirect mutable SQLite/JSONL runtime paths into each test's tmp_path."""
    monkeypatch.setenv("APP_DB_PATH", str(tmp_path / "app.db"))
    monkeypatch.setenv("CHECKPOINT_DB_PATH", str(tmp_path / "checkpoints.db"))
    monkeypatch.setenv("AUDIT_LEDGER_PATH", str(tmp_path / "audit_ledger.jsonl"))
    monkeypatch.setenv("VTOOLS_CACHE_PATH", str(tmp_path / "vtools_last_live.json"))
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()
