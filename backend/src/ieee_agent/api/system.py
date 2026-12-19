"""System endpoints: health, vTools baseline sync, Red-Team Shield, audit verify & OTel telemetry."""

from typing import Any

from fastapi import APIRouter, Query

from ..config import get_settings
from ..domain.policy_packs import DEFAULT_OU_PRESETS
from ..domain.rules_engine import evaluate_compliance
from ..domain.vtools_client import VToolsSyncService
from ..observability.tracing import get_recent_spans
from ..security.audit_ledger import AuditLedger
from ..security.redteam_selftest import run_redteam_selftest

router = APIRouter(prefix="/api/v1", tags=["system"])


@router.get("/health")
async def health() -> dict[str, Any]:
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "live_llm_configured": settings.has_live_llm_key,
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


@router.post("/security/redteam-selftest")
async def security_redteam_selftest() -> dict[str, Any]:
    settings = get_settings()
    demo_dir = settings.repo_root / "data" / "demo_evidence"
    return run_redteam_selftest(
        sample_csv_path=demo_dir / "sample_attendance_raw.csv",
        sample_chat_path=demo_dir / "sample_whatsapp_excom.txt",
        hmac_secret=settings.audit_hmac_secret.get_secret_value(),
    )


@router.get("/telemetry/summary")
async def telemetry_summary() -> dict[str, Any]:
    spans = get_recent_spans()
    return {"span_count": len(spans), "spans": spans}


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
