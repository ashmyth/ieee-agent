"""LangGraph runtime helpers: serverless-safe AsyncSqliteSaver access & HMAC state tokens."""

import base64
import hashlib
import hmac
import json
import time
from contextlib import asynccontextmanager
from typing import Any

from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from ..config import Settings, get_settings
from .builder import build_ieee_agent_graph

_SERIALIZABLE_STATE_KEYS = (
    "thread_id",
    "ou_preset",
    "reporting_year",
    "force_offline_vtools",
    "linked_event_id",
    "whatsapp_text",
    "poster_ocr_text",
    "scrubbed_whatsapp_text",
    "pii_masked_counts",
    "injection_quarantined",
    "injection_rules_hit",
    "csv_summary",
    "vtools_source",
    "baseline_events",
    "baseline_compliance",
    "event_draft",
    "self_eval_verdict",
    "extraction_attempt",
    "draft_hash_history",
    "outreach_drafts",
    "llm_telemetry",
    "llm_calls_used",
    "llm_input_tokens_used",
    "llm_output_tokens_used",
    "llm_cost_usd",
    "llm_fallback_triggered",
    "human_edits_diff",
    "projected_compliance",
    "catchup_plan",
    "plan_simulation_proof",
    "planner_attempt",
    "revision_notes",
    "vtools_export",
    "annual_report_markdown",
    "catchup_action_kit",
    "audit_seal",
    "workflow_status",
)


@asynccontextmanager
async def open_graph(app: Any, settings: Settings | None = None):
    """Yield compiled LangGraph bound to lifespan checkpointer or fresh AsyncSqliteSaver."""
    existing = getattr(getattr(app, "state", None), "graph", None)
    if existing is not None:
        yield existing
        return

    cfg = settings or get_settings()
    ckpt_path = cfg.resolve_path(cfg.checkpoint_db_path)
    ckpt_path.parent.mkdir(parents=True, exist_ok=True)
    async with AsyncSqliteSaver.from_conn_string(str(ckpt_path)) as checkpointer:
        yield build_ieee_agent_graph(checkpointer=checkpointer)


def sign_state_token(
    values: dict[str, Any],
    secret: str,
    *,
    checkpoint: str = "",
    ttl_seconds: int = 3600,
) -> str:
    """Create a thread/checkpoint/TTL-bound HMAC-signed checkpoint token."""
    compact = {k: values[k] for k in _SERIALIZABLE_STATE_KEYS if k in values}
    envelope = {
        "thread_id": values.get("thread_id"),
        "checkpoint": checkpoint,
        "exp": int(time.time()) + ttl_seconds,
        "state": compact,
    }
    raw = json.dumps(envelope, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii")
    sig = hmac.new(secret.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_state_token(
    token: str,
    secret: str,
    *,
    expected_thread_id: str | None = None,
    expected_checkpoint: str | None = None,
) -> dict[str, Any] | None:
    """Verify HMAC signature, expiry, thread_id, and checkpoint binding of a state token."""
    if not token or "." not in token:
        return None
    try:
        b64, sig = token.rsplit(".", 1)
        expected = hmac.new(secret.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        raw = base64.urlsafe_b64decode(b64.encode("ascii"))
        envelope = json.loads(raw.decode("utf-8"))
        if not isinstance(envelope, dict):
            return None
        if int(envelope.get("exp", 0)) < int(time.time()):
            return None
        if expected_thread_id and envelope.get("thread_id") != expected_thread_id:
            return None
        if expected_checkpoint and envelope.get("checkpoint") != expected_checkpoint:
            return None
        state = envelope.get("state")
        return state if isinstance(state, dict) else None
    except Exception:
        return None
