import type { User as SupabaseUser } from '@supabase/supabase-js';
import { EnglishAccent } from '../types';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { resetRequestService } from './resetRequestService';

export type UserRole = 'user' | 'guest';
export type UserStatus = 'active' | 'suspended';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  preferredAccent: EnglishAccent;
  voiceProfileOptIn: boolean;
  voiceProfileStatus: 'not_set' | 'opted_in' | 'configured';
  createdAt: number;
  lastActiveAt: number;
  translationCount: number;
  acceptedDisclaimerAt: number;
  mustChangePassword?: boolean;
  // Security fields — NEVER plaintext
  passwordHash?: string;
  passwordSalt?: string;
}

export interface AuthSession {
  token: string;
  userId: string;
  email: string;
  role: UserRole;
  createdAt: number;
  rememberMe: boolean;
}

export interface AdminState {
  username: string;
  passwordHash: string;
  passwordSalt: string;
  recoveryKeyHash: string;
  recoveryKeySalt: string;
  recoveryKeyPreview: string; // Stored for display inside authenticated Admin → Security only
  createdAt: number;
  updatedAt: number;
}

export interface AdminSession {
  token: string;
  username: string;
  createdAt: number;
}

interface LoginLockoutState {
  failedAttempts: number;
  lockedUntil: number;
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Weak' | 'Fair' | 'Good' | 'Strong';
}

const KEYS = {
  USERS: 'vozbridge_users_v1',
  SESSION: 'vozbridge_auth_session_v1',
  LOCKOUT: 'vozbridge_login_attempts_v1',
  ADMIN_STATE: 'vozbridge_admin_state_v1',
  ADMIN_SESSION: 'vozbridge_admin_session_v1',
  ADMIN_LOCKOUT: 'vozbridge_admin_attempts_v1',
} as const;

export const MASTER_ADMIN_USERNAME = 'SUM&SUN';
const INITIAL_ADMIN_PASS = 'Peterpan';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 60_000;

const RFC_EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export function isValidEmail(email: string): boolean {
  return RFC_EMAIL_REGEX.test(email.trim());
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password || password.length < 4) return { score: 0, label: 'Too weak' };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^a-zA-Z0-9]/.test(password)) score += 1;

  const clamped = Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
  const labels: Record<0 | 1 | 2 | 3 | 4, PasswordStrength['label']> = {
    0: 'Too weak',
    1: 'Weak',
    2: 'Fair',
    3: 'Good',
    4: 'Strong',
  };
  return { score: clamped, label: labels[clamped] };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateRandomSaltHex(byteLen = 16): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

function generateToken(): string {
  return `vb_${generateRandomSaltHex(18)}`;
}

export function generateRecoveryKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = new Uint8Array(12);
  crypto.getRandomValues(random);
  const chars = Array.from(random).map((b) => alphabet[b % alphabet.length]);
  return `VB-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

export function generateTempPassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$';
  const random = new Uint8Array(10);
  crypto.getRandomValues(random);
  return `Vb-${Array.from(random)
    .map((b) => alphabet[b % alphabet.length])
    .join('')}`;
}

/**
 * Hashes secret + per-user random salt using Web Crypto API SHA-256.
 * Never stores plaintext passwords in localStorage.
 */
export async function hashPasswordWithSalt(
  password: string,
  salt: string
): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

function readJson<T>(storage: Storage, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(storage: Storage, key: string, value: T): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Blocked or full storage
  }
}

function getLockout(key: string): LoginLockoutState {
  return readJson<LoginLockoutState>(window.localStorage, key, {
    failedAttempts: 0,
    lockedUntil: 0,
  });
}

function recordFailure(key: string): { lockedUntil: number; remainingAttempts: number } {
  const current = getLockout(key);
  const nextAttempts = current.failedAttempts + 1;
  if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
    const lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
    writeJson<LoginLockoutState>(window.localStorage, key, {
      failedAttempts: 0,
      lockedUntil,
    });
    return { lockedUntil, remainingAttempts: 0 };
  }
  writeJson<LoginLockoutState>(window.localStorage, key, {
    failedAttempts: nextAttempts,
    lockedUntil: 0,
  });
  return { lockedUntil: 0, remainingAttempts: MAX_FAILED_ATTEMPTS - nextAttempts };
}

function clearLockout(key: string): void {
  writeJson<LoginLockoutState>(window.localStorage, key, {
    failedAttempts: 0,
    lockedUntil: 0,
  });
}

class AuthService {
  // ---- User Directory ----
  getUsers(): AuthUser[] {
    const list = readJson<AuthUser[]>(window.localStorage, KEYS.USERS, []);
    return Array.isArray(list) ? list : [];
  }

  private saveUsers(users: AuthUser[]): void {
    writeJson(window.localStorage, KEYS.USERS, users);
  }

  getUserById(id: string): AuthUser | null {
    return this.getUsers().find((u) => u.id === id) ?? null;
  }

  getUserByEmail(email: string): AuthUser | null {
    const normalized = email.trim().toLowerCase();
    return this.getUsers().find((u) => u.email.toLowerCase() === normalized) ?? null;
  }

  // ---- Lockout Status ----
  getUserLockoutRemainingSec(): number {
    const { lockedUntil } = getLockout(KEYS.LOCKOUT);
    return lockedUntil > Date.now() ? Math.ceil((lockedUntil - Date.now()) / 1000) : 0;
  }

  getAdminLockoutRemainingSec(): number {
    const { lockedUntil } = getLockout(KEYS.ADMIN_LOCKOUT);
    return lockedUntil > Date.now() ? Math.ceil((lockedUntil - Date.now()) / 1000) : 0;
  }

  // ---- Active Session ----
  getActiveSession(): AuthSession | null {
    const localSess = readJson<AuthSession | null>(window.localStorage, KEYS.SESSION, null);
    if (localSess && localSess.token) return localSess;
    const tempSess = readJson<AuthSession | null>(window.sessionStorage, KEYS.SESSION, null);
    if (tempSess && tempSess.token) return tempSess;
    return null;
  }

  getCurrentUser(): AuthUser | null {
    const session = this.getActiveSession();
    if (!session) return null;
    const user = this.getUserById(session.userId);
    if (!user || user.status === 'suspended') return null;
    return user;
  }

  private persistSession(session: AuthSession): void {
    if (session.rememberMe) {
      writeJson(window.localStorage, KEYS.SESSION, session);
      try {
        window.sessionStorage.removeItem(KEYS.SESSION);
      } catch {
        // ignore
      }
    } else {
      writeJson(window.sessionStorage, KEYS.SESSION, session);
      try {
        window.localStorage.removeItem(KEYS.SESSION);
      } catch {
        // ignore
      }
    }
  }

  logoutUser(): void {
    try {
      window.localStorage.removeItem(KEYS.SESSION);
      window.sessionStorage.removeItem(KEYS.SESSION);
    } catch {
      // ignore
    }
    if (isSupabaseConfigured && supabase) {
      void supabase.auth.signOut().catch(() => undefined);
    }
  }

  syncSupabaseUserToLocal(
    sbUser: SupabaseUser,
    accessToken?: string,
    rememberMe = true
  ): { user: AuthUser; session: AuthSession } {
    const now = Date.now();
    const email = (sbUser.email ?? '').trim().toLowerCase();
    const meta = (sbUser.user_metadata ?? {}) as Record<string, unknown>;
    const fullName =
      typeof meta.full_name === 'string' && meta.full_name.trim()
        ? meta.full_name.trim()
        : email.split('@')[0] || 'VBridge User';
    const preferredAccent = (
      typeof meta.preferred_accent === 'string' ? meta.preferred_accent : 'auto'
    ) as EnglishAccent;
    const voiceProfileOptIn = Boolean(meta.voice_profile_opt_in);

    const users = this.getUsers();
    const existingIdx = users.findIndex(
      (u) => u.id === sbUser.id || (email && u.email.toLowerCase() === email)
    );

    const existing = existingIdx >= 0 ? users[existingIdx] : null;
    const user: AuthUser = existing
      ? {
          ...existing,
          id: sbUser.id,
          email: email || existing.email,
          fullName: existing.fullName || fullName,
          role: 'user',
          lastActiveAt: now,
        }
      : {
          id: sbUser.id,
          fullName,
          email,
          role: 'user',
          status: 'active',
          preferredAccent,
          voiceProfileOptIn,
          voiceProfileStatus: voiceProfileOptIn ? 'opted_in' : 'not_set',
          createdAt: now,
          lastActiveAt: now,
          translationCount: 0,
          acceptedDisclaimerAt: now,
        };

    if (existingIdx >= 0) {
      users[existingIdx] = user;
    } else {
      users.unshift(user);
    }
    this.saveUsers(users);

    const session: AuthSession = {
      token: accessToken || generateToken(),
      userId: user.id,
      email: user.email,
      role: 'user',
      createdAt: now,
      rememberMe,
    };
    this.persistSession(session);
    return { user, session };
  }

  async restoreSupabaseSession(): Promise<AuthUser | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) {
        const { user } = this.syncSupabaseUserToLocal(
          data.session.user,
          data.session.access_token,
          true
        );
        return user;
      }
      return null;
    } catch {
      return null;
    }
  }

  async requestSupabasePasswordReset(
    email: string
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    const normalized = email.trim().toLowerCase();
    const redirectTo =
      typeof window !== 'undefined' ? window.location.origin : 'https://vbridge.vercel.app';
    const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
      redirectTo,
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  }

  async updateSupabasePassword(
    newPassword: string
  ): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    if (newPassword.length < 8) {
      return { ok: false, error: 'Password must be at least 8 characters long.' };
    }
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return { ok: false, error: error.message };
    }
    const email = (data.user?.email ?? '').trim().toLowerCase();
    if (email) {
      await this.completeAutomatedPasswordReset(email, newPassword);
    }
    return { ok: true, email };
  }

  async completeAutomatedPasswordReset(
    email: string,
    newPassword: string
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const normalized = email.trim().toLowerCase();
    if (newPassword.length < 8) {
      return { ok: false, error: 'Password must be at least 8 characters long.' };
    }
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.email.toLowerCase() === normalized);
    if (idx === -1) {
      // Account may be on another device or not yet registered locally; still treat server confirmation cleanly
      return { ok: true };
    }
    const salt = generateRandomSaltHex(16);
    const hash = await hashPasswordWithSalt(newPassword, salt);
    users[idx] = {
      ...users[idx],
      passwordSalt: salt,
      passwordHash: hash,
      mustChangePassword: false,
      lastActiveAt: Date.now(),
    };
    this.saveUsers(users);
    clearLockout(KEYS.LOCKOUT);
    return { ok: true };
  }

  // ---- Sign Up / Sign In / Guest ----
  async registerUser(input: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    preferredAccent: EnglishAccent;
    voiceProfileOptIn: boolean;
    acceptedDisclaimer: boolean;
    rememberMe?: boolean;
  }): Promise<{ ok: true; user: AuthUser; session: AuthSession } | { ok: false; error: string }> {
    const fullName = input.fullName.trim();
    const email = input.email.trim().toLowerCase();

    if (fullName.length < 2) {
      return { ok: false, error: 'Please enter your full name.' };
    }
    if (!isValidEmail(email)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    if (this.getUserByEmail(email)) {
      return { ok: false, error: 'An account with this email already exists.' };
    }
    if (input.password.length < 8) {
      return { ok: false, error: 'Password must be at least 8 characters long.' };
    }
    if (input.password !== input.confirmPassword) {
      return { ok: false, error: 'Passwords do not match.' };
    }
    if (!input.acceptedDisclaimer) {
      return {
        ok: false,
        error: 'You must agree to the Terms & AI Translation Disclaimer to create an account.',
      };
    }

    // Supabase Auth Sign Up when configured
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password: input.password,
        options: {
          emailRedirectTo:
            typeof window !== 'undefined' ? window.location.origin : undefined,
          data: {
            full_name: fullName,
            preferred_accent: input.preferredAccent,
            voice_profile_opt_in: input.voiceProfileOptIn,
          },
        },
      });
      if (error) {
        return { ok: false, error: error.message };
      }
      if (!data.user) {
        return { ok: false, error: 'Could not create account. Please try again.' };
      }
      if (!data.session) {
        return {
          ok: false,
          error:
            'Account created! Please check your email to confirm your address, then sign in.',
        };
      }
      clearLockout(KEYS.LOCKOUT);
      const synced = this.syncSupabaseUserToLocal(
        data.user,
        data.session.access_token,
        input.rememberMe ?? true
      );
      return { ok: true, user: synced.user, session: synced.session };
    }

    const salt = generateRandomSaltHex(16);
    const hash = await hashPasswordWithSalt(input.password, salt);
    const now = Date.now();

    const user: AuthUser = {
      id: `usr-${now}-${Math.random().toString(36).slice(2, 6)}`,
      fullName,
      email,
      role: 'user',
      status: 'active',
      preferredAccent: input.preferredAccent,
      voiceProfileOptIn: input.voiceProfileOptIn,
      voiceProfileStatus: input.voiceProfileOptIn ? 'opted_in' : 'not_set',
      createdAt: now,
      lastActiveAt: now,
      translationCount: 0,
      acceptedDisclaimerAt: now,
      passwordHash: hash,
      passwordSalt: salt,
    };

    this.saveUsers([user, ...this.getUsers()]);
    clearLockout(KEYS.LOCKOUT);

    const session: AuthSession = {
      token: generateToken(),
      userId: user.id,
      email: user.email,
      role: 'user',
      createdAt: now,
      rememberMe: input.rememberMe ?? true,
    };
    this.persistSession(session);
    return { ok: true, user, session };
  }

  async signIn(input: {
    email: string;
    password: string;
    rememberMe: boolean;
  }): Promise<
    | { ok: true; user: AuthUser; session: AuthSession }
    | { ok: false; error: string; lockedForSec?: number }
  > {
    const lockedForSec = this.getUserLockoutRemainingSec();
    if (lockedForSec > 0) {
      return {
        ok: false,
        error: `Too many failed attempts. Try again in ${lockedForSec}s.`,
        lockedForSec,
      };
    }

    const email = input.email.trim().toLowerCase();
    if (!isValidEmail(email)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    if (!input.password) {
      return { ok: false, error: 'Please enter your password.' };
    }

    // Supabase Auth Sign In when configured
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: input.password,
      });
      if (error || !data.user || !data.session) {
        const fail = recordFailure(KEYS.LOCKOUT);
        if (fail.lockedUntil > 0) {
          return {
            ok: false,
            error: 'Too many failed attempts. Account sign-in locked for 60s.',
            lockedForSec: 60,
          };
        }
        return {
          ok: false,
          error: error?.message || 'Invalid email or password.',
        };
      }
      clearLockout(KEYS.LOCKOUT);
      const synced = this.syncSupabaseUserToLocal(
        data.user,
        data.session.access_token,
        input.rememberMe
      );
      return { ok: true, user: synced.user, session: synced.session };
    }

    const user = this.getUserByEmail(email);
    if (!user || !user.passwordHash || !user.passwordSalt) {
      const fail = recordFailure(KEYS.LOCKOUT);
      if (fail.lockedUntil > 0) {
        return {
          ok: false,
          error: `Too many failed attempts. Account sign-in locked for 60s.`,
          lockedForSec: 60,
        };
      }
      return {
        ok: false,
        error: `Invalid email or password. (${fail.remainingAttempts} ${fail.remainingAttempts === 1 ? 'attempt' : 'attempts'} left before cooldown)`,
      };
    }

    if (user.status === 'suspended') {
      return {
        ok: false,
        error: 'This account is currently suspended. Contact the Master Admin.',
      };
    }

    const candidateHash = await hashPasswordWithSalt(input.password, user.passwordSalt);
    if (candidateHash !== user.passwordHash) {
      const fail = recordFailure(KEYS.LOCKOUT);
      if (fail.lockedUntil > 0) {
        return {
          ok: false,
          error: `Too many failed attempts. Account sign-in locked for 60s.`,
          lockedForSec: 60,
        };
      }
      return {
        ok: false,
        error: `Invalid email or password. (${fail.remainingAttempts} ${fail.remainingAttempts === 1 ? 'attempt' : 'attempts'} left before cooldown)`,
      };
    }

    clearLockout(KEYS.LOCKOUT);
    const updatedUser: AuthUser = { ...user, lastActiveAt: Date.now() };
    this.saveUsers(this.getUsers().map((u) => (u.id === user.id ? updatedUser : u)));

    const session: AuthSession = {
      token: generateToken(),
      userId: user.id,
      email: user.email,
      role: 'user',
      createdAt: Date.now(),
      rememberMe: input.rememberMe,
    };
    this.persistSession(session);
    return { ok: true, user: updatedUser, session };
  }

  continueAsGuest(preferredAccent: EnglishAccent = 'auto'): {
    user: AuthUser;
    session: AuthSession;
  } {
    const now = Date.now();
    const guest: AuthUser = {
      id: `gst-${now}-${Math.random().toString(36).slice(2, 6)}`,
      fullName: 'Guest User',
      email: `guest-${Math.random().toString(36).slice(2, 7)}@local.vozbridge`,
      role: 'guest',
      status: 'active',
      preferredAccent,
      voiceProfileOptIn: false,
      voiceProfileStatus: 'not_set',
      createdAt: now,
      lastActiveAt: now,
      translationCount: 0,
      acceptedDisclaimerAt: now,
    };
    this.saveUsers([guest, ...this.getUsers()]);
    const session: AuthSession = {
      token: generateToken(),
      userId: guest.id,
      email: guest.email,
      role: 'guest',
      createdAt: now,
      rememberMe: false,
    };
    this.persistSession(session);
    return { user: guest, session };
  }

  async upgradeGuestAccount(
    guestUserId: string,
    input: { fullName: string; email: string; password: string; confirmPassword: string }
  ): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
    const email = input.email.trim().toLowerCase();
    const fullName = input.fullName.trim();
    if (fullName.length < 2) return { ok: false, error: 'Please enter your full name.' };
    if (!isValidEmail(email)) return { ok: false, error: 'Please enter a valid email address.' };
    if (this.getUserByEmail(email)) {
      return { ok: false, error: 'An account with this email already exists.' };
    }
    if (input.password.length < 8) {
      return { ok: false, error: 'Password must be at least 8 characters long.' };
    }
    if (input.password !== input.confirmPassword) {
      return { ok: false, error: 'Passwords do not match.' };
    }

    const salt = generateRandomSaltHex(16);
    const hash = await hashPasswordWithSalt(input.password, salt);
    const users = this.getUsers();
    const existing = users.find((u) => u.id === guestUserId);
    if (!existing) return { ok: false, error: 'Guest account not found.' };

    const upgraded: AuthUser = {
      ...existing,
      fullName,
      email,
      role: 'user',
      passwordHash: hash,
      passwordSalt: salt,
      acceptedDisclaimerAt: Date.now(),
      lastActiveAt: Date.now(),
    };
    this.saveUsers(users.map((u) => (u.id === guestUserId ? upgraded : u)));
    this.persistSession({
      token: generateToken(),
      userId: upgraded.id,
      email: upgraded.email,
      role: 'user',
      createdAt: Date.now(),
      rememberMe: true,
    });
    return { ok: true, user: upgraded };
  }

  async changeUserPassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const user = this.getUserById(userId);
    if (!user || !user.passwordHash || !user.passwordSalt) {
      return { ok: false, error: 'Account password cannot be changed for guest accounts.' };
    }
    const curHash = await hashPasswordWithSalt(currentPassword, user.passwordSalt);
    if (curHash !== user.passwordHash) {
      return { ok: false, error: 'Current password is incorrect.' };
    }
    if (newPassword.length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters long.' };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, error: 'New passwords do not match.' };
    }
    const nextSalt = generateRandomSaltHex(16);
    const nextHash = await hashPasswordWithSalt(newPassword, nextSalt);
    this.saveUsers(
      this.getUsers().map((u) =>
        u.id === userId
          ? {
              ...u,
              passwordHash: nextHash,
              passwordSalt: nextSalt,
              mustChangePassword: false,
              lastActiveAt: Date.now(),
            }
          : u
      )
    );
    return { ok: true };
  }

  recordTranslationActivity(userId: string): void {
    const users = this.getUsers();
    const updated = users.map((u) =>
      u.id === userId
        ? { ...u, translationCount: (u.translationCount || 0) + 1, lastActiveAt: Date.now() }
        : u
    );
    this.saveUsers(updated);
  }

  deleteUser(userId: string): AuthUser[] {
    const updated = this.getUsers().filter((u) => u.id !== userId);
    this.saveUsers(updated);
    const sess = this.getActiveSession();
    if (sess?.userId === userId) {
      this.logoutUser();
    }
    return updated;
  }

  setUserStatus(userId: string, status: UserStatus): AuthUser[] {
    const updated = this.getUsers().map((u) => (u.id === userId ? { ...u, status } : u));
    this.saveUsers(updated);
    return updated;
  }

  async issueTemporaryPassword(
    userId: string,
    customTempPassword?: string
  ): Promise<{ ok: true; tempPassword: string; email: string } | { ok: false; error: string }> {
    const user = this.getUserById(userId);
    if (!user) return { ok: false, error: 'User not found.' };
    const tempPassword = (customTempPassword?.trim() || generateTempPassword());
    if (tempPassword.length < 8) {
      return { ok: false, error: 'Temporary password must be at least 8 characters.' };
    }
    const nextSalt = generateRandomSaltHex(16);
    const nextHash = await hashPasswordWithSalt(tempPassword, nextSalt);
    this.saveUsers(
      this.getUsers().map((u) =>
        u.id === userId
          ? {
              ...u,
              passwordHash: nextHash,
              passwordSalt: nextSalt,
              mustChangePassword: true,
              status: 'active',
            }
          : u
      )
    );
    resetRequestService.resolveForEmail(user.email, MASTER_ADMIN_USERNAME);
    clearLockout(KEYS.LOCKOUT);
    return { ok: true, tempPassword, email: user.email };
  }

  async adminCreateUser(input: {
    fullName: string;
    email: string;
    password: string;
    preferredAccent: EnglishAccent;
  }): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
    const email = input.email.trim().toLowerCase();
    const fullName = input.fullName.trim();
    if (fullName.length < 2) return { ok: false, error: 'Name is required.' };
    if (!isValidEmail(email)) return { ok: false, error: 'Valid email is required.' };
    if (this.getUserByEmail(email)) return { ok: false, error: 'Email already exists.' };
    if (input.password.length < 8) {
      return { ok: false, error: 'Password must be at least 8 characters.' };
    }
    const salt = generateRandomSaltHex(16);
    const hash = await hashPasswordWithSalt(input.password, salt);
    const now = Date.now();
    const user: AuthUser = {
      id: `usr-${now}-${Math.random().toString(36).slice(2, 6)}`,
      fullName,
      email,
      role: 'user',
      status: 'active',
      preferredAccent: input.preferredAccent,
      voiceProfileOptIn: false,
      voiceProfileStatus: 'not_set',
      createdAt: now,
      lastActiveAt: now,
      translationCount: 0,
      acceptedDisclaimerAt: now,
      passwordHash: hash,
      passwordSalt: salt,
    };
    this.saveUsers([user, ...this.getUsers()]);
    return { ok: true, user };
  }

  // ---- Master Admin (Permanent: SUM&SUN) ----
  async ensureMasterAdmin(): Promise<AdminState> {
    const existing = readJson<AdminState | null>(window.localStorage, KEYS.ADMIN_STATE, null);
    if (existing && existing.username === MASTER_ADMIN_USERNAME && existing.passwordHash) {
      return existing;
    }

    const passSalt = generateRandomSaltHex(16);
    const passHash = await hashPasswordWithSalt(INITIAL_ADMIN_PASS, passSalt);
    const recoveryKey = generateRecoveryKey();
    const recSalt = generateRandomSaltHex(16);
    const recHash = await hashPasswordWithSalt(recoveryKey, recSalt);
    const now = Date.now();

    const state: AdminState = {
      username: MASTER_ADMIN_USERNAME,
      passwordHash: passHash,
      passwordSalt: passSalt,
      recoveryKeyHash: recHash,
      recoveryKeySalt: recSalt,
      recoveryKeyPreview: recoveryKey,
      createdAt: now,
      updatedAt: now,
    };
    writeJson(window.localStorage, KEYS.ADMIN_STATE, state);
    return state;
  }

  getAdminSession(): AdminSession | null {
    return readJson<AdminSession | null>(window.sessionStorage, KEYS.ADMIN_SESSION, null);
  }

  logoutAdmin(): void {
    try {
      window.sessionStorage.removeItem(KEYS.ADMIN_SESSION);
    } catch {
      // ignore
    }
  }

  async signInAdmin(
    username: string,
    password: string
  ): Promise<{ ok: true; session: AdminSession; state: AdminState } | { ok: false; error: string }> {
    const locked = this.getAdminLockoutRemainingSec();
    if (locked > 0) {
      return { ok: false, error: `Admin login locked. Try again in ${locked}s.` };
    }

    const state = await this.ensureMasterAdmin();
    if (username.trim() !== MASTER_ADMIN_USERNAME) {
      const fail = recordFailure(KEYS.ADMIN_LOCKOUT);
      return {
        ok: false,
        error: fail.lockedUntil
          ? 'Too many failed attempts. Admin login locked for 60s.'
          : `Invalid admin credentials. (${fail.remainingAttempts} left)`,
      };
    }

    const hash = await hashPasswordWithSalt(password, state.passwordSalt);
    if (hash !== state.passwordHash) {
      const fail = recordFailure(KEYS.ADMIN_LOCKOUT);
      return {
        ok: false,
        error: fail.lockedUntil
          ? 'Too many failed attempts. Admin login locked for 60s.'
          : `Invalid admin credentials. (${fail.remainingAttempts} left)`,
      };
    }

    clearLockout(KEYS.ADMIN_LOCKOUT);
    const session: AdminSession = {
      token: generateToken(),
      username: MASTER_ADMIN_USERNAME,
      createdAt: Date.now(),
    };
    writeJson(window.sessionStorage, KEYS.ADMIN_SESSION, session);
    return { ok: true, session, state };
  }

  async changeAdminPassword(
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const state = await this.ensureMasterAdmin();
    const curHash = await hashPasswordWithSalt(currentPassword, state.passwordSalt);
    if (curHash !== state.passwordHash) {
      return { ok: false, error: 'Current admin password is incorrect.' };
    }
    if (newPassword.length < 8) {
      return { ok: false, error: 'New admin password must be at least 8 characters.' };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, error: 'Passwords do not match.' };
    }
    const nextSalt = generateRandomSaltHex(16);
    const nextHash = await hashPasswordWithSalt(newPassword, nextSalt);
    writeJson(window.localStorage, KEYS.ADMIN_STATE, {
      ...state,
      passwordHash: nextHash,
      passwordSalt: nextSalt,
      updatedAt: Date.now(),
    });
    return { ok: true };
  }

  async regenerateAdminRecoveryKey(): Promise<string> {
    const state = await this.ensureMasterAdmin();
    const newKey = generateRecoveryKey();
    const recSalt = generateRandomSaltHex(16);
    const recHash = await hashPasswordWithSalt(newKey, recSalt);
    writeJson(window.localStorage, KEYS.ADMIN_STATE, {
      ...state,
      recoveryKeyHash: recHash,
      recoveryKeySalt: recSalt,
      recoveryKeyPreview: newKey,
      updatedAt: Date.now(),
    });
    return newKey;
  }

  async recoverAdminWithKey(
    recoveryKey: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const state = await this.ensureMasterAdmin();
    const normalizedKey = recoveryKey.trim().toUpperCase();
    const checkHash = await hashPasswordWithSalt(normalizedKey, state.recoveryKeySalt);
    if (checkHash !== state.recoveryKeyHash) {
      return { ok: false, error: 'Invalid Admin Recovery Key.' };
    }
    if (newPassword.length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters.' };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, error: 'Passwords do not match.' };
    }
    const nextSalt = generateRandomSaltHex(16);
    const nextHash = await hashPasswordWithSalt(newPassword, nextSalt);
    writeJson(window.localStorage, KEYS.ADMIN_STATE, {
      ...state,
      passwordHash: nextHash,
      passwordSalt: nextSalt,
      updatedAt: Date.now(),
    });
    clearLockout(KEYS.ADMIN_LOCKOUT);
    return { ok: true };
  }

  // ---- Bulk Export / Import with Schema Validation ----
  exportAdminBundle(): string {
    const payload = {
      app: 'VozBridge',
      kind: 'admin_backup',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      users: this.getUsers(),
      resetRequests: resetRequestService.getRequests(),
      settings: readJson(window.localStorage, 'vozbridge_settings_v1', {}),
    };
    return JSON.stringify(payload, null, 2);
  }

  importAdminBundle(jsonText: string): { ok: boolean; message: string } {
    try {
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      if (
        !parsed ||
        parsed.app !== 'VozBridge' ||
        parsed.kind !== 'admin_backup' ||
        typeof parsed.schemaVersion !== 'number' ||
        !Array.isArray(parsed.users)
      ) {
        return {
          ok: false,
          message: 'Invalid backup file. Expected a VozBridge Admin JSON export.',
        };
      }
      this.saveUsers(parsed.users as AuthUser[]);
      if (Array.isArray(parsed.resetRequests)) {
        resetRequestService.saveRequests(
          parsed.resetRequests as ReturnType<typeof resetRequestService.getRequests>
        );
      }
      return {
        ok: true,
        message: `Restored ${parsed.users.length} users successfully.`,
      };
    } catch {
      return {
        ok: false,
        message: 'Corrupted JSON file — restore aborted safely.',
      };
    }
  }
}

export const authService = new AuthService();
