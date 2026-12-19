"""Append-only SHA-256 hash-chained & HMAC-SHA256 signed Audit Ledger."""

import hashlib
import hmac
import json
import threading
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from ..schemas.evaluation import PlanSimulationProof
from ..schemas.hitl import FieldEditDiff, ImmutableAuditSeal

GENESIS_HASH = "0" * 64


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), default=str)


def compute_payload_sha256(payload: Any) -> str:
    return hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()


def verify_hash_chain(seals: list[ImmutableAuditSeal], hmac_secret: str) -> tuple[bool, int | None, str]:
    """Verify every link in the append-only SHA-256 + HMAC audit chain."""
    prev_hash = GENESIS_HASH
    secret_bytes = hmac_secret.encode("utf-8")

    for idx, seal in enumerate(seals):
        if seal.previous_seal_sha256 != prev_hash:
            return False, idx, f"Chain break at block #{idx}: previous_seal_sha256 mismatch"

        body = {
            "audit_id": seal.audit_id,
            "workflow_thread_id": seal.workflow_thread_id,
            "action_type": seal.action_type,
            "approved_by_name": seal.approved_by_name,
            "approved_by_ieee_member_id": seal.approved_by_ieee_member_id,
            "officer_role": seal.officer_role,
            "approved_at_utc": seal.approved_at_utc.isoformat(),
            "human_edits_diff": [d.model_dump(mode="json") for d in seal.human_edits_diff],
            "simulation_proof_snapshot": (
                seal.simulation_proof_snapshot.model_dump(mode="json")
                if seal.simulation_proof_snapshot
                else None
            ),
            "canonical_payload_sha256": seal.canonical_payload_sha256,
            "previous_seal_sha256": seal.previous_seal_sha256,
        }
        expected_sha = hashlib.sha256(canonical_json(body).encode("utf-8")).hexdigest()
        if seal.audit_seal_sha256 != expected_sha:
            return False, idx, f"TAMPER DETECTED at block #{idx}: SHA-256 mismatch"

        expected_hmac = hmac.new(secret_bytes, expected_sha.encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(seal.hmac_signature, expected_hmac):
            return False, idx, f"TAMPER DETECTED at block #{idx}: HMAC signature mismatch"

        prev_hash = seal.audit_seal_sha256

    return True, None, f"SHA-256 + HMAC Chain Verified ({len(seals)}/{len(seals)} blocks)"


class AuditLedger:
    """In-memory / DB-backed append-only tamper-evident audit ledger."""

    _lock = threading.Lock()

    def __init__(self, hmac_secret: str, path: Path | None = None) -> None:
        self._secret = hmac_secret
        self._path = path
        self._seals: list[ImmutableAuditSeal] = []
        self._reload()

    def _reload(self) -> None:
        if self._path is not None and self._path.exists():
            self._seals = [
                ImmutableAuditSeal.model_validate_json(line)
                for line in self._path.read_text(encoding="utf-8").splitlines()
                if line.strip()
            ]

    @property
    def seals(self) -> list[ImmutableAuditSeal]:
        return list(self._seals)

    def load_seals(self, seals: list[ImmutableAuditSeal]) -> None:
        with self._lock:
            self._seals = list(seals)

    def append(
        self,
        *,
        workflow_thread_id: str,
        action_type: str,
        approved_by_name: str,
        approved_by_ieee_member_id: str,
        officer_role: str,
        payload: Any,
        human_edits_diff: list[FieldEditDiff] | None = None,
        simulation_proof_snapshot: PlanSimulationProof | None = None,
    ) -> ImmutableAuditSeal:
        with self._lock:
            return self._append_locked(
                workflow_thread_id=workflow_thread_id,
                action_type=action_type,
                approved_by_name=approved_by_name,
                approved_by_ieee_member_id=approved_by_ieee_member_id,
                officer_role=officer_role,
                payload=payload,
                human_edits_diff=human_edits_diff,
                simulation_proof_snapshot=simulation_proof_snapshot,
            )

    def _append_locked(
        self,
        *,
        workflow_thread_id: str,
        action_type: str,
        approved_by_name: str,
        approved_by_ieee_member_id: str,
        officer_role: str,
        payload: Any,
        human_edits_diff: list[FieldEditDiff] | None = None,
        simulation_proof_snapshot: PlanSimulationProof | None = None,
    ) -> ImmutableAuditSeal:
        self._reload()  # re-sync with other writers
        prev_hash = self._seals[-1].audit_seal_sha256 if self._seals else GENESIS_HASH
        now = datetime.now(UTC)
        audit_id = f"seal-{uuid.uuid4().hex[:12]}"
        payload_sha = compute_payload_sha256(payload)
        edits = human_edits_diff or []

        body = {
            "audit_id": audit_id,
            "workflow_thread_id": workflow_thread_id,
            "action_type": action_type,
            "approved_by_name": approved_by_name,
            "approved_by_ieee_member_id": approved_by_ieee_member_id,
            "officer_role": officer_role,
            "approved_at_utc": now.isoformat(),
            "human_edits_diff": [d.model_dump(mode="json") for d in edits],
            "simulation_proof_snapshot": (
                simulation_proof_snapshot.model_dump(mode="json")
                if simulation_proof_snapshot
                else None
            ),
            "canonical_payload_sha256": payload_sha,
            "previous_seal_sha256": prev_hash,
        }
        seal_sha = hashlib.sha256(canonical_json(body).encode("utf-8")).hexdigest()
        sig = hmac.new(self._secret.encode("utf-8"), seal_sha.encode("utf-8"), hashlib.sha256).hexdigest()

        seal = ImmutableAuditSeal(
            audit_id=audit_id,
            workflow_thread_id=workflow_thread_id,
            action_type=action_type,
            approved_by_name=approved_by_name,
            approved_by_ieee_member_id=approved_by_ieee_member_id,
            officer_role=officer_role,
            approved_at_utc=now,
            human_edits_diff=edits,
            simulation_proof_snapshot=simulation_proof_snapshot,
            canonical_payload_sha256=payload_sha,
            previous_seal_sha256=prev_hash,
            audit_seal_sha256=seal_sha,
            hmac_signature=sig,
        )
        self._seals.append(seal)
        if self._path is not None:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            with self._path.open("a", encoding="utf-8") as fh:
                fh.write(seal.model_dump_json() + "\n")
        return seal

    def verify(self) -> tuple[bool, int | None, str]:
        with self._lock:
            self._reload()
            return verify_hash_chain(self._seals, self._secret)
