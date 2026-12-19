"""Pure-Python deterministic IEEE MGA §3.4 / §9.7 Compliance Engine, 7 Rule Traps & simulate_plan()."""

import re
from datetime import date, timedelta

from pydantic import BaseModel, Field

from ..schemas.evaluation import PlanSimulationProof
from .policy_packs import OUProfile

_PII_LEAK_RE = re.compile(
    r"([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?:\+91[\-\s]?)?[6-9]\d{4}[\-\s]?\d{5}|\b9\d{7}\b)"
)


class NormalizedVToolsEvent(BaseModel):
    event_id: str
    title: str
    category_id: int
    category_name: str
    primary_host_spoid: str
    cohost_spoids: list[str] = Field(default_factory=list)
    start_date: str  # YYYY-MM-DD
    end_date: str    # YYYY-MM-DD
    published: bool = True
    cancelled: bool = False
    is_reported: bool = False
    ieee_attending: int | None = None
    guests_attending: int | None = None
    description_html: str = ""
    virtual_info_html: str = ""
    link: str = ""

    def involves_spoid(self, spoid: str) -> bool:
        return self.primary_host_spoid == spoid or spoid in self.cohost_spoids


class RuleTrapAlert(BaseModel):
    trap_code: str
    severity: str  # CRITICAL | WARNING | INFO
    title: str
    detail: str
    event_id: str | None = None


class RebateComponent(BaseModel):
    label: str
    amount_usd: float
    color: str


class ComplianceReport(BaseModel):
    mode: str
    unit_name: str
    primary_spoid: str = ""
    parent_sb_spoid: str | None = None
    reporting_year: int
    days_to_dec31: int
    urgency: str
    sb_probation_safe: bool | None = None
    sb_activities_reported: int = 0
    sb_activities_required: int = 4
    tech_meetings_reported: int = 0
    tech_meetings_required: int = 2
    section_meetings_reported: int = 0
    section_meetings_required: int = 5
    potential_rebate_usd: float = 0.0
    unlocked_rebate_usd: float = 0.0
    rebate_breakdown: list[RebateComponent] = Field(default_factory=list)
    rebate_status: str = "AT_RISK"  # QUALIFIED | AT_RISK | INELIGIBLE
    deficits: dict[str, str] = Field(default_factory=dict)
    traps: list[RuleTrapAlert] = Field(default_factory=list)
    all_compliant: bool = False


class PlannedCatchUpEvent(BaseModel):
    title: str
    category_id: int
    primary_host_spoid: str
    cohost_spoids: list[str]
    proposed_date: str  # YYYY-MM-DD
    estimated_prep_days: int = 3
    delivery_mode: str = "virtual"
    joint_efficiency_tag: str = ""
    rationale: str = ""


def _category_name(cat_id: int) -> str:
    return {
        1: "Professional",
        2: "Technical",
        3: "Nontechnical",
        4: "Administrative",
        5: "Humanitarian",
        6: "Pre-U STEM Program",
    }.get(cat_id, "Other")


def _default_today(reporting_year: int) -> date:
    real_today = date.today()
    if real_today.year == reporting_year:
        return real_today
    return date(reporting_year, 12, 19)


def evaluate_compliance(
    profile: OUProfile,
    events: list[NormalizedVToolsEvent],
    reporting_year: int = 2026,
    today: date | None = None,
) -> ComplianceReport:
    today = today or _default_today(reporting_year)
    dec31 = date(reporting_year, 12, 31)
    days_left = max(0, (dec31 - today).days)
    urgency = "CRITICAL" if days_left <= 14 else ("ELEVATED" if days_left <= 45 else "NORMAL")

    year_events = [
        e for e in events
        if e.start_date.startswith(str(reporting_year)) and not e.cancelled
    ]

    traps: list[RuleTrapAlert] = []
    deficits: dict[str, str] = {}

    # Detect Trap 2 (Published on vTools, but attendance/report not submitted!)
    # and Trap 5 (Public vTools PII leak in description/virtual-info)
    for ev in year_events:
        if ev.published and not ev.is_reported and ev.start_date <= today.isoformat():
            traps.append(
                RuleTrapAlert(
                    trap_code="TRAP_PUBLISHED_NOT_REPORTED",
                    severity="CRITICAL",
                    title=f"Published Event #{ev.event_id} Has 0 MGA Credit (Unreported)",
                    detail=(
                        f"'{ev.title}' ({ev.start_date}) is published on vTools, but report_submitted and "
                        "ieee-attending are null. Submit attendance to unlock credit."
                    ),
                    event_id=ev.event_id,
                )
            )
        if _PII_LEAK_RE.search(ev.description_html) or _PII_LEAK_RE.search(ev.virtual_info_html):
            traps.append(
                RuleTrapAlert(
                    trap_code="TRAP_PUBLIC_VTOOLS_PII_LEAK",
                    severity="WARNING",
                    title=f"Public Listing #{ev.event_id} May Expose Contact PII",
                    detail="Phone numbers, emails, or member IDs detected in public vTools description/virtual-info.",
                    event_id=ev.event_id,
                )
            )

    if profile.mode == "SB_AND_SBC":
        sb_spoid = profile.parent_sb_spoid or profile.primary_spoid
        sbc_spoid = profile.primary_spoid

        sb_reported = [e for e in year_events if e.is_reported and e.involves_spoid(sb_spoid)]
        sbc_tech_reported = [
            e for e in year_events
            if e.is_reported and e.category_id == 2 and e.involves_spoid(sbc_spoid)
        ]

        # Trap 1: Admin/Social events don't count toward SBC Technical minimum
        non_tech_sbc = [
            e for e in year_events
            if e.is_reported and e.category_id in (3, 4) and e.involves_spoid(sb_spoid)
        ]
        if non_tech_sbc and len(sbc_tech_reported) < 2:
            traps.append(
                RuleTrapAlert(
                    trap_code="TRAP_ADMIN_NOT_TECHNICAL",
                    severity="WARNING",
                    title="ExCom / Social Events Don't Count Toward CS Chapter Technical Minimum",
                    detail=(
                        f"{len(non_tech_sbc)} Administrative/Social event(s) count toward SB totals, "
                        f"but CS SBC ({sbc_spoid}) requires >= 2 Category 2 (Technical) meetings."
                    ),
                )
            )

        # Trap 4: Missing co-host attribution
        for ev in year_events:
            if ev.primary_host_spoid == sbc_spoid and sb_spoid not in ev.cohost_spoids:
                traps.append(
                    RuleTrapAlert(
                        trap_code="TRAP_MISSING_COHOST_ATTRIBUTION",
                        severity="WARNING",
                        title=f"Event #{ev.event_id} Missing Parent SB Co-Host ({sb_spoid})",
                        detail="Add parent SB as co-host so one event credits both SB and CS Chapter.",
                        event_id=ev.event_id,
                    )
                )

        # Exact MGA §3.4 Rebate Formula
        base_allot = 100.0 if profile.sb_members >= 50 else 50.0
        sb_member_rebate = 2.0 * profile.sb_members
        sbc_member_rebate = 1.0 * profile.sbc_members
        activity_rebate = sb_member_rebate + sbc_member_rebate
        potential_rebate = base_allot + activity_rebate
        rebate_breakdown = [
            RebateComponent(label=f"Base ${base_allot:.0f}", amount_usd=base_allot, color="#000000"),
            RebateComponent(
                label=f"SB ({profile.sb_members}×$2)",
                amount_usd=sb_member_rebate,
                color="#4da2ff",
            ),
            RebateComponent(
                label=f"SBC ({profile.sbc_members}×$1)",
                amount_usd=sbc_member_rebate,
                color="#ffd731",
            ),
        ]

        sb_probation_safe = profile.sb_members >= 10 and len(sb_reported) >= 3
        if not sb_probation_safe:
            deficits["SB_PROBATION"] = (
                f"SB needs >= 3 reported meetings (has {len(sb_reported)}) and >= 10 members to avoid MGA §9.7.J probation."
            )

        if len(sb_reported) < 4:
            deficits["SB_REBATE_ACTIVITIES"] = (
                f"SB has {len(sb_reported)}/4 reported activities required for ${activity_rebate:.2f} activity rebate."
            )

        if not profile.annual_plan_submitted:
            deficits["SB_ANNUAL_PLAN"] = (
                "Student Branch Annual Plan (sbr.vtools.ieee.org) not yet submitted/signed by Counselor (Feb 1 deadline)."
            )

        if not profile.officers_reported:
            deficits["SB_OFFICERS"] = "SB Officers not updated on officers.vtools.ieee.org."

        if len(sbc_tech_reported) < 2:
            deficits["SBC_TECH_MEETINGS"] = (
                f"CS SBC ({sbc_spoid}) has {len(sbc_tech_reported)}/2 required Category 2 (Technical) meetings."
            )

        unlocked = 0.0
        if profile.officers_reported and profile.annual_plan_submitted and profile.sb_members >= 10:
            unlocked += base_allot
            if len(sb_reported) >= 4:
                unlocked += activity_rebate

        all_ok = len(deficits) == 0
        return ComplianceReport(
            mode=profile.mode,
            unit_name=profile.unit_name,
            primary_spoid=profile.primary_spoid,
            parent_sb_spoid=profile.parent_sb_spoid,
            reporting_year=reporting_year,
            days_to_dec31=days_left,
            urgency=urgency,
            sb_probation_safe=sb_probation_safe,
            sb_activities_reported=len(sb_reported),
            sb_activities_required=4,
            tech_meetings_reported=len(sbc_tech_reported),
            tech_meetings_required=2,
            potential_rebate_usd=potential_rebate,
            unlocked_rebate_usd=unlocked,
            rebate_breakdown=rebate_breakdown,
            rebate_status="QUALIFIED" if unlocked >= potential_rebate else "AT_RISK",
            deficits=deficits,
            traps=traps,
            all_compliant=all_ok,
        )

    elif profile.mode == "SECTION_CHAPTER":
        tech_reported = [
            e for e in year_events
            if e.is_reported and e.category_id == 2 and e.involves_spoid(profile.primary_spoid)
        ]
        potential_rebate = 200.0
        if len(tech_reported) < 2:
            deficits["CHAPTER_TECH_MEETINGS"] = (
                f"Chapter ({profile.primary_spoid}) has {len(tech_reported)}/2 required Technical meetings."
            )
        if not profile.officers_reported:
            deficits["CHAPTER_OFFICERS"] = "Chapter officers missing on officers.vtools.ieee.org."

        unlocked = potential_rebate if not deficits and profile.chapter_members >= 10 else 0.0
        return ComplianceReport(
            mode=profile.mode,
            unit_name=profile.unit_name,
            primary_spoid=profile.primary_spoid,
            parent_sb_spoid=None,
            reporting_year=reporting_year,
            days_to_dec31=days_left,
            urgency=urgency,
            tech_meetings_reported=len(tech_reported),
            tech_meetings_required=2,
            potential_rebate_usd=potential_rebate,
            unlocked_rebate_usd=unlocked,
            rebate_breakdown=[
                RebateComponent(label="Chapter Rebate", amount_usd=200.0, color="#4da2ff"),
            ],
            rebate_status="QUALIFIED" if unlocked > 0 else "AT_RISK",
            deficits=deficits,
            traps=traps,
            all_compliant=len(deficits) == 0,
        )

    else:  # SECTION
        sec_reported = [
            e for e in year_events
            if e.is_reported and (e.involves_spoid(profile.primary_spoid) or e.primary_host_spoid != "")
        ]
        base_section_rebate = 5000.0
        potential_rebate = base_section_rebate
        if len(sec_reported) < 5:
            deficits["SECTION_MEETINGS"] = (
                f"Section ({profile.primary_spoid}) has {len(sec_reported)}/5 reported events required for Section rebate."
            )
        if not profile.nextgen_financial_submitted_date:
            deficits["NEXTGEN_FINANCIAL"] = (
                "NextGen Financial report pending (<= Feb 20 for +10% early bonus; > Mar 15 incurs -10% penalty)."
            )
        else:
            try:
                ng_date = date.fromisoformat(profile.nextgen_financial_submitted_date)
                feb20 = date(reporting_year + 1, 2, 20)
                mar15 = date(reporting_year + 1, 3, 15)
                if ng_date <= feb20:
                    potential_rebate = round(base_section_rebate * 1.10, 2)
                elif ng_date > mar15:
                    potential_rebate = round(base_section_rebate * 0.90, 2)
            except ValueError:
                deficits["NEXTGEN_FINANCIAL"] = "Invalid NextGen submission date format."

        unlocked = potential_rebate if not deficits else 0.0
        return ComplianceReport(
            mode=profile.mode,
            unit_name=profile.unit_name,
            primary_spoid=profile.primary_spoid,
            parent_sb_spoid=None,
            reporting_year=reporting_year,
            days_to_dec31=days_left,
            urgency=urgency,
            section_meetings_reported=len(sec_reported),
            section_meetings_required=5,
            potential_rebate_usd=potential_rebate,
            unlocked_rebate_usd=unlocked,
            rebate_breakdown=[
                RebateComponent(label="Section Base", amount_usd=base_section_rebate, color="#4da2ff"),
                RebateComponent(
                    label="NextGen +/-10%",
                    amount_usd=max(0.0, potential_rebate - base_section_rebate),
                    color="#55db9c",
                ),
            ],
            rebate_status="QUALIFIED" if not deficits else "AT_RISK",
            deficits=deficits,
            traps=traps,
            all_compliant=len(deficits) == 0,
        )


def simulate_plan(
    profile: OUProfile,
    existing_events: list[NormalizedVToolsEvent],
    proposed_events: list[PlannedCatchUpEvent],
    reporting_year: int = 2026,
    today: date | None = None,
    min_spacing_days: int = 1,
) -> PlanSimulationProof:
    """Closed-loop mathematical proof that proposed catch-up events clear all deficits without collisions."""
    today = today or _default_today(reporting_year)
    dec31 = date(reporting_year, 12, 31)

    blackout_collisions: list[str] = []
    deadline_violations: list[str] = []
    spacing_violations: list[str] = []
    sorted_dates: list[date] = []

    for idx, pev in enumerate(proposed_events):
        try:
            pdate = date.fromisoformat(pev.proposed_date)
        except ValueError:
            deadline_violations.append(
                f"Event #{idx+1} '{pev.title}' has invalid ISO date '{pev.proposed_date}'."
            )
            continue
        sorted_dates.append(pdate)
        if pdate > dec31 or pdate < today:
            deadline_violations.append(
                f"Event #{idx+1} '{pev.title}' ({pev.proposed_date}) is outside [{today}, {dec31}]."
            )
        if (pdate - today).days < pev.estimated_prep_days:
            deadline_violations.append(
                f"Event #{idx+1} '{pev.title}' needs {pev.estimated_prep_days}d prep, only {(pdate - today).days}d left."
            )
        for b_start, b_end, b_label in profile.blackout_windows:
            if date.fromisoformat(b_start) <= pdate <= date.fromisoformat(b_end):
                blackout_collisions.append(
                    f"Event #{idx+1} '{pev.title}' ({pev.proposed_date}) collides with {b_label} [{b_start}..{b_end}]."
                )

    sorted_dates.sort()
    for i in range(1, len(sorted_dates)):
        if (sorted_dates[i] - sorted_dates[i - 1]).days < min_spacing_days:
            spacing_violations.append(
                f"Proposed events on {sorted_dates[i-1]} and {sorted_dates[i]} violate {min_spacing_days}d spacing."
            )

    sim_events = list(existing_events)
    for idx, pev in enumerate(proposed_events):
        sim_events.append(
            NormalizedVToolsEvent(
                event_id=f"sim-{idx+1}",
                title=pev.title,
                category_id=pev.category_id,
                category_name=_category_name(pev.category_id),
                primary_host_spoid=pev.primary_host_spoid,
                cohost_spoids=pev.cohost_spoids,
                start_date=pev.proposed_date,
                end_date=pev.proposed_date,
                published=True,
                cancelled=False,
                is_reported=True,
                ieee_attending=20,
                guests_attending=10,
            )
        )

    projected = evaluate_compliance(profile, sim_events, reporting_year=reporting_year, today=today)
    event_deficits = {
        k: v for k, v in projected.deficits.items()
        if k in {"SB_PROBATION", "SB_REBATE_ACTIVITIES", "SBC_TECH_MEETINGS", "CHAPTER_TECH_MEETINGS", "SECTION_MEETINGS"}
    }

    all_cleared = (
        len(event_deficits) == 0
        and len(blackout_collisions) == 0
        and len(deadline_violations) == 0
        and len(spacing_violations) == 0
    )

    return PlanSimulationProof(
        all_deficits_cleared=all_cleared,
        blackout_collisions=blackout_collisions,
        deadline_violations=deadline_violations,
        spacing_violations=spacing_violations,
        projected_ou_compliance={
            profile.primary_spoid: {
                "sb_activities": f"{projected.sb_activities_reported}/{projected.sb_activities_required}",
                "tech_meetings": f"{projected.tech_meetings_reported}/{projected.tech_meetings_required}",
                "section_meetings": f"{projected.section_meetings_reported}/{projected.section_meetings_required}",
                "potential_rebate_usd": projected.potential_rebate_usd,
                "unlocked_rebate_usd": projected.unlocked_rebate_usd,
                "rebate_status": projected.rebate_status,
            }
        },
        residual_deficits=event_deficits,
    )


def _find_valid_dates(
    profile: OUProfile,
    *,
    reporting_year: int,
    today: date,
    min_prep_days: int = 3,
    count: int = 2,
) -> list[date]:
    """Find non-blackout dates between today + min_prep_days and Dec 31."""
    dec31 = date(reporting_year, 12, 31)
    cursor = today + timedelta(days=min_prep_days)
    blackouts = [(date.fromisoformat(s), date.fromisoformat(e)) for s, e, _ in profile.blackout_windows]
    valid: list[date] = []
    while cursor <= dec31 and len(valid) < count:
        if not any(s <= cursor <= e for s, e in blackouts):
            valid.append(cursor)
            cursor += timedelta(days=1)
        else:
            cursor += timedelta(days=1)
    return valid


def generate_catchup_options(
    profile: OUProfile,
    existing_events: list[NormalizedVToolsEvent],
    reporting_year: int = 2026,
    today: date | None = None,
) -> list[PlannedCatchUpEvent]:
    """Generate dynamic OU-aware, blackout-safe catch-up event blueprints sized to clear deficits."""
    today = today or _default_today(reporting_year)
    baseline = evaluate_compliance(profile, existing_events, reporting_year=reporting_year, today=today)

    if profile.mode == "SB_AND_SBC":
        needed_sb = max(0, baseline.sb_activities_required - baseline.sb_activities_reported)
        needed_tech = max(0, baseline.tech_meetings_required - baseline.tech_meetings_reported)
        count_needed = max(2, needed_sb, needed_tech)
    elif profile.mode == "SECTION_CHAPTER":
        needed_tech = max(0, baseline.tech_meetings_required - baseline.tech_meetings_reported)
        count_needed = max(2, needed_tech)
    else:
        needed_sec = max(0, baseline.section_meetings_required - baseline.section_meetings_reported)
        count_needed = max(2, needed_sec)

    valid_dates = _find_valid_dates(
        profile, reporting_year=reporting_year, today=today, min_prep_days=3, count=count_needed
    )
    fallback_date = date(reporting_year, 12, 31).isoformat()
    dates = [d.isoformat() for d in valid_dates] + [fallback_date] * max(0, count_needed - len(valid_dates))

    cohosts_primary = (
        [profile.parent_sb_spoid, "CH10014"]
        if profile.mode == "SB_AND_SBC" and profile.parent_sb_spoid
        else [profile.section_spoid]
    )
    cohosts_secondary = (
        [profile.parent_sb_spoid]
        if profile.mode == "SB_AND_SBC" and profile.parent_sb_spoid
        else [profile.section_spoid]
    )

    if profile.mode == "SECTION":
        templates = [
            ("IEEE Kerala Section Joint Distinguished Lecture: Agentic AI Systems", 2, "virtual", "Section + Chapter + SB 3x Joint Credit"),
            ("Section Chapter Chairs & Counselors Annual Compliance Clinic", 1, "virtual", "Section Professional + Officer Readiness"),
            ("Kerala Section Student Congress: Open Source & Cloud Native", 2, "virtual", "Section Technical Outreach"),
            ("Section Young Professionals & WIE Career Panel", 1, "virtual", "Section Professional Development"),
            ("Kerala Section Year-End Humanitarian Tech Showcase", 5, "virtual", "Section SIGHT Activity"),
        ]
        return [
            PlannedCatchUpEvent(
                title=templates[i % len(templates)][0],
                category_id=templates[i % len(templates)][1],
                primary_host_spoid=profile.primary_spoid,
                cohost_spoids=["CH10014", "SBC35681"],
                proposed_date=dates[i],
                estimated_prep_days=3,
                delivery_mode=templates[i % len(templates)][2],
                joint_efficiency_tag=templates[i % len(templates)][3],
                rationale=f"Scheduled {dates[i]} (post-exam blackout) for Section credit.",
            )
            for i in range(count_needed)
        ]

    if profile.mode == "SECTION_CHAPTER":
        return [
            PlannedCatchUpEvent(
                title="IEEE CS Kerala Chapter DVP Talk: Production Agentic AI",
                category_id=2,
                primary_host_spoid=profile.primary_spoid,
                cohost_spoids=["SBC35681", profile.section_spoid],
                proposed_date=dates[0],
                estimated_prep_days=3,
                delivery_mode="virtual",
                joint_efficiency_tag="Chapter + SBC + Section 3x Credit",
                rationale=f"Scheduled {dates[0]} (outside blackout windows) to satisfy Category 2 Technical minimum.",
            ),
            PlannedCatchUpEvent(
                title="Kerala CS Industry Roundtable & Student Branch Bridge",
                category_id=2,
                primary_host_spoid=profile.primary_spoid,
                cohost_spoids=[profile.section_spoid],
                proposed_date=dates[1],
                estimated_prep_days=4,
                delivery_mode="hybrid",
                joint_efficiency_tag="2x Chapter Technical + Membership Growth",
                rationale=f"Scheduled {dates[1]} with hybrid reach across Kerala Student Branches.",
            ),
        ]

    sb_templates = [
        ("1-Hour Virtual IEEE CS DVP Talk: GenAI in Industry", 2, cohosts_primary, "virtual", "3x Joint-Event Efficiency: Clears SB + CS SBC + Section Credit"),
        ("Campus Peer Hands-On Lab & IEEE Membership Drive", 2, cohosts_secondary, "hybrid", "2x Efficiency + Membership Growth"),
        ("Joint SB Technical Clinic: Git, CI/CD & Cloud Security", 2, cohosts_primary, "virtual", "Joint Technical Sprint"),
        ("Year-End ExCom Handover & Officer Readiness Sync", 4, cohosts_secondary, "virtual", "SB Governance & Annual Plan Sign-Off"),
    ]
    return [
        PlannedCatchUpEvent(
            title=sb_templates[i % len(sb_templates)][0],
            category_id=sb_templates[i % len(sb_templates)][1],
            primary_host_spoid=profile.primary_spoid,
            cohost_spoids=sb_templates[i % len(sb_templates)][2],
            proposed_date=dates[i],
            estimated_prep_days=3,
            delivery_mode=sb_templates[i % len(sb_templates)][3],
            joint_efficiency_tag=sb_templates[i % len(sb_templates)][4],
            rationale=f"Scheduled {dates[i]} (avoids exam blackout) with co-hosting credit.",
        )
        for i in range(count_needed)
    ]
