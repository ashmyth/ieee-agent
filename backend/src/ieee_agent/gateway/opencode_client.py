"""OpenCode CLI structured LLM adapter supporting text and multimodal (-f) extraction."""

from __future__ import annotations

import asyncio
import json
import os
import shutil
import tempfile
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any, TypeVar

import structlog
from pydantic import BaseModel, ValidationError

if TYPE_CHECKING:
    from ..config import Settings

logger = structlog.get_logger(__name__)

T = TypeVar("T", bound=BaseModel)


def find_opencode_executable() -> str | None:
    """Locate the native OpenCode CLI binary (resolving npm's opencode.cmd -> opencode.exe on Windows)."""
    for candidate in ("opencode.exe", "opencode.cmd", "opencode"):
        resolved = shutil.which(candidate)
        if not resolved or resolved.lower().endswith(".ps1"):
            continue
        if resolved.lower().endswith(".cmd"):
            native_exe = Path(resolved).parent / "node_modules" / "@opencode" / "cli" / "bin" / "opencode.exe"
            if native_exe.exists():
                return str(native_exe)
        return resolved
    return None


def is_opencode_available(settings: Settings) -> bool:
    """Return True if OpenCode provider is enabled and either a server URL or CLI binary exists."""
    if not getattr(settings, "enable_opencode_provider", False):
        return False
    server_url = (getattr(settings, "opencode_server_url", "") or "").strip()
    return bool(server_url or find_opencode_executable())


def _extract_json_object(raw_text: str) -> str:
    """Extract the first valid JSON object from model output, stripping markdown fences if present."""
    text = raw_text.strip()
    if not text:
        raise ValueError("OpenCode returned empty text output.")

    # Strip ```json ... ``` or ``` ... ``` fences
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()

    try:
        json.loads(text)
        return text
    except json.JSONDecodeError:
        pass

    start = text.find("{")
    if start == -1:
        raise ValueError(f"No JSON object found in OpenCode output: {text[:240]}")

    depth = 0
    in_string = False
    escape = False
    for idx in range(start, len(text)):
        ch = text[idx]
        if in_string:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
        else:
            if ch == '"':
                in_string = True
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    candidate = text[start : idx + 1]
                    json.loads(candidate)
                    return candidate

    raise ValueError(f"Unterminated JSON object in OpenCode output: {text[:240]}")


def _build_structured_prompt(
    response_model: type[T],
    system_prompt: str,
    user_text: str,
    validation_feedback: str | None = None,
) -> str:
    schema_json = json.dumps(response_model.model_json_schema(), separators=(",", ":"))
    parts = [
        "[SYSTEM INSTRUCTIONS]",
        system_prompt.strip(),
        "",
        "[STRICT EXECUTION & SCHEMA RULES]",
        "- You are running inside a non-interactive extraction gateway (CaMeL tools=[]).",
        "- Do NOT invoke any tools, file readers, shell commands, or web calls.",
        "- Return ONLY a single valid raw JSON object matching the JSON Schema below (no markdown fences, no commentary).",
        "",
        "[JSON SCHEMA]",
        schema_json,
        "",
        "[USER INPUT]",
        user_text.strip(),
    ]
    if validation_feedback:
        parts.extend(
            [
                "",
                "[PREVIOUS OUTPUT FAILED PYDANTIC VALIDATION — FIX THESE ERRORS]",
                validation_feedback,
            ]
        )
    return "\n".join(parts)


async def _run_opencode_cli(
    *,
    executable: str,
    model: str,
    prompt: str,
    image_bytes: bytes | None,
    server_url: str,
    timeout_sec: float,
) -> tuple[str, int, int, float]:
    """Run `opencode run --format json --archived` in an isolated temp dir and parse NDJSON events."""
    with tempfile.TemporaryDirectory(prefix="ieee_opencode_") as tmp_dir:
        tmp_root = Path(tmp_dir)

        args = [executable, "run", "--format", "json", "--archived"]
        if server_url.strip():
            args.extend(["--server", server_url.strip()])
        else:
            args.append("--standalone")
        args.extend(["-m", model])

        if image_bytes:
            img_path = tmp_root / "evidence_poster.png"
            img_path.write_bytes(image_bytes)
            args.extend(["-f", str(img_path)])

        use_prompt_file = executable.lower().endswith(".cmd") and len(prompt) > 6000
        if use_prompt_file:
            prompt_path = tmp_root / "request_prompt.txt"
            prompt_path.write_text(prompt, encoding="utf-8")
            args.extend(["-f", str(prompt_path)])
            args.append(
                "Read request_prompt.txt"
                + (" and inspect evidence_poster.png." if image_bytes else ".")
                + " Output ONLY the exact raw JSON object requested."
            )
        else:
            args.append(prompt)

        env = os.environ.copy()
        env.setdefault("OPENCODE_CONFIG_CONTENT", '{"mcp":{}}')

        proc = await asyncio.create_subprocess_exec(
            *args,
            cwd=tmp_dir,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=env,
        )

        try:
            stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=timeout_sec)
        except asyncio.TimeoutError as exc:
            try:
                proc.kill()
                await proc.wait()
            except ProcessLookupError:
                pass
            raise TimeoutError(f"OpenCode CLI timed out after {timeout_sec}s on model {model}") from exc

    stdout_text = stdout_b.decode("utf-8", errors="replace")
    stderr_text = stderr_b.decode("utf-8", errors="replace")

    text_chunks: list[str] = []
    in_tok = 0
    out_tok = 0
    total_cost = 0.0
    errors: list[str] = []

    for line in stdout_text.splitlines():
        stripped = line.strip()
        if not stripped.startswith("{"):
            continue
        try:
            evt = json.loads(stripped)
        except json.JSONDecodeError:
            continue

        evt_type = evt.get("type")
        if evt_type == "text":
            part = evt.get("part") or {}
            txt = part.get("text")
            if isinstance(txt, str):
                text_chunks.append(txt)
        elif evt_type == "step_finish":
            part = evt.get("part") or {}
            tokens = part.get("tokens") or {}
            in_tok += int(tokens.get("input", 0) or 0)
            out_tok += int(tokens.get("output", 0) or 0)
            total_cost += float(part.get("cost", 0.0) or 0.0)
        elif evt_type == "error":
            err = evt.get("error") or {}
            msg = err.get("message") or json.dumps(err)
            errors.append(str(msg))

    if errors:
        raise RuntimeError(f"OpenCode error ({model}): {'; '.join(errors)}")
    if proc.returncode != 0:
        raise RuntimeError(
            f"OpenCode exited with code {proc.returncode} ({model}): {(stderr_text or stdout_text)[:400]}"
        )

    combined = "".join(text_chunks).strip()
    if not combined:
        raise RuntimeError(f"OpenCode produced no text event ({model}). stderr={stderr_text[:300]}")
    return combined, in_tok, out_tok, total_cost


async def invoke_opencode_structured(
    *,
    response_model: type[T],
    system_prompt: str,
    user_text: str,
    model: str,
    image_bytes: bytes | None = None,
    timeout_sec: float = 45.0,
    server_url: str = "",
    is_fallback: bool = False,
    max_retries: int = 1,
) -> tuple[T, dict[str, Any]]:
    """Invoke OpenCode CLI and validate its JSON response against a Pydantic `response_model`."""
    executable = find_opencode_executable()
    if not executable:
        raise RuntimeError("OpenCode CLI binary not found on PATH.")

    started = time.perf_counter()
    validation_feedback: str | None = None
    total_raw_in = 0
    total_out = 0
    total_cost = 0.0

    for attempt in range(max_retries + 1):
        prompt = _build_structured_prompt(
            response_model=response_model,
            system_prompt=system_prompt,
            user_text=user_text,
            validation_feedback=validation_feedback,
        )
        raw_text, in_tok, out_tok, cost = await _run_opencode_cli(
            executable=executable,
            model=model,
            prompt=prompt,
            image_bytes=image_bytes,
            server_url=server_url,
            timeout_sec=timeout_sec,
        )
        total_raw_in += in_tok
        total_out += out_tok
        total_cost += cost

        try:
            json_str = _extract_json_object(raw_text)
            parsed = response_model.model_validate_json(json_str)
            latency_ms = int((time.perf_counter() - started) * 1000)
            payload_tokens = max(len(system_prompt + user_text) // 4, 250) + (800 if image_bytes else 0)
            return parsed, {
                "provider": "opencode",
                "model": model,
                "fallback_triggered": is_fallback,
                "input_tokens": payload_tokens,
                "harness_input_tokens": total_raw_in,
                "output_tokens": total_out or max(len(json_str) // 4, 50),
                "cost_usd": round(total_cost, 6),
                "latency_ms": latency_ms,
            }
        except (ValidationError, ValueError, json.JSONDecodeError) as exc:
            validation_feedback = str(exc)[:600]
            logger.warning(
                "opencode_structured_validation_retry",
                model=model,
                attempt=attempt + 1,
                error=validation_feedback,
            )
            if attempt >= max_retries:
                raise RuntimeError(f"OpenCode output failed {response_model.__name__} validation: {exc}") from exc

    raise RuntimeError("OpenCode structured invocation exhausted retries.")
