import { useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Copy,
  ListChecks,
  Loader2,
  Mail,
  MessageSquare,
  Play,
  TriangleAlert,
} from 'lucide-react';
import { fetchCatchUpPlan, simulateCatchUpPlan } from '../services/api';
import type {
  CatchUpOptionItem,
  OUPreset,
  PlanSimulationProof,
  PlannedCatchUpEvent,
} from '../types/ieee';
import { SlushRibbon } from '../components/SlushRibbon';
import { CoinSticker, RocketSticker } from '../components/Stickers';

interface CatchUpPlanViewProps {
  selectedOu: OUPreset | null;
  forceOffline: boolean;
}

export function CatchUpPlanView({ selectedOu, forceOffline }: CatchUpPlanViewProps) {
  const [options, setOptions] = useState<CatchUpOptionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kitTab, setKitTab] = useState<'email' | 'whatsapp' | 'checklist'>('email');
  const [copied, setCopied] = useState(false);

  // Interactive custom simulation state
  const [customTitle, setCustomTitle] = useState('');
  const [customDate, setCustomDate] = useState('');
  const [customCategoryId, setCustomCategoryId] = useState(2);
  const [customMode, setCustomMode] = useState('virtual');
  const [simulating, setSimulating] = useState(false);
  const [customProof, setCustomProof] = useState<PlanSimulationProof | null>(null);
  const [customKit, setCustomKit] = useState<{
    speaker_invite_email?: string;
    whatsapp_promo?: string;
    checklist?: string;
  } | null>(null);

  useEffect(() => {
    if (!selectedOu) return;
    let cancelled = false;

    void (async () => {
      setLoading(true);
      setError(null);
      setCustomProof(null);
      setCustomKit(null);
      try {
        const res = await fetchCatchUpPlan(selectedOu.id, forceOffline);
        if (cancelled) return;
        setOptions(res.options);
        if (res.options.length > 0) {
          setSelectedId(res.options[0].id);
          setCustomTitle(res.options[0].event.title);
          setCustomDate(res.options[0].event.proposed_date);
          setCustomCategoryId(res.options[0].event.category_id);
          setCustomMode(res.options[0].event.delivery_mode);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load catch-up plan');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedOu, forceOffline]);

  const selected = options.find((o) => o.id === selectedId) ?? options[0] ?? null;
  const activeProof = customProof ?? selected?.simulation_proof ?? null;
  const activeKit = customKit ?? selected?.action_kit ?? null;

  const activeCopyText =
    kitTab === 'email'
      ? activeKit?.speaker_invite_email ?? ''
      : kitTab === 'whatsapp'
      ? activeKit?.whatsapp_promo ?? ''
      : activeKit?.checklist ?? '';

  const checklistItems = (activeKit?.checklist ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const handleSelectOption = (opt: CatchUpOptionItem) => {
    setSelectedId(opt.id);
    setCustomTitle(opt.event.title);
    setCustomDate(opt.event.proposed_date);
    setCustomCategoryId(opt.event.category_id);
    setCustomMode(opt.event.delivery_mode);
    setCustomProof(null);
    setCustomKit(null);
  };

  const handleRunSimulation = async () => {
    if (!selectedOu || !selected) return;
    setSimulating(true);
    setError(null);
    try {
      const proposed: PlannedCatchUpEvent = {
        ...selected.event,
        title: customTitle.trim() || selected.event.title,
        proposed_date: customDate.trim() || selected.event.proposed_date,
        category_id: customCategoryId,
        delivery_mode: customMode,
      };
      const companionEvents = (selected.bundle_events ?? []).slice(1);
      const res = await simulateCatchUpPlan(selectedOu.id, forceOffline, [
        proposed,
        ...companionEvents,
      ]);
      setCustomProof(res.simulation_proof);
      setCustomKit(res.action_kit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setSimulating(false);
    }
  };

  const handleCopy = () => {
    void navigator.clipboard?.writeText(activeCopyText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const proofCleared = activeProof?.all_deficits_cleared ?? false;
  const collisions = [
    ...(activeProof?.blackout_collisions ?? []),
    ...(activeProof?.deadline_violations ?? []),
    ...(activeProof?.spacing_violations ?? []),
  ];
  const residualKeys = Object.keys(activeProof?.residual_deficits ?? {});

  return (
    <div className="w-full flex flex-col">
      {/* BAND 1 — SKY WASH (#dceeff) */}
      <section className="relative w-full bg-[#dceeff] border-b border-black overflow-hidden">
        <SlushRibbon
          variant="hero"
          className="absolute top-28 sm:top-16 inset-x-0 w-full h-[150px] sm:h-[200px] opacity-80"
        />

        <div className="relative z-10 max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="relative flex items-center gap-4">
              <div className="space-y-3">
                <span className="inline-block px-3 py-1 rounded-full bg-white border border-black font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-black">
                  Proactive Planner + Simulation Proof · {selectedOu?.short_label ?? ''}
                </span>
                <h1 className="font-display text-[48px] sm:text-[72px] lg:text-[84px] text-black leading-[0.96] sm:leading-[0.92]">
                  CATCH-UP PLAN
                </h1>
              </div>
              <RocketSticker className="hidden sm:inline-flex" />
              <CoinSticker className="hidden md:inline-flex" />
            </div>
          </div>

          {error && (
            <div className="rounded-[20px] bg-[#fb4903] text-white border border-black p-4 font-ui text-[13px] font-bold">
              {error}
            </div>
          )}

          {/* Proof Banner */}
          <div
            className="rounded-[24px] border border-black p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            style={{ backgroundColor: proofCleared ? '#55db9c' : '#ffd731' }}
          >
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-[14px] bg-white border border-black flex items-center justify-center shrink-0">
                {loading || simulating ? (
                  <Loader2 className="w-6 h-6 text-black animate-spin" strokeWidth={2.2} />
                ) : proofCleared ? (
                  <CheckCircle2 className="w-6 h-6 text-black" strokeWidth={2.2} />
                ) : (
                  <TriangleAlert className="w-6 h-6 text-[#fb4903]" strokeWidth={2.2} />
                )}
              </div>
              <div className="space-y-1">
                <p className="font-ui text-[16px] font-extrabold text-black leading-snug">
                  {loading
                    ? 'Running rules_engine.simulate_plan()...'
                    : proofCleared
                    ? 'All Deficits Cleared in Simulation (0 Exam Blackout Collisions)'
                    : 'Simulation Flagged Collision or Residual Deficit'}
                </p>
                <p className="font-mono-tab text-[12px] font-semibold text-black/80">
                  Verified by deterministic rules_engine.simulate_plan() v{activeProof?.engine_version ?? '1.0.0'}
                </p>
                {collisions.map((c, idx) => (
                  <p key={idx} className="font-mono-tab text-[12px] font-bold text-[#fb4903]">
                    [!] {c}
                  </p>
                ))}
                {residualKeys.map((k) => (
                  <p key={k} className="font-mono-tab text-[12px] font-bold text-black">
                    [Residual {k}] {activeProof?.residual_deficits[k]}
                  </p>
                ))}
              </div>
            </div>
            <span
              className={`px-4 py-1.5 rounded-full border border-black font-mono-tab text-[11px] font-bold uppercase shrink-0 ${
                proofCleared ? 'bg-black text-white' : 'bg-[#fb4903] text-white'
              }`}
            >
              {proofCleared ? 'Proven' : 'Needs Fix'}
            </span>
          </div>

          {/* Recommended Catch-Up Options */}
          <div className="space-y-4">
            <p className="font-ui text-[12px] font-bold uppercase tracking-[0.05em] text-black/75">
              Recommended Catch-Up Options (Select 1 or customize below &amp; simulate)
            </p>
            <div className="grid grid-cols-1 gap-4">
              {options.map((opt) => {
                const isSelected = opt.id === selected?.id;
                const ouSummary = Object.values(opt.simulation_proof.projected_ou_compliance)[0] ?? {};
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectOption(opt)}
                    className={`w-full text-left rounded-[24px] border border-black p-6 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#ffd731]' : 'bg-white hover:bg-[#e9e9e9]'
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <div
                        className={`mt-1 w-6 h-6 rounded-full border-2 border-black flex items-center justify-center shrink-0 ${
                          isSelected ? 'bg-black' : 'bg-white'
                        }`}
                      >
                        {isSelected && <span className="w-2.5 h-2.5 rounded-full bg-[#ffd731]" />}
                      </div>
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-3 py-0.5 rounded-full bg-[#5c4ade] text-white border border-black font-ui text-[10px] font-bold uppercase tracking-[0.04em]">
                            {opt.event.joint_efficiency_tag || opt.event.delivery_mode}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono-tab text-[11px] font-bold text-black">
                            <CalendarClock className="w-3.5 h-3.5" strokeWidth={2.2} />
                            {opt.event.proposed_date}
                          </span>
                          <span className="font-mono-tab text-[11px] font-semibold text-black/75">
                            Est. Prep: {opt.event.estimated_prep_days} days
                          </span>
                        </div>
                        <h2 className="font-ui text-[19px] font-extrabold text-black leading-snug">
                          {opt.event.title}
                        </h2>
                        <p className="font-ui text-[14px] font-medium text-black/80">
                          {opt.event.rationale} · Host: {opt.event.primary_host_spoid}
                          {opt.event.cohost_spoids.length > 0
                            ? ` + Co-hosts: ${opt.event.cohost_spoids.join(', ')}`
                            : ''}
                        </p>
                        <p className="font-mono-tab text-[12px] font-bold text-black pt-1">
                          Proves:{' '}
                          {selectedOu?.mode === 'SECTION'
                            ? `Section ${String(ouSummary.section_meetings ?? '—')}`
                            : selectedOu?.mode === 'SECTION_CHAPTER'
                            ? `Tech ${String(ouSummary.tech_meetings ?? '—')}`
                            : `SB ${String(ouSummary.sb_activities ?? '—')} · Tech ${String(ouSummary.tech_meetings ?? '—')}`}{' '}
                          · Potential ${Number(ouSummary.potential_rebate_usd ?? 0).toFixed(2)} [
                          {opt.simulation_proof.all_deficits_cleared ? 'CLEARED' : 'PARTIAL'}]
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive What-If Simulator */}
          {selected && (
            <div className="sticker-card-lg bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-ui text-[12px] font-bold uppercase tracking-[0.05em] text-black">
                  Interactive Blackout &amp; Compliance Simulator (Try Dec 21 exam blackout vs Dec 26)
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Event Title"
                  className="sm:col-span-2 px-4 py-2.5 rounded-full border border-black font-ui text-[13px] font-bold bg-white"
                />
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="px-4 py-2.5 rounded-full border border-black font-mono-tab text-[13px] font-bold bg-white"
                />
                <select
                  value={customCategoryId}
                  onChange={(e) => setCustomCategoryId(Number(e.target.value))}
                  className="px-4 py-2.5 rounded-full border border-black font-mono-tab text-[12px] font-bold bg-[#e9ccff]"
                >
                  <option value={2}>Cat 2: Technical</option>
                  <option value={1}>Cat 1: Professional</option>
                  <option value={4}>Cat 4: Admin (ExCom)</option>
                  <option value={3}>Cat 3: Social</option>
                </select>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleRunSimulation}
                  disabled={simulating}
                  className="btn-slush-primary inline-flex items-center gap-2 px-6 py-2.5 text-[13px]"
                >
                  <Play className="w-3.5 h-3.5" strokeWidth={2.4} />
                  {simulating ? 'Simulating...' : 'Run simulate_plan()'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* BAND 2 — PAPER WHITE (#ffffff) 1-Click Action Kit */}
      <section className="w-full bg-white">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-[38px] sm:text-[56px] text-black leading-[0.96] sm:leading-[0.92]">
              1-CLICK ACTION KIT
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setKitTab('email')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-black font-ui text-[12px] font-bold cursor-pointer ${
                  kitTab === 'email' ? 'bg-black text-white' : 'bg-white text-black hover:bg-[#e9e9e9]'
                }`}
              >
                <Mail className="w-3.5 h-3.5" strokeWidth={2.2} />
                Speaker Invite Email
              </button>
              <button
                type="button"
                onClick={() => setKitTab('whatsapp')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-black font-ui text-[12px] font-bold cursor-pointer ${
                  kitTab === 'whatsapp'
                    ? 'bg-black text-white'
                    : 'bg-white text-black hover:bg-[#e9e9e9]'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" strokeWidth={2.2} />
                WhatsApp Promo Blurb
              </button>
              <button
                type="button"
                onClick={() => setKitTab('checklist')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-black font-ui text-[12px] font-bold cursor-pointer ${
                  kitTab === 'checklist'
                    ? 'bg-black text-white'
                    : 'bg-white text-black hover:bg-[#e9e9e9]'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" strokeWidth={2.2} />
                T-5 to T+24h Checklist
              </button>
            </div>
          </div>

          <div className="sticker-card-lg bg-[#e9ccff] p-6 sm:p-8 space-y-4" style={{ backgroundColor: '#e9ccff' }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono-tab text-[12px] font-bold text-black">
                For: {customTitle || selected?.event.title || 'Selected Plan'}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                disabled={!activeCopyText}
                className="btn-slush-primary inline-flex items-center gap-1.5 px-5 py-2 text-[12px]"
              >
                <Copy className="w-3.5 h-3.5" strokeWidth={2.4} />
                {copied ? 'Copied!' : 'Copy Text'}
              </button>
            </div>

            {kitTab === 'checklist' ? (
              <div className="divide-y divide-black/20 rounded-[18px] bg-white border border-black overflow-hidden">
                {checklistItems.map((stepText, idx) => (
                  <label
                    key={idx}
                    className="flex items-start gap-3 px-5 py-4 cursor-pointer hover:bg-[#e9e9e9]"
                  >
                    <input type="checkbox" className="mt-1 w-4 h-4 accent-black shrink-0" />
                    <span className="font-mono-tab text-[13px] font-semibold text-black">
                      {stepText}
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <pre className="p-5 rounded-[18px] bg-white border border-black font-mono-tab text-[13px] leading-relaxed text-black whitespace-pre-wrap">
                {activeCopyText || 'Select a catch-up plan above to generate outreach text.'}
              </pre>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
