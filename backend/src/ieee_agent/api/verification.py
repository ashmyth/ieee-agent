"""HITL Verification resume endpoint (Command(resume=...)) for Checkpoints 1 & 2."""

import json
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request
from langgraph.types import Command
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from ..config import get_settings
from ..graph.runtime import open_graph, verify_state_token
from ..schemas.hitl import ExtractionReviewDecision, OfficerSignOffDecision
from .runs import run_graph_sync_response, stream_graph_events

router = APIRouter(prefix="/api/v1/runs", tags=["verification"])

_EXPECTED_NEXT_NODE = {
    "CHECKPOINT_1_EXTRACTION": "human_review_extraction",
    "CHECKPOINT_2_SIGNOFF": "human_signoff_final",
}


class VerifyRunRequest(BaseModel):
    checkpoint: Literal["CHECKPOINT_1_EXTRACTION", "CHECKPOINT_2_SIGNOFF"]
    decision: dict[str, Any]
    stream: bool = False
    state_token: str | None = None


@router.post("/{thread_id}/verify")
async def verify_and_resume(thread_id: str, body: VerifyRunRequest, request: Request):
    if body.checkpoint == "CHECKPOINT_1_EXTRACTION":
        validated = ExtractionReviewDecision.model_validate(body.decision)
    else:
        validated = OfficerSignOffDecision.model_validate(body.decision)
        if validated.action == "SIGN_OFF_AND_FINALIZE" and not validated.attestation_checked:
            raise HTTPException(
                status_code=422,
                detail="Officer attestation checkbox must be checked before sealing.",
            )

    settings = get_settings()
    config = {"configurable": {"thread_id": thread_id}}
    expected_node = _EXPECTED_NEXT_NODE[body.checkpoint]

    async with open_graph(request.app, settings) as graph:
        snap = await graph.aget_state(config)
        if snap and snap.values:
            next_nodes = tuple(getattr(snap, "next", ()) or ())
            if not next_nodes:
                raise HTTPException(
                    status_code=409,
                    detail=f"Workflow run '{thread_id}' is already completed or parked.",
                )
            if expected_node not in next_nodes:
                raise HTTPException(
                    status_code=409,
                    detail=f"Checkpoint mismatch: run is paused at {next_nodes}, expected {expected_node}.",
                )
        else:
            if not body.state_token:
                raise HTTPException(status_code=404, detail="Unknown thread_id (no checkpoint state found)")
            rehydrated = verify_state_token(
                body.state_token,
                settings.audit_hmac_secret.get_secret_value(),
                expected_thread_id=thread_id,
                expected_checkpoint=body.checkpoint,
            )
            if not rehydrated:
                raise HTTPException(status_code=401, detail="Invalid or expired checkpoint state_token")
            as_node = (
                "self_eval_extraction"
                if body.checkpoint == "CHECKPOINT_1_EXTRACTION"
                else "format_deliverables"
            )
            await graph.aupdate_state(config, rehydrated, as_node=as_node)
            async for _ in graph.astream(None, config=config, stream_mode="updates"):
                pass
            snap_after = await graph.aget_state(config)
            if expected_node not in tuple(getattr(snap_after, "next", ()) or ()):
                raise HTTPException(
                    status_code=409,
                    detail="Rehydrated checkpoint did not settle at expected verification gate.",
                )

    resume_cmd = Command(resume=validated.model_dump())
    wants_stream = body.stream or "text/event-stream" in (request.headers.get("accept") or "").lower()
    if wants_stream:
        async def sse_gen():
            async for env in stream_graph_events(request.app, thread_id, resume_cmd):
                yield {"event": env.event_type, "data": json.dumps(env.model_dump())}

        return EventSourceResponse(sse_gen())

    return await run_graph_sync_response(request.app, thread_id, resume_cmd)
