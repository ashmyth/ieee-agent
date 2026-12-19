import { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import {
  fetchOuPresets,
  fetchTelemetrySummary,
  fetchVToolsBaseline,
} from './services/api';
import type {
  BaselineResponse,
  ComplianceReport,
  ImmutableAuditSeal,
  NavTab,
  NormalizedVToolsEvent,
  OUPreset,
  TelemetrySpan,
  TelemetrySummaryResponse,
} from './types/ieee';
import { AuditTrustView } from './views/AuditTrustView';
import { CatchUpPlanView } from './views/CatchUpPlanView';
import { OverviewView } from './views/OverviewView';
import { ReportEventView } from './views/ReportEventView';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [ouOptions, setOuOptions] = useState<OUPreset[]>([]);
  const [selectedOu, setSelectedOu] = useState<OUPreset | null>(null);
  const [forceOffline, setForceOffline] = useState(false);

  const [baseline, setBaseline] = useState<BaselineResponse | null>(null);
  const [baselineLoading, setBaselineLoading] = useState(false);
  const [baselineError, setBaselineError] = useState<string | null>(null);

  const [projectedCompliance, setProjectedCompliance] = useState<ComplianceReport | null>(null);
  const [linkedEvent, setLinkedEvent] = useState<NormalizedVToolsEvent | null>(null);
  const [ledgerVersion, setLedgerVersion] = useState(0);
  const [sessionSeals, setSessionSeals] = useState<ImmutableAuditSeal[]>([]);
  const [sessionSpans, setSessionSpans] = useState<TelemetrySpan[]>([]);

  const [traceOpen, setTraceOpen] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetrySummaryResponse | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const presets = await fetchOuPresets();
        setOuOptions(presets);
        if (presets.length > 0) {
          setSelectedOu(presets[0]);
        }
      } catch (err) {
        setBaselineError(err instanceof Error ? err.message : 'Failed to load OU presets');
      }
    })();
  }, []);

  const loadBaseline = useCallback(async (ouId: string, offline: boolean) => {
    setBaselineLoading(true);
    setBaselineError(null);
    try {
      const data = await fetchVToolsBaseline(ouId, offline);
      setBaseline(data);
    } catch (err) {
      setBaselineError(err instanceof Error ? err.message : 'Failed to sync vTools baseline');
    } finally {
      setBaselineLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedOu) return;
    let active = true;
    const ouId = selectedOu.id;
    const offline = forceOffline;
    void Promise.resolve().then(async () => {
      if (!active) return;
      await loadBaseline(ouId, offline);
    });
    return () => {
      active = false;
    };
  }, [selectedOu, forceOffline, loadBaseline]);

  const handleSync = async () => {
    if (!selectedOu) return;
    await loadBaseline(selectedOu.id, forceOffline);
  };

  const handleRefreshTelemetry = async () => {
    setTelemetryLoading(true);
    try {
      const summary = await fetchTelemetrySummary();
      setTelemetry(summary);
    } catch {
      // keep previous snapshot on transient failure
    } finally {
      setTelemetryLoading(false);
    }
  };

  const handleFixUnreportedEvent = (ev: NormalizedVToolsEvent) => {
    setLinkedEvent(ev);
    setActiveTab('report');
  };

  const handleSealed = useCallback(
    (seal: ImmutableAuditSeal, projected: ComplianceReport | null) => {
      if (projected) setProjectedCompliance(projected);
      setSessionSeals((prev) =>
        prev.some((s) => s.audit_id === seal.audit_id) ? prev : [seal, ...prev]
      );
      setLedgerVersion((v) => v + 1);
    },
    []
  );

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        ouOptions={ouOptions}
        selectedOu={selectedOu}
        onSelectOu={(ou) => {
          setProjectedCompliance(null);
          setSelectedOu(ou);
        }}
        onOpenTrace={() => {
          setTraceOpen(true);
          void handleRefreshTelemetry();
        }}
        vtoolsSource={baseline?.vtools_source ?? null}
        forceOffline={forceOffline}
        onToggleForceOffline={() => {
          setProjectedCompliance(null);
          setForceOffline((v) => !v);
        }}
        compliance={projectedCompliance ?? baseline?.compliance ?? null}
      >
        {activeTab === 'overview' && (
          <OverviewView
            selectedOu={selectedOu}
            baseline={baseline}
            projectedCompliance={projectedCompliance}
            loading={baselineLoading}
            error={baselineError}
            onNavigate={setActiveTab}
            onFixUnreportedEvent={handleFixUnreportedEvent}
            onSync={handleSync}
            syncing={baselineLoading}
          />
        )}
        <div className={activeTab === 'report' ? 'block' : 'hidden'}>
          <ReportEventView
            key={linkedEvent?.event_id ?? 'new-event'}
            selectedOu={selectedOu}
            forceOffline={forceOffline}
            linkedEvent={linkedEvent}
            onClearLinkedEvent={() => setLinkedEvent(null)}
            onSealed={handleSealed}
            onSpansUpdated={setSessionSpans}
          />
        </div>
        {activeTab === 'plan' && (
          <CatchUpPlanView selectedOu={selectedOu} forceOffline={forceOffline} />
        )}
        {activeTab === 'trust' && (
          <AuditTrustView ledgerVersion={ledgerVersion} sessionSeals={sessionSeals} />
        )}
      </AppShell>

      <TelemetryDrawer
        open={traceOpen}
        onClose={() => setTraceOpen(false)}
        telemetry={telemetry}
        sessionSpans={sessionSpans}
        onRefresh={handleRefreshTelemetry}
        loading={telemetryLoading}
      />
    </>
  );
}

export default App;
