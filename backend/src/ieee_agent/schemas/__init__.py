"""Pydantic v2 schemas for IEEE Agent."""

from .artifacts import (
    AttendanceSummary,
    AttributedField,
    ConflictCandidate,
    EvidenceSpan,
    ExtractedNarrativeDraft,
    FieldStatus,
    OutreachDraft,
    SourceType,
    SpeakerDraft,
    VToolsEventReportDraft,
)
from .evaluation import (
    CriterionScore,
    PlanSimulationProof,
    SelfEvalVerdict,
    VerificationIssue,
    VerificationSeverity,
)
from .events import SSEEventEnvelope
from .hitl import (
    ExtractionReviewDecision,
    FieldEditDiff,
    HumanReviewRequest,
    ImmutableAuditSeal,
    OfficerRole,
    OfficerSignOffDecision,
)

__all__ = [
    "AttendanceSummary",
    "AttributedField",
    "ConflictCandidate",
    "CriterionScore",
    "EvidenceSpan",
    "ExtractedNarrativeDraft",
    "ExtractionReviewDecision",
    "FieldEditDiff",
    "FieldStatus",
    "HumanReviewRequest",
    "ImmutableAuditSeal",
    "OfficerRole",
    "OfficerSignOffDecision",
    "OutreachDraft",
    "PlanSimulationProof",
    "SSEEventEnvelope",
    "SelfEvalVerdict",
    "SourceType",
    "SpeakerDraft",
    "VToolsEventReportDraft",
    "VerificationIssue",
    "VerificationSeverity",
]
