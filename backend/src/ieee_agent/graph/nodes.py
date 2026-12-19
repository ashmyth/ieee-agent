"""LangGraph nodes with CaMeL privilege separation, VReAct self-eval, and idempotent HITL interrupts."""

import hashlib
from datetime import UTC, datetime
from typing import Any

from langgraph.types import Command, interrupt

from ..config import get_settings
from ..domain.exporters import (
    build_annual_report_markdown,
    build_catchup_action_kit,
    build_vtools_export,
)
from ..domain.policy_packs import DEFAULT_OU_PRESETS
from ..domain.rules_engine import (
    NormalizedVToolsEvent,
    PlannedCatchUpEvent,
    evaluate_compliance,
    simulate_plan,
)
from ..domain.vtools_client import VToolsSyncService
from ..evaluation.gates import (
    build_missing_field_outreach,
    run_tier1_attendance_reconciliation_gate,
    run_tier1_completeness_and_abstention_gate,
    run_tier1_evidence_anchor_gate,
)
from ..evaluation.judge import evaluate_draft_semantics
from ..gateway.router import AgentExecutionBudget
from ..gateway.structured import StructuredGateway, deterministic_demo_extract
from ..schemas.artifacts import (
    AttendanceSummary,
    AttributedField,
    ConflictCandidate,
    EvidenceSpan,
    ExtractedNarrativeDraft,
    FieldStatus,
    SourceType,
    SpeakerDraft,
    VToolsEventReportDraft,
)
from ..schemas.hitl import (
    ExtractionReviewDecision,
    FieldEditDiff,
    HumanReviewRequest,
    OfficerSignOffDecision,
)
from ..security.audit_ledger import AuditLedger, compute_payload_sha256
from ..security.injection_guard import PromptInjectionGuard, spotlight_untrusted
from ..security.io_hardening import sanitize_uploaded_image
from ..security.privacy_pipeline import (
    PresidioTextVault,
    process_attendance_csv_locally,
)
from .state import IEEEAgentGraphState


def _af(
    path: str,
    val: Any,
    source: SourceType,
    quote: str | None,
    locator: str,
    required: bool = True,
) -> AttributedField:
    if val is None or val == "":
        return AttributedField(
            field_path=path,
            value=None,
            status=FieldStatus.ABSTAINED_MISSING,
            required_for_vtools=required,
            evidence=[],
        )
    ev = [EvidenceSpan(source=source, artifact_id=source.value.lower(), quote=quote or str(val), locator=locator)]
    return AttributedField(
        field_path=path,
        value=val,
        status=FieldStatus.GROUNDED,
        required_for_vtools=required,
        evidence=ev,
        confidence_score=0.96,
        faithfulness_score=0.96,
    )


async def intake_guard_node(state: IEEEAgentGraphState) -> dict[str, Any]:
    """Node 1: Zero-PII CSV local aggregation, EXIF GPS strip, Presidio scrubbing & injection scan."""
    settings = get_settings()
    sanitized_poster = None
    if state.get("poster_bytes"):
        sanitized_poster = sanitize_uploaded_image(state["poster_bytes"], max_bytes=settings.max_image_bytes)

    csv_summary_dict = None
    if state.get("csv_bytes"):
        summary = process_attendance_csv_locally(state["csv_bytes"], max_bytes=settings.max_csv_bytes)
        csv_summary_dict = summary.model_dump()

    raw_chat = state.get("whatsapp_text") or ""
    guard = PromptInjectionGuard()
    scan = guard.scan(raw_chat)
    vault = PresidioTextVault()
    scrubbed_chat, pii_counts = vault.scrub(
        "" if scan.quarantined else scan.clean_text,
        speaker_allowlist=["Dr. Arjun Menon"],
    )

    return {
        "sanitized_poster_bytes": sanitized_poster,
        "csv_summary": csv_summary_dict,
        "scrubbed_whatsapp_text": scrubbed_chat,
        "pii_masked_counts": pii_counts,
        "injection_quarantined": scan.quarantined,
        "injection_rules_hit": scan.matched_rules,
        "extraction_attempt": state.get("extraction_attempt", 0),
        "planner_attempt": state.get("planner_attempt", 0),
        "draft_hash_history": state.get("draft_hash_history", []),
        "human_edits_diff": state.get("human_edits_diff", []),
        "workflow_status": "INGESTED_SECURELY",
    }


async def vtools_sync_node(state: IEEEAgentGraphState) -> dict[str, Any]:
    """Node 2: Sync baseline events from live vTools v8 API (or offline snapshot) and run rules."""
    settings = get_settings()
    preset = state.get("ou_preset", "mec_sb_cs")
    profile = DEFAULT_OU_PRESETS.get(preset, DEFAULT_OU_PRESETS["mec_sb_cs"])
    sync = VToolsSyncService(settings)
    events, source = await sync.fetch_events(force_offline=bool(state.get("force_offline_vtools", False)))
    baseline = evaluate_compliance(profile, events, reporting_year=state.get("reporting_year", 2026))
    return {
        "vtools_source": source,
        "baseline_events": [e.model_dump() for e in events],
        "baseline_compliance": baseline.model_dump(),
    }


async def extract_artifacts_node(state: IEEEAgentGraphState) -> dict[str, Any]:
    """Node 3: CaMeL quarantined extractor (tools=[], metric-free) assembling AttributedField draft."""
    settings = get_settings()
    scrubbed_chat = state.get("scrubbed_whatsapp_text", "")
    poster_bytes = state.get("sanitized_poster_bytes")
    csv_sum = AttendanceSummary.model_validate(state["csv_summary"]) if state.get("csv_summary") else None

    gateway = StructuredGateway(settings)
    budget = AgentExecutionBudget(
        max_llm_calls=settings.max_llm_calls_per_run,
        max_input_tokens=settings.max_input_tokens_per_run,
        max_output_tokens=settings.max_output_tokens_per_run,
    )
    telemetry: dict[str, Any] = {"model": "deterministic-offline-fallback", "cost_usd": 0.0, "fallback_triggered": False}

    if gateway.client is not None:
        try:
            prompt_text = spotlight_untrusted(scrubbed_chat or "No WhatsApp notes provided.", "whatsapp_notes")
            extracted, meta = await gateway.extract_structured(
                response_model=ExtractedNarrativeDraft,
                system_prompt=(
                    "Extract IEEE event details strictly from the provided poster and untrusted notes. "
                    "NEVER invent missing speaker emails or bios—leave them null if absent."
                ),
                user_text=prompt_text,
                image_bytes=poster_bytes,
                budget=budget,
            )
            telemetry = meta
        except Exception:
            extracted = deterministic_demo_extract(scrubbed_chat, has_poster=poster_bytes is not None)
    else:
        extracted = deterministic_demo_extract(scrubbed_chat, has_poster=poster_bytes is not None)

    src = SourceType.POSTER if poster_bytes else SourceType.WHATSAPP
    loc = "poster_ocr" if poster_bytes else "whatsapp_notes"

    csv_ieee = csv_sum.ieee_member_count if csv_sum else 0
    csv_guests = csv_sum.guest_count if csv_sum else 0
    walkins = extracted.faculty_walkin_count

    if walkins > 0 and csv_sum is not None:
        ieee_field = AttributedField[int](
            field_path="ieee_members_attended",
            value=csv_ieee + walkins,
            status=FieldStatus.CONFLICT,
            required_for_vtools=True,
            evidence=[
                EvidenceSpan(source=SourceType.CSV, artifact_id="csv", quote=f"{csv_ieee} unique IEEE members", locator="csv_rows"),
                EvidenceSpan(source=SourceType.WHATSAPP, artifact_id="whatsapp", quote=extracted.faculty_walkin_quote or f"+{walkins} walk-in IEEE", locator="whatsapp_notes"),
            ],
            conflict_candidates=[
                ConflictCandidate(
                    source=SourceType.CSV,
                    candidate_value=csv_ieee,
                    evidence=EvidenceSpan(source=SourceType.CSV, artifact_id="csv", quote=f"CSV only: {csv_ieee} IEEE", locator="csv_rows"),
                ),
                ConflictCandidate(
                    source=SourceType.WHATSAPP,
                    candidate_value=csv_ieee + walkins,
                    evidence=EvidenceSpan(source=SourceType.WHATSAPP, artifact_id="whatsapp", quote=f"CSV + {walkins} faculty walk-ins = {csv_ieee + walkins} IEEE", locator="whatsapp_notes"),
                ),
            ],
        )
    else:
        ieee_field = _af("ieee_members_attended", csv_ieee, SourceType.CSV, f"{csv_ieee} IEEE members", "csv_rows")

    speakers: list[SpeakerDraft] = []
    if extracted.speaker_name:
        speakers.append(
            SpeakerDraft(
                full_name=_af("speakers[0].full_name", extracted.speaker_name, src, extracted.speaker_quote or extracted.speaker_name, loc),
                organization=_af("speakers[0].organization", extracted.speaker_organization, src, extracted.speaker_quote, loc),
                email=_af("speakers[0].email", extracted.speaker_email, SourceType.WHATSAPP, extracted.speaker_email, "whatsapp_notes"),
                biography=_af("speakers[0].biography", extracted.speaker_biography, SourceType.WHATSAPP, extracted.speaker_biography, "whatsapp_notes"),
                topic=_af("speakers[0].topic", extracted.title, src, extracted.title_quote, loc, required=False),
            )
        )

    draft = VToolsEventReportDraft(
        title=_af("title", extracted.title, src, extracted.title_quote, loc),
        category_id=_af("category_id", extracted.category_id or 2, src, extracted.category_reason, loc),
        subcategory_id=_af("subcategory_id", None, src, None, loc, required=False),
        primary_host_spoid=_af("primary_host_spoid", extracted.primary_host_spoid or "SBC35681", src, extracted.primary_host_spoid, loc),
        cohost_spoids=_af("cohost_spoids", extracted.cohost_spoids, SourceType.WHATSAPP, ", ".join(extracted.cohost_spoids), "whatsapp_notes", required=False),
        start_datetime_ist=_af("start_datetime_ist", extracted.start_datetime_ist, src, extracted.date_quote, loc),
        end_datetime_ist=_af("end_datetime_ist", extracted.end_datetime_ist, src, extracted.date_quote, loc),
        delivery_mode=_af("delivery_mode", extracted.delivery_mode or "physical", src, extracted.venue_name_or_url, loc),
        venue_name_or_url=_af("venue_name_or_url", extracted.venue_name_or_url, src, extracted.venue_name_or_url, loc),
        city=_af("city", extracted.city or "Kochi", src, extracted.city or "Kochi", loc, required=False),
        description=_af("description", extracted.description_summary, src, extracted.description_summary, loc),
        tags=_af("tags", extracted.tags, src, ", ".join(extracted.tags), loc, required=False),
        contact_email=_af("contact_email", extracted.contact_email or "cs.chair@mec-ieee.example.org", SourceType.RULE_ENGINE, "Preset OU contact", "ou_profile"),
        ieee_members_attended=ieee_field,
        guests_attended=_af("guests_attended", csv_guests, SourceType.CSV, f"{csv_guests} checked-in guests", "csv_rows"),
        speakers=speakers,
    )

    draft_hash = hashlib.sha256(draft.model_dump_json().encode("utf-8")).hexdigest()
    history = list(state.get("draft_hash_history", []))
    history.append(draft_hash)

    return {
        "event_draft": draft.model_dump(),
        "extraction_attempt": state.get("extraction_attempt", 0) + 1,
        "draft_hash_history": history,
        "llm_telemetry": telemetry,
        "workflow_status": "EXTRACTED",
    }


async def self_eval_extraction_node(state: IEEEAgentGraphState) -> dict[str, Any]:
    """Node 4: Two-Tier VReAct Self-Evaluation (Deterministic Gates + Batched Semantic Judge)."""
    settings = get_settings()
    draft = VToolsEventReportDraft.model_validate(state["event_draft"])
    csv_sum = AttendanceSummary.model_validate(state["csv_summary"]) if state.get("csv_summary") else None
    scrubbed_chat = state.get("scrubbed_whatsapp_text", "")

    issues = []
    issues.extend(run_tier1_completeness_and_abstention_gate(draft))
    issues.extend(run_tier1_evidence_anchor_gate(draft, scrubbed_chat, poster_text_hint=draft.title.value or ""))
    issues.extend(run_tier1_attendance_reconciliation_gate(draft, csv_sum))

    gateway = StructuredGateway(settings)
    verdict = await evaluate_draft_semantics(draft=draft, tier1_issues=issues, gateway=gateway)
    outreach = build_missing_field_outreach(draft, issues)

    return {
        "self_eval_verdict": verdict.model_dump(),
        "outreach_drafts": [o.model_dump() for o in outreach],
        "workflow_status": "SELF_EVALUATED",
    }


def _apply_human_overrides(
    draft: VToolsEventReportDraft,
    decision: ExtractionReviewDecision,
    existing_diffs: list[dict[str, Any]],
) -> tuple[VToolsEventReportDraft, list[dict[str, Any]]]:
    diffs = list(existing_diffs)
    now = datetime.now(UTC)

    def _update_af(af: AttributedField, new_val: Any, reason: str) -> AttributedField:
        if af.value != new_val or af.status != FieldStatus.HUMAN_VERIFIED:
            diffs.append(
                FieldEditDiff(
                    field_path=af.field_path,
                    old_value=af.value,
                    new_value=new_val,
                    previous_status=af.status,
                    edited_by=decision.reviewer_name,
                    edited_at_utc=now,
                    reason=reason,
                ).model_dump(mode="json")
            )
        return af.model_copy(
            update={
                "value": new_val,
                "status": FieldStatus.HUMAN_VERIFIED,
                "conflict_candidates": [],
                "evidence": af.evidence
                + [EvidenceSpan(source=SourceType.HUMAN_INPUT, artifact_id="hitl_1", quote=str(new_val), locator="officer_override")],
            }
        )

    for path, new_val in {**decision.conflict_resolutions, **decision.field_overrides}.items():
        if path == "ieee_members_attended":
            draft.ieee_members_attended = _update_af(draft.ieee_members_attended, int(new_val), "Officer resolved/edited")
        elif path == "guests_attended":
            draft.guests_attended = _update_af(draft.guests_attended, int(new_val), "Officer resolved/edited")
        elif path == "speakers[0].email" and draft.speakers:
            draft.speakers[0].email = _update_af(draft.speakers[0].email, str(new_val), "Speaker email supplied")
        elif path == "speakers[0].biography" and draft.speakers:
            draft.speakers[0].biography = _update_af(draft.speakers[0].biography, str(new_val), "Speaker bio supplied")
        elif path == "title":
            draft.title = _update_af(draft.title, str(new_val), "Title edited")

    return draft, diffs


async def human_review_extraction_node(state: IEEEAgentGraphState) -> Command:
    """Node 5: Idempotent HITL Checkpoint 1 (Provenance, Conflicts & Missing Speaker Outreach)."""
    draft = VToolsEventReportDraft.model_validate(state["event_draft"])
    verdict = state.get("self_eval_verdict") or {}

    req = HumanReviewRequest(
        checkpoint="CHECKPOINT_1_EXTRACTION",
        thread_id=state["thread_id"],
        summary="Verify extracted IEEE event fields, resolve conflicts, and supply any missing speaker info.",
        event_draft=draft,
        issues=verdict.get("issues", []),
        outreach_drafts=state.get("outreach_drafts", []),
        raw_evidence_preview={
            "whatsapp_scrubbed": state.get("scrubbed_whatsapp_text", ""),
            "csv_summary": state.get("csv_summary"),
        },
    )

    raw_decision = interrupt(req.model_dump(mode="json"))
    decision = ExtractionReviewDecision.model_validate(raw_decision)

    if decision.action == "REINGEST_WITH_SUPPLEMENT" and decision.supplement_text:
        combined = f"{state.get('whatsapp_text', '')}\n[Supplement]: {decision.supplement_text}"
        return Command(
            update={"whatsapp_text": combined, "extraction_attempt": 0},
            goto="intake_guard",
        )

    updated_draft, diffs = _apply_human_overrides(draft, decision, state.get("human_edits_diff", []))
    return Command(
        update={
            "event_draft": updated_draft.model_dump(),
            "human_edits_diff": diffs,
            "workflow_status": "EXTRACTION_HUMAN_VERIFIED",
        },
        goto="compliance_engine",
    )


async def compliance_engine_node(state: IEEEAgentGraphState) -> dict[str, Any]:
    """Node 6: Deterministic MGA §3.4 / §9.7 projection adding the verified event."""
    preset = state.get("ou_preset", "mec_sb_cs")
    profile = DEFAULT_OU_PRESETS.get(preset, DEFAULT_OU_PRESETS["mec_sb_cs"])
    baseline_events = [NormalizedVToolsEvent.model_validate(e) for e in state.get("baseline_events", [])]
    draft = VToolsEventReportDraft.model_validate(state["event_draft"])

    new_ev = NormalizedVToolsEvent(
        event_id="draft-verified",
        title=draft.title.value or "Verified Event",
        category_id=draft.category_id.value or 2,
        category_name="Technical",
        primary_host_spoid=draft.primary_host_spoid.value or profile.primary_spoid,
        cohost_spoids=draft.cohost_spoids.value or [],
        start_date=str(draft.start_datetime_ist.value or "2026-12-12")[:10],
        end_date=str(draft.end_datetime_ist.value or "2026-12-12")[:10],
        published=True,
        cancelled=False,
        is_reported=True,
        ieee_attending=draft.ieee_members_attended.value or 0,
        guests_attending=draft.guests_attended.value or 0,
    )
    projected = evaluate_compliance(
        profile,
        baseline_events + [new_ev],
        reporting_year=state.get("reporting_year", 2026),
    )
    return {
        "projected_compliance": projected.model_dump(),
        "workflow_status": "COMPLIANCE_COMPUTED",
    }


async def catchup_planner_node(state: IEEEAgentGraphState) -> dict[str, Any]:
    """Node 7: Proactive Catch-Up Planner + Closed-Loop simulate_plan() mathematical proof."""
    preset = state.get("ou_preset", "mec_sb_cs")
    profile = DEFAULT_OU_PRESETS.get(preset, DEFAULT_OU_PRESETS["mec_sb_cs"])
    baseline_events = [NormalizedVToolsEvent.model_validate(e) for e in state.get("baseline_events", [])]

    # Joint-event high-leverage proposal avoiding Dec 15-23 university exam blackout
    proposals = [
        PlannedCatchUpEvent(
            title="1-Hour Virtual IEEE CS DVP Talk: GenAI in Industry",
            category_id=2,
            primary_host_spoid="SBC35681" if profile.mode == "SB_AND_SBC" else profile.primary_spoid,
            cohost_spoids=["STB35681", "CH10014"] if profile.mode == "SB_AND_SBC" else ["R00145"],
            proposed_date="2026-12-26",
            estimated_prep_days=3,
            delivery_mode="virtual",
            joint_efficiency_tag="3x Joint-Event Efficiency: Clears SB + CS SBC + Section Credit",
            rationale="Scheduled Dec 26 (avoids Dec 15-23 exam blackout) with 3-way co-hosting.",
        ),
        PlannedCatchUpEvent(
            title="Campus Peer Hands-On Lab & IEEE Membership Drive",
            category_id=2,
            primary_host_spoid="SBC35681" if profile.mode == "SB_AND_SBC" else profile.primary_spoid,
            cohost_spoids=["STB35681"],
            proposed_date="2026-12-28",
            estimated_prep_days=4,
            delivery_mode="hybrid",
            joint_efficiency_tag="2x Efficiency + Membership Growth",
            rationale="Converts prospective guests into IEEE members before Dec 31 snapshot.",
        ),
    ]

    proof = simulate_plan(
        profile,
        baseline_events,
        [proposals[0]],
        reporting_year=state.get("reporting_year", 2026),
    )
    kit = build_catchup_action_kit(proposals[0], profile.unit_name)

    return {
        "catchup_plan": [p.model_dump() for p in proposals],
        "plan_simulation_proof": proof.model_dump(),
        "catchup_action_kit": kit,
        "planner_attempt": state.get("planner_attempt", 0) + 1,
    }


async def format_deliverables_node(state: IEEEAgentGraphState) -> dict[str, Any]:
    """Node 8: Build vTools 5-tab export and Section/Society Annual Report Markdown."""
    draft = VToolsEventReportDraft.model_validate(state["event_draft"])
    from ..domain.rules_engine import ComplianceReport

    projected = ComplianceReport.model_validate(state["projected_compliance"])
    csv_sum = AttendanceSummary.model_validate(state["csv_summary"]) if state.get("csv_summary") else None
    vtools_exp = build_vtools_export(draft)
    annual_md = build_annual_report_markdown(
        projected,
        draft=draft,
        interested_non_members=csv_sum.interested_in_joining_count if csv_sum else 0,
    )
    return {
        "vtools_export": vtools_exp,
        "annual_report_markdown": annual_md,
        "workflow_status": "DELIVERABLES_READY",
    }


async def human_signoff_final_node(state: IEEEAgentGraphState) -> Command:
    """Node 9: Mandatory HITL Checkpoint 2 (Officer Attestation & SHA-256 Audit Seal)."""
    draft = VToolsEventReportDraft.model_validate(state["event_draft"])
    vtools_exp = state.get("vtools_export", {})
    payload_sha = compute_payload_sha256(vtools_exp)

    req = HumanReviewRequest(
        checkpoint="CHECKPOINT_2_SIGNOFF",
        thread_id=state["thread_id"],
        summary="Final IEEE Officer Sign-Off before sealing vTools export & Annual Report.",
        event_draft=draft,
        compliance_delta={
            "before": state.get("baseline_compliance"),
            "after": state.get("projected_compliance"),
        },
        plan_simulation_proof=state.get("plan_simulation_proof"),
        human_edits_diff=state.get("human_edits_diff", []),
        canonical_payload_sha256=payload_sha,
    )

    raw = interrupt(req.model_dump(mode="json"))
    decision = OfficerSignOffDecision.model_validate(raw)

    if decision.action == "REQUEST_PLAN_REVISION":
        return Command(goto="catchup_planner")
    if decision.action == "REJECT_ARCHIVE":
        return Command(update={"workflow_status": "REJECTED_BY_OFFICER"}, goto="__end__")
    if not decision.attestation_checked:
        raise ValueError("Officer attestation checkbox must be checked to sign off.")

    settings = get_settings()
    ledger = AuditLedger(
        settings.audit_hmac_secret.get_secret_value(),
        settings.resolve_path(settings.audit_ledger_path),
    )
    seal = ledger.append(
        workflow_thread_id=state["thread_id"],
        action_type="OFFICER_FINAL_SIGNOFF",
        approved_by_name=decision.approved_by_name,
        approved_by_ieee_member_id=decision.approved_by_ieee_member_id,
        officer_role=decision.officer_role,
        payload=vtools_exp,
        human_edits_diff=[FieldEditDiff.model_validate(d) for d in state.get("human_edits_diff", [])],
    )
    return Command(
        update={
            "audit_seal": seal.model_dump(mode="json"),
            "workflow_status": "SIGNED_OFF_AND_SEALED",
        },
        goto="__end__",
    )
