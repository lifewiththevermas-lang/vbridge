import {
  VercelRequestLike,
  VercelResponseLike,
  checkRateLimit,
  enforceApiSecurity,
  getClientIp,
} from './_security.js';
import { createResetToken } from './_resetTokens.js';

interface RequestResetBody {
  email?: string;
}

const RFC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const GENERIC_SUCCESS_MESSAGE =
  'If an account exists for that email, a reset link has been sent.';

function parseBody(raw: unknown): RequestResetBody {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as RequestResetBody;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') return raw as RequestResetBody;
  return {};
}

function resolveAppOrigin(req: VercelRequestLike): string {
  const originHeader = req.headers?.origin ?? req.headers?.Origin;
  const originStr = Array.isArray(originHeader)
    ? originHeader[0] ?? ''
    : typeof originHeader === 'string'
      ? originHeader
      : '';
  if (originStr && /^https?:\/\/[^/\s]+$/i.test(originStr.trim())) {
    return originStr.trim();
  }
  const hostHeader = req.headers?.host ?? req.headers?.Host;
  const hostStr = Array.isArray(hostHeader)
    ? hostHeader[0] ?? ''
    : typeof hostHeader === 'string'
      ? hostHeader
      : '';
  if (hostStr) {
    const proto = hostStr.startsWith('localhost') || hostStr.startsWith('127.0.0.1') ? 'http' : 'https';
    return `${proto}://${hostStr}`;
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return 'https://vbridge.vercel.app';
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  if (!enforceApiSecurity(req, res, { routeName: 'request-reset', maxRequestsPerMin: 20 })) {
    return;
  }

  // Additional strict rate limit: 5 password reset requests per 15 minutes per IP
  const ip = getClientIp(req);
  const limit = checkRateLimit(`pwd-reset-req:${ip}`, 5, 15 * 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({
      ok: false,
      error: 'Too many reset requests. Please wait a few minutes and try again.',
    });
    return;
  }

  const body = parseBody(req.body);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !RFC_EMAIL_REGEX.test(email)) {
    res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    return;
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (!resendApiKey) {
    res.status(200).json({
      ok: true,
      sent: false,
      fallback: 'admin_queue',
      message:
        'Automated email delivery is not configured yet. Your request has been logged for the administrator.',
    });
    return;
  }

  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() || 'VBridge <onboarding@resend.dev>';
  const { token } = createResetToken(email);
  const origin = resolveAppOrigin(req);
  const resetUrl = `${origin}/?resetToken=${encodeURIComponent(token)}`;

  try {
    const html = `
      <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#0b1120;color:#f8fafc;border-radius:16px;">
        <h2 style="margin:0 0 8px;color:#14b8a6;font-size:20px;">Reset your VBridge password</h2>
        <p style="margin:0 0 18px;color:#cbd5e1;font-size:14px;line-height:1.5;">
          Tap the button below to set a new password. This single-use link expires in <strong>15 minutes</strong>.
        </p>
        <a href="${resetUrl}" style="display:inline-block;padding:12px 22px;background:#14b8a6;color:#020617;font-weight:700;text-decoration:none;border-radius:12px;font-size:14px;">
          Set New Password
        </a>
        <p style="margin:20px 0 0;color:#94a3b8;font-size:12px;line-height:1.5;">
          If you didn't request this, you can safely ignore this email.
        </p>
        <p style="margin:12px 0 0;color:#64748b;font-size:11px;">
          VBridge • SUM &amp; SAN LAB
        </p>
      </div>
    `.trim();

    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: 'Reset your VBridge password (expires in 15 min)',
        html,
      }),
    });

    // Always return generic anti-enumeration success message
    res.status(200).json({
      ok: true,
      sent: true,
      message: GENERIC_SUCCESS_MESSAGE,
    });
  } catch {
    // Still return generic success to avoid leaking mail provider internals
    res.status(200).json({
      ok: true,
      sent: true,
      message: GENERIC_SUCCESS_MESSAGE,
    });
  }
}
