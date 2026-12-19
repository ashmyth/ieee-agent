"""End-to-end FastAPI API integration tests (baseline, OU presets, Catch-Up, Audit, Multipart Runs, SSE, Cold-Start & Custom Uploads)."""

import json
from pathlib import Path

from fastapi.testclient import TestClient
from ieee_agent.main import app
from ieee_agent.security.privacy_pipeline import PresidioTextVault

REPO_ROOT = Path(__file__).resolve().parents[1]
DEMO_DIR = REPO_ROOT / "data" / "demo_evidence"


def test_api_health_presets_baseline_catchup_redteam_and_audit():
    with TestClient(app) as client:
        r_health = client.get("/api/v1/health")
        assert r_health.status_code == 200
        assert r_health.json()["status"] == "ok"

        r_presets = client.get("/api/v1/ou-presets")
        assert r_presets.status_code == 200
        preset_ids = {p["id"] for p in r_presets.json()["presets"]}
        assert {"mec_sb_cs", "cs_kerala_chapter", "kerala_section"} <= preset_ids

        r_base = client.get("/api/v1/vtools/baseline?ou_preset=mec_sb_cs&force_offline=true")
        assert r_base.status_code == 200
        body = r_base.json()
        assert body["vtools_source"] == "OFFLINE_SNAPSHOT"
        assert body["compliance"]["potential_rebate_usd"] == 264.0
        assert len(body["compliance"]["rebate_breakdown"]) == 3

        # Interactive Catch-Up simulation: Dec 21 collides with exam blackout; Dec 26 clears all deficits
        r_plan = client.get("/api/v1/catchup/plan?ou_preset=mec_sb_cs&force_offline=true")
        assert r_plan.status_code == 200
        plan_body = r_plan.json()
        assert len(plan_body["options"]) >= 2
        assert plan_body["options"][0]["simulation_proof"]["all_deficits_cleared"] is True

        r_sim_bad = client.post(
            "/api/v1/catchup/simulate",
            json={
                "ou_preset": "mec_sb_cs",
                "force_offline": True,
                "proposed_events": [
                    {
                        "title": "Exam Week Talk",
                        "category_id": 2,
                        "primary_host_spoid": "SBC35681",
                        "cohost_spoids": ["STB35681"],
                        "proposed_date": "2026-12-21",
                        "estimated_prep_days": 1,
                        "delivery_mode": "virtual",
                    }
                ],
            },
        )
        assert r_sim_bad.status_code == 200
        assert r_sim_bad.json()["simulation_proof"]["all_deficits_cleared"] is False
        assert len(r_sim_bad.json()["simulation_proof"]["blackout_collisions"]) == 1

        r_rt = client.post("/api/v1/security/redteam-selftest")
        assert r_rt.status_code == 200
        assert r_rt.json()["all_passed"] is True

        r_tamper = client.post("/api/v1/audit/simulate-tamper")
        assert r_tamper.status_code == 200
        assert r_tamper.json()["valid"] is False

        r_temp = client.get("/temp-ui")
        assert r_temp.status_code == 404


def test_api_arbitrary_user_upload_has_zero_demo_fallback():
    """Verify arbitrary user uploads extract strictly from user input—never MEC/Arjun demo values."""
    with TestClient(app) as client:
        custom_csv = (
            b"Full Name,Email,IEEE Member ID,Checked_In\n"
            b"Alice V,alice@cce.edu.in,90112233,Yes\n"
            b"Bob M,bob@cce.edu.in,,Yes\n"
        )
        custom_notes = (
            '[12/14/26, 4:00 PM] Coordinator: "Quantum Compilers Seminar" just wrapped up at '
            "Main Auditorium, Irinjalakuda! Session by Prof. Meera Nair (NIT Calicut). "
            "Hosted by CH10014 with R00145."
        )
        r_run = client.post(
            "/api/v1/runs",
            data={
                "ou_preset": "cs_kerala_chapter",
                "whatsapp_text": custom_notes,
                "force_offline_vtools": "true",
                "stream": "false",
            },
            files={"attendance_csv": ("custom.csv", custom_csv, "text/csv")},
        )
        assert r_run.status_code == 200
        data = r_run.json()
        draft = data["event_draft"]
        assert draft["title"]["value"] == "Quantum Compilers Seminar"
        assert "Edge AI" not in str(draft)
        assert "Arjun Menon" not in str(draft)
        assert draft["primary_host_spoid"]["value"] == "CH10014"
        assert draft["ieee_members_attended"]["value"] == 1
        assert draft["guests_attended"]["value"] == 1
        assert draft["speakers"][0]["full_name"]["value"] == "Prof. Meera Nair"
        assert draft["speakers"][0]["email"]["value"] is None


def test_api_multipart_sse_stream_hitl_and_audit_seal():
    with TestClient(app) as client:
        poster_bytes = (DEMO_DIR / "sample_mec_cs_poster.png").read_bytes()
        csv_bytes = (DEMO_DIR / "sample_attendance_raw.csv").read_bytes()
        notes = (DEMO_DIR / "sample_whatsapp_excom.txt").read_text(encoding="utf-8")

        # Exercise real SSE streaming on POST /api/v1/runs
        with client.stream(
            "POST",
            "/api/v1/runs",
            data={
                "ou_preset": "mec_sb_cs",
                "whatsapp_text": notes,
                "force_offline_vtools": "true",
                "stream": "true",
            },
            files={
                "poster": ("poster.png", poster_bytes, "image/png"),
                "attendance_csv": ("attendance.csv", csv_bytes, "text/csv"),
            },
        ) as resp:
            assert resp.status_code == 200
            raw_sse = "".join(resp.iter_text())

        events = []
        for frame in raw_sse.split("\r\n\r\n"):
            if not frame.strip():
                continue
            for ln in frame.splitlines():
                if ln.startswith("data:"):
                    events.append(json.loads(ln[5:].strip()))
        if not events:
            for frame in raw_sse.split("\n\n"):
                for ln in frame.splitlines():
                    if ln.startswith("data:"):
                        events.append(json.loads(ln[5:].strip()))

        intr_ev = next(e for e in events if e["event_type"] == "hitl.interrupt")
        thread_id = intr_ev["thread_id"]
        assert intr_ev["payload"]["checkpoint"] == "CHECKPOINT_1_EXTRACTION"
        assert intr_ev["payload"]["state_token"]

        # Verify GET /api/v1/runs/{thread_id} and /poster
        r_get = client.get(f"/api/v1/runs/{thread_id}")
        assert r_get.status_code == 200
        assert r_get.json()["csv_summary"]["ieee_member_count"] == 16

        r_poster = client.get(f"/api/v1/runs/{thread_id}/poster")
        assert r_poster.status_code == 200
        assert r_poster.headers["content-type"] == "image/png"

        # Resume Checkpoint 1
        r_cp1 = client.post(
            f"/api/v1/runs/{thread_id}/verify",
            json={
                "checkpoint": "CHECKPOINT_1_EXTRACTION",
                "stream": False,
                "state_token": intr_ev["payload"]["state_token"],
                "decision": {
                    "action": "APPROVE_OR_EDIT",
                    "reviewer_name": "Ashmyth S",
                    "conflict_resolutions": {"ieee_members_attended": 18},
                    "field_overrides": {
                        "title": "Edge AI & Agentic Systems Bootcamp",
                        "speakers[0].email": "arjun.menon@ibssoftware.example.com",
                        "speakers[0].biography": "Dr. Arjun Menon is Senior Staff AI Architect at IBS Software Kochi specializing in Edge AI.",
                    },
                },
            },
        )
        assert r_cp1.status_code == 200
        cp1_data = r_cp1.json()
        assert cp1_data["active_interrupt"]["checkpoint"] == "CHECKPOINT_2_SIGNOFF"

        # Resume Checkpoint 2
        r_cp2 = client.post(
            f"/api/v1/runs/{thread_id}/verify",
            json={
                "checkpoint": "CHECKPOINT_2_SIGNOFF",
                "stream": False,
                "state_token": cp1_data["state_token"],
                "decision": {
                    "action": "SIGN_OFF_AND_FINALIZE",
                    "approved_by_name": "Ashmyth S",
                    "approved_by_ieee_member_id": "94827163",
                    "officer_role": "SB_CHAIR",
                    "attestation_checked": True,
                },
            },
        )
        assert r_cp2.status_code == 200
        cp2_data = r_cp2.json()
        assert cp2_data["workflow_status"] == "SIGNED_OFF_AND_SEALED"
        assert cp2_data["audit_seal"]["audit_seal_sha256"]
        assert cp2_data["vtools_export"]["attendance_report"]["ieee_attended"] == 18

        r_ledger = client.get("/api/v1/audit/ledger")
        assert r_ledger.status_code == 200
        assert r_ledger.json()["valid"] is True
        assert r_ledger.json()["blocks"] >= 1

        r_tel = client.get("/api/v1/telemetry/summary")
        assert r_tel.status_code == 200
        assert r_tel.json()["span_count"] >= 1


def test_regex_text_vault_serverless_fallback():
    """Verify lightweight pure-Python PII scrubber works identically without spaCy/Presidio."""
    vault = PresidioTextVault()
    vault.analyzer = None
    vault.anonymizer = None
    notes = (DEMO_DIR / "sample_whatsapp_excom.txt").read_text(encoding="utf-8")
    scrubbed, counts = vault.scrub(notes, speaker_allowlist=["Dr. Arjun Menon"])
    assert "Dr. Arjun Menon" in scrubbed
    assert "9847001122" not in scrubbed
    assert "91204411" not in scrubbed
    assert "92318804" not in scrubbed
    assert sum(counts.values()) >= 3

    # Ensure Zoom/Meet URLs are NOT corrupted by phone/IEEE regexes
    url_text = "Join via https://zoom.us/j/9876543210 or contact +91 9876543210"
    scrubbed_url, _ = vault.scrub(url_text)
    assert "https://zoom.us/j/9876543210" in scrubbed_url
    assert "<PHONE_REDACTED>" in scrubbed_url


def test_cold_start_state_token_rehydration_and_validation(tmp_path, monkeypatch):
    """Verify state_token rehydrates across cold-started checkpointer & enforces binding + human bio validation."""
    from ieee_agent.config import get_settings

    with TestClient(app) as client:
        r_run = client.post(
            "/api/v1/runs",
            data={
                "ou_preset": "mec_sb_cs",
                "whatsapp_text": (DEMO_DIR / "sample_whatsapp_excom.txt").read_text(encoding="utf-8"),
                "force_offline_vtools": "true",
                "stream": "false",
            },
            files={"attendance_csv": ("a.csv", (DEMO_DIR / "sample_attendance_raw.csv").read_bytes(), "text/csv")},
        )
        assert r_run.status_code == 200
        d = r_run.json()
        tid = d["thread_id"]
        token = d["state_token"]

        # Reject token bound to wrong thread_id
        r_wrong_tid = client.post(
            "/api/v1/runs/wrong-thread-99/verify",
            json={
                "checkpoint": "CHECKPOINT_1_EXTRACTION",
                "state_token": token,
                "decision": {"action": "APPROVE_OR_EDIT", "reviewer_name": "Test"},
            },
        )
        assert r_wrong_tid.status_code == 401

        # Reject short bio (<30 chars) at Checkpoint 1 -> must re-interrupt with FABRICATED_PLACEHOLDER
        r_short_bio = client.post(
            f"/api/v1/runs/{tid}/verify",
            json={
                "checkpoint": "CHECKPOINT_1_EXTRACTION",
                "state_token": token,
                "decision": {
                    "action": "APPROVE_OR_EDIT",
                    "reviewer_name": "Test",
                    "conflict_resolutions": {"ieee_members_attended": 18},
                    "field_overrides": {
                        "speakers[0].email": "arjun@ibs.in",
                        "speakers[0].biography": "Too short",
                    },
                },
            },
        )
        assert r_short_bio.status_code == 200
        assert r_short_bio.json()["active_interrupt"]["checkpoint"] == "CHECKPOINT_1_EXTRACTION"
        codes = {i["code"] for i in r_short_bio.json()["active_interrupt"]["issues"]}
        assert "FABRICATED_PLACEHOLDER" in codes

    # Simulate cold start by pointing checkpoint_db_path to a brand-new empty DB in tmp_path
    monkeypatch.setenv("CHECKPOINT_DB_PATH", str(tmp_path / "fresh_cold_start.db"))
    monkeypatch.setenv("VERCEL", "1")
    get_settings.cache_clear()
    try:
        with TestClient(app) as cold_client:
            r_cold = cold_client.post(
                f"/api/v1/runs/{tid}/verify",
                json={
                    "checkpoint": "CHECKPOINT_1_EXTRACTION",
                    "state_token": token,
                    "decision": {
                        "action": "APPROVE_OR_EDIT",
                        "reviewer_name": "Ashmyth S",
                        "conflict_resolutions": {"ieee_members_attended": 18},
                        "field_overrides": {
                            "speakers[0].email": "arjun.menon@ibssoftware.in",
                            "speakers[0].biography": "Dr. Arjun Menon is Senior Staff AI Architect at IBS Software Kochi specializing in Edge AI.",
                        },
                    },
                },
            )
            assert r_cold.status_code == 200
            assert r_cold.json()["active_interrupt"]["checkpoint"] == "CHECKPOINT_2_SIGNOFF"
    finally:
        get_settings.cache_clear()


async def test_mocked_live_llm_passes_gate_1b(monkeypatch):
    """Verify live LLM extracted narrative fields pass Gate 1B without false FAKE_EVIDENCE_QUOTE."""
    from ieee_agent.config import Settings
    from ieee_agent.gateway.structured import StructuredGateway
    from ieee_agent.graph.nodes import extract_artifacts_node, self_eval_extraction_node
    from ieee_agent.schemas.artifacts import ExtractedNarrativeDraft

    async def _fake_extract(self, *, response_model, **kwargs):
        if response_model is ExtractedNarrativeDraft:
            return (
                ExtractedNarrativeDraft(
                    title="Edge AI Bootcamp",
                    title_quote="Edge AI Bootcamp",
                    category_id=2,
                    category_reason="Synthesized LLM rationale not verbatim in notes",
                    primary_host_spoid=None,
                    cohost_spoids=["STB35681"],
                    start_datetime_ist="2026-12-12T10:00:00+05:30",
                    end_datetime_ist="2026-12-12T13:00:00+05:30",
                    date_quote="12 Dec 2026",
                    delivery_mode="physical",
                    venue_name_or_url="Faraday Hall",
                    city="Irinjalakuda",
                    description_summary="LLM synthesized summary wording not verbatim in notes.",
                    speaker_name="Dr. Arjun Menon",
                    speaker_organization="IBS Software",
                    speaker_quote="Dr. Arjun Menon",
                ),
                {"model": "gemini-2.5-flash", "input_tokens": 100, "output_tokens": 50, "cost_usd": 0.0001, "fallback_triggered": False},
            )
        raise RuntimeError("skip judge")

    monkeypatch.setenv("GEMINI_API_KEY", "test-fake-key")
    from ieee_agent.config import get_settings

    get_settings.cache_clear()
    monkeypatch.setattr(StructuredGateway, "extract_structured", _fake_extract)
    try:
        state = {
            "ou_preset": "mec_sb_cs",
            "scrubbed_whatsapp_text": "Edge AI Bootcamp on 12 Dec 2026 at Faraday Hall by Dr. Arjun Menon cohost STB35681",
            "csv_summary": None,
            "sanitized_poster_bytes": None,
        }
        ext_out = await extract_artifacts_node(state)
        state.update(ext_out)
        eval_out = await self_eval_extraction_node(state)
        issues = eval_out["self_eval_verdict"]["issues"]
        retryable = [i for i in issues if i["severity"] == "RETRYABLE_ERROR"]
        assert retryable == []
    finally:
        get_settings.cache_clear()

