import { GoogleGenAI } from '@google/genai';

interface VercelRequestLike {
  method?: string;
  body?: unknown;
}

interface VercelResponseLike {
  status(code: number): VercelResponseLike;
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
  end(): void;
}

interface PartyLyricsBody {
  audioBase64?: string;
  mimeType?: string;
  targetLang?: 'en' | 'es-MX';
  currentSong?: { title?: string; artist?: string } | null;
  previousLines?: string[];
}

export interface PartyLyricLine {
  original: string;
  translated: string;
}

const MAX_BASE64_LENGTH = 14 * 1024 * 1024;
const MIN_BASE64_LENGTH = 350;

function parseBody(raw: unknown): PartyLyricsBody {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as PartyLyricsBody;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') {
    return raw as PartyLyricsBody;
  }
  return {};
}

function sanitizeMimeType(mime?: string): string {
  if (!mime || typeof mime !== 'string') return 'audio/webm';
  const clean = mime.split(';')[0].trim().toLowerCase();
  if (
    clean === 'audio/webm' ||
    clean === 'audio/mp4' ||
    clean === 'audio/m4a' ||
    clean === 'audio/ogg' ||
    clean === 'audio/opus' ||
    clean === 'audio/wav' ||
    clean === 'audio/mp3' ||
    clean === 'audio/mpeg'
  ) {
    return clean;
  }
  return 'audio/webm';
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({
      error: 'Server lyric translation service is not configured (missing GEMINI_API_KEY).',
      code: 'server_unconfigured',
    });
    return;
  }

  const body = parseBody(req.body);
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';

  if (!audioBase64 || audioBase64.length < MIN_BASE64_LENGTH) {
    res.status(200).json({ detected: false, lines: [], latencyMs: 1 });
    return;
  }

  if (audioBase64.length > MAX_BASE64_LENGTH) {
    res.status(413).json({ error: 'Audio chunk exceeds maximum allowed size.' });
    return;
  }

  const mimeType = sanitizeMimeType(body.mimeType);
  const targetLang: 'en' | 'es-MX' = body.targetLang === 'es-MX' ? 'es-MX' : 'en';
  const targetDesc =
    targetLang === 'es-MX'
      ? 'natural everyday Mexican Spanish (es-MX)'
      : 'natural, expressive English (en)';

  const knownTitle =
    typeof body.currentSong?.title === 'string' ? body.currentSong.title.trim().slice(0, 80) : '';
  const knownArtist =
    typeof body.currentSong?.artist === 'string' ? body.currentSong.artist.trim().slice(0, 80) : '';
  const hasKnownSong = Boolean(knownTitle || knownArtist);

  const previousLines = Array.isArray(body.previousLines)
    ? body.previousLines
        .map((l) => String(l).trim())
        .filter(Boolean)
        .slice(-2)
    : [];

  const songContextRule = hasKnownSong
    ? `4. SONG ALREADY IDENTIFIED: "${knownArtist ? `${knownArtist} — ` : ''}${knownTitle}". Skip re-identifying the song (omit songTitle/artist) and focus 100% on transcribing + translating the next progressive lyric phrase.`
    : '4. If you confidently recognize the song, include "songTitle" and "artist". If unsure, omit them — NEVER guess random songs.';

  const continuityRule =
    previousLines.length > 0
      ? `5. PROGRESSIVE CONTINUITY: Previous lines already shown to the user:\n${previousLines.map((l, i) => `   ${i + 1}. "${l}"`).join('\n')}\n   Keep the verse meaning cohesive with those lines and DO NOT repeat identical words already shown at the previous chunk boundary.`
      : '5. Keep each line concise, rhythmic, and glanceable for a phone screen.';

  const systemInstruction = [
    'You are VBridge Party Mode — an ultra-low-latency progressive live music & club lyric translator.',
    'RULES:',
    '1. Listen past loud bass, drums, DJ drops, reverb, and crowd noise to isolate clearly sung vocals (Spanish, English, or Spanglish).',
    `2. Auto-detect the vocal language ("es", "en", or "mixed"). Translate the real meaning and vibe concisely into ${targetDesc}.`,
    `3. If vocals are ALREADY in ${targetLang === 'es-MX' ? 'Spanish' : 'English'}, set "sameLanguage": true and return the clean sung lyric in both "original" and "translated".`,
    songContextRule,
    continuityRule,
    '6. PURE INSTRUMENTAL / BEAT / CROWD NOISE RULE: If the clip is pure beat, bass drop, or crowd noise with NO intelligible sung lyrics, return { "detected": false, "lines": [] }. NEVER invent or hallucinate fake lyrics!',
    'Return ONLY valid JSON matching the exact requested schema.',
  ].join('\n');

  const started = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      store: false,
      generation_config: {
        thinking_level: 'minimal',
        max_output_tokens: 256,
      },
      system_instruction: systemInstruction,
      input: [
        {
          type: 'text',
          text: `Transcribe and translate only the new sung lyric phrase(s) into ${targetDesc}. Return { "detected": false, "lines": [] } if instrumental/unintelligible.`,
        },
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            detected: {
              type: 'boolean',
              description: 'True only when intelligible sung lyrics are heard.',
            },
            sourceLang: {
              type: 'string',
              enum: ['es', 'en', 'mixed'],
            },
            sameLanguage: {
              type: 'boolean',
              description: 'True if vocals are already in targetLang.',
            },
            songTitle: {
              type: 'string',
              description: 'Recognized song title (only if not already provided).',
            },
            artist: {
              type: 'string',
              description: 'Recognized artist name (only if not already provided).',
            },
            lines: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  original: {
                    type: 'string',
                    description: 'Original sung lyric phrase.',
                  },
                  translated: {
                    type: 'string',
                    description: 'Natural translated lyric capturing meaning & vibe.',
                  },
                },
                required: ['original', 'translated'],
              },
            },
          },
          required: ['detected', 'lines'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() ?? '';
    const latencyMs = Math.max(1, Date.now() - started);

    if (!rawText) {
      res.status(200).json({ detected: false, lines: [], latencyMs });
      return;
    }

    const jsonCandidate = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let parsed: {
      detected?: boolean;
      sourceLang?: 'es' | 'en' | 'mixed';
      sameLanguage?: boolean;
      songTitle?: string;
      artist?: string;
      lines?: unknown[];
    } = { detected: false, lines: [] };

    try {
      parsed = JSON.parse(jsonCandidate) as typeof parsed;
    } catch {
      res.status(200).json({ detected: false, lines: [], latencyMs });
      return;
    }

    const rawLines = Array.isArray(parsed.lines) ? parsed.lines : [];
    const lines: PartyLyricLine[] = rawLines
      .map((item): PartyLyricLine | null => {
        if (!item || typeof item !== 'object') return null;
        const l = item as Record<string, unknown>;
        const original = String(l.original ?? '').trim();
        const translated = String(l.translated ?? '').trim();
        if (!original && !translated) return null;
        return {
          original: original || translated,
          translated: translated || original,
        };
      })
      .filter((l): l is PartyLyricLine => l !== null);

    const detected = Boolean(parsed.detected) && lines.length > 0;
    const songTitle =
      typeof parsed.songTitle === 'string' && parsed.songTitle.trim()
        ? parsed.songTitle.trim()
        : undefined;
    const artist =
      typeof parsed.artist === 'string' && parsed.artist.trim()
        ? parsed.artist.trim()
        : undefined;

    res.status(200).json({
      detected,
      sourceLang: parsed.sourceLang,
      sameLanguage: Boolean(parsed.sameLanguage),
      ...(songTitle ? { songTitle } : {}),
      ...(artist ? { artist } : {}),
      lines: detected ? lines : [],
      latencyMs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Party lyric analysis failed.';
    res.status(502).json({ error: message });
  }
}
