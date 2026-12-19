import React from 'react';
import {
  Check,
  Copy,
  Loader2,
  RotateCw,
  ShoppingBag,
  Volume2,
} from 'lucide-react';
import { PipelineStatus, TranscriptTurn } from '../types';

export interface MarketQuickPill {
  id: string;
  es: string;
  en: string;
}

export const MARKET_PILLS: MarketQuickPill[] = [
  { id: 'mkt-cost', es: '¿Cuánto cuesta?', en: 'How much?' },
  { id: 'mkt-total', es: '¿Cuánto es por todo?', en: 'Total?' },
  { id: 'mkt-card', es: '¿Acepta tarjeta?', en: 'Card?' },
  { id: 'mkt-slow', es: 'Más despacio, por favor', en: 'Slower' },
  { id: 'mkt-bag', es: 'Una bolsa, por favor', en: 'A bag' },
  { id: 'mkt-thanks', es: 'Gracias, buen día', en: 'Thanks' },
];

interface MarketModeStageProps {
  latestTurn: TranscriptTurn | null;
  status: PipelineStatus;
  cardFlipped: boolean;
  copiedId: string | null;
  onToggleFlip: () => void;
  onReplay: () => void;
  onCopy: () => void;
  onTapMarketPill: (pill: MarketQuickPill) => void;
}

/**
 * Market Mode (Public Places, Grocery Stores & Tianguis):
 * Ultra-high-contrast oversized Flash-Card + Direct/Short register +
 * 1-row horizontal strip of instant tap-to-speak Market Pills.
 */
export const MarketModeStage: React.FC<MarketModeStageProps> = ({
  latestTurn,
  status,
  cardFlipped,
  copiedId,
  onToggleFlip,
  onReplay,
  onCopy,
  onTapMarketPill,
}) => {
  return (
    <section
      aria-label="Market flash-card stage"
      className={`flex-1 min-h-0 vb-card rounded-xl border-2 border-amber-400/60 p-3 flex flex-col justify-between gap-2 overflow-hidden transition-transform ${
        status === 'translating' ? 'vb-shimmer' : ''
      } ${cardFlipped ? 'rotate-180' : ''}`}
    >
      {/* Top 1-line status strip */}
      <div className="flex items-center justify-between gap-2 shrink-0 flex-nowrap overflow-hidden">
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider shrink-0">
          <ShoppingBag className="w-3 h-3" />
          Market • Direct
        </span>
        <span className="text-[10px] vb-text-muted truncate tabular-nums">
          {status === 'translating' ? (
            <span className="inline-flex items-center gap-1 text-indigo-300 font-bold">
              <Loader2 className="w-3 h-3 animate-spin" />
              Translating...
            </span>
          ) : (
            'High-Noise Filter ON'
          )}
        </span>
      </div>

      {/* Oversized High-Contrast Arm's-Length Flash-Card */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-1 overflow-y-auto">
        {latestTurn ? (
          <>
            <p className="text-3xl sm:text-4xl font-extrabold leading-tight break-words text-amber-300">
              {latestTurn.translatedText}
            </p>
            <p className="text-xs vb-text-secondary mt-1.5 line-clamp-2 break-words">
              {latestTurn.sourceText}
            </p>
          </>
        ) : (
          <div className="space-y-1">
            <p className="text-2xl sm:text-3xl font-extrabold leading-tight">
              ¿Cuánto cuesta?
            </p>
            <p className="text-xs vb-text-muted">
              Tap a quick pill below or speak — short, clear Mexican Spanish for busy markets.
            </p>
          </div>
        )}
      </div>

      {/* 1-Row Horizontal Strip of Instant Tap-to-Speak Market Pills */}
      <div
        role="group"
        aria-label="Quick market phrases"
        className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0"
      >
        {MARKET_PILLS.map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => onTapMarketPill(pill)}
            className="shrink-0 h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-left inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3 h-3 text-amber-400 shrink-0" />
            <span className="text-[11px] font-bold whitespace-nowrap">{pill.es}</span>
            <span className="text-[10px] vb-text-muted whitespace-nowrap">({pill.en})</span>
          </button>
        ))}
      </div>

      {/* Compact Card Action Row */}
      <div className="grid grid-cols-3 gap-1.5 shrink-0">
        <button
          type="button"
          disabled={!latestTurn}
          onClick={onReplay}
          className="h-8 rounded-lg vb-subtle hover:border-teal-400 disabled:opacity-40 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5 text-teal-400" />
          Replay
        </button>
        <button
          type="button"
          disabled={!latestTurn}
          onClick={onCopy}
          className="h-8 rounded-lg vb-subtle hover:border-teal-400 disabled:opacity-40 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {latestTurn && copiedId === latestTurn.id ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 vb-text-secondary" />
              Copy
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onToggleFlip}
          aria-pressed={cardFlipped}
          className={`h-8 rounded-lg font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer border ${
            cardFlipped
              ? 'bg-amber-500 text-slate-950 border-amber-400'
              : 'vb-subtle hover:border-amber-400 border-transparent'
          }`}
        >
          <RotateCw className="w-3.5 h-3.5" />
          {cardFlipped ? 'Unflip' : 'Flip 180°'}
        </button>
      </div>
    </section>
  );
};
