"""FastMCP v4 server exposing deterministic IEEE Operations tools for stdio & Streamable HTTP."""

from pathlib import Path
from typing import Any
from fastmcp import FastMCP

from ..config import get_settings
from ..domain.policy_packs import DEFAULT_OU_PRESETS
from ..domain.rules_engine import PlannedCatchUpEvent, evaluate_compliance, simulate_plan
from ..domain.vtools_client import VToolsSyncService
from ..security.privacy_pipeline import process_attendance_csv_locally

mcp_server = FastMCP("ieee-ops-tools")


@mcp_server.tool()
def analyze_attendance_csv(csv_text: str) -> dict[str, Any]:
    """Parse an IEEE event attendance CSV locally with zero PII egress, returning verified member/guest counts."""
    summary = process_attendance_csv_locally(csv_text.encode("utf-8"))
    return summary.model_dump()


@mcp_server.tool()
async def check_ieee_unit_compliance(ou_preset: str = "mec_sb_cs", force_offline: bool = False) -> dict[str, Any]:
    """Sync IEEE vTools v8 events and run deterministic MGA §3.4 & §9.7 compliance & rebate checks."""
    settings = get_settings()
    profile = DEFAULT_OU_PRESETS.get(ou_preset, DEFAULT_OU_PRESETS["mec_sb_cs"])
    sync = VToolsSyncService(settings)
    events, source = await sync.fetch_events(force_offline=force_offline)
    report = evaluate_compliance(profile, events)
    return {"vtools_source": source, "compliance": report.model_dump()}


@mcp_server.tool()
async def simulate_catchup_schedule(
    ou_preset: str,
    proposed_events: list[dict[str, Any]],
) -> dict[str, Any]:
    """Mathematically prove whether proposed catch-up events clear all IEEE deficits without exam blackouts."""
    settings = get_settings()
    profile = DEFAULT_OU_PRESETS.get(ou_preset, DEFAULT_OU_PRESETS["mec_sb_cs"])
    sync = VToolsSyncService(settings)
    events, _ = await sync.fetch_events(force_offline=True)
    planned = [PlannedCatchUpEvent.model_validate(e) for e in proposed_events]
    proof = simulate_plan(profile, events, planned)
    return proof.model_dump()


if __name__ == "__main__":
    mcp_server.run(transport="stdio")
