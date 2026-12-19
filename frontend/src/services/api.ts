import type { SecurityTestResult, TelemetrySpan } from '../types/ieee';

const API_BASE = '/api/v1';

export interface BackendHealth {
  status: string;
  service: string;
  live_llm_configured: boolean;
}

export async function fetchHealth(): Promise<BackendHealth | null> {
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    return (await res.json()) as BackendHealth;
  } catch {
    return null;
  }
}

export async function fetchVToolsBaseline(ouPreset = 'mec_sb_cs') {
  try {
    const res = await fetch(
      `${API_BASE}/vtools/baseline?ou_preset=${encodeURIComponent(ouPreset)}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function runRedTeamSelfTest(): Promise<SecurityTestResult[] | null> {
  try {
    const res = await fetch(`${API_BASE}/security/redteam-selftest`, {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const checks = Array.isArray(data?.checks) ? data.checks : [];
    if (checks.length === 0) return null;
    return checks.map((c: Record<string, unknown>, idx: number) => ({
      id: String(c.id ?? `sec-${idx}`),
      name: String(c.name ?? 'Security Check'),
      summary: String(c.detail ?? c.summary ?? 'Verified'),
      status: c.passed === false ? 'FAIL' : 'PASS',
    }));
  } catch {
    return null;
  }
}

export async function fetchTelemetrySummary(): Promise<TelemetrySpan[] | null> {
  try {
    const res = await fetch(`${API_BASE}/telemetry/summary`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data?.spans) || data.spans.length === 0) return null;
    return data.spans.slice(0, 8).map((s: Record<string, unknown>) => ({
      name: String(s.name ?? 'span'),
      durationMs: Number(s.duration_ms ?? 0),
      status: String(s.status ?? 'OK').toUpperCase() === 'PAUSED' ? 'PAUSED' : 'OK',
      meta: typeof s.node === 'string' ? s.node : undefined,
    }));
  } catch {
    return null;
  }
}

export async function startDemoRunBackend(ouPreset = 'mec_sb_cs'): Promise<{
  thread_id: string;
  stream_url: string;
} | null> {
  try {
    const res = await fetch(`${API_BASE}/runs/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ou_preset: ouPreset, force_offline_vtools: true }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

