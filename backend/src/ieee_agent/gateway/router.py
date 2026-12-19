"""Multi-Provider LLM Router (Groq / Gemini / OpenCode CLI) + Execution Budget."""

from dataclasses import dataclass, field

from openai import AsyncOpenAI

from ..config import Settings
from .opencode_client import is_opencode_available

PRIMARY_MODEL = "qwen/qwen3.8-27b"
FALLBACK_MODEL = "openai/gpt-oss-120b"
GEMINI_MODEL = "gemini-2.5-flash"
OPENCODE_DEFAULT_MODEL = "opencode-go/gemini-4-argon"

_GROQ_OPENAI_BASE_URL = "https://api.groq.com/openai/v1"
_GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"

# Approximate USD per 1M tokens for transparent run cost estimation
_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    PRIMARY_MODEL: (0.80, 4.00),
    FALLBACK_MODEL: (0.33, 0.71),
    GEMINI_MODEL: (0.15, 0.60),
    OPENCODE_DEFAULT_MODEL: (0.0, 0.0),
    "opencode-go/deepseek-v4.1-flash": (0.0, 0.0),
}


@dataclass
class ProviderTarget:
    name: str
    model: str
    client: AsyncOpenAI | None = None
    is_fallback: bool = False
    supports_vision: bool = True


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

    def record(
        self,
        model: str,
        in_tok: int,
        out_tok: int,
        cost_usd: float,
        *,
        is_fallback: bool = False,
    ) -> None:
        self.calls_used += 1
        self.input_tokens_used += in_tok
        self.output_tokens_used += out_tok
        self.total_cost_usd = round(self.total_cost_usd + cost_usd, 6)
        self.models_used.append(model)
        if is_fallback:
            self.fallback_triggered = True


def get_configured_model_labels(settings: Settings) -> tuple[str, str, str]:
    """Return (primary_model, fallback_model, default_active_model) matching configured providers."""
    groq_key = settings.groq_api_key.get_secret_value().strip()
    gemini_key = settings.gemini_api_key.get_secret_value().strip()
    opencode_ready = is_opencode_available(settings)

    if settings.prefer_opencode and opencode_ready:
        fallback = PRIMARY_MODEL if groq_key else (GEMINI_MODEL if gemini_key else settings.opencode_fallback_model)
        return settings.opencode_model, fallback, settings.opencode_model
    if groq_key:
        fallback = GEMINI_MODEL if gemini_key else (settings.opencode_model if opencode_ready else FALLBACK_MODEL)
        return PRIMARY_MODEL, fallback, PRIMARY_MODEL
    if gemini_key:
        fallback = settings.opencode_model if opencode_ready else FALLBACK_MODEL
        return GEMINI_MODEL, fallback, GEMINI_MODEL
    if opencode_ready:
        return settings.opencode_model, settings.opencode_fallback_model, settings.opencode_model
    return PRIMARY_MODEL, FALLBACK_MODEL, "deterministic-local-parser"


def build_provider_targets(settings: Settings) -> list[ProviderTarget]:
    """Build ordered LLM targets across Groq, Gemini, and OpenCode CLI."""
    groq_key = settings.groq_api_key.get_secret_value().strip()
    gemini_key = settings.gemini_api_key.get_secret_value().strip()
    opencode_ready = is_opencode_available(settings)

    api_targets: list[ProviderTarget] = []
    if groq_key:
        api_targets.append(
            ProviderTarget(
                name="groq",
                model=PRIMARY_MODEL,
                client=AsyncOpenAI(
                    api_key=groq_key,
                    base_url=_GROQ_OPENAI_BASE_URL,
                    timeout=settings.llm_wall_timeout_sec,
                    max_retries=1,
                ),
                is_fallback=False,
                supports_vision=True,
            )
        )
        api_targets.append(
            ProviderTarget(
                name="groq",
                model=FALLBACK_MODEL,
                client=AsyncOpenAI(
                    api_key=groq_key,
                    base_url=_GROQ_OPENAI_BASE_URL,
                    timeout=settings.llm_wall_timeout_sec,
                    max_retries=1,
                ),
                is_fallback=True,
                supports_vision=False,
            )
        )
    if gemini_key:
        api_targets.append(
            ProviderTarget(
                name="gemini",
                model=GEMINI_MODEL,
                client=AsyncOpenAI(
                    api_key=gemini_key,
                    base_url=_GEMINI_OPENAI_BASE_URL,
                    timeout=settings.llm_wall_timeout_sec,
                    max_retries=1,
                ),
                is_fallback=bool(groq_key),
                supports_vision=True,
            )
        )

    opencode_targets: list[ProviderTarget] = []
    if opencode_ready:
        opencode_targets.append(
            ProviderTarget(
                name="opencode",
                model=settings.opencode_model,
                client=None,
                is_fallback=bool(api_targets) and not settings.prefer_opencode,
                supports_vision=True,
            )
        )
        if settings.opencode_fallback_model and settings.opencode_fallback_model != settings.opencode_model:
            opencode_targets.append(
                ProviderTarget(
                    name="opencode",
                    model=settings.opencode_fallback_model,
                    client=None,
                    is_fallback=True,
                    supports_vision=False,
                )
            )

    if settings.prefer_opencode and opencode_targets:
        ordered = opencode_targets + api_targets
    else:
        ordered = api_targets + opencode_targets

    for idx, tgt in enumerate(ordered):
        if idx > 0 and settings.prefer_opencode:
            tgt.is_fallback = True
    return ordered


def estimate_cost(model: str, in_tok: int, out_tok: int) -> float:
    in_rate, out_rate = _PRICING_PER_1M.get(model, (0.33, 0.71))
    return round(((in_tok * in_rate) + (out_tok * out_rate)) / 1_000_000.0, 6)
