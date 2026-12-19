import { useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Camera,
  CheckCircle2,
  Coins,
  GraduationCap,
  RefreshCw,
  TriangleAlert,
  ClipboardCheck,
} from 'lucide-react';
import type { EventRecord, NavTab, OUOption, RuleTrap } from '../types/ieee';
import { SlushRibbon } from '../components/SlushRibbon';
import { CheckSticker, CoinSticker, RocketSticker, ShieldSticker } from '../components/Stickers';

interface OverviewViewProps {
  selectedOu: OUOption;
  events: EventRecord[];
  traps: RuleTrap[];
  onNavigate: (tab: NavTab) => void;
  onSync: () => Promise<void>;
  syncing: boolean;
  resolvedBootcamp: boolean;
}

export function OverviewView({
  selectedOu,
  events,
  traps,
  onNavigate,
  onSync,
  syncing,
  resolvedBootcamp,
}: OverviewViewProps) {
  const [filter, setFilter] = useState<'all' | 'unreported' | 'reported'>('all');

  const sbCount = resolvedBootcamp ? 4 : 3;
  const csCount = resolvedBootcamp ? 2 : 1;
  const sbPct = Math.round((sbCount / 4) * 100);
  const csPct = Math.round((csCount / 2) * 100);

  const visibleEvents = events.filter((e) => {
    if (filter === 'unreported') return e.status === 'Unreported';
    if (filter === 'reported') return e.status === 'Reported';
    return true;
  });

  return (
    <div className="w-full flex flex-col">
      {/* BAND 1 — SKY WASH (#dceeff) Hero + Unit Health */}
      <section className="relative w-full bg-[#dceeff] border-b border-black overflow-hidden">
        {/* Decorative Electric Blue Ribbon wrapping behind display text */}
        <SlushRibbon
          variant="hero"
          className="absolute top-6 inset-x-0 w-full h-[180px] sm:h-[220px] opacity-95"
        />

        <div className="relative z-10 max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 space-y-10">
          {/* Sculptural Slush Display Banner */}
          <div className="relative flex flex-col items-start gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-white border border-black font-mono-tab text-[11px] font-bold uppercase tracking-[0.032em]">
                {selectedOu.parentSbSpoid ? `${selectedOu.parentSbSpoid} + ` : ''}
                {selectedOu.primarySpoid}
              </span>
              <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#ffd731] border border-black font-ui text-[11px] font-bold uppercase tracking-[0.032em]">
                Dec 31 Cutoff · 12d Left
              </span>
            </div>

            <div className="relative w-full flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <div className="relative">
                <h1 className="font-display text-[76px] sm:text-[112px] lg:text-[148px] text-black tracking-[-0.02em] leading-[0.8] select-none">
                  OVERVIEW
                </h1>
                {/* Hand-cut floating stickers */}
                <CoinSticker className="hidden sm:inline-flex absolute -top-5 -right-12" />
                <CheckSticker className="hidden md:inline-flex absolute -bottom-3 -right-24" />
              </div>

              <div className="flex flex-col sm:items-end gap-2 max-w-[380px]">
                <p className="font-ui text-[15px] sm:text-[16px] font-bold text-black leading-snug sm:text-right">
                  {selectedOu.unitName}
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
                    disabled={syncing}
                    className="btn-slush-outline inline-flex items-center gap-1.5 px-4 py-2.5 text-[12px]"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                      strokeWidth={2.4}
                    />
                    {syncing ? 'Syncing' : 'Sync vTools'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 3-Column Unit Health Cards — Hand-cut sticker cards */}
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
                      FY26 ANNUAL
                    </p>
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full border border-black font-ui text-[10px] font-bold uppercase tracking-[0.04em] shrink-0 ${
                    resolvedBootcamp ? 'bg-[#55db9c] text-black' : 'bg-[#fb4903] text-white'
                  }`}
                >
                  {resolvedBootcamp ? 'UNLOCKED' : 'AT RISK'}
                </span>
              </div>

              <div className="space-y-3">
                <div className="flex items-baseline gap-2">
                  <p className="font-mono-tab text-[34px] font-bold text-black leading-none tracking-[-0.03em]">
                    $264.00
                  </p>
                  <span className="font-mono-tab text-[12px] font-bold text-black/65">
                    USD
                  </span>
                </div>

                {/* Proportional flat contribution bar */}
                <div className="flex w-full h-3.5 rounded-full overflow-hidden border border-black bg-[#e9e9e9]">
                  <div className="h-full bg-black" style={{ width: '38%' }} title="Base $100" />
                  <div className="h-full bg-[#4da2ff] border-l border-black" style={{ width: '51%' }} title="+$136" />
                  <div className="h-full bg-[#ffd731] border-l border-black" style={{ width: '11%' }} title="+$28" />
                </div>

                <p className="font-mono-tab text-[11px] font-semibold text-black/80">
                  Base $100 + $136 + $28
                </p>
              </div>

              <div className="pt-3 border-t border-black flex items-center justify-between gap-2">
                <span className="font-ui text-[12px] font-bold text-black/70">
                  {resolvedBootcamp ? 'Pending Annual Plan sign-off' : 'Needs: 1 activity + Plan'}
                </span>
              </div>
            </article>

            {/* Card 2: Student Branch */}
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
                      STB35681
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
                    {sbCount} / 4
                  </p>
                  <span className="font-ui text-[13px] font-bold text-black/65">
                    Activities Reported
                  </span>
                </div>

                <div className="w-full h-3.5 rounded-full overflow-hidden border border-black bg-[#e9e9e9]">
                  <div
                    className="h-full bg-[#4da2ff] border-r border-black transition-all duration-300"
                    style={{ width: `${sbPct}%` }}
                  />
                </div>

                <p className="font-ui text-[12px] font-bold text-black">
                  Probation Safe (3/3 min)
                </p>
              </div>

              <div className="pt-3 border-t border-black flex items-center justify-between gap-2">
                <span className="font-ui text-[12px] font-bold text-black/70">
                  {resolvedBootcamp ? 'Rebate quota complete' : 'Needs: 1 more for Rebate'}
                </span>
              </div>
            </article>

            {/* Card 3: CS Chapter */}
            <article className="sticker-card p-6 flex flex-col justify-between gap-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-[16px] bg-[#e9ccff] border border-black flex items-center justify-center shrink-0">
                    <ClipboardCheck className="w-5 h-5 text-black" strokeWidth={2.2} />
                  </div>
                  <div>
                    <p className="font-ui text-[11px] font-bold uppercase tracking-[0.04em] text-black/65">
                      CS Chapter
                    </p>
                    <p className="font-mono-tab text-[11px] font-semibold text-black/75">
                      SBC35681
                    </p>
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full border border-black font-ui text-[10px] font-bold uppercase tracking-[0.04em] shrink-0 ${
                    resolvedBootcamp ? 'bg-[#55db9c] text-black' : 'bg-[#ffd731] text-black'
                  }`}
                >
                  {csPct}%
                </span>
              </div>

              <div className="space-y-3">
                <div className="flex items-baseline gap-2">
                  <p className="font-mono-tab text-[34px] font-bold text-black leading-none tracking-[-0.03em]">
                    {csCount} / 2
                  </p>
                  <span className="font-ui text-[13px] font-bold text-black/65">
                    Tech Events
                  </span>
                </div>

                {/* Two-segment quota indicator */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-3.5 rounded-full bg-[#5c4ade] border border-black" />
                  <div
                    className={`h-3.5 rounded-full border border-black ${
                      resolvedBootcamp ? 'bg-[#5c4ade]' : 'bg-[#e9e9e9] border-dashed'
                    }`}
                  />
                </div>

                <p className="font-ui text-[12px] font-bold text-black">
                  Cat 2 Technical minimum
                </p>
              </div>

              <div className="pt-3 border-t border-black flex items-center justify-between gap-2">
                <span className="font-ui text-[12px] font-bold text-black/70">
                  {resolvedBootcamp ? 'Technical minimum cleared' : 'Needs: 1 Tech'}
                </span>
              </div>
            </article>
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
                  {resolvedBootcamp ? '0 RULE TRAPS' : '2 RULE TRAPS'}
                </h2>
              </div>
              <RocketSticker className="hidden sm:inline-flex" />
            </div>
            <span className="px-4 py-1.5 rounded-full bg-[#e9ccff] border border-black font-mono-tab text-[12px] font-bold uppercase">
              Deterministic rules_engine v1.0
            </span>
          </div>

          <div className="flex flex-col gap-4">
            {traps.map((trap, idx) => {
              const isCritical = trap.severity === 'critical';
              const cardBg = isCritical ? '#ffd731' : '#e9ccff';
              return (
                <div
                  key={trap.id}
                  className="rounded-[24px] border border-black p-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
                  style={{ backgroundColor: resolvedBootcamp && idx === 0 ? '#55db9c' : cardBg }}
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-[16px] border border-black flex items-center justify-center shrink-0 ${
                        resolvedBootcamp && idx === 0
                          ? 'bg-white text-black'
                          : isCritical
                          ? 'bg-[#fb4903] text-white'
                          : 'bg-[#5c4ade] text-white'
                      }`}
                    >
                      {resolvedBootcamp && idx === 0 ? (
                        <CheckCircle2 className="w-6 h-6" strokeWidth={2.2} />
                      ) : (
                        <TriangleAlert className="w-6 h-6" strokeWidth={2.2} />
                      )}
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tab text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-white border border-black">
                          {trap.code}
                        </span>
                        <span className="font-mono-tab text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-black text-white">
                          {resolvedBootcamp && idx === 0 ? 'Resolved' : trap.tag}
                        </span>
                      </div>
                      <h3 className="font-ui text-[17px] sm:text-[19px] font-extrabold text-black leading-snug">
                        {trap.title}
                      </h3>
                      <p className="font-ui text-[14px] font-medium text-black/85 leading-relaxed max-w-[68ch]">
                        {trap.description}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate(trap.targetTab)}
                    className="btn-slush-primary inline-flex items-center justify-center gap-2 px-5 py-3 text-[13px] whitespace-nowrap shrink-0"
                  >
                    {trap.actionLabel}
                    <ArrowRight className="w-4 h-4" strokeWidth={2.5} />
                  </button>
                </div>
              );
            })}
          </div>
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
                  vTools v8 Feed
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
                disabled={syncing}
                className="btn-slush-outline inline-flex items-center gap-1.5 px-4 py-2 text-[12px]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                  strokeWidth={2.4}
                />
                Sync Now
              </button>
            </div>
          </div>

          <div className="sticker-card-lg overflow-hidden">
            {/* Desktop Table Header */}
            <div className="hidden md:grid grid-cols-12 gap-4 px-6 py-3.5 bg-[#e9e9e9] border-b border-black font-ui text-[11px] font-bold uppercase tracking-[0.05em] text-black">
              <div className="col-span-2">Date</div>
              <div className="col-span-4">Title</div>
              <div className="col-span-2">Category</div>
              <div className="col-span-2">Host</div>
              <div className="col-span-2 text-right">Status</div>
            </div>

            <div className="divide-y divide-black">
              {visibleEvents.map((ev) => {
                const isUnrep = ev.status === 'Unreported';
                return (
                  <div
                    key={ev.id}
                    className={`grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 px-5 sm:px-6 py-5 items-center ${
                      isUnrep ? 'bg-[#ffd731]/55' : 'bg-white'
                    }`}
                    style={{
                      backgroundColor: isUnrep ? '#fff4b8' : '#ffffff',
                    }}
                  >
                    <div className="md:col-span-2 flex items-center gap-2">
                      <CalendarClock className="w-4 h-4 text-black shrink-0" strokeWidth={2.2} />
                      <span className="font-mono-tab text-[12px] font-bold text-black">
                        {ev.date}
                      </span>
                    </div>

                    <div className="md:col-span-4 space-y-0.5">
                      <p className="font-ui text-[15px] font-extrabold text-black leading-snug">
                        {ev.title}{' '}
                        <span className="font-mono-tab text-[12px] font-semibold text-black/65">
                          ({ev.eventNumber})
                        </span>
                      </p>
                      <p className="font-ui text-[12px] font-medium text-black/75">
                        {ev.note}
                      </p>
                    </div>

                    <div className="md:col-span-2">
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#e9e9e9] border border-black font-ui text-[11px] font-bold">
                        {ev.category}
                      </span>
                    </div>

                    <div className="md:col-span-2 flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-tab text-[12px] font-bold text-black">
                        {ev.host}
                      </span>
                      {ev.isJoint && (
                        <span className="px-2 py-0.5 rounded-full bg-[#4da2ff] border border-black font-ui text-[10px] font-bold uppercase text-black">
                          Joint
                        </span>
                      )}
                    </div>

                    <div className="md:col-span-2 flex md:justify-end">
                      {isUnrep ? (
                        <button
                          type="button"
                          onClick={() => onNavigate('report')}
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
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

