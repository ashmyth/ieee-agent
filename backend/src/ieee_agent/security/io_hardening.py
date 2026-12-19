"""I/O hardening: magic-byte image checks, EXIF GPS stripping, CSV formula guard, nh3 XSS, SSRF lock."""

import io
import ipaddress
import socket
from urllib.parse import urlparse

import filetype
import httpx
import nh3
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 25_000_000

_ALLOWED_IMAGE_MIMES = {"image/jpeg", "image/png", "image/webp"}
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r", "\n", "|", "%")
_ALLOWED_HTML_TAGS = {"p", "b", "strong", "i", "em", "ul", "ol", "li", "br", "code", "h3", "h4"}


def sanitize_uploaded_image(raw_bytes: bytes, max_bytes: int = 10 * 1024 * 1024) -> bytes:
    """Validate image magic bytes, prevent decompression bombs, and strip 100% of EXIF/GPS metadata."""
    if len(raw_bytes) > max_bytes:
        raise ValueError(f"Image exceeds max allowed size ({max_bytes} bytes).")

    kind = filetype.guess(raw_bytes[:4096])
    if kind is None or kind.mime not in _ALLOWED_IMAGE_MIMES:
        detected = kind.mime if kind else "unknown"
        raise ValueError(f"Unsupported or spoofed image format: {detected}")

    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            probe.verify()
        with Image.open(io.BytesIO(raw_bytes)) as img:
            transposed = ImageOps.exif_transpose(img)
            if transposed.mode in ("RGBA", "LA") or (transposed.mode == "P" and "transparency" in transposed.info):
                rgba = transposed.convert("RGBA")
                bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
                bg.paste(rgba, mask=rgba.split()[3])
                rgb = bg.convert("RGB")
            else:
                rgb = transposed.convert("RGB")
            out = io.BytesIO()
            rgb.save(out, format="PNG", optimize=True)
            return out.getvalue()
    except Exception as exc:
        raise ValueError(f"Corrupt or unsafe image payload: {exc}") from exc


def neutralize_csv_formula_cell(value: str | float | None) -> str:
    """Prevent Excel/Sheets DDE/CSV formula injection on exported spreadsheets."""
    if value is None:
        return ""
    text = str(value)
    stripped = text.lstrip(" \t\r\n")
    if text.startswith(_FORMULA_PREFIXES) or stripped.startswith(_FORMULA_PREFIXES):
        return "'" + text
    return text


def sanitize_html_output(html_text: str) -> str:
    """Rust-backed Ammonia XSS sanitization restricting HTML to safe formatting tags."""
    if not html_text:
        return ""
    return nh3.clean(html_text, tags=_ALLOWED_HTML_TAGS, attributes={})


class SafeVToolsClient:
    """SSRF-hardened HTTPS client strictly allowlisting events.vtools.ieee.org."""

    ALLOWED_HOSTS: frozenset[str] = frozenset({"events.vtools.ieee.org"})

    @classmethod
    def validate_url(cls, url: str) -> str:
        parsed = urlparse(url)
        if parsed.scheme != "https":
            raise ValueError(f"Blocked non-HTTPS URL: {url}")
        if parsed.hostname not in cls.ALLOWED_HOSTS:
            raise ValueError(f"SSRF Guard blocked unauthorized host: {parsed.hostname}")
        if parsed.port not in (None, 443):
            raise ValueError(f"Blocked non-443 port: {parsed.port}")

        try:
            infos = socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise ValueError(f"DNS resolution failed for {parsed.hostname}: {exc}") from exc

        for info in infos:
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                raise ValueError(f"SSRF Guard blocked internal/private IP resolution: {ip}")
        return url

    @classmethod
    async def get_json(cls, url: str, params: dict[str, str] | None = None, timeout: float = 4.0) -> dict:
        safe_url = cls.validate_url(url)
        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
            trust_env=False,
        ) as client:
            resp = await client.get(
                safe_url,
                params=params,
                headers={"Accept": "application/json", "User-Agent": "ieee-agent/0.1"},
            )
            resp.raise_for_status()
            return resp.json()
