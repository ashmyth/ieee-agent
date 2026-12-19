"""LangGraph StateGraph assembly with bounded self-eval loops & AsyncSqliteSaver."""

from langgraph.graph import END, START, StateGraph

from .nodes import (
    catchup_planner_node,
    compliance_engine_node,
    extract_artifacts_node,
    format_deliverables_node,
    human_review_extraction_node,
    human_signoff_final_node,
    intake_guard_node,
    self_eval_extraction_node,
    vtools_sync_node,
)
from .state import IEEEAgentGraphState


def _route_after_self_eval(state: IEEEAgentGraphState) -> str:
    verdict = state.get("self_eval_verdict") or {}
    attempt = state.get("extraction_attempt", 0)
    history = state.get("draft_hash_history", [])

    # Duplicate-output hash guard prevents infinite identical retries
    if len(history) >= 2 and history[-1] == history[-2]:
        return "human_review_extraction"

    has_retryable = any(i.get("severity") == "RETRYABLE_ERROR" for i in verdict.get("issues", []))
    if has_retryable and attempt < 2:
        return "extract_artifacts"
    return "human_review_extraction"


def build_ieee_agent_graph(checkpointer=None):
    builder = StateGraph(IEEEAgentGraphState)

    builder.add_node("intake_guard", intake_guard_node)
    builder.add_node("vtools_sync", vtools_sync_node)
    builder.add_node("extract_artifacts", extract_artifacts_node)
    builder.add_node("self_eval_extraction", self_eval_extraction_node)
    builder.add_node("human_review_extraction", human_review_extraction_node)
    builder.add_node("compliance_engine", compliance_engine_node)
    builder.add_node("catchup_planner", catchup_planner_node)
    builder.add_node("format_deliverables", format_deliverables_node)
    builder.add_node("human_signoff_final", human_signoff_final_node)

    builder.add_edge(START, "intake_guard")
    builder.add_edge("intake_guard", "vtools_sync")
    builder.add_edge("vtools_sync", "extract_artifacts")
    builder.add_edge("extract_artifacts", "self_eval_extraction")
    builder.add_conditional_edges(
        "self_eval_extraction",
        _route_after_self_eval,
        {
            "extract_artifacts": "extract_artifacts",
            "human_review_extraction": "human_review_extraction",
        },
    )
    builder.add_edge("compliance_engine", "catchup_planner")
    builder.add_edge("catchup_planner", "format_deliverables")
    builder.add_edge("format_deliverables", "human_signoff_final")

    return builder.compile(checkpointer=checkpointer)
