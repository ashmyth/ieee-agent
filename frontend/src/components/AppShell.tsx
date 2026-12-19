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
} from 'lucide-react';
import type { NavTab, OUOption } from '../types/ieee';
import { MarqueeBanner } from './MarqueeBanner';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  ouOptions: OUOption[];
  selectedOu: OUOption;
  onSelectOu: (ou: OUOption) => void;
  onOpenTrace: () => void;
  backendLive: boolean;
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
  backendLive,
  children,
}: AppShellProps) {
  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden w-full flex flex-col bg-[#dceeff] text-black">
      {/* Top Marquee Banner — Slush signature full-bleed strip */}
      <MarqueeBanner />

      {/* Top 60px Context Bar — evenly distributed on desktop, compact icon controls on mobile */}
      <header className="sticky top-0 z-30 h-[60px] w-full bg-white border-b border-black px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
        {/* Authentic IEEE SB CCE Logo Mark */}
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

        {/* Unit Selector — compact Building2 icon on mobile, full pill on sm+ */}
        <div className="relative flex items-center shrink-0">
          <div className="sm:hidden w-9 h-9 rounded-full bg-[#e9ccff] border border-black flex items-center justify-center pointer-events-none">
            <Building2 className="w-4 h-4 text-black" strokeWidth={2.2} />
          </div>
          <select
            aria-label="Select Organizational Unit"
            value={selectedOu.id}
            onChange={(e) => {
              const match = ouOptions.find((o) => o.id === e.target.value);
              if (match) onSelectOu(match);
            }}
            className="absolute inset-0 opacity-0 sm:static sm:opacity-100 appearance-none bg-[#e9ccff] text-black border border-black rounded-full sm:pl-4 sm:pr-9 sm:py-1.5 font-ui text-[12px] font-bold tracking-[0.02em] cursor-pointer hover:bg-[#ffd731] transition-colors w-9 h-9 sm:w-auto sm:h-auto"
          >
            {ouOptions.map((ou) => (
              <option key={ou.id} value={ou.id}>
                {ou.shortLabel}
              </option>
            ))}
          </select>
          <ChevronDown
            className="hidden sm:block w-3.5 h-3.5 text-black absolute right-3 pointer-events-none"
            strokeWidth={2.5}
          />
        </div>

        {/* Live Sync Indicator (md+) */}
        <div className="hidden md:inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-black shrink-0">
          <span
            className={`w-2.5 h-2.5 rounded-full border border-black ${
              backendLive ? 'bg-[#55db9c]' : 'bg-[#ffd731]'
            }`}
          />
          <span className="font-mono-tab text-[11px] font-bold uppercase tracking-[0.02em] whitespace-nowrap">
            {backendLive ? 'vTools v8 Live' : 'vTools v8 Demo'}
          </span>
        </div>

        {/* Mobile Trace Icon (< lg) */}
        <button
          type="button"
          onClick={onOpenTrace}
          className="lg:hidden w-9 h-9 rounded-full bg-white border border-black flex items-center justify-center hover:bg-[#e9e9e9] cursor-pointer shrink-0"
          aria-label="Open Trace Drawer"
        >
          <Activity className="w-4 h-4 text-black" strokeWidth={2.2} />
        </button>

        {/* Primary CTA — circular + icon on mobile, full pill on sm+ */}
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

      {/* Main Layout Shell */}
      <div className="flex flex-1 min-h-0 w-full">
        {/* Desktop Left Navigation Rail (>= 1024px) — stays fixed while main content scrolls */}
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
            {/* Deadline Block */}
            <div className="rounded-[20px] bg-[#ffd731] border border-black p-4">
              <p className="font-ui text-[10px] font-bold uppercase tracking-[0.05em] text-black/80">
                Deadline
              </p>
              <p className="font-ui text-[16px] font-extrabold text-black mt-0.5">
                Dec 31 Cutoff
              </p>
              <p className="font-mono-tab text-[12px] font-bold text-black mt-1">
                12 days left
              </p>
            </div>

            {/* Trace Drawer Trigger */}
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

        {/* Active View Canvas — scrollable region on desktop */}
        <main className="flex-1 min-w-0 lg:h-full lg:overflow-y-auto overflow-x-clip pb-safe-nav">
          {children}
        </main>
      </div>

      {/* Mobile Native-Style Bottom Tab Bar (< 1024px) */}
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

