export type PartyTargetLang = 'en' | 'es-MX';

export interface PartyLyricEntry {
  id: string;
  timestamp: number;
  original: string;
  translated: string;
  sameLanguage?: boolean;
  sourceLang?: 'es' | 'en' | 'mixed';
}

export type PartyLyricsOutcome =
  | {
      status: 'ok';
      detected: boolean;
      sourceLang?: 'es' | 'en' | 'mixed';
      sameLanguage?: boolean;
      songTitle?: string;
      artist?: string;
      lines: Array<{ original: string; translated: string }>;
      latencyMs: number;
    }
  | { status: 'unavailable' }
  | { status: 'transient_error'; message: string; rateLimited?: boolean };

export async function analyzePartyLyrics(params: {
  audioBase64: string;
  mimeType: string;
  targetLang: PartyTargetLang;
  timeoutMs?: number;
}): Promise<PartyLyricsOutcome> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'transient_error', message: 'Offline — waiting for connection' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 15_000);

  try {
    const response = await fetch('/api/party-lyrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        audioBase64: params.audioBase64,
        mimeType: params.mimeType,
        targetLang: params.targetLang,
      }),
    });

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return { status: 'unavailable' };
    }

    const payload = (await response.json()) as {
      detected?: boolean;
      sourceLang?: 'es' | 'en' | 'mixed';
      sameLanguage?: boolean;
      songTitle?: string;
      artist?: string;
      lines?: Array<{ original: string; translated: string }>;
      latencyMs?: number;
      code?: string;
      error?: string;
    };

    if (
      response.status === 404 ||
      response.status === 405 ||
      (response.status === 503 && payload.code === 'server_unconfigured')
    ) {
      return { status: 'unavailable' };
    }

    if (!response.ok) {
      const rateLimited = response.status === 429;
      return {
        status: 'transient_error',
        rateLimited,
        message: rateLimited
          ? 'Rate limited — cooling down…'
          : payload.error || `Server busy (${response.status})`,
      };
    }

    return {
      status: 'ok',
      detected: Boolean(payload.detected),
      sourceLang: payload.sourceLang,
      sameLanguage: Boolean(payload.sameLanguage),
      songTitle: payload.songTitle,
      artist: payload.artist,
      lines: Array.isArray(payload.lines) ? payload.lines : [],
      latencyMs: typeof payload.latencyMs === 'number' ? payload.latencyMs : 1,
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      status: 'transient_error',
      message: isAbort
        ? 'Chunk timed out — still listening'
        : 'Network hiccup — retrying next beat',
    };
  } finally {
    clearTimeout(timeout);
  }
}
