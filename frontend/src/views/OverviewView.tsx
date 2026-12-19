import { useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Coins,
  ExternalLink,
  GraduationCap,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import type {
  BaselineResponse,
  ComplianceReport,
  NavTab,
  NormalizedVToolsEvent,
  OUPreset,
} from '../types/ieee';
import { SlushRibbon } from '../components/SlushRibbon';
import { CheckSticker, CoinSticker, RocketSticker, ShieldSticker } from '../components/Stickers';

interface OverviewViewProps {
  selectedOu: OUPreset | null;
  baseline: BaselineResponse | null;
  projectedCompliance: ComplianceReport | null;
  loading: boolean;
  error: string | null;
  onNavigate: (tab: NavTab) => void;
  onFixUnreportedEvent: (ev: NormalizedVToolsEvent) => void;
  onSync: () => Promise<void>;
  syncing: boolean;
}

export function OverviewView({
  selectedOu,
  baseline,
  projectedCompliance,
  loading,
  error,
  onNavigate,
  onFixUnreportedEvent,
  onSync,
  syncing,
}: OverviewViewProps) {
  const [filter, setFilter] = useState<'all' | 'unreported' | 'reported'>('all');

  const compliance = projectedCompliance ?? baseline?.compliance ?? null;
  const events = baseline?.events ?? [];
  const traps = compliance?.traps ?? [];

  const visibleEvents = events.filter((e) => {
    if (filter === 'unreported') return !e.is_reported;
    if (filter === 'reported') return e.is_reported;
    return true;
  });

  const potentialUsd = compliance?.potential_rebate_usd ?? 0;
  const breakdown = compliance?.rebate_breakdown ?? [];
  const breakdownSum = breakdown.reduce((acc, b) => acc + b.amount_usd, 0) || 1;
  const deficitCount = Object.keys(compliance?.deficits ?? {}).length;

  const sbReported = compliance?.sb_activities_reported ?? 0;
  const sbRequired = compliance?.sb_activities_required ?? 4;
  const sbPct = Math.min(100, Math.round((sbReported / Math.max(1, sbRequired)) * 100));

  const techReported = compliance?.tech_meetings_reported ?? 0;
  const techRequired = compliance?.tech_meetings_required ?? 2;
  const techPct = Math.min(100, Math.round((techReported / Math.max(1, techRequired)) * 100));

  const secReported = compliance?.section_meetings_reported ?? 0;
  const secRequired = compliance?.section_meetings_required ?? 5;
  const secPct = Math.min(100, Math.round((secReported / Math.max(1, secRequired)) * 100));

  return (
    <div className="w-full flex flex-col">
      {/* BAND 1 — SKY WASH (#dceeff) Hero + Unit Health */}
      <section className="relative w-full bg-[#dceeff] border-b border-black overflow-hidden">
        <SlushRibbon
          variant="hero"
          className="absolute top-6 inset-x-0 w-full h-[180px] sm:h-[220px] opacity-95"
        />

        <div className="relative z-10 max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 space-y-10">
          <div className="relative flex flex-col items-start gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-white border border-black font-mono-tab text-[11px] font-bold uppercase tracking-[0.032em]">
                {selectedOu?.parent_sb_spoid ? `${selectedOu.parent_sb_spoid} + ` : ''}
                {selectedOu?.primary_spoid ?? 'LOADING...'}
              </span>
              <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#ffd731] border border-black font-ui text-[11px] font-bold uppercase tracking-[0.032em]">
                Dec 31 Cutoff · {compliance ? `${compliance.days_to_dec31}d Left` : '...'}
              </span>
              {baseline && (
                <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#55db9c] border border-black font-mono-tab text-[11px] font-bold uppercase tracking-[0.032em]">
                  Source: {baseline.vtools_source}
                </span>
              )}
            </div>

            <div className="relative w-full flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="font-display text-[72px] sm:text-[104px] lg:text-[136px] text-black tracking-[-0.02em] leading-[0.8] select-none">
                  OVERVIEW
                </h1>
                <div className="hidden sm:flex items-center gap-2 shrink-0">
                  <CoinSticker />
                  <CheckSticker />
                </div>
              </div>

              <div className="flex flex-col sm:items-end gap-2 max-w-[400px] shrink-0">
                <p className="font-ui text-[15px] sm:text-[16px] font-bold text-black leading-snug sm:text-right">
                  {selectedOu?.unit_name ?? 'Syncing IEEE Organizational Unit...'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('report')}
                    className="btn-slush-primary inline-flex items-center gap-2 px-5 py-2.5 text-[13px]"
                  >
                    <Camera className="w-4 h-4" strokeWidth={2.2} />
                    Report New Event
                  </button>
                  <button
                    type="button"
                    onClick={onSync}
                    disabled={syncing || loading}
                    className="btn-slush-outline inline-flex items-center gap-1.5 px-4 py-2.5 text-[12px]"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncing || loading ? 'animate-spin' : ''}`}
                      strokeWidth={2.4}
                    />
                    {syncing || loading ? 'Syncing' : 'Sync vTools'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-[20px] bg-[#fb4903] text-white border border-black p-4 font-ui text-[13px] font-bold">
              Failed to sync baseline from backend: {error}
            </div>
          )}

          {/* 3-Column Mode-Aware Unit Health Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Card 1: Rebate Status */}
            <article className="sticker-card p-6 flex flex-col justify-between gap-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-[16px] bg-[#ffd731] border border-black flex items-center justify-center shrink-0">
                    <Coins className="w-5 h-5 text-black" strokeWidth={2.2} />
                  </div>
                  <div>
                    <p className="font-ui text-[11px] font-bold uppercase tracking-[0.04em] text-black/65">
                      Rebate Status
                    </p>
                    <p className="font-mono-tab text-[11px] font-semibold text-black/75">
                      FY{String(compliance?.reporting_year ?? 2026).slice(-2)} ANNUAL
                    </p>
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full border border-black font-ui text-[10px] font-bold uppercase tracking-[0.04em] shrink-0 ${
                    compliance?.rebate_status === 'QUALIFIED'
                      ? 'bg-[#55db9c] text-black'
                      : 'bg-[#fb4903] text-white'
                  }`}
                >
                  {compliance?.rebate_status ?? 'LOADING'}
                </span>
              </div>

              <div className="space-y-3">
                <div className="flex items-baseline gap-2">
                  <p className="font-mono-tab text-[34px] font-bold text-black leading-none tracking-[-0.03em]">
                    ${potentialUsd.toFixed(2)}
                  </p>
                  <span className="font-mono-tab text-[12px] font-bold text-black/65">
                    USD {compliance && compliance.unlocked_rebate_usd > 0 ? `($${compliance.unlocked_rebate_usd.toFixed(0)} unlocked)` : ''}
                  </span>
                </div>

                <div className="flex w-full h-3.5 rounded-full overflow-hidden border border-black bg-[#e9e9e9]">
                  {breakdown.map((seg, i) => (
                    <div
                      key={seg.label}
                      className={`h-full ${i > 0 ? 'border-l border-black' : ''}`}
                      style={{
                        width: `${Math.round((seg.amount_usd / breakdownSum) * 100)}%`,
                        backgroundColor: seg.color,
                      }}
                      title={`${seg.label}: $${seg.amount_usd.toFixed(2)}`}
                    />
                  ))}
                </div>

                <p className="font-mono-tab text-[11px] font-semibold text-black/80">
                  {breakdown.map((b) => b.label).join(' + ') || 'Syncing formula...'}
                </p>
              </div>

              <div className="pt-3 border-t border-black flex items-center justify-between gap-2">
                <span className="font-ui text-[12px] font-bold text-black/70">
                  {deficitCount === 0
                    ? 'All MGA requirements cleared'
                    : `${deficitCount} open deficit(s) remaining`}
                </span>
              </div>
            </article>

            {/* Card 2: Mode-Aware Primary Activity Card */}
            {compliance?.mode === 'SECTION' ? (
              <article className="sticker-card p-6 flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-[16px] bg-[#4da2ff] border border-black flex items-center justify-center shrink-0">
                      <GraduationCap className="w-5 h-5 text-black" strokeWidth={2.2} />
                    </div>
                    <div>
                      <p className="font-ui text-[11px] font-bold uppercase tracking-[0.04em] text-black/65">
                        Section Activity
                      </p>
                      <p className="font-mono-tab text-[11px] font-semibold text-black/75">
                        {compliance.primary_spoid}
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#55db9c] border border-black font-ui text-[10px] font-bold uppercase">
                    {secPct}%
                  </span>
                </div>
                <div className="space-y-3">
                  <div className="flex items-baseline gap-2">
                    <p className="font-mono-tab text-[34px] font-bold text-black leading-none tracking-[-0.03em]">
                      {secReported} / {secRequired}
                    </p>
                    <span className="font-ui text-[13px] font-bold text-black/65">
                      Section Events
                    </span>
                  </div>
                  <div className="w-full h-3.5 rounded-full overflow-hidden border border-black bg-[#e9e9e9]">
                    <div className="h-full bg-[#4da2ff] border-r border-black" style={{ width: `${secPct}%` }} />
                  </div>
                  <p className="font-ui text-[12px] font-bold text-black">
                    MGA §3.4 Section Minimum (5/yr)
                  </p>
                </div>
                <div className="pt-3 border-t border-black">
                  <span className="font-ui text-[12px] font-bold text-black/70">
                    {secReported >= secRequired ? 'Section activity quota met' : `Needs ${secRequired - secReported} more reported event(s)`}
                  </span>
                </div>
              </article>
            ) : compliance?.mode === 'SECTION_CHAPTER' ? (
              <article className="sticker-card p-6 flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-[16px] bg-[#4da2ff] border border-black flex items-center justify-center shrink-0">
                      <GraduationCap className="w-5 h-5 text-black" strokeWidth={2.2} />
                    </div>
                    <div>
                      <p className="font-ui text-[11px] font-bold uppercase tracking-[0.04em] text-black/65">
                        Section Chapter
                      </p>
                      <p className="font-mono-tab text-[11px] font-semibold text-black/75">
                        {compliance.primary_spoid}
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#55db9c] border border-black font-ui text-[10px] font-bold uppercase">
                    {baseline?.profile.chapter_members ?? 0} Members
                  </span>
                </div>
                <div className="space-y-3">
                  <p className="font-mono-tab text-[28px] font-bold text-black leading-tight">
                    {baseline?.profile.officers_reported ? 'Officers Active' : 'Officers Pending'}
                  </p>
                  <p className="font-ui text-[12px] font-bold text-black">
                    MGA Section Chapter Eligibility (&gt;= 10 members)
                  </p>
                </div>
                <div className="pt-3 border-t border-black">
                  <span className="font-ui text-[12px] font-bold text-black/70">
                    ${potentialUsd.toFixed(2)} annual Section Chapter rebate
                  </span>
                </div>
              </article>
            ) : (
              <article className="sticker-card p-6 flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-[16px] bg-[#4da2ff] border border-black flex items-center justify-center shrink-0">
                      <GraduationCap className="w-5 h-5 text-black" strokeWidth={2.2} />
                    </div>
                    <div>
                      <p className="font-ui text-[11px] font-bold uppercase tracking-[0.04em] text-black/65">
                        Student Branch
                      </p>
                      <p className="font-mono-tab text-[11px] font-semibold text-black/75">
                        {compliance?.parent_sb_spoid ?? '...'}
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#55db9c] border border-black font-ui text-[10px] font-bold uppercase tracking-[0.04em] shrink-0">
                    {sbPct}%
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="flex items-baseline gap-2">
                    <p className="font-mono-tab text-[34px] font-bold text-black leading-none tracking-[-0.03em]">
                      {sbReported} / {sbRequired}
                    </p>
                    <span className="font-ui text-[13px] font-bold text-black/65">
                      Activities Reported
                    </span>
                  </div>

                  <div className="w-full h-3.5 rounded-full overflow-hidden border border-black bg-[#e9e9e9]">
                    <div
                      className="h-full border-r border-black transition-all duration-300"
                      style={{
                        width: `${sbPct}%`,
                        backgroundColor: '#4da2ff',
                      }}
                    />
                  </div>

                  <p className="font-ui text-[12px] font-bold text-black">
                    {compliance?.sb_probation_safe
                      ? `Probation Safe (${sbReported}/3 min)`
                      : `Probation Risk (${sbReported}/3 min)`}
                  </p>
                </div>

                <div className="pt-3 border-t border-black flex items-center justify-between gap-2">
                  <span className="font-ui text-[12px] font-bold text-black/70">
                    {sbReported >= sbRequired
                      ? 'Rebate activity quota complete'
                      : `Needs: ${sbRequired - sbReported} more for Rebate`}
                  </span>
                </div>
              </article>
            )}

            {/* Card 3: Mode-Aware Technical / NextGen Card */}
            {compliance?.mode === 'SECTION' ? (
              <article className="sticker-card p-6 flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-[16px] bg-[#e9ccff] border border-black flex items-center justify-center shrink-0">
                      <ClipboardCheck className="w-5 h-5 text-black" strokeWidth={2.2} />
                    </div>
                    <div>
                      <p className="font-ui text-[11px] font-bold uppercase tracking-[0.04em] text-black/65">
                        NextGen Financials
                      </p>
                      <p className="font-mono-tab text-[11px] font-semibold text-black/75">
                        DEADLINE CASCADE
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full border border-black font-ui text-[10px] font-bold uppercase ${
                      compliance.deficits.NEXTGEN_FINANCIAL ? 'bg-[#ffd731]' : 'bg-[#55db9c]'
                    }`}
                  >
                    {compliance.deficits.NEXTGEN_FINANCIAL ? 'PENDING' : 'FILED'}
                  </span>
                </div>
                <div className="space-y-2">
                  <p className="font-mono-tab text-[22px] font-bold text-black">
                    Feb 20 (+10%) / Mar 15 (-10%)
                  </p>
                  <p className="font-ui text-[12px] font-medium text-black/80">
                    {compliance.deficits.NEXTGEN_FINANCIAL ?? 'NextGen financial submission verified.'}
                  </p>
                </div>
                <div className="pt-3 border-t border-black">
                  <span className="font-ui text-[12px] font-bold text-black/70">
                    MGA §9.7 Section Rebate Rule
                  </span>
                </div>
              </article>
            ) : (
              <article className="sticker-card p-6 flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-[16px] bg-[#e9ccff] border border-black flex items-center justify-center shrink-0">
                      <ClipboardCheck className="w-5 h-5 text-black" strokeWidth={2.2} />
                    </div>
                    <div>
                      <p className="font-ui text-[11px] font-bold uppercase tracking-[0.04em] text-black/65">
                        CS Technical Quota
                      </p>
                      <p className="font-mono-tab text-[11px] font-semibold text-black/75">
                        {compliance?.primary_spoid ?? '...'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full border border-black font-ui text-[10px] font-bold uppercase tracking-[0.04em] shrink-0 ${
                      techReported >= techRequired ? 'bg-[#55db9c] text-black' : 'bg-[#ffd731] text-black'
                    }`}
                  >
                    {techPct}%
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="flex items-baseline gap-2">
                    <p className="font-mono-tab text-[34px] font-bold text-black leading-none tracking-[-0.03em]">
                      {techReported} / {techRequired}
                    </p>
                    <span className="font-ui text-[13px] font-bold text-black/65">
                      Tech Events
                    </span>
                  </div>

                  <div
                    className="grid gap-2"
                    style={{ gridTemplateColumns: `repeat(${Math.max(1, techRequired)}, minmax(0, 1fr))` }}
                  >
                    {Array.from({ length: Math.max(1, techRequired) }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`h-3.5 rounded-full border border-black ${
                          techReported > idx ? 'bg-[#5c4ade]' : 'bg-[#e9e9e9] border-dashed'
                        }`}
                      />
                    ))}
                  </div>

                  <p className="font-ui text-[12px] font-bold text-black">
                    Cat 2 Technical minimum
                  </p>
                </div>

                <div className="pt-3 border-t border-black flex items-center justify-between gap-2">
                  <span className="font-ui text-[12px] font-bold text-black/70">
                    {techReported >= techRequired
                      ? 'Technical minimum cleared'
                      : `Needs: ${techRequired - techReported} Tech`}
                  </span>
                </div>
              </article>
            )}
          </div>
        </div>
      </section>

      {/* BAND 2 — PAPER WHITE (#ffffff) Needs Your Attention (Rule Traps) */}
      <section className="relative w-full bg-white border-b border-black">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="relative flex items-center gap-4">
              <div>
                <p className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-black/60 mb-1">
                  Needs Your Attention
                </p>
                <h2 className="font-display text-[48px] sm:text-[64px] text-black leading-[0.82]">
                  {traps.length} RULE {traps.length === 1 ? 'TRAP' : 'TRAPS'}
                </h2>
              </div>
              <RocketSticker className="hidden sm:inline-flex" />
            </div>
            <span className="px-4 py-1.5 rounded-full bg-[#e9ccff] border border-black font-mono-tab text-[12px] font-bold uppercase">
              Deterministic rules_engine v1.0
            </span>
          </div>

          {traps.length === 0 ? (
            <div className="rounded-[24px] border border-black p-6 bg-[#55db9c] flex items-center gap-4">
              <CheckCircle2 className="w-6 h-6 text-black shrink-0" strokeWidth={2.4} />
              <p className="font-ui text-[15px] font-bold text-black">
                Zero active rule traps detected for {selectedOu?.short_label ?? 'this unit'}.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {traps.map((trap, idx) => {
                const isCritical = trap.severity === 'CRITICAL';
                const cardBg = isCritical ? '#ffd731' : '#e9ccff';
                const linkedEv = trap.event_id
                  ? events.find((e) => e.event_id === trap.event_id)
                  : undefined;

                return (
                  <div
                    key={`${trap.trap_code}-${idx}`}
                    className="rounded-[24px] border border-black p-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
                    style={{ backgroundColor: cardBg }}
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <div
                        className={`w-12 h-12 rounded-[16px] border border-black flex items-center justify-center shrink-0 ${
                          isCritical ? 'bg-[#fb4903] text-white' : 'bg-[#5c4ade] text-white'
                        }`}
                      >
                        <TriangleAlert className="w-6 h-6" strokeWidth={2.2} />
                      </div>

                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tab text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-white border border-black">
                            {trap.trap_code}
                          </span>
                          <span className="font-mono-tab text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-black text-white">
                            {trap.severity}
                          </span>
                        </div>
                        <h3 className="font-ui text-[17px] sm:text-[19px] font-extrabold text-black leading-snug">
                          {trap.title}
                        </h3>
                        <p className="font-ui text-[14px] font-medium text-black/85 leading-relaxed max-w-[68ch]">
                          {trap.detail}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (linkedEv) {
                          onFixUnreportedEvent(linkedEv);
                        } else if (trap.trap_code === 'TRAP_ADMIN_NOT_TECHNICAL') {
                          onNavigate('plan');
                        } else {
                          onNavigate('report');
                        }
                      }}
                      className="btn-slush-primary inline-flex items-center justify-center gap-2 px-5 py-3 text-[13px] whitespace-nowrap shrink-0"
                    >
                      {linkedEv
                        ? 'Fix in Report Event'
                        : trap.trap_code === 'TRAP_ADMIN_NOT_TECHNICAL'
                        ? 'View Catch-Up Plan'
                        : 'Resolve in Report Event'}
                      <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* BAND 3 — CONCRETE GRAY (#cccccc) Recent Reported & Synced Events */}
      <section className="relative w-full bg-[#cccccc] overflow-hidden">
        <SlushRibbon
          variant="arc"
          className="absolute -top-4 inset-x-0 w-full h-[140px] sm:h-[180px] opacity-90"
        />

        <div className="relative z-10 max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-center gap-3">
              <div>
                <p className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-black/70 mb-1">
                  vTools v8 Feed ({baseline?.vtools_source ?? '...'})
                </p>
                <h2 className="font-display text-[48px] sm:text-[64px] text-black leading-[0.82]">
                  RECENT EVENTS
                </h2>
              </div>
              <ShieldSticker className="hidden sm:inline-flex" />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'unreported', 'reported'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-4 py-2 rounded-full border border-black font-ui text-[12px] font-bold uppercase tracking-[0.032em] cursor-pointer transition-colors ${
                    filter === tab
                      ? 'bg-black text-white'
                      : 'bg-white text-black hover:bg-[#e9e9e9]'
                  }`}
                >
                  {tab}
                </button>
              ))}
              <button
                type="button"
                onClick={onSync}
                disabled={syncing || loading}
                className="btn-slush-outline inline-flex items-center gap-1.5 px-4 py-2 text-[12px]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncing || loading ? 'animate-spin' : ''}`}
                  strokeWidth={2.4}
                />
                Sync Now
              </button>
            </div>
          </div>

          <div className="sticker-card-lg overflow-hidden">
            <div className="hidden md:grid grid-cols-12 gap-4 px-6 py-3.5 bg-[#e9e9e9] border-b border-black font-ui text-[11px] font-bold uppercase tracking-[0.05em] text-black">
              <div className="col-span-2">Date</div>
              <div className="col-span-4">Title</div>
              <div className="col-span-2">Category</div>
              <div className="col-span-2">Host</div>
              <div className="col-span-2 text-right">Status</div>
            </div>

            <div className="divide-y divide-black">
              {visibleEvents.length === 0 ? (
                <div className="px-6 py-8 bg-white font-ui text-[14px] font-semibold text-black/70">
                  {loading ? 'Loading events from IEEE vTools v8...' : 'No events match this filter.'}
                </div>
              ) : (
                visibleEvents.map((ev) => {
                  const isUnrep = !ev.is_reported;
                  const isJoint = ev.cohost_spoids.length > 0;
                  return (
                    <div
                      key={ev.event_id}
                      className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 px-5 sm:px-6 py-5 items-center"
                      style={{
                        backgroundColor: isUnrep ? '#fff4b8' : '#ffffff',
                      }}
                    >
                      <div className="md:col-span-2 flex items-center gap-2">
                        <CalendarClock className="w-4 h-4 text-black shrink-0" strokeWidth={2.2} />
                        <span className="font-mono-tab text-[12px] font-bold text-black">
                          {ev.start_date}
                        </span>
                      </div>

                      <div className="md:col-span-4 space-y-0.5">
                        <p className="font-ui text-[15px] font-extrabold text-black leading-snug">
                          {ev.title}{' '}
                          <span className="font-mono-tab text-[12px] font-semibold text-black/65">
                            (#{ev.event_id})
                          </span>
                        </p>
                        <p className="font-ui text-[12px] font-medium text-black/75 flex items-center gap-2">
                          <span>
                            {ev.is_reported
                              ? `${ev.ieee_attending ?? 0} IEEE · ${ev.guests_attending ?? 0} Guests`
                              : 'Published on vTools · attendance = null · 0 IEEE credit'}
                          </span>
                          {ev.link && (
                            <a
                              href={ev.link}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 underline text-black/80 hover:text-black"
                            >
                              vTools <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </p>
                      </div>

                      <div className="md:col-span-2">
                        <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#e9e9e9] border border-black font-ui text-[11px] font-bold">
                          {ev.category_name}
                        </span>
                      </div>

                      <div className="md:col-span-2 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-tab text-[12px] font-bold text-black">
                          {ev.primary_host_spoid}
                          {ev.cohost_spoids.length > 0 ? ` + ${ev.cohost_spoids.join(', ')}` : ''}
                        </span>
                        {isJoint && (
                          <span className="px-2 py-0.5 rounded-full bg-[#4da2ff] border border-black font-ui text-[10px] font-bold uppercase text-black">
                            Joint
                          </span>
                        )}
                      </div>

                      <div className="md:col-span-2 flex md:justify-end">
                        {isUnrep ? (
                          <button
                            type="button"
                            onClick={() => onFixUnreportedEvent(ev)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#fb4903] text-white border border-black font-ui text-[11px] font-bold uppercase tracking-[0.032em] cursor-pointer hover:bg-black transition-colors"
                          >
                            Unrep.! Fix
                            <ArrowRight className="w-3 h-3" strokeWidth={2.6} />
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#55db9c] text-black border border-black font-ui text-[11px] font-bold uppercase tracking-[0.032em]">
                            Reported
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
