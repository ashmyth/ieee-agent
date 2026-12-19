"""Configurable IEEE MGA Policy Packs for Student Branches, Chapters, and Sections."""

from typing import Literal

from pydantic import BaseModel, Field


class OUProfile(BaseModel):
    mode: Literal["SB_AND_SBC", "SECTION_CHAPTER", "SECTION"]
    unit_name: str
    primary_spoid: str
    parent_sb_spoid: str | None = None
    section_spoid: str = "R00145"
    region_spoid: str = "R0"
    society_spoid: str | None = None
    sb_members: int = 68
    sbc_members: int = 28
    chapter_members: int = 120
    officers_reported: bool = True
    sbc_officers_reported: bool = True
    annual_plan_submitted: bool = False
    nextgen_financial_submitted_date: str | None = None  # YYYY-MM-DD
    blackout_windows: list[tuple[str, str, str]] = Field(
        default_factory=lambda: [("2026-12-15", "2026-12-23", "University Semester Exams")]
    )


DEFAULT_OU_PRESETS: dict[str, OUProfile] = {
    "mec_sb_cs": OUProfile(
        mode="SB_AND_SBC",
        unit_name="IEEE SB MEC (STB35681) + IEEE CS SBC MEC (SBC35681)",
        primary_spoid="SBC35681",
        parent_sb_spoid="STB35681",
        society_spoid="C016",
        sb_members=68,
        sbc_members=28,
        officers_reported=True,
        sbc_officers_reported=True,
        annual_plan_submitted=False,
    ),
    "cs_kerala_chapter": OUProfile(
        mode="SECTION_CHAPTER",
        unit_name="IEEE Computer Society Kerala Chapter (CH10014)",
        primary_spoid="CH10014",
        society_spoid="C016",
        chapter_members=1850,
        officers_reported=True,
    ),
    "kerala_section": OUProfile(
        mode="SECTION",
        unit_name="IEEE Kerala Section (R00145)",
        primary_spoid="R00145",
        chapter_members=14273,
        officers_reported=True,
        nextgen_financial_submitted_date=None,
    ),
}
