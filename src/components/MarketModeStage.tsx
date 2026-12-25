import React from 'react';
import {
  Loader2,
  RotateCw,
  Send,
  Volume2,
} from 'lucide-react';
import { PipelineStatus, TranscriptTurn } from '../types';
import { useLanguage } from '../contexts/LanguageContext';

export interface MarketQuickPill {
  id: string;
  es: string;
  en: string;
}

export const MARKET_PILLS: MarketQuickPill[] = [
  { id: 'mkt-cost', es: '¿Cuánto cuesta?', en: 'How much?' },
  { id: 'mkt-total', es: '¿Cuánto es por todo?', en: 'Total?' },
  { id: 'mkt-card', es: '¿Acepta tarjeta?', en: 'Card?' },
  { id: 'mkt-kilo', es: 'Un kilo, por favor', en: '1 kg' },
  { id: 'mkt-slow', es: 'Más despacio, por favor', en: 'Slower' },
  { id: 'mkt-bag', es: 'Una bolsa, por favor', en: 'A bag' },
  { id: 'mkt-thanks', es: 'Gracias, buen día', en: 'Thanks' },
];

interface MarketModeStageProps {
  latestTurn: TranscriptTurn | null;
  status: PipelineStatus;
  cardFlipped: boolean;
  trimmedLiveSpeech: string;
  isTranslating: boolean;
  onSelectPreset: (preset: 'chat' | 'quick' | 'phone') => void;
  onTranslateLiveNow: () => void;
  onToggleFlip: () => void;
  onSpeakLoud: () => void;
  onTapMarketPill: (pill: MarketQuickPill) => void;
}

/**
 * Market Mode (Loud Streets, Tianguis & Grocery Flash-Card):
 * - Direct & short everyday Mexican Spanish register (strips filler words)
 * - Oversized high-contrast arm's-length Flash-Card (Dark & Light Mode WCAG AAA)
 * - 1-row horizontal strip of 7 instant tap-to-display+speak Market Pills
 * - Crisp 1-tap Speak Loud + Flip 180° button pair
 * - Noise-resilient trimmed live interim strip
 */
export const MarketModeStage: React.FC<MarketModeStageProps> = ({
  latestTurn,
  status,
  cardFlipped,
  trimmedLiveSpeech,
  isTranslating,
  onSelectPreset,
  onTranslateLiveNow,
  onToggleFlip,
  onSpeakLoud,
  onTapMarketPill,
}) => {
  const { t } = useLanguage();
  const isListening = status === 'listening' || status === 'echo_guard';

  return (
    <section
      aria-label="Quick market flash-card stage"
      className={`flex-1 min-h-0 w-full max-w-full vb-card rounded-xl border-2 border-amber-400/70 p-2.5 sm:p-3 flex flex-col justify-between gap-2 overflow-hidden transition-transform ${
        status === 'translating' ? 'vb-shimmer' : ''
      } ${cardFlipped ? 'rotate-180' : ''}`}
    >
      {/* Top 1-line Chat | Quick | Phone preset pill + noise-filter status */}
      <div className="flex items-center justify-between gap-2 shrink-0 flex-nowrap overflow-hidden">
        <div
          role="group"
          aria-label="1:1 conversation style"
          className="inline-flex items-center p-0.5 rounded-full vb-subtle shrink-0 h-7"
        >
          <button
            type="button"
            aria-pressed={false}
            onClick={() => onSelectPreset('chat')}
            className="h-6 px-2.5 rounded-full text-[10.5px] font-extrabold whitespace-nowrap cursor-pointer vb-text-secondary hover:text-teal-300"
          >
            {t.oneToOne.chat}
          </button>
          <button
            type="button"
            aria-pressed={true}
            onClick={() => onSelectPreset('quick')}
            className="h-6 px-2.5 rounded-full text-[10.5px] font-extrabold whitespace-nowrap cursor-pointer bg-amber-500 text-slate-950 shadow-sm"
          >
            {t.oneToOne.quick}
          </button>
          <button
            type="button"
            aria-pressed={false}
            onClick={() => onSelectPreset('phone')}
            className="h-6 px-2.5 rounded-full text-[10.5px] font-extrabold whitespace-nowrap cursor-pointer vb-text-secondary hover:text-indigo-300"
          >
            {t.oneToOne.phone}
          </button>
        </div>
        <span className="text-[10px] vb-text-muted truncate tabular-nums">
          {status === 'translating' ? (
            <span className="inline-flex items-center gap-1 text-indigo-300 font-bold">
              <Loader2 className="w-3 h-3 animate-spin" />
              {t.market.translating}
            </span>
          ) : isListening ? (
            <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {t.market.noiseFilterOn}
            </span>
          ) : (
            t.market.directHint
          )}
        </span>
      </div>

      {/* Oversized High-Contrast Arm's-Length Flash-Card (auto-scales & scrolls for long text) */}
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col px-1.5">
        <div className="my-auto w-full text-center py-1">
          {latestTurn ? (
            <>
              <p
                className={`font-extrabold tracking-tight break-words text-amber-300 ${
                  latestTurn.translatedText.length > 90
                    ? 'text-base sm:text-lg leading-snug text-left'
                    : latestTurn.translatedText.length > 36
                      ? 'text-xl sm:text-2xl leading-snug'
                      : 'text-3xl sm:text-4xl leading-tight'
                }`}
              >
                {latestTurn.translatedText}
              </p>
              <p className="text-xs opacity-80 vb-text-secondary mt-1.5 line-clamp-2 break-words">
                {latestTurn.sourceText}
              </p>
            </>
          ) : (
            <div className="space-y-1">
              <p className="text-3xl sm:text-4xl font-extrabold leading-tight tracking-tight text-amber-300">
                ¿Cuánto cuesta?
              </p>
              <p className="text-xs opacity-80 vb-text-secondary">
                {t.market.emptyHint}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Compact Noise-Filtered Live Capture Bar (only when actively capturing speech) */}
      {trimmedLiveSpeech && (
        <div className="shrink-0 rounded-lg vb-subtle border border-teal-400/45 px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0">
          <span className="text-xs font-medium truncate italic">{trimmedLiveSpeech}</span>
          <button
            type="button"
            disabled={isTranslating}
            onClick={onTranslateLiveNow}
            className="shrink-0 h-7 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 font-extrabold text-[11px] inline-flex items-center gap-1 cursor-pointer"
          >
            <Send className="w-3 h-3" />
            {t.market.show}
          </button>
        </div>
      )}

      {/* 1-Row Horizontal Strip of 7 Instant Tap-to-Speak Market Pills */}
      <div
        role="group"
        aria-label={t.market.quickPhrasesAria}
        className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0 w-full max-w-full"
      >
        {MARKET_PILLS.map((pill) => (
          <button
            key={pill.id}
            type="button"
            title={`${t.market.pillTooltipPrefix} ${pill.es} (${pill.en})`}
            onClick={() => onTapMarketPill(pill)}
            className="shrink-0 h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-left inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3 h-3 text-amber-400 shrink-0" />
            <span className="text-[11px] font-extrabold whitespace-nowrap">{pill.es}</span>
            <span className="text-[10px] vb-text-muted whitespace-nowrap">({pill.en})</span>
          </button>
        ))}
      </div>

      {/* Crisp 1-Tap Speak Loud + Flip 180° Button Pair */}
      <div className="grid grid-cols-2 gap-1.5 shrink-0 w-full max-w-full min-w-0">
        <button
          type="button"
          onClick={onSpeakLoud}
          className="h-9 min-w-0 px-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
        >
          <Volume2 className="w-4 h-4 shrink-0" />
          <span className="truncate">{t.market.speakLoud}</span>
        </button>
        <button
          type="button"
          onClick={onToggleFlip}
          aria-pressed={cardFlipped}
          className={`h-9 min-w-0 px-2.5 rounded-xl font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer border ${
            cardFlipped
              ? 'bg-teal-500 text-slate-950 border-teal-400'
              : 'vb-subtle hover:border-amber-400 border-transparent'
          }`}
        >
          <RotateCw className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{cardFlipped ? t.market.unflip : t.market.flip180}</span>
        </button>
      </div>
    </section>
  );
};
