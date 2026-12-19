"""Deliverable exporters: vTools 5-tab copy-paste, v8 JSON, Annual Report Markdown & Catch-Up Kit."""

from typing import Any

from ..schemas.artifacts import VToolsEventReportDraft
from ..security.io_hardening import neutralize_csv_formula_cell, sanitize_html_output
from .rules_engine import ComplianceReport, PlannedCatchUpEvent


def build_vtools_export(draft: VToolsEventReportDraft) -> dict[str, Any]:
    """Build 1:1 vTools 5-tab copy-paste dictionary & v8 JSON payload (PII sanitized)."""
    speakers_out = []
    for sp in draft.speakers:
        speakers_out.append(
            {
                "full_name": neutralize_csv_formula_cell(sp.full_name.value),
                "organization": neutralize_csv_formula_cell(sp.organization.value),
                "email_private": sp.email.value,
                "biography_html": sanitize_html_output(f"<p>{sp.biography.value or ''}</p>"),
                "topic": sp.topic.value,
                "is_dlp_dvp": sp.is_dlp_dvp,
            }
        )

    return {
        "basic_info": {
            "title": neutralize_csv_formula_cell(draft.title.value),
            "category_id": draft.category_id.value,
            "subcategory_id": draft.subcategory_id.value,
            "primary_host_spoid": draft.primary_host_spoid.value,
            "cohost_spoids": draft.cohost_spoids.value or [],
            "contact_email": draft.contact_email.value,
            "tags": draft.tags.value or [],
        },
        "schedule_and_venue": {
            "start_datetime_ist": draft.start_datetime_ist.value,
            "end_datetime_ist": draft.end_datetime_ist.value,
            "delivery_mode": draft.delivery_mode.value,
            "venue_name_or_url": draft.venue_name_or_url.value,
            "city": draft.city.value,
            "country_id": 96,
            "state_id": 846,
        },
        "speakers": speakers_out,
        "attendance_report": {
            "ieee_attended": draft.ieee_members_attended.value or 0,
            "guests_attended": draft.guests_attended.value or 0,
            "total_attended": (draft.ieee_members_attended.value or 0) + (draft.guests_attended.value or 0),
            "pii_sanitized": True,
        },
        "description_html": sanitize_html_output(f"<p>{draft.description.value or ''}</p>"),
    }


def build_annual_report_markdown(
    compliance: ComplianceReport,
    draft: VToolsEventReportDraft | None = None,
    interested_non_members: int = 0,
) -> str:
    """Generate Section / Society Annual Report Markdown narrative."""
    lines = [
        f"# IEEE Annual Activity & Compliance Report — {compliance.unit_name}",
        "",
        f"- **Reporting Year:** {compliance.reporting_year}",
        f"- **Rebate Status:** `{compliance.rebate_status}` (**${compliance.unlocked_rebate_usd:.2f} / ${compliance.potential_rebate_usd:.2f} USD**)",
        f"- **Student Branch Activities Reported:** {compliance.sb_activities_reported}/{compliance.sb_activities_required}",
        f"- **Technical Meetings Reported (Cat 2):** {compliance.tech_meetings_reported}/{compliance.tech_meetings_required}",
        "",
    ]
    if draft:
        ieee_n = draft.ieee_members_attended.value or 0
        guest_n = draft.guests_attended.value or 0
        lines.extend(
            [
                "## Latest Verified Event Summary",
                f"- **Title:** {draft.title.value}",
                f"- **Date (IST):** {draft.start_datetime_ist.value} to {draft.end_datetime_ist.value}",
                f"- **Hosts:** {draft.primary_host_spoid.value} (Co-hosts: {', '.join(draft.cohost_spoids.value or [])})",
                f"- **Attendance:** {ieee_n} IEEE Members + {guest_n} Guests ({interested_non_members} prospective IEEE leads)",
                "",
                draft.description.value or "",
                "",
            ]
        )
    return "\n".join(lines)


def build_catchup_action_kit(event: PlannedCatchUpEvent, unit_name: str) -> dict[str, str]:
    """Generate ready-to-send Speaker Invite Email, WhatsApp Blurb & T-7 Checklist."""
    cohosts = ", ".join(event.cohost_spoids)
    return {
        "speaker_invite_email": (
            f"Subject: Speaker Invitation — {event.title} ({unit_name})\n\n"
            f"Dear Speaker,\n\nWe would be honored to host you for a 60-minute {event.delivery_mode} technical session "
            f"on '{event.title}' scheduled for {event.proposed_date}.\n"
            f"Co-hosted by {event.primary_host_spoid} & {cohosts}.\n\n"
            "Could you please share a 2-sentence bio and your preferred email for IEEE vTools reporting?\n\n"
            "Warm regards,\nIEEE Executive Committee"
        ),
        "whatsapp_promo": (
            f"*{event.title}*\n"
            f"Date: {event.proposed_date} | Mode: {event.delivery_mode.title()}\n"
            f"Hosted by: {event.primary_host_spoid} x {cohosts}\n"
            "Open to all IEEE Members & Guests! Register via the branch link."
        ),
        "checklist": (
            "T-5d: Schedule event on events.vtools.ieee.org & enable co-hosts\n"
            "T-3d: Collect Speaker Bio + Email (mandatory for vTools)\n"
            "T-1d: Circulate WhatsApp promo & Google Form (with 8-digit IEEE ID field)\n"
            "T+24h: Upload attendance CSV -> Run ieee-agent -> Submit vTools Attendance"
        ),
    }
