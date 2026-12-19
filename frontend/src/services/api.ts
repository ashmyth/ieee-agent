import type {
  AuditLedgerResponse,
  BaselineResponse,
  CatchUpPlanResponse,
  OUPreset,
  PlanSimulationProof,
  PlannedCatchUpEvent,
  SecurityTestResult,
  TamperSimulationResult,
  TelemetrySummaryResponse,
} from '../types/ieee';

export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

export interface BackendHealth {
  status: string;
  service: string;
  live_llm_configured: boolean;
  primary_model: string;
  fallback_model: string;
  serverless: boolean;
}

async function parseErrorDetail(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === 'string') return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail.map((d: Record<string, unknown>) => String(d.msg ?? JSON.stringify(d))).join('; ');
    }
    return JSON.stringify(data);
  } catch {
    return `${res.status} ${res.statusText}`;
  }
}

export async function fetchHealth(): Promise<BackendHealth | null> {
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    return (await res.json()) as BackendHealth;
  } catch {
    return null;
  }
}

export async function fetchOuPresets(): Promise<OUPreset[]> {
  const res = await fetch(`${API_BASE}/ou-presets`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(await parseErrorDetail(res));
  const data = await res.json();
  return Array.isArray(data?.presets) ? (data.presets as OUPreset[]) : [];
}

export async function fetchVToolsBaseline(
  ouPreset: string,
  forceOffline: boolean
): Promise<BaselineResponse> {
  const res = await fetch(
    `${API_BASE}/vtools/baseline?ou_preset=${encodeURIComponent(ouPreset)}&force_offline=${forceOffline}`,
    { signal: AbortSignal.timeout(10000) }
  );
  if (!res.ok) throw new Error(await parseErrorDetail(res));
  return (await res.json()) as BaselineResponse;
}

export async function fetchCatchUpPlan(
  ouPreset: string,
  forceOffline: boolean
): Promise<CatchUpPlanResponse> {
  const res = await fetch(
    `${API_BASE}/catchup/plan?ou_preset=${encodeURIComponent(ouPreset)}&force_offline=${forceOffline}`,
    { signal: AbortSignal.timeout(10000) }
  );
  if (!res.ok) throw new Error(await parseErrorDetail(res));
  return (await res.json()) as CatchUpPlanResponse;
}

export async function simulateCatchUpPlan(
  ouPreset: string,
  forceOffline: boolean,
  proposedEvents: PlannedCatchUpEvent[]
): Promise<{
  simulation_proof: PlanSimulationProof;
  action_kit: { speaker_invite_email?: string; whatsapp_promo?: string; checklist?: string };
}> {
  const res = await fetch(`${API_BASE}/catchup/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ou_preset: ouPreset,
      force_offline: forceOffline,
      proposed_events: proposedEvents,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(await parseErrorDetail(res));
  return await res.json();
}

export async function runRedTeamSelfTest(): Promise<SecurityTestResult[]> {
  const res = await fetch(`${API_BASE}/security/redteam-selftest`, {
    method: 'POST',
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(await parseErrorDetail(res));
  const data = await res.json();
  const checks = Array.isArray(data?.checks) ? data.checks : [];
  return checks.map((c: Record<string, unknown>, idx: number) => ({
    id: String(c.id ?? `sec-${idx}`),
    name: String(c.title ?? c.name ?? 'Security Check'),
    summary: String(c.detail ?? c.summary ?? 'Verified'),
    status: c.passed === false ? 'FAIL' : 'PASS',
    scrubbed_preview: typeof c.scrubbed_preview === 'string' ? c.scrubbed_preview : undefined,
  }));
}

export async function fetchAuditLedger(): Promise<AuditLedgerResponse> {
  const res = await fetch(`${API_BASE}/audit/ledger`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(await parseErrorDetail(res));
  return (await res.json()) as AuditLedgerResponse;
}

export async function simulateAuditTamper(blockIndex?: number): Promise<TamperSimulationResult> {
  const res = await fetch(`${API_BASE}/audit/simulate-tamper`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(blockIndex !== undefined ? { block_index: blockIndex } : {}),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(await parseErrorDetail(res));
  return (await res.json()) as TamperSimulationResult;
}

export async function fetchTelemetrySummary(): Promise<TelemetrySummaryResponse> {
  const res = await fetch(`${API_BASE}/telemetry/summary`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(await parseErrorDetail(res));
  const data = await res.json();
  const rawSpans = Array.isArray(data?.spans) ? data.spans : [];
  return {
    span_count: Number(data?.span_count ?? rawSpans.length),
    spans: rawSpans.slice(-15).reverse().map((s: Record<string, unknown>) => {
      const attrs = (s.attributes ?? {}) as Record<string, unknown>;
      const rawStatus = String(s.status ?? 'OK').toUpperCase();
      const status =
        rawStatus === 'ERROR'
          ? 'ERROR'
          : rawStatus === 'PAUSED'
          ? 'PAUSED'
          : rawStatus === 'OK'
          ? 'OK'
          : 'UNSET';
      const nodeLabel = typeof attrs['ieee.node'] === 'string' ? attrs['ieee.node'] : undefined;
      return {
        name: String(s.name ?? 'span'),
        durationMs: Number(s.duration_ms ?? 0),
        status,
        meta: nodeLabel ? `node: ${nodeLabel}` : undefined,
        timestampUtc: typeof s.timestamp_utc === 'string' ? s.timestamp_utc : undefined,
      };
    }),
    router: data.router,
    totals: data.totals,
  };
}

/** Resize oversized images client-side so multipart uploads fit comfortably inside Vercel 4.5MB limit. */
export async function compressImageIfNeeded(file: File, maxBytes = 1_800_000): Promise<File> {
  if (file.size <= maxBytes) return file;
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.png'), { type: 'image/png' }));
        },
        'image/png',
        0.9
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}
