import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { PipelineStatus, TranscriptTurn } from '../types';
import { EnrolledSpeaker } from '../services/groupAudioService';
import { useLanguage } from '../contexts/LanguageContext';

export type GroupSubMode = 'multi' | 'lecture';

interface GroupModeStageProps {
  turns: TranscriptTurn[];
  groupSubMode: GroupSubMode;
  onChangeGroupSubMode: (subMode: GroupSubMode) => void;
  enrolledSpeakers: EnrolledSpeaker[];
  activeTalkingSpeakerId: string | null;
  diarizingChunk: boolean;
  groupStage?: 'ready' | 'listening' | 'uploading' | 'translating';
  diarizeRetryHint?: string | null;
  onDismissDiarizeHint?: () => void;
  enrollingPhase: 'idle' | 'recording' | 'analyzing';
  enrollingCountdown: number | null;
  enrollError: string | null;
  onStartEnrollSample: () => Promise<boolean>;
  onClearEnrollError: () => void;
  onRemoveSpeaker: (speakerId: string) => void;
  onJumpToOneToOne: () => void;
  feedPaused: boolean;
  onToggleFeedPaused: () => void;
  groupAudioEnabled: boolean;
  onToggleGroupAudio: () => void;
  onClearFeed: () => void;
  canUndoClear: boolean;
  onUndoClear: () => void;
  interimText: string;
  status: PipelineStatus;
  onReplayTurn: (turn: TranscriptTurn) => void;
}

interface ColorTheme {
  pillCls: string;
  activeRingCls: string;
  borderCls: string;
  dotCls: string;
}

const SPEAKER_PALETTE: ColorTheme[] = [
  {
    pillCls: 'bg-teal-500/20 text-teal-300 border-teal-400/50',
    activeRingCls: 'ring-2 ring-teal-400 bg-teal-500 text-slate-950 border-teal-300',
    borderCls: 'border-l-teal-400',
    dotCls: 'bg-teal-400',
  },
  {
    pillCls: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
    activeRingCls: 'ring-2 ring-amber-400 bg-amber-500 text-slate-950 border-amber-300',
    borderCls: 'border-l-amber-400',
    dotCls: 'bg-amber-400',
  },
  {
    pillCls: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/50',
    activeRingCls: 'ring-2 ring-indigo-400 bg-indigo-500 text-white border-indigo-300',
    borderCls: 'border-l-indigo-400',
    dotCls: 'bg-indigo-400',
  },
  {
    pillCls: 'bg-rose-500/20 text-rose-300 border-rose-400/50',
    activeRingCls: 'ring-2 ring-rose-400 bg-rose-500 text-white border-rose-300',
    borderCls: 'border-l-rose-400',
    dotCls: 'bg-rose-400',
  },
  {
    pillCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
    activeRingCls: 'ring-2 ring-emerald-400 bg-emerald-500 text-slate-950 border-emerald-300',
    borderCls: 'border-l-emerald-400',
    dotCls: 'bg-emerald-400',
  },
  {
    pillCls: 'bg-sky-500/20 text-sky-300 border-sky-400/50',
    activeRingCls: 'ring-2 ring-sky-400 bg-sky-500 text-slate-950 border-sky-300',
    borderCls: 'border-l-sky-400',
    dotCls: 'bg-sky-400',
  },
  {
    pillCls: 'bg-violet-500/20 text-violet-300 border-violet-400/50',
    activeRingCls: 'ring-2 ring-violet-400 bg-violet-500 text-white border-violet-300',
    borderCls: 'border-l-violet-400',
    dotCls: 'bg-violet-400',
  },
  {
    pillCls: 'bg-orange-500/20 text-orange-300 border-orange-400/50',
    activeRingCls: 'ring-2 ring-orange-400 bg-orange-500 text-slate-950 border-orange-300',
    borderCls: 'border-l-orange-400',
    dotCls: 'bg-orange-400',
  },
];

const GUEST_STYLE: ColorTheme = {
  pillCls: 'bg-slate-500/20 vb-text-secondary border-slate-400/40',
  activeRingCls: 'ring-2 ring-slate-400 bg-slate-600 text-white border-slate-400',
  borderCls: 'border-l-slate-400',
  dotCls: 'bg-slate-400',
};

function getColorByIndex(index: number): ColorTheme {
  return SPEAKER_PALETTE[Math.abs(index) % SPEAKER_PALETTE.length];
}

function resolveTurnTheme(
  speakerId: string,
  speakerLabel: string,
  enrolledSpeakers: EnrolledSpeaker[]
): ColorTheme {
  const match = enrolledSpeakers.find(
    (s) =>
      s.speakerId === speakerId ||
      s.name.toLowerCase() === speakerLabel.toLowerCase()
  );
  if (match) return getColorByIndex(match.colorIndex);

  // Deterministic color for Guest 1, Guest 2, etc.
  const guestMatch = /(\d+)/.exec(speakerId || speakerLabel);
  if (guestMatch) {
    const idx = Math.max(0, Number(guestMatch[1]) - 1);
    return getColorByIndex(idx);
  }
  return GUEST_STYLE;
}

/**
 * Group Mode (Unlimited Voice-Enrolled Speakers + Automatic Speaker Switching):
 * - "+ Add Speaker" 4–5s voice sample modal (Gemini extracts name + vocal profile automatically)
 * - Slim horizontal Enrolled Speakers strip highlighting who is currently talking
 * - Zero manual speaker switching during conversation
 * - Internally scrollable live subtitle feed with Overlap & Unclear badges
 * - Muted by default with 1-tap Earphones Audio toggle, Pause/Resume, Clear + Undo, 1:1 Focus
 */
export const GroupModeStage: React.FC<GroupModeStageProps> = ({
  turns,
  groupSubMode,
  onChangeGroupSubMode,
  enrolledSpeakers,
  activeTalkingSpeakerId,
  diarizingChunk,
  groupStage = 'ready',
  diarizeRetryHint,
  onDismissDiarizeHint,
  enrollingPhase,
  enrollingCountdown,
  enrollError,
  onStartEnrollSample,
  onClearEnrollError,
  onRemoveSpeaker,
  onJumpToOneToOne,
  feedPaused,
  onToggleFeedPaused,
  groupAudioEnabled,
  onToggleGroupAudio,
  onClearFeed,
  canUndoClear,
  onUndoClear,
  interimText,
  status,
  onReplayTurn,
}) => {
  const { t } = useLanguage();
  const feedRef = useRef<HTMLDivElement>(null);
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [userScrolledUp, setUserScrolledUp] = useState(false);

  const isListening = status === 'listening' || status === 'translating';

  // Auto-scroll to newest turn UNLESS the user has manually scrolled up to read earlier messages
  useEffect(() => {
    if (!feedPaused && !userScrolledUp && feedRef.current) {
      feedRef.current.scrollTo({
        top: feedRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [turns.length, interimText, diarizingChunk, feedPaused, userScrolledUp]);

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setUserScrolledUp(distanceFromBottom > 48);
  };

  const scrollToLatest = () => {
    setUserScrolledUp(false);
    if (feedRef.current) {
      feedRef.current.scrollTo({
        top: feedRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  };

  const handleOpenEnrollModal = () => {
    onClearEnrollError();
    setEnrollModalOpen(true);
  };

  const handleCloseEnrollModal = () => {
    if (enrollingPhase !== 'idle') return;
    onClearEnrollError();
    setEnrollModalOpen(false);
  };

  const handleRecordSampleClick = async () => {
    const ok = await onStartEnrollSample();
    if (ok) {
      setEnrollModalOpen(false);
    }
  };

  return (
    <section
      aria-label="Group rolling caption feed"
      className="flex-1 min-h-0 w-full max-w-full vb-card rounded-xl p-2 flex flex-col gap-1.5 overflow-hidden"
    >
      {/* Row A: Slim Horizontal Context & Enrolled Speakers Strip (scrolls inside, never overflows 375px) */}
      <div
        aria-label="Enrolled speakers"
        className="shrink-0 w-full max-w-full flex items-center gap-1.5 overflow-x-auto pb-0.5"
      >
        {/* Compact People | Lecture Context Pill (symmetrical with 1:1 Chat | Quick) */}
        <div
          role="group"
          aria-label="Group listening style"
          className="inline-flex items-center p-0.5 rounded-full vb-subtle shrink-0 h-7"
        >
          {(
            [
              { value: 'multi', label: t.group.people },
              { value: 'lecture', label: t.group.lecture },
            ] as Array<{ value: GroupSubMode; label: string }>
          ).map((opt) => {
            const active = groupSubMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeGroupSubMode(opt.value)}
                className={`h-6 px-2.5 rounded-full text-[10.5px] font-extrabold whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'vb-text-secondary hover:text-indigo-300'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleOpenEnrollModal}
          className="shrink-0 h-7 px-2.5 rounded-full bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 border border-teal-400/50 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3 h-3 shrink-0" />
          <span className="whitespace-nowrap">{t.group.addSpeaker}</span>
        </button>

        {enrolledSpeakers.map((sp) => {
          const theme = getColorByIndex(sp.colorIndex);
          const isTalking =
            activeTalkingSpeakerId !== null &&
            (activeTalkingSpeakerId === sp.speakerId ||
              activeTalkingSpeakerId.toLowerCase() === sp.name.toLowerCase());
          return (
            <span
              key={sp.speakerId}
              data-enrolled-speaker={sp.name}
              className={`shrink-0 h-7 pl-2 pr-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 transition-all ${
                isTalking ? theme.activeRingCls : theme.pillCls
              }`}
              title={sp.voiceProfile}
            >
              {isTalking && (
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-current animate-pulse shrink-0"
                />
              )}
              <span className="max-w-[96px] truncate">{sp.name}</span>
              <button
                type="button"
                onClick={() => onRemoveSpeaker(sp.speakerId)}
                aria-label={`Remove ${sp.name}`}
                className="h-4 w-4 rounded-full hover:bg-black/20 inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          );
        })}
      </div>

      {/* Row B: Compact Mode Status + Earphones / Pause / Clear / 1:1 Focus */}
      <div className="shrink-0 w-full max-w-full min-w-0 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0 text-[10px] vb-text-muted leading-none">
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              feedPaused
                ? 'bg-amber-400'
                : diarizingChunk || isListening
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-indigo-400'
            }`}
          />
          <span className="truncate font-semibold">
            {feedPaused
              ? t.group.paused
              : groupStage === 'uploading'
                ? t.oneToOne.uploading
                : groupStage === 'translating' || diarizingChunk
                  ? t.oneToOne.translating
                  : groupStage === 'listening' || isListening
                    ? t.group.listeningAuto
                    : t.group.readyHint}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleGroupAudio}
            aria-pressed={groupAudioEnabled}
            title={groupAudioEnabled ? t.group.muteTtsTitle : t.group.enableEarphonesTitle}
            className={`h-7 px-2 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 border cursor-pointer ${
              groupAudioEnabled
                ? 'bg-teal-500/20 text-teal-300 border-teal-400/50'
                : 'vb-subtle vb-text-muted border-transparent hover:border-slate-500'
            }`}
          >
            {groupAudioEnabled ? (
              <Volume2 className="w-3 h-3 shrink-0" />
            ) : (
              <VolumeX className="w-3 h-3 shrink-0" />
            )}
            <span className="whitespace-nowrap">
              {groupAudioEnabled ? t.group.earphonesOn : t.group.earphones}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleFeedPaused}
            aria-pressed={feedPaused}
            aria-label={feedPaused ? t.group.resumeFeed : t.group.pauseFeed}
            title={feedPaused ? t.group.resumeFeed : t.group.pauseFeed}
            className={`h-7 w-7 rounded-lg inline-flex items-center justify-center border cursor-pointer ${
              feedPaused
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-500'
            }`}
          >
            {feedPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            disabled={turns.length === 0}
            onClick={onClearFeed}
            aria-label={t.group.clearFeed}
            title={t.group.clearFeed}
            className="h-7 w-7 rounded-lg vb-subtle vb-text-muted hover:text-rose-300 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onJumpToOneToOne}
            title="1:1"
            className="h-7 px-2 rounded-lg vb-subtle hover:border-teal-400 text-[10px] font-bold text-teal-400 inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
          >
            <span>1:1</span>
            <ArrowUpRight className="w-3 h-3 shrink-0" />
          </button>
        </div>
      </div>

      {/* Actionable Retry/Error Banner when a chunk hits 429, 500, timeout, or empty audio */}
      {diarizeRetryHint && (
        <div
          role="alert"
          className="shrink-0 rounded-lg bg-amber-500/15 border border-amber-400/45 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200 min-w-0 truncate">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
            <span className="truncate">{diarizeRetryHint}</span>
          </span>
          {onDismissDiarizeHint && (
            <button
              type="button"
              onClick={onDismissDiarizeHint}
              aria-label="Dismiss group notice"
              className="shrink-0 h-5 w-5 rounded hover:bg-black/20 inline-flex items-center justify-center text-amber-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Inline Undo Toast after Clear Feed */}
      {canUndoClear && (
        <div
          role="status"
          className="shrink-0 rounded-lg bg-indigo-500/15 border border-indigo-400/40 px-2.5 py-1 flex items-center justify-between gap-2 text-xs"
        >
          <span className="font-semibold text-indigo-300 truncate">{t.group.feedCleared}</span>
          <button
            type="button"
            onClick={onUndoClear}
            className="shrink-0 h-6 px-2 rounded-md bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            {t.group.undo}
          </button>
        </div>
      )}

      {/* Internally Scrollable Chronological Live Subtitle Feed */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={feedRef}
          onScroll={handleFeedScroll}
          className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5 flex flex-col"
        >
        {turns.length === 0 && !interimText ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-4 gap-1.5">
            <Users className="w-6 h-6 text-indigo-400 opacity-80" />
            <p className="text-sm font-extrabold">{t.group.emptyTitle}</p>
            <p className="text-xs vb-text-muted max-w-xs leading-relaxed">
              {t.group.emptySubtitle}
            </p>
          </div>
        ) : groupSubMode === 'lecture' ? (
          <>
            {(() => {
              // Lecture Mode: group consecutive turns into clean flowing training paragraphs
              const paragraphs: Array<{
                key: string;
                label: string;
                firstTs: number;
                items: TranscriptTurn[];
              }> = [];
              for (const turn of turns) {
                const speakerId = String(turn.groupSpeaker ?? 'INSTRUCTOR');
                const matchedEnrolled = enrolledSpeakers.find((s) => s.speakerId === speakerId);
                const label =
                  matchedEnrolled?.name ||
                  (turn.speakerLabel && !/^Guest\s*\d+$/i.test(turn.speakerLabel)
                    ? turn.speakerLabel
                    : 'Instructor');
                const last = paragraphs[paragraphs.length - 1];
                if (last && last.label === label && last.items.length < 4 && !turn.unclear) {
                  last.items.push(turn);
                } else {
                  paragraphs.push({
                    key: `lec-${turn.id}`,
                    label,
                    firstTs: turn.timestamp,
                    items: [turn],
                  });
                }
              }
              return paragraphs.map((para) => {
                const latest = para.items[para.items.length - 1];
                return (
                  <article
                    key={para.key}
                    data-speaker={para.label}
                    style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 88px' }}
                    className="vb-subtle rounded-xl px-3 py-2.5 border-l-4 border-l-indigo-400 space-y-1 shrink-0"
                  >
                    <div className="flex items-center justify-between gap-1.5 text-[10px] tabular-nums">
                      <span className="px-1.5 py-0.5 rounded font-extrabold border leading-none bg-indigo-500/20 text-indigo-300 border-indigo-400/50">
                        {para.label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="vb-text-muted">
                          {new Date(para.firstTs).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={() => onReplayTurn(latest)}
                          aria-label="Replay paragraph"
                          className="h-6 w-6 rounded vb-card inline-flex items-center justify-center hover:border-teal-400 cursor-pointer"
                        >
                          <Volume2 className="w-3 h-3 text-teal-400" />
                        </button>
                      </div>
                    </div>
                    <p className="text-sm sm:text-base font-bold leading-relaxed break-words">
                      {para.items.map((t) => t.translatedText).join(' ')}
                    </p>
                    <p className="text-[11px] vb-text-muted leading-snug break-words">
                      {para.items.map((t) => t.sourceText).join(' ')}
                    </p>
                  </article>
                );
              });
            })()}

            {interimText && (
              <div className="shrink-0 rounded-lg vb-subtle px-2.5 py-1.5 border-l-4 border-l-indigo-400 border border-indigo-400/35 flex items-center justify-between gap-2 text-xs">
                <span className="truncate italic opacity-90">{interimText}</span>
                <span className="shrink-0 text-[10px] font-bold text-indigo-300 uppercase">
                  {status === 'translating' ? 'Translating…' : 'Instructor live'}
                </span>
              </div>
            )}
          </>
        ) : (
          <>
            {turns.map((turn) => {
              const speakerId = String(turn.groupSpeaker ?? 'GUEST_1');
              const displayLabel =
                turn.speakerLabel?.trim() ||
                enrolledSpeakers.find((s) => s.speakerId === speakerId)?.name ||
                (speakerId.startsWith('GUEST_')
                  ? `Guest ${speakerId.replace('GUEST_', '')}`
                  : speakerId);
              const theme = resolveTurnTheme(speakerId, displayLabel, enrolledSpeakers);
              const isUnclear = Boolean(turn.unclear);
              const isOverlap = Boolean(turn.overlap);

              return (
                <article
                  key={turn.id}
                  data-speaker={displayLabel}
                  data-overlap={isOverlap ? 'true' : 'false'}
                  data-unclear={isUnclear ? 'true' : 'false'}
                  style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 72px' }}
                  className={`vb-subtle rounded-lg px-2.5 py-2 border-l-4 ${theme.borderCls} space-y-0.5 shrink-0 ${
                    isUnclear ? 'opacity-75 border border-dashed border-amber-400/45' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 text-[10px] tabular-nums">
                    <div className="flex items-center gap-1 min-w-0 flex-wrap">
                      <span
                        className={`px-1.5 py-0.5 rounded font-extrabold border leading-none inline-flex items-center gap-1 shrink-0 ${theme.pillCls}`}
                      >
                        <span className="max-w-[110px] truncate">{displayLabel}</span>
                      </span>

                      {isOverlap && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/50 font-bold leading-none inline-flex items-center gap-0.5 shrink-0"
                          title={t.group.overlapTitle}
                        >
                          <Zap className="w-2.5 h-2.5" />
                          {t.group.overlap}
                        </span>
                      )}

                      <span className="vb-text-muted truncate">
                        {turn.sourceLocale} → {turn.targetLocale}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="vb-text-muted">
                        {new Date(turn.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={() => onReplayTurn(turn)}
                        aria-label="Replay caption"
                        className="h-6 w-6 rounded vb-card inline-flex items-center justify-center hover:border-teal-400 cursor-pointer"
                      >
                        <Volume2 className="w-3 h-3 text-teal-400" />
                      </button>
                    </div>
                  </div>

                  {isUnclear ? (
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-amber-300 inline-flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        {t.group.unclearAudio}
                      </p>
                      <p className="text-xs vb-text-muted italic leading-snug break-words">
                        {turn.sourceText}
                      </p>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm sm:text-base font-bold leading-snug break-words">
                        {turn.translatedText}
                      </p>
                      <p className="text-[11px] vb-text-muted leading-snug break-words">
                        {turn.sourceText}
                      </p>
                    </>
                  )}
                </article>
              );
            })}

            {interimText && (
              <div className="shrink-0 rounded-lg vb-subtle px-2.5 py-1.5 border-l-4 border-l-teal-400 border border-teal-400/35 flex items-center justify-between gap-2 text-xs">
                <span className="truncate italic opacity-90">{interimText}</span>
                <span className="shrink-0 text-[10px] font-bold text-teal-400 uppercase">
                  {status === 'translating' ? 'Translating…' : 'Listening'}
                </span>
              </div>
            )}
          </>
        )}
        </div>
        {userScrolledUp && turns.length > 0 && (
          <button
            type="button"
            onClick={scrollToLatest}
            className="absolute bottom-1.5 right-2 h-7 px-2.5 rounded-full bg-teal-500 text-slate-950 font-extrabold text-[10px] shadow-lg cursor-pointer"
          >
            {t.group.latest}
          </button>
        )}
      </div>

      {/* Compact "+ Add Speaker" Voice Enrollment Modal */}
      {enrollModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.group.enrollTitle}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseEnrollModal();
          }}
        >
          <div className="vb-card w-full max-w-sm rounded-2xl p-4 space-y-3.5 shadow-2xl border border-teal-500/40">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-teal-400 shrink-0" />
                <h2 className="text-base font-extrabold">{t.group.enrollTitle}</h2>
              </div>
              <button
                type="button"
                disabled={enrollingPhase !== 'idle'}
                onClick={handleCloseEnrollModal}
                aria-label="Close"
                className="h-9 w-9 rounded-xl vb-subtle inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs vb-text-secondary leading-relaxed">
              {t.group.enrollSubtitlePrefix} <strong>{t.group.enrollNameWord}</strong>{' '}
              {t.group.enrollAnd} <strong>{t.group.enrollVoiceWord}</strong>{' '}
              {t.group.enrollSubtitleSuffix}
            </p>

            <div className="rounded-xl vb-subtle p-3 space-y-2 border border-slate-700/60">
              <p className="text-xs font-bold text-teal-300 leading-snug">
                &ldquo;My name is [Your Name], I am [Name]&rsquo;s friend.&rdquo;
              </p>
              <p className="text-xs font-bold text-amber-300 leading-snug">
                &ldquo;Me llamo [Tu Nombre], soy amigo de [Nombre].&rdquo;
              </p>
            </div>

            {enrollError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-xs font-semibold text-rose-300"
              >
                {enrollError}
              </div>
            )}

            <button
              type="button"
              disabled={enrollingPhase !== 'idle'}
              onClick={() => void handleRecordSampleClick()}
              className={`w-full h-12 rounded-xl font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-md cursor-pointer ${
                enrollingPhase === 'recording'
                  ? 'bg-rose-600 text-white animate-pulse'
                  : enrollingPhase === 'analyzing'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-teal-500 hover:bg-teal-400 text-slate-950'
              }`}
            >
              {enrollingPhase === 'recording' ? (
                <>
                  <Mic className="w-4 h-4 shrink-0" />
                  <span>
                    {t.group.enrollRecording} ({enrollingCountdown ?? 5}s)…
                  </span>
                </>
              ) : enrollingPhase === 'analyzing' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>{t.group.enrollAnalyzing}</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 shrink-0" />
                  <span>{t.group.enrollRecordBtn}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
