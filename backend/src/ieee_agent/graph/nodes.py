"""LangGraph nodes with CaMeL privilege separation, VReAct self-eval, and idempotent HITL interrupts."""

import hashlib
import re
from datetime import UTC, date, datetime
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
    ComplianceReport,
    NormalizedVToolsEvent,
    evaluate_compliance,
    generate_catchup_options,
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
from ..gateway.structured import StructuredGateway, extract_from_local_artifacts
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
from ..schemas.evaluation import PlanSimulationProof, VerificationSeverity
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

_SPEAKER_HINT_RE = re.compile(
    r"(?:speaker|session\s+by|talk\s+by|presented\s+by|by)\s*:?\s*((?:(?:Dr|Prof|Mr|Ms|Mrs|Er)\.?\s+)?[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z.]+){0,3})",
    re.IGNORECASE,
)


def _extract_speaker_allowlist(raw_text: str) -> list[str]:
    names: list[str] = []
    for m in _SPEAKER_HINT_RE.finditer(raw_text or ""):
        cand = m.group(1).strip()
        if cand and cand not in names:
            names.append(cand)
    return names


def _af(
    path: str,
    val: Any,
    source: SourceType,
    quote: str | None,
    locator: str,
    required: bool = True,
) -> AttributedField:
    if val is None or val == "" or (isinstance(val, list) and len(val) == 0):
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


def _budget_from_state(state: IEEEAgentGraphState, settings) -> AgentExecutionBudget:
    return AgentExecutionBudget(
        max_llm_calls=settings.max_llm_calls_per_run,
        max_input_tokens=settings.max_input_tokens_per_run,
        max_output_tokens=settings.max_output_tokens_per_run,
        calls_used=int(state.get("llm_calls_used", 0) or 0),
        input_tokens_used=int(state.get("llm_input_tokens_used", 0) or 0),
        output_tokens_used=int(state.get("llm_output_tokens_used", 0) or 0),
        total_cost_usd=float(state.get("llm_cost_usd", 0.0) or 0.0),
        fallback_triggered=bool(state.get("llm_fallback_triggered", False)),
    )


async def intake_guard_node(state: IEEEAgentGraphState) -> dict[str, Any]:
    """Node 1: Zero-PII CSV local aggregation, EXIF GPS strip, Presidio/regex scrubbing & injection scan."""
    settings = get_settings()
    sanitized_poster = state.get("sanitized_poster_bytes")
    if state.get("poster_bytes"):
        sanitized_poster = sanitize_uploaded_image(state["poster_bytes"], max_bytes=settings.max_image_bytes)

    csv_summary_dict = state.get("csv_summary")
    if state.get("csv_bytes"):
        summary = process_attendance_csv_locally(state["csv_bytes"], max_bytes=settings.max_csv_bytes)
        csv_summary_dict = summary.model_dump()

    raw_chat = state.get("whatsapp_text") or ""
    guard = PromptInjectionGuard()
    scan = guard.scan(raw_chat)
    safe_lines: list[str] = []
    if scan.quarantined:
        for ln in raw_chat.splitlines():
            line_scan = guard.scan(ln)
            if not line_scan.quarantined:
                safe_lines.append(line_scan.clean_text)
        text_to_scrub = "\n".join(safe_lines)
    else:
        text_to_scrub = scan.clean_text

    vault = PresidioTextVault()
    speaker_allowlist = _extract_speaker_allowlist(text_to_scrub)
    scrubbed_chat, pii_counts = vault.scrub(text_to_scrub, speaker_allowlist=speaker_allowlist)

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
    preset = state.get("ou_preset", "mec_sb_cs")
    profile = DEFAULT_OU_PRESETS.get(preset, DEFAULT_OU_PRESETS["mec_sb_cs"])
    scrubbed_chat = state.get("scrubbed_whatsapp_text", "")
    poster_bytes = state.get("sanitized_poster_bytes")
    csv_sum = AttendanceSummary.model_validate(state["csv_summary"]) if state.get("csv_summary") else None

    gateway = StructuredGateway(settings)
    budget = _budget_from_state(state, settings)

    if gateway.is_configured:
        prompt_text = spotlight_untrusted(
            scrubbed_chat or "No WhatsApp/ExCom notes provided; inspect attached poster if present.",
            "whatsapp_notes",
        )
        extracted, meta = await gateway.extract_structured(
            response_model=ExtractedNarrativeDraft,
            system_prompt=(
                "Extract IEEE event details strictly from the provided poster image and untrusted notes. "
                "Populate poster_ocr_text with verbatim key text from the poster if an image is provided. "
                "NEVER invent missing speaker emails or bios—leave them null if absent."
            ),
            user_text=prompt_text,
            image_bytes=poster_bytes,
            budget=budget,
        )
        telemetry = {
            **meta,
            "calls_used": budget.calls_used,
            "total_input_tokens": budget.input_tokens_used,
            "total_output_tokens": budget.output_tokens_used,
            "total_cost_usd": budget.total_cost_usd,
        }
    else:
        extracted = extract_from_local_artifacts(
            scrubbed_chat,
            csv_sum,
            profile,
            has_poster=poster_bytes is not None,
        )
        telemetry = {
            "model": "deterministic-local-parser (no LLM key configured)",
            "provider": "local",
            "input_tokens": 0,
            "output_tokens": 0,
            "cost_usd": 0.0,
            "calls_used": 0,
            "total_input_tokens": 0,
            "total_output_tokens": 0,
            "total_cost_usd": 0.0,
            "fallback_triggered": False,
        }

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
        ieee_field = _af("ieee_members_attended", csv_ieee if csv_sum else None, SourceType.CSV, f"{csv_ieee} IEEE members" if csv_sum else None, "csv_rows")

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

    is_virtual = (extracted.delivery_mode or "").lower() == "virtual"
    draft = VToolsEventReportDraft(
        title=_af("title", extracted.title, src, extracted.title_quote, loc),
        category_id=_af("category_id", extracted.category_id or 2, SourceType.RULE_ENGINE, extracted.category_reason, loc),
        subcategory_id=_af("subcategory_id", None, src, None, loc, required=False),
        primary_host_spoid=_af("primary_host_spoid", extracted.primary_host_spoid or profile.primary_spoid, SourceType.RULE_ENGINE, extracted.primary_host_spoid or profile.primary_spoid, loc),
        cohost_spoids=_af("cohost_spoids", extracted.cohost_spoids, SourceType.WHATSAPP, ", ".join(extracted.cohost_spoids) if extracted.cohost_spoids else None, "whatsapp_notes", required=False),
        start_datetime_ist=_af("start_datetime_ist", extracted.start_datetime_ist, src, extracted.date_quote, loc),
        end_datetime_ist=_af("end_datetime_ist", extracted.end_datetime_ist, src, extracted.date_quote, loc),
        delivery_mode=_af("delivery_mode", extracted.delivery_mode or "physical", SourceType.RULE_ENGINE, extracted.venue_name_or_url or extracted.delivery_mode, loc),
        venue_name_or_url=_af("venue_name_or_url", extracted.venue_name_or_url, src, extracted.venue_name_or_url, loc),
        city=_af("city", None if is_virtual else (extracted.city or profile.default_city), SourceType.RULE_ENGINE, extracted.city or profile.default_city, loc, required=False),
        description=_af("description", extracted.description_summary, SourceType.RULE_ENGINE, extracted.description_summary, loc),
        tags=_af("tags", extracted.tags, SourceType.WHATSAPP, ", ".join(extracted.tags) if extracted.tags else None, "whatsapp_notes", required=False),
        contact_email=_af("contact_email", extracted.contact_email or profile.default_contact_email, SourceType.RULE_ENGINE, "Preset OU contact", "ou_profile"),
        ieee_members_attended=ieee_field,
        guests_attended=_af("guests_attended", csv_guests if csv_sum else None, SourceType.CSV, f"{csv_guests} checked-in guests" if csv_sum else None, "csv_rows"),
        speakers=speakers,
    )

    draft_hash = hashlib.sha256(draft.model_dump_json().encode("utf-8")).hexdigest()
    history = list(state.get("draft_hash_history", []))
    history.append(draft_hash)

    return {
        "event_draft": draft.model_dump(),
        "poster_ocr_text": extracted.poster_ocr_text or "",
        "extraction_attempt": state.get("extraction_attempt", 0) + 1,
        "draft_hash_history": history,
        "llm_telemetry": telemetry,
        "llm_calls_used": budget.calls_used,
        "llm_input_tokens_used": budget.input_tokens_used,
        "llm_output_tokens_used": budget.output_tokens_used,
        "llm_cost_usd": budget.total_cost_usd,
        "llm_fallback_triggered": budget.fallback_triggered,
        "workflow_status": "EXTRACTED",
    }


async def self_eval_extraction_node(state: IEEEAgentGraphState) -> dict[str, Any]:
    """Node 4: Two-Tier VReAct Self-Evaluation (Deterministic Gates + Batched Semantic Judge)."""
    settings = get_settings()
    draft = VToolsEventReportDraft.model_validate(state["event_draft"])
    csv_sum = AttendanceSummary.model_validate(state["csv_summary"]) if state.get("csv_summary") else None
    scrubbed_chat = state.get("scrubbed_whatsapp_text", "")
    poster_ocr_text = state.get("poster_ocr_text", "")

    issues = []
    issues.extend(run_tier1_completeness_and_abstention_gate(draft))
    issues.extend(run_tier1_evidence_anchor_gate(draft, scrubbed_chat, poster_text_hint=poster_ocr_text))
    issues.extend(run_tier1_attendance_reconciliation_gate(draft, csv_sum))

    gateway = StructuredGateway(settings)
    budget = _budget_from_state(state, settings)
    verdict = await evaluate_draft_semantics(draft=draft, tier1_issues=issues, gateway=gateway, budget=budget)
    outreach = build_missing_field_outreach(draft, issues)

    telemetry = dict(state.get("llm_telemetry") or {})
    telemetry.update(
        {
            "calls_used": budget.calls_used,
            "total_input_tokens": budget.input_tokens_used,
            "total_output_tokens": budget.output_tokens_used,
            "total_cost_usd": budget.total_cost_usd,
            "fallback_triggered": budget.fallback_triggered,
        }
    )

    return {
        "self_eval_verdict": verdict.model_dump(),
        "outreach_drafts": [o.model_dump() for o in outreach],
        "llm_telemetry": telemetry,
        "llm_calls_used": budget.calls_used,
        "llm_input_tokens_used": budget.input_tokens_used,
        "llm_output_tokens_used": budget.output_tokens_used,
        "llm_cost_usd": budget.total_cost_usd,
        "llm_fallback_triggered": budget.fallback_triggered,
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

    def _ensure_speaker() -> SpeakerDraft:
        if not draft.speakers:
            draft.speakers.append(
                SpeakerDraft(
                    full_name=_af("speakers[0].full_name", None, SourceType.HUMAN_INPUT, None, "officer_override"),
                    organization=_af("speakers[0].organization", None, SourceType.HUMAN_INPUT, None, "officer_override"),
                    email=_af("speakers[0].email", None, SourceType.HUMAN_INPUT, None, "officer_override"),
                    biography=_af("speakers[0].biography", None, SourceType.HUMAN_INPUT, None, "officer_override"),
                    topic=_af("speakers[0].topic", draft.title.value, SourceType.HUMAN_INPUT, draft.title.value, "officer_override", required=False),
                )
            )
        return draft.speakers[0]

    merged = {**decision.conflict_resolutions, **decision.field_overrides}
    for path, new_val in merged.items():
        if path == "ieee_members_attended":
            draft.ieee_members_attended = _update_af(draft.ieee_members_attended, int(new_val), "Officer resolved/edited")
        elif path == "guests_attended":
            draft.guests_attended = _update_af(draft.guests_attended, int(new_val), "Officer resolved/edited")
        elif path == "category_id":
            draft.category_id = _update_af(draft.category_id, int(new_val), "Category edited")
        elif path == "cohost_spoids":
            val_list = (
                [s.strip() for s in str(new_val).split(",") if s.strip()]
                if isinstance(new_val, str)
                else list(new_val or [])
            )
            draft.cohost_spoids = _update_af(draft.cohost_spoids, val_list, "Co-hosts edited")
        elif path == "speakers[0].email":
            sp = _ensure_speaker()
            sp.email = _update_af(sp.email, str(new_val).strip(), "Speaker email supplied")
        elif path == "speakers[0].biography":
            sp = _ensure_speaker()
            sp.biography = _update_af(sp.biography, str(new_val).strip(), "Speaker bio supplied")
        elif path == "speakers[0].full_name":
            sp = _ensure_speaker()
            sp.full_name = _update_af(sp.full_name, str(new_val).strip(), "Speaker name edited")
        elif path == "speakers[0].organization":
            sp = _ensure_speaker()
            sp.organization = _update_af(sp.organization, str(new_val).strip(), "Speaker org edited")
        elif path in {
            "title",
            "primary_host_spoid",
            "start_datetime_ist",
            "end_datetime_ist",
            "delivery_mode",
            "venue_name_or_url",
            "city",
            "description",
            "contact_email",
        }:
            current_af = getattr(draft, path)
            cleaned = str(new_val).strip()
            setattr(draft, path, _update_af(current_af, cleaned if cleaned else None, f"{path} edited"))

    return draft, diffs


async def human_review_extraction_node(state: IEEEAgentGraphState) -> Command:
    """Node 5: Idempotent HITL Checkpoint 1 (Provenance, Conflicts & Missing Speaker Outreach)."""
    draft = VToolsEventReportDraft.model_validate(state["event_draft"])
    verdict = state.get("self_eval_verdict") or {}
    issues = list(verdict.get("issues", []))
    diffs = list(state.get("human_edits_diff", []))

    while True:
        req = HumanReviewRequest(
            checkpoint="CHECKPOINT_1_EXTRACTION",
            thread_id=state["thread_id"],
            summary="Verify extracted IEEE event fields, resolve conflicts, and supply any missing speaker info.",
            event_draft=draft,
            issues=issues,
            outreach_drafts=state.get("outreach_drafts", []),
            raw_evidence_preview={
                "whatsapp_scrubbed": state.get("scrubbed_whatsapp_text", ""),
                "csv_summary": state.get("csv_summary"),
                "poster_ocr_text": state.get("poster_ocr_text", ""),
                "has_poster": bool(state.get("sanitized_poster_bytes")),
            },
        )

        raw_decision = interrupt(req.model_dump(mode="json"))
        decision = ExtractionReviewDecision.model_validate(raw_decision)

        if decision.action == "PARK_AWAITING_SPEAKER":
            return Command(
                update={"event_draft": draft.model_dump(), "workflow_status": "PARKED_AWAITING_SPEAKER"},
                goto="__end__",
            )

        if decision.action == "REINGEST_WITH_SUPPLEMENT" and decision.supplement_text:
            combined = f"{state.get('whatsapp_text', '')}\n[Supplement]: {decision.supplement_text}"
            return Command(
                update={"whatsapp_text": combined, "extraction_attempt": 0},
                goto="intake_guard",
            )

        draft, diffs = _apply_human_overrides(draft, decision, diffs)
        post_issues = run_tier1_completeness_and_abstention_gate(draft)
        blocking = [
            i for i in post_issues
            if i.severity == VerificationSeverity.RETRYABLE_ERROR
            or i.code in {"INVALID_CATEGORY_ID", "NEGATIVE_ATTENDANCE", "INVALID_TIME_RANGE"}
        ]
        if not blocking:
            break
        issues = [i.model_dump(mode="json") for i in post_issues]

    return Command(
        update={
            "event_draft": draft.model_dump(),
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

    cat_id = int(draft.category_id.value or 2)
    cat_names = {1: "Professional", 2: "Technical", 3: "Nontechnical", 4: "Administrative", 5: "Humanitarian", 6: "Pre-U STEM Program"}
    fallback_date = date.today().isoformat()
    new_ev = NormalizedVToolsEvent(
        event_id=state.get("linked_event_id") or "draft-verified",
        title=draft.title.value or "Verified Event",
        category_id=cat_id,
        category_name=cat_names.get(cat_id, "Technical"),
        primary_host_spoid=draft.primary_host_spoid.value or profile.primary_spoid,
        cohost_spoids=draft.cohost_spoids.value or [],
        start_date=str(draft.start_datetime_ist.value or fallback_date)[:10],
        end_date=str(draft.end_datetime_ist.value or fallback_date)[:10],
        published=True,
        cancelled=False,
        is_reported=True,
        ieee_attending=draft.ieee_members_attended.value or 0,
        guests_attending=draft.guests_attended.value or 0,
    )
    filtered_baseline = [e for e in baseline_events if e.event_id != new_ev.event_id]
    projected = evaluate_compliance(
        profile,
        filtered_baseline + [new_ev],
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
    year = state.get("reporting_year", 2026)

    proposals = generate_catchup_options(profile, baseline_events, reporting_year=year)
    proof = simulate_plan(profile, baseline_events, [proposals[0]], reporting_year=year)
    if not proof.all_deficits_cleared and len(proposals) > 1:
        proof_both = simulate_plan(profile, baseline_events, proposals, reporting_year=year)
        if proof_both.all_deficits_cleared or len(proof_both.residual_deficits) < len(proof.residual_deficits):
            proof = proof_both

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
        return Command(
            update={"revision_notes": decision.revision_notes or ""},
            goto="catchup_planner",
        )
    if decision.action == "REJECT_ARCHIVE":
        return Command(update={"workflow_status": "REJECTED_BY_OFFICER"}, goto="__end__")
    if not decision.attestation_checked:
        raise ValueError("Officer attestation checkbox must be checked to sign off.")

    settings = get_settings()
    ledger = AuditLedger(
        settings.audit_hmac_secret.get_secret_value(),
        settings.resolve_path(settings.audit_ledger_path),
    )
    sim_proof = (
        PlanSimulationProof.model_validate(state["plan_simulation_proof"])
        if state.get("plan_simulation_proof")
        else None
    )
    seal = ledger.append(
        workflow_thread_id=state["thread_id"],
        action_type="OFFICER_FINAL_SIGNOFF",
        approved_by_name=decision.approved_by_name,
        approved_by_ieee_member_id=decision.approved_by_ieee_member_id,
        officer_role=decision.officer_role,
        payload=vtools_exp,
        human_edits_diff=[FieldEditDiff.model_validate(d) for d in state.get("human_edits_diff", [])],
        simulation_proof_snapshot=sim_proof,
    )
    return Command(
        update={
            "audit_seal": seal.model_dump(mode="json"),
            "workflow_status": "SIGNED_OFF_AND_SEALED",
        },
        goto="__end__",
    )
