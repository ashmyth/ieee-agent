"""Human-in-the-Loop (HITL) verification and cryptographic audit seal schemas."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from .artifacts import (
    FieldStatus,
    OutreachDraft,
    VToolsEventReportDraft,
)
from .evaluation import PlanSimulationProof, VerificationIssue

OfficerRole = Literal[
    "SB_CHAIR",
    "SB_SECRETARY",
    "SB_COUNSELOR",
    "CHAPTER_CHAIR",
    "CHAPTER_ADVISOR",
    "SECTION_OFFICER",
]


class FieldEditDiff(BaseModel):
    field_path: str
    old_value: Any
    new_value: Any
    previous_status: FieldStatus
    edited_by: str
    edited_at_utc: datetime
    reason: str | None = None


class HumanReviewRequest(BaseModel):
    checkpoint: Literal["CHECKPOINT_1_EXTRACTION", "CHECKPOINT_2_SIGNOFF"]
    thread_id: str
    summary: str
    event_draft: VToolsEventReportDraft | None = None
    issues: list[VerificationIssue] = Field(default_factory=list)
    outreach_drafts: list[OutreachDraft] = Field(default_factory=list)
    raw_evidence_preview: dict[str, Any] = Field(default_factory=dict)
    plan_simulation_proof: PlanSimulationProof | None = None
    compliance_delta: dict[str, Any] = Field(default_factory=dict)
    human_edits_diff: list[FieldEditDiff] = Field(default_factory=list)
    canonical_payload_sha256: str | None = None
    state_token: str | None = None


class ExtractionReviewDecision(BaseModel):
    action: Literal["APPROVE_OR_EDIT", "PARK_AWAITING_SPEAKER", "REINGEST_WITH_SUPPLEMENT"]
    reviewer_name: str = "IEEE Officer"
    reviewer_email: str = ""
    field_overrides: dict[str, Any] = Field(default_factory=dict)
    conflict_resolutions: dict[str, Any] = Field(default_factory=dict)
    supplement_text: str | None = None


class OfficerSignOffDecision(BaseModel):
    action: Literal["SIGN_OFF_AND_FINALIZE", "REQUEST_PLAN_REVISION", "REJECT_ARCHIVE"]
    approved_by_name: str
    approved_by_ieee_member_id: str = Field(pattern=r"^\d{8,9}$")
    officer_role: OfficerRole
    attestation_checked: bool = False
    revision_notes: str | None = None


class ImmutableAuditSeal(BaseModel):
    audit_id: str
    workflow_thread_id: str
    action_type: str
    approved_by_name: str
    approved_by_ieee_member_id: str
    officer_role: str
    approved_at_utc: datetime
    human_edits_diff: list[FieldEditDiff] = Field(default_factory=list)
    simulation_proof_snapshot: PlanSimulationProof | None = None
    canonical_payload_sha256: str
    previous_seal_sha256: str
    audit_seal_sha256: str
    hmac_signature: str
