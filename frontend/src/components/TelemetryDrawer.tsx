import { Activity, Cpu, RefreshCw, X } from 'lucide-react';
import type { TelemetrySpan, TelemetrySummaryResponse } from '../types/ieee';

interface TelemetryDrawerProps {
  open: boolean;
  onClose: () => void;
  telemetry: TelemetrySummaryResponse | null;
  sessionSpans: TelemetrySpan[];
  onRefresh: () => void;
  loading: boolean;
}

export function TelemetryDrawer({
  open,
  onClose,
  telemetry,
  sessionSpans,
  onRefresh,
  loading,
}: TelemetryDrawerProps) {
  if (!open) return null;

  const router = telemetry?.router;
  const totals = telemetry?.totals;
  const backendSpans = telemetry?.spans ?? [];
  const spans = [...sessionSpans, ...backendSpans.filter((b) => !sessionSpans.some((s) => s.name === b.name && s.durationMs === b.durationMs))].slice(0, 16);
  const totalTokens = (totals?.total_input_tokens ?? 0) + (totals?.total_output_tokens ?? 0);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Live OTel Telemetry and Cost"
    >
      <button
        type="button"
        onClick={onClose}
        className="flex-1 bg-black/40 cursor-pointer"
        aria-label="Close telemetry drawer"
      />
      <aside className="w-full max-w-[400px] h-full bg-white border-l border-black flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 bg-[#ffd731] border-b border-black">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[12px] bg-white border border-black flex items-center justify-center">
              <Activity className="w-4 h-4 text-black" strokeWidth={2.2} />
            </div>
            <div>
              <h2 className="font-ui text-[15px] font-bold text-black leading-tight">
                Live OTel Telemetry &amp; Cost
              </h2>
              <p className="font-mono-tab text-[11px] font-semibold text-black/80">
                {telemetry ? `${telemetry.span_count} recorded span(s)` : 'Loading backend spans...'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-black flex items-center justify-center hover:bg-[#e9e9e9] cursor-pointer"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4 text-black" strokeWidth={2.2} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-[#dceeff]">
          {/* Model Routing Card */}
          <div className="sticker-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-black" strokeWidth={2.2} />
              <span className="font-ui text-[12px] font-bold uppercase tracking-[0.032em]">
                Model Router
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-black/15">
              <span className="font-mono-tab text-[12px] font-semibold truncate pr-2">
                {router?.primary_model ?? '—'}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full border border-black font-ui text-[10px] font-bold uppercase tracking-[0.032em] shrink-0 ${
                  router?.live_llm_configured ? 'bg-[#55db9c]' : 'bg-[#ffd731]'
                }`}
              >
                {router?.live_llm_configured ? 'CONFIGURED' : 'NO API KEY'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-black/15">
              <span className="font-mono-tab text-[12px] font-semibold truncate pr-2">
                {router?.fallback_model ?? '—'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#e9ccff] border border-black font-ui text-[10px] font-bold uppercase tracking-[0.032em] shrink-0">
                {router?.fallback_triggered ? 'TRIGGERED' : 'FAILOVER'}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="font-ui text-[12px] font-bold text-black/70">Active Engine</span>
              <span className="font-mono-tab text-[11px] font-bold text-black truncate max-w-[200px]">
                {router?.active_model ?? '—'}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="font-ui text-[12px] font-bold text-black/70">
                Cumulative Run Cost
              </span>
              <span className="font-mono-tab text-[13px] font-bold text-black">
                ${(totals?.total_cost_usd ?? 0).toFixed(4)} | {totalTokens} tok
              </span>
            </div>
          </div>

          {/* Span List */}
          <div className="sticker-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-ui text-[12px] font-bold uppercase tracking-[0.032em]">
                Graph Spans
              </span>
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-black font-ui text-[11px] font-bold uppercase tracking-[0.032em] hover:bg-[#e9e9e9] cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} strokeWidth={2.2} />
                Refresh
              </button>
            </div>
            {spans.length === 0 ? (
              <p className="font-ui text-[12px] font-medium text-black/70 py-3">
                No graph spans recorded yet. Run an event verification workflow to capture live OTel spans.
              </p>
            ) : (
              <div className="divide-y divide-black/15">
                {spans.map((span, idx) => (
                  <div key={`${span.name}-${idx}`} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono-tab text-[12px] font-bold text-black truncate">
                        &gt; {span.name}
                      </p>
                      {span.meta && (
                        <p className="font-ui text-[11px] font-medium text-black/65">
                          {span.meta}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-tab text-[11px] font-semibold text-black/80">
                        {span.durationMs > 0 ? `${span.durationMs}ms` : '0ms'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full border border-black font-mono-tab text-[10px] font-bold uppercase ${
                          span.status === 'ERROR'
                            ? 'bg-[#fb4903] text-white'
                            : span.status === 'PAUSED'
                            ? 'bg-[#ffd731] text-black'
                            : 'bg-[#55db9c] text-black'
                        }`}
                      >
                        {span.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="sticker-card bg-[#5c4ade] text-white p-5 space-y-2" style={{ backgroundColor: '#5c4ade' }}>
            <p className="font-ui text-[11px] font-bold uppercase tracking-[0.032em] text-white">
              Zero-PII Guarantee
            </p>
            <p className="font-ui text-[13px] font-medium leading-snug text-white/95">
              Attendee CSVs are aggregated 100% locally. Only anonymous counts, anchor quotes, and scrubbed summaries touch external LLM APIs.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
