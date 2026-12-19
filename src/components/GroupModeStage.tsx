import React, { useEffect, useRef } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Users,
  Volume2,
  VolumeX,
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

const SPEAKERS: Array<{
  id: GroupSpeakerId;
  activeCls: string;
  borderCls: string;
  pillCls: string;
}> = [
  {
    id: 'S1',
    activeCls: 'bg-teal-500 text-slate-950 border-teal-400 shadow-sm',
    borderCls: 'border-l-teal-400',
    pillCls: 'bg-teal-500/20 text-teal-300 border-teal-400/50',
  },
  {
    id: 'S2',
    activeCls: 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm',
    borderCls: 'border-l-amber-400',
    pillCls: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
  },
  {
    id: 'S3',
    activeCls: 'bg-indigo-500 text-white border-indigo-400 shadow-sm',
    borderCls: 'border-l-indigo-400',
    pillCls: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/50',
  },
  {
    id: 'Me',
    activeCls: 'bg-slate-200 text-slate-950 border-slate-300 shadow-sm',
    borderCls: 'border-l-slate-400',
    pillCls: 'bg-slate-500/20 vb-text-secondary border-slate-400/40',
  },
];

function speakerMeta(id?: GroupSpeakerId) {
  return SPEAKERS.find((s) => s.id === id) ?? SPEAKERS[0];
}

/**
 * Group Mode (Tabletop Live Subtitles for Meetings & Dinners):
 * - Hands-free continuous rolling feed (auto-flushes on >=1.2s pause or ~15 words)
 * - Chronological feed (newest at bottom, smooth auto-scroll)
 * - Strictly muted by default with 1-tap Earphones Audio toggle
 * - Color-coded Speaker pills (S1 Teal | S2 Amber | S3 Indigo | Me Slate)
 * - Pause/Resume & Clear Feed with inline Undo toast
 */
export const GroupModeStage: React.FC<GroupModeStageProps> = ({
  turns,
  activeGroupSpeaker,
  onSelectGroupSpeaker,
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
  const isListening = status === 'listening' || status === 'translating';

  // Smoothly auto-scroll to newest bubble at the bottom
  useEffect(() => {
    if (!feedPaused && feedRef.current) {
      feedRef.current.scrollTo({
        top: feedRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [turns.length, interimText, feedPaused]);

  const activeMeta = speakerMeta(activeGroupSpeaker);

  return (
    <section
      aria-label="Group rolling caption feed"
      className="flex-1 min-h-0 w-full max-w-full vb-card rounded-xl p-2.5 flex flex-col gap-1.5 overflow-hidden"
    >
      {/* Clear Mode Cue Strip */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-1 text-[10px] vb-text-muted leading-none">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              feedPaused
                ? 'bg-amber-400'
                : isListening
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-indigo-400'
            }`}
          />
          <span className="truncate">
            Live subtitles • {groupAudioEnabled ? 'Earphones audio ON' : 'Muted by default'} • Tap
            S1/S2/S3 as speakers switch
          </span>
        </div>
        {feedPaused && (
          <span className="shrink-0 font-bold uppercase text-amber-400">Paused</span>
        )}
      </div>

      {/* Top Group Control Bar: Speaker Switcher Pills + Earphones Audio / Pause / Clear */}
      <div className="flex items-center justify-between gap-1.5 shrink-0 w-full max-w-full min-w-0">
        <div
          role="group"
          aria-label="Active group speaker"
          className="inline-flex items-center gap-1 min-w-0 shrink"
        >
          {SPEAKERS.map((sp) => {
            const active = activeGroupSpeaker === sp.id;
            return (
              <button
                key={sp.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectGroupSpeaker(sp.id)}
                className={`h-7 px-2 rounded-lg text-[11px] font-bold border cursor-pointer shrink-0 ${
                  active
                    ? sp.activeCls
                    : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-500'
                }`}
              >
                {sp.id}
              </button>
            );
          })}
        </div>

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

      {/* Inline Undo Toast after Clear Feed */}
      {canUndoClear && (
        <div
          role="status"
          className="shrink-0 rounded-lg bg-indigo-500/15 border border-indigo-400/40 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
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
            <p className="text-sm font-bold">Tabletop Live Subtitles</p>
            <p className="text-xs vb-text-muted max-w-xs leading-relaxed">
              Tap <strong>Speak English</strong> or <strong>Hablar Español</strong> to stream
              hands-free. Auto-translates after a 1.2s pause or ~15 words.
            </p>
          </div>
        ) : (
          <>
            {turns.map((turn) => {
              const speakerId = turn.groupSpeaker ?? (turn.speaker === 'en' ? 'Me' : 'S1');
              const meta = speakerMeta(speakerId);
              return (
                <article
                  key={turn.id}
                  data-speaker={speakerId}
                  className={`vb-subtle rounded-lg px-2.5 py-2 border-l-4 ${meta.borderCls} space-y-0.5 shrink-0`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded font-extrabold border leading-none shrink-0 ${meta.pillCls}`}
                      >
                        {speakerId}
                      </span>
                      <span className="vb-text-muted truncate">
                        {turn.sourceLocale} → {turn.targetLocale}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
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
                  <p className="text-sm sm:text-base font-bold leading-snug break-words">
                    {turn.translatedText}
                  </p>
                  <p className="text-[11px] vb-text-muted leading-snug break-words">
                    {turn.sourceText}
                  </p>
                </article>
              );
            })}

            {/* Live Interim Caption Bubble at the bottom of the chronological feed */}
            {interimText && (
              <div
                className={`shrink-0 rounded-lg vb-subtle px-2.5 py-1.5 border-l-4 ${activeMeta.borderCls} border border-teal-400/35 flex items-center justify-between gap-2 text-xs`}
              >
                <span className="truncate italic opacity-90">{interimText}</span>
                <span className="shrink-0 text-[10px] font-bold text-teal-400 uppercase">
                  {status === 'translating' ? 'Translating…' : `${activeGroupSpeaker} live`}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
