import React, { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Music,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PartyLyricEntry, PartyTargetLang } from '../services/partyAudioService';

interface PartyModeStageProps {
  entries: PartyLyricEntry[];
  targetLang: PartyTargetLang;
  onChangeTargetLang: (lang: PartyTargetLang) => void;
  nowPlaying: { artist?: string; songTitle?: string } | null;
  isListening: boolean;
  isProcessing: boolean;
  instrumentalBeat: boolean;
  statusHint: string | null;
  onClear: () => void;
}

/**
 * Party Mode (Live Music & Club Lyric Translator):
 * - Strictly visual-first (TTS muted by default — never clashes with live music)
 * - Compact Read in: EN | ES pill + Now Playing badge + Clear button
 * - High-contrast dual-lyric feed (bold translated lyric + subtle original beneath)
 * - Calm pulsing "♫ Beat / Instrumental" pill when no vocals are detected (never invents lyrics)
 */
export const PartyModeStage: React.FC<PartyModeStageProps> = ({
  entries,
  targetLang,
  onChangeTargetLang,
  nowPlaying,
  isListening,
  isProcessing,
  instrumentalBeat,
  statusHint,
  onClear,
}) => {
  const feedRef = useRef<HTMLDivElement>(null);
  const [userScrolledUp, setUserScrolledUp] = useState(false);

  useEffect(() => {
    if (!userScrolledUp && feedRef.current) {
      feedRef.current.scrollTo({
        top: feedRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [entries.length, instrumentalBeat, userScrolledUp]);

  const handleScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    setUserScrolledUp(el.scrollHeight - el.scrollTop - el.clientHeight > 48);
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

  const nowPlayingText =
    nowPlaying?.artist && nowPlaying?.songTitle
      ? `${nowPlaying.artist} — ${nowPlaying.songTitle}`
      : nowPlaying?.songTitle || nowPlaying?.artist || null;

  return (
    <section
      aria-label="Party live music lyric translator"
      className="flex-1 min-h-0 w-full max-w-full vb-card rounded-xl border border-indigo-500/35 p-2.5 flex flex-col gap-2 overflow-hidden"
    >
      {/* Slim Top Bar: Read in EN | ES + Now Playing + Clear */}
      <div className="shrink-0 w-full max-w-full min-w-0 flex items-center justify-between gap-1.5">
        <div
          role="group"
          aria-label="Lyric translation language"
          className="inline-flex items-center gap-1 shrink-0"
        >
          <span className="text-[10px] font-bold vb-text-muted">Read in:</span>
          <div className="inline-flex rounded-lg vb-subtle p-0.5 shrink-0">
            {(
              [
                { value: 'en', label: 'EN' },
                { value: 'es-MX', label: 'ES' },
              ] as Array<{ value: PartyTargetLang; label: string }>
            ).map((opt) => {
              const active = targetLang === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeTargetLang(opt.value)}
                  className={`h-6 px-2 rounded-md text-[11px] font-extrabold cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-teal-500 to-indigo-500 text-white shadow-sm'
                      : 'vb-text-secondary hover:opacity-90'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Now Playing / Beat / Status Badge */}
        <div className="flex-1 min-w-0 flex items-center justify-center">
          {nowPlayingText ? (
            <span
              className="max-w-full inline-flex items-center gap-1 rounded-full bg-indigo-500/20 border border-indigo-400/45 text-indigo-300 px-2 py-0.5 text-[10px] font-bold truncate"
              title={nowPlayingText}
            >
              <Disc3 className={`w-3 h-3 shrink-0 ${isListening ? 'animate-spin' : ''}`} />
              <span className="truncate">♪ {nowPlayingText}</span>
            </span>
          ) : instrumentalBeat && isListening ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/15 border border-teal-400/45 text-teal-300 px-2 py-0.5 text-[10px] font-bold animate-pulse truncate">
              ♫ Beat / Instrumental
            </span>
          ) : statusHint ? (
            <span className="text-[10px] font-semibold text-amber-300 truncate">
              {statusHint}
            </span>
          ) : isProcessing ? (
            <span className="text-[10px] font-semibold text-indigo-300 truncate">
              Listening for vocals…
            </span>
          ) : (
            <span className="text-[10px] vb-text-muted truncate">
              Visual lyrics • Muted
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={entries.length === 0 && !nowPlayingText}
          onClick={onClear}
          aria-label="Clear party lyrics"
          title="Clear Lyrics"
          className="h-7 w-7 rounded-lg vb-subtle vb-text-muted hover:text-rose-300 disabled:opacity-35 inline-flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* High-Contrast Live Dual-Lyric Feed */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={feedRef}
          onScroll={handleScroll}
          className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-0.5 flex flex-col"
        >
          {entries.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-4 gap-2">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500/20 to-indigo-500/25 border border-indigo-400/40 flex items-center justify-center text-teal-300">
                <Music className="w-5 h-5" />
              </div>
              <p className="text-sm font-extrabold">Live Club &amp; Music Lyric Translator</p>
              <p className="text-xs vb-text-muted max-w-xs leading-relaxed">
                Tap <strong>Listen to Music</strong> below. VBridge cuts through bass &amp; crowd
                noise to show the real meaning &amp; vibe of Spanish, English, or Spanglish songs.
              </p>
              {instrumentalBeat && isListening && (
                <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-teal-500/15 border border-teal-400/40 text-teal-300 px-3 py-1 text-xs font-bold animate-pulse">
                  <Sparkles className="w-3.5 h-3.5" />
                  ♫ Beat / Instrumental — waiting for vocals
                </span>
              )}
            </div>
          ) : (
            <>
              {(() => {
                // Group consecutive lines into progressive verses/paragraphs
                const verses: Array<{ groupId: number; items: PartyLyricEntry[] }> = [];
                for (const entry of entries) {
                  const last = verses[verses.length - 1];
                  if (last && last.groupId === entry.verseGroup) {
                    last.items.push(entry);
                  } else {
                    verses.push({ groupId: entry.verseGroup, items: [entry] });
                  }
                }
                return verses.map((verse) => (
                  <article
                    key={`verse-${verse.groupId}-${verse.items[0]?.id}`}
                    style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 88px' }}
                    className="vb-subtle rounded-xl px-3 py-2.5 border-l-4 border-l-indigo-400 space-y-2.5 shrink-0"
                  >
                    {verse.items.map((entry) => (
                      <div key={entry.id} className="space-y-0.5">
                        <p className="text-xl sm:text-2xl font-bold leading-snug break-words">
                          {entry.translated}
                        </p>
                        {!entry.sameLanguage && entry.original !== entry.translated && (
                          <p className="text-xs text-slate-400 leading-snug break-words">
                            {entry.original}
                          </p>
                        )}
                      </div>
                    ))}
                  </article>
                ));
              })()}

              {instrumentalBeat && isListening && (
                <div className="shrink-0 self-center rounded-full bg-teal-500/15 border border-teal-400/40 text-teal-300 px-3 py-1 text-[11px] font-bold animate-pulse">
                  ♫ Beat / Instrumental
                </div>
              )}
            </>
          )}
        </div>

        {userScrolledUp && entries.length > 0 && (
          <button
            type="button"
            onClick={scrollToLatest}
            className="absolute bottom-1.5 right-2 h-7 px-2.5 rounded-full bg-indigo-500 text-white font-extrabold text-[10px] shadow-lg cursor-pointer"
          >
            ↓ Latest
          </button>
        )}
      </div>
    </section>
  );
};
