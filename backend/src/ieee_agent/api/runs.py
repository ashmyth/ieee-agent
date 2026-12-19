"""Workflow run endpoints: multipart upload, 1-click demo launch & SSE streaming."""

import asyncio
import json
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from ..config import get_settings
from ..observability.tracing import init_otel
from ..schemas.events import SSEEventEnvelope

router = APIRouter(prefix="/api/v1/runs", tags=["runs"])
_TRACER = init_otel()


class DemoRunRequest(BaseModel):
    ou_preset: str = "mec_sb_cs"
    force_offline_vtools: bool = True


def _get_run_queues(request: Request) -> dict[str, asyncio.Queue]:
    return request.app.state.run_queues


def _get_pending_inputs(request: Request) -> dict[str, dict[str, Any]]:
    return request.app.state.pending_inputs


async def _drive_graph(app, thread_id: str, input_or_command: Any) -> None:
    queue: asyncio.Queue = app.state.run_queues[thread_id]
    graph = app.state.graph
    config = {"configurable": {"thread_id": thread_id}}

    await queue.put(
        SSEEventEnvelope(
            event_type="run.started",
            thread_id=thread_id,
            payload={"status": "RUNNING"},
        )
    )

    try:
        async for chunk in graph.astream(input_or_command, config=config, stream_mode="updates"):
            for node_name, node_out in chunk.items():
                if node_name == "__interrupt__":
                    intr = node_out[0]
                    await queue.put(
                        SSEEventEnvelope(
                            event_type="hitl.interrupt",
                            thread_id=thread_id,
                            node="hitl_gate",
                            payload=intr.value if hasattr(intr, "value") else intr,
                        )
                    )
                    return

                with _TRACER.start_as_current_span(f"graph.{node_name}") as span:
                    span.set_attribute("ieee.thread_id", thread_id)
                    span.set_attribute("ieee.node", node_name)

                summary_payload: dict[str, Any] = {}
                if isinstance(node_out, dict):
                    for k in (
                        "workflow_status",
                        "vtools_source",
                        "csv_summary",
                        "pii_masked_counts",
                        "injection_quarantined",
                        "self_eval_verdict",
                        "projected_compliance",
                        "plan_simulation_proof",
                        "vtools_export",
                        "annual_report_markdown",
                        "catchup_action_kit",
                        "audit_seal",
                        "llm_telemetry",
                    ):
                        if k in node_out:
                            summary_payload[k] = node_out[k]

                await queue.put(
                    SSEEventEnvelope(
                        event_type="node.completed",
                        thread_id=thread_id,
                        node=node_name,
                        payload=summary_payload,
                    )
                )

        snap = await graph.aget_state(config)
        await queue.put(
            SSEEventEnvelope(
                event_type="run.completed",
                thread_id=thread_id,
                payload={
                    "workflow_status": snap.values.get("workflow_status"),
                    "audit_seal": snap.values.get("audit_seal"),
                    "vtools_export": snap.values.get("vtools_export"),
                    "annual_report_markdown": snap.values.get("annual_report_markdown"),
                },
            )
        )
    except Exception as exc:
        await queue.put(
            SSEEventEnvelope(
                event_type="run.error",
                thread_id=thread_id,
                payload={"error": str(exc)},
            )
        )


@router.post("/demo")
async def start_demo_run(req: DemoRunRequest, request: Request) -> dict[str, str]:
    settings = get_settings()
    demo_dir = settings.repo_root / "data" / "demo_evidence"
    thread_id = f"demo-{uuid.uuid4().hex[:10]}"

    initial_state = {
        "thread_id": thread_id,
        "ou_preset": req.ou_preset,
        "reporting_year": 2026,
        "force_offline_vtools": req.force_offline_vtools,
        "poster_bytes": (demo_dir / "sample_mec_cs_poster.png").read_bytes(),
        "csv_bytes": (demo_dir / "sample_attendance_raw.csv").read_bytes(),
        "whatsapp_text": (demo_dir / "sample_whatsapp_excom.txt").read_text(encoding="utf-8"),
    }
    _get_run_queues(request)[thread_id] = asyncio.Queue()
    _get_pending_inputs(request)[thread_id] = initial_state
    asyncio.create_task(_drive_graph(request.app, thread_id, initial_state))
    return {"thread_id": thread_id, "stream_url": f"/api/v1/runs/{thread_id}/stream"}


@router.post("")
async def create_run(
    request: Request,
    ou_preset: str = Form("mec_sb_cs"),
    whatsapp_text: str = Form(""),
    force_offline_vtools: bool = Form(False),
    poster: UploadFile | None = File(None),
    attendance_csv: UploadFile | None = File(None),
) -> dict[str, str]:
    thread_id = f"run-{uuid.uuid4().hex[:10]}"
    poster_bytes = await poster.read() if poster else None
    csv_bytes = await attendance_csv.read() if attendance_csv else None

    initial_state = {
        "thread_id": thread_id,
        "ou_preset": ou_preset,
        "reporting_year": 2026,
        "force_offline_vtools": force_offline_vtools,
        "poster_bytes": poster_bytes,
        "csv_bytes": csv_bytes,
        "whatsapp_text": whatsapp_text,
    }
    _get_run_queues(request)[thread_id] = asyncio.Queue()
    _get_pending_inputs(request)[thread_id] = initial_state
    asyncio.create_task(_drive_graph(request.app, thread_id, initial_state))
    return {"thread_id": thread_id, "stream_url": f"/api/v1/runs/{thread_id}/stream"}


@router.get("/{thread_id}/stream")
async def stream_run(thread_id: str, request: Request):
    queues = _get_run_queues(request)
    if thread_id not in queues:
        raise HTTPException(status_code=404, detail="Unknown thread_id")

    queue = queues[thread_id]

    async def event_generator():
        while True:
            if await request.is_disconnected():
                break
            try:
                env: SSEEventEnvelope = await asyncio.wait_for(queue.get(), timeout=15.0)
                yield {
                    "event": env.event_type,
                    "data": json.dumps(env.model_dump()),
                }
                if env.event_type in ("hitl.interrupt", "run.completed", "run.error"):
                    break
            except asyncio.TimeoutError:
                yield {"event": "ping", "data": "{}"}

    return EventSourceResponse(event_generator())
