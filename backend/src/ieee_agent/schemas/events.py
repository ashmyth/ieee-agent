"""Typed Server-Sent Events (SSE) envelope schema for real-time streaming."""

from datetime import datetime, timezone
from typing import Any, Literal
from pydantic import BaseModel, Field


class SSEEventEnvelope(BaseModel):
    event_type: Literal[
        "run.started",
        "node.completed",
        "eval.verdict",
        "hitl.interrupt",
        "telemetry.span",
        "run.completed",
        "run.error",
    ]
    thread_id: str
    node: str | None = None
    timestamp_utc: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    payload: dict[str, Any] = Field(default_factory=dict)
