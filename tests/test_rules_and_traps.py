"""IEEE Domain Engine, MGA §3.4/§9.7 Rules, 7 Traps & simulate_plan() tests."""

import json
from datetime import date
from pathlib import Path

import pytest
from ieee_agent.domain.policy_packs import DEFAULT_OU_PRESETS
from ieee_agent.domain.rules_engine import (
    PlannedCatchUpEvent,
    evaluate_compliance,
    simulate_plan,
)
from ieee_agent.domain.vtools_client import normalize_vtools_v8_payload

REPO_ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT_PATH = REPO_ROOT / "data" / "snapshots" / "vtools_kerala_2026_snapshot.json"


@pytest.mark.eval_fast
def test_baseline_kerala_snapshot_exposes_real_rule_traps():
    raw = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    events = normalize_vtools_v8_payload(raw)
    profile = DEFAULT_OU_PRESETS["mec_sb_cs"]
    report = evaluate_compliance(profile, events, reporting_year=2026, today=date(2026, 12, 19))

    # 3 reported SB events (#574673, #576969, #602831); #576830 is published=true but unreported!
    assert report.sb_probation_safe is True
    assert report.sb_activities_reported == 3
    assert report.tech_meetings_reported == 1
    assert report.potential_rebate_usd == 264.0
    assert report.unlocked_rebate_usd == 0.0
    assert report.rebate_status == "AT_RISK"

    trap_codes = {t.trap_code for t in report.traps}
    assert "TRAP_PUBLISHED_NOT_REPORTED" in trap_codes
    assert "TRAP_ADMIN_NOT_TECHNICAL" in trap_codes
    assert "SB_REBATE_ACTIVITIES" in report.deficits
    assert "SBC_TECH_MEETINGS" in report.deficits


@pytest.mark.eval_fast
def test_simulate_plan_rejects_exam_blackout_and_proves_joint_event():
    raw = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    events = normalize_vtools_v8_payload(raw)
    profile = DEFAULT_OU_PRESETS["mec_sb_cs"]

    # Bad plan: falls inside Dec 15-23 university exam blackout + wrong category (Admin=4)
    bad_plan = [
        PlannedCatchUpEvent(
            title="ExCom Catch-Up",
            category_id=4,
            primary_host_spoid="SBC35681",
            cohost_spoids=["STB35681"],
            proposed_date="2026-12-21",
            estimated_prep_days=1,
        )
    ]
    bad_proof = simulate_plan(profile, events, bad_plan, today=date(2026, 12, 19))
    assert bad_proof.all_deficits_cleared is False
    assert len(bad_proof.blackout_collisions) == 1
    assert "SBC_TECH_MEETINGS" in bad_proof.residual_deficits

    # Good plan: Dec 26 (outside blackout), Category 2 Technical, 3-way co-hosted
    good_plan = [
        PlannedCatchUpEvent(
            title="1-Hour Virtual IEEE CS DVP Talk: GenAI in Industry",
            category_id=2,
            primary_host_spoid="SBC35681",
            cohost_spoids=["STB35681", "CH10014"],
            proposed_date="2026-12-26",
            estimated_prep_days=3,
        )
    ]
    good_proof = simulate_plan(profile, events, good_plan, today=date(2026, 12, 19))
    assert good_proof.all_deficits_cleared is True
    assert good_proof.blackout_collisions == []
    assert good_proof.residual_deficits == {}
