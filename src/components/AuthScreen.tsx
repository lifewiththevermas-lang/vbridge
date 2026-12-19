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
import { AppDisclaimer } from './AppDisclaimer';

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
  onOpenAdmin: () => void;
  defaultAccent: EnglishAccent;
}

type AuthTab = 'signin' | 'signup' | 'forgot';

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
}) => {
  const [tab, setTab] = useState<AuthTab>('signin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockoutSec, setLockoutSec] = useState<number>(() =>
    authService.getUserLockoutRemainingSec()
  );

  // Sign In state
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [showSignInPass, setShowSignInPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Create Account state
  const [fullName, setFullName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showSignUpPass, setShowSignUpPass] = useState(false);
  const [preferredAccent, setPreferredAccent] = useState<EnglishAccent>(defaultAccent);
  const [voiceProfileOptIn, setVoiceProfileOptIn] = useState(false);
  const [acceptedDisclaimer, setAcceptedDisclaimer] = useState(false);

  // Forgot Password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotDone, setForgotDone] = useState(false);

  const strength = evaluatePasswordStrength(signUpPassword);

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
    setForgotDone(false);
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
      await resetRequestService.createRequest(email);
      setForgotDone(true);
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
    <div className="min-h-screen vb-canvas flex flex-col justify-between">
      <main className="flex-1 w-full max-w-md mx-auto px-4 pt-8 pb-4 flex flex-col justify-center gap-5">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <img
            src="/icon.svg"
            alt="VBridge logo"
            className="w-16 h-16 mx-auto rounded-2xl shadow-lg"
          />
          <h1 className="text-3xl font-extrabold tracking-tight">VBridge</h1>
          <p className="text-sm vb-text-secondary">
            Real-Time Voice Bridge — EN ↔ ES-MX
          </p>
        </div>

        {/* Auth Card */}
        <section className="vb-card rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5">
          {tab !== 'forgot' && (
            <div
              role="tablist"
              aria-label="Account options"
              className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl vb-subtle"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signin'}
                onClick={() => switchTab('signin')}
                className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  tab === 'signin'
                    ? 'bg-teal-500 text-slate-950 shadow-sm'
                    : 'vb-text-secondary hover:text-teal-300'
                }`}
              >
                <LogIn className="w-4 h-4" />
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signup'}
                onClick={() => switchTab('signup')}
                className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  tab === 'signup'
                    ? 'bg-teal-500 text-slate-950 shadow-sm'
                    : 'vb-text-secondary hover:text-teal-300'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                Create Account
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
            <form onSubmit={(e) => void handleSignIn(e)} className="space-y-4">
              {lockoutSec > 0 && (
                <div className="rounded-xl border border-amber-500/45 bg-amber-500/12 p-3 text-xs text-amber-200 font-semibold">
                  Sign-in temporarily locked due to 5 failed attempts. Please wait{' '}
                  <strong>{lockoutSec}s</strong>.
                </div>
              )}

              <div>
                <label
                  htmlFor="signin-email"
                  className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1.5"
                >
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 vb-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signin-email"
                    type="email"
                    required
                    value={signInEmail}
                    onChange={(e) => setSignInEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="w-full min-h-[48px] rounded-xl vb-subtle pl-10 pr-3.5 text-sm outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signin-password"
                  className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 vb-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signin-password"
                    type={showSignInPass ? 'text' : 'password'}
                    required
                    value={signInPassword}
                    onChange={(e) => setSignInPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="w-full min-h-[48px] rounded-xl vb-subtle pl-10 pr-12 text-sm outline-none focus:border-teal-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignInPass((s) => !s)}
                    aria-label={showSignInPass ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg vb-text-muted cursor-pointer"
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
                className="w-full min-h-[50px] rounded-2xl bg-teal-500 hover:bg-teal-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-lg transition cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {lockoutSec > 0 ? `Locked (${lockoutSec}s)` : busy ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {/* ---- CREATE ACCOUNT FORM ---- */}
          {tab === 'signup' && (
            <form onSubmit={(e) => void handleSignUp(e)} className="space-y-3.5">
              <div>
                <label
                  htmlFor="signup-name"
                  className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1"
                >
                  Full Name
                </label>
                <input
                  id="signup-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full min-h-[46px] rounded-xl vb-subtle px-3.5 text-sm outline-none focus:border-teal-500"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-email"
                  className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1"
                >
                  Email
                </label>
                <input
                  id="signup-email"
                  type="email"
                  required
                  value={signUpEmail}
                  onChange={(e) => setSignUpEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="w-full min-h-[46px] rounded-xl vb-subtle px-3.5 text-sm outline-none focus:border-teal-500"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1"
                >
                  Password (min 8 characters)
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    type={showSignUpPass ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={signUpPassword}
                    onChange={(e) => setSignUpPassword(e.target.value)}
                    placeholder="Create a strong password"
                    autoComplete="new-password"
                    className="w-full min-h-[46px] rounded-xl vb-subtle pl-3.5 pr-11 text-sm outline-none focus:border-teal-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignUpPass((s) => !s)}
                    aria-label={showSignUpPass ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg vb-text-muted cursor-pointer"
                  >
                    {showSignUpPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {signUpPassword.length > 0 && (
                  <div className="mt-1.5 space-y-1">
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
              </div>

              <div>
                <label
                  htmlFor="signup-confirm"
                  className="block text-xs font-bold uppercase tracking-wider vb-text-muted mb-1"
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
                  className="w-full min-h-[46px] rounded-xl vb-subtle px-3.5 text-sm outline-none focus:border-teal-500"
                />
              </div>

              <CustomDropdown<EnglishAccent>
                label="Preferred English Accent"
                value={preferredAccent}
                options={ACCENT_OPTIONS}
                onChange={setPreferredAccent}
                compact
              />

              <label className="flex items-start gap-2.5 text-xs vb-text-secondary cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={voiceProfileOptIn}
                  onChange={(e) => setVoiceProfileOptIn(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-teal-500 shrink-0"
                />
                <span>Set up my 10-second Voice Profile later in Settings (optional)</span>
              </label>

              <label className="flex items-start gap-2.5 text-xs vb-text-secondary cursor-pointer select-none rounded-xl vb-subtle p-3 border border-slate-700/70">
                <input
                  type="checkbox"
                  checked={acceptedDisclaimer}
                  onChange={(e) => setAcceptedDisclaimer(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-teal-500 shrink-0"
                />
                <span>
                  I agree to the Terms &amp; acknowledge that VBridge provides AI-assisted
                  translation for everyday communication and is not a certified medical, legal, or
                  emergency interpreter.
                </span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[50px] rounded-2xl bg-teal-500 hover:bg-teal-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-lg transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                {busy ? 'Creating Account...' : 'Create Account'}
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
                  Enter your registered email to notify the Master Admin for a temporary password.
                </p>
              </div>

              {forgotDone ? (
                <div className="rounded-2xl border border-emerald-500/45 bg-emerald-500/12 p-4 space-y-2 text-xs text-emerald-200">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    Request Logged
                  </div>
                  <p className="leading-relaxed">
                    Your reset request has been logged for the Master Admin. Please contact your
                    administrator to receive a temporary password.
                  </p>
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
                      placeholder="you@example.com"
                      className="w-full min-h-[48px] rounded-xl vb-subtle px-3.5 text-sm outline-none focus:border-teal-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[50px] rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-lg transition cursor-pointer"
                  >
                    {busy ? 'Submitting...' : 'Request Password Reset'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* ---- SINGLE CLEAN GUEST BUTTON ---- */}
          {tab !== 'forgot' && (
            <div className="border-t border-slate-700/60 pt-4">
              <button
                type="button"
                onClick={handleGuest}
                className="w-full min-h-[48px] rounded-2xl vb-subtle hover:border-teal-400 font-bold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <UserCheck className="w-4 h-4 text-teal-400" />
                Continue as Guest
              </button>
            </div>
          )}
        </section>
      </main>

      <AppDisclaimer onOpenAdmin={onOpenAdmin} />
    </div>
  );
};
