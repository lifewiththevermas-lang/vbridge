import React, { useState } from 'react';
import { RotateCw, Volume2, X } from 'lucide-react';
import { DisplayCardPayload } from '../types';

interface DisplayCardModalProps {
  payload: DisplayCardPayload | null;
  onClose: () => void;
  onSpeak: (text: string, locale: DisplayCardPayload['locale']) => void;
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

/**
 * Full-screen, arm's-length high-contrast Display Card for showing translations
 * to a taxi driver, doctor, shopkeeper, or grandmother.
 */
export const DisplayCardModal: React.FC<DisplayCardModalProps> = ({
  payload,
  onClose,
  onSpeak,
}) => {
  const [rotated, setRotated] = useState(false);

  if (!payload) return null;

  const isDevanagari = DEVANAGARI_RE.test(payload.primaryText);
  const accentClasses =
    payload.speaker === 'en'
      ? 'border-teal-400/60 bg-teal-950/35'
      : 'border-amber-400/60 bg-amber-950/35';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Full-screen translation display card"
      className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-8"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider bg-slate-800 text-slate-200 border border-slate-700">
          {payload.label || payload.locale}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRotated((r) => !r)}
            className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 px-3.5 font-semibold text-sm transition cursor-pointer"
            title="Rotate 180° for person across from you"
          >
            <RotateCw className="w-5 h-5" />
            <span className="hidden sm:inline">Flip 180°</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close display card"
            className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 transition cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
      </div>

      <div
        className={`my-auto mx-auto w-full max-w-4xl rounded-3xl border-2 p-6 sm:p-12 text-center transition-transform ${accentClasses} ${
          rotated ? 'rotate-180' : ''
        }`}
      >
        {payload.emoji && (
          <div className="text-5xl sm:text-6xl mb-4" aria-hidden="true">
            {payload.emoji}
          </div>
        )}
        <p
          className={`font-extrabold text-white break-words ${
            isDevanagari
              ? 'font-devanagari-xl text-3xl sm:text-5xl md:text-6xl'
              : 'text-3xl sm:text-5xl md:text-6xl leading-tight'
          }`}
        >
          {payload.primaryText}
        </p>
        {payload.secondaryText && (
          <p
            className={`mt-6 text-lg sm:text-2xl text-slate-300 font-medium break-words ${
              DEVANAGARI_RE.test(payload.secondaryText) ? 'font-devanagari' : ''
            }`}
          >
            {payload.secondaryText}
          </p>
        )}
      </div>

      <div className="flex items-center justify-center gap-3 pt-4">
        <button
          type="button"
          onClick={() => onSpeak(payload.primaryText, payload.locale)}
          className="min-h-[56px] w-full sm:w-auto sm:min-w-[260px] inline-flex items-center justify-center gap-3 rounded-2xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold text-lg px-8 py-3.5 shadow-lg transition cursor-pointer"
        >
          <Volume2 className="w-6 h-6" />
          Speak Aloud Again
        </button>
      </div>
    </div>
  );
};
