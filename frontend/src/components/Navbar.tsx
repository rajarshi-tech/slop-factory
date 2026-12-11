import React from 'react';

export type TabType = 'ingestion' | 'reddit' | 'trend' | 'jobs' | 'processed' | 'archived' | 'settings';

interface NavbarProps {
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  isBackendHealthy: boolean;
  isWsConnected: boolean;
  activeJobCount: number;
  processedJobCount?: number;
  archivedJobCount?: number;
}

const YOUTUBE_TABS: Array<{ id: TabType; label: string; icon: string }> = [
  { id: 'ingestion', label: 'Discover', icon: 'M4 12h16M12 4v16' },
  { id: 'trend', label: 'Trends', icon: 'm3 17 6-6 4 4 8-9M15 6h6v6' },
  { id: 'jobs', label: 'Queue', icon: 'M4 5h16M4 12h16M4 19h16' },
  { id: 'processed', label: 'Clips', icon: 'M5 5h14v14H5zM9 9l6 3-6 3z' },
  { id: 'archived', label: 'Archive', icon: 'M3 7h18v13H3zM2 4h20v3H2zM10 11h4' },
  { id: 'settings', label: 'Settings', icon: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 12a8 8 0 0 1 .2-1.8L2.5 9l2-3.5 2 .8a8 8 0 0 1 3-1.7L10 2h4l.5 2.6a8 8 0 0 1 3 1.7l2-.8 2 3.5-1.7 1.2a8 8 0 0 1 0 3.6l1.7 1.2-2 3.5-2-.8a8 8 0 0 1-3 1.7L14 22h-4l-.5-2.6a8 8 0 0 1-3-1.7l-2 .8-2-3.5 1.7-1.2A8 8 0 0 1 4 12Z' },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onSelectTab,
  isBackendHealthy,
  isWsConnected,
  activeJobCount,
  processedJobCount = 0,
  archivedJobCount = 0,
}) => {
  const isReddit = activeTab === 'reddit';
  const counts: Partial<Record<TabType, number>> = {
    jobs: activeJobCount,
    processed: processedJobCount,
    archived: archivedJobCount,
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#11121b]/90 text-white shadow-[0_8px_32px_rgba(0,0,0,0.12)] backdrop-blur-xl">
      <div className="mx-auto flex min-h-[76px] max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6 lg:px-10">
        <div className="flex items-center gap-5">
          <div className="flex shrink-0 items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-[#ffcf57] via-[#ff6e79] to-[#a879ff] text-[#19111d] shadow-[0_8px_24px_rgba(255,110,121,0.26)]">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <div className="hidden sm:block">
              <span className="block text-sm font-black tracking-tight text-white">slop factory</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">content playground</span>
            </div>
          </div>

          <div className="flex items-center rounded-2xl border border-white/[0.08] bg-black/20 p-1" aria-label="Choose a workspace">
            <button
              type="button"
              onClick={() => onSelectTab('ingestion')}
              aria-current={!isReddit ? 'page' : undefined}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition sm:px-4 ${
                !isReddit ? 'bg-[#f5f0e8] text-[#24212a] shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
            >
              <span aria-hidden="true">▶</span>
              YouTube
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('reddit')}
              aria-current={isReddit ? 'page' : undefined}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition sm:px-4 ${
                isReddit ? 'bg-[#ff8067] text-[#271311] shadow-[0_4px_14px_rgba(255,128,103,0.22)]' : 'text-slate-400 hover:text-white'
              }`}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2a2 2 0 0 1 1.94 1.52l2.2.44a2.1 2.1 0 1 1-.17 1.99l-2.42-.49-.74 3.14c2.6.13 4.9 1.04 6.13 2.43a1.8 1.8 0 1 1 1.72 2.33c.13.55.2 1.13.2 1.74 0 4.15-4.86 7.52-10.86 7.52S1.14 19.25 1.14 15.1c0-.6.07-1.19.2-1.74a1.8 1.8 0 1 1 1.72-2.33c1.23-1.39 3.54-2.3 6.14-2.43l1.02-4.31A2 2 0 0 1 12 2Zm-4.5 11.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm9 0a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm-8.3 4.08a.75.75 0 0 0-1.06 1.06c1.16 1.16 2.86 1.76 4.86 1.76s3.7-.47 3.8-1.32a.75.75 0 0 0-1.06-1.06c-.85.85-2.14 1.32-3.8 1.32s-2.95-.47-3.8-1.32Z" />
              </svg>
              Reddit studio
            </button>
          </div>
        </div>

        {!isReddit && (
          <nav
            className="workspace-nav order-3 flex w-full items-center justify-start gap-1 overflow-x-auto sm:justify-center"
            style={{ scrollbarWidth: 'none' }}
            aria-label="YouTube workspace"
          >
            {YOUTUBE_TABS.map((tab) => {
              const count = counts[tab.id] ?? 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  aria-current={activeTab === tab.id ? 'page' : undefined}
                  className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                    activeTab === tab.id
                      ? 'bg-white/[0.1] text-white ring-1 ring-white/[0.12]'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={tab.icon} />
                  </svg>
                  <span>{tab.label}</span>
                  {count > 0 && (
                    <span className="rounded-full bg-[#b79bff]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#d3c4ff]">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <div className="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[10px] font-semibold text-slate-400 md:flex">
            <span className={`h-2 w-2 rounded-full ${isBackendHealthy ? 'bg-[#64e6b2] shadow-[0_0_10px_rgba(100,230,178,0.6)]' : 'bg-[#ff7180]'}`} />
            API {isBackendHealthy ? 'ready' : 'offline'}
          </div>
          {!isReddit && (
            <div className="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[10px] font-semibold text-slate-400 xl:flex">
              <span className={`h-2 w-2 rounded-full ${isWsConnected ? 'bg-[#8ac7ff]' : 'bg-[#ffcf57]'}`} />
              {isWsConnected ? 'Live updates' : 'Polling'}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
