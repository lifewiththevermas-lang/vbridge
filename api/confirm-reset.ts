import {
  VercelRequestLike,
  VercelResponseLike,
  checkRateLimit,
  enforceApiSecurity,
  getClientIp,
} from './_security.js';
import { verifyAndConsumeResetToken } from './_resetTokens.js';

interface ConfirmResetBody {
  token?: string;
  newPassword?: string;
}

function parseBody(raw: unknown): ConfirmResetBody {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as ConfirmResetBody;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') return raw as ConfirmResetBody;
  return {};
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  if (!enforceApiSecurity(req, res, { routeName: 'confirm-reset', maxRequestsPerMin: 20 })) {
    return;
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(`pwd-reset-confirm:${ip}`, 10, 15 * 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({
      ok: false,
      error: 'Too many attempts. Please wait a few minutes and try again.',
    });
    return;
  }

  const body = parseBody(req.body);
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (!token) {
    res.status(400).json({ ok: false, error: 'Missing reset token.' });
    return;
  }

  if (newPassword.length < 8 || newPassword.length > 200) {
    res.status(400).json({
      ok: false,
      error: 'New password must be at least 8 characters.',
    });
    return;
  }

  const verified = verifyAndConsumeResetToken(token);
  if (verified.ok === false) {
    const error =
      verified.reason === 'expired'
        ? 'This reset link has expired. Please request a new one.'
        : verified.reason === 'used'
          ? 'This reset link has already been used. Please request a new one.'
          : 'This reset link is invalid. Please request a new one.';
    res.status(400).json({ ok: false, error });
    return;
  }

  res.status(200).json({
    ok: true,
    email: verified.email,
    tokenHash: verified.tokenHash,
  });
}
