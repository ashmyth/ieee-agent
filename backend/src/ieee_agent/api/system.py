"""System endpoints: health, OU presets, vTools baseline, catch-up planner, Red-Team Shield, audit ledger & OTel telemetry."""

from typing import Any

from fastapi import APIRouter, Query
from pydantic import BaseModel

from ..config import get_settings
from ..domain.exporters import build_catchup_action_kit
from ..domain.policy_packs import DEFAULT_OU_PRESETS
from ..domain.rules_engine import (
    PlannedCatchUpEvent,
    evaluate_compliance,
    generate_catchup_options,
    simulate_plan,
)
from ..domain.vtools_client import VToolsSyncService
from ..gateway.opencode_client import is_opencode_available
from ..gateway.router import get_configured_model_labels
from ..observability.tracing import get_recent_spans, get_telemetry_totals
from ..security.audit_ledger import AuditLedger, verify_hash_chain
from ..security.redteam_selftest import run_redteam_selftest

router = APIRouter(prefix="/api/v1", tags=["system"])


class CatchUpSimulateRequest(BaseModel):
    ou_preset: str = "mec_sb_cs"
    force_offline: bool = False
    proposed_events: list[PlannedCatchUpEvent]


class AuditTamperRequest(BaseModel):
    block_index: int | None = None


@router.get("/health")
async def health() -> dict[str, Any]:
    settings = get_settings()
    primary_model, fallback_model, active_model = get_configured_model_labels(settings)
    opencode_ready = is_opencode_available(settings)
    return {
        "status": "ok",
        "service": settings.app_name,
        "live_llm_configured": settings.has_live_llm_key or opencode_ready,
        "opencode_available": opencode_ready,
        "opencode_model": settings.opencode_model if opencode_ready else None,
        "active_model": active_model,
        "primary_model": primary_model,
        "fallback_model": fallback_model,
        "serverless": settings.is_serverless,
    }


@router.get("/ou-presets")
async def list_ou_presets() -> dict[str, Any]:
    return {
        "presets": [
            {
                "id": preset_id,
                "mode": profile.mode,
                "short_label": profile.short_label or profile.unit_name,
                "unit_name": profile.unit_name,
                "primary_spoid": profile.primary_spoid,
                "parent_sb_spoid": profile.parent_sb_spoid,
                "default_city": profile.default_city,
                "default_contact_email": profile.default_contact_email,
                "blackout_windows": profile.blackout_windows,
            }
            for preset_id, profile in DEFAULT_OU_PRESETS.items()
        ]
    }


@router.get("/vtools/baseline")
async def get_vtools_baseline(
    ou_preset: str = Query("mec_sb_cs"),
    force_offline: bool = Query(False),
) -> dict[str, Any]:
    settings = get_settings()
    profile = DEFAULT_OU_PRESETS.get(ou_preset, DEFAULT_OU_PRESETS["mec_sb_cs"])
    sync = VToolsSyncService(settings)
    events, source = await sync.fetch_events(force_offline=force_offline)
    report = evaluate_compliance(profile, events)
    return {
        "vtools_source": source,
        "profile": profile.model_dump(),
        "compliance": report.model_dump(),
        "events": [e.model_dump() for e in events],
    }


@router.get("/catchup/plan")
async def get_catchup_plan(
    ou_preset: str = Query("mec_sb_cs"),
    force_offline: bool = Query(False),
) -> dict[str, Any]:
    settings = get_settings()
    profile = DEFAULT_OU_PRESETS.get(ou_preset, DEFAULT_OU_PRESETS["mec_sb_cs"])
    sync = VToolsSyncService(settings)
    events, source = await sync.fetch_events(force_offline=force_offline)
    baseline = evaluate_compliance(profile, events)
    proposals = generate_catchup_options(profile, events)

    options_out: list[dict[str, Any]] = []
    for idx, pev in enumerate(proposals):
        proof = simulate_plan(profile, events, [pev])
        if not proof.all_deficits_cleared and len(proposals) > 1 and idx == 0:
            proof = simulate_plan(profile, events, proposals)
        kit = build_catchup_action_kit(pev, profile.unit_name)
        options_out.append(
            {
                "id": f"opt-{idx + 1}",
                "event": pev.model_dump(),
                "bundle_events": [p.model_dump() for p in proposals] if idx == 0 else [pev.model_dump()],
                "simulation_proof": proof.model_dump(),
                "action_kit": kit,
            }
        )

    return {
        "vtools_source": source,
        "profile": profile.model_dump(),
        "baseline_compliance": baseline.model_dump(),
        "options": options_out,
    }


@router.post("/catchup/simulate")
async def simulate_catchup_plan(body: CatchUpSimulateRequest) -> dict[str, Any]:
    settings = get_settings()
    profile = DEFAULT_OU_PRESETS.get(body.ou_preset, DEFAULT_OU_PRESETS["mec_sb_cs"])
    sync = VToolsSyncService(settings)
    events, source = await sync.fetch_events(force_offline=body.force_offline)
    proof = simulate_plan(profile, events, body.proposed_events)
    kit = (
        build_catchup_action_kit(body.proposed_events[0], profile.unit_name)
        if body.proposed_events
        else {}
    )
    return {
        "vtools_source": source,
        "simulation_proof": proof.model_dump(),
        "action_kit": kit,
    }


@router.post("/security/redteam-selftest")
async def security_redteam_selftest() -> dict[str, Any]:
    settings = get_settings()
    return run_redteam_selftest(
        sample_csv_path=settings.resolve_path("data/demo_evidence/sample_attendance_raw.csv"),
        sample_chat_path=settings.resolve_path("data/demo_evidence/sample_whatsapp_excom.txt"),
        hmac_secret=settings.audit_hmac_secret.get_secret_value(),
    )


@router.get("/telemetry/summary")
async def telemetry_summary() -> dict[str, Any]:
    settings = get_settings()
    spans = get_recent_spans()
    totals = get_telemetry_totals()
    primary_model, fallback_model, default_active = get_configured_model_labels(settings)
    return {
        "span_count": len(spans),
        "spans": spans,
        "router": {
            "primary_model": primary_model,
            "fallback_model": fallback_model,
            "live_llm_configured": settings.has_live_llm_key,
            "active_model": totals.get("active_model") or default_active,
            "fallback_triggered": bool(totals.get("fallback_triggered", False)),
        },
        "totals": totals,
    }


@router.get("/audit/ledger")
async def audit_ledger_list() -> dict[str, Any]:
    settings = get_settings()
    ledger = AuditLedger(
        settings.audit_hmac_secret.get_secret_value(),
        settings.resolve_path(settings.audit_ledger_path),
    )
    ok, bad_idx, message = ledger.verify()
    seals = ledger.seals
    return {
        "valid": ok,
        "blocks": len(seals),
        "broken_at": bad_idx,
        "message": message,
        "entries": [s.model_dump(mode="json") for s in reversed(seals)],
    }


@router.get("/audit/verify")
async def audit_verify() -> dict[str, Any]:
    """Verify the persisted SHA-256 + HMAC audit chain end to end."""
    settings = get_settings()
    ledger = AuditLedger(
        settings.audit_hmac_secret.get_secret_value(),
        settings.resolve_path(settings.audit_ledger_path),
    )
    ok, bad_idx, message = ledger.verify()
    return {"valid": ok, "blocks": len(ledger.seals), "broken_at": bad_idx, "message": message}


@router.post("/audit/simulate-tamper")
async def audit_simulate_tamper(body: AuditTamperRequest | None = None) -> dict[str, Any]:
    """Non-destructively verify cryptographic tamper detection on the audit chain."""
    settings = get_settings()
    secret = settings.audit_hmac_secret.get_secret_value()
    ledger = AuditLedger(secret, settings.resolve_path(settings.audit_ledger_path))
    seals = ledger.seals

    ephemeral_demo_chain = False
    if not seals:
        ephemeral_demo_chain = True
        temp = AuditLedger(secret)
        temp.append(
            workflow_thread_id="tamper-probe-1",
            action_type="EXTRACTION_VERIFIED",
            approved_by_name="Verification Probe",
            approved_by_ieee_member_id="90000001",
            officer_role="SB_CHAIR",
            payload={"probe": "baseline"},
        )
        temp.append(
            workflow_thread_id="tamper-probe-1",
            action_type="OFFICER_FINAL_SIGNOFF",
            approved_by_name="Verification Probe",
            approved_by_ieee_member_id="90000001",
            officer_role="SB_CHAIR",
            payload={"probe": "signoff"},
        )
        seals = temp.seals

    target_idx = (
        body.block_index
        if body and body.block_index is not None and 0 <= body.block_index < len(seals)
        else len(seals) - 1
    )
    tampered_seals = list(seals)
    original_sha = tampered_seals[target_idx].canonical_payload_sha256
    tampered_seals[target_idx] = tampered_seals[target_idx].model_copy(
        update={"canonical_payload_sha256": "f" * 64}
    )
    ok, bad_idx, message = verify_hash_chain(tampered_seals, secret)
    return {
        "valid": ok,
        "broken_at": bad_idx,
        "tampered_block_number": target_idx + 1,
        "tampered_audit_id": tampered_seals[target_idx].audit_id,
        "original_payload_sha256": original_sha,
        "message": message,
        "ephemeral_probe": ephemeral_demo_chain,
    }
