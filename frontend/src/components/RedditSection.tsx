import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { RedditSettingsSection } from './RedditSettingsSection';
import {
  API_BASE_URL,
  WS_BASE_URL,
  archiveRedditItems,
  createRedditJob,
  createScheduledUploads,
  deleteRedditItems,
  getUploadChannels,
  getRedditBackgroundVideo,
  getRedditJobs,
  getUploadJobs,
  processRedditItems,
  previewUploadSchedule,
  unarchiveRedditItems,
  uploadRedditBackgroundVideo,
} from '../services/api';
import type {
  ClipScheduleOverride,
  RedditBackgroundStatus,
  RedditJob,
  RedditSubtitleConfig,
  UploadChannel,
  UploadJob,
  UploadScheduleItem,
  UploadScheduleRequest,
} from '../services/api';

type RedditView = 'stories' | 'queue' | 'processed' | 'archived' | 'settings';
const PROCESSING_STATES = [
  'loading_tts',
  'generating_audio',
  'loading_whisper',
  'transcribing',
  'aligning',
  'generating_video',
];
const STATUS_LABELS: Record<string, string> = {
  loading_tts: 'Loading TTS model',
  generating_audio: 'Generating narration',
  loading_whisper: 'Loading speech model',
  transcribing: 'Transcribing narration',
  aligning: 'Aligning subtitles',
  generating_video: 'Rendering video',
};
const DEFAULT_REDDIT_SUBTITLE_CONFIG: RedditSubtitleConfig = {
  enabled: true,
  style: 'word_level',
  font_name: 'Arial',
  font_size: 64,
  highlight_color: '&H00FFFF&',
  normal_color: '&HFFFFFF&',
  outline_color: '&H000000&',
  outline_width: 2,
  shadow: 1,
  bold: true,
  position: 'center',
};

function loadSubtitleConfig(): RedditSubtitleConfig {
  try {
    const saved = localStorage.getItem('slop_factory_reddit_subtitle_config');
    return saved
      ? { ...DEFAULT_REDDIT_SUBTITLE_CONFIG, ...(JSON.parse(saved) as Partial<RedditSubtitleConfig>) }
      : DEFAULT_REDDIT_SUBTITLE_CONFIG;
  } catch {
    return DEFAULT_REDDIT_SUBTITLE_CONFIG;
  }
}

function tomorrowDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function assColorToHex(color: string): string {
  const match = color.match(/^&H(?:[0-9A-Fa-f]{2})?([0-9A-Fa-f]{6})&?$/);
  if (!match) return '#ffffff';
  const value = match[1];
  return `#${value.slice(4, 6)}${value.slice(2, 4)}${value.slice(0, 2)}`;
}

function hexToAssColor(color: string): string {
  const value = color.replace('#', '');
  return `&H00${value.slice(4, 6)}${value.slice(2, 4)}${value.slice(0, 2)}&`;
}

function errorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = error.response;
    if (typeof response === 'object' && response !== null && 'data' in response) {
      const data = response.data;
      if (typeof data === 'object' && data !== null && 'detail' in data && typeof data.detail === 'string') {
        return data.detail;
      }
    }
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Just added';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function statusStyle(status: string): string {
  if (status === 'completed') return 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300';
  if (status === 'failed') return 'border-rose-400/20 bg-rose-400/10 text-rose-300';
  if (PROCESSING_STATES.includes(status)) {
    return 'border-orange-400/20 bg-orange-400/10 text-orange-200';
  }
  return 'border-slate-700 bg-slate-800/80 text-slate-300';
}

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replaceAll('_', ' ');
}

function Icon({ name, className = 'h-5 w-5' }: { name: 'reddit' | 'spark' | 'upload' | 'play' | 'archive' | 'restore' | 'trash' | 'refresh' | 'check' | 'video' | 'clock'; className?: string }) {
  const paths: Record<typeof name, string> = {
    reddit: 'M12 2a2 2 0 0 1 1.94 1.52l2.2.44a2.1 2.1 0 1 1-.17 1.99l-2.42-.49-.74 3.14c2.6.13 4.9 1.04 6.13 2.43a1.8 1.8 0 1 1 1.72 2.33c.13.55.2 1.13.2 1.74 0 4.15-4.86 7.52-10.86 7.52S1.14 19.25 1.14 15.1c0-.6.07-1.19.2-1.74a1.8 1.8 0 1 1 1.72-2.33c1.23-1.39 3.54-2.3 6.14-2.43l1.02-4.31a2 2 0 0 1 1.78-2.29ZM7.5 13.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm9 0a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm-8.3 4.08a.75.75 0 0 0-1.06 1.06c1.16 1.16 2.86 1.76 4.86 1.76s3.7-.6 4.86-1.76a.75.75 0 0 0-1.06-1.06c-.85.85-2.14 1.32-3.8 1.32s-2.95-.47-3.8-1.32Z',
    spark: 'm12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Zm7 12 .95 2.55L22.5 18.5l-2.55.95L19 22l-.95-2.55-2.55-.95 2.55-.95L19 15Z',
    upload: 'M12 16V4m0 0L7 9m5-5 5 5M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4',
    play: 'm8 5 12 7-12 7V5Z',
    archive: 'M3 5h18v4H3V5Zm2 4v11h14V9M10 13h4',
    restore: 'M4 12a8 8 0 1 0 2.34-5.66L4 8.5M4 4v4.5h4.5M12 8v4l3 2',
    trash: 'M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3',
    refresh: 'M20 7v5h-5M4 17v-5h5m-4.2-2A7.5 7.5 0 0 1 18 7l2 5M4 12l2 5a7.5 7.5 0 0 0 13.2-3',
    check: 'm5 12 4 4L19 6',
    video: 'M15 10l5-3v10l-5-3v3H4V7h11v3Z',
    clock: 'M12 8v4l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  };
  return (
    <svg className={className} viewBox="0 0 24 24" fill={name === 'reddit' || name === 'spark' ? 'currentColor' : 'none'} stroke={name === 'reddit' || name === 'spark' ? 'none' : 'currentColor'} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export function RedditSection() {
  const [jobs, setJobs] = useState<RedditJob[]>([]);
  const [background, setBackground] = useState<RedditBackgroundStatus | null>(null);
  const [redditView, setRedditView] = useState<RedditView>('stories');
  const [search, setSearch] = useState('');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [subreddit, setSubreddit] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [subtitleConfig, setSubtitleConfig] = useState<RedditSubtitleConfig>(loadSubtitleConfig);
  const [subtitleSaveMessage, setSubtitleSaveMessage] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadChannels, setUploadChannels] = useState<UploadChannel[]>([]);
  const [uploadJobs, setUploadJobs] = useState<UploadJob[]>([]);
  const [uploadChannelId, setUploadChannelId] = useState('');
  const [videosPerDay, setVideosPerDay] = useState(3);
  const [publishDate, setPublishDate] = useState(tomorrowDate);
  const [publishTime, setPublishTime] = useState('12:00');
  const [publishTimezone, setPublishTimezone] = useState(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  );
  const [schedulePreview, setSchedulePreview] = useState<UploadScheduleItem[]>([]);
  const [scheduleError, setScheduleError] = useState('');
  const [scheduling, setScheduling] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const socketRef = useRef<WebSocket | null>(null);

  const refreshJobs = useCallback(async () => {
    try {
      const result = await getRedditJobs();
      setJobs(result.jobs);
      setSelectedIds((previous) => new Set([...previous].filter((id) => result.jobs.some((job) => job.id === id))));
      setError(null);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshBackground = useCallback(async () => {
    try {
      setBackground(await getRedditBackgroundVideo());
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      void refreshJobs();
      void refreshBackground();
    }, 0);
    const interval = window.setInterval(() => {
      void refreshJobs();
    }, 15000);
    let reconnectTimer: number | undefined;
    let heartbeat: number | undefined;
    let disposed = false;

    const connect = () => {
      const socket = new WebSocket(`${WS_BASE_URL}/api/reddit/ws`);
      socketRef.current = socket;
      socket.onopen = () => {
        socket.send('refresh');
        heartbeat = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) socket.send('refresh');
        }, 3000);
      };
      socket.onmessage = (event: MessageEvent<string>) => {
        try {
          const data: { jobs?: RedditJob[] } = JSON.parse(event.data);
          if (Array.isArray(data.jobs)) setJobs(data.jobs);
        } catch {
          setError('Received an unreadable update from the Reddit queue.');
        }
      };
      socket.onclose = () => {
        if (heartbeat !== undefined) window.clearInterval(heartbeat);
        if (!disposed) reconnectTimer = window.setTimeout(connect, 5000);
      };
      socket.onerror = () => socket.close();
    };

    connect();
    return () => {
      disposed = true;
      window.clearTimeout(initialLoad);
      window.clearInterval(interval);
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (heartbeat !== undefined) window.clearInterval(heartbeat);
      socketRef.current?.close();
    };
  }, [refreshJobs, refreshBackground]);

  const activeJobs = useMemo(() => jobs.filter((job) => job.video_state !== 'archived'), [jobs]);
  const archivedJobs = useMemo(() => jobs.filter((job) => job.video_state === 'archived'), [jobs]);
  const uploadJobsBySourceId = useMemo(() => {
    const latestBySource: Record<string, UploadJob> = {};
    for (const uploadJob of uploadJobs) {
      if (!latestBySource[uploadJob.source_video_id]) {
        latestBySource[uploadJob.source_video_id] = uploadJob;
      }
    }
    return latestBySource;
  }, [uploadJobs]);
  const activeUploadCount = uploadJobs.filter(
    (uploadJob) => uploadJob.upload_status === 'queued' || uploadJob.upload_status === 'uploading',
  ).length;
  const refreshUploadJobs = useCallback(async () => {
    try {
      const result = await getUploadJobs();
      setUploadJobs(result.upload_jobs);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void refreshUploadJobs(), 0);
    const interval = window.setInterval(
      () => void refreshUploadJobs(),
      activeUploadCount > 0 ? 2000 : 10000,
    );
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(interval);
    };
  }, [activeUploadCount, refreshUploadJobs]);

  const processingCount = activeJobs.filter((job) => PROCESSING_STATES.includes(job.job_status)).length;
  const completedCount = activeJobs.filter((job) => job.job_status === 'completed').length;
  const queuedJobs = useMemo(() => activeJobs.filter((job) => job.job_status !== 'completed'), [activeJobs]);
  const processedJobs = useMemo(() => activeJobs.filter((job) => job.job_status === 'completed'), [activeJobs]);
  const visibleJobs = useMemo(() => {
    const source = redditView === 'archived'
      ? archivedJobs
      : redditView === 'processed'
        ? processedJobs
        : queuedJobs;
    const query = search.trim().toLowerCase();
    if (!query) return source;
    return source.filter((job) =>
      [job.title, job.subreddit ?? '', job.source_url ?? '', job.id].some((value) => value.toLowerCase().includes(query)),
    );
  }, [archivedJobs, processedJobs, queuedJobs, redditView, search]);
  const selectableJobs = visibleJobs.filter((job) => (
    !PROCESSING_STATES.includes(job.job_status)
  ));
  const selectedCompletedJobs = visibleJobs.filter(
    (job) => job.job_status === 'completed' && selectedIds.has(job.id),
  );
  const selectedCompletedIds = selectedCompletedJobs.map((job) => job.id);
  const processableIds = [...selectedIds].filter((id) => (
    redditView === 'queue'
    && selectableJobs.some((job) => job.id === id && job.job_status !== 'completed')
  ));
  const allSelected = selectableJobs.length > 0 && selectableJobs.every((job) => selectedIds.has(job.id));

  const toggleSelection = (id: string) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSchedulePreview([]);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!text.trim()) {
      setError('Paste some story text before adding it to the queue.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await createRedditJob({
        text: text.trim(),
        ...(title.trim() ? { title: title.trim() } : {}),
        ...(subreddit.trim() ? { subreddit: subreddit.trim().replace(/^r\//, '') } : {}),
        ...(sourceUrl.trim() ? { source_url: sourceUrl.trim() } : {}),
      });
      setJobs((previous) => [result.job, ...previous.filter((job) => job.id !== result.job.id)]);
      setText('');
      setTitle('');
      setSubreddit('');
      setSourceUrl('');
      setNotice('Added to your Reddit queue. Select it when you’re ready to create the video.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  const handleProcess = async (ids: string[]) => {
    if (!ids.length) return;
    if (!background?.configured) {
      setError('Upload a background video before processing queue items.');
      return;
    }
    setProcessing(true);
    setError(null);
    setNotice(null);
    try {
      localStorage.setItem('slop_factory_reddit_subtitle_config', JSON.stringify(subtitleConfig));
      const response = await processRedditItems(ids, subtitleConfig);
      const results = Object.values(response.results);
      const complete = results.filter((result) => result.status === 'processed' || result.status === 'already_processed').length;
      const failed = results.filter((result) => result.status === 'failed');
      setNotice(`${complete} item${complete === 1 ? '' : 's'} processed${failed.length ? ` · ${failed.length} need attention` : ''}.`);
      if (failed.length) setError(failed.map((result) => result.error).filter(Boolean).join(' · ') || 'Some items failed to process.');
      setSelectedIds(new Set());
      await refreshJobs();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setProcessing(false);
    }
  };

  const handleSaveSubtitleSettings = () => {
    try {
      localStorage.setItem('slop_factory_reddit_subtitle_config', JSON.stringify(subtitleConfig));
      setSubtitleSaveMessage('Subtitle settings saved.');
    } catch (saveError) {
      setSubtitleSaveMessage(
        saveError instanceof Error
          ? `Could not save subtitle settings: ${saveError.message}`
          : 'Could not save subtitle settings.',
      );
    }
  };

  const handleOpenUpload = async () => {
    if (uploadOpen) {
      setUploadOpen(false);
      setSchedulePreview([]);
      return;
    }
    if (selectedCompletedIds.length === 0) return;
    setError(null);
    setScheduleError('');
    try {
      const response = await getUploadChannels();
      if (response.channels.length === 0) {
        setError('Connect a YouTube channel before scheduling Reddit videos.');
        return;
      }
      setUploadChannels(response.channels);
      setUploadChannelId(response.channels[0].id);
      setPublishDate(tomorrowDate());
      setUploadOpen(true);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  const uploadRequest = (overrides?: ClipScheduleOverride[]): UploadScheduleRequest => ({
    video_ids: selectedCompletedIds,
    channel_id: uploadChannelId,
    videos_per_day: videosPerDay,
    start_date: publishDate,
    start_time: publishTime,
    timezone: publishTimezone,
    clip_overrides: overrides,
  });

  const handlePreviewUploadSchedule = async () => {
    if (!uploadChannelId) {
      setScheduleError('Select a connected YouTube channel before previewing.');
      return;
    }
    setScheduling(true);
    setScheduleError('');
    setError(null);
    try {
      const response = await previewUploadSchedule(uploadRequest());
      setSchedulePreview(response.schedule);
    } catch (requestError) {
      setScheduleError(errorMessage(requestError));
      setSchedulePreview([]);
    } finally {
      setScheduling(false);
    }
  };

  const handleScheduleItemChange = (
    index: number,
    field: 'title' | 'description',
    value: string,
  ) => {
    setSchedulePreview((current) => current.map((item, itemIndex) => (
      itemIndex === index ? { ...item, [field]: value } : item
    )));
  };

  const handleScheduleUpload = async () => {
    if (schedulePreview.length === 0) return;
    setScheduling(true);
    setScheduleError('');
    setError(null);
    setNotice(null);
    try {
      const overrides: ClipScheduleOverride[] = schedulePreview.map((item) => ({
        clip_id: item.clip_id,
        title: item.title,
        description: item.description || '',
      }));
      const response = await createScheduledUploads(uploadRequest(overrides));
      setNotice(response.message || `Scheduled ${response.upload_count} Reddit video uploads.`);
      await refreshUploadJobs();
      setSelectedIds((previous) => new Set([...previous].filter((id) => !selectedCompletedIds.includes(id))));
      setUploadOpen(false);
      setSchedulePreview([]);
    } catch (requestError) {
      setScheduleError(errorMessage(requestError));
    } finally {
      setScheduling(false);
    }
  };

  const handleArchive = async (ids: string[]) => {
    setBusyAction('archive');
    setError(null);
    try {
      const response = await archiveRedditItems(ids);
      setNotice(`${response.archived_count ?? ids.length} item${ids.length === 1 ? '' : 's'} moved to archive.`);
      setSelectedIds(new Set());
      await refreshJobs();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnarchive = async (ids: string[]) => {
    setBusyAction('restore');
    setError(null);
    try {
      const response = await unarchiveRedditItems(ids);
      setNotice(`${response.unarchived_count ?? ids.length} item${ids.length === 1 ? '' : 's'} restored to the queue.`);
      setSelectedIds((previous) => new Set([...previous].filter((id) => !ids.includes(id))));
      await refreshJobs();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async (ids: string[]) => {
    if (!window.confirm(`Permanently delete ${ids.length} item${ids.length === 1 ? '' : 's'} and all generated files?`)) return;
    setBusyAction('delete');
    setError(null);
    try {
      const response = await deleteRedditItems(ids);
      setNotice(`${response.deleted_count ?? ids.length} item${ids.length === 1 ? '' : 's'} permanently deleted.`);
      setSelectedIds(new Set());
      await refreshJobs();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyAction(null);
    }
  };

  const handleBackgroundUpload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const result = await uploadRedditBackgroundVideo(file);
      setBackground(result);
      setNotice('Your background video is ready for rendering.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="reddit-studio space-y-7 animate-fadeIn">
      <section className="relative overflow-hidden rounded-[2rem] border border-white/[0.08] bg-gradient-to-br from-[#242033] via-[#1d1b2b] to-[#28202a] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.22)] sm:p-9">
        <div className="pointer-events-none absolute -right-20 -top-32 h-96 w-96 rounded-full bg-[#ff8067]/[0.16] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-48 left-1/3 h-80 w-80 rounded-full bg-[#b58aff]/[0.14] blur-3xl" />
        <div className="pointer-events-none absolute -left-16 top-1/2 h-52 w-52 rounded-full bg-[#f7ce67]/[0.08] blur-3xl" />
        <div className="relative grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#ffb18e]/20 bg-[#ffb18e]/10 px-3 py-1.5 text-xs font-bold tracking-[0.12em] text-[#ffd0aa]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#ffc26a] shadow-[0_0_10px_2px_rgba(255,194,106,0.5)]" />
              A SEPARATE STORY WORKSPACE
            </div>
            <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-white sm:text-4xl 2xl:text-5xl">
              Make a story
              <span className="block bg-gradient-to-r from-[#ffd16b] via-[#ff8c7c] to-[#c3a2ff] bg-clip-text text-transparent">impossible to scroll past.</span>
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-6 text-slate-400 sm:text-base">
              Collect, shape, and render Reddit stories in their own space. Your story queue, finished videos, and archive stay separate from YouTube.
            </p>
            <div className="mt-7 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full border border-[#ffcf57]/20 bg-[#ffcf57]/[0.08] px-3 py-2 text-[#ffdb88]">01 · Add a story</span>
              <span className="rounded-full border border-[#b58aff]/20 bg-[#b58aff]/[0.08] px-3 py-2 text-[#d3bdff]">02 · Build your queue</span>
              <span className="rounded-full border border-[#62d8bd]/20 bg-[#62d8bd]/[0.08] px-3 py-2 text-[#9bf0d9]">03 · Render when ready</span>
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-black/20 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Icon name="video" className="h-4 w-4 text-orange-300" />
                  Background footage
                </div>
                <p className="mt-1 text-xs leading-5 text-slate-500">A looping gameplay or ambient MP4 used behind each story.</p>
              </div>
              {background?.configured && (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  <Icon name="check" className="h-3.5 w-3.5" /> Ready
                </span>
              )}
            </div>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-orange-100 disabled:cursor-wait disabled:opacity-60"
              >
                <Icon name="upload" className="h-4 w-4" />
                {uploading ? 'Uploading…' : background?.configured ? 'Replace footage' : 'Upload footage'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,.mp4"
                className="hidden"
                onChange={(event) => void handleBackgroundUpload(event.target.files?.[0])}
              />
              <span className="min-w-0 text-xs text-slate-500">
                {background?.configured ? background.filename : 'MP4 · up to 1 GB'}
              </span>
            </div>
            {background?.configured && (
              <video
                key={`${API_BASE_URL}/storage/reddit/assets/${background.filename}`}
                src={`${API_BASE_URL}/storage/reddit/assets/${background.filename}`}
                controls
                className="mt-4 max-h-40 w-full rounded-xl border border-white/10 bg-black object-cover"
              />
            )}
            <details className="mt-5 border-t border-white/10 pt-4">
              <summary className="cursor-pointer text-xs font-semibold text-slate-300">Subtitle style and appearance</summary>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-300">
                  Subtitles enabled
                  <input
                    type="checkbox"
                    checked={subtitleConfig.enabled}
                    onChange={(event) => setSubtitleConfig((current) => ({ ...current, enabled: event.target.checked }))}
                    className="h-4 w-4 accent-orange-400"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Subtitle style
                  <select
                    value={subtitleConfig.style}
                    onChange={(event) => setSubtitleConfig((current) => ({ ...current, style: event.target.value as RedditSubtitleConfig['style'] }))}
                    disabled={!subtitleConfig.enabled}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 disabled:opacity-40"
                  >
                    <option value="plain">Plain</option>
                    <option value="karaoke_sentence">Karaoke sentence</option>
                    <option value="word_level">Word level</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Position
                  <select
                    value={subtitleConfig.position}
                    onChange={(event) => setSubtitleConfig((current) => ({ ...current, position: event.target.value as RedditSubtitleConfig['position'] }))}
                    disabled={!subtitleConfig.enabled}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 disabled:opacity-40"
                  >
                    <option value="center">Center</option>
                    <option value="bottom_center">Bottom center</option>
                    <option value="bottom_center_up">Bottom center (raised)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Font family
                  <input
                    value={subtitleConfig.font_name}
                    maxLength={100}
                    onChange={(event) => setSubtitleConfig((current) => ({ ...current, font_name: event.target.value }))}
                    disabled={!subtitleConfig.enabled}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 disabled:opacity-40"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Font size
                  <input
                    type="number"
                    min={12}
                    max={200}
                    value={subtitleConfig.font_size}
                    onChange={(event) => setSubtitleConfig((current) => ({ ...current, font_size: Number(event.target.value) || 64 }))}
                    disabled={!subtitleConfig.enabled}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 disabled:opacity-40"
                  />
                </label>
                {([
                  ['normal_color', 'Font color'],
                  ['highlight_color', 'Highlight color'],
                  ['outline_color', 'Outline color'],
                ] as const).map(([field, label]) => (
                  <label key={field} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
                    {label}
                    <input
                      type="color"
                      value={assColorToHex(subtitleConfig[field])}
                      onChange={(event) => setSubtitleConfig((current) => ({ ...current, [field]: hexToAssColor(event.target.value) }))}
                      disabled={!subtitleConfig.enabled}
                      className="h-7 w-10 cursor-pointer rounded border-0 bg-transparent disabled:opacity-40"
                    />
                  </label>
                ))}
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Outline width
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    value={subtitleConfig.outline_width}
                    onChange={(event) => setSubtitleConfig((current) => ({ ...current, outline_width: Number(event.target.value) || 0 }))}
                    disabled={!subtitleConfig.enabled}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 disabled:opacity-40"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                  Shadow
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    value={subtitleConfig.shadow}
                    onChange={(event) => setSubtitleConfig((current) => ({ ...current, shadow: Number(event.target.value) || 0 }))}
                    disabled={!subtitleConfig.enabled}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 disabled:opacity-40"
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-300">
                  Bold font
                  <input
                    type="checkbox"
                    checked={subtitleConfig.bold}
                    onChange={(event) => setSubtitleConfig((current) => ({ ...current, bold: event.target.checked }))}
                    disabled={!subtitleConfig.enabled}
                    className="h-4 w-4 accent-orange-400 disabled:opacity-40"
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3 sm:col-span-2">
                  <p className="text-[10px] text-slate-600">Settings are remembered for your next render. Completed videos can be re-rendered with updated settings.</p>
                  <div className="flex items-center gap-3">
                    {subtitleSaveMessage && (
                      <span role="status" className={`text-xs ${subtitleSaveMessage.startsWith('Could not') ? 'text-rose-300' : 'text-emerald-300'}`}>
                        {subtitleSaveMessage}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleSaveSubtitleSettings}
                      className="rounded-lg bg-orange-400 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-orange-300"
                    >
                      Save subtitle settings
                    </button>
                  </div>
                </div>
              </div>
            </details>
          </div>
        </div>
      </section>

      <nav className="flex flex-wrap gap-2 rounded-[1.6rem] border border-white/[0.07] bg-[#171822]/80 p-2" aria-label="Reddit workspace sections">
        {([
          { id: 'stories', label: 'Add a story', count: null, color: 'bg-[#ff8067] text-[#2a1614]' },
          { id: 'queue', label: 'Job queue', count: queuedJobs.length, color: 'bg-[#b58aff] text-[#21172e]' },
          { id: 'processed', label: 'Processed', count: processedJobs.length, color: 'bg-[#62d8bd] text-[#102820]' },
          { id: 'archived', label: 'Archive', count: archivedJobs.length, color: 'bg-[#f7ce67] text-[#2b2410]' },
          { id: 'settings', label: 'Settings', count: null, color: 'bg-[#ffb18e] text-[#2a1614]' },
        ] as const).map((view) => (
          <button
            key={view.id}
            type="button"
            onClick={() => {
              setRedditView(view.id);
              setSelectedIds(new Set());
              setUploadOpen(false);
              setSchedulePreview([]);
            }}
            aria-current={redditView === view.id ? 'page' : undefined}
            className={`flex min-h-11 items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
              redditView === view.id ? `${view.color} shadow-lg` : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            {view.label}
            {view.count !== null && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${redditView === view.id ? 'bg-black/10' : 'bg-white/[0.08] text-slate-300'}`}>
                {view.count}
              </span>
            )}
          </button>
        ))}
      </nav>

      {redditView === 'stories' && (
      <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <section className="rounded-3xl border border-[#ff8067]/15 bg-gradient-to-br from-[#241f2b] to-[#1b1b25] p-5 shadow-xl shadow-black/10 sm:p-6">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#ffae86]">Start with the good part</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">Add a story</h2>
            </div>
            <span className="rounded-2xl border border-[#ff8067]/20 bg-[#ff8067]/10 p-3 text-[#ffb18e]">
              <Icon name="reddit" className="h-5 w-5" />
            </span>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="reddit-title" className="mb-1.5 block text-xs font-medium text-slate-400">Working title <span className="text-slate-600">· optional</span></label>
              <input
                id="reddit-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={200}
                placeholder="Give this story a memorable name"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-3 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-orange-400/50 focus:ring-2 focus:ring-orange-400/10"
              />
            </div>
            <div>
              <label htmlFor="reddit-text" className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Story text</span><span className={text.length > 95_000 ? 'text-amber-300' : 'text-slate-600'}>{text.length.toLocaleString()} / 100,000</span>
              </label>
              <textarea
                id="reddit-text"
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={100_000}
                required
                rows={9}
                placeholder="Paste the Reddit story or script you want to narrate…"
                className="w-full resize-y rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-600 focus:border-orange-400/50 focus:ring-2 focus:ring-orange-400/10"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="reddit-subreddit" className="mb-1.5 block text-xs font-medium text-slate-400">Subreddit <span className="text-slate-600">· optional</span></label>
                <input id="reddit-subreddit" value={subreddit} onChange={(event) => setSubreddit(event.target.value)} maxLength={100} placeholder="AskReddit" className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-orange-400/50" />
              </div>
              <div>
                <label htmlFor="reddit-url" className="mb-1.5 block text-xs font-medium text-slate-400">Source link <span className="text-slate-600">· optional</span></label>
                <input id="reddit-url" type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} maxLength={2048} placeholder="https://reddit.com/…" className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-orange-400/50" />
              </div>
            </div>
            <button type="submit" disabled={submitting || !text.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-950/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45">
              {submitting ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Icon name="spark" className="h-4 w-4" />}
              {submitting ? 'Adding story…' : 'Add to queue'}
            </button>
            <p className="text-center text-[11px] text-slate-600">Adding a story won’t start processing. You choose when to render.</p>
          </form>
        </section>

        <aside className="relative overflow-hidden rounded-3xl border border-[#b58aff]/15 bg-gradient-to-br from-[#211f31] to-[#1a1b27] p-5 shadow-xl shadow-black/10 sm:p-6">
          <div className="pointer-events-none absolute -right-12 -top-14 h-40 w-40 rounded-full bg-[#b58aff]/10 blur-3xl" />
          <div className="relative">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#c2aaff]">Your story pipeline</p>
              <h2 className="mt-1 text-xl font-bold text-white">Little by little, then all at once.</h2>
            </div>
            <button type="button" onClick={() => void refreshJobs()} className="inline-flex items-center gap-2 self-start rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-white/20 hover:text-white sm:self-auto">
              <Icon name="refresh" className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-[#ff8067]/15 bg-[#ff8067]/[0.07] p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Collected</span>
              <span className="mt-1 block text-2xl font-bold text-[#ffb18e]">{activeJobs.length}</span>
            </div>
            <div className="rounded-2xl border border-[#b58aff]/15 bg-[#b58aff]/[0.07] p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Rendering</span>
              <span className="mt-1 block text-2xl font-bold text-[#d3bdff]">{processingCount}</span>
            </div>
            <div className="rounded-2xl border border-[#62d8bd]/15 bg-[#62d8bd]/[0.07] p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Finished</span>
              <span className="mt-1 block text-2xl font-bold text-[#9bf0d9]">{completedCount}</span>
            </div>
          </div>

          <div className="mt-6 space-y-3 rounded-2xl border border-white/[0.07] bg-black/15 p-4">
            <p className="text-sm font-bold text-white">Your workspace, your pace</p>
            <p className="text-xs leading-5 text-slate-400">Stories are saved first. Rendering starts only when you pick what’s ready, so your next idea never interrupts a video in progress.</p>
            <button type="button" onClick={() => setRedditView('queue')} className="inline-flex items-center gap-2 rounded-xl bg-[#b58aff] px-4 py-2.5 text-xs font-bold text-[#21172e] transition hover:brightness-110">
              Open story queue <span aria-hidden="true">→</span>
            </button>
          </div>
          </div>
        </aside>
      </div>
      )}

      {redditView === 'settings' && <RedditSettingsSection />}

      {(redditView === 'queue' || redditView === 'processed' || redditView === 'archived') && (
        <section className="min-w-0 rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#1d1e29] to-[#191a24] p-5 shadow-xl shadow-black/10 sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#c2aaff]">Your story pipeline</p>
              <h2 className="mt-1 text-2xl font-bold text-white">
                {redditView === 'queue' ? 'Job queue' : redditView === 'processed' ? 'Processed videos' : 'Story archive'}
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                {redditView === 'queue' ? 'Stories waiting for their turn on the timeline.' : redditView === 'processed' ? 'Finished vertical videos, ready to preview and schedule.' : 'Stories tucked away for later.'}
              </p>
            </div>
            <button type="button" onClick={() => void refreshJobs()} className="inline-flex items-center gap-2 self-start rounded-xl border border-white/10 px-3 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-white/20 hover:text-white sm:self-auto">
              <Icon name="refresh" className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/[0.08] bg-black/20 px-3">
              <svg className="h-4 w-4 shrink-0 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a story…" className="w-full bg-transparent py-3 text-xs text-white outline-none placeholder:text-slate-500" />
            </div>
          </div>

          {(redditView === 'queue' || redditView === 'processed' || redditView === 'archived') && selectedIds.size > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-400/20 bg-orange-400/[0.06] p-3">
              <span className="text-xs font-semibold text-orange-100">{selectedIds.size} selected</span>
              <div className="flex flex-wrap gap-2">
                {redditView !== 'archived' && processableIds.length > 0 && (
                  <button type="button" onClick={() => void handleProcess(processableIds)} disabled={processing || !background?.configured} className="inline-flex items-center gap-1.5 rounded-lg bg-[#ff8067] px-3 py-2 text-xs font-bold text-[#2a1614] transition hover:brightness-110 disabled:opacity-50">
                    <Icon name="play" className="h-3.5 w-3.5" /> {processing ? 'Rendering…' : 'Process selected'}
                  </button>
                )}
                {redditView !== 'archived' && selectedCompletedJobs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleOpenUpload()}
                    disabled={scheduling}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
                  >
                    <Icon name="upload" className="h-3.5 w-3.5" />
                    {uploadOpen ? 'Close upload schedule' : `Schedule ${selectedCompletedJobs.length} video${selectedCompletedJobs.length === 1 ? '' : 's'}`}
                  </button>
                )}
                {redditView === 'archived' ? (
                  <button type="button" onClick={() => void handleUnarchive([...selectedIds])} disabled={busyAction !== null} className="rounded-lg border border-emerald-400/20 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-400/10 disabled:opacity-50">Restore selected</button>
                ) : (
                  <button type="button" onClick={() => void handleArchive([...selectedIds])} disabled={busyAction !== null} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/5 disabled:opacity-50">Archive</button>
                )}
                <button type="button" onClick={() => void handleDelete([...selectedIds])} disabled={busyAction !== null} className="rounded-lg border border-rose-400/20 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-400/10 disabled:opacity-50">Delete selected</button>
                <button type="button" onClick={() => setSelectedIds(new Set())} className="px-2 py-2 text-xs text-slate-500 hover:text-white">Clear</button>
              </div>
            </div>
          )}

          {uploadOpen && selectedCompletedJobs.length > 0 && (
            <section className="mt-4 space-y-4 rounded-2xl border border-sky-400/20 bg-sky-400/[0.04] p-4">
              <div>
                <h3 className="text-sm font-bold text-white">Batch YouTube upload schedule</h3>
                <p className="mt-1 text-xs text-slate-400">
                  {selectedCompletedJobs.length} processed video{selectedCompletedJobs.length === 1 ? '' : 's'} selected.
                  The daily slots repeat for each day until every selected video is scheduled.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <label className="flex flex-col gap-1 text-[10px] font-medium text-slate-500">
                  YouTube channel
                  <select
                    value={uploadChannelId}
                    onChange={(event) => {
                      setUploadChannelId(event.target.value);
                      setSchedulePreview([]);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
                  >
                    {uploadChannels.map((channel) => (
                      <option key={channel.id} value={channel.id}>{channel.name}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[10px] font-medium text-slate-500">
                  Videos per day
                  <input
                    type="number"
                    min={1}
                    max={96}
                    value={videosPerDay}
                    onChange={(event) => {
                      setVideosPerDay(Math.max(1, Math.min(96, Number(event.target.value) || 1)));
                      setSchedulePreview([]);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[10px] font-medium text-slate-500">
                  First upload date
                  <input
                    type="date"
                    min={tomorrowDate()}
                    value={publishDate}
                    onChange={(event) => {
                      setPublishDate(event.target.value);
                      setSchedulePreview([]);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[10px] font-medium text-slate-500">
                  First upload time
                  <input
                    type="time"
                    value={publishTime}
                    onChange={(event) => {
                      setPublishTime(event.target.value);
                      setSchedulePreview([]);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[10px] font-medium text-slate-500">
                  Time zone
                  <input
                    value={publishTimezone}
                    onChange={(event) => {
                      setPublishTimezone(event.target.value);
                      setSchedulePreview([]);
                    }}
                    placeholder="Asia/Kolkata"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
                  />
                </label>
              </div>
              {scheduleError && <p className="text-xs text-rose-300">{scheduleError}</p>}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handlePreviewUploadSchedule()}
                  disabled={scheduling || !uploadChannelId}
                  className="rounded-lg bg-sky-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-sky-300 disabled:opacity-50"
                >
                  {scheduling ? 'Preparing…' : 'Preview batch schedule'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleScheduleUpload()}
                  disabled={scheduling || schedulePreview.length === 0}
                  className="rounded-lg bg-emerald-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
                >
                  {scheduling ? 'Scheduling…' : 'Confirm and upload batch'}
                </button>
              </div>
              {schedulePreview.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead className="bg-slate-950/80 text-[10px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="p-3">Video title</th>
                        <th className="p-3">Description</th>
                        <th className="p-3">Day / slot</th>
                        <th className="p-3">Publish time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {schedulePreview.map((item, index) => (
                        <tr key={item.clip_id} className="align-top text-slate-300">
                          <td className="w-[28%] p-3">
                            <input
                              value={item.title}
                              maxLength={100}
                              onChange={(event) => handleScheduleItemChange(index, 'title', event.target.value)}
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                              aria-label={`Upload title for ${item.source_video_id}`}
                            />
                            <span className="mt-1 block font-mono text-[10px] text-slate-600">{item.source_video_id}</span>
                          </td>
                          <td className="w-[42%] p-3">
                            <textarea
                              value={item.description || ''}
                              rows={3}
                              onChange={(event) => handleScheduleItemChange(index, 'description', event.target.value)}
                              className="w-full resize-y rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                              aria-label={`Upload description for ${item.source_video_id}`}
                              placeholder="Channel default description"
                            />
                          </td>
                          <td className="whitespace-nowrap p-3 text-slate-400">Day {item.day_number} · {item.slot_number}</td>
                          <td className="whitespace-nowrap p-3 text-slate-400">{new Date(item.display_publish_at).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          <div className="mt-3 divide-y divide-white/[0.06]">
            {selectableJobs.length > 0 && (
              <label className="flex cursor-pointer items-center gap-3 py-3 text-[11px] font-medium text-slate-500">
                <input type="checkbox" checked={allSelected} onChange={() => setSelectedIds((previous) => {
                  const next = new Set(previous);
                  if (allSelected) selectableJobs.forEach((job) => next.delete(job.id));
                  else selectableJobs.forEach((job) => next.add(job.id));
                  return next;
                })} className="h-3.5 w-3.5 accent-orange-400" />
                {redditView === 'processed'
                  ? 'Select all processed videos'
                  : redditView === 'archived'
                    ? 'Select all archived stories'
                    : 'Select all available stories'}
              </label>
            )}

            {loading ? (
              <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-500"><span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-700 border-t-orange-300" />Loading your stories…</div>
            ) : visibleJobs.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-14 text-center">
                <span className="rounded-2xl border border-slate-700 bg-slate-950/70 p-4 text-slate-500"><Icon name="reddit" className="h-7 w-7" /></span>
                <h3 className="mt-4 text-sm font-semibold text-slate-200">
                  {search ? 'No matching stories' : redditView === 'archived' ? 'Nothing in the archive' : redditView === 'processed' ? 'No finished videos yet' : 'Your queue is waiting for its first story'}
                </h3>
                <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
                  {search ? 'Try another title, subreddit, or link.' : redditView === 'archived' ? 'Archived stories will stay here until you restore or delete them.' : redditView === 'processed' ? 'Once a story finishes rendering, it will be waiting here.' : 'Add a story, then choose when it is ready to render.'}
                </p>
              </div>
            ) : visibleJobs.map((job) => {
              const isProcessing = PROCESSING_STATES.includes(job.job_status);
              const canSelect = !isProcessing;
              const uploadJob = uploadJobsBySourceId[job.id];
              return (
                <article key={job.id} className="group flex gap-3 py-4">
                  <div className="flex shrink-0 items-start pt-1">
                    {canSelect ? (
                      <input type="checkbox" checked={selectedIds.has(job.id)} onChange={() => toggleSelection(job.id)} aria-label={`Select ${job.title}`} className="h-4 w-4 accent-orange-400" />
                    ) : (
                      <span className="mt-0.5 h-4 w-4 text-slate-700">{job.job_status === 'completed' ? <Icon name="check" className="h-4 w-4 text-emerald-400" /> : <Icon name="clock" className="h-4 w-4" />}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="max-w-full truncate text-sm font-semibold text-slate-100">{job.title}</h3>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusStyle(job.job_status)}`}>{statusLabel(job.job_status)}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                      {job.subreddit && <span className="font-medium text-orange-200/80">r/{job.subreddit.replace(/^r\//, '')}</span>}
                      {job.source_url && <a href={job.source_url} target="_blank" rel="noreferrer" className="max-w-48 truncate underline decoration-slate-700 underline-offset-2 hover:text-slate-300">Open source ↗</a>}
                      <span>{formatDate(job.created_at)}</span>
                    </div>
                    {isProcessing && (
                      <div className="mt-3">
                        <div className="mb-1 flex justify-between text-[10px] capitalize text-orange-200/70"><span>{statusLabel(job.job_status)}</span><span>{job.progress}%</span></div>
                        <div className="h-1 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-gradient-to-r from-orange-400 to-rose-400 transition-all duration-500" style={{ width: `${Math.min(100, Math.max(0, job.progress))}%` }} /></div>
                      </div>
                    )}
                    {job.error_message && <p className="mt-2 line-clamp-2 text-xs text-rose-300">{job.error_message}</p>}
                    {job.job_status === 'completed' && (
                      <a href={`${API_BASE_URL}/storage/reddit/content/${job.id}/${job.id}.mp4`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200"><Icon name="video" className="h-3.5 w-3.5" /> Preview generated video ↗</a>
                    )}
                    {uploadJob && (
                      <div className={`mt-3 rounded-xl border p-3 ${
                        uploadJob.upload_status === 'failed'
                          ? 'border-rose-400/20 bg-rose-400/[0.06]'
                          : uploadJob.upload_status === 'uploaded'
                            ? 'border-emerald-400/20 bg-emerald-400/[0.06]'
                            : 'border-sky-400/20 bg-sky-400/[0.06]'
                      }`}>
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                          <span className={
                            uploadJob.upload_status === 'failed'
                              ? 'text-rose-200'
                              : uploadJob.upload_status === 'uploaded'
                                ? 'text-emerald-200'
                                : 'text-sky-200'
                          }>
                            {uploadJob.upload_status === 'uploading'
                              ? 'Uploading to YouTube'
                              : uploadJob.upload_status === 'queued'
                                ? 'Upload queued'
                                : uploadJob.upload_status === 'uploaded'
                                  ? 'Uploaded to YouTube'
                                  : 'Upload failed'}
                          </span>
                          {(uploadJob.upload_status === 'uploading' || uploadJob.upload_status === 'uploaded') && (
                            <span className="font-mono">{uploadJob.progress}%</span>
                          )}
                        </div>
                        {(uploadJob.upload_status === 'uploading' || uploadJob.upload_status === 'uploaded') && (
                          <div
                            className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800"
                            role="progressbar"
                            aria-label={`YouTube upload progress for ${job.title}`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={uploadJob.progress}
                          >
                            <div
                              className={`h-full transition-all duration-300 ${
                                uploadJob.upload_status === 'uploaded'
                                  ? 'bg-emerald-400'
                                  : 'bg-gradient-to-r from-sky-400 to-blue-500'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(0, uploadJob.progress))}%` }}
                            />
                          </div>
                        )}
                        {uploadJob.upload_status === 'failed' && (
                          <p className="mt-1 text-[10px] text-rose-200/80">{uploadJob.error_message || 'YouTube upload failed.'}</p>
                        )}
                        {uploadJob.youtube_video_id && (
                          <a
                            href={`https://youtube.com/watch?v=${uploadJob.youtube_video_id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 inline-block text-[10px] text-emerald-200 underline"
                          >
                            Open on YouTube
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-start gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                    {redditView !== 'archived' ? (
                      <>
                        {redditView === 'queue' && job.job_status !== 'completed' && !isProcessing && (
                          <button type="button" title="Process this story" disabled={processing || !background?.configured} onClick={() => void handleProcess([job.id])} className="rounded-lg p-2 text-slate-500 transition hover:bg-orange-400/10 hover:text-orange-200 disabled:cursor-not-allowed disabled:opacity-30"><Icon name="play" className="h-4 w-4" /></button>
                        )}
                        <button type="button" title="Archive this story" disabled={busyAction !== null} onClick={() => void handleArchive([job.id])} className="rounded-lg p-2 text-slate-500 transition hover:bg-white/5 hover:text-slate-200 disabled:opacity-30"><Icon name="archive" className="h-4 w-4" /></button>
                      </>
                    ) : (
                      <button type="button" title="Restore to queue" disabled={busyAction !== null} onClick={() => void handleUnarchive([job.id])} className="rounded-lg p-2 text-slate-500 transition hover:bg-emerald-400/10 hover:text-emerald-200 disabled:opacity-30"><Icon name="restore" className="h-4 w-4" /></button>
                    )}
                    <button type="button" title="Delete permanently" disabled={busyAction !== null} onClick={() => void handleDelete([job.id])} className="rounded-lg p-2 text-slate-600 transition hover:bg-rose-400/10 hover:text-rose-300 disabled:opacity-30"><Icon name="trash" className="h-4 w-4" /></button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {(error || notice) && (
        <div className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${error ? 'border-rose-400/20 bg-rose-400/[0.06] text-rose-200' : 'border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200'}`} role={error ? 'alert' : 'status'}>
          <span>{error || notice}</span>
          <button type="button" onClick={() => { setError(null); setNotice(null); }} className="shrink-0 text-current opacity-60 hover:opacity-100" aria-label="Dismiss message">×</button>
        </div>
      )}
    </div>
  );
}
