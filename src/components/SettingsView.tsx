import React, { useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Smartphone,
  Upload,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  AppSettings,
  DiagnosticsSnapshot,
  GeminiModelId,
  LocaleCode,
} from '../types';
import { CustomDropdown, DropdownOption } from './CustomDropdown';
import { SumSanBadge } from './SumSanBadge';
import { translationService } from '../services/translationService';
import { storageService } from '../services/storageService';
import { ttsService } from '../services/ttsService';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  diagnostics: DiagnosticsSnapshot;
  voices: SpeechSynthesisVoice[];
  onTestAudioUnlock: () => void;
  onImportSuccess: () => void;
}

const MODEL_OPTIONS: DropdownOption<GeminiModelId>[] = [
  {
    value: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    badge: 'Fastest',
    description: 'Ultra-low latency for real-time voice conversations & dialects.',
  },
  {
    value: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    badge: 'Balanced',
    description: 'Higher nuance for complex medical, formal, or Chhattisgarhi idioms.',
  },
];

const VOICE_LOCALES: Array<{ locale: LocaleCode; label: string }> = [
  { locale: 'es-MX', label: 'Mexican Spanish (es-MX)' },
  { locale: 'en-US', label: 'US English (en-US)' },
  { locale: 'hi-IN', label: 'Hindi / India (hi-IN)' },
  { locale: 'en-AU', label: 'Australian English (en-AU)' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  diagnostics,
  voices,
  onTestAudioUnlock,
  onImportSuccess,
}) => {
  const [showKey, setShowKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestResult, setKeyTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleTestKey = async () => {
    setTestingKey(true);
    setKeyTestResult(null);
    try {
      const result = await translationService.testApiKey(
        settings.geminiApiKey,
        settings.geminiModel
      );
      setKeyTestResult({ ok: result.ok, message: result.message });
    } finally {
      setTestingKey(false);
    }
  };

  const handleExportBackup = () => {
    const json = storageService.exportBackup(false);
    const stamp = new Date().toISOString().slice(0, 10);
    storageService.triggerDownload(
      `vozbridge-backup-${stamp}.json`,
      json,
      'application/json;charset=utf-8'
    );
    setBackupMessage({
      ok: true,
      text: 'Backup exported (your API key was excluded for safety).',
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = storageService.importBackup(text);
      setBackupMessage({ ok: res.ok, text: res.message });
      if (res.ok) onImportSuccess();
    } catch {
      setBackupMessage({ ok: false, text: 'Could not read selected file.' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* BYOK Gemini API Card */}
      <section className="vb-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-teal-400 shrink-0" />
            <div>
              <h2 className="text-lg font-extrabold">BYOK Gemini API (Local-Only Key)</h2>
              <p className="text-xs vb-text-muted">
                Stored exclusively in your browser&apos;s localStorage. Zero backend servers. Without
                a key, VozBridge runs seamlessly in offline fallback mode.
              </p>
            </div>
          </div>
          <span
            className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 border ${
              settings.geminiApiKey.trim().length > 10
                ? 'bg-teal-500/15 text-teal-300 border-teal-500/40'
                : 'vb-subtle vb-text-muted border-transparent'
            }`}
          >
            {settings.geminiApiKey.trim().length > 10 ? 'Key Saved' : 'Fallback Mode'}
          </span>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="gemini-api-key-input"
              className="block text-xs font-semibold uppercase tracking-wider vb-text-muted mb-1.5"
            >
              Google Gemini API Key
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  id="gemini-api-key-input"
                  type={showKey ? 'text' : 'password'}
                  value={settings.geminiApiKey}
                  onChange={(e) => onUpdateSettings({ geminiApiKey: e.target.value })}
                  placeholder="AIza..."
                  autoComplete="off"
                  className="w-full min-h-[48px] rounded-xl vb-subtle pl-3.5 pr-12 text-sm font-mono placeholder:text-slate-400 focus:border-teal-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg vb-text-muted hover:text-teal-400 cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleTestKey()}
                disabled={!settings.geminiApiKey.trim() || testingKey}
                className="min-h-[48px] px-4 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm transition cursor-pointer shrink-0"
              >
                {testingKey ? 'Testing...' : 'Test Key'}
              </button>
            </div>
          </div>

          {keyTestResult && (
            <div
              className={`rounded-xl p-3 text-xs font-semibold flex items-center gap-2 border ${
                keyTestResult.ok
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
              }`}
            >
              {keyTestResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              <span className="break-words">{keyTestResult.message}</span>
            </div>
          )}

          <CustomDropdown
            label="Gemini Translation Model"
            value={settings.geminiModel}
            options={MODEL_OPTIONS}
            onChange={(model) => onUpdateSettings({ geminiModel: model })}
          />
        </div>
      </section>

      {/* Audio, Speech Rate, Echo Guard & Accessibility */}
      <section className="vb-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Volume2 className="w-5 h-5 text-amber-400" />
          <h2 className="text-lg font-extrabold">Voice, Audio &amp; Accessibility</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Standard TTS Speed */}
          <div className="vb-subtle rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Standard TTS Speed</span>
              <span className="text-teal-400">{settings.ttsRate.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.8}
              max={1.3}
              step={0.05}
              value={settings.ttsRate}
              onChange={(e) => onUpdateSettings({ ttsRate: Number(e.target.value) })}
              aria-label="Standard TTS speech rate"
              className="w-full accent-teal-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] vb-text-muted">
              <span>0.80x Slower</span>
              <span>1.00x</span>
              <span>1.30x Faster</span>
            </div>
          </div>

          {/* Grandma Mode TTS Speed */}
          <div className="vb-subtle rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Grandma Mode Speed</span>
              <span className="text-amber-400">{settings.grandmaTtsRate.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.8}
              max={1.15}
              step={0.05}
              value={settings.grandmaTtsRate}
              onChange={(e) => onUpdateSettings({ grandmaTtsRate: Number(e.target.value) })}
              aria-label="Grandma mode TTS speech rate"
              className="w-full accent-amber-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] vb-text-muted">
              <span>0.80x</span>
              <span>0.85x Default</span>
              <span>1.15x</span>
            </div>
          </div>

          {/* STT Confidence Filter */}
          <div className="vb-subtle rounded-xl p-3.5 space-y-2 sm:col-span-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Background Noise Confidence Filter</span>
              <span className="text-teal-400">{Math.round(settings.minConfidence * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={0.85}
              step={0.05}
              value={settings.minConfidence}
              onChange={(e) => onUpdateSettings({ minConfidence: Number(e.target.value) })}
              aria-label="Speech confidence threshold"
              className="w-full accent-teal-500 cursor-pointer"
            />
            <p className="text-[11px] vb-text-muted">
              Ignores low-confidence background chatter in cafes or taxis. Lower if soft voices are
              skipped.
            </p>
          </div>
        </div>

        {/* Toggle Switches */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            {
              key: 'echoGuardEnabled' as const,
              title: 'Half-Duplex Echo Guard',
              desc: 'Pauses mic during TTS playback, then resumes cleanly.',
              value: settings.echoGuardEnabled,
            },
            {
              key: 'autoSpeak' as const,
              title: 'Auto-Speak Translations',
              desc: 'Read translated clauses aloud sequentially.',
              value: settings.autoSpeak,
            },
            {
              key: 'reducedMotion' as const,
              title: 'Reduced Motion',
              desc: 'Disable pulse rings & animations for visual comfort.',
              value: settings.reducedMotion,
            },
            {
              key: 'theme' as const,
              title: 'Light Mode Theme',
              desc: 'Switch from default Slate Dark to crisp Light Mode.',
              value: settings.theme === 'light',
            },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              role="switch"
              aria-checked={item.value}
              onClick={() => {
                if (item.key === 'theme') {
                  onUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
                } else {
                  onUpdateSettings({ [item.key]: !item.value });
                }
              }}
              className="min-h-[64px] vb-subtle rounded-xl p-3.5 flex items-center justify-between gap-3 text-left hover:border-teal-500/50 transition cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-sm font-bold">{item.title}</div>
                <div className="text-xs vb-text-muted">{item.desc}</div>
              </div>
              <span
                className={`shrink-0 w-12 h-7 rounded-full p-1 transition flex items-center ${
                  item.value ? 'bg-teal-500 justify-end' : 'bg-slate-600 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow" />
              </span>
            </button>
          ))}
        </div>

        {/* Preferred Device TTS Voices per Locale (CustomDropdown — zero native <select>) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {VOICE_LOCALES.map(({ locale, label }) => {
            const matchingVoices = ttsService.getVoicesForLocale(locale);
            const options: DropdownOption<string>[] = [
              {
                value: '__auto__',
                label: 'Auto-Select Best Natural Voice',
                description:
                  matchingVoices[0]?.name
                    ? `Recommended: ${matchingVoices[0].name}`
                    : 'Uses device default fallback',
              },
              ...matchingVoices.map((v) => ({
                value: v.name,
                label: v.name,
                badge: v.lang,
                description: v.localService ? 'On-device voice' : 'Network voice',
              })),
            ];

            return (
              <CustomDropdown
                key={locale}
                label={label}
                value={settings.preferredVoices[locale] || '__auto__'}
                options={options}
                onChange={(val) =>
                  onUpdateSettings({
                    preferredVoices: {
                      ...settings.preferredVoices,
                      [locale]: val === '__auto__' ? undefined : val,
                    },
                  })
                }
              />
            );
          })}
        </div>
      </section>

      {/* Diagnostics Panel & iOS Safari / Android Chrome Guidance */}
      <section className="vb-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-indigo-400" />
            <h2 className="text-lg font-extrabold">Diagnostics &amp; Device Audio</h2>
          </div>

          <button
            type="button"
            onClick={onTestAudioUnlock}
            className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs sm:text-sm px-4 py-2 transition cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            Test iOS Safari Audio Unlock
          </button>
        </div>

        {/* Live Telemetry Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="vb-subtle rounded-xl p-3">
            <div className="text-[11px] uppercase font-bold vb-text-muted">Live Latency</div>
            <div className="text-lg font-extrabold text-teal-400 mt-0.5">
              {diagnostics.lastLatencyMs !== null ? `${diagnostics.lastLatencyMs} ms` : '—'}
            </div>
            <div className="text-[11px] vb-text-muted">
              {diagnostics.lastAdapter === 'gemini'
                ? 'Gemini Live'
                : diagnostics.lastAdapter === 'fallback'
                  ? 'Offline Adapter'
                  : 'Idle'}
            </div>
          </div>

          <div className="vb-subtle rounded-xl p-3">
            <div className="text-[11px] uppercase font-bold vb-text-muted">Active STT Locale</div>
            <div className="text-lg font-extrabold text-amber-400 mt-0.5">
              {diagnostics.sttLocale}
            </div>
            <div className="text-[11px] vb-text-muted">
              {diagnostics.sttSupported
                ? `Watchdog restarts: ${diagnostics.sttRestartCount}`
                : 'Web Speech unavailable'}
            </div>
          </div>

          <div className="vb-subtle rounded-xl p-3">
            <div className="text-[11px] uppercase font-bold vb-text-muted">Device TTS Voices</div>
            <div className="text-lg font-extrabold mt-0.5">{voices.length}</div>
            <div className="text-[11px] vb-text-muted">
              {diagnostics.audioUnlocked ? 'Audio Unlocked ✓' : 'Tap Unlock Test'}
            </div>
          </div>

          <div className="vb-subtle rounded-xl p-3">
            <div className="text-[11px] uppercase font-bold vb-text-muted">Mic &amp; Network</div>
            <div className="text-lg font-extrabold mt-0.5 capitalize">
              {diagnostics.micPermission}
            </div>
            <div className="text-[11px] vb-text-muted">
              {diagnostics.online ? 'Online' : 'Offline Mode'}
            </div>
          </div>
        </div>

        {/* Inline iOS Safari / Android Chrome Guidance */}
        <div className="rounded-xl vb-subtle p-4 space-y-2 border-l-4 border-l-indigo-400">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Smartphone className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>iOS Safari &amp; Android Chrome Mic &amp; Audio-Unlock Guide</span>
          </div>
          <ul className="text-xs vb-text-secondary space-y-1.5 list-disc pl-5 leading-relaxed">
            <li>
              <strong>iOS Safari:</strong> Safari mutes speech synthesis until a direct tap occurs.
              Tap <em>Test iOS Safari Audio Unlock</em> above (or Start Live Session) once per visit,
              ensure the physical Ring/Silent switch is off, and check{' '}
              <code>Settings → Safari → Microphone → Allow</code>.
            </li>
            <li>
              <strong>Android Chrome:</strong> For best Hindi/Chhattisgarhi &amp; Mexican Spanish
              voices, install Google Speech Services voices in Android{' '}
              <code>Settings → System → Languages → Text-to-speech</code>. Bluetooth earbuds work
              seamlessly with Half-Duplex Echo Guard.
            </li>
          </ul>
        </div>
      </section>

      {/* JSON Backup Export / Import */}
      <section className="vb-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          <div>
            <h2 className="text-lg font-extrabold">Local Data Backup (JSON Export / Import)</h2>
            <p className="text-xs vb-text-muted">
              Back up all transcripts, custom glossary terms, pinned phrases, and preferences.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportBackup}
            className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold text-sm px-4 py-2.5 transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export JSON Backup
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[48px] inline-flex items-center gap-2 rounded-xl vb-subtle hover:border-teal-400 font-bold text-sm px-4 py-2.5 transition cursor-pointer"
          >
            <Upload className="w-4 h-4 text-teal-400" />
            Import JSON Backup
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
        </div>

        {backupMessage && (
          <p
            className={`text-xs font-semibold ${
              backupMessage.ok ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {backupMessage.text}
          </p>
        )}
      </section>

      {/* About Card with SUM & SAN LAB Studio Credit */}
      <section className="vb-card rounded-2xl p-4 sm:p-5 space-y-3">
        <h2 className="text-lg font-extrabold">About VozBridge</h2>
        <p className="text-xs sm:text-sm vb-text-secondary leading-relaxed">
          VozBridge is a zero-paywall, zero-ad, offline-first voice interpretation PWA built for
          real everyday communication across Mexico (<code>en-US ↔ es-MX</code>) and India ↔
          Australia family bridges (<code>hi-IN + Chhattisgarhi ↔ en-AU</code>).
        </p>
        <SumSanBadge variant="card" />
      </section>
    </div>
  );
};
