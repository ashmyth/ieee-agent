"""LiteLLM Multi-Provider Router (Gemini 2.5 Flash -> Groq Llama-4-Scout) + Execution Budget."""

import os
from dataclasses import dataclass, field
from typing import Any
from litellm import Router, completion_cost

from ..config import Settings


@dataclass
class AgentExecutionBudget:
    max_llm_calls: int = 3
    max_input_tokens: int = 6000
    max_output_tokens: int = 1500
    calls_used: int = 0
    input_tokens_used: int = 0
    output_tokens_used: int = 0
    total_cost_usd: float = 0.0
    fallback_triggered: bool = False
    models_used: list[str] = field(default_factory=list)

    def check_before_call(self) -> None:
        if self.calls_used >= self.max_llm_calls:
            raise RuntimeError(f"Execution budget exhausted: max_llm_calls={self.max_llm_calls}")
        if self.input_tokens_used >= self.max_input_tokens:
            raise RuntimeError(f"Token budget exhausted: max_input_tokens={self.max_input_tokens}")

    def record(self, model: str, in_tok: int, out_tok: int, cost_usd: float) -> None:
        self.calls_used += 1
        self.input_tokens_used += in_tok
        self.output_tokens_used += out_tok
        self.total_cost_usd += cost_usd
        self.models_used.append(model)
        if "groq" in model.lower():
            self.fallback_triggered = True


def build_litellm_router(settings: Settings) -> Router | None:
    """Build LiteLLM Router with Gemini primary -> Groq vision fallback, or None if offline."""
    gemini_key = settings.gemini_api_key.get_secret_value().strip()
    groq_key = settings.groq_api_key.get_secret_value().strip()

    if not gemini_key and not groq_key:
        return None

    model_list: list[dict[str, Any]] = []
    if gemini_key:
        os.environ["GEMINI_API_KEY"] = gemini_key
        model_list.append(
            {
                "model_name": "ieee-primary",
                "litellm_params": {
                    "model": "gemini/gemini-2.5-flash",
                    "api_key": gemini_key,
                    "timeout": settings.llm_wall_timeout_sec,
                },
            }
        )
    if groq_key:
        os.environ["GROQ_API_KEY"] = groq_key
        model_list.append(
            {
                "model_name": "ieee-fallback" if gemini_key else "ieee-primary",
                "litellm_params": {
                    "model": "groq/meta-llama/llama-4-scout-17b-16e-instruct",
                    "api_key": groq_key,
                    "timeout": settings.llm_wall_timeout_sec,
                },
            }
        )

    fallbacks = [{"ieee-primary": ["ieee-fallback"]}] if (gemini_key and groq_key) else []
    return Router(
        model_list=model_list,
        fallbacks=fallbacks,
        num_retries=2,
        allowed_fails=2,
        cooldown_time=30,
    )


def extract_cost(raw_completion: Any) -> tuple[str, int, int, float]:
    model = getattr(raw_completion, "model", "unknown") or "unknown"
    usage = getattr(raw_completion, "usage", None)
    in_tok = int(getattr(usage, "prompt_tokens", 0) or 0)
    out_tok = int(getattr(usage, "completion_tokens", 0) or 0)
    try:
        cost = float(completion_cost(completion_response=raw_completion))
    except Exception:
        cost = 0.0
    return model, in_tok, out_tok, cost
