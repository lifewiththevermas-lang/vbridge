import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { AppDisclaimer } from './AppDisclaimer';

const ADMIN_ACCESS_CODE_KEY = 'vbridge_admin_access_code_v1';
const ACCESS_UNLOCKED_KEY = 'vbridge_access_unlocked_v1';

export function getEnvAccessCode(): string {
  const raw = (import.meta.env as Record<string, string | undefined>).VITE_ACCESS_CODE;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function getAdminAccessCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(ADMIN_ACCESS_CODE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function setAdminAccessCode(code: string): void {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = code.trim();
    if (!cleaned) {
      window.localStorage.removeItem(ADMIN_ACCESS_CODE_KEY);
      window.localStorage.removeItem(ACCESS_UNLOCKED_KEY);
    } else {
      window.localStorage.setItem(ADMIN_ACCESS_CODE_KEY, cleaned);
      // Admin setting the code stays unlocked on their own device
      window.localStorage.setItem(ACCESS_UNLOCKED_KEY, cleaned);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getActiveAccessCode(): string {
  return getEnvAccessCode() || getAdminAccessCode();
}

export function isAccessCodeUnlocked(): boolean {
  const expected = getActiveAccessCode();
  if (!expected) return true;
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(ACCESS_UNLOCKED_KEY) === expected;
  } catch {
    return false;
  }
}

export function verifyAndUnlockAccessCode(attempt: string): boolean {
  const expected = getActiveAccessCode();
  if (!expected) return true;
  if (attempt.trim() !== expected) return false;
  try {
    window.localStorage.setItem(ACCESS_UNLOCKED_KEY, expected);
  } catch {
    // ignore
  }
  return true;
}

interface AccessCodeGateProps {
  onUnlocked: () => void;
  onOpenAdmin: () => void;
}

export const AccessCodeGate: React.FC<AccessCodeGateProps> = ({
  onUnlocked,
  onOpenAdmin,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyAndUnlockAccessCode(code)) {
      setError(null);
      onUnlocked();
    } else {
      setError('Invalid invite code. Please check with the host.');
    }
  };

  return (
    <div className="min-h-[100dvh] vb-canvas flex flex-col justify-between">
      <main className="flex-1 w-full max-w-sm mx-auto px-4 py-8 flex flex-col justify-center gap-5">
        <div className="text-center space-y-2">
          <img
            src="/icon.svg"
            alt="VBridge logo"
            className="w-14 h-14 mx-auto rounded-2xl shadow-lg"
          />
          <h1 className="text-2xl font-extrabold tracking-tight">VBridge</h1>
          <p className="text-xs vb-text-secondary">Real-Time Voice Bridge — Invite Access</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="vb-card rounded-3xl p-5 shadow-2xl space-y-4 border border-teal-500/30"
        >
          <div className="flex items-center gap-2 text-teal-400 text-xs font-extrabold uppercase tracking-wider">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Enter Invite / Access Code</span>
          </div>
          <p className="text-xs vb-text-muted leading-relaxed">
            Enter your one-time invite code to unlock VBridge on this device. You won&rsquo;t need
            to enter it again.
          </p>

          <div className="relative">
            <KeyRound className="w-4 h-4 vb-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError(null);
              }}
              placeholder="Invite passcode…"
              aria-label="Invite access code"
              autoComplete="off"
              className="w-full h-11 rounded-xl vb-subtle pl-9 pr-3 text-base sm:text-sm outline-none focus:border-teal-500"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-rose-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!code.trim()}
            className="w-full h-11 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Unlock VBridge</span>
          </button>
        </form>
      </main>

      <div className="px-4 pb-3">
        <AppDisclaimer onOpenAdmin={onOpenAdmin} />
      </div>
    </div>
  );
};
