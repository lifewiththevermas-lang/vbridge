import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  SplitSquareVertical,
  Square,
  Volume2,
} from 'lucide-react';
import {
  DirectionMode,
  DisplayCardPayload,
  MexicoSubMode,
  MexicoTone,
  PhraseItem,
  PipelineStatus,
  SpeakerSide,
  TranscriptTurn,
} from '../types';
import { StatusPill } from './StatusPill';
import { FaceToFaceSplitView } from './FaceToFaceSplitView';
import { MexicoPhrasebookView } from './MexicoPhrasebookView';

interface MexicoCorridorViewProps {
  subMode: MexicoSubMode;
  onSubModeChange: (mode: MexicoSubMode) => void;
  tone: MexicoTone;
  onToneChange: (tone: MexicoTone) => void;
  direction: DirectionMode;
  onDirectionChange: (dir: DirectionMode) => void;
  status: PipelineStatus;
  interimText: string;
  turns: TranscriptTurn[];
  activeSplitSpeaker: SpeakerSide | null;
  errorMessage: string | null;
  lastAdapter: 'gemini' | 'fallback' | null;
  lastLatencyMs: number | null;
  pinnedPhraseIds: string[];
  customPhrases: PhraseItem[];
  onTogglePinPhrase: (id: string) => void;
  onStartLiveSession: () => void;
  onStopLiveSession: () => void;
  onStartSplitSpeaker: (speaker: SpeakerSide) => void;
  onTranslateManualText: (text: string, openDisplayCard: boolean) => Promise<void>;
  onSpeak: (text: string, locale: 'en-US' | 'es-MX') => void;
  onInterruptAudio: () => void;
  onShowCard: (payload: DisplayCardPayload) => void;
}

export const MexicoCorridorView: React.FC<MexicoCorridorViewProps> = ({
  subMode,
  onSubModeChange,
  tone,
  onToneChange,
  direction,
  onDirectionChange,
  status,
  interimText,
  turns,
  activeSplitSpeaker,
  errorMessage,
  lastAdapter,
  lastLatencyMs,
  pinnedPhraseIds,
  customPhrases,
  onTogglePinPhrase,
  onStartLiveSession,
  onStopLiveSession,
  onStartSplitSpeaker,
  onTranslateManualText,
  onSpeak,
  onInterruptAudio,
  onShowCard,
}) => {
  const [composerText, setComposerText] = useState('');
  const [composerBusy, setComposerBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isActive = status === 'listening' || status === 'translating' || status === 'speaking' || status === 'echo_guard';
  const latestTurn = turns[0] ?? null;

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked on insecure context
    }
  };

  const handleSpeakForMe = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = composerText.trim();
    if (!trimmed || composerBusy) return;
    setComposerBusy(true);
    try {
      await onTranslateManualText(trimmed, true);
      setComposerText('');
    } finally {
      setComposerBusy(false);
    }
  };

  const handleQuickDemo = async (speaker: SpeakerSide) => {
    const sample =
      speaker === 'en'
        ? 'Could you take me to Paseo de la Reforma, and please speak slowly?'
        : '¡Claro que sí! Son ciento veinte pesos al centro, ¿prefiere ir por la avenida principal?';
    await onTranslateManualText(sample, false);
  };

  return (
    <div className="space-y-4">
      {/* Sub-mode tabs + Tone/Register Selector */}
      <div className="vb-card rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Mexico interpreter modes">
          {(
            [
              { id: 'headset', label: 'Headset Live', icon: <Headphones className="w-4 h-4" /> },
              { id: 'split', label: 'Face-to-Face', icon: <SplitSquareVertical className="w-4 h-4" /> },
              { id: 'phrasebook', label: 'Phrasebook', icon: <BookOpen className="w-4 h-4" /> },
            ] as const
          ).map((tab) => {
            const active = subMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSubModeChange(tab.id)}
                className={`min-h-[48px] rounded-xl px-2 sm:px-3 py-2 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold transition cursor-pointer border ${
                  active
                    ? 'bg-teal-500/20 text-teal-300 border-teal-500/60'
                    : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-600'
                }`}
              >
                {tab.icon}
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Live Tone/Register Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider vb-text-muted">
              Mexican Spanish Register
            </span>
            <span className="vb-text-muted">
              {tone === 'casual'
                ? 'Everyday Mexico (Tú)'
                : tone === 'formal'
                  ? 'Doctors, Banks, Landlords (Usted)'
                  : 'Short phrasing for noisy taxis/markets'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'casual', title: 'Casual', sub: 'Tú' },
                { id: 'formal', title: 'Formal', sub: 'Usted' },
                { id: 'direct', title: 'Direct', sub: 'Short' },
              ] as const
            ).map((opt) => {
              const active = tone === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onToneChange(opt.id)}
                  className={`min-h-[48px] rounded-xl px-2 py-2 text-center transition cursor-pointer border ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-extrabold shadow-sm'
                      : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-500 font-semibold'
                  }`}
                >
                  <div className="text-xs sm:text-sm leading-tight">{opt.title}</div>
                  <div
                    className={`text-[11px] leading-tight mt-0.5 ${
                      active ? 'text-slate-900/80' : 'vb-text-muted'
                    }`}
                  >
                    {opt.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/50 bg-rose-500/15 p-4 text-sm text-rose-200 leading-relaxed"
        >
          {errorMessage}
        </div>
      )}

      {/* SUB-MODE 1: HEADSET / CONTINUOUS INTERPRETER */}
      {subMode === 'headset' && (
        <div className="space-y-4">
          {/* Control Deck */}
          <div className="vb-card rounded-3xl p-4 sm:p-6 space-y-4 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusPill status={status} adapter={lastAdapter} latencyMs={lastLatencyMs} />

              {status === 'speaking' && (
                <button
                  type="button"
                  onClick={onInterruptAudio}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 text-xs font-bold px-3 py-1.5 transition cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Interrupt Audio
                </button>
              )}
            </div>

            {/* Direction Lock */}
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'auto', label: 'Auto-Detect' },
                  { id: 'en_to_local', label: 'EN → ES-MX' },
                  { id: 'local_to_en', label: 'ES-MX → EN' },
                ] as const
              ).map((dir) => {
                const active = direction === dir.id;
                return (
                  <button
                    key={dir.id}
                    type="button"
                    onClick={() => onDirectionChange(dir.id)}
                    className={`min-h-[48px] rounded-xl px-2 py-2 text-xs sm:text-sm font-bold transition cursor-pointer border ${
                      active
                        ? 'bg-teal-500/20 text-teal-300 border-teal-400/60'
                        : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-600'
                    }`}
                  >
                    {dir.label}
                  </button>
                );
              })}
            </div>

            {/* Oversized 1-Tap Start / Stop Live Session Button */}
            <div className="flex flex-col items-center gap-3 pt-1">
              <div className="relative w-full">
                {status === 'listening' && (
                  <span
                    aria-hidden="true"
                    className="vb-mic-pulse respect-motion pointer-events-none absolute inset-0 rounded-2xl border-2 border-teal-400"
                  />
                )}
                <button
                  type="button"
                  onClick={isActive ? onStopLiveSession : onStartLiveSession}
                  className={`relative w-full min-h-[72px] rounded-2xl px-6 py-4 flex items-center justify-center gap-3 text-lg sm:text-xl font-extrabold shadow-xl transition cursor-pointer ${
                    isActive
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-teal-500 hover:bg-teal-400 text-slate-950'
                  }`}
                >
                  {isActive ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
                  <span>{isActive ? 'Stop Live Session' : 'Start Live Session'}</span>
                </button>
              </div>

              {/* Live Interim Speech Buffer Preview */}
              {interimText ? (
                <div className="w-full rounded-2xl vb-subtle p-3.5 text-left">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-teal-400 mb-1">
                    Hearing live...
                  </div>
                  <p className="text-base sm:text-lg font-semibold break-words">{interimText}</p>
                </div>
              ) : (
                <div className="w-full flex flex-wrap items-center justify-center gap-2 pt-1">
                  <span className="text-xs vb-text-muted">Quick test without mic:</span>
                  <button
                    type="button"
                    onClick={() => void handleQuickDemo('en')}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl vb-subtle hover:border-teal-400/60 px-3 py-1.5 text-xs font-semibold text-teal-400 transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Try EN → ES
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickDemo('local')}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl vb-subtle hover:border-amber-400/60 px-3 py-1.5 text-xs font-semibold text-amber-400 transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Try ES → EN
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Giant Glanceable Spotlight of Latest Translation */}
          {latestTurn && (
            <div
              className={`rounded-3xl border-2 p-5 sm:p-6 space-y-3 shadow-lg ${
                latestTurn.speaker === 'en' ? 'vb-local-surface' : 'vb-en-surface'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-bold uppercase tracking-wider ${
                    latestTurn.speaker === 'en' ? 'text-amber-400' : 'text-teal-400'
                  }`}
                >
                  Latest Translation ({latestTurn.targetLocale})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onSpeak(
                        latestTurn.translatedText,
                        latestTurn.targetLocale === 'es-MX' ? 'es-MX' : 'en-US'
                      )
                    }
                    aria-label="Replay latest translation"
                    className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl vb-card hover:border-teal-400/60 transition cursor-pointer"
                  >
                    <Volume2 className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onShowCard({
                        primaryText: latestTurn.translatedText,
                        secondaryText: latestTurn.sourceText,
                        locale: latestTurn.targetLocale,
                        speaker: latestTurn.speaker === 'en' ? 'local' : 'en',
                        label: `${latestTurn.sourceLocale} → ${latestTurn.targetLocale}`,
                      })
                    }
                    aria-label="Show full-screen display card"
                    className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl vb-card hover:border-amber-400/60 transition cursor-pointer"
                  >
                    <Maximize2 className="w-5 h-5" />
                  </button>
                </div>
              </div>
              <p className="text-2xl sm:text-4xl font-extrabold leading-tight break-words">
                {latestTurn.translatedText}
              </p>
              <p className="text-sm sm:text-base vb-text-secondary break-words">
                {latestTurn.sourceText}
              </p>
              {latestTurn.culturalNote && (
                <p className="text-xs vb-text-muted italic">{latestTurn.culturalNote}</p>
              )}
            </div>
          )}

          {/* Speak For Me Composer (Translates, Speaks Aloud & Opens Full-Screen Display Card) */}
          <form onSubmit={handleSpeakForMe} className="vb-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="speak-for-me-input" className="text-sm font-bold">
                Speak For Me — Type to Speak &amp; Show Giant Card
              </label>
              <span className="text-[11px] font-semibold vb-text-muted">Auto-opens Card</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="speak-for-me-input"
                type="text"
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                placeholder="Type in English or Spanish (e.g., Where is the nearest pharmacy?)"
                className="flex-1 min-h-[48px] rounded-xl vb-subtle px-3.5 text-sm placeholder:text-slate-400 focus:border-teal-500 outline-none"
              />
              <button
                type="submit"
                disabled={!composerText.trim() || composerBusy}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm px-5 py-2.5 transition cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
                {composerBusy ? 'Translating...' : 'Speak & Show'}
              </button>
            </div>
          </form>

          {/* Rolling Live Transcript Feed */}
          <section aria-label="Live conversation transcript" className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-bold uppercase tracking-wider vb-text-muted">
                Live Transcript ({turns.length})
              </h2>
              <div className="flex items-center gap-3 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-teal-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-teal-400" />
                  EN (You)
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  ES-MX (Local)
                </span>
              </div>
            </div>

            {turns.length === 0 ? (
              <div className="vb-card rounded-2xl p-6 text-center space-y-2">
                <p className="text-base font-semibold">Ready for hands-free interpretation</p>
                <p className="text-xs sm:text-sm vb-text-muted max-w-md mx-auto">
                  Tap <strong>Start Live Session</strong> with earbuds or phone speaker. Watchdog
                  auto-restart keeps long conversations (&gt;60s) flowing without cutting off.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {turns.map((turn) => {
                  const isYou = turn.speaker === 'en';
                  return (
                    <article
                      key={turn.id}
                      className={`vb-card rounded-2xl p-4 border-l-4 space-y-2 ${
                        isYou ? 'border-l-teal-400' : 'border-l-amber-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-bold ${isYou ? 'text-teal-400' : 'text-amber-400'}`}
                        >
                          {isYou ? 'You (EN-US → ES-MX)' : 'Local (ES-MX → EN-US)'}
                        </span>
                        <span className="vb-text-muted">
                          {new Date(turn.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {' • '}
                          {turn.latencyMs}ms
                        </span>
                      </div>

                      <p className="text-xl sm:text-2xl font-bold leading-snug break-words">
                        {turn.translatedText}
                      </p>
                      <p className="text-sm vb-text-secondary break-words">{turn.sourceText}</p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            onSpeak(
                              turn.translatedText,
                              turn.targetLocale === 'es-MX' ? 'es-MX' : 'en-US'
                            )
                          }
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl vb-subtle hover:border-teal-400/60 px-3 py-1.5 text-xs font-semibold transition cursor-pointer"
                        >
                          <Volume2 className="w-4 h-4 text-teal-400" />
                          Replay
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(turn.id, turn.translatedText)}
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl vb-subtle hover:border-teal-400/60 px-3 py-1.5 text-xs font-semibold transition cursor-pointer"
                        >
                          {copiedId === turn.id ? (
                            <>
                              <Check className="w-4 h-4 text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4 vb-text-muted" />
                              Copy
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onShowCard({
                              primaryText: turn.translatedText,
                              secondaryText: turn.sourceText,
                              locale: turn.targetLocale,
                              speaker: isYou ? 'local' : 'en',
                              label: `${turn.sourceLocale} → ${turn.targetLocale}`,
                            })
                          }
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl vb-subtle hover:border-amber-400/60 px-3 py-1.5 text-xs font-semibold transition cursor-pointer"
                        >
                          <Maximize2 className="w-4 h-4 text-amber-400" />
                          Giant Card
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-MODE 2: FACE-TO-FACE SPLIT MODE */}
      {subMode === 'split' && (
        <FaceToFaceSplitView
          status={status}
          activeSplitSpeaker={activeSplitSpeaker}
          interimText={interimText}
          latestTurn={latestTurn}
          onStartSpeaker={onStartSplitSpeaker}
          onStopAll={onStopLiveSession}
          onSpeak={onSpeak}
          onQuickSimulate={(speaker) => void handleQuickDemo(speaker)}
        />
      )}

      {/* SUB-MODE 3: OFFLINE MEXICAN SPANISH PHRASEBOOK */}
      {subMode === 'phrasebook' && (
        <MexicoPhrasebookView
          tone={tone}
          pinnedIds={pinnedPhraseIds}
          customPhrases={customPhrases}
          onTogglePin={onTogglePinPhrase}
          onSpeak={onSpeak}
          onShowCard={onShowCard}
        />
      )}
    </div>
  );
};
