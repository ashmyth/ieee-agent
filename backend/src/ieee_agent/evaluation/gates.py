"""Tier 1 Zero-Cost Deterministic VReAct Verification Gates (<2ms, $0 token cost)."""

import re

from rapidfuzz import fuzz

from ..schemas.artifacts import (
    AttendanceSummary,
    AttributedField,
    FieldStatus,
    OutreachDraft,
    VToolsEventReportDraft,
)
from ..schemas.evaluation import VerificationIssue, VerificationSeverity

_PLACEHOLDER_EMAIL_RE = re.compile(
    r"(?i)(@example\.(com|org|net)|tbd@|unknown@|placeholder|none@)"
)
_PLACEHOLDER_BIO_RE = re.compile(r"(?i)^(tbd|n/a|na|unknown|distinguished speaker.*)$")


def _iter_attributed_fields(draft: VToolsEventReportDraft) -> list[AttributedField]:
    fields: list[AttributedField] = [
        draft.title,
        draft.category_id,
        draft.subcategory_id,
        draft.primary_host_spoid,
        draft.cohost_spoids,
        draft.start_datetime_ist,
        draft.end_datetime_ist,
        draft.delivery_mode,
        draft.venue_name_or_url,
        draft.city,
        draft.description,
        draft.tags,
        draft.contact_email,
        draft.ieee_members_attended,
        draft.guests_attended,
    ]
    for sp in draft.speakers:
        fields.extend([sp.full_name, sp.organization, sp.email, sp.biography, sp.topic])
    return fields


def run_tier1_completeness_and_abstention_gate(
    draft: VToolsEventReportDraft,
) -> list[VerificationIssue]:
    """Gate 1A: Enforces evidence attachment, blocks hallucinated placeholders, flags missing mandatory fields."""
    issues: list[VerificationIssue] = []

    for af in _iter_attributed_fields(draft):
        # Invariant 1: Non-null values (except HUMAN_VERIFIED) must attach evidence
        if af.value is not None and af.status != FieldStatus.HUMAN_VERIFIED and len(af.evidence) == 0:
            issues.append(
                VerificationIssue(
                    gate_name="Gate1A_Completeness",
                    code="UNGROUNDED_NON_NULL",
                    field_path=af.field_path,
                    severity=VerificationSeverity.RETRYABLE_ERROR,
                    message=f"Field '{af.field_path}' has a value without attached EvidenceSpan.",
                )
            )
        # Invariant 2: Abstained fields must be None
        if af.status == FieldStatus.ABSTAINED_MISSING and af.value is not None:
            issues.append(
                VerificationIssue(
                    gate_name="Gate1A_Completeness",
                    code="INVALID_ABSTENTION_STATE",
                    field_path=af.field_path,
                    severity=VerificationSeverity.RETRYABLE_ERROR,
                    message=f"Field '{af.field_path}' is ABSTAINED_MISSING but has non-null value.",
                )
            )

        # Invariant 3: Block fabricated placeholders (also enforced on human edits!)
        if isinstance(af.value, str):
            if "email" in af.field_path and _PLACEHOLDER_EMAIL_RE.search(af.value):
                issues.append(
                    VerificationIssue(
                        gate_name="Gate1A_Completeness",
                        code="FABRICATED_PLACEHOLDER",
                        field_path=af.field_path,
                        severity=VerificationSeverity.RETRYABLE_ERROR,
                        message=f"Blocked placeholder email '{af.value}' in '{af.field_path}'.",
                    )
                )
            if "biography" in af.field_path and (
                _PLACEHOLDER_BIO_RE.match(af.value.strip()) or len(af.value.strip()) < 30
            ):
                issues.append(
                    VerificationIssue(
                        gate_name="Gate1A_Completeness",
                        code="FABRICATED_PLACEHOLDER",
                        field_path=af.field_path,
                        severity=VerificationSeverity.RETRYABLE_ERROR,
                        message=f"Speaker biography in '{af.field_path}' is placeholder or < 30 chars.",
                    )
                )

        # Invariant 4: Flag missing mandatory vTools fields (triggers HITL outreach, NOT retry!)
        if af.required_for_vtools and af.value is None:
            issues.append(
                VerificationIssue(
                    gate_name="Gate1A_Completeness",
                    code="MISSING_REQUIRED_VTOOLS_FIELD",
                    field_path=af.field_path,
                    severity=VerificationSeverity.MISSING_MANDATORY,
                    message=f"Mandatory vTools field '{af.field_path}' is missing (abstained safely).",
                )
            )

        # Invariant 5: Surface unresolved source conflicts
        if af.status == FieldStatus.CONFLICT:
            issues.append(
                VerificationIssue(
                    gate_name="Gate1C_Consistency",
                    code="SOURCE_CONFLICT",
                    field_path=af.field_path,
                    severity=VerificationSeverity.SOURCE_CONFLICT,
                    message=f"Conflicting values across sources for '{af.field_path}'.",
                )
            )

    # Invariant 6: Domain sanity checks on category, attendance, and date ordering
    if draft.category_id.value is not None and not (1 <= int(draft.category_id.value) <= 6):
        issues.append(
            VerificationIssue(
                gate_name="Gate1A_Completeness",
                code="INVALID_CATEGORY_ID",
                field_path="category_id",
                severity=VerificationSeverity.MISSING_MANDATORY,
                message=f"Category ID must be 1..6, got {draft.category_id.value}.",
            )
        )
    if draft.ieee_members_attended.value is not None and int(draft.ieee_members_attended.value) < 0:
        issues.append(
            VerificationIssue(
                gate_name="Gate1A_Completeness",
                code="NEGATIVE_ATTENDANCE",
                field_path="ieee_members_attended",
                severity=VerificationSeverity.MISSING_MANDATORY,
                message="IEEE member attendance cannot be negative.",
            )
        )
    if draft.guests_attended.value is not None and int(draft.guests_attended.value) < 0:
        issues.append(
            VerificationIssue(
                gate_name="Gate1A_Completeness",
                code="NEGATIVE_ATTENDANCE",
                field_path="guests_attended",
                severity=VerificationSeverity.MISSING_MANDATORY,
                message="Guest attendance cannot be negative.",
            )
        )
    if draft.start_datetime_ist.value and draft.end_datetime_ist.value:
        if str(draft.end_datetime_ist.value) < str(draft.start_datetime_ist.value):
            issues.append(
                VerificationIssue(
                    gate_name="Gate1A_Completeness",
                    code="INVALID_TIME_RANGE",
                    field_path="end_datetime_ist",
                    severity=VerificationSeverity.MISSING_MANDATORY,
                    message="Event end time must be after start time.",
                )
            )

    return issues


def run_tier1_evidence_anchor_gate(
    draft: VToolsEventReportDraft,
    scrubbed_chat: str,
    poster_text_hint: str = "",
) -> list[VerificationIssue]:
    """Gate 1B: Verifies EvidenceSpan quotes against source text using rapidfuzz."""
    issues: list[VerificationIssue] = []
    corpus = f"{scrubbed_chat}\n{poster_text_hint}".strip()
    if not corpus:
        return issues

    for af in _iter_attributed_fields(draft):
        for ev in af.evidence:
            if ev.source.value in ("CSV", "RULE_ENGINE", "HUMAN_INPUT"):
                continue
            if ev.source.value == "POSTER" and not poster_text_hint:
                continue
            ratio = fuzz.partial_ratio(ev.quote.lower(), corpus.lower())
            if ratio < 80.0:
                issues.append(
                    VerificationIssue(
                        gate_name="Gate1B_EvidenceAnchor",
                        code="FAKE_EVIDENCE_QUOTE",
                        field_path=af.field_path,
                        severity=VerificationSeverity.RETRYABLE_ERROR,
                        message=f"Quote '{ev.quote[:40]}...' failed anchor match ({ratio:.1f}% < 80%).",
                    )
                )
    return issues


def run_tier1_attendance_reconciliation_gate(
    draft: VToolsEventReportDraft,
    csv_summary: AttendanceSummary | None,
) -> list[VerificationIssue]:
    """Gate 1C: Asserts deterministic CSV totals match draft counts unless explicitly flagged as conflict."""
    if csv_summary is None:
        return []
    issues: list[VerificationIssue] = []
    if (
        draft.ieee_members_attended.status != FieldStatus.CONFLICT
        and draft.ieee_members_attended.status != FieldStatus.HUMAN_VERIFIED
        and draft.ieee_members_attended.value != csv_summary.ieee_member_count
    ):
        issues.append(
            VerificationIssue(
                gate_name="Gate1C_Consistency",
                code="CSV_ARITHMETIC_MISMATCH",
                field_path="ieee_members_attended",
                severity=VerificationSeverity.RETRYABLE_ERROR,
                message=(
                    f"Draft ieee_members_attended={draft.ieee_members_attended.value} "
                    f"!= CSV count={csv_summary.ieee_member_count}."
                ),
            )
        )
    if (
        draft.guests_attended.status != FieldStatus.HUMAN_VERIFIED
        and draft.guests_attended.value != csv_summary.guest_count
    ):
        issues.append(
            VerificationIssue(
                gate_name="Gate1C_Consistency",
                code="CSV_GUEST_MISMATCH",
                field_path="guests_attended",
                severity=VerificationSeverity.RETRYABLE_ERROR,
                message=(
                    f"Draft guests_attended={draft.guests_attended.value} "
                    f"!= CSV guest count={csv_summary.guest_count}."
                ),
            )
        )
    return issues


def build_missing_field_outreach(
    draft: VToolsEventReportDraft,
    issues: list[VerificationIssue],
) -> list[OutreachDraft]:
    """Generate 1-click WhatsApp & Email outreach drafts for abstained mandatory fields."""
    missing = [i.field_path for i in issues if i.severity == VerificationSeverity.MISSING_MANDATORY]
    if not missing:
        return []

    speaker_name = (draft.speakers[0].full_name.value if draft.speakers else None) or "Speaker"
    event_title = draft.title.value or "our recent IEEE session"
    pretty_fields = ", ".join(m.split(".")[-1].replace("_", " ") for m in missing)

    wa_msg = (
        f"Hi {speaker_name}! Thank you again for speaking at '{event_title}'. "
        f"To file our official IEEE vTools report, could you please share your {pretty_fields}? "
        "Just a 2-line reply here works great!"
    )
    from urllib.parse import quote

    return [
        OutreachDraft(
            missing_fields=missing,
            recipient_label=speaker_name,
            whatsapp_text=wa_msg,
            whatsapp_deep_link=f"https://wa.me/?text={quote(wa_msg)}",
            email_subject=f"Quick IEEE vTools Detail Request — {event_title}",
            email_body=f"Dear {speaker_name},\n\n{wa_msg}\n\nWarm regards,\nIEEE Executive Committee",
        )
    ]
