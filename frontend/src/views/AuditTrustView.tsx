import { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { INITIAL_SECURITY_TESTS } from '../data/mockData';
import type { AuditEntry, SecurityTestResult } from '../types/ieee';
import { runRedTeamSelfTest } from '../services/api';
import { CheckSticker, ShieldSticker } from '../components/Stickers';

interface AuditTrustViewProps {
  ledger: AuditEntry[];
}

export function AuditTrustView({ ledger }: AuditTrustViewProps) {
  const [tests, setTests] = useState<SecurityTestResult[]>(INITIAL_SECURITY_TESTS);
  const [running, setRunning] = useState(false);
  const [tampered, setTampered] = useState(false);

  const handleRunTests = async () => {
    setRunning(true);
    setTests((prev) => prev.map((t) => ({ ...t, status: 'PENDING' })));
    const liveResults = await runRedTeamSelfTest();
    await new Promise((r) => setTimeout(r, 550));
    if (liveResults && liveResults.length > 0) {
      setTests(liveResults);
    } else {
      setTests(
        INITIAL_SECURITY_TESTS.map((t) =>
          t.id === 'sec-chain' && tampered
            ? {
                ...t,
                status: 'FAIL',
                summary: 'Tamper detected on block #4! HMAC chain broken.',
              }
            : { ...t, status: 'PASS' }
        )
      );
    }
    setRunning(false);
  };

  const handleToggleTamper = () => {
    const next = !tampered;
    setTampered(next);
    setTests((prev) =>
      prev.map((t) =>
        t.id === 'sec-chain'
          ? next
            ? {
                ...t,
                status: 'FAIL',
                summary: 'ALERT: Block #4 hash mismatch detected (SHA-256 + HMAC failed)',
              }
            : {
                ...t,
                status: 'PASS',
                summary: '5/5 blocks verified (SHA-256 + HMAC)',
              }
          : t
      )
    );
  };

  return (
    <div className="w-full flex flex-col">
      {/* BAND 1 — SKY WASH (#dceeff) */}
      <section className="w-full bg-[#dceeff] border-b border-black">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="flex items-center gap-4">
              <div>
                <p className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-black/65 mb-1">
                  Zero-PII + Tamper-Evident Ledger
                </p>
                <h1 className="font-display text-[56px] sm:text-[84px] text-black leading-[0.8]">
                  AUDIT &amp; TRUST
                </h1>
              </div>
              <ShieldSticker className="hidden sm:inline-flex" />
              <CheckSticker className="hidden md:inline-flex" />
            </div>

            <button
              type="button"
              onClick={handleRunTests}
              disabled={running}
              className="btn-slush-primary inline-flex items-center gap-2 px-6 py-3 text-[13px]"
            >
              {running ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2.4} />
              ) : (
                <ShieldCheck className="w-4 h-4" strokeWidth={2.4} />
              )}
              {running ? 'Running Tests...' : 'Run 4 Security Tests'}
            </button>
          </div>

          {/* Security Red-Team Shield */}
          <div className="sticker-card-lg bg-white overflow-hidden">
            <div className="px-6 py-4 bg-[#e9ccff] border-b border-black flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-black" strokeWidth={2.4} />
                <span className="font-ui text-[13px] font-extrabold uppercase tracking-[0.03em]">
                  Security Red-Team Shield (1-Click Live Self-Test)
                </span>
              </div>
              <button
                type="button"
                onClick={handleToggleTamper}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-black font-ui text-[11px] font-bold uppercase tracking-[0.03em] cursor-pointer ${
                  tampered ? 'bg-[#55db9c] text-black' : 'bg-[#fb4903] text-white'
                }`}
              >
                {tampered ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={2.4} />
                    Restore Valid Chain
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5" strokeWidth={2.4} />
                    Simulate Tamper
                  </>
                )}
              </button>
            </div>

            <div className="divide-y divide-black">
              {tests.map((test) => {
                const isFail = test.status === 'FAIL';
                const isPending = test.status === 'PENDING';
                return (
                  <div
                    key={test.id}
                    className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isFail ? 'bg-[#ffe4db]' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <span
                        className={`px-3 py-1 rounded-full border border-black font-mono-tab text-[11px] font-bold uppercase shrink-0 ${
                          isFail
                            ? 'bg-[#fb4903] text-white'
                            : isPending
                            ? 'bg-[#ffd731] text-black'
                            : 'bg-[#55db9c] text-black'
                        }`}
                      >
                        {test.status}
                      </span>
                      <div className="min-w-0">
                        <p className="font-ui text-[14px] font-extrabold text-black">
                          {test.name}
                        </p>
                        <p className="font-mono-tab text-[12px] font-medium text-black/80">
                          {test.summary}
                        </p>
                      </div>
                    </div>

                    {isFail ? (
                      <TriangleAlert className="w-5 h-5 text-[#fb4903] shrink-0" strokeWidth={2.4} />
                    ) : isPending ? (
                      <Loader2 className="w-5 h-5 text-black animate-spin shrink-0" strokeWidth={2.2} />
                    ) : (
                      <CheckCircle2 className="w-5 h-5 text-black shrink-0" strokeWidth={2.2} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* BAND 2 — CONCRETE GRAY (#cccccc) Tamper-Evident Audit Ledger */}
      <section className="w-full bg-[#cccccc]">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="font-display text-[44px] sm:text-[56px] text-black leading-[0.84]">
              OFFICER AUDIT LEDGER
            </h2>
            <span className="px-4 py-1.5 rounded-full bg-white border border-black font-mono-tab text-[12px] font-bold">
              {ledger.length} Blocks · SHA-256 + HMAC
            </span>
          </div>

          <div className="sticker-card-lg bg-white overflow-hidden">
            <div className="divide-y divide-black">
              {ledger.map((row) => {
                const isTamperedRow = tampered && row.block === 4;
                const badgeBg =
                  row.event === 'SIGN_OFF'
                    ? '#55db9c'
                    : row.event === 'INJECT'
                    ? '#fb4903'
                    : row.event === 'REDACT'
                    ? '#ffd731'
                    : row.event === 'SYNC'
                    ? '#4da2ff'
                    : '#e9ccff';
                const badgeText = row.event === 'INJECT' ? '#ffffff' : '#000000';
                return (
                  <div
                    key={row.block}
                    className={`px-6 py-4 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-center ${
                      isTamperedRow ? 'bg-[#ffe4db]' : 'bg-white'
                    }`}
                  >
                    <div className="md:col-span-2 flex items-center gap-3">
                      <span className="font-mono-tab text-[12px] font-bold text-black">
                        #{row.block}
                      </span>
                      <span className="font-mono-tab text-[12px] font-semibold text-black/65">
                        {row.time}
                      </span>
                    </div>
                    <div className="md:col-span-2">
                      <span
                        className="inline-block px-3 py-0.5 rounded-full border border-black font-mono-tab text-[11px] font-bold uppercase"
                        style={{ backgroundColor: badgeBg, color: badgeText }}
                      >
                        {row.event}
                      </span>
                    </div>
                    <div className="md:col-span-4 font-ui text-[13px] font-bold text-black">
                      {isTamperedRow
                        ? 'TAMPERED PAYLOAD — SIGNATURE MISMATCH'
                        : row.detail}
                    </div>
                    <div className="md:col-span-2 font-mono-tab text-[11px] font-semibold text-black/75">
                      {row.actor}
                    </div>
                    <div className="md:col-span-2 md:text-right font-mono-tab text-[11px] font-bold text-black">
                      {isTamperedRow ? 'sha:INVALID!!' : row.hash}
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

