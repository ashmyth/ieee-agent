"""Tests for OpenCode CLI structured LLM provider, router integration, and multimodal extraction."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import BaseModel

from ieee_agent.config import Settings
from ieee_agent.gateway import opencode_client
from ieee_agent.gateway.router import AgentExecutionBudget, build_provider_targets, get_configured_model_labels
from ieee_agent.gateway.structured import StructuredGateway
from ieee_agent.schemas.artifacts import ExtractedNarrativeDraft


class _MiniDraft(BaseModel):
    title: str
    count: int


def test_extract_json_object_handles_fences_and_surrounding_text():
    fenced = '```json\n{"title": "Edge AI", "count": 18}\n```'
    assert json.loads(opencode_client._extract_json_object(fenced)) == {"title": "Edge AI", "count": 18}

    noisy = 'Here is the extracted JSON:\n{"title": "Agent {Workshop}", "count": 2}\nDone.'
    assert json.loads(opencode_client._extract_json_object(noisy)) == {
        "title": "Agent {Workshop}",
        "count": 2,
    }


@pytest.mark.asyncio
async def test_invoke_opencode_structured_retries_on_validation_error(monkeypatch):
    calls: list[str] = []

    async def _fake_cli(*, executable, model, prompt, image_bytes, server_url, timeout_sec):
        calls.append(prompt)
        if len(calls) == 1:
            return '{"title": "Edge AI", "count": "not-an-int"}', 12000, 15, 0.0
        return '{"title": "Edge AI", "count": 18}', 12100, 18, 0.0

    monkeypatch.setattr(opencode_client, "find_opencode_executable", lambda: "opencode")
    monkeypatch.setattr(opencode_client, "_run_opencode_cli", _fake_cli)

    parsed, meta = await opencode_client.invoke_opencode_structured(
        response_model=_MiniDraft,
        system_prompt="Extract title and count.",
        user_text="Edge AI had 18 attendees.",
        model="opencode-go/gemini-4-argon",
        is_fallback=False,
    )

    assert len(calls) == 2
    assert "PREVIOUS OUTPUT FAILED PYDANTIC VALIDATION" in calls[1]
    assert parsed.title == "Edge AI"
    assert parsed.count == 18
    assert meta["provider"] == "opencode"
    assert meta["model"] == "opencode-go/gemini-4-argon"
    assert meta["harness_input_tokens"] == 24100


def test_router_orders_opencode_based_on_preference(monkeypatch):
    monkeypatch.setattr("ieee_agent.gateway.router.is_opencode_available", lambda _s: True)

    s_default = Settings(
        _env_file=None,
        groq_api_key="gsk_test",
        gemini_api_key="",
        enable_opencode_provider=True,
        prefer_opencode=False,
    )
    targets_default = build_provider_targets(s_default)
    assert [t.name for t in targets_default] == ["groq", "groq", "opencode", "opencode"]
    assert targets_default[2].is_fallback is True

    s_prefer = Settings(
        _env_file=None,
        groq_api_key="gsk_test",
        gemini_api_key="",
        enable_opencode_provider=True,
        prefer_opencode=True,
    )
    targets_prefer = build_provider_targets(s_prefer)
    assert targets_prefer[0].name == "opencode"
    assert targets_prefer[0].is_fallback is False
    primary, _, active = get_configured_model_labels(s_prefer)
    assert primary == s_prefer.opencode_model
    assert active == s_prefer.opencode_model

    s_only_opencode = Settings(
        _env_file=None,
        groq_api_key="",
        gemini_api_key="",
        enable_opencode_provider=True,
    )
    targets_only = build_provider_targets(s_only_opencode)
    assert [t.name for t in targets_only] == ["opencode", "opencode"]
    assert targets_only[0].is_fallback is False


@pytest.mark.asyncio
async def test_gateway_routes_to_opencode_as_sole_provider(monkeypatch):
    monkeypatch.setattr("ieee_agent.gateway.router.is_opencode_available", lambda _s: True)
    monkeypatch.setattr(opencode_client, "find_opencode_executable", lambda: "opencode")

    async def _fake_cli(*, executable, model, prompt, image_bytes, server_url, timeout_sec):
        assert image_bytes == b"fake-png"
        return '{"title": "Poster Event", "count": 42}', 14000, 12, 0.0

    monkeypatch.setattr(opencode_client, "_run_opencode_cli", _fake_cli)

    settings = Settings(
        _env_file=None,
        groq_api_key="",
        gemini_api_key="",
        enable_opencode_provider=True,
    )
    gateway = StructuredGateway(settings)
    assert gateway.is_configured is True

    budget = AgentExecutionBudget(max_llm_calls=3, max_input_tokens=6000)
    res, meta = await gateway.extract_structured(
        response_model=_MiniDraft,
        system_prompt="Extract event",
        user_text="Poster text",
        image_bytes=b"fake-png",
        budget=budget,
    )
    assert res.title == "Poster Event"
    assert res.count == 42
    assert meta["provider"] == "opencode"
    assert budget.calls_used == 1
    assert budget.input_tokens_used < budget.max_input_tokens


@pytest.mark.asyncio
async def test_live_opencode_extract_narrative_draft_if_cli_present():
    """Live smoke check: invoke OpenCode CLI with real poster & WhatsApp artifact when installed."""
    if not opencode_client.find_opencode_executable():
        pytest.skip("opencode CLI not installed")

    repo_root = Path(__file__).resolve().parents[1]
    poster_bytes = (repo_root / "data" / "demo_evidence" / "sample_mec_cs_poster.png").read_bytes()
    whatsapp_text = (repo_root / "data" / "demo_evidence" / "sample_whatsapp_excom.txt").read_text(encoding="utf-8")

    parsed, meta = await opencode_client.invoke_opencode_structured(
        response_model=ExtractedNarrativeDraft,
        system_prompt=(
            "Extract IEEE event details strictly from the provided poster image and notes. "
            "Populate poster_ocr_text with key visible text from the poster. "
            "Leave missing speaker emails or biographies as null."
        ),
        user_text=whatsapp_text,
        model="opencode-go/gemini-4-argon",
        image_bytes=poster_bytes,
        timeout_sec=90.0,
    )
    assert parsed.title
    assert "2026-12-12" in (parsed.start_datetime_ist or "")
    assert meta["provider"] == "opencode"
    assert meta["model"] == "opencode-go/gemini-4-argon"
