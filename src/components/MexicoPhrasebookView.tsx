import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Maximize2,
  Pin,
  Search,
  Volume2,
} from 'lucide-react';
import { DisplayCardPayload, MexicoTone, PhraseItem } from '../types';
import { MEXICO_CATEGORIES, MEXICO_PHRASEBOOK } from '../data/phrasebooks';

interface MexicoPhrasebookViewProps {
  tone: MexicoTone;
  pinnedIds: string[];
  customPhrases: PhraseItem[];
  onTogglePin: (id: string) => void;
  onSpeak: (text: string, locale: 'es-MX' | 'en-US') => void;
  onShowCard: (payload: DisplayCardPayload) => void;
}

export const MexicoPhrasebookView: React.FC<MexicoPhrasebookViewProps> = ({
  tone,
  pinnedIds,
  customPhrases,
  onTogglePin,
  onSpeak,
  onShowCard,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [query, setQuery] = useState('');

  const allPhrases = useMemo(() => {
    const customMx = customPhrases.filter((p) => p.corridor === 'mexico');
    return [...customMx, ...MEXICO_PHRASEBOOK];
  }, [customPhrases]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allPhrases
      .filter((p) => selectedCategory === 'All' || p.category === selectedCategory)
      .filter(
        (p) =>
          !q ||
          p.en.toLowerCase().includes(q) ||
          p.local.toLowerCase().includes(q) ||
          (p.localAlt?.toLowerCase().includes(q) ?? false) ||
          p.category.toLowerCase().includes(q)
      )
      .sort((a, b) => Number(pinnedIds.includes(b.id)) - Number(pinnedIds.includes(a.id)));
  }, [allPhrases, selectedCategory, query, pinnedIds]);

  return (
    <div className="space-y-4">
      <div className="vb-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-amber-400" />
            <h2 className="text-base sm:text-lg font-bold">Offline Mexican Spanish Phrasebook</h2>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full vb-subtle vb-text-secondary">
            100% Offline
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 vb-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search taxis, pharmacy, spicy, slow down..."
            aria-label="Search Mexican Spanish phrases"
            className="w-full min-h-[48px] pl-10 pr-4 rounded-xl vb-subtle text-sm placeholder:text-slate-400 focus:border-teal-500 outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {MEXICO_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer border ${
                  active
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'vb-subtle vb-text-secondary hover:border-slate-500'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filtered.map((phrase) => {
          const isPinned = pinnedIds.includes(phrase.id);
          const spanishText =
            tone === 'formal' && phrase.localAlt ? phrase.localAlt : phrase.local;

          return (
            <article
              key={phrase.id}
              className="vb-card rounded-2xl p-4 flex flex-col justify-between gap-3 border-l-4 border-l-amber-400"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    {phrase.category}
                  </span>
                  <button
                    type="button"
                    onClick={() => onTogglePin(phrase.id)}
                    aria-label={isPinned ? 'Unpin phrase' : 'Pin phrase'}
                    className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg transition cursor-pointer ${
                      isPinned
                        ? 'bg-amber-500/20 text-amber-400'
                        : 'vb-text-muted hover:bg-slate-700/40'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-lg sm:text-xl font-extrabold leading-snug break-words">
                  {spanishText}
                </p>
                <p className="text-sm text-teal-400 font-medium break-words">{phrase.en}</p>
                {phrase.pronunciation && (
                  <p className="text-xs vb-text-muted italic">{phrase.pronunciation}</p>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onSpeak(spanishText, 'es-MX')}
                  className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm px-3 py-2 transition cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  Speak (ES-MX)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onShowCard({
                      primaryText: spanishText,
                      secondaryText: phrase.en,
                      locale: 'es-MX',
                      speaker: 'local',
                      label: `es-MX • ${phrase.category}`,
                    })
                  }
                  aria-label="Open full-screen card"
                  className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl vb-subtle hover:border-amber-400/60 transition cursor-pointer"
                  title="Show giant arm's-length card"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="vb-card rounded-2xl p-8 text-center vb-text-muted text-sm">
          No phrases match &ldquo;{query}&rdquo;. Try another keyword or switch back to All.
        </div>
      )}
    </div>
  );
};
