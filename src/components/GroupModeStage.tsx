import React, { useEffect, useRef } from 'react';
import {
  Pause,
  Play,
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
  interimText: string;
  status: PipelineStatus;
  onReplayTurn: (turn: TranscriptTurn) => void;
}

const SPEAKERS: Array<{ id: GroupSpeakerId; activeCls: string; borderCls: string; tagCls: string }> = [
  {
    id: 'S1',
    activeCls: 'bg-teal-500 text-slate-950 border-teal-400',
    borderCls: 'border-l-teal-400',
    tagCls: 'text-teal-400',
  },
  {
    id: 'S2',
    activeCls: 'bg-amber-500 text-slate-950 border-amber-400',
    borderCls: 'border-l-amber-400',
    tagCls: 'text-amber-400',
  },
  {
    id: 'S3',
    activeCls: 'bg-indigo-500 text-white border-indigo-400',
    borderCls: 'border-l-indigo-400',
    tagCls: 'text-indigo-400',
  },
  {
    id: 'Me',
    activeCls: 'bg-slate-200 text-slate-950 border-slate-300',
    borderCls: 'border-l-slate-400',
    tagCls: 'vb-text-secondary',
  },
];

function speakerMeta(id?: GroupSpeakerId) {
  return SPEAKERS.find((s) => s.id === id) ?? SPEAKERS[0];
}

/**
 * Group Mode (Multi-Person / Meetings / Dinners):
 * Internally scrollable rolling caption feed inside a locked zero-scroll viewport.
 * Auto-translates on >=1.2s pauses or ~15 words; TTS muted by default (subtitle-first).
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
  interimText,
  status,
  onReplayTurn,
}) => {
  const feedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!feedPaused && feedRef.current) {
      feedRef.current.scrollTop = 0;
    }
  }, [turns.length, interimText, feedPaused]);

  return (
    <section
      aria-label="Group rolling caption feed"
      className="flex-1 min-h-0 vb-card rounded-xl p-2.5 flex flex-col gap-2 overflow-hidden"
    >
      {/* Top Group Control Bar: Speaker Switcher Pills + Pause / Audio / Clear */}
      <div className="flex items-center justify-between gap-1.5 shrink-0">
        <div
          role="group"
          aria-label="Active group speaker"
          className="inline-flex items-center gap-1"
        >
          {SPEAKERS.map((sp) => {
            const active = activeGroupSpeaker === sp.id;
            return (
              <button
                key={sp.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectGroupSpeaker(sp.id)}
                className={`h-7 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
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
            title={groupAudioEnabled ? 'Mute group TTS' : 'Enable earphone TTS'}
            className={`h-7 px-2 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 border cursor-pointer ${
              groupAudioEnabled
                ? 'bg-teal-500/20 text-teal-300 border-teal-400/50'
                : 'vb-subtle vb-text-muted border-transparent'
            }`}
          >
            {groupAudioEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
            <span>{groupAudioEnabled ? 'Audio On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleFeedPaused}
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
            onClick={onClearFeed}
            aria-label="Clear group feed"
            title="Clear Feed"
            className="h-7 w-7 rounded-lg vb-subtle vb-text-muted hover:text-rose-300 inline-flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Interim Caption Strip (when actively listening) */}
      {interimText && (
        <div className="shrink-0 rounded-lg vb-subtle px-2.5 py-1.5 border border-teal-400/40 flex items-center justify-between gap-2 text-xs">
          <span className="truncate italic opacity-90">{interimText}</span>
          <span className="shrink-0 text-[10px] font-bold text-teal-400 uppercase">
            {status === 'translating' ? 'Translating' : activeGroupSpeaker}
          </span>
        </div>
      )}

      {/* Internally Scrollable Rolling Caption Feed */}
      <div
        ref={feedRef}
        className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5"
      >
        {turns.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-1.5">
            <Users className="w-6 h-6 text-indigo-400 opacity-75" />
            <p className="text-sm font-bold">Group Subtitle Feed Ready</p>
            <p className="text-xs vb-text-muted max-w-xs">
              Auto-translates every ~1.2s pause or ~15 words. Tap{' '}
              <strong>S1 / S2 / S3 / Me</strong> to tag speakers. Audio stays muted unless enabled.
            </p>
          </div>
        ) : (
          turns.map((turn) => {
            const meta = speakerMeta(turn.groupSpeaker);
            return (
              <article
                key={turn.id}
                className={`vb-subtle rounded-lg px-2.5 py-2 border-l-4 ${meta.borderCls} space-y-0.5`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`font-extrabold ${meta.tagCls}`}>
                      {turn.groupSpeaker ?? (turn.speaker === 'en' ? 'Me' : 'S1')}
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
          })
        )}
      </div>
    </section>
  );
};
