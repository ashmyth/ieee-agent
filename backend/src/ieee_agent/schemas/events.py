"""Typed Server-Sent Events (SSE) envelope schema for real-time streaming."""

from datetime import UTC, datetime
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
        default_factory=lambda: datetime.now(UTC).isoformat()
    )
    payload: dict[str, Any] = Field(default_factory=dict)
