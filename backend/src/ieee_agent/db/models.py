"""SQLModel persistence tables for workflow runs and tamper-evident audit seals."""

from datetime import datetime, timezone
from sqlmodel import Field, SQLModel


class WorkflowRunRecord(SQLModel, table=True):
    __tablename__ = "workflow_runs"

    thread_id: str = Field(primary_key=True)
    ou_preset: str = "mec_sb_cs"
    status: str = "CREATED"
    created_at_utc: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    updated_at_utc: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class AuditSealRecord(SQLModel, table=True):
    __tablename__ = "audit_chain"

    id: int | None = Field(default=None, primary_key=True)
    audit_id: str = Field(index=True)
    workflow_thread_id: str = Field(index=True)
    action_type: str
    approved_by_name: str
    approved_by_ieee_member_id: str
    officer_role: str
    approved_at_utc: str
    seal_json: str
    previous_seal_sha256: str
    audit_seal_sha256: str
    hmac_signature: str
