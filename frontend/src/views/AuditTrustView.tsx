import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import {
  fetchAuditLedger,
  runRedTeamSelfTest,
  simulateAuditTamper,
} from '../services/api';
import type {
  AuditLedgerResponse,
  ImmutableAuditSeal,
  SecurityTestResult,
  TamperSimulationResult,
} from '../types/ieee';
import { CheckSticker, ShieldSticker } from '../components/Stickers';

interface AuditTrustViewProps {
  ledgerVersion: number;
  sessionSeals: ImmutableAuditSeal[];
}

export function AuditTrustView({ ledgerVersion, sessionSeals }: AuditTrustViewProps) {
  const [tests, setTests] = useState<SecurityTestResult[]>([]);
  const [runningTests, setRunningTests] = useState(false);
  const [ledgerData, setLedgerData] = useState<AuditLedgerResponse | null>(null);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [tamperResult, setTamperResult] = useState<TamperSimulationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadLedger = useCallback(async () => {
    setLoadingLedger(true);
    try {
      const data = await fetchAuditLedger();
      setLedgerData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit ledger');
    } finally {
      setLoadingLedger(false);
    }
  }, []);

  const handleRunTests = useCallback(async () => {
    setRunningTests(true);
    setError(null);
    try {
      const liveResults = await runRedTeamSelfTest();
      setTests(liveResults);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Red-Team self-test failed');
    } finally {
      setRunningTests(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!active) return;
      await Promise.all([loadLedger(), handleRunTests()]);
    })();
    return () => {
      active = false;
    };
  }, [ledgerVersion, loadLedger, handleRunTests]);

  const handleToggleTamper = async () => {
    setError(null);
    if (tamperResult) {
      setTamperResult(null);
      await loadLedger();
      return;
    }
    try {
      const res = await simulateAuditTamper();
      setTamperResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tamper probe failed');
    }
  };

  const backendEntries = ledgerData?.entries ?? [];
  const seenIds = new Set(backendEntries.map((e) => e.audit_id));
  const entries = [
    ...sessionSeals.filter((s) => !seenIds.has(s.audit_id)),
    ...backendEntries,
  ];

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
              disabled={runningTests}
              className="btn-slush-primary inline-flex items-center gap-2 px-6 py-3 text-[13px]"
            >
              {runningTests ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2.4} />
              ) : (
                <ShieldCheck className="w-4 h-4" strokeWidth={2.4} />
              )}
              {runningTests ? 'Running Tests...' : 'Run 4 Security Tests'}
            </button>
          </div>

          {error && (
            <div className="rounded-[20px] bg-[#fb4903] text-white border border-black p-4 font-ui text-[13px] font-bold">
              {error}
            </div>
          )}

          {/* Security Red-Team Shield */}
          <div className="sticker-card-lg bg-white overflow-hidden">
            <div className="px-6 py-4 bg-[#e9ccff] border-b border-black flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-black" strokeWidth={2.4} />
                <span className="font-ui text-[13px] font-extrabold uppercase tracking-[0.03em]">
                  Security Red-Team Shield (Live Backend Verification)
                </span>
              </div>
              <button
                type="button"
                onClick={handleToggleTamper}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-black font-ui text-[11px] font-bold uppercase tracking-[0.03em] cursor-pointer ${
                  tamperResult ? 'bg-[#55db9c] text-black' : 'bg-[#fb4903] text-white'
                }`}
              >
                {tamperResult ? (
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

            {tamperResult && (
              <div className="px-6 py-4 bg-[#ffe4db] border-b border-black space-y-1">
                <p className="font-ui text-[13px] font-extrabold text-[#fb4903]">
                  Cryptographic Tamper Proof Verified (Non-Destructive Server Check)
                </p>
                <p className="font-mono-tab text-[12px] font-semibold text-black">
                  {tamperResult.message} · Seal: {tamperResult.tampered_audit_id}
                  {tamperResult.ephemeral_probe ? ' (tested on ephemeral probe since 0 officer seals persisted yet)' : ''}
                </p>
              </div>
            )}

            <div className="divide-y divide-black">
              {tests.length === 0 ? (
                <div className="px-6 py-6 font-ui text-[13px] font-semibold text-black/70">
                  {runningTests ? 'Running live OWASP LLM security checks...' : 'Click Run 4 Security Tests above.'}
                </div>
              ) : (
                tests.map((test) => {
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
                })
              )}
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
            <span
              className={`px-4 py-1.5 rounded-full border border-black font-mono-tab text-[12px] font-bold ${
                tamperResult || ledgerData?.valid === false
                  ? 'bg-[#fb4903] text-white'
                  : 'bg-white text-black'
              }`}
            >
              {loadingLedger
                ? 'Verifying chain...'
                : tamperResult
                ? `TAMPER SIMULATED · BLOCK #${tamperResult.tampered_block_number} BROKEN`
                : `${ledgerData?.blocks ?? 0} Block(s) · ${ledgerData?.message ?? 'SHA-256 + HMAC'}`}
            </span>
          </div>

          <div className="sticker-card-lg bg-white overflow-hidden">
            {entries.length === 0 ? (
              <div className="px-6 py-8 font-ui text-[14px] font-semibold text-black/75">
                No officer sign-off seals recorded yet. Complete the Report Event wizard (Step 4 Officer Sign-Off) to append the genesis cryptographic SHA-256 + HMAC audit block.
              </div>
            ) : (
              <div className="divide-y divide-black">
                {entries.map((row, idx) => {
                  const blockNum = entries.length - idx;
                  const isTamperedRow = tamperResult?.tampered_audit_id === row.audit_id;
                  const timeStr = new Date(row.approved_at_utc).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <div
                      key={row.audit_id}
                      className={`px-6 py-4 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-center ${
                        isTamperedRow ? 'bg-[#ffe4db]' : 'bg-white'
                      }`}
                    >
                      <div className="md:col-span-2 flex items-center gap-3">
                        <span className="font-mono-tab text-[12px] font-bold text-black">
                          #{blockNum}
                        </span>
                        <span className="font-mono-tab text-[12px] font-semibold text-black/65">
                          {timeStr}
                        </span>
                      </div>
                      <div className="md:col-span-3">
                        <span
                          className="inline-block max-w-full truncate px-2.5 py-0.5 rounded-full border border-black font-mono-tab text-[10px] font-bold uppercase"
                          style={{ backgroundColor: '#55db9c', color: '#000000' }}
                          title={row.action_type}
                        >
                          {row.action_type}
                        </span>
                      </div>
                      <div className="md:col-span-3 font-ui text-[13px] font-bold text-black min-w-0 break-words">
                        {isTamperedRow
                          ? 'TAMPERED PAYLOAD — SIGNATURE MISMATCH'
                          : `Thread ${row.workflow_thread_id} · ${row.officer_role}`}
                      </div>
                      <div className="md:col-span-2 font-mono-tab text-[11px] font-semibold text-black/75">
                        {row.approved_by_name} (#{row.approved_by_ieee_member_id})
                      </div>
                      <div className="md:col-span-2 md:text-right font-mono-tab text-[11px] font-bold text-black">
                        {isTamperedRow ? 'sha:INVALID!!' : `sha:${row.audit_seal_sha256.slice(0, 12)}`}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
