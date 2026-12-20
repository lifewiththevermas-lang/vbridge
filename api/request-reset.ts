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
  'If an account exists for that email, a single-use reset link has been sent (expires in 15 minutes).';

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

export function normalizeFromEmail(raw?: string): string {
  const trimmed = (raw ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  if (!trimmed) return 'VBridge <onboarding@resend.dev>';
  if (trimmed.includes('<') && trimmed.includes('>')) return trimmed;
  return `VBridge <${trimmed}>`;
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
    const proto =
      hostStr.startsWith('localhost') || hostStr.startsWith('127.0.0.1') ? 'http' : 'https';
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

  // Strict per-IP rate limit: 5 password reset requests per 15 minutes
  const ip = getClientIp(req);
  const limit = checkRateLimit(`pwd-reset-req:${ip}`, 5, 15 * 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({
      ok: false,
      mode: 'admin_fallback',
      reason: 'rate_limited',
      error: 'Too many reset requests. Please wait a few minutes and try again.',
    });
    return;
  }

  const body = parseBody(req.body);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !RFC_EMAIL_REGEX.test(email)) {
    res.status(400).json({
      ok: false,
      mode: 'admin_fallback',
      reason: 'invalid_email',
      error: 'Please enter a valid email address.',
    });
    return;
  }

  // Only fall back to Admin-assisted queue when RESEND_API_KEY is genuinely missing
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (!resendApiKey) {
    res.status(200).json({
      ok: true,
      sent: false,
      mode: 'admin_fallback',
      reason: 'missing_resend_key',
      message:
        'Your reset request has been logged for the Master Admin. Please contact your administrator to receive a temporary password.',
    });
    return;
  }

  const fromEmail = normalizeFromEmail(process.env.RESEND_FROM_EMAIL);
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

    const resendResp = await fetch('https://api.resend.com/emails', {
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

    if (!resendResp.ok) {
      const errBody = await resendResp.text().catch(() => '');
      // Log exact Resend status & body server-side (never logging RESEND_API_KEY or token)
      console.error('[request-reset] Resend API error:', resendResp.status, errBody);

      const lowerErr = errBody.toLowerCase();
      const isSandboxRestriction =
        resendResp.status === 403 &&
        (lowerErr.includes('testing emails') ||
          lowerErr.includes('verify a domain') ||
          lowerErr.includes('onboarding@resend.dev') ||
          lowerErr.includes('own email address'));

      res.status(502).json({
        ok: false,
        sent: false,
        mode: 'admin_fallback',
        reason: isSandboxRestriction ? 'resend_sandbox_restriction' : `resend_http_${resendResp.status}`,
        error: isSandboxRestriction
          ? 'Email provider is in Resend sandbox mode (onboarding@resend.dev only delivers to the Resend account owner email). Verify a custom domain in Resend to send to other recipients.'
          : 'Unable to send reset email right now. Please try again in a moment.',
      });
      return;
    }

    // Always return identical generic anti-enumeration confirmation
    res.status(200).json({
      ok: true,
      sent: true,
      mode: 'email_sent',
      message: GENERIC_SUCCESS_MESSAGE,
    });
  } catch (err) {
    console.error(
      '[request-reset] Resend network error:',
      err instanceof Error ? err.message : 'unknown'
    );
    res.status(502).json({
      ok: false,
      sent: false,
      mode: 'admin_fallback',
      reason: 'resend_network_error',
      error: 'Unable to reach email delivery service right now. Please try again shortly.',
    });
  }
}
