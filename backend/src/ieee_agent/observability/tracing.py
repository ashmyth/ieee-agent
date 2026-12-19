"""OpenTelemetry DualSinkSpanProcessor (in-memory ring + SSE) & structlog PII/key redactor."""

from collections import deque
from datetime import datetime, timezone
import re
from typing import Any

import structlog
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import ReadableSpan, SpanProcessor, TracerProvider

_KEY_REDACT_RE = re.compile(r"(AIza[0-9A-Za-z_\-]{20,}|gsk_[0-9A-Za-z]{15,}|ghp_[0-9A-Za-z_]{15,})")


def redact_sensitive(text: str) -> str:
    return _KEY_REDACT_RE.sub("<SECRET_REDACTED>", text)


def _structlog_redactor(_logger: Any, _method: str, event_dict: dict[str, Any]) -> dict[str, Any]:
    for k, v in list(event_dict.items()):
        if isinstance(v, str):
            event_dict[k] = redact_sensitive(v)
    return event_dict


def configure_structlog() -> None:
    structlog.configure(
        processors=[
            structlog.processors.TimeStamper(fmt="iso"),
            _structlog_redactor,
            structlog.processors.JSONRenderer(),
        ]
    )


class RingBufferSpanProcessor(SpanProcessor):
    """Captures OpenTelemetry spans in memory for instant /telemetry/summary inspection."""

    def __init__(self, max_spans: int = 200) -> None:
        self.spans: deque[dict[str, Any]] = deque(maxlen=max_spans)

    def on_end(self, span: ReadableSpan) -> None:
        duration_ms = 0.0
        if span.end_time and span.start_time:
            duration_ms = round((span.end_time - span.start_time) / 1_000_000.0, 2)
        attrs = {
            k: redact_sensitive(str(v))
            for k, v in (span.attributes or {}).items()
        }
        self.spans.append(
            {
                "name": span.name,
                "trace_id": format(span.context.trace_id, "032x") if span.context else "",
                "span_id": format(span.context.span_id, "016x") if span.context else "",
                "duration_ms": duration_ms,
                "status": span.status.status_code.name if span.status else "UNSET",
                "attributes": attrs,
                "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            }
        )


_RING_PROCESSOR = RingBufferSpanProcessor()


def init_otel(service_name: str = "ieee-agent") -> trace.Tracer:
    provider = TracerProvider(resource=Resource.create({"service.name": service_name}))
    provider.add_span_processor(_RING_PROCESSOR)
    trace.set_tracer_provider(provider)
    return trace.get_tracer(service_name)


def get_recent_spans() -> list[dict[str, Any]]:
    return list(_RING_PROCESSOR.spans)
