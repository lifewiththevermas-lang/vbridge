import React from 'react';
import { Mic, MicOff, Square, Volume2 } from 'lucide-react';
import { PipelineStatus, SpeakerSide, TranscriptTurn } from '../types';

interface FaceToFaceSplitViewProps {
  status: PipelineStatus;
  activeSplitSpeaker: SpeakerSide | null;
  interimText: string;
  latestTurn: TranscriptTurn | null;
  onStartSpeaker: (speaker: SpeakerSide) => void;
  onStopAll: () => void;
  onSpeak: (text: string, locale: 'en-US' | 'es-MX') => void;
  onQuickSimulate: (speaker: SpeakerSide) => void;
}

/**
 * Horizontally split Face-to-Face interpreter screen:
 * - Top half rotated 180° for the Mexican Spanish speaker sitting across from you (Warm Amber)
 * - Bottom half upright for the English speaker (Teal)
 */
export const FaceToFaceSplitView: React.FC<FaceToFaceSplitViewProps> = ({
  status,
  activeSplitSpeaker,
  interimText,
  latestTurn,
  onStartSpeaker,
  onStopAll,
  onSpeak,
  onQuickSimulate,
}) => {
  const isListeningLocal = status === 'listening' && activeSplitSpeaker === 'local';
  const isListeningEn = status === 'listening' && activeSplitSpeaker === 'en';

  const spanishDisplay = latestTurn
    ? latestTurn.speaker === 'en'
      ? latestTurn.translatedText
      : latestTurn.sourceText
    : 'Toque el micrófono para hablar en español';

  const englishDisplay = latestTurn
    ? latestTurn.speaker === 'local'
      ? latestTurn.translatedText
      : latestTurn.sourceText
    : 'Tap the microphone below to speak in English';

  return (
    <div className="rounded-3xl overflow-hidden border-2 border-slate-700/80 shadow-xl flex flex-col min-h-[540px] sm:min-h-[600px]">
      {/* TOP HALF — Rotated 180° for person across from you (es-MX Amber) */}
      <section
        aria-label="Spanish speaker side rotated 180 degrees"
        className="flex-1 rotate-180 p-4 sm:p-6 flex flex-col justify-between gap-4 border-t-2 border-amber-500/40 vb-local-surface"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 px-3 py-1 text-xs font-bold uppercase tracking-wider">
            Español (MX) • Persona enfrente
          </span>
          {latestTurn && (
            <button
              type="button"
              onClick={() => onSpeak(spanishDisplay, 'es-MX')}
              aria-label="Reproducir en español"
              className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 transition cursor-pointer"
            >
              <Volume2 className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="my-auto text-center space-y-2 px-1">
          <p className="text-2xl sm:text-4xl font-extrabold leading-tight break-words">
            {isListeningLocal && interimText ? interimText : spanishDisplay}
          </p>
          {isListeningLocal && (
            <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Escuchando español...
            </p>
          )}
        </div>

        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => (isListeningLocal ? onStopAll() : onStartSpeaker('local'))}
            className={`min-h-[56px] flex-1 max-w-xs inline-flex items-center justify-center gap-2.5 rounded-2xl font-extrabold text-base px-5 py-3 shadow-lg transition cursor-pointer ${
              isListeningLocal
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            {isListeningLocal ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            {isListeningLocal ? 'Detener' : 'Hablar Español'}
          </button>
          <button
            type="button"
            onClick={() => onQuickSimulate('local')}
            className="min-h-[56px] px-3.5 rounded-2xl vb-card text-xs font-semibold hover:border-amber-400/60 transition cursor-pointer"
          >
            Demo ES
          </button>
        </div>
      </section>

      {/* CENTER DIVIDER */}
      <div className="bg-slate-950/90 border-y border-slate-700 px-4 py-2 flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-300">Face-to-Face 180° Split</span>
        {status !== 'idle' && (
          <button
            type="button"
            onClick={onStopAll}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white font-bold px-3 py-1 transition cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Stop All
          </button>
        )}
      </div>

      {/* BOTTOM HALF — Upright for You (en-US Teal) */}
      <section
        aria-label="English speaker side"
        className="flex-1 p-4 sm:p-6 flex flex-col justify-between gap-4 vb-en-surface"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-teal-500/20 border border-teal-400/50 text-teal-300 px-3 py-1 text-xs font-bold uppercase tracking-wider">
            English (US) • Your Side
          </span>
          {latestTurn && (
            <button
              type="button"
              onClick={() => onSpeak(englishDisplay, 'en-US')}
              aria-label="Replay English translation"
              className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 transition cursor-pointer"
            >
              <Volume2 className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="my-auto text-center space-y-2 px-1">
          <p className="text-2xl sm:text-4xl font-extrabold leading-tight break-words">
            {isListeningEn && interimText ? interimText : englishDisplay}
          </p>
          {isListeningEn && (
            <p className="text-xs font-bold uppercase tracking-wider text-teal-400">
              Listening in English...
            </p>
          )}
        </div>

        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => (isListeningEn ? onStopAll() : onStartSpeaker('en'))}
            className={`min-h-[56px] flex-1 max-w-xs inline-flex items-center justify-center gap-2.5 rounded-2xl font-extrabold text-base px-5 py-3 shadow-lg transition cursor-pointer ${
              isListeningEn
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-teal-500 hover:bg-teal-400 text-slate-950'
            }`}
          >
            {isListeningEn ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            {isListeningEn ? 'Stop' : 'Speak English'}
          </button>
          <button
            type="button"
            onClick={() => onQuickSimulate('en')}
            className="min-h-[56px] px-3.5 rounded-2xl vb-card text-xs font-semibold hover:border-teal-400/60 transition cursor-pointer"
          >
            Demo EN
          </button>
        </div>
      </section>
    </div>
  );
};
