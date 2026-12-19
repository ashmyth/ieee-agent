"""3-Tier Resilient Live IEEE vTools v8 Client with write-through cache & offline Kerala snapshot."""

import json
from pathlib import Path
from typing import Literal

import structlog

from ..config import Settings
from ..security.io_hardening import SafeVToolsClient
from .rules_engine import NormalizedVToolsEvent

logger = structlog.get_logger(__name__)

VTOOLS_EVENTS_V8_URL = "https://events.vtools.ieee.org/RST/events/api/public/v8/events/list.json"

_CATEGORY_NAMES = {
    1: "Professional",
    2: "Technical",
    3: "Nontechnical",
    4: "Administrative",
    5: "Humanitarian",
    6: "Pre-U STEM Program",
}


def normalize_vtools_v8_payload(raw_json: dict) -> list[NormalizedVToolsEvent]:
    events: list[NormalizedVToolsEvent] = []
    for item in raw_json.get("data", []):
        attrs = item.get("attributes", {})
        rels = item.get("relationships", {})

        cat_id_raw = ((rels.get("category") or {}).get("data") or {}).get("id") or "2"
        cat_id = int(cat_id_raw)
        primary = attrs.get("primary-host") or {}
        cohosts = attrs.get("cohosts") or []
        ieee_att = attrs.get("ieee-attending")
        guests_att = attrs.get("guests-attending")
        report_submitted = primary.get("report_submitted")

        events.append(
            NormalizedVToolsEvent(
                event_id=str(attrs.get("id") or item.get("id")),
                title=attrs.get("title") or "Untitled IEEE Event",
                category_id=cat_id,
                category_name=_CATEGORY_NAMES.get(cat_id, "Other"),
                primary_host_spoid=primary.get("spoid", ""),
                cohost_spoids=[c.get("spoid", "") for c in cohosts if c.get("spoid")],
                start_date=str(attrs.get("start-time", ""))[:10],
                end_date=str(attrs.get("end-time", ""))[:10],
                published=bool(attrs.get("publish", True)),
                cancelled=bool(attrs.get("cancelled", False)),
                is_reported=(report_submitted is not None) or (ieee_att is not None),
                ieee_attending=ieee_att,
                guests_attending=guests_att,
                description_html=attrs.get("description") or "",
                virtual_info_html=attrs.get("virtual-info") or "",
                link=attrs.get("link") or f"https://events.vtools.ieee.org/m/{item.get('id')}",
            )
        )
    return events


class VToolsSyncService:
    """Fetches Kerala events from live vTools v8 API, falling back to cache or offline snapshot."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def fetch_events(
        self,
        *,
        force_offline: bool = False,
        event_ids: list[str] | None = None,
    ) -> tuple[list[NormalizedVToolsEvent], Literal["LIVE_V8", "DISK_CACHE", "OFFLINE_SNAPSHOT"]]:
        cache_path = self.settings.resolve_path(self.settings.vtools_cache_path)
        snapshot_path = self.settings.resolve_path(self.settings.vtools_snapshot_path)

        if not (force_offline or self.settings.vtools_offline_only):
            try:
                params = (
                    {"id": ",".join(event_ids)}
                    if event_ids
                    else {"id": "574673,576830,576969,602831,604102"}
                )
                raw = await SafeVToolsClient.get_json(VTOOLS_EVENTS_V8_URL, params=params, timeout=4.0)
                if raw.get("data"):
                    cache_path.parent.mkdir(parents=True, exist_ok=True)
                    cache_path.write_text(json.dumps(raw, indent=2), encoding="utf-8")
                    return normalize_vtools_v8_payload(raw), "LIVE_V8"
            except Exception as exc:  # network/parse failure -> degrade to cache/snapshot
                logger.warning("vtools_live_fetch_failed", error=str(exc))

        offline = force_offline or self.settings.vtools_offline_only
        if not offline and cache_path.exists():
            try:
                raw_cache = json.loads(cache_path.read_text(encoding="utf-8"))
                return normalize_vtools_v8_payload(raw_cache), "DISK_CACHE"
            except Exception as exc:
                logger.warning("vtools_cache_corrupt", error=str(exc))

        raw_snap = json.loads(Path(snapshot_path).read_text(encoding="utf-8"))
        return normalize_vtools_v8_payload(raw_snap), "OFFLINE_SNAPSHOT"
