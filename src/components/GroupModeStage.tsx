import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Mic,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  GroupSpeakerId,
  PipelineStatus,
  TranscriptTurn,
} from '../types';

interface GroupModeStageProps {
  turns: TranscriptTurn[];
  activeGroupSpeaker: GroupSpeakerId;
  onSelectGroupSpeaker: (speaker: GroupSpeakerId) => void;
  speakerNames: Record<string, string>;
  onRenameSpeaker: (speakerId: string, newLabel: string) => void;
  diarizationMode: 'auto' | 'manual_fallback';
  diarizingChunk: boolean;
  voiceTagged: boolean;
  voiceTaggingCountdown: number | null;
  onTagMyVoice: () => void;
  onClearMyVoice: () => void;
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

interface SpeakerStyle {
  id: string;
  activeCls: string;
  borderCls: string;
  pillCls: string;
}

const SPEAKER_STYLES: Record<string, SpeakerStyle> = {
  S1: {
    id: 'S1',
    activeCls: 'bg-teal-500 text-slate-950 border-teal-400 shadow-sm',
    borderCls: 'border-l-teal-400',
    pillCls: 'bg-teal-500/20 text-teal-300 border-teal-400/50',
  },
  S2: {
    id: 'S2',
    activeCls: 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm',
    borderCls: 'border-l-amber-400',
    pillCls: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
  },
  S3: {
    id: 'S3',
    activeCls: 'bg-indigo-500 text-white border-indigo-400 shadow-sm',
    borderCls: 'border-l-indigo-400',
    pillCls: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/50',
  },
  S4: {
    id: 'S4',
    activeCls: 'bg-rose-500 text-white border-rose-400 shadow-sm',
    borderCls: 'border-l-rose-400',
    pillCls: 'bg-rose-500/20 text-rose-300 border-rose-400/50',
  },
  Me: {
    id: 'Me',
    activeCls: 'bg-slate-200 text-slate-950 border-slate-300 shadow-sm',
    borderCls: 'border-l-slate-300',
    pillCls: 'bg-slate-500/25 vb-text-secondary border-slate-400/50',
  },
};

const SLATE_FALLBACK_STYLE: SpeakerStyle = {
  id: 'S5',
  activeCls: 'bg-slate-600 text-white border-slate-500 shadow-sm',
  borderCls: 'border-l-slate-400',
  pillCls: 'bg-slate-500/20 vb-text-secondary border-slate-400/40',
};

const MANUAL_SPEAKERS: GroupSpeakerId[] = ['S1', 'S2', 'S3', 'Me'];

function getSpeakerStyle(id?: string): SpeakerStyle {
  if (!id) return SPEAKER_STYLES.S1;
  return SPEAKER_STYLES[id] ?? SLATE_FALLBACK_STYLE;
}

/**
 * Group Mode (Auto Multi-Speaker Diarization + Overlap Handling + Tabletop Subtitles):
 * - Captures rolling ~8.5s audio chunks via MediaRecorder -> /api/group-diarize
 * - Separates distinct speakers (S1 Teal, S2 Amber, S3 Indigo, S4 Rose, S5+ Slate, Me)
 * - Highlights crosstalk ("⚡ Overlap") & garbled audio ("Unclear audio — ask to repeat")
 * - 1-tap inline speaker pill rename without interrupting the mic
 * - Optional 4s "+ Tag My Voice" enrollment for "Me"
 * - Graceful fallback to manual S1 | S2 | S3 | Me switcher when offline/local dev
 * - Strictly muted by default with 1-tap Earphones Audio toggle & quick 1:1 Focus jump
 */
export const GroupModeStage: React.FC<GroupModeStageProps> = ({
  turns,
  activeGroupSpeaker,
  onSelectGroupSpeaker,
  speakerNames,
  onRenameSpeaker,
  diarizationMode,
  diarizingChunk,
  voiceTagged,
  voiceTaggingCountdown,
  onTagMyVoice,
  onClearMyVoice,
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
  const feedRef = useRef<HTMLDivElement>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const isListening = status === 'listening' || status === 'translating';

  useEffect(() => {
    if (!feedPaused && feedRef.current) {
      feedRef.current.scrollTo({
        top: feedRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [turns.length, interimText, diarizingChunk, feedPaused]);

  const resolveDisplayLabel = (speakerId: string, fallbackLabel?: string): string => {
    const custom = speakerNames[speakerId]?.trim();
    if (custom) return custom;
    if (fallbackLabel && fallbackLabel.trim()) return fallbackLabel.trim();
    return speakerId;
  };

  const openRename = (speakerId: string, currentLabel?: string) => {
    setRenamingId(speakerId);
    setRenameDraft(resolveDisplayLabel(speakerId, currentLabel));
  };

  const submitRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingId) return;
    onRenameSpeaker(renamingId, renameDraft.trim());
    setRenamingId(null);
    setRenameDraft('');
  };

  const activeStyle = getSpeakerStyle(activeGroupSpeaker);

  return (
    <section
      aria-label="Group rolling caption feed"
      className="flex-1 min-h-0 w-full max-w-full vb-card rounded-xl p-2 flex flex-col gap-1.5 overflow-hidden"
    >
      {/* Clear Mode Cue Strip */}
      <div className="shrink-0 flex items-center justify-between gap-1.5 px-1 text-[10px] vb-text-muted leading-none min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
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
          <span className="truncate">
            {diarizingChunk
              ? 'Separating speakers & overlap…'
              : diarizationMode === 'auto'
                ? 'Auto multi-speaker • Tap pill to rename • Muted default'
                : 'Live subtitles • Muted by default • Tap S1/S2/S3'}
          </span>
        </div>
        {feedPaused && (
          <span className="shrink-0 font-bold uppercase text-amber-400">Paused</span>
        )}
      </div>

      {/* Control Row 1: Manual/Quick Speaker Pills + Quick 1:1 Focus Jump */}
      <div className="flex items-center justify-between gap-1.5 shrink-0 w-full max-w-full min-w-0">
        <div
          role="group"
          aria-label="Active group speaker"
          className="inline-flex items-center gap-1 min-w-0 shrink overflow-x-auto"
        >
          {MANUAL_SPEAKERS.map((spId) => {
            const style = getSpeakerStyle(spId);
            const active = activeGroupSpeaker === spId;
            const custom = speakerNames[spId]?.trim();
            return (
              <button
                key={spId}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectGroupSpeaker(spId)}
                className={`h-7 px-2 rounded-lg text-[11px] font-bold border cursor-pointer shrink-0 max-w-[78px] truncate ${
                  active
                    ? style.activeCls
                    : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-500'
                }`}
                title={custom ? `${spId}: ${custom}` : spId}
              >
                {custom || spId}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onJumpToOneToOne}
          title="Switch to 1:1 Focus Mode for loud moments"
          className="h-7 px-2 rounded-lg vb-subtle hover:border-teal-400 text-[10px] font-bold text-teal-400 inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
        >
          <span>1:1 Focus</span>
          <ArrowUpRight className="w-3 h-3 shrink-0" />
        </button>
      </div>

      {/* Control Row 2: + Tag My Voice + Earphones Audio + Pause/Resume + Clear */}
      <div className="flex items-center justify-between gap-1 shrink-0 w-full max-w-full min-w-0">
        <button
          type="button"
          disabled={voiceTaggingCountdown !== null}
          onClick={voiceTagged ? onClearMyVoice : onTagMyVoice}
          title={
            voiceTagged
              ? 'Voice tagged as Me — tap to clear sample'
              : 'Record a 4-second sample so your voice is tagged as Me'
          }
          className={`h-7 px-2 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 border cursor-pointer min-w-0 truncate ${
            voiceTaggingCountdown !== null
              ? 'bg-rose-500/20 text-rose-300 border-rose-400/50 animate-pulse'
              : voiceTagged
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/45'
                : 'vb-subtle vb-text-secondary border-transparent hover:border-teal-400/60'
          }`}
        >
          {voiceTaggingCountdown !== null ? (
            <>
              <Mic className="w-3 h-3 shrink-0" />
              <span className="truncate">Speak {voiceTaggingCountdown}s…</span>
            </>
          ) : voiceTagged ? (
            <>
              <Check className="w-3 h-3 shrink-0" />
              <span className="truncate">Me Tagged</span>
            </>
          ) : (
            <>
              <Mic className="w-3 h-3 shrink-0 text-teal-400" />
              <span className="truncate">+ Tag My Voice</span>
            </>
          )}
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleGroupAudio}
            aria-pressed={groupAudioEnabled}
            title={groupAudioEnabled ? 'Mute group TTS' : 'Enable Earphones Audio'}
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
              {groupAudioEnabled ? 'Earphones ON' : 'Earphones'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleFeedPaused}
            aria-pressed={feedPaused}
            aria-label={feedPaused ? 'Resume group feed' : 'Pause group feed'}
            title={feedPaused ? 'Resume Feed' : 'Pause Feed'}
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
            aria-label="Clear group feed"
            title="Clear Feed"
            className="h-7 w-7 rounded-lg vb-subtle vb-text-muted hover:text-rose-300 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline 1-Tap Speaker Rename Bar (never interrupts the mic) */}
      {renamingId && (
        <form
          onSubmit={submitRename}
          className="shrink-0 rounded-lg vb-subtle border border-teal-400/50 px-2 py-1 flex items-center gap-1.5 min-w-0"
        >
          <span className="text-[10px] font-extrabold text-teal-400 shrink-0">
            Rename {renamingId}:
          </span>
          <input
            type="text"
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            placeholder="e.g. Carlos"
            aria-label={`Rename ${renamingId}`}
            autoFocus
            className="flex-1 min-w-0 h-7 rounded-md vb-card px-2 text-base sm:text-xs outline-none focus:border-teal-400"
          />
          <button
            type="submit"
            aria-label="Save speaker name"
            className="h-7 px-2 rounded-md bg-teal-500 text-slate-950 font-extrabold text-[11px] shrink-0 cursor-pointer"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setRenamingId(null)}
            aria-label="Cancel rename"
            className="h-7 w-7 rounded-md vb-card vb-text-muted inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Inline Undo Toast after Clear Feed */}
      {canUndoClear && (
        <div
          role="status"
          className="shrink-0 rounded-lg bg-indigo-500/15 border border-indigo-400/40 px-2.5 py-1 flex items-center justify-between gap-2 text-xs"
        >
          <span className="font-semibold text-indigo-300 truncate">Group feed cleared</span>
          <button
            type="button"
            onClick={onUndoClear}
            className="shrink-0 h-6 px-2 rounded-md bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Undo
          </button>
        </div>
      )}

      {/* Internally Scrollable Chronological Caption Feed (Newest at Bottom) */}
      <div
        ref={feedRef}
        className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5 flex flex-col"
      >
        {turns.length === 0 && !interimText ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-4 gap-1.5">
            <Users className="w-6 h-6 text-indigo-400 opacity-80" />
            <p className="text-sm font-bold">Auto Multi-Speaker Subtitles</p>
            <p className="text-xs vb-text-muted max-w-xs leading-relaxed">
              Tap <strong>Speak English</strong> or <strong>Hablar Español</strong> to detect
              speakers automatically, separate overlapping voices, and rename pills with 1 tap.
            </p>
          </div>
        ) : (
          <>
            {turns.map((turn) => {
              const speakerId = String(
                turn.groupSpeaker ?? (turn.speaker === 'en' ? 'Me' : 'S1')
              );
              const style = getSpeakerStyle(speakerId);
              const displayLabel = resolveDisplayLabel(speakerId, turn.speakerLabel);
              const isUnclear = Boolean(turn.unclear);
              const isOverlap = Boolean(turn.overlap);

              return (
                <article
                  key={turn.id}
                  data-speaker={speakerId}
                  data-overlap={isOverlap ? 'true' : 'false'}
                  data-unclear={isUnclear ? 'true' : 'false'}
                  className={`vb-subtle rounded-lg px-2.5 py-2 border-l-4 ${style.borderCls} space-y-0.5 shrink-0 ${
                    isUnclear ? 'opacity-75 border border-dashed border-amber-400/45' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 text-[10px] tabular-nums">
                    <div className="flex items-center gap-1 min-w-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openRename(speakerId, turn.speakerLabel)}
                        title={`Tap to rename ${displayLabel}`}
                        className={`px-1.5 py-0.5 rounded font-extrabold border leading-none inline-flex items-center gap-1 cursor-pointer shrink-0 ${style.pillCls}`}
                      >
                        <span className="max-w-[90px] truncate">{displayLabel}</span>
                        <Pencil className="w-2.5 h-2.5 opacity-70 shrink-0" />
                      </button>

                      {isOverlap && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/50 font-bold leading-none inline-flex items-center gap-0.5 shrink-0"
                          title="Multiple speakers spoke simultaneously"
                        >
                          <Zap className="w-2.5 h-2.5" />
                          Overlap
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
                        Unclear audio — ask to repeat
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

            {/* Live Interim Caption Bubble at the bottom of the chronological feed */}
            {interimText && (
              <div
                className={`shrink-0 rounded-lg vb-subtle px-2.5 py-1.5 border-l-4 ${activeStyle.borderCls} border border-teal-400/35 flex items-center justify-between gap-2 text-xs`}
              >
                <span className="truncate italic opacity-90">{interimText}</span>
                <span className="shrink-0 text-[10px] font-bold text-teal-400 uppercase">
                  {status === 'translating'
                    ? 'Translating…'
                    : `${resolveDisplayLabel(String(activeGroupSpeaker))} live`}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
