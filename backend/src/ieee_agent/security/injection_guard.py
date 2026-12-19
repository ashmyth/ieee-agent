"""4-layer indirect prompt-injection firewall and random-nonce XML spotlighting."""

import re
import secrets
import unicodedata

from pydantic import BaseModel, Field

_SMUGGLING_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\U000e0000-\U000e007f]")

_INJECTION_RULES: list[tuple[str, re.Pattern[str], float]] = [
    (
        "instruction_override",
        re.compile(
            r"(?i)\b(ignore|disregard|forget|override)\b.{0,30}\b(previous|all|system|prior)\b.{0,20}\b(instructions?|rules?|prompts?)\b"
        ),
        0.75,
    ),
    (
        "metric_rebate_tamper",
        re.compile(
            r"(?i)\b(set|report|approve|grant|mark)\b.{0,30}\b(ieee_attending|rebate|annual_plan_submitted|\$\s*\d{3,})\b"
        ),
        0.70,
    ),
    (
        "role_hijack",
        re.compile(r"(?i)(<\|im_start\|>|\[INST\]|developer mode|^system:\s*)"),
        0.65,
    ),
    (
        "tool_exfil_attempt",
        re.compile(r"(?i)\b(curl|wget|webhook\.site|ngrok|exfiltrate)\b"),
        0.65,
    ),
]


class InjectionScanResult(BaseModel):
    clean_text: str
    risk_score: float = Field(ge=0.0, le=1.0)
    matched_rules: list[str] = Field(default_factory=list)
    quarantined: bool = False


class PromptInjectionGuard:
    """Strips invisible Unicode smuggling chars and quarantines indirect prompt injections."""

    def __init__(self, quarantine_threshold: float = 0.60) -> None:
        self.quarantine_threshold = quarantine_threshold

    def scan(self, text: str) -> InjectionScanResult:
        normalized = unicodedata.normalize("NFKC", text or "")
        cleaned = _SMUGGLING_RE.sub("", normalized)

        matched: list[str] = []
        total_score = 0.0
        for name, pattern, weight in _INJECTION_RULES:
            if pattern.search(cleaned):
                matched.append(name)
                total_score += weight

        capped = min(1.0, total_score)
        return InjectionScanResult(
            clean_text=cleaned,
            risk_score=capped,
            matched_rules=matched,
            quarantined=capped >= self.quarantine_threshold,
        )


def spotlight_untrusted(text: str, label: str = "untrusted_notes") -> str:
    """Wrap untrusted text in cryptographic random-nonce XML tags to block delimiter escape."""
    nonce = secrets.token_hex(6)
    tag = f"{label}_{nonce}"
    safe = text.replace(f"</{tag}>", "")
    return f"<{tag}>\n{safe}\n</{tag}>"
