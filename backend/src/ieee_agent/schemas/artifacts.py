"""Artifact, provenance, and attendance schemas."""

from enum import StrEnum
from typing import Any, Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class SourceType(StrEnum):
    POSTER = "POSTER"
    CSV = "CSV"
    WHATSAPP = "WHATSAPP"
    HUMAN_INPUT = "HUMAN_INPUT"
    RULE_ENGINE = "RULE_ENGINE"


class FieldStatus(StrEnum):
    GROUNDED = "GROUNDED"
    ABSTAINED_MISSING = "ABSTAINED_MISSING"
    CONFLICT = "CONFLICT"
    LOW_CONFIDENCE = "LOW_CONFIDENCE"
    HUMAN_VERIFIED = "HUMAN_VERIFIED"


class EvidenceSpan(BaseModel):
    source: SourceType
    artifact_id: str
    quote: str
    locator: str  # e.g., "bbox:[120,45,680,110]", "rows:2-30", "msg_idx:14"
    anchor_match_ratio: float = 1.0


class ConflictCandidate(BaseModel):
    source: SourceType
    candidate_value: Any
    evidence: EvidenceSpan


class AttributedField(BaseModel, Generic[T]):
    field_path: str
    value: T | None = None
    status: FieldStatus = FieldStatus.ABSTAINED_MISSING
    required_for_vtools: bool = True
    evidence: list[EvidenceSpan] = Field(default_factory=list)
    conflict_candidates: list[ConflictCandidate] = Field(default_factory=list)
    faithfulness_score: float | None = None
    confidence_score: float | None = None
    critique_note: str | None = None


class SpeakerDraft(BaseModel):
    full_name: AttributedField[str]
    organization: AttributedField[str]
    email: AttributedField[str]
    biography: AttributedField[str]
    topic: AttributedField[str]
    is_dlp_dvp: bool = False


class VToolsEventReportDraft(BaseModel):
    title: AttributedField[str]
    category_id: AttributedField[int]        # 1=Prof, 2=Tech, 3=Nontech, 4=Admin, 5=Humanitarian, 6=Pre-U
    subcategory_id: AttributedField[int]
    primary_host_spoid: AttributedField[str]
    cohost_spoids: AttributedField[list[str]]
    start_datetime_ist: AttributedField[str] # ISO-8601 +05:30
    end_datetime_ist: AttributedField[str]
    delivery_mode: AttributedField[str]      # physical | virtual | hybrid
    venue_name_or_url: AttributedField[str]
    city: AttributedField[str]
    description: AttributedField[str]
    tags: AttributedField[list[str]]
    contact_email: AttributedField[str]
    ieee_members_attended: AttributedField[int]
    guests_attended: AttributedField[int]
    speakers: list[SpeakerDraft] = Field(default_factory=list)


class AttendanceSummary(BaseModel):
    """Output of 100% local Python CSV aggregator (zero raw PII rows leave the server)."""

    total_raw_rows: int
    total_unique_checked_in: int
    ieee_member_count: int
    cs_member_count: int = 0
    guest_count: int
    interested_in_joining_count: int = 0
    duplicate_rows_removed: int = 0
    absentees_filtered: int = 0
    invalid_member_ids_flagged: list[str] = Field(default_factory=list)
    quarantined_injection_rows: int = 0
    csv_sha256_digest: str
    sanitized_feedback_snippets: list[str] = Field(default_factory=list)


class ExtractedNarrativeDraft(BaseModel):
    """CaMeL quarantined extractor schema: structurally omits attendance counts & USD rebates."""

    title: str | None = None
    title_quote: str | None = None
    category_id: int | None = None
    category_reason: str | None = None
    primary_host_spoid: str | None = None
    cohost_spoids: list[str] = Field(default_factory=list)
    start_datetime_ist: str | None = None
    end_datetime_ist: str | None = None
    date_quote: str | None = None
    delivery_mode: str | None = None
    venue_name_or_url: str | None = None
    city: str | None = None
    description_summary: str | None = None
    tags: list[str] = Field(default_factory=list)
    speaker_name: str | None = None
    speaker_organization: str | None = None
    speaker_email: str | None = None
    speaker_biography: str | None = None
    speaker_quote: str | None = None
    faculty_walkin_count: int = 0
    faculty_walkin_quote: str | None = None
    contact_email: str | None = None
    poster_ocr_text: str | None = None


class OutreachDraft(BaseModel):
    missing_fields: list[str]
    recipient_label: str
    whatsapp_text: str
    whatsapp_deep_link: str
    email_subject: str
    email_body: str
