import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  MessageSquareWarning,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { EnglishAccent } from '../types';
import { ENGLISH_ACCENT_OPTIONS } from '../data/accents';
import {
  AdminState,
  AuthUser,
  MASTER_ADMIN_USERNAME,
  authService,
  evaluatePasswordStrength,
} from '../services/authService';
import {
  PasswordResetRequest,
  resetRequestService,
} from '../services/resetRequestService';
import { storageService } from '../services/storageService';
import {
  USAGE_EVENTS_SQL,
  WeeklyAnalyticsSummary,
  analyticsService,
} from '../services/analyticsService';
import {
  ISSUE_REPORTS_SQL,
  IssueCategory,
  IssueReportRecord,
  fetchIssueReports,
  updateIssueStatus,
} from '../services/issueReportService';
import { CustomDropdown, DropdownOption } from './CustomDropdown';
import { AppDisclaimer } from './AppDisclaimer';

export const ADMIN_DEVICE_FLAG_KEY = 'vbridge_admin_device';

interface AdminConsoleProps {
  onExit: () => void;
  onDeviceEnrolled?: () => void;
  onDeviceRevoked?: () => void;
}

type AdminTab = 'overview' | 'analytics' | 'issues' | 'users' | 'security' | 'system';

const ACCENT_OPTIONS: DropdownOption<EnglishAccent>[] = ENGLISH_ACCENT_OPTIONS.map((o) => ({
  value: o.value,
  label: o.label,
  badge: o.badge,
}));

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  onExit,
  onDeviceEnrolled,
  onDeviceRevoked,
}) => {
  const [adminSession, setAdminSession] = useState(() => authService.getAdminSession());
  const [adminState, setAdminState] = useState<AdminState | null>(null);
  const [tab, setTab] = useState<AdminTab>('overview');

  // Admin Login Form
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [lockoutSec, setLockoutSec] = useState(() => authService.getAdminLockoutRemainingSec());

  // Admin Recovery via Recovery Key
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recKeyInput, setRecKeyInput] = useState('');
  const [recNewPass, setRecNewPass] = useState('');
  const [recConfirmPass, setRecConfirmPass] = useState('');
  const [recMsg, setRecMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Dashboard Data
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([]);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [analytics, setAnalytics] = useState<WeeklyAnalyticsSummary | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [issueReports, setIssueReports] = useState<IssueReportRecord[]>([]);
  const [issuesSource, setIssuesSource] = useState<'supabase' | 'local_fallback'>('local_fallback');
  const [issuesTableMissing, setIssuesTableMissing] = useState(false);
  const [issuesLoading, setIssuesLoading] = useState(false);
  const [issueFilter, setIssueFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [issueSqlOpen, setIssueSqlOpen] = useState(false);
  const [copiedIssueSql, setCopiedIssueSql] = useState(false);

  // Modals inside Admin
  const [tempPassModal, setTempPassModal] = useState<{
    email: string;
    tempPassword: string;
  } | null>(null);
  const [usageUser, setUsageUser] = useState<AuthUser | null>(null);
  const [deleteUserTarget, setDeleteUserTarget] = useState<AuthUser | null>(null);

  // Create User form
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPass, setNewUserPass] = useState('');
  const [newUserAccent, setNewUserAccent] = useState<EnglishAccent>('auto');

  // Security tab forms
  const [curAdminPass, setCurAdminPass] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [confirmAdminPass, setConfirmAdminPass] = useState('');
  const [copiedKey, setCopiedKey] = useState(false);

  const importInputRef = useRef<HTMLInputElement>(null);

  const refreshAnalytics = async () => {
    setAnalyticsLoading(true);
    try {
      const summary = await analyticsService.fetchWeeklySummary();
      setAnalytics(summary);
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const refreshIssues = async () => {
    setIssuesLoading(true);
    try {
      const res = await fetchIssueReports();
      setIssueReports(res.reports);
      setIssuesSource(res.source);
      setIssuesTableMissing(res.tableMissing);
    } finally {
      setIssuesLoading(false);
    }
  };

  const handleToggleIssueStatus = async (report: IssueReportRecord) => {
    const nextStatus = report.status === 'open' ? 'resolved' : 'open';
    setIssueReports((prev) =>
      prev.map((r) => (r.id === report.id ? { ...r, status: nextStatus } : r))
    );
    await updateIssueStatus(report.id, nextStatus);
  };

  const refreshData = () => {
    setUsers(authService.getUsers());
    setResetRequests(resetRequestService.getRequests());
    void refreshAnalytics();
    void refreshIssues();
  };

  useEffect(() => {
    void authService.ensureMasterAdmin().then((state) => {
      setAdminState(state);
    });
    if (adminSession) {
      refreshData();
    }
  }, [adminSession]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const t = setInterval(() => setLockoutSec(authService.getAdminLockoutRemainingSec()), 1000);
    return () => clearInterval(t);
  }, [lockoutSec]);

  const enrollThisDevice = () => {
    try {
      window.localStorage.setItem(ADMIN_DEVICE_FLAG_KEY, 'true');
    } catch {
      // ignore storage errors
    }
    onDeviceEnrolled?.();
  };

  const handleRevokeThisDevice = async () => {
    try {
      await fetch('/api/admin-auth', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke' }),
      });
    } catch {
      // ignore network error during revoke
    }
    try {
      window.localStorage.removeItem(ADMIN_DEVICE_FLAG_KEY);
    } catch {
      // ignore storage errors
    }
    authService.logoutAdmin();
    setAdminSession(null);
    onDeviceRevoked?.();
    onExit();
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    // 1. Verify against server-side /api/admin-auth (process.env.ADMIN_PASSCODE + HttpOnly cookie)
    try {
      const resp = await fetch('/api/admin-auth', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', passcode: password }),
      });

      if (resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { authenticated?: boolean };
        if (data.authenticated) {
          enrollThisDevice();
          const ensuredState = await authService.ensureMasterAdmin();
          const serverSession = {
            username: MASTER_ADMIN_USERNAME,
            token: 'server-httponly',
            createdAt: Date.now(),
          };
          try {
            window.localStorage.setItem(
              'vozbridge_admin_session_v1',
              JSON.stringify(serverSession)
            );
          } catch {
            // ignore
          }
          setAdminSession(serverSession);
          setAdminState(ensuredState);
          setPassword('');
          refreshData();
          return;
        }
      } else if (resp.status === 401 || resp.status === 429 || resp.status === 403) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        setLoginError(errData.error || 'Invalid admin passcode.');
        return;
      }
      // 404 / 503 (local Vite preview without Vercel API runtime) falls through to local admin auth
    } catch {
      // Local static preview fallback
    }

    const res = await authService.signInAdmin(username, password);
    if (!res.ok) {
      setLoginError(res.error);
      setLockoutSec(authService.getAdminLockoutRemainingSec());
      return;
    }
    enrollThisDevice();
    setAdminSession(res.session);
    setAdminState(res.state);
    setPassword('');
    refreshData();
  };

  const handleAdminRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecMsg(null);
    const res = await authService.recoverAdminWithKey(recKeyInput, recNewPass, recConfirmPass);
    if (!res.ok) {
      setRecMsg({ ok: false, text: res.error });
      return;
    }
    setRecMsg({ ok: true, text: 'Admin password updated! You can sign in now.' });
    setRecKeyInput('');
    setRecNewPass('');
    setRecConfirmPass('');
  };

  const handleAdminLogout = () => {
    authService.logoutAdmin();
    setAdminSession(null);
  };

  const handleIssueTempPassword = async (userId: string) => {
    const res = await authService.issueTemporaryPassword(userId);
    if (!res.ok) {
      setBanner({ ok: false, text: res.error });
      return;
    }
    setTempPassModal({ email: res.email, tempPassword: res.tempPassword });
    refreshData();
  };

  const handleIssueForEmail = async (email: string) => {
    const user = authService.getUserByEmail(email);
    if (!user) {
      resetRequestService.resolveForEmail(email, MASTER_ADMIN_USERNAME);
      setBanner({
        ok: false,
        text: `No registered account found for ${email}. Request marked resolved.`,
      });
      refreshData();
      return;
    }
    await handleIssueTempPassword(user.id);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const res = await authService.adminCreateUser({
      fullName: newUserName,
      email: newUserEmail,
      password: newUserPass,
      preferredAccent: newUserAccent,
    });
    if (!res.ok) {
      setBanner({ ok: false, text: res.error });
      return;
    }
    setNewUserName('');
    setNewUserEmail('');
    setNewUserPass('');
    setBanner({ ok: true, text: `Created user ${res.user.email}.` });
    refreshData();
  };

  const handleToggleSuspend = (user: AuthUser) => {
    authService.setUserStatus(user.id, user.status === 'active' ? 'suspended' : 'active');
    refreshData();
  };

  const handleConfirmDelete = () => {
    if (!deleteUserTarget) return;
    authService.deleteUser(deleteUserTarget.id);
    setDeleteUserTarget(null);
    refreshData();
    setBanner({ ok: true, text: 'User deleted cleanly.' });
  };

  const handleChangeAdminPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const res = await authService.changeAdminPassword(
      curAdminPass,
      newAdminPass,
      confirmAdminPass
    );
    if (!res.ok) {
      setBanner({ ok: false, text: res.error });
      return;
    }
    setCurAdminPass('');
    setNewAdminPass('');
    setConfirmAdminPass('');
    setBanner({ ok: true, text: 'Master Admin password updated cleanly.' });
  };

  const handleRegenerateKey = async () => {
    const newKey = await authService.regenerateAdminRecoveryKey();
    setAdminState((prev) => (prev ? { ...prev, recoveryKeyPreview: newKey } : prev));
    setBanner({
      ok: true,
      text: 'New Recovery Key generated. Download or copy it somewhere safe.',
    });
  };

  const handleDownloadKey = () => {
    const key = adminState?.recoveryKeyPreview;
    if (!key) return;
    storageService.triggerDownload(
      'vbridge-admin-recovery-key.txt',
      `VBridge Master Admin Recovery Key\nUsername: ${MASTER_ADMIN_USERNAME}\nRecovery Key: ${key}\nGenerated: ${new Date().toISOString()}\nKeep this file safe and private.\n`,
      'text/plain;charset=utf-8'
    );
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleExportBulk = () => {
    const json = authService.exportAdminBundle();
    storageService.triggerDownload(
      `vozbridge-admin-backup-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      'application/json;charset=utf-8'
    );
    setBanner({ ok: true, text: 'Bulk JSON backup exported.' });
  };

  const handleImportBulk = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = authService.importAdminBundle(text);
      setBanner({ ok: res.ok, text: res.message });
      if (res.ok) refreshData();
    } catch {
      setBanner({ ok: false, text: 'Could not read selected file.' });
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  // Strict Route Protection: ALWAYS show Admin login screen if no valid admin session exists
  if (!adminSession) {
    return (
      <div className="min-h-screen vb-canvas flex flex-col justify-between">
        <main className="flex-1 w-full max-w-md mx-auto px-4 pt-8 pb-4 flex flex-col justify-center gap-5">
          <button
            type="button"
            onClick={onExit}
            className="self-start inline-flex items-center gap-1.5 text-xs font-bold text-teal-400 hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to VBridge
          </button>

          <section className="vb-card rounded-3xl p-6 shadow-2xl space-y-5 border border-indigo-500/40">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 border border-indigo-400/50 flex items-center justify-center text-indigo-300">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold">Master Admin Console</h1>
                <p className="text-xs vb-text-muted">Restricted portal • Authentication required</p>
              </div>
            </div>

            {!recoveryMode ? (
              <form onSubmit={(e) => void handleAdminLogin(e)} className="space-y-4">
                {loginError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/45 bg-rose-500/12 p-3 text-xs text-rose-200 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{loginError}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="admin-user"
                    className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1.5"
                  >
                    Admin Username
                  </label>
                  <input
                    id="admin-user"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="SUM&SUN"
                    autoComplete="username"
                    className="w-full min-h-[48px] rounded-xl vb-subtle px-3.5 text-sm outline-none focus:border-indigo-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-pass"
                    className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1.5"
                  >
                    Admin Password
                  </label>
                  <div className="relative">
                    <input
                      id="admin-pass"
                      type={showPass ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter admin password"
                      autoComplete="current-password"
                      className="w-full min-h-[48px] rounded-xl vb-subtle pl-3.5 pr-12 text-sm outline-none focus:border-indigo-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((s) => !s)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg vb-text-muted cursor-pointer"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryMode(true);
                      setRecMsg(null);
                    }}
                    className="text-xs font-semibold text-indigo-300 hover:underline cursor-pointer"
                  >
                    Forgot Admin Password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={lockoutSec > 0}
                  className="w-full min-h-[50px] rounded-2xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-45 text-white font-extrabold text-sm cursor-pointer shadow-lg"
                >
                  {lockoutSec > 0 ? `Locked (${lockoutSec}s)` : 'Sign In to Admin Console'}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleAdminRecover(e)} className="space-y-3.5">
                <button
                  type="button"
                  onClick={() => setRecoveryMode(false)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-300 hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Admin Sign In
                </button>

                {recMsg && (
                  <div
                    className={`rounded-xl p-3 text-xs font-semibold border ${
                      recMsg.ok
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : 'bg-rose-500/15 text-rose-200 border-rose-500/40'
                    }`}
                  >
                    {recMsg.text}
                  </div>
                )}

                <input
                  type="text"
                  required
                  value={recKeyInput}
                  onChange={(e) => setRecKeyInput(e.target.value)}
                  placeholder="VB-XXXX-XXXX-XXXX"
                  aria-label="Admin Recovery Key"
                  className="w-full min-h-[46px] rounded-xl vb-subtle px-3.5 text-sm font-mono uppercase outline-none focus:border-indigo-400"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={recNewPass}
                  onChange={(e) => setRecNewPass(e.target.value)}
                  placeholder="New admin password (min 8 chars)"
                  className="w-full min-h-[46px] rounded-xl vb-subtle px-3.5 text-sm outline-none focus:border-indigo-400"
                />
                <input
                  type="password"
                  required
                  value={recConfirmPass}
                  onChange={(e) => setRecConfirmPass(e.target.value)}
                  placeholder="Confirm new admin password"
                  className="w-full min-h-[46px] rounded-xl vb-subtle px-3.5 text-sm outline-none focus:border-indigo-400"
                />
                <button
                  type="submit"
                  className="w-full min-h-[48px] rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer"
                >
                  Reset Admin Password
                </button>
              </form>
            )}
          </section>
        </main>
        <AppDisclaimer hideAdminLink />
      </div>
    );
  }

  // ---- Authenticated Master Admin Console ----
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const activeThisWeek = users.filter((u) => u.lastActiveAt >= weekAgo).length;
  const pendingResets = resetRequests.filter((r) => r.status === 'pending');
  const totalTranslations = users.reduce((sum, u) => sum + (u.translationCount || 0), 0);
  const adminPassStrength = evaluatePasswordStrength(newAdminPass);

  return (
    <div className="min-h-screen vb-canvas flex flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-700/70 backdrop-blur-md vb-canvas">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/50 flex items-center justify-center text-indigo-300">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold leading-tight">
                Master Admin Console
              </h1>
              <p className="text-[11px] vb-text-muted">
                Signed in as <strong>{MASTER_ADMIN_USERNAME}</strong> (Permanent)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExit}
              className="min-h-[40px] rounded-xl vb-card px-3 text-xs font-bold inline-flex items-center gap-1.5 hover:border-teal-400 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              App
            </button>
            <button
              type="button"
              onClick={() => void handleRevokeThisDevice()}
              title="Remove Admin shortcut and revoke server session cookie from this device"
              className="min-h-[40px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock / Revoke This Device
            </button>
            <button
              type="button"
              onClick={handleAdminLogout}
              className="min-h-[40px] rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-3 sm:px-4 pt-4 space-y-4">
        {/* Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5 p-1 rounded-2xl vb-subtle">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'analytics', label: 'Usage Analytics' },
              {
                id: 'issues',
                label: `Issues (${issueReports.filter((r) => r.status === 'open').length})`,
              },
              { id: 'users', label: `Users (${users.length})` },
              { id: 'security', label: 'Security' },
              { id: 'system', label: 'System & Data' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                if (t.id === 'analytics') void refreshAnalytics();
                if (t.id === 'issues') void refreshIssues();
              }}
              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                tab === t.id
                  ? 'bg-indigo-500 text-white shadow'
                  : 'vb-text-secondary hover:text-indigo-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {banner && (
          <div
            role="status"
            className={`rounded-xl p-3 text-xs font-semibold flex items-center justify-between gap-2 border ${
              banner.ok
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'bg-rose-500/15 text-rose-200 border-rose-500/40'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="cursor-pointer p-1"
              aria-label="Dismiss banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ---- USAGE ANALYTICS TAB (Admin-Only, Privacy-Safe Non-PII) ---- */}
        {tab === 'analytics' && (
          <div className="space-y-4">
            <div className="vb-card rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-400/40 flex items-center justify-center text-teal-300">
                    <BarChart3 className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold">
                      Usage Analytics (Last 7 Days)
                    </h2>
                    <p className="text-[11px] vb-text-muted">
                      Privacy-safe counters only • Zero transcripts, audio, or emails logged
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-bold ${
                      analytics?.source === 'supabase'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                        : 'bg-amber-500/15 text-amber-300 border-amber-400/40'
                    }`}
                  >
                    <Database className="w-3 h-3" />
                    {analytics?.source === 'supabase'
                      ? 'Supabase Live'
                      : analytics?.tableMissing
                        ? 'Local Fallback (Run SQL Setup)'
                        : 'Local Device Preview'}
                  </span>
                  <button
                    type="button"
                    disabled={analyticsLoading}
                    onClick={() => void refreshAnalytics()}
                    className="h-8 px-2.5 rounded-xl vb-subtle hover:border-teal-400/60 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${analyticsLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              {/* Top KPI Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="vb-subtle rounded-2xl p-3.5">
                  <div className="text-[10.5px] font-bold uppercase vb-text-muted">
                    Weekly Active Users
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-teal-400 mt-1 tabular-nums">
                    {analytics?.weeklyActiveUsers ?? 0}
                  </div>
                  <div className="text-[10px] vb-text-muted mt-0.5">Unique hashed keys (7d)</div>
                </div>

                <div className="vb-subtle rounded-2xl p-3.5">
                  <div className="text-[10.5px] font-bold uppercase vb-text-muted">
                    Returning Users
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-indigo-400 mt-1 tabular-nums">
                    {analytics?.returningUsers ?? 0}
                  </div>
                  <div className="text-[10px] vb-text-muted mt-0.5">Active ≥ 2 distinct days</div>
                </div>

                <div className="vb-subtle rounded-2xl p-3.5">
                  <div className="text-[10.5px] font-bold uppercase vb-text-muted">
                    Errors / Timeouts
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-rose-400 mt-1 tabular-nums">
                    {analytics?.errorCount ?? 0}
                  </div>
                  <div className="text-[10px] vb-text-muted mt-0.5">translate_error (7d)</div>
                </div>

                <div className="vb-subtle rounded-2xl p-3.5">
                  <div className="text-[10.5px] font-bold uppercase vb-text-muted">
                    Total Events
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-amber-400 mt-1 tabular-nums">
                    {analytics?.totalEvents ?? 0}
                  </div>
                  <div className="text-[10px] vb-text-muted mt-0.5">Non-PII counters (7d)</div>
                </div>
              </div>

              {/* Mode Breakdown & Tone Usage */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="vb-subtle rounded-2xl p-4 space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider vb-text-muted">
                    Mode Breakdown
                  </h3>
                  {(() => {
                    const mb = analytics?.modeBreakdown ?? {
                      chat: 0,
                      quick: 0,
                      phone: 0,
                      group: 0,
                      party: 0,
                    };
                    const maxVal = Math.max(1, ...Object.values(mb));
                    const items: Array<{ label: string; count: number; color: string }> = [
                      { label: '1:1 Chat', count: mb.chat, color: 'bg-teal-400' },
                      { label: '1:1 Quick', count: mb.quick, color: 'bg-amber-400' },
                      { label: '1:1 Phone', count: mb.phone, color: 'bg-sky-400' },
                      { label: 'Group', count: mb.group, color: 'bg-indigo-400' },
                      { label: 'Party', count: mb.party, color: 'bg-violet-400' },
                    ];
                    return items.map((item) => (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                          <span>{item.label}</span>
                          <span className="vb-text-secondary">{item.count}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${item.color} transition-all`}
                            style={{ width: `${Math.round((item.count / maxVal) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ));
                  })()}
                </div>

                <div className="vb-subtle rounded-2xl p-4 space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider vb-text-muted">
                    Tone Usage
                  </h3>
                  {(() => {
                    const tb = analytics?.toneBreakdown ?? { tu: 0, usted: 0, direct: 0 };
                    const maxVal = Math.max(1, ...Object.values(tb));
                    const items: Array<{ label: string; count: number; color: string }> = [
                      { label: 'Tú (Casual)', count: tb.tu, color: 'bg-amber-400' },
                      { label: 'Usted (Formal)', count: tb.usted, color: 'bg-teal-400' },
                      { label: 'Direct (Quick)', count: tb.direct, color: 'bg-indigo-400' },
                    ];
                    return items.map((item) => (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                          <span>{item.label}</span>
                          <span className="vb-text-secondary">{item.count}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${item.color} transition-all`}
                            style={{ width: `${Math.round((item.count / maxVal) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ));
                  })()}
                </div>
              </div>

              {/* Supabase SQL & RLS Setup Helper */}
              <div className="rounded-2xl border border-slate-700/70 bg-slate-900/50 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-teal-300">
                    Supabase `usage_events` Table + RLS SQL
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(USAGE_EVENTS_SQL);
                        setCopiedSql(true);
                        setTimeout(() => setCopiedSql(false), 2000);
                      } catch {
                        // ignore clipboard block
                      }
                    }}
                    className="h-7 px-2.5 rounded-lg vb-card hover:border-teal-400/60 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedSql ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        Copied SQL
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy SQL
                      </>
                    )}
                  </button>
                </div>
                <pre className="text-[10.5px] leading-relaxed font-mono text-slate-300 overflow-x-auto max-h-40 overflow-y-auto p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                  {USAGE_EVENTS_SQL}
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* ---- ISSUES INBOX TAB (Admin-Only, Privacy-Safe) ---- */}
        {tab === 'issues' && (
          <div className="space-y-4">
            <div className="vb-card rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
                    <MessageSquareWarning className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold">
                      Issue Reports &amp; Feedback
                    </h2>
                    <p className="text-[11px] vb-text-muted">
                      Non-PII bug reports &amp; feedback • No transcripts, audio, or emails
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-bold ${
                      issuesSource === 'supabase'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                        : 'bg-amber-500/15 text-amber-300 border-amber-400/40'
                    }`}
                  >
                    <Database className="w-3 h-3" />
                    {issuesSource === 'supabase'
                      ? 'Supabase Live'
                      : issuesTableMissing
                        ? 'Local Fallback (Run SQL Setup)'
                        : 'Local Device Preview'}
                  </span>
                  <button
                    type="button"
                    disabled={issuesLoading}
                    onClick={() => void refreshIssues()}
                    className="h-8 px-2.5 rounded-xl vb-subtle hover:border-teal-400/60 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${issuesLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              {/* Filter Pills: All | Open | Resolved */}
              <div className="flex items-center gap-1.5" role="group" aria-label="Filter issues">
                {(
                  [
                    { id: 'all', label: `All (${issueReports.length})` },
                    {
                      id: 'open',
                      label: `Open (${issueReports.filter((r) => r.status === 'open').length})`,
                    },
                    {
                      id: 'resolved',
                      label: `Resolved (${issueReports.filter((r) => r.status === 'resolved').length})`,
                    },
                  ] as const
                ).map((f) => {
                  const active = issueFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setIssueFilter(f.id)}
                      className={`h-8 px-3 rounded-full text-xs font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-teal-500 text-slate-950 border-teal-400 shadow-sm'
                          : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-500'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              {/* Compact Issue Cards */}
              {(() => {
                const filtered = issueReports.filter((r) =>
                  issueFilter === 'all' ? true : r.status === issueFilter
                );
                const catMeta: Record<IssueCategory, { label: string; cls: string }> = {
                  audio_mic: {
                    label: 'Audio / Mic',
                    cls: 'bg-rose-500/15 text-rose-300 border-rose-400/40',
                  },
                  translation_quality: {
                    label: 'Translation Quality',
                    cls: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
                  },
                  ui_layout: {
                    label: 'UI / Layout',
                    cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/40',
                  },
                  other: {
                    label: 'Other',
                    cls: 'bg-slate-500/20 text-slate-300 border-slate-400/40',
                  },
                };
                const modeLabelMap: Record<string, string> = {
                  chat: '1:1 Chat',
                  quick: '1:1 Quick',
                  phone: '1:1 Phone',
                  group: 'Group',
                  party: 'Party',
                };

                if (filtered.length === 0) {
                  return (
                    <div className="vb-subtle rounded-2xl p-6 text-center text-xs vb-text-muted">
                      No {issueFilter === 'all' ? '' : `${issueFilter} `}issue reports yet.
                    </div>
                  );
                }

                return (
                  <div className="space-y-2.5">
                    {filtered.map((report) => {
                      const cm = catMeta[report.category] ?? catMeta.other;
                      const isResolved = report.status === 'resolved';
                      return (
                        <article
                          key={report.id}
                          className={`vb-subtle rounded-2xl p-3.5 border space-y-2 ${
                            isResolved ? 'border-emerald-500/25 opacity-80' : 'border-slate-700/70'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold border ${cm.cls}`}
                              >
                                {cm.label}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  isResolved
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-amber-500/15 text-amber-300'
                                }`}
                              >
                                {report.status}
                              </span>
                              <span className="text-[10.5px] vb-text-muted tabular-nums">
                                {new Date(report.created_at).toLocaleString()}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => void handleToggleIssueStatus(report)}
                              className={`h-7 px-2.5 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                                isResolved
                                  ? 'vb-card hover:border-amber-400/60 text-amber-300'
                                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                              }`}
                            >
                              {isResolved ? 'Reopen' : 'Mark Resolved'}
                            </button>
                          </div>

                          <p className="text-xs sm:text-sm leading-relaxed break-words">
                            {report.message}
                          </p>

                          <div className="text-[10.5px] vb-text-muted font-mono tabular-nums">
                            {report.app_version} • {modeLabelMap[report.mode] ?? report.mode} •{' '}
                            {report.ui_lang.toUpperCase()}
                            {report.viewport ? ` • ${report.viewport}` : ''}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Collapsible Supabase issue_reports Table + RLS SQL */}
              <div className="rounded-2xl border border-slate-700/70 bg-slate-900/50 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setIssueSqlOpen((v) => !v)}
                    className="text-xs font-extrabold text-teal-300 hover:underline cursor-pointer text-left"
                  >
                    {issueSqlOpen ? '▾' : '▸'} Supabase `issue_reports` Table + RLS SQL
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(ISSUE_REPORTS_SQL);
                        setCopiedIssueSql(true);
                        setTimeout(() => setCopiedIssueSql(false), 2000);
                      } catch {
                        // ignore clipboard block
                      }
                    }}
                    className="h-7 px-2.5 rounded-lg vb-card hover:border-teal-400/60 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedIssueSql ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        Copied SQL
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy SQL
                      </>
                    )}
                  </button>
                </div>
                {issueSqlOpen && (
                  <pre className="text-[10.5px] leading-relaxed font-mono text-slate-300 overflow-x-auto max-h-48 overflow-y-auto p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                    {ISSUE_REPORTS_SQL}
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ---- OVERVIEW TAB ---- */}
        {tab === 'overview' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="vb-card rounded-2xl p-4">
                <div className="text-[11px] font-bold uppercase vb-text-muted">Total Users</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-teal-400 mt-1">
                  {users.length}
                </div>
              </div>
              <div className="vb-card rounded-2xl p-4">
                <div className="text-[11px] font-bold uppercase vb-text-muted">Active This Week</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-indigo-400 mt-1">
                  {activeThisWeek}
                </div>
              </div>
              <div className="vb-card rounded-2xl p-4">
                <div className="text-[11px] font-bold uppercase vb-text-muted">Pending Resets</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-amber-400 mt-1">
                  {pendingResets.length}
                </div>
              </div>
              <div className="vb-card rounded-2xl p-4">
                <div className="text-[11px] font-bold uppercase vb-text-muted">Translations</div>
                <div className="text-2xl sm:text-3xl font-extrabold text-emerald-400 mt-1">
                  {totalTranslations}
                </div>
              </div>
            </div>

            <section className="vb-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold">Password Reset Audit Log</h2>
                  <p className="text-[11px] vb-text-muted">
                    Automated email reset links are tracked automatically. Manual temporary
                    passwords remain available as an emergency fallback.
                  </p>
                </div>
                <span className="text-xs font-bold vb-text-muted shrink-0">
                  {resetRequests.length} logged • {pendingResets.length} open
                </span>
              </div>

              {resetRequests.length === 0 ? (
                <p className="text-xs vb-text-muted py-3">
                  No password reset events logged yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                  {resetRequests.slice(0, 25).map((req) => {
                    const isCompleted = req.status === 'resolved';
                    const isAuto = req.mode === 'auto_email';
                    const timeStr = new Date(
                      isCompleted && req.resolvedAt ? req.resolvedAt : req.requestedAt
                    ).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
                    return (
                      <div
                        key={req.id}
                        className="vb-subtle rounded-xl p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold break-all">{req.email}</span>
                            {isCompleted ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                                Completed
                              </span>
                            ) : isAuto ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-teal-500/20 text-teal-300 border border-teal-400/40">
                                Auto-reset link sent
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                                Pending (Fallback)
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] vb-text-muted">
                            {isCompleted
                              ? `${req.resolvedBy === 'Auto-Reset' ? 'Auto-reset completed' : `Resolved by ${req.resolvedBy || 'Admin'}`} • ${timeStr}`
                              : `${isAuto ? 'Auto-reset link sent' : 'Manual fallback requested'} • ${timeStr}`}
                          </div>
                        </div>

                        {!isCompleted && (
                          <button
                            type="button"
                            onClick={() => void handleIssueForEmail(req.email)}
                            title="Emergency fallback: issue a manual temporary password"
                            className="min-h-[36px] rounded-xl vb-card hover:border-amber-400 text-amber-300 border border-amber-400/40 font-bold text-[11px] px-3 cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Issue Temp Password
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ---- USERS TAB ---- */}
        {tab === 'users' && (
          <div className="space-y-4">
            {/* Create User Form */}
            <form
              onSubmit={(e) => void handleCreateUser(e)}
              className="vb-card rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-extrabold">
                <UserPlus className="w-4 h-4 text-teal-400" />
                Create New User
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Full Name"
                  className="min-h-[44px] rounded-xl vb-subtle px-3 text-xs outline-none focus:border-teal-500"
                />
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="Email"
                  className="min-h-[44px] rounded-xl vb-subtle px-3 text-xs outline-none focus:border-teal-500"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newUserPass}
                  onChange={(e) => setNewUserPass(e.target.value)}
                  placeholder="Password (min 8)"
                  className="min-h-[44px] rounded-xl vb-subtle px-3 text-xs outline-none focus:border-teal-500"
                />
                <CustomDropdown<EnglishAccent>
                  value={newUserAccent}
                  options={ACCENT_OPTIONS}
                  onChange={setNewUserAccent}
                  compact
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold text-xs cursor-pointer"
              >
                Add User
              </button>
            </form>

            {/* User Directory */}
            <div className="space-y-2.5">
              {users.length === 0 ? (
                <div className="vb-card rounded-2xl p-6 text-center text-sm vb-text-muted">
                  <Users className="w-7 h-7 mx-auto mb-2 opacity-50" />
                  No users yet.
                </div>
              ) : (
                users.map((u) => (
                  <article
                    key={u.id}
                    className={`vb-card rounded-2xl p-4 space-y-3 border-l-4 ${
                      u.status === 'suspended'
                        ? 'border-l-rose-500 opacity-75'
                        : u.role === 'guest'
                          ? 'border-l-amber-400'
                          : 'border-l-teal-400'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-sm">{u.fullName}</span>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full vb-subtle">
                            {u.role === 'guest' ? 'Guest' : 'Registered'}
                          </span>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                              u.status === 'active'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {u.status}
                          </span>
                        </div>
                        <div className="text-xs vb-text-secondary break-all mt-0.5">{u.email}</div>
                        <div className="text-[11px] vb-text-muted mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>Accent: {u.preferredAccent}</span>
                          <span>Voice Profile: {u.voiceProfileStatus}</span>
                          <span>Translations: {u.translationCount || 0}</span>
                          <span>Last Active: {new Date(u.lastActiveAt).toLocaleDateString()}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {u.role === 'user' && (
                          <button
                            type="button"
                            onClick={() => void handleIssueTempPassword(u.id)}
                            className="min-h-[38px] rounded-lg vb-subtle hover:border-amber-400 px-2.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                            Temp Pass
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setUsageUser(u)}
                          className="min-h-[38px] rounded-lg vb-subtle hover:border-teal-400 px-2.5 text-xs font-bold cursor-pointer"
                        >
                          Usage
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSuspend(u)}
                          className="min-h-[38px] rounded-lg vb-subtle hover:border-amber-400 px-2.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {u.status === 'active' ? (
                            <>
                              <Ban className="w-3.5 h-3.5 text-amber-400" /> Suspend
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Reactivate
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteUserTarget(u)}
                          aria-label={`Delete ${u.email}`}
                          className="min-h-[38px] min-w-[38px] rounded-lg vb-subtle hover:bg-rose-500/20 hover:text-rose-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        )}

        {/* ---- SECURITY TAB ---- */}
        {tab === 'security' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="vb-card rounded-2xl p-4 space-y-3">
              <h2 className="text-base font-extrabold">Admin Recovery Key</h2>
              <p className="text-xs vb-text-muted">
                Save this key safely — use it to reset the <strong>{MASTER_ADMIN_USERNAME}</strong>{' '}
                password if forgotten.
              </p>
              <div className="vb-subtle rounded-xl p-3 font-mono text-sm font-bold text-amber-300 text-center tracking-widest break-all">
                {adminState?.recoveryKeyPreview || 'Loading...'}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    adminState?.recoveryKeyPreview &&
                    void handleCopyText(adminState.recoveryKeyPreview)
                  }
                  className="flex-1 min-h-[44px] rounded-xl vb-subtle hover:border-teal-400 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedKey ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  {copiedKey ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadKey}
                  className="flex-1 min-h-[44px] rounded-xl vb-subtle hover:border-teal-400 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download (.txt)
                </button>
                <button
                  type="button"
                  onClick={() => void handleRegenerateKey()}
                  className="w-full min-h-[44px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Regenerate Recovery Key
                </button>
              </div>
            </section>

            <form
              onSubmit={(e) => void handleChangeAdminPass(e)}
              className="vb-card rounded-2xl p-4 space-y-3"
            >
              <h2 className="text-base font-extrabold">Change Admin Password</h2>
              <input
                type="password"
                required
                value={curAdminPass}
                onChange={(e) => setCurAdminPass(e.target.value)}
                placeholder="Current password"
                className="w-full min-h-[46px] rounded-xl vb-subtle px-3.5 text-xs outline-none focus:border-indigo-400"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newAdminPass}
                onChange={(e) => setNewAdminPass(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="w-full min-h-[46px] rounded-xl vb-subtle px-3.5 text-xs outline-none focus:border-indigo-400"
              />
              {newAdminPass && (
                <div className="text-[11px] vb-text-muted">
                  Strength: <strong>{adminPassStrength.label}</strong>
                </div>
              )}
              <input
                type="password"
                required
                value={confirmAdminPass}
                onChange={(e) => setConfirmAdminPass(e.target.value)}
                placeholder="Confirm new password"
                className="w-full min-h-[46px] rounded-xl vb-subtle px-3.5 text-xs outline-none focus:border-indigo-400"
              />
              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-extrabold text-xs cursor-pointer"
              >
                Update Admin Password
              </button>
            </form>
          </div>
        )}

        {/* ---- SYSTEM & DATA TAB ---- */}
        {tab === 'system' && (
          <section className="vb-card rounded-2xl p-4 space-y-4">
            <h2 className="text-base font-extrabold">System Backup, Restore &amp; Data Controls</h2>
            <p className="text-xs vb-text-muted leading-relaxed">
              Export or restore all users, password reset queues, and app settings with strict
              schema validation. Corrupted JSON files are rejected safely without overwriting data.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleExportBulk}
                className="min-h-[48px] px-4 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Export Bulk JSON
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="min-h-[48px] px-4 rounded-xl vb-subtle hover:border-teal-400 font-bold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-teal-400" />
                Restore JSON Backup
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportBulk(e)}
                className="hidden"
              />
            </div>
          </section>
        )}
      </main>

      {/* Temp Password Modal */}
      {tempPassModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
        >
          <div className="vb-card max-w-md w-full rounded-3xl p-5 space-y-4 border border-amber-400/50">
            <h3 className="text-lg font-extrabold">Temporary Password Issued</h3>
            <p className="text-xs vb-text-secondary">
              Share this temporary password securely with <strong>{tempPassModal.email}</strong>.
              Any pending reset request for this email has been marked resolved.
            </p>
            <div className="vb-subtle rounded-xl p-3 font-mono text-base font-bold text-amber-300 text-center">
              {tempPassModal.tempPassword}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleCopyText(tempPassModal.tempPassword)}
                className="flex-1 min-h-[46px] rounded-xl bg-teal-500 text-slate-950 font-extrabold text-xs cursor-pointer"
              >
                Copy Password
              </button>
              <button
                type="button"
                onClick={() => setTempPassModal(null)}
                className="flex-1 min-h-[46px] rounded-xl vb-subtle font-bold text-xs cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Usage Summary Modal */}
      {usageUser && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
        >
          <div className="vb-card max-w-md w-full rounded-3xl p-5 space-y-3">
            <h3 className="text-lg font-extrabold">{usageUser.fullName} — Usage</h3>
            <div className="text-xs space-y-1.5 vb-text-secondary">
              <p>Email: {usageUser.email}</p>
              <p>Type: {usageUser.role}</p>
              <p>Preferred Accent: {usageUser.preferredAccent}</p>
              <p>Voice Profile Status: {usageUser.voiceProfileStatus}</p>
              <p>Total Translations: {usageUser.translationCount || 0}</p>
              <p>Created: {new Date(usageUser.createdAt).toLocaleString()}</p>
              <p>Last Active: {new Date(usageUser.lastActiveAt).toLocaleString()}</p>
            </div>
            <button
              type="button"
              onClick={() => setUsageUser(null)}
              className="w-full min-h-[44px] rounded-xl bg-teal-500 text-slate-950 font-extrabold text-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteUserTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
        >
          <div className="vb-card max-w-md w-full rounded-3xl p-5 space-y-4 border border-rose-500/40">
            <h3 className="text-lg font-extrabold text-rose-300">Delete User?</h3>
            <p className="text-xs vb-text-secondary">
              Permanently remove <strong>{deleteUserTarget.email}</strong> from the local user
              directory? This cannot be undone.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs cursor-pointer"
              >
                Delete User
              </button>
              <button
                type="button"
                onClick={() => setDeleteUserTarget(null)}
                className="flex-1 min-h-[46px] rounded-xl vb-subtle font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <AppDisclaimer hideAdminLink />
    </div>
  );
};
