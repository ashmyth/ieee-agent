import { useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Copy,
  ListChecks,
  Mail,
  MessageSquare,
} from 'lucide-react';
import { CATCH_UP_OPTIONS } from '../data/mockData';
import { SlushRibbon } from '../components/SlushRibbon';
import { CoinSticker, RocketSticker } from '../components/Stickers';

export function CatchUpPlanView() {
  const [selectedOptionId, setSelectedOptionId] = useState(CATCH_UP_OPTIONS[0].id);
  const [kitTab, setKitTab] = useState<'email' | 'whatsapp' | 'checklist'>('email');
  const [copied, setCopied] = useState(false);

  const selected =
    CATCH_UP_OPTIONS.find((o) => o.id === selectedOptionId) ?? CATCH_UP_OPTIONS[0];

  const activeCopyText =
    kitTab === 'email'
      ? selected.emailBody
      : kitTab === 'whatsapp'
      ? selected.whatsappBlurb
      : selected.checklist.map((item, i) => `${i + 1}. ${item}`).join('\n');

  const handleCopy = () => {
    void navigator.clipboard?.writeText(activeCopyText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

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
                  Proactive Planner + Simulation Proof
                </span>
                <h1 className="font-display text-[48px] sm:text-[72px] lg:text-[84px] text-black leading-[0.96] sm:leading-[0.92]">
                  CATCH-UP PLAN
                </h1>
              </div>
              <RocketSticker className="hidden sm:inline-flex" />
              <CoinSticker className="hidden md:inline-flex" />
            </div>
          </div>

          {/* Proof Banner */}
          <div className="rounded-[24px] bg-[#55db9c] border border-black p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-[14px] bg-white border border-black flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6 text-black" strokeWidth={2.2} />
              </div>
              <div>
                <p className="font-ui text-[16px] font-extrabold text-black leading-snug">
                  All Deficits Cleared in Simulation (0 Exam Blackout Collisions)
                </p>
                <p className="font-mono-tab text-[12px] font-semibold text-black/80 mt-0.5">
                  Verified by deterministic rules_engine.simulate_plan() v1.0
                </p>
              </div>
            </div>
            <span className="px-4 py-1.5 rounded-full bg-black text-white font-mono-tab text-[11px] font-bold uppercase shrink-0">
              Proven
            </span>
          </div>

          {/* Recommended Catch-Up Options */}
          <div className="space-y-4">
            <p className="font-ui text-[12px] font-bold uppercase tracking-[0.05em] text-black/75">
              Recommended Catch-Up Options (Select 1 to generate full Outreach Kit)
            </p>
            <div className="grid grid-cols-1 gap-4">
              {CATCH_UP_OPTIONS.map((opt) => {
                const isSelected = opt.id === selected.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedOptionId(opt.id)}
                    className={`w-full text-left rounded-[24px] border border-black p-6 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#ffd731]' : 'bg-white hover:bg-[#e9e9e9]'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="flex items-start gap-4">
                        <div
                          className={`mt-1 w-6 h-6 rounded-full border-2 border-black flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-black' : 'bg-white'
                          }`}
                        >
                          {isSelected && (
                            <span className="w-2.5 h-2.5 rounded-full bg-[#ffd731]" />
                          )}
                        </div>
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-3 py-0.5 rounded-full bg-[#5c4ade] text-white border border-black font-ui text-[10px] font-bold uppercase tracking-[0.04em]">
                              {opt.badge}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono-tab text-[11px] font-bold text-black">
                              <CalendarClock className="w-3.5 h-3.5" strokeWidth={2.2} />
                              {opt.date}
                            </span>
                            <span className="font-mono-tab text-[11px] font-semibold text-black/75">
                              Est. Prep: {opt.prepDays}
                            </span>
                          </div>
                          <h2 className="font-ui text-[19px] font-extrabold text-black leading-snug">
                            {opt.title}
                          </h2>
                          <p className="font-ui text-[14px] font-medium text-black/80">
                            {opt.detail}
                          </p>
                          <p className="font-mono-tab text-[12px] font-bold text-black pt-1">
                            Proves: {opt.proves}
                          </p>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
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
                T-7 to T+1 Checklist
              </button>
            </div>
          </div>

          <div className="sticker-card-lg bg-[#e9ccff] p-6 sm:p-8 space-y-4" style={{ backgroundColor: '#e9ccff' }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono-tab text-[12px] font-bold text-black">
                For: {selected.title}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="btn-slush-primary inline-flex items-center gap-1.5 px-5 py-2 text-[12px]"
              >
                <Copy className="w-3.5 h-3.5" strokeWidth={2.4} />
                {copied ? 'Copied!' : 'Copy Text'}
              </button>
            </div>

            {kitTab === 'checklist' ? (
              <div className="divide-y divide-black/20 rounded-[18px] bg-white border border-black overflow-hidden">
                {selected.checklist.map((stepText, idx) => (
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
                {activeCopyText}
              </pre>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

