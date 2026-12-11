import { useEffect, useState } from 'react';
import {
  getRedditSettings,
  getRedditTTSModels,
  refreshRedditTTSModels,
  updateRedditTTSModel,
  updateRedditWhisperModel,
  uploadRedditVoiceSample,
} from '../services/api';
import type { RedditSettingsResponse, RedditWhisperSettings } from '../services/api';
import { YoutubeChannelsSection } from './YoutubeChannelsSection';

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
  return error instanceof Error ? error.message : 'Unable to load Reddit settings.';
}

function requiresSampleAudio(model: string): boolean {
  const normalizedModel = model.toLowerCase().replaceAll('_', '-');
  return normalizedModel.includes('xtts')
    || normalizedModel.includes('your-tts')
    || normalizedModel.includes('voice-cloning')
    || normalizedModel.includes('voice-clone')
    || normalizedModel.includes('voice cloning');
}

export function RedditSettingsSection() {
  const [settings, setSettings] = useState<RedditSettingsResponse | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState('');
  const [selectedWhisperModel, setSelectedWhisperModel] = useState<RedditWhisperSettings['model']>('whisperx');
  const [whisperError, setWhisperError] = useState('');
  const [whisperNotice, setWhisperNotice] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingWhisper, setSavingWhisper] = useState(false);
  const [uploading, setUploading] = useState(false);

  const loadSettings = async () => {
    setLoading(true);
    setError('');
    try {
      const [settingsResponse, modelResponse] = await Promise.all([
        getRedditSettings(),
        getRedditTTSModels(),
      ]);
      setSettings(settingsResponse);
      setSelectedModel(settingsResponse.tts.model);
      setSelectedWhisperModel(settingsResponse.whisper.model);
      setModels(modelResponse.models);
      setCatalogError(modelResponse.error ?? '');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void loadSettings(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const handleRefreshModels = async () => {
    setRefreshing(true);
    setError('');
    setNotice('');
    try {
      const response = await refreshRedditTTSModels();
      setModels(response.models);
      setCatalogError(response.error ?? '');
      setNotice(`Loaded ${response.models.length} Coqui voice model${response.models.length === 1 ? '' : 's'}.`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveModel = async () => {
    if (!selectedModel) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await updateRedditTTSModel(selectedModel);
      setSettings((current) => current ? { ...current, ...response } : response);
      setNotice('Reddit voice model saved. New renders will use this model.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveWhisperModel = async () => {
    setSavingWhisper(true);
    setWhisperError('');
    setWhisperNotice('');
    try {
      const response = await updateRedditWhisperModel(selectedWhisperModel);
      setSettings((current) => current ? { ...current, ...response } : response);
      setWhisperNotice('Reddit transcription model saved. New subtitle renders will use this model.');
    } catch (requestError) {
      setWhisperError(errorMessage(requestError));
    } finally {
      setSavingWhisper(false);
    }
  };

  const handleSampleAudio = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const response = await uploadRedditVoiceSample(file);
      setSettings((current) => current ? {
        ...current,
        sample_audio_configured: true,
        tts: { ...current.tts, sample_audio_filename: response.sample_audio_filename },
      } : current);
      setNotice('Voice sample uploaded. New renders will use it for this voice-cloning model.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setUploading(false);
    }
  };

  const needsSample = requiresSampleAudio(selectedModel);
  const modelOptions = selectedModel && !models.includes(selectedModel)
    ? [selectedModel, ...models]
    : models;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white">Reddit transcription model</h2>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            Faster-Whisper small.en is the lighter option and runs with int8 on CPU or float16 on GPU. WhisperX large-v3 remains available for higher-accuracy transcription.
          </p>
        </div>
        {whisperError && <p role="alert" className="mt-4 rounded-xl border border-rose-800/70 bg-rose-950/50 p-3 text-xs text-rose-300">{whisperError}</p>}
        {whisperNotice && <p role="status" className="mt-4 rounded-xl border border-emerald-800/70 bg-emerald-950/40 p-3 text-xs text-emerald-300">{whisperNotice}</p>}
        <div className="mt-5 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
          <label className="flex flex-col gap-2 text-xs font-semibold text-slate-400">
            Speech-to-text model
            <select
              value={selectedWhisperModel}
              onChange={(event) => setSelectedWhisperModel(event.target.value as RedditWhisperSettings['model'])}
              disabled={loading}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-slate-200 disabled:opacity-50"
            >
              <option value="whisperx">WhisperX large-v3 (existing)</option>
              <option value="faster-whisper">Faster-Whisper small.en (lighter)</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void handleSaveWhisperModel()}
            disabled={loading || savingWhisper || selectedWhisperModel === settings?.whisper.model}
            className="rounded-xl bg-indigo-600 px-4 py-3 text-xs font-bold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingWhisper ? 'Saving…' : 'Save transcription model'}
          </button>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white">Reddit voice model</h2>
            <p className="mt-1 text-xs text-slate-400">Choose which available Coqui TTS voice narrates future Reddit videos.</p>
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshModels()}
            disabled={refreshing}
            className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700 disabled:opacity-50"
          >
            {refreshing ? 'Refreshing…' : 'Refresh models'}
          </button>
        </div>

        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-800/70 bg-rose-950/50 p-3 text-xs text-rose-300">{error}</p>}
        {catalogError && <p role="status" className="mt-4 rounded-xl border border-amber-800/70 bg-amber-950/40 p-3 text-xs text-amber-200">{catalogError}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-800/70 bg-emerald-950/40 p-3 text-xs text-emerald-300">{notice}</p>}

        <div className="mt-5 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
          <label className="flex flex-col gap-2 text-xs font-semibold text-slate-400">
            Coqui TTS model
            <select
              value={selectedModel}
              onChange={(event) => setSelectedModel(event.target.value)}
              disabled={loading || models.length === 0}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-slate-200 disabled:opacity-50"
            >
              {modelOptions.length === 0
                ? <option value="">No models loaded</option>
                : modelOptions.map((model) => <option key={model} value={model}>{model}</option>)}
            </select>
          </label>
          <button
            type="button"
            onClick={() => void handleSaveModel()}
            disabled={loading || saving || !selectedModel || models.length === 0 || selectedModel === settings?.tts.model}
            className="rounded-xl bg-indigo-600 px-4 py-3 text-xs font-bold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save voice model'}
          </button>
        </div>

        {needsSample && (
          <div className="mt-5 space-y-3 rounded-2xl border border-violet-500/20 bg-violet-500/[0.06] p-4">
            <div>
              <h3 className="text-sm font-semibold text-violet-100">Voice-cloning sample audio</h3>
              <p className="mt-1 text-xs leading-5 text-slate-400">
                XTTS and voice-cloning models need a clear recording of the voice to imitate. Upload WAV, MP3, FLAC, OGG, or M4A audio (up to 25 MB).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-violet-500">
                <input
                  type="file"
                  accept=".wav,.mp3,.flac,.ogg,.m4a,audio/*"
                  onChange={(event) => void handleSampleAudio(event)}
                  disabled={uploading}
                  className="sr-only"
                />
                {uploading ? 'Uploading sample…' : settings?.sample_audio_configured ? 'Replace sample audio' : 'Upload sample audio'}
              </label>
              <span className="text-xs text-slate-400">
                {settings?.sample_audio_configured ? 'A voice sample is ready.' : 'No voice sample uploaded.'}
              </span>
            </div>
          </div>
        )}
        {loading && <p className="mt-4 text-xs text-slate-500">Loading Reddit voice settings…</p>}
      </section>

      <YoutubeChannelsSection />
    </div>
  );
}
