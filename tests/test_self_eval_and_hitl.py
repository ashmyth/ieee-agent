"""End-to-end tests for VReAct gates, abstention invariant, and LangGraph HITL pause/resume."""

from pathlib import Path

import pytest
from ieee_agent.graph.builder import build_ieee_agent_graph
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import Command

REPO_ROOT = Path(__file__).resolve().parents[1]
DEMO_DIR = REPO_ROOT / "data" / "demo_evidence"


@pytest.mark.eval_fast
@pytest.mark.asyncio
async def test_full_langgraph_vreact_and_two_hitl_checkpoints():
    graph = build_ieee_agent_graph(checkpointer=MemorySaver())
    config = {"configurable": {"thread_id": "test-hitl-thread-1"}}

    initial_state = {
        "thread_id": "test-hitl-thread-1",
        "ou_preset": "mec_sb_cs",
        "reporting_year": 2026,
        "force_offline_vtools": True,
        "poster_bytes": (DEMO_DIR / "sample_mec_cs_poster.png").read_bytes(),
        "csv_bytes": (DEMO_DIR / "sample_attendance_raw.csv").read_bytes(),
        "whatsapp_text": (DEMO_DIR / "sample_whatsapp_excom.txt").read_text(encoding="utf-8"),
    }

    # Run 1 -> Should pause at Checkpoint 1 (missing speaker email/bio + attendance walk-in conflict)
    res1 = await graph.ainvoke(initial_state, config=config)
    assert "__interrupt__" in res1
    cp1 = res1["__interrupt__"][0].value
    assert cp1["checkpoint"] == "CHECKPOINT_1_EXTRACTION"
    assert len(cp1["outreach_drafts"]) == 1
    assert res1["csv_summary"]["ieee_member_count"] == 16

    # Resume Checkpoint 1 with human overrides (18 IEEE attended + speaker email & bio)
    decision_1 = {
        "action": "APPROVE_OR_EDIT",
        "reviewer_name": "Ashmyth S",
        "conflict_resolutions": {"ieee_members_attended": 18},
        "field_overrides": {
            "speakers[0].email": "arjun.menon@ibssoftware.example.com",
            "speakers[0].biography": "Dr. Arjun Menon is Senior Staff AI Architect at IBS Software Kochi specializing in Edge AI.",
        },
    }
    res2 = await graph.ainvoke(Command(resume=decision_1), config=config)
    assert "__interrupt__" in res2
    cp2 = res2["__interrupt__"][0].value
    assert cp2["checkpoint"] == "CHECKPOINT_2_SIGNOFF"
    assert cp2["plan_simulation_proof"]["all_deficits_cleared"] is True
    assert len(cp2["human_edits_diff"]) == 3

    # Resume Checkpoint 2 with Officer Sign-Off
    decision_2 = {
        "action": "SIGN_OFF_AND_FINALIZE",
        "approved_by_name": "Ashmyth S",
        "approved_by_ieee_member_id": "94827163",
        "officer_role": "SB_CHAIR",
        "attestation_checked": True,
    }
    res3 = await graph.ainvoke(Command(resume=decision_2), config=config)
    assert res3["workflow_status"] == "SIGNED_OFF_AND_SEALED"
    assert res3["audit_seal"]["audit_seal_sha256"]
    assert res3["vtools_export"]["attendance_report"]["ieee_attended"] == 18
