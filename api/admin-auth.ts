import crypto from 'node:crypto';
import {
  VercelRequestLike,
  VercelResponseLike,
  checkRateLimit,
  enforceApiSecurity,
  getClientIp,
} from './_security.js';

const COOKIE_NAME = 'vbridge_admin_session';
const SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 days

interface AdminAuthBody {
  action?: 'login' | 'status' | 'revoke';
  passcode?: string;
}

function parseBody(raw: unknown): AdminAuthBody {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as AdminAuthBody;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') return raw as AdminAuthBody;
  return {};
}

function readCookie(req: VercelRequestLike, name: string): string {
  const raw = req.headers?.cookie ?? req.headers?.Cookie;
  const cookieHeader = Array.isArray(raw) ? raw.join('; ') : typeof raw === 'string' ? raw : '';
  if (!cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

function getSigningKey(passcode: string): string {
  const extra = process.env.ADMIN_SESSION_SECRET?.trim() ?? '';
  return crypto
    .createHash('sha256')
    .update(`vbridge-admin-signing::${passcode}::${extra}`)
    .digest('hex');
}

function createSignedToken(passcode: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const payload = `v1.${exp}`;
  const sig = crypto
    .createHmac('sha256', getSigningKey(passcode))
    .update(payload)
    .digest('hex');
  return `${payload}.${sig}`;
}

function verifySignedToken(token: string, passcode: string): boolean {
  if (!token || !passcode) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningKey(passcode))
    .update(`${parts[0]}.${parts[1]}`)
    .digest('hex');

  const a = Buffer.from(parts[2], 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function constantTimePasscodeMatch(input: string, expected: string): boolean {
  const hashA = crypto.createHash('sha256').update(input).digest();
  const hashB = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function isLocalHttp(req: VercelRequestLike): boolean {
  const host = String(req.headers?.host ?? '').toLowerCase();
  return host.startsWith('localhost') || host.startsWith('127.0.0.1');
}

function buildCookieHeader(value: string, maxAge: number, req: VercelRequestLike): string {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAge}`,
  ];
  if (!isLocalHttp(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  if (!enforceApiSecurity(req, res, { routeName: 'admin-auth', maxRequestsPerMin: 30 })) {
    return;
  }

  const expectedPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
  const body = parseBody(req.body);
  const action = body.action ?? 'status';

  if (action === 'revoke') {
    res.setHeader('Set-Cookie', buildCookieHeader('', 0, req));
    res.status(200).json({ ok: true, authenticated: false });
    return;
  }

  if (!expectedPasscode) {
    res.status(503).json({
      ok: false,
      authenticated: false,
      code: 'admin_unconfigured',
      error: 'Admin authentication is not configured on the server.',
    });
    return;
  }

  if (action === 'status') {
    const token = readCookie(req, COOKIE_NAME);
    const authenticated = verifySignedToken(token, expectedPasscode);
    res.status(200).json({ ok: true, authenticated });
    return;
  }

  if (action === 'login') {
    // Strict brute-force rate limit: 5 login attempts per 15 minutes per IP
    const ip = getClientIp(req);
    const loginLimit = checkRateLimit(`admin-login:${ip}`, 5, 15 * 60_000);
    if (!loginLimit.allowed) {
      res.setHeader('Retry-After', String(loginLimit.retryAfterSec));
      res.status(429).json({
        ok: false,
        authenticated: false,
        error: 'Too many admin login attempts. Please wait and try again.',
      });
      return;
    }

    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (!passcode || passcode.length > 200) {
      res.status(400).json({ ok: false, authenticated: false, error: 'Passcode is required.' });
      return;
    }

    if (!constantTimePasscodeMatch(passcode, expectedPasscode)) {
      res.status(401).json({ ok: false, authenticated: false, error: 'Invalid admin passcode.' });
      return;
    }

    const token = createSignedToken(expectedPasscode);
    res.setHeader('Set-Cookie', buildCookieHeader(token, SESSION_TTL_SEC, req));
    res.status(200).json({ ok: true, authenticated: true });
    return;
  }

  res.status(400).json({ ok: false, error: 'Unsupported action.' });
}
