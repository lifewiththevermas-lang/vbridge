import crypto from 'node:crypto';

const RESET_TOKEN_TTL_SEC = 15 * 60; // 15 minutes
const MAX_USED_HASHES = 5000;

/**
 * In-memory replay-prevention store containing ONLY SHA-256 hashes of consumed tokens
 * (never plaintext tokens). Maps tokenHash -> expiresAtMs.
 */
const usedTokenHashes = new Map<string, number>();

function getSigningSecret(): string {
  const parts = [
    process.env.RESEND_API_KEY?.trim() ?? '',
    process.env.ADMIN_PASSCODE?.trim() ?? '',
    process.env.GEMINI_API_KEY?.trim() ?? '',
  ].join('::');
  return crypto
    .createHash('sha256')
    .update(`vbridge-pwd-reset-v1::${parts}`)
    .digest('hex');
}

export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function pruneExpiredHashes(nowMs: number): void {
  if (usedTokenHashes.size <= MAX_USED_HASHES) {
    for (const [hash, expMs] of usedTokenHashes.entries()) {
      if (expMs < nowMs) usedTokenHashes.delete(hash);
    }
    return;
  }
  usedTokenHashes.clear();
}

export interface CreatedResetToken {
  token: string;
  tokenHash: string;
  expiresAtSec: number;
}

export function createResetToken(email: string): CreatedResetToken {
  const normalizedEmail = email.trim().toLowerCase();
  const expiresAtSec = Math.floor(Date.now() / 1000) + RESET_TOKEN_TTL_SEC;
  const jti = crypto.randomBytes(16).toString('hex');

  const payloadJson = JSON.stringify({
    e: normalizedEmail,
    j: jti,
    x: expiresAtSec,
  });
  const payloadB64 = Buffer.from(payloadJson, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`v1.${payloadB64}`)
    .digest('base64url');

  const token = `v1.${payloadB64}.${sig}`;
  return {
    token,
    tokenHash: hashResetToken(token),
    expiresAtSec,
  };
}

export type VerifyResetResult =
  | { ok: true; email: string; tokenHash: string }
  | { ok: false; reason: 'invalid' | 'expired' | 'used' };

export function verifyAndConsumeResetToken(token: string): VerifyResetResult {
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 512) {
    return { ok: false, reason: 'invalid' };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return { ok: false, reason: 'invalid' };
  }

  const [, payloadB64, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`v1.${payloadB64}`)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'invalid' };
  }

  let parsed: { e?: string; j?: string; x?: number };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      e?: string;
      j?: string;
      x?: number;
    };
  } catch {
    return { ok: false, reason: 'invalid' };
  }

  const email = typeof parsed.e === 'string' ? parsed.e.trim().toLowerCase() : '';
  const expSec = typeof parsed.x === 'number' ? parsed.x : 0;
  if (!email || !expSec) {
    return { ok: false, reason: 'invalid' };
  }

  const nowMs = Date.now();
  if (expSec * 1000 < nowMs) {
    return { ok: false, reason: 'expired' };
  }

  pruneExpiredHashes(nowMs);
  const tokenHash = hashResetToken(trimmed);
  if (usedTokenHashes.has(tokenHash)) {
    return { ok: false, reason: 'used' };
  }

  // Mark hash consumed immediately (single-use)
  usedTokenHashes.set(tokenHash, expSec * 1000 + 60_000);
  return { ok: true, email, tokenHash };
}
