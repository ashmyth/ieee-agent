"""OpenTelemetry DualSinkSpanProcessor (in-memory ring + SSE) & structlog PII/key redactor."""

import re
from collections import deque
from datetime import UTC, datetime
from typing import Any

import structlog
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import ReadableSpan, SpanProcessor, TracerProvider

_KEY_REDACT_RE = re.compile(
    r"(AIza[0-9A-Za-z_\-]{20,}|gsk_[0-9A-Za-z]{15,}|(?:ghp|github_pat)_[0-9A-Za-z_]{15,}|"
    r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?:\+91[\-\s]?)?[6-9]\d{4}[\-\s]?\d{5})"
)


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
    """Captures OpenTelemetry graph/LLM spans in memory for instant /telemetry/summary inspection."""

    def __init__(self, max_spans: int = 200) -> None:
        self.spans: deque[dict[str, Any]] = deque(maxlen=max_spans)

    def on_end(self, span: ReadableSpan) -> None:
        if not span.name.startswith(("graph.", "llm.", "vtools.")):
            return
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
                "timestamp_utc": datetime.now(UTC).isoformat(),
            }
        )


_RING_PROCESSOR = RingBufferSpanProcessor()
_OTEL_INITIALIZED = False
_TELEMETRY_TOTALS: dict[str, Any] = {
    "total_cost_usd": 0.0,
    "total_input_tokens": 0,
    "total_output_tokens": 0,
    "total_calls": 0,
    "active_model": None,
    "fallback_triggered": False,
}


def init_otel(service_name: str = "ieee-agent") -> trace.Tracer:
    global _OTEL_INITIALIZED
    if not _OTEL_INITIALIZED:
        provider = TracerProvider(resource=Resource.create({"service.name": service_name}))
        provider.add_span_processor(_RING_PROCESSOR)
        trace.set_tracer_provider(provider)
        _OTEL_INITIALIZED = True
    return trace.get_tracer(service_name)


def record_telemetry_totals(meta: dict[str, Any]) -> None:
    if not meta:
        return
    in_tok = int(meta.get("input_tokens", 0) or 0)
    out_tok = int(meta.get("output_tokens", 0) or 0)
    cost = float(meta.get("cost_usd", 0.0) or 0.0)
    _TELEMETRY_TOTALS["total_input_tokens"] += in_tok
    _TELEMETRY_TOTALS["total_output_tokens"] += out_tok
    _TELEMETRY_TOTALS["total_cost_usd"] = round(_TELEMETRY_TOTALS["total_cost_usd"] + cost, 6)
    if in_tok > 0 or out_tok > 0 or cost > 0:
        _TELEMETRY_TOTALS["total_calls"] += 1
    if meta.get("model"):
        _TELEMETRY_TOTALS["active_model"] = str(meta["model"])
    if meta.get("fallback_triggered"):
        _TELEMETRY_TOTALS["fallback_triggered"] = True


def get_telemetry_totals() -> dict[str, Any]:
    return dict(_TELEMETRY_TOTALS)


def get_recent_spans() -> list[dict[str, Any]]:
    return list(_RING_PROCESSOR.spans)
