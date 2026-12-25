import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { EnglishAccent } from '../types';
import { ENGLISH_ACCENT_OPTIONS } from '../data/accents';
import {
  AuthUser,
  authService,
  evaluatePasswordStrength,
  isValidEmail,
} from '../services/authService';
import { resetRequestService } from '../services/resetRequestService';
import { CustomDropdown, DropdownOption } from './CustomDropdown';
import { SumSanBadge } from './SumSanBadge';
import { useLanguage } from '../contexts/LanguageContext';
import { isSupabaseConfigured } from '../lib/supabase';

const RFC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const EMAIL_DOMAIN_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotamil.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outloo.com': 'outlook.com',
  'iclod.com': 'icloud.com',
};

interface LiveEmailCheck {
  trimmed: string;
  valid: boolean;
  suggestedDomain: string | null;
  suggestedEmail: string | null;
}

function analyzeEmail(raw: string): LiveEmailCheck {
  const trimmed = raw.trim();
  const valid = RFC_EMAIL_REGEX.test(trimmed);
  let suggestedDomain: string | null = null;
  let suggestedEmail: string | null = null;
  const atIdx = trimmed.indexOf('@');
  if (atIdx > 0) {
    const localPart = trimmed.slice(0, atIdx);
    const domainPart = trimmed.slice(atIdx + 1).toLowerCase();
    const fix = EMAIL_DOMAIN_TYPOS[domainPart];
    if (fix) {
      suggestedDomain = fix;
      suggestedEmail = `${localPart}@${fix}`;
    }
  }
  return { trimmed, valid, suggestedDomain, suggestedEmail };
}

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
  onOpenAdmin: () => void;
  defaultAccent: EnglishAccent;
  initialResetToken?: string | null;
  isSupabaseRecovery?: boolean;
  onResetComplete?: () => void;
}

type AuthTab = 'signin' | 'signup' | 'forgot' | 'reset_confirm';

const ACCENT_OPTIONS: DropdownOption<EnglishAccent>[] = ENGLISH_ACCENT_OPTIONS.map((o) => ({
  value: o.value,
  label: o.label,
  badge: o.badge,
  description: o.description,
}));

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  onOpenAdmin,
  defaultAccent,
  initialResetToken = null,
  isSupabaseRecovery = false,
  onResetComplete,
}) => {
  const { t } = useLanguage();
  const [tab, setTab] = useState<AuthTab>(() =>
    initialResetToken || isSupabaseRecovery ? 'reset_confirm' : 'signin'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockoutSec, setLockoutSec] = useState<number>(() =>
    authService.getUserLockoutRemainingSec()
  );

  // Sign In state
  const [signInEmail, setSignInEmail] = useState('');
  const [signInEmailTouched, setSignInEmailTouched] = useState(false);
  const [signInEmailDebounced, setSignInEmailDebounced] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [showSignInPass, setShowSignInPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Create Account state
  const [fullName, setFullName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpEmailTouched, setSignUpEmailTouched] = useState(false);
  const [signUpEmailDebounced, setSignUpEmailDebounced] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showSignUpPass, setShowSignUpPass] = useState(false);
  const [preferredAccent, setPreferredAccent] = useState<EnglishAccent>(defaultAccent);
  const [voiceProfileOptIn, setVoiceProfileOptIn] = useState(false);
  const [acceptedDisclaimer, setAcceptedDisclaimer] = useState(false);

  // Forgot Password & Automated Reset state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotDone, setForgotDone] = useState<{
    mode: 'auto_email' | 'admin_fallback';
    message: string;
  } | null>(null);
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');
  const [showResetPass, setShowResetPass] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);

  const strength = evaluatePasswordStrength(signUpPassword);
  const resetStrength = evaluatePasswordStrength(resetNewPass);
  const signInEmailCheck = analyzeEmail(signInEmail);
  const signUpEmailCheck = analyzeEmail(signUpEmail);

  // Debounce live email error display so we don't yell on the very first character
  useEffect(() => {
    const timer = setTimeout(() => setSignInEmailDebounced(signInEmail), 350);
    return () => clearTimeout(timer);
  }, [signInEmail]);

  useEffect(() => {
    const timer = setTimeout(() => setSignUpEmailDebounced(signUpEmail), 350);
    return () => clearTimeout(timer);
  }, [signUpEmail]);

  const showSignInEmailError =
    signInEmailCheck.trimmed.length > 0 &&
    !signInEmailCheck.valid &&
    (signInEmailTouched ||
      (signInEmailDebounced === signInEmail && signInEmailCheck.trimmed.length >= 4));

  const showSignUpEmailError =
    signUpEmailCheck.trimmed.length > 0 &&
    !signUpEmailCheck.valid &&
    (signUpEmailTouched ||
      (signUpEmailDebounced === signUpEmail && signUpEmailCheck.trimmed.length >= 4));

  // Live countdown while locked out
  useEffect(() => {
    if (lockoutSec <= 0) return;
    const timer = setInterval(() => {
      setLockoutSec(authService.getUserLockoutRemainingSec());
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSec]);

  const switchTab = (next: AuthTab) => {
    setError(null);
    setForgotDone(null);
    setTab(next);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || lockoutSec > 0) return;
    setError(null);
    setBusy(true);
    try {
      const res = await authService.signIn({
        email: signInEmail,
        password: signInPassword,
        rememberMe,
      });
      if (!res.ok) {
        setError(res.error);
        if (res.lockedForSec) setLockoutSec(res.lockedForSec);
        return;
      }
      onAuthenticated(res.user);
    } finally {
      setBusy(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await authService.registerUser({
        fullName,
        email: signUpEmail,
        password: signUpPassword,
        confirmPassword,
        preferredAccent,
        voiceProfileOptIn,
        acceptedDisclaimer,
        rememberMe: true,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onAuthenticated(res.user);
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const email = forgotEmail.trim().toLowerCase();
    if (!isValidEmail(email)) {
      setError('Please enter a valid registered email address.');
      return;
    }
    setBusy(true);
    try {
      // 1. Primary path: Supabase Auth automated password reset email
      if (isSupabaseConfigured) {
        const sbRes = await authService.requestSupabasePasswordReset(email);
        if (!sbRes.ok) {
          setError(sbRes.error);
          return;
        }
        await resetRequestService.createRequest(email, 'auto_email');
        setForgotDone({
          mode: 'auto_email',
          message:
            'If an account exists for that email, a single-use reset link has been sent (expires in 15 minutes).',
        });
        return;
      }

      // 2. Fallback path: /api/request-reset (Resend) or Admin queue
      const resp = await fetch('/api/request-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      if (resp.status === 429 || resp.status === 400 || resp.status === 502) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        setError(errData.error || 'Could not send reset email right now. Please try again.');
        return;
      }

      if (resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          sent?: boolean;
          mode?: 'email_sent' | 'admin_fallback';
          reason?: string;
          message?: string;
        };
        if (data.mode === 'email_sent' || data.sent) {
          await resetRequestService.createRequest(email, 'auto_email');
          setForgotDone({
            mode: 'auto_email',
            message:
              data.message ||
              'If an account exists for that email, a single-use reset link has been sent (expires in 15 minutes).',
          });
          return;
        }
        // Only fall back to Master Admin queue when RESEND_API_KEY is genuinely missing
        await resetRequestService.createRequest(email, 'admin_fallback');
        setForgotDone({
          mode: 'admin_fallback',
          message:
            data.message ||
            'Your reset request has been logged for the Master Admin. Please contact your administrator to receive a temporary password.',
        });
        return;
      }

      // Local static preview fallback
      await resetRequestService.createRequest(email, 'admin_fallback');
      setForgotDone({
        mode: 'admin_fallback',
        message:
          'Your reset request has been logged for the Master Admin. Please contact your administrator to receive a temporary password.',
      });
    } catch {
      await resetRequestService.createRequest(email, 'admin_fallback');
      setForgotDone({
        mode: 'admin_fallback',
        message:
          'Your reset request has been logged for the Master Admin. Please contact your administrator to receive a temporary password.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isSupabaseRecovery && !initialResetToken) {
      setError('Reset link is missing or invalid.');
      return;
    }
    if (resetNewPass.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (resetNewPass !== resetConfirmPass) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      // 1. Supabase Auth recovery session flow
      if (isSupabaseRecovery && isSupabaseConfigured) {
        const sbRes = await authService.updateSupabasePassword(resetNewPass);
        if (!sbRes.ok) {
          setError(sbRes.error);
          return;
        }
        if (sbRes.email) {
          resetRequestService.markAutoResetCompleted(sbRes.email);
          setSignInEmail(sbRes.email);
        }
        setResetNewPass('');
        setResetConfirmPass('');
        setResetSuccess(true);
        onResetComplete?.();
        return;
      }

      // 2. Custom /api/confirm-reset token flow
      const resp = await fetch('/api/confirm-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: initialResetToken,
          newPassword: resetNewPass,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        email?: string;
        tokenHash?: string;
        error?: string;
      };

      if (!resp.ok || !data.ok || !data.email) {
        setError(data.error || 'This reset link is invalid, expired, or has already been used.');
        return;
      }

      if (data.tokenHash && resetRequestService.isTokenHashUsed(data.tokenHash)) {
        setError('This reset link has already been used. Please request a new one.');
        return;
      }

      const localRes = await authService.completeAutomatedPasswordReset(
        data.email,
        resetNewPass
      );
      if (!localRes.ok) {
        setError(localRes.error);
        return;
      }

      if (data.tokenHash) {
        resetRequestService.markTokenHashUsed(data.tokenHash);
      }
      resetRequestService.markAutoResetCompleted(data.email);
      setSignInEmail(data.email);
      setResetNewPass('');
      setResetConfirmPass('');
      setResetSuccess(true);
      onResetComplete?.();
    } catch {
      setError('Could not verify reset link right now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = () => {
    const { user } = authService.continueAsGuest(defaultAccent);
    onAuthenticated(user);
  };

  const strengthColors = [
    'bg-rose-500',
    'bg-rose-400',
    'bg-amber-400',
    'bg-teal-400',
    'bg-emerald-400',
  ];

  return (
    <div
      className="h-[100dvh] max-h-[100dvh] overflow-hidden vb-canvas flex flex-col justify-center items-center px-4 py-5"
      style={{
        paddingTop: 'max(1.25rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* Single Vertically Centered Column: Brand Header + Auth Card + Disclaimer Footer */}
      <main
        className={`w-full max-w-md max-h-full flex flex-col items-center justify-center transition-all duration-200 ${
          tab === 'signup' ? 'gap-3.5 sm:gap-4' : 'gap-7 sm:gap-8'
        }`}
      >
        {/* 1. Compact Brand Header with Soft Radial Teal/Gold Ambient Glow */}
        <div className="shrink-0 text-center space-y-2">
          <div className="relative inline-flex items-center justify-center gap-2.5">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -left-3 -top-3 w-16 h-16 rounded-full bg-gradient-to-tr from-teal-500/30 via-teal-400/10 to-amber-400/30 blur-xl"
            />
            <img
              src="/icon.svg"
              alt="VBridge logo"
              className="relative w-10 h-10 rounded-xl shadow-md shrink-0"
            />
            <div className="relative text-left">
              <h1 className="text-xl font-extrabold tracking-tight leading-none">VBridge</h1>
              <p className="text-[11px] vb-text-secondary leading-tight mt-0.5">
                Real-Time Voice Bridge — EN ↔ ES-MX
              </p>
            </div>
          </div>
          <p className="text-[11px] font-semibold tracking-wide text-teal-300/85">
            Tú / Usted • Exact Prices • Zero Ads
          </p>
        </div>

        {/* 2. Auth Card */}
        <section className="w-full min-h-0 vb-card rounded-2xl p-4 shadow-2xl space-y-3 overflow-y-auto transition-all duration-200">
          {!isSupabaseConfigured && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200 font-medium text-center"
            >
              Local device mode — cloud auth activates when Supabase env vars are set.
            </div>
          )}

          {tab !== 'forgot' && tab !== 'reset_confirm' && (
            <div
              role="tablist"
              aria-label="Account options"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl vb-subtle"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signin'}
                onClick={() => switchTab('signin')}
                className={`h-9 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                  tab === 'signin'
                    ? 'bg-teal-500 text-slate-950 shadow-sm'
                    : 'vb-text-secondary hover:text-teal-300'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                {t.auth.signIn}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signup'}
                onClick={() => switchTab('signup')}
                className={`h-9 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                  tab === 'signup'
                    ? 'bg-teal-500 text-slate-950 shadow-sm'
                    : 'vb-text-secondary hover:text-teal-300'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                {t.auth.createAccount}
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/45 bg-rose-500/12 p-3 text-xs text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* ---- SIGN IN FORM ---- */}
          {tab === 'signin' && (
            <form onSubmit={(e) => void handleSignIn(e)} className="space-y-3">
              {lockoutSec > 0 && (
                <div className="rounded-xl border border-amber-500/45 bg-amber-500/12 p-2.5 text-xs text-amber-200 font-semibold">
                  Sign-in temporarily locked due to 5 failed attempts. Please wait{' '}
                  <strong>{lockoutSec}s</strong>.
                </div>
              )}

              <div>
                <label
                  htmlFor="signin-email"
                  className="block text-[11px] font-bold uppercase tracking-wider vb-text-muted mb-1"
                >
                  {t.auth.email}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 vb-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signin-email"
                    name="email"
                    type="email"
                    required
                    value={signInEmail}
                    onChange={(e) => setSignInEmail(e.target.value)}
                    onBlur={() => {
                      setSignInEmail((v) => v.trim());
                      setSignInEmailTouched(true);
                    }}
                    placeholder={t.auth.emailPlaceholder}
                    autoComplete="email"
                    aria-invalid={showSignInEmailError}
                    className={`w-full h-11 rounded-xl vb-subtle pl-9 pr-9 text-base sm:text-sm outline-none border transition-[border-color,box-shadow] duration-150 focus:ring-2 focus:ring-teal-500/25 ${
                      showSignInEmailError
                        ? 'border-rose-500/70 focus:border-rose-400 focus:ring-rose-500/25'
                        : signInEmailCheck.valid
                          ? 'border-emerald-500/50 focus:border-teal-500'
                          : 'border-transparent focus:border-teal-500'
                    }`}
                  />
                  {signInEmailCheck.valid && (
                    <CheckCircle2
                      aria-label="Valid email"
                      className="w-4 h-4 text-emerald-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                  )}
                </div>
                {showSignInEmailError && (
                  <p role="alert" className="mt-1 text-xs text-rose-400 font-medium">
                    {t.auth.invalidEmail}
                  </p>
                )}
                {signInEmailCheck.suggestedDomain && signInEmailCheck.suggestedEmail && (
                  <button
                    type="button"
                    onClick={() => setSignInEmail(signInEmailCheck.suggestedEmail!)}
                    className="mt-1 text-xs font-semibold text-amber-300 hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    {t.auth.didYouMean}{' '}
                    <strong className="underline">{signInEmailCheck.suggestedDomain}</strong>?
                  </button>
                )}
              </div>

              <div>
                <label
                  htmlFor="signin-password"
                  className="block text-[11px] font-bold uppercase tracking-wider vb-text-muted mb-1"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 vb-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signin-password"
                    name="password"
                    type={showSignInPass ? 'text' : 'password'}
                    required
                    value={signInPassword}
                    onChange={(e) => setSignInPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="w-full h-11 rounded-xl vb-subtle pl-9 pr-11 text-base sm:text-sm outline-none border border-transparent transition-[border-color,box-shadow] duration-150 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignInPass((s) => !s)}
                    aria-label={showSignInPass ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-lg vb-text-muted cursor-pointer"
                  >
                    {showSignInPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 accent-teal-500 rounded"
                  />
                  <span className="vb-text-secondary font-medium">Remember me</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(signInEmail);
                    switchTab('forgot');
                  }}
                  className="text-teal-400 hover:underline font-semibold cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>

              <button
                type="submit"
                disabled={busy || lockoutSec > 0}
                className="w-full h-11 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-md transition-all duration-150 active:scale-[0.98] cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {lockoutSec > 0 ? `Locked (${lockoutSec}s)` : busy ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {/* ---- CREATE ACCOUNT FORM ---- */}
          {tab === 'signup' && (
            <form onSubmit={(e) => void handleSignUp(e)} className="space-y-2.5">
              <div>
                <label
                  htmlFor="signup-name"
                  className="block text-[11px] font-bold uppercase tracking-wider vb-text-muted mb-1"
                >
                  {t.auth.fullName}
                </label>
                <input
                  id="signup-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t.auth.fullNamePlaceholder}
                  autoComplete="name"
                  className="w-full h-11 rounded-xl vb-subtle px-3.5 text-base sm:text-sm outline-none border border-transparent transition-[border-color,box-shadow] duration-150 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/25"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-email"
                  className="block text-[11px] font-bold uppercase tracking-wider vb-text-muted mb-1"
                >
                  {t.auth.email}
                </label>
                <div className="relative">
                  <input
                    id="signup-email"
                    type="email"
                    required
                    value={signUpEmail}
                    onChange={(e) => setSignUpEmail(e.target.value)}
                    onBlur={() => {
                      setSignUpEmail((v) => v.trim());
                      setSignUpEmailTouched(true);
                    }}
                    placeholder={t.auth.emailPlaceholder}
                    autoComplete="email"
                    aria-invalid={showSignUpEmailError}
                    className={`w-full h-11 rounded-xl vb-subtle pl-3.5 pr-10 text-base sm:text-sm outline-none border transition-[border-color,box-shadow] duration-150 focus:ring-2 focus:ring-teal-500/25 ${
                      showSignUpEmailError
                        ? 'border-rose-500/70 focus:border-rose-400 focus:ring-rose-500/25'
                        : signUpEmailCheck.valid
                          ? 'border-emerald-500/50 focus:border-teal-500'
                          : 'border-transparent focus:border-teal-500'
                    }`}
                  />
                  {signUpEmailCheck.valid && (
                    <CheckCircle2
                      aria-label="Valid email"
                      className="w-4 h-4 text-emerald-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                  )}
                </div>
                {showSignUpEmailError && (
                  <p role="alert" className="mt-1 text-xs text-rose-400 font-medium">
                    {t.auth.invalidEmail}
                  </p>
                )}
                {signUpEmailCheck.suggestedDomain && signUpEmailCheck.suggestedEmail && (
                  <button
                    type="button"
                    onClick={() => setSignUpEmail(signUpEmailCheck.suggestedEmail!)}
                    className="mt-1 text-xs font-semibold text-amber-300 hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    {t.auth.didYouMean}{' '}
                    <strong className="underline">{signUpEmailCheck.suggestedDomain}</strong>?
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="signup-password"
                    className="block text-[11px] font-bold uppercase tracking-wider vb-text-muted mb-1"
                  >
                    Password (min 8)
                  </label>
                  <div className="relative">
                    <input
                      id="signup-password"
                      type={showSignUpPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={signUpPassword}
                      onChange={(e) => setSignUpPassword(e.target.value)}
                      placeholder="Strong password"
                      autoComplete="new-password"
                      className="w-full h-11 rounded-xl vb-subtle pl-3.5 pr-10 text-base sm:text-sm outline-none border border-transparent transition-[border-color,box-shadow] duration-150 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/25"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSignUpPass((s) => !s)}
                      aria-label={showSignUpPass ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-lg vb-text-muted cursor-pointer"
                    >
                      {showSignUpPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="signup-confirm"
                    className="block text-[11px] font-bold uppercase tracking-wider vb-text-muted mb-1"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="signup-confirm"
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    className="w-full h-11 rounded-xl vb-subtle px-3.5 text-base sm:text-sm outline-none border border-transparent transition-[border-color,box-shadow] duration-150 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/25"
                  />
                </div>
              </div>

              {signUpPassword.length > 0 && (
                <div className="space-y-1">
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((idx) => (
                      <span
                        key={idx}
                        className={`h-1.5 rounded-full transition ${
                          idx <= strength.score
                            ? strengthColors[strength.score]
                            : 'bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="text-[11px] vb-text-muted">
                    Strength: <strong className="vb-text-secondary">{strength.label}</strong>
                  </div>
                </div>
              )}

              <CustomDropdown<EnglishAccent>
                label="Preferred English Accent"
                value={preferredAccent}
                options={ACCENT_OPTIONS}
                onChange={setPreferredAccent}
                compact
              />

              <div className="space-y-1.5 pt-0.5">
                <label className="flex items-start gap-2.5 text-left text-xs leading-snug px-3 py-1.5 rounded-xl border border-transparent vb-text-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={voiceProfileOptIn}
                    onChange={(e) => setVoiceProfileOptIn(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-teal-500 shrink-0 rounded"
                  />
                  <span className="leading-snug">{t.auth.voiceProfileOptIn}</span>
                </label>

                <label className="flex items-start gap-2.5 text-left text-xs leading-snug px-3 py-2 rounded-xl vb-subtle border border-slate-700/70 vb-text-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={acceptedDisclaimer}
                    onChange={(e) => setAcceptedDisclaimer(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-teal-500 shrink-0 rounded"
                  />
                  <span className="leading-snug">{t.auth.termsAgree}</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={busy || !signUpEmailCheck.valid || !acceptedDisclaimer}
                className="w-full h-11 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-md transition-all duration-150 active:scale-[0.98] cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                {busy ? t.auth.creatingAccount : t.auth.createAccount}
              </button>
            </form>
          )}

          {/* ---- FORGOT PASSWORD FLOW ---- */}
          {tab === 'forgot' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => switchTab('signin')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-400 hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Sign In
              </button>

              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-amber-400" />
                  <h2 className="text-lg font-extrabold">Reset Password</h2>
                </div>
                <p className="text-xs vb-text-secondary leading-relaxed">
                  Enter your registered email and we&apos;ll send a secure, single-use reset link
                  (expires in 15 minutes).
                </p>
              </div>

              {forgotDone ? (
                <div className="rounded-2xl border border-emerald-500/45 bg-emerald-500/12 p-4 space-y-2 text-xs text-emerald-200">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    {forgotDone.mode === 'auto_email' ? 'Check Your Email' : 'Request Logged'}
                  </div>
                  <p className="leading-relaxed">{forgotDone.message}</p>
                </div>
              ) : (
                <form onSubmit={(e) => void handleForgotSubmit(e)} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="forgot-email"
                      className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1.5"
                    >
                      Registered Email
                    </label>
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      onBlur={() => setForgotEmail((v) => v.trim())}
                      placeholder="you@example.com"
                      className="w-full min-h-[48px] rounded-xl vb-subtle px-3.5 text-base sm:text-sm outline-none focus:border-teal-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[50px] rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-lg transition cursor-pointer"
                  >
                    {busy ? 'Sending...' : 'Send Reset Link'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* ---- SET NEW PASSWORD (?resetToken=...) ---- */}
          {tab === 'reset_confirm' && (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-teal-400" />
                  <h2 className="text-lg font-extrabold">Set New Password</h2>
                </div>
                <p className="text-xs vb-text-secondary leading-relaxed">
                  Choose a strong new password for your VBridge account.
                </p>
              </div>

              {resetSuccess ? (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-emerald-500/45 bg-emerald-500/12 p-4 space-y-2 text-xs text-emerald-200">
                    <div className="flex items-center gap-2 font-bold text-sm">
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      Password Updated
                    </div>
                    <p className="leading-relaxed">
                      Your password has been reset cleanly. You can sign in now with your new
                      password.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab('signin')}
                    className="w-full min-h-[50px] rounded-2xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold text-sm cursor-pointer shadow-lg"
                  >
                    Sign In Now
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleConfirmResetSubmit(e)} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="reset-new-password"
                      className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1"
                    >
                      New Password (min 8 characters)
                    </label>
                    <div className="relative">
                      <input
                        id="reset-new-password"
                        type={showResetPass ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={resetNewPass}
                        onChange={(e) => setResetNewPass(e.target.value)}
                        placeholder="Create a strong password"
                        autoComplete="new-password"
                        className="w-full min-h-[46px] rounded-xl vb-subtle pl-3.5 pr-11 text-base sm:text-sm outline-none focus:border-teal-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPass((s) => !s)}
                        aria-label={showResetPass ? 'Hide password' : 'Show password'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg vb-text-muted cursor-pointer"
                      >
                        {showResetPass ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {resetNewPass.length > 0 && (
                      <div className="mt-1.5 space-y-1">
                        <div className="grid grid-cols-4 gap-1">
                          {[1, 2, 3, 4].map((idx) => (
                            <span
                              key={idx}
                              className={`h-1.5 rounded-full transition ${
                                idx <= resetStrength.score
                                  ? strengthColors[resetStrength.score]
                                  : 'bg-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="text-[11px] vb-text-muted">
                          Strength:{' '}
                          <strong className="vb-text-secondary">{resetStrength.label}</strong>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="reset-confirm-password"
                      className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="reset-confirm-password"
                      type={showResetPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={resetConfirmPass}
                      onChange={(e) => setResetConfirmPass(e.target.value)}
                      placeholder="Re-enter new password"
                      autoComplete="new-password"
                      className="w-full min-h-[46px] rounded-xl vb-subtle px-3.5 text-base sm:text-sm outline-none focus:border-teal-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || resetNewPass.length < 8 || resetNewPass !== resetConfirmPass}
                    className="w-full min-h-[50px] rounded-2xl bg-teal-500 hover:bg-teal-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm cursor-pointer shadow-lg"
                  >
                    {busy ? 'Updating Password...' : 'Save New Password'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onResetComplete?.();
                      switchTab('signin');
                    }}
                    className="w-full text-xs font-semibold vb-text-muted hover:text-teal-300 cursor-pointer py-1"
                  >
                    Cancel &amp; return to Sign In
                  </button>
                </form>
              )}
            </div>
          )}

          {/* ---- SINGLE CLEAN GUEST BUTTON ---- */}
          {tab !== 'forgot' && tab !== 'reset_confirm' && (
            <div className="border-t border-slate-700/60 pt-2.5">
              <button
                type="button"
                onClick={handleGuest}
                className="w-full h-10 rounded-xl vb-subtle hover:border-teal-400 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-all duration-150 active:scale-[0.98] cursor-pointer"
              >
                <UserCheck className="w-4 h-4 text-teal-400" />
                {t.auth.continueAsGuest}
              </button>
            </div>
          )}
        </section>

        {/* 3. Balanced Disclaimer + SUM & SAN LAB Footer (paired cleanly below card) */}
        <footer className="shrink-0 w-full flex flex-col items-center gap-1.5 text-center">
          <p className="text-[10px] vb-text-muted leading-snug px-1">
            VBridge provides AI-assisted real-time translation for everyday communication and is not
            a certified medical, legal, or emergency interpreter.
          </p>
          <div className="flex items-center justify-center gap-2">
            <SumSanBadge variant="compact" />
            {(() => {
              try {
                if (window.localStorage.getItem('vbridge_admin_device') === 'true') {
                  return (
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="text-[10px] vb-text-muted hover:text-teal-400 px-1 py-0.5 rounded cursor-pointer"
                      aria-label="Open admin console"
                    >
                      Admin
                    </button>
                  );
                }
              } catch {
                // ignore
              }
              return null;
            })()}
          </div>
        </footer>
      </main>
    </div>
  );
};
