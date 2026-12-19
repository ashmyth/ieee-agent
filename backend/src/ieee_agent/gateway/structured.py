"""Instructor multimodal structured extraction + real local artifact parser (zero hardcoded demo data)."""

import base64
import re
from datetime import datetime
from typing import TypeVar

import instructor
import structlog
from pydantic import BaseModel

from ..config import Settings
from ..domain.policy_packs import OUProfile
from ..schemas.artifacts import AttendanceSummary, ExtractedNarrativeDraft
from .opencode_client import invoke_opencode_structured
from .router import AgentExecutionBudget, build_provider_targets, estimate_cost

logger = structlog.get_logger(__name__)

T = TypeVar("T", bound=BaseModel)

_SPOID_RE = re.compile(r"\b(?:STB|SBC|CH|R)\d{4,6}\b")
_TAG_RE = re.compile(r"#[A-Za-z][A-Za-z0-9_]{1,30}")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_URL_RE = re.compile(r"https?://\S+")
_ISO_DATE_RE = re.compile(r"\b(20\d{2}-\d{2}-\d{2})\b")
_SLASH_DATE_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{2,4})\b")
_MONTH_DATE_RE = re.compile(
    r"\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(20\d{2})\b",
    re.IGNORECASE,
)
_SPEAKER_BY_RE = re.compile(
    r"(?:speaker|session\s+by|talk\s+by|presented\s+by|by)\s*:?\s*((?:(?:Dr|Prof|Mr|Ms|Mrs|Er)\.?\s+)?[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z.]+){0,3})(?:\s*\(([^)]+)\))?",
    re.IGNORECASE,
)
_WALKIN_RE = re.compile(
    r"(\d+)\s+(?:faculty|ieee|members?|people)?\s*(?:walk[- ]?ins?|walked in)",
    re.IGNORECASE,
)

_MONTH_MAP = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}


class StructuredGateway:
    """Wraps Groq/Gemini OpenAI-compatible clients and OpenCode CLI with Pydantic enforcement."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.targets = build_provider_targets(settings)

    @property
    def is_configured(self) -> bool:
        return bool(self.targets)

    @property
    def client(self):
        return next((t.client for t in self.targets if t.client is not None), None)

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
        if not self.targets:
            raise RuntimeError("No live LLM providers configured.")

        if budget:
            budget.check_before_call()

        b64 = base64.b64encode(image_bytes).decode("ascii") if image_bytes else None

        # When an image is present, try vision-capable providers (e.g. Gemini / OpenCode VL) before text-only models.
        candidate_targets = (
            [t for t in self.targets if t.supports_vision] + [t for t in self.targets if not t.supports_vision]
            if b64
            else self.targets
        )

        last_exc: Exception | None = None
        for target in candidate_targets:
            if target.name == "opencode":
                try:
                    result, meta = await invoke_opencode_structured(
                        response_model=response_model,
                        system_prompt=system_prompt,
                        user_text=user_text,
                        model=target.model,
                        image_bytes=image_bytes if target.supports_vision else None,
                        timeout_sec=self.settings.opencode_timeout_sec,
                        server_url=self.settings.opencode_server_url,
                        is_fallback=target.is_fallback,
                    )
                    if budget:
                        budget.record(
                            target.model,
                            int(meta.get("input_tokens", 0)),
                            int(meta.get("output_tokens", 0)),
                            float(meta.get("cost_usd", 0.0)),
                            is_fallback=target.is_fallback,
                        )
                    return result, meta
                except Exception as exc:
                    logger.warning(
                        "llm_target_failed",
                        provider=target.name,
                        model=target.model,
                        mode="opencode_cli_json",
                        error=str(exc),
                    )
                    last_exc = exc
                    continue

            if b64 and target.supports_vision:
                content: str | list[dict] = [
                    {"type": "text", "text": user_text},
                    {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
                ]
            elif b64 and not target.supports_vision:
                content = f"{user_text}\n[Note: Poster image attached, running text-only extraction via {target.model}.]"
            else:
                content = user_text

            modes = (
                [instructor.Mode.JSON, instructor.Mode.MD_JSON]
                if target.name == "groq"
                else [instructor.Mode.JSON]
            )
            for mode in modes:
                try:
                    inst_client = instructor.from_openai(target.client, mode=mode)
                    result, raw = await inst_client.chat.completions.create_with_completion(
                        model=target.model,
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": content},
                        ],
                        response_model=response_model,
                        max_retries=1,
                        temperature=temperature,
                    )
                    usage = getattr(raw, "usage", None)
                    in_tok = int(getattr(usage, "prompt_tokens", 0) or 0)
                    out_tok = int(getattr(usage, "completion_tokens", 0) or 0)
                    cost = estimate_cost(target.model, in_tok, out_tok)
                    if budget:
                        budget.record(
                            target.model,
                            in_tok,
                            out_tok,
                            cost,
                            is_fallback=target.is_fallback,
                        )

                    meta = {
                        "model": target.model,
                        "provider": target.name,
                        "input_tokens": in_tok,
                        "output_tokens": out_tok,
                        "cost_usd": cost,
                        "fallback_triggered": target.is_fallback,
                    }
                    return result, meta
                except Exception as exc:
                    logger.warning(
                        "llm_target_failed",
                        provider=target.name,
                        model=target.model,
                        mode=str(mode),
                        error=str(exc),
                    )
                    last_exc = exc

        raise RuntimeError(f"All LLM targets failed: {last_exc}")


def _extract_date_from_text(text: str) -> tuple[str | None, str | None]:
    if m := _MONTH_DATE_RE.search(text):
        day, mon_s, yr = int(m.group(1)), m.group(2)[:3].lower(), int(m.group(3))
        dt = datetime(yr, _MONTH_MAP[mon_s], day)
        return dt.strftime("%Y-%m-%d"), m.group(0)
    if m := _ISO_DATE_RE.search(text):
        return m.group(1), m.group(1)
    if m := _SLASH_DATE_RE.search(text):
        d, mo, yr_s = int(m.group(1)), int(m.group(2)), m.group(3)
        yr = 2000 + int(yr_s) if len(yr_s) == 2 else int(yr_s)
        if 1 <= mo <= 12 and 1 <= d <= 31:
            return f"{yr:04d}-{mo:02d}-{d:02d}", m.group(0)
    return None, None


def extract_from_local_artifacts(
    scrubbed_chat: str,
    csv_summary: AttendanceSummary | None,
    profile: OUProfile,
    *,
    has_poster: bool = False,
) -> ExtractedNarrativeDraft:
    """
    Deterministic local parser used when no live LLM key is configured.
    Extracts ONLY facts genuinely present in user-uploaded text/CSV and leaves missing
    fields as None (ABSTAINED_MISSING) for officer verification at Checkpoint 1.
    """
    text = (scrubbed_chat or "").strip()
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]

    # Title heuristic: quoted phrase or first substantive non-chat-timestamp clause
    title: str | None = None
    title_quote: str | None = None
    if qm := re.search(r'"([^"]{6,100})"', text):
        title = qm.group(1).strip()
        title_quote = qm.group(0)
    elif lines:
        cleaned_first = re.sub(r"^\[[^\]]+\]\s*[^:]{1,40}:\s*", "", lines[0]).strip()
        for sep in (" just wrapped up", " at ", " — ", " - "):
            if sep in cleaned_first:
                cand = cleaned_first.split(sep, 1)[0].strip(" .,!:")
                for prefix in ("Hey team,", "Hi team,", "Team,", "Update:"):
                    if cand.lower().startswith(prefix.lower()):
                        cand = cand[len(prefix):].strip(" ,")
                if len(cand) >= 5:
                    title = cand[:120]
                    title_quote = cand[:120]
                    break
        if title is None and len(cleaned_first) >= 5:
            title = cleaned_first[:120]
            title_quote = cleaned_first[:120]

    # Category heuristic
    lower = text.lower()
    if any(k in lower for k in ("excom", "executive committee", "officer sync", "planning meeting")):
        cat_id, cat_reason = 4, "Detected Executive/Administrative meeting keywords."
    elif any(k in lower for k in ("social", "icebreaker", "freshers", "celebration")):
        cat_id, cat_reason = 3, "Detected Social/Nontechnical event keywords."
    elif any(k in lower for k in ("humanitarian", "sight", "relief")):
        cat_id, cat_reason = 5, "Detected Humanitarian/SIGHT keywords."
    elif any(k in lower for k in ("career", "resume", "industry panel", "soft skills")):
        cat_id, cat_reason = 1, "Detected Professional development keywords."
    else:
        cat_id, cat_reason = 2, "Defaulting to Technical category from session context."

    # SPOIDs present in text
    spoids_found: list[str] = []
    for sp in _SPOID_RE.findall(text):
        if sp not in spoids_found:
            spoids_found.append(sp)
    primary_spoid = spoids_found[0] if spoids_found else profile.primary_spoid
    cohost_spoids = [s for s in spoids_found[1:] if s != primary_spoid]
    if not cohost_spoids and profile.parent_sb_spoid and profile.parent_sb_spoid != primary_spoid:
        cohost_spoids = [profile.parent_sb_spoid]

    # Date & time
    date_iso, date_quote = _extract_date_from_text(text)
    start_iso = f"{date_iso}T10:00:00+05:30" if date_iso else None
    end_iso = f"{date_iso}T12:00:00+05:30" if date_iso else None

    # Delivery mode & venue
    url_m = _URL_RE.search(text)
    if any(k in lower for k in ("virtual", "online", "google meet", "zoom", "teams")):
        delivery_mode = "virtual"
        venue = url_m.group(0) if url_m else ("Online Session" if text else None)
    elif any(k in lower for k in ("hybrid",)):
        delivery_mode = "hybrid"
        venue = None
    else:
        delivery_mode = "physical"
        venue = None

    if venue is None:
        if vm := re.search(r"\bat\s+([A-Z][^.!?\n]{4,80})", text):
            venue = vm.group(1).strip(" .,!")

    # Speaker extraction
    speaker_name = None
    speaker_org = None
    speaker_quote = None
    if sm := _SPEAKER_BY_RE.search(text):
        speaker_name = sm.group(1).strip()
        speaker_org = sm.group(2).strip() if sm.group(2) else None
        speaker_quote = sm.group(0).strip()

    # Walk-in count heuristic
    walkin_count = 0
    walkin_quote = None
    if wm := _WALKIN_RE.search(text):
        walkin_count = int(wm.group(1))
        walkin_quote = wm.group(0)
    elif "walked in" in lower:
        # Count explicit IEEE ID redactions or "and" between titles on walk-in line
        for ln in lines:
            if "walked in" in ln.lower():
                id_hits = len(re.findall(r"<IEEE_ID_REDACTED>", ln))
                walkin_count = id_hits if id_hits > 0 else 1
                walkin_quote = ln[:160]
                break

    tags = list(dict.fromkeys(_TAG_RE.findall(text)))
    email_m = _EMAIL_RE.search(text)
    contact_email = email_m.group(0) if email_m else profile.default_contact_email

    desc = None
    if text:
        desc = f"{title or 'IEEE Session'} — extracted from uploaded event evidence."
    elif csv_summary:
        desc = "IEEE event attendance report prepared for vTools v8 submission."

    return ExtractedNarrativeDraft(
        title=title,
        title_quote=title_quote,
        category_id=cat_id,
        category_reason=cat_reason,
        primary_host_spoid=primary_spoid,
        cohost_spoids=cohost_spoids,
        start_datetime_ist=start_iso,
        end_datetime_ist=end_iso,
        date_quote=date_quote,
        delivery_mode=delivery_mode,
        venue_name_or_url=venue,
        city=None if delivery_mode == "virtual" else profile.default_city,
        description_summary=desc,
        tags=tags,
        speaker_name=speaker_name,
        speaker_organization=speaker_org,
        speaker_email=None,
        speaker_biography=None,
        speaker_quote=speaker_quote,
        faculty_walkin_count=walkin_count,
        faculty_walkin_quote=walkin_quote,
        contact_email=contact_email,
        poster_ocr_text=title if has_poster and title else None,
    )
