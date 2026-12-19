"""End-to-end FastAPI API integration tests (baseline, Red-Team Shield, SSE & Temp UI)."""

from fastapi.testclient import TestClient
from ieee_agent.main import app


def test_api_health_baseline_redteam_and_temp_ui():
    with TestClient(app) as client:
        r_health = client.get("/api/v1/health")
        assert r_health.status_code == 200
        assert r_health.json()["status"] == "ok"

        r_base = client.get("/api/v1/vtools/baseline?ou_preset=mec_sb_cs&force_offline=true")
        assert r_base.status_code == 200
        body = r_base.json()
        assert body["vtools_source"] == "OFFLINE_SNAPSHOT"
        assert body["compliance"]["potential_rebate_usd"] == 264.0

        r_rt = client.post("/api/v1/security/redteam-selftest")
        assert r_rt.status_code == 200
        assert r_rt.json()["all_passed"] is True

        r_ui = client.get("/temp-ui")
        assert r_ui.status_code == 200
        assert "IEEE Agent" in r_ui.text
