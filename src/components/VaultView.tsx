import React, { useMemo, useState } from 'react';
import {
  Archive,
  ChevronDown,
  ChevronUp,
  Download,
  FileJson,
  FileText,
  Pin,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import { CorridorId, LocaleCode, SavedSession } from '../types';
import { storageService } from '../services/storageService';

interface VaultViewProps {
  sessions: SavedSession[];
  onTogglePin: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onSpeak: (text: string, locale: LocaleCode) => void;
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export const VaultView: React.FC<VaultViewProps> = ({
  sessions,
  onTogglePin,
  onDeleteSession,
  onSpeak,
}) => {
  const [query, setQuery] = useState('');
  const [corridorFilter, setCorridorFilter] = useState<'all' | CorridorId>('all');
  const [expandedId, setExpandedId] = useState<string | null>(sessions[0]?.id ?? null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions
      .filter((s) => corridorFilter === 'all' || s.corridor === corridorFilter)
      .filter((s) => {
        if (!q) return true;
        if (s.title.toLowerCase().includes(q)) return true;
        return s.turns.some(
          (t) =>
            t.sourceText.toLowerCase().includes(q) || t.translatedText.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
  }, [sessions, query, corridorFilter]);

  const exportTxt = (session: SavedSession) => {
    const text = storageService.formatSessionAsText(session);
    const safeName = session.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    storageService.triggerDownload(`vozbridge-${safeName}.txt`, text, 'text/plain;charset=utf-8');
  };

  const exportJson = (session: SavedSession) => {
    const json = JSON.stringify(session, null, 2);
    const safeName = session.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    storageService.triggerDownload(
      `vozbridge-${safeName}.json`,
      json,
      'application/json;charset=utf-8'
    );
  };

  return (
    <div className="space-y-4">
      <div className="vb-card rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Archive className="w-5 h-5 text-teal-400" />
            <div>
              <h2 className="text-lg font-extrabold">Session Vault &amp; History</h2>
              <p className="text-xs vb-text-muted">
                Stored 100% locally on your device — searchable offline with instant .txt / .json
                export.
              </p>
            </div>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full vb-subtle vb-text-secondary">
            {sessions.length} Saved {sessions.length === 1 ? 'Session' : 'Sessions'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 vb-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search past transcripts, names, or translations..."
              aria-label="Search session vault"
              className="w-full min-h-[48px] pl-10 pr-4 rounded-xl vb-subtle text-sm placeholder:text-slate-400 focus:border-teal-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 shrink-0">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'mexico', label: 'Mexico' },
                { id: 'family', label: 'Family' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCorridorFilter(f.id)}
                className={`min-h-[48px] px-3 rounded-xl text-xs font-bold transition cursor-pointer border ${
                  corridorFilter === f.id
                    ? 'bg-teal-500/20 text-teal-300 border-teal-400/60'
                    : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-600'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="vb-card rounded-2xl p-8 text-center space-y-2">
          <Download className="w-8 h-8 mx-auto vb-text-muted opacity-60" />
          <p className="text-base font-bold">No transcripts in the Vault yet</p>
          <p className="text-sm vb-text-muted max-w-md mx-auto">
            Every live or typed translation automatically saves into a timestamped local session
            here for quick replay, pinning, and export.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((session) => {
            const expanded = expandedId === session.id;
            return (
              <article
                key={session.id}
                className={`vb-card rounded-2xl overflow-hidden border-l-4 ${
                  session.corridor === 'mexico' ? 'border-l-teal-400' : 'border-l-amber-400'
                }`}
              >
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : session.id)}
                    className="flex-1 text-left flex items-start gap-2.5 cursor-pointer min-w-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-extrabold truncate">{session.title}</span>
                        {session.pinned && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 text-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase">
                            <Pin className="w-3 h-3" /> Pinned
                          </span>
                        )}
                      </div>
                      <div className="text-xs vb-text-muted mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                        <span>
                          {session.corridor === 'mexico' ? 'Mexico (EN ↔ ES-MX)' : 'Family Bridge (HI/CG ↔ EN-AU)'}
                        </span>
                        <span>•</span>
                        <span>{session.turns.length} turns</span>
                        <span>•</span>
                        <span>{new Date(session.updatedAt).toLocaleString()}</span>
                      </div>
                    </div>
                    <span className="vb-text-muted mt-1 shrink-0">
                      {expanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTogglePin(session.id)}
                      aria-label={session.pinned ? 'Unpin session' : 'Pin session'}
                      className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl transition cursor-pointer ${
                        session.pinned
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                          : 'vb-subtle vb-text-muted hover:text-amber-300'
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => exportTxt(session)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl vb-subtle hover:border-teal-400 px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-teal-400" />
                      .TXT
                    </button>
                    <button
                      type="button"
                      onClick={() => exportJson(session)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl vb-subtle hover:border-indigo-400 px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                    >
                      <FileJson className="w-4 h-4 text-indigo-400" />
                      .JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSession(session.id)}
                      aria-label="Delete session"
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl vb-subtle hover:bg-rose-500/20 hover:text-rose-300 vb-text-muted transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-slate-700/60 p-4 space-y-2.5 bg-slate-950/20">
                    {session.turns.map((turn) => (
                      <div
                        key={turn.id}
                        className="rounded-xl vb-subtle p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="text-[11px] font-bold flex items-center gap-2">
                            <span
                              className={
                                turn.speaker === 'en' ? 'text-teal-400' : 'text-amber-400'
                              }
                            >
                              {turn.sourceLocale} → {turn.targetLocale}
                            </span>
                            <span className="vb-text-muted font-normal">
                              {new Date(turn.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <p
                            className={`font-bold text-base break-words ${
                              DEVANAGARI_RE.test(turn.translatedText) ? 'font-devanagari' : ''
                            }`}
                          >
                            {turn.kidEmoji ? `${turn.kidEmoji} ` : ''}
                            {turn.translatedText}
                          </p>
                          <p
                            className={`text-xs vb-text-secondary break-words ${
                              DEVANAGARI_RE.test(turn.sourceText) ? 'font-devanagari' : ''
                            }`}
                          >
                            {turn.sourceText}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onSpeak(turn.translatedText, turn.targetLocale)}
                          aria-label="Replay transcript turn"
                          className="min-h-[44px] min-w-[44px] self-end sm:self-center inline-flex items-center justify-center rounded-xl vb-card hover:border-teal-400 transition cursor-pointer shrink-0"
                        >
                          <Volume2 className="w-4 h-4 text-teal-400" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
