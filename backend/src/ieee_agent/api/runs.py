"""Workflow run endpoints: multipart upload, inline SSE streaming & run inspection."""

import base64
import json
import time
import uuid
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, Request, Response, UploadFile
from opentelemetry.trace import Status, StatusCode
from sse_starlette.sse import EventSourceResponse

from ..config import get_settings
from ..graph.runtime import open_graph, sign_state_token
from ..observability.tracing import init_otel, record_telemetry_totals
from ..schemas.events import SSEEventEnvelope

router = APIRouter(prefix="/api/v1/runs", tags=["runs"])
_TRACER = init_otel()

_SUMMARY_KEYS = (
    "workflow_status",
    "vtools_source",
    "csv_summary",
    "pii_masked_counts",
    "injection_quarantined",
    "injection_rules_hit",
    "event_draft",
    "self_eval_verdict",
    "outreach_drafts",
    "projected_compliance",
    "catchup_plan",
    "plan_simulation_proof",
    "vtools_export",
    "annual_report_markdown",
    "catchup_action_kit",
    "audit_seal",
    "llm_telemetry",
)


def _extract_summary(node_out: Any) -> dict[str, Any]:
    if not isinstance(node_out, dict):
        return {}
    return {k: node_out[k] for k in _SUMMARY_KEYS if k in node_out}


def _poster_data_url(values: dict[str, Any]) -> str | None:
    raw = values.get("sanitized_poster_bytes")
    if isinstance(raw, (bytes, bytearray)) and len(raw) > 0:
        b64 = base64.b64encode(bytes(raw)).decode("ascii")
        return f"data:image/png;base64,{b64}"
    return None


def serialize_run_snapshot(thread_id: str, values: dict[str, Any], active_interrupt: Any = None, state_token: str | None = None) -> dict[str, Any]:
    return {
        "thread_id": thread_id,
        "ou_preset": values.get("ou_preset"),
        "workflow_status": values.get("workflow_status", "UNKNOWN"),
        "active_interrupt": active_interrupt,
        "state_token": state_token,
        "vtools_source": values.get("vtools_source"),
        "csv_summary": values.get("csv_summary"),
        "pii_masked_counts": values.get("pii_masked_counts"),
        "injection_quarantined": values.get("injection_quarantined", False),
        "injection_rules_hit": values.get("injection_rules_hit", []),
        "scrubbed_whatsapp_text": values.get("scrubbed_whatsapp_text", ""),
        "poster_ocr_text": values.get("poster_ocr_text", ""),
        "poster_data_url": _poster_data_url(values),
        "event_draft": values.get("event_draft"),
        "self_eval_verdict": values.get("self_eval_verdict"),
        "outreach_drafts": values.get("outreach_drafts", []),
        "baseline_compliance": values.get("baseline_compliance"),
        "projected_compliance": values.get("projected_compliance"),
        "catchup_plan": values.get("catchup_plan", []),
        "plan_simulation_proof": values.get("plan_simulation_proof"),
        "vtools_export": values.get("vtools_export"),
        "annual_report_markdown": values.get("annual_report_markdown"),
        "catchup_action_kit": values.get("catchup_action_kit"),
        "audit_seal": values.get("audit_seal"),
        "llm_telemetry": values.get("llm_telemetry"),
    }


async def stream_graph_events(
    app: Any,
    thread_id: str,
    input_or_command: Any,
):
    """Execute LangGraph inline within the HTTP response and yield typed SSE envelopes."""
    settings = get_settings()
    config = {"configurable": {"thread_id": thread_id}}

    yield SSEEventEnvelope(
        event_type="run.started",
        thread_id=thread_id,
        payload={"status": "RUNNING"},
    )

    try:
        async with open_graph(app, settings) as graph:
            t_node = time.perf_counter()
            pending_interrupt: dict[str, Any] | None = None
            async for chunk in graph.astream(input_or_command, config=config, stream_mode="updates"):
                for node_name, node_out in chunk.items():
                    if node_name == "__interrupt__":
                        intr = node_out[0]
                        pending_interrupt = dict(intr.value if hasattr(intr, "value") else intr)
                        continue

                    duration_ms = round((time.perf_counter() - t_node) * 1000.0, 2)
                    t_node = time.perf_counter()
                    with _TRACER.start_as_current_span(f"graph.{node_name}") as span:
                        span.set_attribute("ieee.thread_id", thread_id)
                        span.set_attribute("ieee.node", node_name)
                        span.set_attribute("ieee.duration_ms", duration_ms)
                        span.set_status(Status(StatusCode.OK))

                    summary_payload = _extract_summary(node_out)
                    summary_payload["duration_ms"] = duration_ms
                    if "llm_telemetry" in summary_payload:
                        record_telemetry_totals(summary_payload["llm_telemetry"])

                    yield SSEEventEnvelope(
                        event_type="node.completed",
                        thread_id=thread_id,
                        node=node_name,
                        payload=summary_payload,
                    )

            snap = await graph.aget_state(config)
            if pending_interrupt is not None:
                pending_interrupt["state_token"] = sign_state_token(
                    snap.values,
                    settings.audit_hmac_secret.get_secret_value(),
                    checkpoint=str(pending_interrupt.get("checkpoint") or ""),
                )
                poster_url = _poster_data_url(snap.values)
                if poster_url and isinstance(pending_interrupt.get("raw_evidence_preview"), dict):
                    pending_interrupt["raw_evidence_preview"]["poster_data_url"] = poster_url
                yield SSEEventEnvelope(
                    event_type="hitl.interrupt",
                    thread_id=thread_id,
                    node="hitl_gate",
                    payload=pending_interrupt,
                )
            else:
                yield SSEEventEnvelope(
                    event_type="run.completed",
                    thread_id=thread_id,
                    payload=serialize_run_snapshot(thread_id, snap.values),
                )
    except Exception as exc:
        yield SSEEventEnvelope(
            event_type="run.error",
            thread_id=thread_id,
            payload={"error": str(exc)},
        )


def _extract_interrupt_from_snapshot(snap: Any) -> dict[str, Any] | None:
    intr_list = getattr(snap, "interrupts", None) or []
    if not intr_list and getattr(snap, "tasks", None):
        for task in snap.tasks:
            if getattr(task, "interrupts", None):
                intr_list = task.interrupts
                break
    if not intr_list:
        return None
    intr = intr_list[0]
    val = intr.value if hasattr(intr, "value") else intr
    return dict(val) if isinstance(val, dict) else {"value": val}


async def run_graph_sync_response(app: Any, thread_id: str, input_or_command: Any) -> dict[str, Any]:
    """Run graph inline until interrupt or completion and return a single JSON snapshot."""
    events: list[dict[str, Any]] = []
    async for env in stream_graph_events(app, thread_id, input_or_command):
        events.append(env.model_dump())
        if env.event_type == "run.error":
            raise HTTPException(status_code=500, detail=env.payload.get("error", "Graph execution error"))

    settings = get_settings()
    config = {"configurable": {"thread_id": thread_id}}
    async with open_graph(app, settings) as graph:
        snap = await graph.aget_state(config)
        active_intr = None
        if events and events[-1].get("event_type") == "hitl.interrupt":
            active_intr = events[-1]["payload"]
        else:
            active_intr = _extract_interrupt_from_snapshot(snap)
            if active_intr is not None:
                active_intr["state_token"] = sign_state_token(
                    snap.values,
                    settings.audit_hmac_secret.get_secret_value(),
                    checkpoint=str(active_intr.get("checkpoint") or ""),
                )
                poster_url = _poster_data_url(snap.values)
                if poster_url and isinstance(active_intr.get("raw_evidence_preview"), dict):
                    active_intr["raw_evidence_preview"]["poster_data_url"] = poster_url
        state_token = (
            active_intr.get("state_token")
            if isinstance(active_intr, dict)
            else None
        )
        out = serialize_run_snapshot(
            thread_id, snap.values, active_interrupt=active_intr, state_token=state_token
        )
        out["events"] = events
        return out


async def _read_bounded_upload(upload: UploadFile | None, max_bytes: int, label: str) -> bytes | None:
    if upload is None:
        return None
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(65536)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"{label} exceeds max allowed size ({max_bytes} bytes).",
            )
        chunks.append(chunk)
    data = b"".join(chunks)
    return data if len(data) > 0 else None


@router.post("")
async def create_run(
    request: Request,
    ou_preset: str = Form("mec_sb_cs"),
    whatsapp_text: str = Form(""),
    force_offline_vtools: bool = Form(False),
    linked_event_id: str | None = Form(None),
    stream: bool = Form(True),
    poster: UploadFile | None = File(None),
    attendance_csv: UploadFile | None = File(None),
):
    settings = get_settings()
    poster_bytes = await _read_bounded_upload(poster, settings.max_image_bytes, "Poster image")
    csv_bytes = await _read_bounded_upload(attendance_csv, settings.max_csv_bytes, "Attendance CSV")

    if not poster_bytes and not csv_bytes and not whatsapp_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Provide at least one artifact: poster image, attendance CSV, or ExCom/WhatsApp notes.",
        )

    thread_id = f"run-{uuid.uuid4().hex[:10]}"
    initial_state = {
        "thread_id": thread_id,
        "ou_preset": ou_preset,
        "reporting_year": 2026,
        "force_offline_vtools": force_offline_vtools,
        "linked_event_id": linked_event_id or None,
        "poster_bytes": poster_bytes,
        "csv_bytes": csv_bytes,
        "whatsapp_text": whatsapp_text,
    }

    wants_stream = stream or "text/event-stream" in (request.headers.get("accept") or "").lower()
    if wants_stream:
        async def sse_gen():
            async for env in stream_graph_events(request.app, thread_id, initial_state):
                yield {"event": env.event_type, "data": json.dumps(env.model_dump())}

        return EventSourceResponse(sse_gen())

    return await run_graph_sync_response(request.app, thread_id, initial_state)


@router.get("/{thread_id}")
async def get_run_state(thread_id: str, request: Request) -> dict[str, Any]:
    settings = get_settings()
    config = {"configurable": {"thread_id": thread_id}}
    async with open_graph(request.app, settings) as graph:
        snap = await graph.aget_state(config)
        if not snap or not snap.values:
            raise HTTPException(status_code=404, detail="Unknown thread_id")
        active_intr = _extract_interrupt_from_snapshot(snap)
        state_token = None
        if active_intr is not None:
            state_token = sign_state_token(
                snap.values,
                settings.audit_hmac_secret.get_secret_value(),
                checkpoint=str(active_intr.get("checkpoint") or ""),
            )
            active_intr["state_token"] = state_token
            poster_url = _poster_data_url(snap.values)
            if poster_url and isinstance(active_intr.get("raw_evidence_preview"), dict):
                active_intr["raw_evidence_preview"]["poster_data_url"] = poster_url
        return serialize_run_snapshot(
            thread_id,
            snap.values,
            active_interrupt=active_intr,
            state_token=state_token,
        )


@router.get("/{thread_id}/poster")
async def get_run_poster(thread_id: str, request: Request) -> Response:
    settings = get_settings()
    config = {"configurable": {"thread_id": thread_id}}
    async with open_graph(request.app, settings) as graph:
        snap = await graph.aget_state(config)
        if not snap or not snap.values:
            raise HTTPException(status_code=404, detail="Unknown thread_id")
        raw = snap.values.get("sanitized_poster_bytes")
        if not raw:
            raise HTTPException(status_code=404, detail="No poster attached to this run")
        return Response(content=bytes(raw), media_type="image/png")
