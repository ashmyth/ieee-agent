"""HITL Verification resume endpoint (Command(resume=...)) for Checkpoints 1 & 2."""

import asyncio
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request
from langgraph.types import Command
from pydantic import BaseModel

from ..schemas.hitl import ExtractionReviewDecision, OfficerSignOffDecision
from .runs import _drive_graph

router = APIRouter(prefix="/api/v1/runs", tags=["verification"])


class VerifyRunRequest(BaseModel):
    checkpoint: Literal["CHECKPOINT_1_EXTRACTION", "CHECKPOINT_2_SIGNOFF"]
    decision: dict[str, Any]


@router.post("/{thread_id}/verify")
async def verify_and_resume(thread_id: str, body: VerifyRunRequest, request: Request) -> dict[str, str]:
    queues = request.app.state.run_queues
    if thread_id not in queues:
        raise HTTPException(status_code=404, detail="Unknown thread_id")

    if body.checkpoint == "CHECKPOINT_1_EXTRACTION":
        validated = ExtractionReviewDecision.model_validate(body.decision)
    else:
        validated = OfficerSignOffDecision.model_validate(body.decision)

    asyncio.create_task(
        _drive_graph(request.app, thread_id, Command(resume=validated.model_dump()))
    )
    return {"status": "resumed", "thread_id": thread_id}
