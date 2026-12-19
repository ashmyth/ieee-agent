import type { ReactNode } from 'react';
import {
  Activity,
  Building2,
  ChevronDown,
  FileUp,
  GitBranch,
  LayoutDashboard,
  Plus,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ComplianceReport, NavTab, OUPreset, VToolsSource } from '../types/ieee';
import { MarqueeBanner } from './MarqueeBanner';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  ouOptions: OUPreset[];
  selectedOu: OUPreset | null;
  onSelectOu: (ou: OUPreset) => void;
  onOpenTrace: () => void;
  vtoolsSource: VToolsSource | null;
  forceOffline: boolean;
  onToggleForceOffline: () => void;
  compliance: ComplianceReport | null;
  children: ReactNode;
}

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: typeof LayoutDashboard; accent: string }[] = [
  { id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard, accent: '#4da2ff' },
  { id: 'report', label: 'Report Event', shortLabel: 'Report', icon: FileUp, accent: '#55db9c' },
  { id: 'plan', label: 'Catch-Up Plan', shortLabel: 'Plan', icon: GitBranch, accent: '#ffd731' },
  { id: 'trust', label: 'Audit & Trust', shortLabel: 'Trust', icon: ShieldCheck, accent: '#e9ccff' },
];

export function AppShell({
  activeTab,
  onSelectTab,
  ouOptions,
  selectedOu,
  onSelectOu,
  onOpenTrace,
  vtoolsSource,
  forceOffline,
  onToggleForceOffline,
  compliance,
  children,
}: AppShellProps) {
  const daysLeft = compliance?.days_to_dec31 ?? 0;
  const unitTag = selectedOu
    ? `${selectedOu.parent_sb_spoid ? `${selectedOu.parent_sb_spoid} + ` : ''}${selectedOu.primary_spoid}`
    : 'IEEE UNIT';

  const sourceLabel =
    forceOffline
      ? 'Wi-Fi Drop (Offline)'
      : vtoolsSource === 'LIVE_V8'
      ? 'vTools v8 Live'
      : vtoolsSource === 'DISK_CACHE'
      ? 'vTools Disk Cache'
      : vtoolsSource === 'OFFLINE_SNAPSHOT'
      ? 'vTools Snapshot'
      : 'Connecting...';

  const sourceDotColor =
    forceOffline || vtoolsSource === 'OFFLINE_SNAPSHOT'
      ? 'bg-[#ffd731]'
      : vtoolsSource === 'LIVE_V8'
      ? 'bg-[#55db9c]'
      : 'bg-[#4da2ff]';

  const marqueeItems = compliance
    ? [
        `DEC 31 CUTOFF · ${daysLeft} DAYS LEFT`,
        sourceLabel.toUpperCase(),
        'ZERO-PII LOCAL CSV PROCESSING',
        `${unitTag} · ${compliance.rebate_status}`,
        'SHA-256 TAMPER-EVIDENT AUDIT SEAL',
        compliance.sb_probation_safe === true
          ? `PROBATION SAFE · ${compliance.sb_activities_reported}/3 MIN MET`
          : compliance.sb_probation_safe === false
          ? 'PROBATION RISK · NEEDS 3 REPORTED EVENTS'
          : `${compliance.mode.replace('_', ' ')} COMPLIANCE`,
      ]
    : undefined;

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden w-full flex flex-col bg-[#dceeff] text-black">
      <MarqueeBanner items={marqueeItems} />

      <header className="sticky top-0 z-30 h-[60px] w-full bg-white border-b border-black px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className="flex items-center gap-2.5 sm:pr-4 sm:border-r sm:border-black/20 cursor-pointer shrink-0"
          aria-label="IEEE Ops home"
        >
          <img
            src="/ieee-logo.svg"
            alt="IEEE SB CCE"
            className="h-6 sm:h-7 w-auto object-contain"
          />
          <span className="hidden sm:inline font-ui text-[14px] font-extrabold tracking-[-0.02em] text-black whitespace-nowrap">
            IEEE Ops
          </span>
        </button>

        {/* Unit Selector */}
        <div className="relative flex items-center shrink-0">
          <div className="sm:hidden w-9 h-9 rounded-full bg-[#e9ccff] border border-black flex items-center justify-center pointer-events-none">
            <Building2 className="w-4 h-4 text-black" strokeWidth={2.2} />
          </div>
          <select
            aria-label="Select Organizational Unit"
            value={selectedOu?.id ?? ''}
            disabled={ouOptions.length === 0}
            onChange={(e) => {
              const match = ouOptions.find((o) => o.id === e.target.value);
              if (match) onSelectOu(match);
            }}
            className="absolute inset-0 opacity-0 sm:static sm:opacity-100 appearance-none bg-[#e9ccff] text-black border border-black rounded-full sm:pl-4 sm:pr-9 sm:py-1.5 font-ui text-[12px] font-bold tracking-[0.02em] cursor-pointer hover:bg-[#ffd731] transition-colors w-9 h-9 sm:w-auto sm:h-auto"
          >
            {ouOptions.length === 0 ? (
              <option value="">Loading units...</option>
            ) : (
              ouOptions.map((ou) => (
                <option key={ou.id} value={ou.id}>
                  {ou.short_label}
                </option>
              ))
            )}
          </select>
          <ChevronDown
            className="hidden sm:block w-3.5 h-3.5 text-black absolute right-3 pointer-events-none"
            strokeWidth={2.5}
          />
        </div>

        {/* Live / Wi-Fi Drop Toggle Pill (md+) */}
        <button
          type="button"
          onClick={onToggleForceOffline}
          title="Toggle Simulated Venue Wi-Fi Drop (switches between Live vTools v8 and Offline Snapshot)"
          className="hidden md:inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-black shrink-0 cursor-pointer hover:bg-[#ffd731] transition-colors"
        >
          <span className={`w-2.5 h-2.5 rounded-full border border-black ${sourceDotColor}`} />
          {forceOffline ? (
            <WifiOff className="w-3.5 h-3.5 text-black" strokeWidth={2.2} />
          ) : (
            <Wifi className="w-3.5 h-3.5 text-black" strokeWidth={2.2} />
          )}
          <span className="font-mono-tab text-[11px] font-bold uppercase tracking-[0.02em] whitespace-nowrap">
            {sourceLabel}
          </span>
        </button>

        {/* Mobile Trace Icon (< lg) */}
        <button
          type="button"
          onClick={onOpenTrace}
          className="lg:hidden w-9 h-9 rounded-full bg-white border border-black flex items-center justify-center hover:bg-[#e9e9e9] cursor-pointer shrink-0"
          aria-label="Open Trace Drawer"
        >
          <Activity className="w-4 h-4 text-black" strokeWidth={2.2} />
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('report')}
          aria-label="Report Event"
          className="btn-slush-primary inline-flex items-center justify-center gap-1.5 w-9 h-9 sm:w-auto sm:h-auto sm:px-5 sm:py-2 text-[13px] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" strokeWidth={2.6} />
          <span className="hidden sm:inline">Report Event</span>
        </button>
      </header>

      <div className="flex flex-1 lg:min-h-0 w-full">
        <aside className="hidden lg:flex flex-col justify-between w-[236px] shrink-0 bg-white border-r border-black p-5 h-full overflow-y-auto">
          <div className="space-y-6">
            <div>
              <p className="font-ui text-[11px] font-bold uppercase tracking-[0.06em] text-black/60 px-2 mb-3">
                Navigation
              </p>
              <nav className="flex flex-col gap-2" aria-label="Main navigation">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectTab(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-full border border-black font-ui text-[13px] font-bold tracking-[0.02em] transition-transform cursor-pointer ${
                        active
                          ? 'bg-black text-white'
                          : 'bg-white text-black hover:bg-[#e9e9e9]'
                      }`}
                    >
                      <span
                        className="w-7 h-7 rounded-full border border-black flex items-center justify-center shrink-0"
                        style={{ backgroundColor: active ? item.accent : '#ffffff' }}
                      >
                        <Icon className="w-3.5 h-3.5 text-black" strokeWidth={2.2} />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-black">
            <div className="rounded-[20px] bg-[#ffd731] border border-black p-4">
              <p className="font-ui text-[10px] font-bold uppercase tracking-[0.05em] text-black/80">
                Deadline
              </p>
              <p className="font-ui text-[16px] font-extrabold text-black mt-0.5">
                Dec 31 Cutoff
              </p>
              <p className="font-mono-tab text-[12px] font-bold text-black mt-1">
                {compliance ? `${daysLeft} days left` : 'Loading...'}
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenTrace}
              className="btn-slush-outline w-full flex items-center justify-center gap-2 py-2.5 px-3 text-[12px]"
            >
              <Activity className="w-4 h-4 text-black" strokeWidth={2.2} />
              Trace Drawer
            </button>
          </div>
        </aside>

        <main className="flex-1 w-full min-w-0 lg:h-full lg:overflow-y-auto overflow-x-clip pb-safe-nav">
          {children}
        </main>
      </div>

      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-black px-3 pt-2 pb-[calc(10px+env(safe-area-inset-bottom,0px))] grid grid-cols-4 gap-2"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-[16px] border cursor-pointer transition-colors ${
                active
                  ? 'bg-black text-white border-black'
                  : 'bg-white text-black border-transparent'
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={2.2} />
              <span className="font-ui text-[10px] font-bold uppercase tracking-[0.03em]">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
