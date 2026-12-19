"""Zero-PII-to-LLM local attendance CSV aggregator & Microsoft Presidio text vault."""

import csv
import hashlib
import hmac
import io
import re
import secrets
from collections.abc import Iterable

import filetype

from ..schemas.artifacts import AttendanceSummary
from .injection_guard import PromptInjectionGuard

try:  # Optional heavy NLP stack (local); serverless uses pure-Python scrubber below
    from presidio_analyzer import AnalyzerEngine, Pattern, PatternRecognizer
    from presidio_analyzer.nlp_engine import NlpEngineProvider
    from presidio_anonymizer import AnonymizerEngine
    from presidio_anonymizer.entities import OperatorConfig

    _HAS_PRESIDIO = True
except ImportError:  # pragma: no cover - exercised in slim serverless builds
    _HAS_PRESIDIO = False

_BAD_IEEE_IDS = {"00000000", "11111111", "12345678", "99999999", "87654321"}
_TRUTHY = {"yes", "y", "true", "1", "checked", "present", "attended"}
_FALSY = {"no", "n", "false", "0", "absent", "no-show", "cancelled"}

_RE_URL = re.compile(r"https?://\S+")
_RE_EMAIL = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_RE_PHONE = re.compile(r"(?:\+91[\-\s]?)?[6-9]\d{4}[\-\s]?\d{5}\b")
_RE_IEEE_EXPLICIT = re.compile(r"(?i)\bieee[\s#:\-]*(?:sm|m|gsm|id)?[\s#:\-]*\d{8}\b")
_RE_IEEE_8DIGIT = re.compile(r"#?\b[1-9]\d{7}\b")
_RE_SECRET = re.compile(r"(?:AIza[0-9A-Za-z_\-]{35}|gsk_[0-9A-Za-z]{20,}|(?:ghp|github_pat)_[0-9A-Za-z_]{20,})")
_RE_CHAT_SENDER = re.compile(r"(\]\s+)([A-Z][a-z]+(?:\s+[A-Z][a-zA-Z.]*)?(?:\s*\([^)]*\))?)(\s*:)")
_RE_HONORIFIC_NAME = re.compile(r"\b(?:Dr|Prof|Mr|Ms|Mrs|Er)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-zA-Z.]*){0,2}")


def _clean_ieee_id(raw: str | None) -> tuple[str | None, str | None]:
    """Normalize 8-digit IEEE member ID; return (valid_8digit_id, invalid_flagged)."""
    if not raw or not raw.strip():
        return None, None
    digits = re.sub(r"[\s\-_#]", "", raw.strip())
    if not digits or digits.lower() in {"na", "n/a", "none", "nil", "-"}:
        return None, None
    if re.fullmatch(r"\d{8}", digits) and digits not in _BAD_IEEE_IDS:
        return digits, None
    return None, raw.strip()


def process_attendance_csv_locally(
    raw_csv_bytes: bytes,
    max_bytes: int = 5 * 1024 * 1024,
    include_anonymized_feedback: bool = False,
    injection_guard: PromptInjectionGuard | None = None,
) -> AttendanceSummary:
    """
    Parse, validate, deduplicate, and count attendance 100% locally in Python.
    Zero attendee PII rows ever leave this function or enter any LLM prompt.
    """
    if len(raw_csv_bytes) > max_bytes:
        raise ValueError(f"CSV exceeds max allowed size ({max_bytes} bytes).")
    if b"\x00" in raw_csv_bytes:
        raise ValueError("Null bytes detected in CSV upload.")
    kind = filetype.guess(raw_csv_bytes[:4096])
    if kind is not None:
        raise ValueError(f"Rejected binary file disguised as CSV (detected {kind.mime}).")

    try:
        text = raw_csv_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("CSV must be valid UTF-8 text.") from exc

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValueError("CSV header row is missing.")

    headers = {h.strip().lower(): h for h in reader.fieldnames if h}
    email_col = next((headers[k] for k in headers if "email" in k), None)
    ieee_col = next(
        (headers[k] for k in headers if "ieee" in k and ("id" in k or "number" in k or "member" in k)),
        None,
    )
    cs_col = next((headers[k] for k in headers if "cs member" in k or "society" in k), None)
    checkin_col = next((headers[k] for k in headers if "checked" in k or "status" in k or "attended" in k), None)
    join_col = next((headers[k] for k in headers if "joining" in k or "interested" in k), None)
    feedback_col = next((headers[k] for k in headers if "feedback" in k or "comment" in k), None)

    ephemeral_salt = secrets.token_bytes(32)
    seen_hashes: set[str] = set()
    guard = injection_guard or PromptInjectionGuard()
    vault = PresidioTextVault() if include_anonymized_feedback else None

    total_raw = 0
    dupes = 0
    absentees = 0
    ieee_count = 0
    cs_count = 0
    guest_count = 0
    interested_count = 0
    invalid_ids: list[str] = []
    quarantined_rows = 0
    feedback_snippets: list[str] = []

    for row in reader:
        total_raw += 1

        # Quarantine prompt-injection attempts inside ANY cell in the row
        row_quarantined = False
        for cell_val in row.values():
            if cell_val and guard.scan(str(cell_val)).quarantined:
                row_quarantined = True
                break
        if row_quarantined:
            quarantined_rows += 1
            continue

        # Filter registered no-shows
        if checkin_col:
            status_val = (row.get(checkin_col) or "").strip().lower()
            if status_val in _FALSY:
                absentees += 1
                continue

        # Ephemeral HMAC-SHA256 email deduplication (never persists raw email)
        if email_col:
            raw_email = (row.get(email_col) or "").strip().lower()
            if raw_email:
                digest = hmac.new(ephemeral_salt, raw_email.encode("utf-8"), hashlib.sha256).hexdigest()
                if digest in seen_hashes:
                    dupes += 1
                    continue
                seen_hashes.add(digest)

        raw_id = row.get(ieee_col) if ieee_col else None
        valid_id, bad_id = _clean_ieee_id(raw_id)
        if bad_id:
            invalid_ids.append(bad_id)

        if valid_id:
            ieee_count += 1
            if cs_col and (row.get(cs_col) or "").strip().lower() in _TRUTHY:
                cs_count += 1
        else:
            guest_count += 1
            if join_col and (row.get(join_col) or "").strip().lower() in _TRUTHY:
                interested_count += 1

        fb_raw = (row.get(feedback_col) or "").strip() if feedback_col else ""
        if include_anonymized_feedback and fb_raw and len(feedback_snippets) < 10 and vault is not None:
            scrubbed_fb, _ = vault.scrub(fb_raw[:280])
            feedback_snippets.append(scrubbed_fb)

    return AttendanceSummary(
        total_raw_rows=total_raw,
        total_unique_checked_in=ieee_count + guest_count,
        ieee_member_count=ieee_count,
        cs_member_count=cs_count,
        guest_count=guest_count,
        interested_in_joining_count=interested_count,
        duplicate_rows_removed=dupes,
        absentees_filtered=absentees,
        invalid_member_ids_flagged=invalid_ids,
        quarantined_injection_rows=quarantined_rows,
        csv_sha256_digest=hashlib.sha256(raw_csv_bytes).hexdigest(),
        sanitized_feedback_snippets=feedback_snippets,
    )


class PresidioTextVault:
    """Scrubs PII & accidentally pasted API keys from free text before LLM egress."""

    def __init__(self) -> None:
        self.analyzer = None
        self.anonymizer = None
        if not _HAS_PRESIDIO:
            return

        try:
            provider = NlpEngineProvider(
                nlp_configuration={
                    "nlp_engine_name": "spacy",
                    "models": [{"lang_code": "en", "model_name": "en_core_web_sm"}],
                }
            )
            nlp_engine = provider.create_engine()
        except Exception:
            nlp_engine = None

        self.analyzer = AnalyzerEngine(nlp_engine=nlp_engine, supported_languages=["en"])
        self.anonymizer = AnonymizerEngine()

        ieee_id_recognizer = PatternRecognizer(
            supported_entity="IEEE_MEMBER_ID",
            patterns=[
                Pattern(
                    name="ieee_id_explicit",
                    regex=r"(?i)\bieee[\s#:\-]*(?:sm|m|gsm|id)?[\s#:\-]*\d{8}\b",
                    score=0.9,
                ),
                Pattern(name="ieee_id_8digit", regex=r"#?\b[1-9]\d{7}\b", score=0.65),
            ],
            context=["ieee", "member", "membership", "id", "sm", "gsm"],
        )
        in_phone_recognizer = PatternRecognizer(
            supported_entity="PHONE_NUMBER",
            patterns=[
                Pattern(
                    name="india_mobile",
                    regex=r"(?:\+91[\-\s]?)?[6-9]\d{4}[\-\s]?\d{5}\b",
                    score=0.85,
                )
            ],
        )
        secret_recognizer = PatternRecognizer(
            supported_entity="API_SECRET_TOKEN",
            patterns=[
                Pattern(name="google_key", regex=r"AIza[0-9A-Za-z_\-]{35}", score=0.98),
                Pattern(name="groq_key", regex=r"gsk_[0-9A-Za-z]{20,}", score=0.98),
                Pattern(name="github_pat", regex=r"(?:ghp|github_pat)_[0-9A-Za-z_]{20,}", score=0.98),
            ],
        )

        self.analyzer.registry.add_recognizer(ieee_id_recognizer)
        self.analyzer.registry.add_recognizer(in_phone_recognizer)
        self.analyzer.registry.add_recognizer(secret_recognizer)

    @staticmethod
    def _expand_allowlist(speaker_allowlist: Iterable[str]) -> list[str]:
        expanded: list[str] = []
        for item in speaker_allowlist:
            s = item.strip()
            if s:
                expanded.append(s)
                stripped = re.sub(
                    r"^(?:Dr\.?|Prof\.?|Mr\.?|Ms\.?|Mrs\.?|Er\.?)\s+", "", s, flags=re.IGNORECASE
                )
                if stripped and stripped not in expanded:
                    expanded.append(stripped)
        return expanded

    def _scrub_regex_fallback(self, text: str, expanded_allowlist: list[str]) -> tuple[str, dict[str, int]]:
        counts: dict[str, int] = {}
        allow_lower = {a.lower() for a in expanded_allowlist}

        # Preserve http/https URLs (e.g. Zoom/Meet meeting IDs) from numeric phone/IEEE redaction
        preserved_urls: list[str] = []

        def _stash_url(m: re.Match[str]) -> str:
            idx = len(preserved_urls)
            preserved_urls.append(m.group(0))
            return f"__URL_STASH_{idx}__"

        def _bump(entity: str) -> None:
            counts[entity] = counts.get(entity, 0) + 1

        out = _RE_URL.sub(_stash_url, text)
        out, n_sec = _RE_SECRET.subn("<SECRET_REDACTED>", out)
        if n_sec:
            counts["API_SECRET_TOKEN"] = n_sec

        out, n_email = _RE_EMAIL.subn("<EMAIL_REDACTED>", out)
        if n_email:
            counts["EMAIL_ADDRESS"] = n_email

        out, n_phone = _RE_PHONE.subn("<PHONE_REDACTED>", out)
        if n_phone:
            counts["PHONE_NUMBER"] = n_phone

        def _repl_ieee(m: re.Match[str]) -> str:
            _bump("IEEE_MEMBER_ID")
            return "<IEEE_ID_REDACTED>"

        out = _RE_IEEE_EXPLICIT.sub(_repl_ieee, out)
        out = _RE_IEEE_8DIGIT.sub(_repl_ieee, out)

        def _repl_sender(m: re.Match[str]) -> str:
            name = m.group(2)
            if any(a in name.lower() for a in allow_lower):
                return m.group(0)
            _bump("PERSON")
            return f"{m.group(1)}<PERSON_REDACTED>{m.group(3)}"

        out = _RE_CHAT_SENDER.sub(_repl_sender, out)

        def _repl_honorific(m: re.Match[str]) -> str:
            cand = m.group(0)
            if any(a in cand.lower() for a in allow_lower):
                return cand
            _bump("PERSON")
            return "<PERSON_REDACTED>"

        out = _RE_HONORIFIC_NAME.sub(_repl_honorific, out)
        for idx, url in enumerate(preserved_urls):
            out = out.replace(f"__URL_STASH_{idx}__", url)
        return out, counts

    def scrub(self, text: str, speaker_allowlist: Iterable[str] = ()) -> tuple[str, dict[str, int]]:
        if not text:
            return "", {}

        expanded_allowlist = self._expand_allowlist(speaker_allowlist)

        if self.analyzer is None or self.anonymizer is None:
            return self._scrub_regex_fallback(text, expanded_allowlist)

        results = self.analyzer.analyze(
            text=text,
            language="en",
            entities=[
                "PERSON",
                "EMAIL_ADDRESS",
                "PHONE_NUMBER",
                "IEEE_MEMBER_ID",
                "API_SECRET_TOKEN",
            ],
            allow_list=expanded_allowlist,
        )

        counts: dict[str, int] = {}
        for r in results:
            counts[r.entity_type] = counts.get(r.entity_type, 0) + 1

        operators = {
            "PERSON": OperatorConfig("replace", {"new_value": "<PERSON_REDACTED>"}),
            "EMAIL_ADDRESS": OperatorConfig("replace", {"new_value": "<EMAIL_REDACTED>"}),
            "PHONE_NUMBER": OperatorConfig("replace", {"new_value": "<PHONE_REDACTED>"}),
            "IEEE_MEMBER_ID": OperatorConfig("replace", {"new_value": "<IEEE_ID_REDACTED>"}),
            "API_SECRET_TOKEN": OperatorConfig("replace", {"new_value": "<SECRET_REDACTED>"}),
        }
        anonymized = self.anonymizer.anonymize(
            text=text,
            analyzer_results=results,
            operators=operators,
        )
        return anonymized.text, counts
