"""Instructor multimodal structured extraction + offline deterministic demo fallback."""

import base64
from typing import TypeVar

import instructor
from pydantic import BaseModel

from ..config import Settings
from ..schemas.artifacts import ExtractedNarrativeDraft
from .router import AgentExecutionBudget, build_litellm_router, extract_cost

T = TypeVar("T", bound=BaseModel)


class StructuredGateway:
    """Wraps LiteLLM Router with Instructor Pydantic enforcement and OTel budget tracking."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.router = build_litellm_router(settings)
        self.client = instructor.from_litellm(self.router.acompletion) if self.router else None

    async def extract_structured(
        self,
        *,
        response_model: type[T],
        system_prompt: str,
        user_text: str,
        image_bytes: bytes | None = None,
        budget: AgentExecutionBudget | None = None,
        temperature: float = 0.0,
    ) -> tuple[T, dict]:
        if self.client is None:
            raise RuntimeError("No live LLM API keys configured.")

        if budget:
            budget.check_before_call()

        has_gemini = bool(self.settings.gemini_api_key.get_secret_value().strip())
        if image_bytes and has_gemini:
            b64 = base64.b64encode(image_bytes).decode("ascii")
            content: str | list[dict] = [
                {"type": "text", "text": user_text},
                {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
            ]
        else:
            content = user_text

        result, raw = await self.client.chat.completions.create_with_completion(
            model="ieee-primary",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": content},
            ],
            response_model=response_model,
            max_retries=2,
            temperature=temperature,
        )

        model, in_tok, out_tok, cost = extract_cost(raw)
        if budget:
            budget.record(model, in_tok, out_tok, cost)

        meta = {
            "model": model,
            "input_tokens": in_tok,
            "output_tokens": out_tok,
            "cost_usd": cost,
            "fallback_triggered": "groq" in model.lower(),
        }
        return result, meta


def deterministic_demo_extract(scrubbed_chat: str, has_poster: bool) -> ExtractedNarrativeDraft:
    """Zero-key deterministic extraction fallback for offline testing & CI."""
    return ExtractedNarrativeDraft(
        title="Edge AI & Agentic Systems Bootcamp" if has_poster else "IEEE Technical Session",
        title_quote="Edge AI & Agentic Systems Bootcamp" if has_poster else "IEEE Technical Session",
        category_id=2,
        category_reason="Technical bootcamp on Edge AI and Agentic Systems.",
        primary_host_spoid="SBC35681",
        cohost_spoids=["STB35681", "CH10014"],
        start_datetime_ist="2026-12-12T10:00:00+05:30",
        end_datetime_ist="2026-12-12T13:15:00+05:30",
        date_quote="12 Dec 2026" if has_poster else "12/12/26",
        delivery_mode="physical",
        venue_name_or_url="Faraday Seminar Hall, MEC Thrikkakara",
        city="Kochi",
        description_summary=(
            "Technical bootcamp covering Edge AI and Agentic AI architectures, "
            "co-hosted by IEEE CS SBC MEC, IEEE SB MEC, and IEEE CS Kerala Chapter."
        ),
        tags=["#IEEECS", "#YESS2026", "#Informatyka"],
        speaker_name="Dr. Arjun Menon",
        speaker_organization="IBS Software, Kochi",
        speaker_email=None,      # Intentionally missing -> triggers VReAct abstention!
        speaker_biography=None,  # Intentionally missing -> triggers VReAct abstention!
        speaker_quote="Dr. Arjun Menon (Senior Staff AI Architect, IBS Software, Kochi)",
        faculty_walkin_count=2 if "walked in" in scrubbed_chat.lower() else 0,
        faculty_walkin_quote=(
            "walked in for the last 40 mins" if "walked in" in scrubbed_chat.lower() else None
        ),
        contact_email="cs.chair@mec-ieee.example.org",
    )
