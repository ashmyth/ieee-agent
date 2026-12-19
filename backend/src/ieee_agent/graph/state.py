"""Typed LangGraph State for ieee-agent."""

from typing import Any, TypedDict


class IEEEAgentGraphState(TypedDict, total=False):
    thread_id: str
    ou_preset: str
    reporting_year: int
    force_offline_vtools: bool
    linked_event_id: str | None

    # Raw inputs (stored locally; CSV raw rows NEVER enter LLM prompts)
    poster_bytes: bytes | None
    csv_bytes: bytes | None
    whatsapp_text: str

    # Sanitized / Local products
    sanitized_poster_bytes: bytes | None
    poster_ocr_text: str
    scrubbed_whatsapp_text: str
    pii_masked_counts: dict[str, int]
    injection_quarantined: bool
    injection_rules_hit: list[str]
    csv_summary: dict[str, Any] | None

    # vTools Baseline
    vtools_source: str
    baseline_events: list[dict[str, Any]]
    baseline_compliance: dict[str, Any]

    # Extraction & Two-Tier Self-Eval
    event_draft: dict[str, Any] | None
    self_eval_verdict: dict[str, Any] | None
    extraction_attempt: int
    draft_hash_history: list[str]
    outreach_drafts: list[dict[str, Any]]
    llm_telemetry: dict[str, Any]
    llm_calls_used: int
    llm_input_tokens_used: int
    llm_output_tokens_used: int
    llm_cost_usd: float
    llm_fallback_triggered: bool

    # HITL & Compliance / Catch-up
    human_edits_diff: list[dict[str, Any]]
    projected_compliance: dict[str, Any]
    catchup_plan: list[dict[str, Any]]
    plan_simulation_proof: dict[str, Any] | None
    planner_attempt: int
    revision_notes: str

    # Deliverables & Final Audit Seal
    vtools_export: dict[str, Any]
    annual_report_markdown: str
    catchup_action_kit: dict[str, Any]
    audit_seal: dict[str, Any] | None
    workflow_status: str
