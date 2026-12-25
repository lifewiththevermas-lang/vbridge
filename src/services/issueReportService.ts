import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { UsageMode } from './analyticsService';

export const APP_VERSION = 'vbridge-v37';

export type IssueCategory = 'audio_mic' | 'translation_quality' | 'ui_layout' | 'other';
export type IssueStatus = 'open' | 'resolved';

export interface IssueReportRecord {
  id: string;
  category: IssueCategory;
  message: string;
  mode: UsageMode;
  ui_lang: 'en' | 'es';
  app_version: string;
  viewport: string;
  status: IssueStatus;
  created_at: string;
}

export interface SubmitIssueInput {
  category: IssueCategory;
  message: string;
  mode: UsageMode;
  uiLang: 'en' | 'es';
  appVersion?: string;
  viewport: string;
}

export interface FetchIssuesResult {
  source: 'supabase' | 'local_fallback';
  tableMissing: boolean;
  reports: IssueReportRecord[];
}

export const ISSUE_REPORTS_SQL = `-- Run once in Supabase SQL Editor (privacy-safe Issue / Feedback reports)
create table if not exists public.issue_reports (
  id bigint generated always as identity primary key,
  category text not null check (
    category in ('audio_mic', 'translation_quality', 'ui_layout', 'other')
  ),
  message text not null check (
    char_length(trim(message)) between 10 and 500
  ),
  mode text not null check (
    mode in ('chat', 'quick', 'phone', 'group', 'party')
  ),
  ui_lang text not null default 'en' check (
    ui_lang in ('en', 'es')
  ),
  app_version text not null default 'vbridge-v37',
  viewport text not null default '',
  status text not null default 'open' check (
    status in ('open', 'resolved')
  ),
  created_at timestamptz not null default now()
);

create index if not exists idx_issue_reports_created_at
  on public.issue_reports (created_at desc);

create index if not exists idx_issue_reports_status
  on public.issue_reports (status, created_at desc);

alter table public.issue_reports enable row level security;

-- Allow anon & authenticated users to INSERT reports (10-500 chars)
drop policy if exists "issue_reports_insert_all" on public.issue_reports;
create policy "issue_reports_insert_all"
  on public.issue_reports
  for insert
  to anon, authenticated
  with check (
    char_length(trim(message)) between 10 and 500
  );

-- Restrict SELECT strictly to authenticated admin accounts
drop policy if exists "issue_reports_select_admin_only" on public.issue_reports;
create policy "issue_reports_select_admin_only"
  on public.issue_reports
  for select
  to authenticated
  using (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

-- Restrict UPDATE (Mark Resolved / Reopen) strictly to authenticated admin accounts
drop policy if exists "issue_reports_update_admin_only" on public.issue_reports;
create policy "issue_reports_update_admin_only"
  on public.issue_reports
  for update
  to authenticated
  using (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  )
  with check (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );`;

const LOCAL_ISSUES_KEY = 'vbridge_local_issue_reports_v1';
const MAX_LOCAL_ISSUES = 100;

let issueTableMissing = false;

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

function readLocalIssues(): IssueReportRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ISSUES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as IssueReportRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalIssues(items: IssueReportRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LOCAL_ISSUES_KEY,
      JSON.stringify(items.slice(0, MAX_LOCAL_ISSUES))
    );
  } catch {
    // ignore storage quota errors
  }
}

export async function submitIssueReport(
  input: SubmitIssueInput
): Promise<{ ok: boolean; savedTo: 'supabase' | 'local_fallback'; error?: string }> {
  const cleaned = input.message.trim().slice(0, 500);
  if (cleaned.length < 10) {
    return {
      ok: false,
      savedTo: 'local_fallback',
      error: 'Please enter at least 10 characters.',
    };
  }

  const appVersion = input.appVersion || APP_VERSION;
  const localRecord: IssueReportRecord = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category: input.category,
    message: cleaned,
    mode: input.mode,
    ui_lang: input.uiLang,
    app_version: appVersion,
    viewport: input.viewport,
    status: 'open',
    created_at: new Date().toISOString(),
  };

  // Always save locally so SUM&SUN Master Admin or offline testers can see it
  writeLocalIssues([localRecord, ...readLocalIssues()]);

  if (
    !isSupabaseConfigured ||
    !supabase ||
    issueTableMissing ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return { ok: true, savedTo: 'local_fallback' };
  }

  try {
    const { error } = await supabase.from('issue_reports').insert({
      category: input.category,
      message: cleaned,
      mode: input.mode,
      ui_lang: input.uiLang,
      app_version: appVersion,
      viewport: input.viewport,
      status: 'open',
    });

    if (error) {
      if (isMissingTableError(error)) {
        issueTableMissing = true;
      }
      return { ok: true, savedTo: 'local_fallback' };
    }

    return { ok: true, savedTo: 'supabase' };
  } catch {
    return { ok: true, savedTo: 'local_fallback' };
  }
}

export async function fetchIssueReports(): Promise<FetchIssuesResult> {
  const local = readLocalIssues();

  if (
    !isSupabaseConfigured ||
    !supabase ||
    issueTableMissing ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return {
      source: 'local_fallback',
      tableMissing: issueTableMissing,
      reports: local,
    };
  }

  try {
    const { data, error } = await supabase
      .from('issue_reports')
      .select('id, category, message, mode, ui_lang, app_version, viewport, status, created_at')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      if (isMissingTableError(error)) {
        issueTableMissing = true;
        return { source: 'local_fallback', tableMissing: true, reports: local };
      }
      return { source: 'local_fallback', tableMissing: false, reports: local };
    }

    const rows: IssueReportRecord[] = Array.isArray(data)
      ? data.map((row) => ({
          id: String(row.id),
          category: row.category as IssueCategory,
          message: String(row.message ?? ''),
          mode: (row.mode as UsageMode) ?? 'chat',
          ui_lang: row.ui_lang === 'es' ? 'es' : 'en',
          app_version: String(row.app_version ?? APP_VERSION),
          viewport: String(row.viewport ?? ''),
          status: row.status === 'resolved' ? 'resolved' : 'open',
          created_at: String(row.created_at ?? new Date().toISOString()),
        }))
      : [];

    // If local SUM&SUN admin session is not authenticated as Supabase admin, RLS returns []
    // Merge local fallback items only when Supabase returned 0 rows and local has items
    if (rows.length === 0 && local.length > 0) {
      return { source: 'local_fallback', tableMissing: false, reports: local };
    }

    return { source: 'supabase', tableMissing: false, reports: rows };
  } catch {
    return { source: 'local_fallback', tableMissing: false, reports: local };
  }
}

export async function updateIssueStatus(
  id: string,
  status: IssueStatus
): Promise<{ ok: boolean }> {
  // Update local cache if present
  const local = readLocalIssues();
  if (local.some((r) => r.id === id)) {
    writeLocalIssues(local.map((r) => (r.id === id ? { ...r, status } : r)));
  }

  if (
    id.startsWith('local-') ||
    !isSupabaseConfigured ||
    !supabase ||
    issueTableMissing ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return { ok: true };
  }

  try {
    const numericId = /^\d+$/.test(id) ? Number(id) : id;
    const { error } = await supabase
      .from('issue_reports')
      .update({ status })
      .eq('id', numericId);
    if (error && isMissingTableError(error)) {
      issueTableMissing = true;
    }
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}
