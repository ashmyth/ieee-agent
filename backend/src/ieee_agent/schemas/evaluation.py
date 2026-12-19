"""Self-evaluation, VReAct verification gate, and plan simulation schemas."""

from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field


class VerificationSeverity(StrEnum):
    RETRYABLE_ERROR = "RETRYABLE_ERROR"
    MISSING_MANDATORY = "MISSING_MANDATORY"
    SOURCE_CONFLICT = "SOURCE_CONFLICT"
    LOW_CONFIDENCE = "LOW_CONFIDENCE"


class VerificationIssue(BaseModel):
    gate_name: str
    code: str
    field_path: str
    severity: VerificationSeverity
    message: str


class CriterionScore(BaseModel):
    criterion: str
    score: float = Field(ge=0.0, le=1.0)
    passed: bool
    rationale: str


class SelfEvalVerdict(BaseModel):
    passed: bool
    overall_score: float = Field(ge=0.0, le=1.0)
    criteria: list[CriterionScore] = Field(default_factory=list)
    issues: list[VerificationIssue] = Field(default_factory=list)
    revision_instructions: str = ""
    requires_hitl: bool = False


class PlanSimulationProof(BaseModel):
    engine_version: str = "1.0.0"
    all_deficits_cleared: bool
    blackout_collisions: list[str] = Field(default_factory=list)
    deadline_violations: list[str] = Field(default_factory=list)
    spacing_violations: list[str] = Field(default_factory=list)
    projected_ou_compliance: dict[str, dict[str, Any]] = Field(default_factory=dict)
    residual_deficits: dict[str, str] = Field(default_factory=dict)
