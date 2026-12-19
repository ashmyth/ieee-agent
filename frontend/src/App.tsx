import { useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import {
  INITIAL_AUDIT_LEDGER,
  INITIAL_EVENTS,
  INITIAL_SPANS,
  OU_OPTIONS,
  RULE_TRAPS,
} from './data/mockData';
import { fetchHealth, fetchTelemetrySummary, fetchVToolsBaseline } from './services/api';
import type { AuditEntry, NavTab, OUOption, TelemetrySpan } from './types/ieee';
import { AuditTrustView } from './views/AuditTrustView';
import { CatchUpPlanView } from './views/CatchUpPlanView';
import { OverviewView } from './views/OverviewView';
import { ReportEventView } from './views/ReportEventView';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedOu, setSelectedOu] = useState<OUOption>(OU_OPTIONS[0]);
  const [traceOpen, setTraceOpen] = useState(false);
  const [backendLive, setBackendLive] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [resolvedBootcamp, setResolvedBootcamp] = useState(false);
  const [ledger, setLedger] = useState<AuditEntry[]>(INITIAL_AUDIT_LEDGER);
  const [spans, setSpans] = useState<TelemetrySpan[]>(INITIAL_SPANS);

  useEffect(() => {
    void (async () => {
      const health = await fetchHealth();
      setBackendLive(Boolean(health && health.status === 'ok'));
    })();
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    const baseline = await fetchVToolsBaseline(selectedOu.id);
    if (baseline) setBackendLive(true);
    await new Promise((r) => setTimeout(r, 450));
    setSyncing(false);
  };

  const handleRefreshTelemetry = async () => {
    const liveSpans = await fetchTelemetrySummary();
    if (liveSpans) setSpans(liveSpans);
  };

  const handleSealed = (officerName: string, officerId: string) => {
    setResolvedBootcamp(true);
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    setLedger((prev) => [
      {
        block: prev.length + 1,
        time: `${hh}:${mm}`,
        event: 'SIGN_OFF',
        detail: `Edge AI Bootcamp signed off by ${officerName}`,
        actor: `Officer #${officerId}`,
        hash: 'sha:9b41e02f8c7a',
      },
      ...prev,
    ]);
  };

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        ouOptions={OU_OPTIONS}
        selectedOu={selectedOu}
        onSelectOu={setSelectedOu}
        onOpenTrace={() => {
          setTraceOpen(true);
          void handleRefreshTelemetry();
        }}
        backendLive={backendLive}
      >
        {activeTab === 'overview' && (
          <OverviewView
            selectedOu={selectedOu}
            events={INITIAL_EVENTS}
            traps={RULE_TRAPS}
            onNavigate={setActiveTab}
            onSync={handleSync}
            syncing={syncing}
            resolvedBootcamp={resolvedBootcamp}
          />
        )}
        {activeTab === 'report' && <ReportEventView onSealed={handleSealed} />}
        {activeTab === 'plan' && <CatchUpPlanView />}
        {activeTab === 'trust' && <AuditTrustView ledger={ledger} />}
      </AppShell>

      <TelemetryDrawer
        open={traceOpen}
        onClose={() => setTraceOpen(false)}
        spans={spans}
        onRefresh={handleRefreshTelemetry}
        backendLive={backendLive}
      />
    </>
  );
}

export default App;
