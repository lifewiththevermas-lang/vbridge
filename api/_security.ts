/**
 * Shared Vercel Serverless Security Guard for VBridge (/api/*)
 * - Strict POST-only & Content-Type: application/json validation
 * - Strict Origin / Referer enforcement (production Vercel origin + localhost dev)
 * - Lightweight sliding-window per-IP rate limiting (returns 429 cleanly)
 * - Output string sanitization & generic error responses (zero stack trace leaks)
 */

export interface VercelRequestLike {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

export interface VercelResponseLike {
  status(code: number): VercelResponseLike;
  json(payload: unknown): void;
  setHeader(name: string, value: string | string[]): void;
  write?(chunk: string): boolean | void;
  end(): void;
}

export const MAX_TEXT_CHARS = 2500;
/** 5 MB binary audio ~= 6.8 MB base64 */
export const MAX_AUDIO_BASE64_CHARS = Math.ceil((5 * 1024 * 1024 * 4) / 3);

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();
const MAX_TRACKED_IPS = 2000;

function readHeader(req: VercelRequestLike, name: string): string {
  const headers = req.headers;
  if (!headers) return '';
  const direct = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(direct)) return direct[0] ?? '';
  return typeof direct === 'string' ? direct : '';
}

export function getClientIp(req: VercelRequestLike): string {
  const xff = readHeader(req, 'x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = readHeader(req, 'x-real-ip').trim();
  if (realIp) return realIp;
  return 'local';
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  // Bounded map cleanup to prevent unbounded memory growth
  if (rateBuckets.size > MAX_TRACKED_IPS) {
    for (const [k, b] of rateBuckets.entries()) {
      if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] < cutoff) {
        rateBuckets.delete(k);
      }
    }
  }

  let bucket = rateBuckets.get(key);
  if (!bucket) {
    bucket = { timestamps: [] };
    rateBuckets.set(key, bucket);
  }

  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);
  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  bucket.timestamps.push(now);
  return { allowed: true, retryAfterSec: 0 };
}

function extractHostname(urlOrHost: string): string {
  const trimmed = urlOrHost.trim();
  if (!trimmed) return '';
  try {
    const parsed = trimmed.includes('://') ? new URL(trimmed) : new URL(`https://${trimmed}`);
    return parsed.hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function isOriginAllowed(req: VercelRequestLike): boolean {
  const origin = readHeader(req, 'origin');
  const referer = readHeader(req, 'referer');
  const hostHeader = readHeader(req, 'host');

  // If neither origin nor referer is present (e.g., direct server-side test or same-origin beacon),
  // allow only when running locally or when explicitly permitted
  const sourceHeader = origin || referer;
  if (!sourceHeader) {
    const hostName = extractHostname(hostHeader);
    return !hostName || hostName === 'localhost' || hostName === '127.0.0.1';
  }

  const sourceHost = extractHostname(sourceHeader);
  if (!sourceHost) return false;

  // Allow localhost / 127.0.0.1 for local development & testing
  if (sourceHost === 'localhost' || sourceHost === '127.0.0.1') {
    return true;
  }

  // Allow exact same host as the request Host header
  const reqHost = extractHostname(hostHeader);
  if (reqHost && sourceHost === reqHost) {
    return true;
  }

  // Allow Vercel deployment URLs & configured ALLOWED_ORIGIN list
  const allowedHosts = new Set<string>();
  const envOrigins = (process.env.ALLOWED_ORIGIN ?? '')
    .split(',')
    .map((v) => extractHostname(v))
    .filter(Boolean);
  for (const h of envOrigins) allowedHosts.add(h);

  const vercelUrl = extractHostname(process.env.VERCEL_URL ?? '');
  if (vercelUrl) allowedHosts.add(vercelUrl);

  const vercelProdUrl = extractHostname(process.env.VERCEL_PROJECT_PRODUCTION_URL ?? '');
  if (vercelProdUrl) allowedHosts.add(vercelProdUrl);

  return allowedHosts.has(sourceHost);
}

export interface GuardOptions {
  routeName: string;
  maxRequestsPerMin?: number;
  windowMs?: number;
}

/**
 * Runs standard security checks at the start of every POST /api/* handler.
 * Returns `true` if the request is allowed to continue, or `false` if a response was already sent.
 */
export function enforceApiSecurity(
  req: VercelRequestLike,
  res: VercelResponseLike,
  options: GuardOptions
): boolean {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return false;
  }

  const contentType = readHeader(req, 'content-type').toLowerCase();
  if (contentType && !contentType.includes('application/json')) {
    res.status(415).json({ error: 'Content-Type must be application/json.' });
    return false;
  }

  if (!isOriginAllowed(req)) {
    res.status(403).json({ error: 'Origin not allowed.' });
    return false;
  }

  const ip = getClientIp(req);
  const limit = options.maxRequestsPerMin ?? 60;
  const windowMs = options.windowMs ?? 60_000;
  const rate = checkRateLimit(`${options.routeName}:${ip}`, limit, windowMs);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    res.status(429).json({
      error: 'Too many requests. Please wait a moment and try again.',
    });
    return false;
  }

  return true;
}

/** Strips unsafe control characters from model output strings */
export function sanitizeOutputText(raw: unknown, maxLen = 4000): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}
