import { useCallback, useState } from 'react';
import { API_BASE, compressImageIfNeeded } from '../services/api';
import type {
  AttendanceSummary,
  ComplianceReport,
  HumanReviewRequest,
  ImmutableAuditSeal,
  PipelineStage,
  PlanSimulationProof,
  SelfEvalVerdict,
  TelemetrySpan,
} from '../types/ieee';

interface SSEEnvelope {
  event_type: string;
  thread_id: string;
  node?: string | null;
  payload: Record<string, unknown>;
}

const STAGE_ORDER: { id: string; label: string }[] = [
  { id: 'intake_guard', label: '1. Security & Privacy Gate' },
  { id: 'vtools_sync', label: '2. IEEE vTools v8 Baseline Sync' },
  { id: 'extract_artifacts', label: '3. Multimodal Extraction (CaMeL)' },
  { id: 'self_eval_extraction', label: '4. Two-Tier VReAct Self-Evaluation' },
];

function initialStages(): PipelineStage[] {
  return STAGE_ORDER.map((s, idx) => ({
    id: s.id,
    label: s.label,
    durationMs: 0,
    status: idx === 0 ? 'running' : 'pending',
    bullets: [],
  }));
}

function summarizeNodeBullets(node: string, payload: Record<string, unknown>): string[] {
  if (node === 'intake_guard') {
    const bullets: string[] = [];
    const csv = payload.csv_summary as AttendanceSummary | undefined;
    if (csv) {
      bullets.push(
        `CSV aggregated locally: ${csv.ieee_member_count} IEEE, ${csv.guest_count} Guests, ${csv.duplicate_rows_removed} dupes, ${csv.absentees_filtered} absentees`
      );
      if (csv.quarantined_injection_rows > 0) {
        bullets.push(`${csv.quarantined_injection_rows} CSV prompt-injection row(s) quarantined`);
      }
    } else {
      bullets.push('No attendance CSV attached');
    }
    const pii = (payload.pii_masked_counts ?? {}) as Record<string, number>;
    const piiTotal = Object.values(pii).reduce((a, b) => a + b, 0);
    bullets.push(`Notes scrubbed (${piiTotal} PII entities masked before LLM egress)`);
    if (payload.injection_quarantined) {
      const rules = (payload.injection_rules_hit as string[] | undefined) ?? [];
      bullets.push(`Quarantined suspicious note lines (${rules.join(', ')})`);
    }
    return bullets;
  }
  if (node === 'vtools_sync') {
    return [`Baseline source: ${String(payload.vtools_source ?? 'OFFLINE_SNAPSHOT')}`];
  }
  if (node === 'extract_artifacts') {
    const tel = (payload.llm_telemetry ?? {}) as Record<string, unknown>;
    const model = String(tel.model ?? 'local-parser');
    const tok = Number(tel.input_tokens ?? 0) + Number(tel.output_tokens ?? 0);
    return [
      `Extractor: ${model}${tok > 0 ? ` (${tok} tokens)` : ''}`,
      'Assembled AttributedField provenance schema',
    ];
  }
  if (node === 'self_eval_extraction') {
    const verdict = payload.self_eval_verdict as SelfEvalVerdict | undefined;
    if (!verdict) return ['Completed VReAct verification'];
    const bullets = [
      `Overall score: ${verdict.overall_score.toFixed(2)} (${verdict.issues.length} issue(s) flagged)`,
    ];
    for (const iss of verdict.issues.slice(0, 4)) {
      bullets.push(`${iss.gate_name}: ${iss.message}`);
    }
    return bullets;
  }
  return [`Completed ${node}`];
}

async function consumePostSSE(
  res: Response,
  onEvent: (env: SSEEnvelope) => void
): Promise<void> {
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const errData = await res.json();
      if (typeof errData?.detail === 'string') msg = errData.detail;
    } catch {
      // ignore non-json
    }
    throw new Error(msg);
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error('Streaming response body unavailable');

  const decoder = new TextDecoder();
  let buffer = '';
  let runErrorMsg: string | null = null;

  const processFrame = (frame: string) => {
    const dataLines = frame
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim());
    if (dataLines.length === 0) return;
    const jsonStr = dataLines.join('\n');
    if (!jsonStr || jsonStr === '{}') return;
    try {
      const parsed = JSON.parse(jsonStr) as SSEEnvelope;
      if (parsed.event_type) {
        onEvent(parsed);
        if (parsed.event_type === 'run.error') {
          runErrorMsg = String(parsed.payload?.error ?? 'Workflow execution failed');
        }
      }
    } catch {
      // ignore keepalive/partial ping
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? '';
    for (const frame of frames) {
      processFrame(frame);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const frame of buffer.split(/\r?\n\r?\n/)) {
      if (frame.trim()) processFrame(frame);
    }
  }
  if (runErrorMsg) {
    throw new Error(runErrorMsg);
  }
}

export function useAgentStream(options?: {
  onInterrupt?: (req: HumanReviewRequest) => void;
}) {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stages, setStages] = useState<PipelineStage[]>(initialStages());
  const [modelName, setModelName] = useState<string>('Pending...');
  const [activeInterrupt, setActiveInterrupt] = useState<HumanReviewRequest | null>(null);
  const [stateToken, setStateToken] = useState<string | null>(null);
  const [vtoolsExport, setVtoolsExport] = useState<Record<string, unknown> | null>(null);
  const [annualReportMarkdown, setAnnualReportMarkdown] = useState<string>('');
  const [projectedCompliance, setProjectedCompliance] = useState<ComplianceReport | null>(null);
  const [planProof, setPlanProof] = useState<PlanSimulationProof | null>(null);
  const [auditSeal, setAuditSeal] = useState<ImmutableAuditSeal | null>(null);
  const [workflowStatus, setWorkflowStatus] = useState<string>('IDLE');
  const [sessionSpans, setSessionSpans] = useState<TelemetrySpan[]>([]);

  const onInterruptCb = options?.onInterrupt;

  const handleEnvelope = useCallback((env: SSEEnvelope) => {
    setThreadId(env.thread_id);
    if (env.event_type === 'run.error') {
      setError(String(env.payload?.error ?? 'Workflow execution failed'));
      setRunning(false);
      setWorkflowStatus('ERROR');
      return;
    }

    if (env.event_type === 'node.completed' && env.node) {
      const node = env.node;
      const p = env.payload;
      if (p.llm_telemetry && typeof (p.llm_telemetry as Record<string, unknown>).model === 'string') {
        setModelName(String((p.llm_telemetry as Record<string, unknown>).model));
      }
      if (p.projected_compliance) {
        setProjectedCompliance(p.projected_compliance as ComplianceReport);
      }
      if (p.plan_simulation_proof) {
        setPlanProof(p.plan_simulation_proof as PlanSimulationProof);
      }
      if (p.vtools_export) {
        setVtoolsExport(p.vtools_export as Record<string, unknown>);
      }
      if (typeof p.annual_report_markdown === 'string') {
        setAnnualReportMarkdown(p.annual_report_markdown);
      }
      if (typeof p.workflow_status === 'string') {
        setWorkflowStatus(p.workflow_status);
      }

      const durationMs = Number(p.duration_ms ?? 0);
      setSessionSpans((prev) => [
        {
          name: `graph.${node}`,
          durationMs,
          status: 'OK',
          meta: `node: ${node}`,
        },
        ...prev,
      ]);
      const bullets = summarizeNodeBullets(node, p);
      setStages((prev) => {
        const idx = prev.findIndex((s) => s.id === node);
        if (idx === -1) return prev;
        return prev.map((s, i) => {
          if (i === idx) return { ...s, status: 'done', durationMs, bullets };
          if (i === idx + 1 && s.status === 'pending') return { ...s, status: 'running' };
          return s;
        });
      });
    }

    if (env.event_type === 'hitl.interrupt') {
      const req = env.payload as unknown as HumanReviewRequest;
      setActiveInterrupt(req);
      if (req.state_token) setStateToken(req.state_token);
      setStages((prev) =>
        prev.map((s, i) =>
          i === prev.length - 1 ? { ...s, status: 'paused' } : s
        )
      );
      setRunning(false);
      setWorkflowStatus(req.checkpoint);
      onInterruptCb?.(req);
    }

    if (env.event_type === 'run.completed') {
      const p = env.payload;
      if (p.audit_seal) setAuditSeal(p.audit_seal as ImmutableAuditSeal);
      if (p.vtools_export) setVtoolsExport(p.vtools_export as Record<string, unknown>);
      if (typeof p.annual_report_markdown === 'string') {
        setAnnualReportMarkdown(p.annual_report_markdown);
      }
      if (p.projected_compliance) {
        setProjectedCompliance(p.projected_compliance as ComplianceReport);
      }
      if (typeof p.workflow_status === 'string') setWorkflowStatus(p.workflow_status);
      setActiveInterrupt(null);
      setRunning(false);
    }
  }, [onInterruptCb]);

  const startRun = useCallback(
    async (params: {
      ouPreset: string;
      forceOffline: boolean;
      whatsappText: string;
      posterFile?: File | null;
      csvFile?: File | null;
      linkedEventId?: string | null;
    }) => {
      setRunning(true);
      setError(null);
      setActiveInterrupt(null);
      setAuditSeal(null);
      setVtoolsExport(null);
      setAnnualReportMarkdown('');
      setProjectedCompliance(null);
      setPlanProof(null);
      setStages(initialStages());
      setModelName('Connecting...');
      setWorkflowStatus('RUNNING');

      try {
        const fd = new FormData();
        fd.append('ou_preset', params.ouPreset);
        fd.append('force_offline_vtools', String(params.forceOffline));
        fd.append('whatsapp_text', params.whatsappText);
        fd.append('stream', 'true');
        if (params.linkedEventId) fd.append('linked_event_id', params.linkedEventId);
        if (params.posterFile) {
          const compressed = await compressImageIfNeeded(params.posterFile);
          fd.append('poster', compressed);
        }
        if (params.csvFile) {
          fd.append('attendance_csv', params.csvFile);
        }

        const res = await fetch(`${API_BASE}/runs`, {
          method: 'POST',
          headers: { Accept: 'text/event-stream' },
          body: fd,
        });
        await consumePostSSE(res, handleEnvelope);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to run agent pipeline');
        setRunning(false);
        setStages((prev) =>
          prev.map((s) => (s.status === 'running' ? { ...s, status: 'error' } : s))
        );
      }
    },
    [handleEnvelope]
  );

  const resumeCheckpoint = useCallback(
    async (
      checkpoint: 'CHECKPOINT_1_EXTRACTION' | 'CHECKPOINT_2_SIGNOFF',
      decision: Record<string, unknown>
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!threadId) return { ok: false, error: 'Missing active workflow thread_id' };
      setRunning(true);
      setError(null);
      try {
        const res = await fetch(`${API_BASE}/runs/${encodeURIComponent(threadId)}/verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({
            checkpoint,
            decision,
            stream: true,
            state_token: stateToken,
          }),
        });
        await consumePostSSE(res, handleEnvelope);
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Verification failed';
        setError(msg);
        setRunning(false);
        return { ok: false, error: msg };
      }
    },
    [threadId, stateToken, handleEnvelope]
  );

  const resetRun = useCallback(() => {
    setThreadId(null);
    setRunning(false);
    setError(null);
    setStages(initialStages());
    setActiveInterrupt(null);
    setStateToken(null);
    setVtoolsExport(null);
    setAnnualReportMarkdown('');
    setProjectedCompliance(null);
    setPlanProof(null);
    setAuditSeal(null);
    setWorkflowStatus('IDLE');
  }, []);

  return {
    threadId,
    running,
    error,
    stages,
    modelName,
    activeInterrupt,
    vtoolsExport,
    annualReportMarkdown,
    projectedCompliance,
    planProof,
    auditSeal,
    workflowStatus,
    sessionSpans,
    startRun,
    resumeCheckpoint,
    resetRun,
  };
}
