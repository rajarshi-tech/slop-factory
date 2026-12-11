import { useEffect, useState, useRef, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import type { TabType } from './components/Navbar';
import { IngestionSection } from './components/IngestionSection';
import { TrendCalculatorSection } from './components/TrendCalculatorSection';
import { JobQueueSection } from './components/JobQueueSection';
import { ProcessedSection } from './components/ProcessedSection';
import { ArchivedSection } from './components/ArchivedSection';
import ConfigSection from './components/ConfigSection';
import ParamControls from './components/ParamControls';
import { YoutubeChannelsSection } from './components/YoutubeChannelsSection';
import { RedditSection } from './components/RedditSection';
import {
  getConfig,
  updateSearchParams,
  getJobs,
  checkHealth,
  WS_BASE_URL,
} from './services/api';
import type { Job, LLMConfig, SearchParams } from './services/api';

function App() {
  const [activeTab, setActiveTab] = useState<TabType>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('reddit')) return 'reddit';
    return params.has('youtube') ? 'settings' : 'ingestion';
  });

  const handleTabSelect = useCallback((tab: TabType) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    if (tab === 'reddit') url.searchParams.set('reddit', '');
    else url.searchParams.delete('reddit');
    if (tab !== 'settings') url.searchParams.delete('youtube');
    window.history.pushState({}, '', url);
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.has('reddit')) setActiveTab('reddit');
      else if (params.has('youtube')) setActiveTab('settings');
      else setActiveTab('ingestion');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Configuration state
  const [llmConfig, setLlmConfig] = useState<LLMConfig>({ provider: null, model: null });
  const [searchParams, setSearchParams] = useState<SearchParams>({
    q: '',
    order: 'viewCount',
    publishedAfter: null,
    publishedBefore: null,
    maxResults: 10,
    videoCaption: 'closedCaption',
    videoCategoryId: null,
    videoDefinition: 'any',
    videoDimension: 'any',
    videoDuration: 'medium',
    videoEmbeddable: 'any',
    videoLicense: 'any',
    videoSyndicated: 'any',
    videoType: 'any',
    safeSearch: 'moderate',
  });

  // Jobs state
  const [jobs, setJobs] = useState<Job[]>([]);
  const [isLoadingJobs, setIsLoadingJobs] = useState<boolean>(false);

  // Status state
  const [isBackendHealthy, setIsBackendHealthy] = useState<boolean>(false);
  const [isWsConnected, setIsWsConnected] = useState<boolean>(false);

  const wsRef = useRef<WebSocket | null>(null);
  const wsReconnectRef = useRef<number | null>(null);

  /**
   * Fetch all initial data
   */
  const loadData = useCallback(async () => {
    try {
      const health = await checkHealth();
      setIsBackendHealthy(health.status === 'ok');
    } catch {
      setIsBackendHealthy(false);
    }

    try {
      const config = await getConfig();
      if (config.llm) setLlmConfig(config.llm);
      if (config.params) setSearchParams(config.params);
    } catch (err) {
      console.error('Failed to load config:', err);
    }

    try {
      setIsLoadingJobs(true);
      const jobsRes = await getJobs();
      setJobs(jobsRes.jobs || []);
    } catch (err) {
      console.error('Failed to load jobs:', err);
    } finally {
      setIsLoadingJobs(false);
    }
  }, []);

  /**
   * Set up WebSocket connection for live job streaming
   */
  const connectWebSocket = useCallback(() => {
    function connect() {
      try {
        const socket = new WebSocket(`${WS_BASE_URL}/ws/jobs`);

        socket.onopen = () => {
          setIsWsConnected(true);
          // Send initial heartbeat to request jobs
          socket.send('ping');
        };

        socket.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data && Array.isArray(data.jobs)) {
              setJobs(data.jobs);
            }
          } catch (err) {
            console.error('Error parsing WebSocket data:', err);
          }
        };

        socket.onerror = () => {
          setIsWsConnected(false);
        };

        socket.onclose = () => {
          setIsWsConnected(false);
          // Try reconnecting after 5 seconds
          if (wsRef.current === socket) {
            wsReconnectRef.current = window.setTimeout(connect, 5000);
          }
        };

        wsRef.current = socket;
      } catch {
        setIsWsConnected(false);
      }
    }
    connect();
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      void loadData();
      connectWebSocket();
    }, 0);

    // Polling fallback
    const interval = setInterval(() => {
      loadData();
    }, 15000);

    return () => {
      window.clearTimeout(initialLoad);
      clearInterval(interval);
      if (wsReconnectRef.current !== null) window.clearTimeout(wsReconnectRef.current);
      wsReconnectRef.current = null;
      const socket = wsRef.current;
      wsRef.current = null;
      socket?.close();
    };
  }, [loadData, connectWebSocket]);

  const handleConfigUpdate = (config: LLMConfig) => {
    setLlmConfig(config);
  };

  const handleParamsChange = (params: Partial<SearchParams>) => {
    setSearchParams((prev) => ({ ...prev, ...params }));
  };

  const handleParamsSave = async (params: SearchParams) => {
    await updateSearchParams(params);
    setSearchParams(params);
  };

  const handleJobCreated = (newJob: Job) => {
    setJobs((prev) => [newJob, ...prev.filter((j) => j.video_id !== newJob.video_id)]);
  };

  const handleSearchCompleted = (newJobs: Job[]) => {
    setJobs((prev) => {
      const existingIds = new Set(newJobs.map((j) => j.video_id));
      return [...newJobs, ...prev.filter((j) => !existingIds.has(j.video_id))];
    });
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#10111a] font-sans text-slate-100 selection:bg-[#ff8067] selection:text-[#241416]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-48 -top-56 h-[34rem] w-[34rem] rounded-full bg-[#a879ff]/[0.08] blur-[120px]" />
        <div className="absolute -right-52 top-[28rem] h-[34rem] w-[34rem] rounded-full bg-[#ff8067]/[0.07] blur-[130px]" />
        <div className="absolute bottom-[-18rem] left-1/3 h-[30rem] w-[30rem] rounded-full bg-[#62d8bd]/[0.05] blur-[130px]" />
      </div>
      {/* Navigation Bar */}
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleTabSelect}
        isBackendHealthy={isBackendHealthy}
        isWsConnected={isWsConnected}
        activeJobCount={jobs.filter((j) => j.video_state !== 'archived' && j.processing_state !== 'processed' && ['queued', 'downloading', 'transcribing'].includes(j.job_status)).length}
        processedJobCount={jobs.filter((j) => j.video_state !== 'archived' && j.processing_state === 'processed').length}
        archivedJobCount={jobs.filter((j) => j.video_state === 'archived').length}
      />

      {/* Main Content Area */}
      <main className="relative mx-auto w-full max-w-[1440px] px-4 pb-16 pt-8 sm:px-6 lg:px-10 lg:pt-10">
        {/* TAB 1: INGESTION */}
        {activeTab === 'ingestion' && (
          <div className="space-y-8 animate-fadeIn">
            <IngestionSection
              currentParams={searchParams}
              onJobCreated={handleJobCreated}
              onSearchCompleted={handleSearchCompleted}
            />

            {/* Quick stats banner */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-md">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Total Database Jobs</span>
                <span className="text-3xl font-black text-white mt-1 block">{jobs.length}</span>
              </div>

              <div
                onClick={() => setActiveTab('settings')}
                className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-md cursor-pointer hover:border-slate-700 transition-all group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Active LLM Model</span>
                  <span className="text-xs text-slate-400 group-hover:translate-x-1 transition-transform">Edit →</span>
                </div>
                <span className="text-sm font-bold text-slate-200 mt-2 block truncate">
                  {llmConfig.provider ? `${llmConfig.provider.toUpperCase()} / ${llmConfig.model}` : 'Not configured'}
                </span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'reddit' && <RedditSection />}

        {/* TAB 2: TREND CALCULATOR */}
        {activeTab === 'trend' && (
          <div className="space-y-8 animate-fadeIn">
            <TrendCalculatorSection
              jobs={jobs}
              onRefresh={loadData}
            />
          </div>
        )}

        {/* TAB 3: JOB QUEUE */}
        {activeTab === 'jobs' && (
          <div className="space-y-8 animate-fadeIn">
            <JobQueueSection
              jobs={jobs}
              isLoading={isLoadingJobs}
              onRefresh={loadData}
              isWsConnected={isWsConnected}
            />
          </div>
        )}

        {/* TAB 4: PROCESSED */}
        {activeTab === 'processed' && (
          <div className="space-y-8 animate-fadeIn">
            <ProcessedSection
              jobs={jobs}
              isLoading={isLoadingJobs}
              onRefresh={loadData}
            />
          </div>
        )}

        {/* TAB 5: ARCHIVED */}
        {activeTab === 'archived' && (
          <div className="space-y-8 animate-fadeIn">
            <ArchivedSection
              jobs={jobs}
              isLoading={isLoadingJobs}
              onRefresh={loadData}
              isWsConnected={isWsConnected}
            />
          </div>
        )}

        {/* TAB 4: SETTINGS & PARAMETERS */}
        {activeTab === 'settings' && (
          <div className="space-y-8 animate-fadeIn">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ConfigSection
                onConfigUpdate={handleConfigUpdate}
                currentConfig={llmConfig}
              />
              <ParamControls
                onParamsChange={handleParamsChange}
                onParamsSave={handleParamsSave}
                defaultParams={searchParams}
              />
              <YoutubeChannelsSection />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
