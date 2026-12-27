import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { MexicoTone } from '../types';
import type { AuthUser } from './authService';

export type UsageEventType =
  | 'session_start'
  | 'translate_1to1'
  | 'group_start'
  | 'party_start'
  | 'translate_error';

export type UsageMode = 'chat' | 'quick' | 'phone' | 'group' | 'party';
export type UsageTone = 'tu' | 'usted' | 'direct';

export interface UsageEventRecord {
  event_type: UsageEventType;
  mode: UsageMode;
  tone?: UsageTone | null;
  user_key: string;
  created_at: string;
}

export interface WeeklyAnalyticsSummary {
  source: 'supabase' | 'local_fallback';
  tableMissing?: boolean;
  totalEvents: number;
  weeklyActiveUsers: number;
  returningUsers: number;
  errorCount: number;
  modeBreakdown: Record<UsageMode, number>;
  toneBreakdown: Record<UsageTone, number>;
  lastUpdatedIso: string;
}

export const USAGE_EVENTS_SQL = `-- Run once in Supabase SQL Editor (privacy-safe non-PII usage analytics)
create table if not exists public.usage_events (
  id bigint generated always as identity primary key,
  event_type text not null check (
    event_type in ('session_start', 'translate_1to1', 'group_start', 'party_start', 'translate_error')
  ),
  mode text not null check (
    mode in ('chat', 'quick', 'phone', 'group', 'party')
  ),
  tone text null check (
    tone is null or tone in ('tu', 'usted', 'direct')
  ),
  user_key text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_usage_events_created_at
  on public.usage_events (created_at desc);

create index if not exists idx_usage_events_user_key_created
  on public.usage_events (user_key, created_at desc);

alter table public.usage_events enable row level security;

-- Allow anon & authenticated clients to INSERT non-PII counters only
drop policy if exists "usage_events_insert_all" on public.usage_events;
create policy "usage_events_insert_all"
  on public.usage_events
  for insert
  to anon, authenticated
  with check (
    char_length(user_key) between 4 and 64
  );

-- Restrict SELECT strictly to admin accounts (app_metadata.role = 'admin')
drop policy if exists "usage_events_select_admin_only" on public.usage_events;
create policy "usage_events_select_admin_only"
  on public.usage_events
  for select
  to authenticated
  using (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );`;

const ANON_SESSION_KEY = 'vbridge_anon_analytics_key_v1';
const LOCAL_EVENTS_KEY = 'vbridge_local_usage_events_v1';
const MAX_LOCAL_EVENTS = 300;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

let supabaseTableMissing = false;
let supabaseInsertBlocked = false;
const hashedUserKeyCache = new Map<string, string>();

export function mapMexicoToneToUsageTone(tone?: MexicoTone | null): UsageTone | undefined {
  if (!tone) return undefined;
  if (tone === 'formal') return 'usted';
  if (tone === 'direct') return 'direct';
  return 'tu';
}

function getOrCreateAnonKey(): string {
  if (typeof window === 'undefined') return 'anon_ssr';
  try {
    const existing = window.sessionStorage.getItem(ANON_SESSION_KEY);
    if (existing) return existing;
    const bytes = new Uint8Array(9);
    window.crypto?.getRandomValues?.(bytes);
    const suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const created = `anon_${suffix || Date.now().toString(36)}`;
    window.sessionStorage.setItem(ANON_SESSION_KEY, created);
    return created;
  } catch {
    return `anon_${Date.now().toString(36)}`;
  }
}

async function computeHashedUserKey(user: AuthUser | null): Promise<string> {
  if (!user || user.role === 'guest' || !user.id) {
    return getOrCreateAnonKey();
  }
  const cached = hashedUserKeyCache.get(user.id);
  if (cached) return cached;

  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const data = new TextEncoder().encode(`vbridge-analytics:${user.id}`);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 24);
      const key = `u_${hex}`;
      hashedUserKeyCache.set(user.id, key);
      return key;
    }
  } catch {
    // Fallback to deterministic non-reversible DJB2 hash below
  }

  let hash = 5381;
  const input = `vbridge-analytics:${user.id}`;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 33) ^ input.charCodeAt(i);
  }
  const fallback = `u_${(hash >>> 0).toString(16).padStart(8, '0')}`;
  hashedUserKeyCache.set(user.id, fallback);
  return fallback;
}

function readLocalEvents(): UsageEventRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as UsageEventRecord[]) : [];
  } catch {
    return [];
  }
}

function appendLocalEvent(record: UsageEventRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const cutoff = Date.now() - SEVEN_DAYS_MS;
    const existing = readLocalEvents().filter((e) => Date.parse(e.created_at) >= cutoff);
    existing.push(record);
    window.localStorage.setItem(
      LOCAL_EVENTS_KEY,
      JSON.stringify(existing.slice(-MAX_LOCAL_EVENTS))
    );
  } catch {
    // ignore storage quota errors
  }
}

function isUnauthorizedOrRlsError(
  err: { code?: string; message?: string; status?: number } | null
): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  const msg = String(err.message ?? '').toLowerCase();
  return (
    err.status === 401 ||
    err.status === 403 ||
    code === '42501' ||
    code === 'PGRST301' ||
    msg.includes('row-level security') ||
    msg.includes('unauthorized') ||
    msg.includes('jwt') ||
    msg.includes('permission denied')
  );
}

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  const msg = String(err.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function aggregateEvents(
  events: UsageEventRecord[],
  source: 'supabase' | 'local_fallback',
  tableMissing = false
): WeeklyAnalyticsSummary {
  const cutoff = Date.now() - SEVEN_DAYS_MS;
  const recent = events.filter((e) => {
    const ts = Date.parse(e.created_at);
    return Number.isFinite(ts) && ts >= cutoff;
  });

  const userDays = new Map<string, Set<string>>();
  const modeBreakdown: Record<UsageMode, number> = {
    chat: 0,
    quick: 0,
    phone: 0,
    group: 0,
    party: 0,
  };
  const toneBreakdown: Record<UsageTone, number> = {
    tu: 0,
    usted: 0,
    direct: 0,
  };
  let errorCount = 0;

  for (const ev of recent) {
    if (ev.user_key) {
      const dayKey = ev.created_at.slice(0, 10);
      let days = userDays.get(ev.user_key);
      if (!days) {
        days = new Set<string>();
        userDays.set(ev.user_key, days);
      }
      days.add(dayKey);
    }

    if (ev.event_type === 'translate_error') {
      errorCount += 1;
    } else if (ev.mode in modeBreakdown) {
      modeBreakdown[ev.mode] += 1;
    }

    if (ev.tone && ev.tone in toneBreakdown) {
      toneBreakdown[ev.tone] += 1;
    }
  }

  let returningUsers = 0;
  for (const days of userDays.values()) {
    if (days.size >= 2) returningUsers += 1;
  }

  return {
    source,
    tableMissing,
    totalEvents: recent.length,
    weeklyActiveUsers: userDays.size,
    returningUsers,
    errorCount,
    modeBreakdown,
    toneBreakdown,
    lastUpdatedIso: new Date().toISOString(),
  };
}

class AnalyticsService {
  /**
   * Logs a strictly non-PII usage event. Never sends transcripts, audio, translations, or emails.
   * Silently falls back if offline, unconfigured, or if the Supabase table isn't created yet.
   */
  async logEvent(params: {
    event_type: UsageEventType;
    mode: UsageMode;
    tone?: UsageTone;
    user: AuthUser | null;
  }): Promise<void> {
    try {
      const user_key = await computeHashedUserKey(params.user);
      const record: UsageEventRecord = {
        event_type: params.event_type,
        mode: params.mode,
        tone: params.tone ?? null,
        user_key,
        created_at: new Date().toISOString(),
      };

      appendLocalEvent(record);

      if (
        !isSupabaseConfigured ||
        !supabase ||
        supabaseTableMissing ||
        supabaseInsertBlocked ||
        (typeof navigator !== 'undefined' && navigator.onLine === false)
      ) {
        return;
      }

      const { error } = await supabase.from('usage_events').insert(record);
      if (error) {
        if (isMissingTableError(error)) {
          supabaseTableMissing = true;
        } else if (
          isUnauthorizedOrRlsError(error as { code?: string; message?: string; status?: number })
        ) {
          // Quietly stop retrying guest/unauthenticated 401 (42501) inserts for this session
          supabaseInsertBlocked = true;
        }
      }
    } catch {
      // Strictly silent — analytics must never throw or emit console errors
    }
  }

  /**
   * Fetches last-7-day aggregated metrics for the Admin-only Analytics view.
   * Falls back cleanly to local device events if Supabase isn't configured or table isn't created yet.
   */
  async fetchWeeklySummary(): Promise<WeeklyAnalyticsSummary> {
    const localEvents = readLocalEvents();

    if (
      !isSupabaseConfigured ||
      !supabase ||
      supabaseTableMissing ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      return aggregateEvents(localEvents, 'local_fallback', supabaseTableMissing);
    }

    try {
      const sinceIso = new Date(Date.now() - SEVEN_DAYS_MS).toISOString();
      const { data, error } = await supabase
        .from('usage_events')
        .select('event_type, mode, tone, user_key, created_at')
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(5000);

      if (error) {
        if (isMissingTableError(error)) {
          supabaseTableMissing = true;
          return aggregateEvents(localEvents, 'local_fallback', true);
        }
        return aggregateEvents(localEvents, 'local_fallback', false);
      }

      const rows = Array.isArray(data) ? (data as UsageEventRecord[]) : [];
      return aggregateEvents(rows, 'supabase', false);
    } catch {
      return aggregateEvents(localEvents, 'local_fallback', false);
    }
  }
}

export const analyticsService = new AnalyticsService();
