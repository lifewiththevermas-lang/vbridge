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

  // Empty/silent/tiny chunks -> instrumental/no vocals cleanly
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

  const systemInstruction = [
    'You are VBridge Party Mode — a real-time live music & club lyric translator.',
    'RULES:',
    '1. Listen past loud bass, drums, DJ drops, reverb, and crowd chatter to isolate clearly sung vocals (Spanish, English, or Spanglish).',
    `2. Auto-detect the song's vocal language ("es", "en", or "mixed"). Translate the real emotional meaning and vibe concisely into ${targetDesc}.`,
    `3. If the sung vocals are ALREADY in ${targetLang === 'es-MX' ? 'Spanish' : 'English'}, set "sameLanguage": true and return the clean sung lyric in both "original" and "translated".`,
    '4. If you confidently recognize the song, include "songTitle" and "artist". If unsure, omit them — NEVER guess random songs.',
    '5. PURE INSTRUMENTAL / BEAT / CROWD NOISE RULE: If the clip is an instrumental beat, bass drop, DJ transition, or crowd noise with NO intelligible sung lyrics, return { "detected": false, "lines": [] }. NEVER invent or hallucinate fake lyrics!',
    '6. Keep each line short, rhythmic, and easy to glance at on a phone screen in a club.',
    'Return ONLY valid JSON matching the exact requested schema.',
  ].join('\n');

  const started = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      store: false,
      system_instruction: systemInstruction,
      input: [
        {
          type: 'text',
          text: `Extract clearly sung vocals from this live music clip, translate their real meaning and vibe into ${targetDesc}, and return { "detected": false, "lines": [] } if it is purely instrumental or unintelligible.`,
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
              description: 'Recognized song title, if known.',
            },
            artist: {
              type: 'string',
              description: 'Recognized artist name, if known.',
            },
            lines: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  original: {
                    type: 'string',
                    description: 'Original sung lyric line.',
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
    const songTitle = typeof parsed.songTitle === 'string' && parsed.songTitle.trim()
      ? parsed.songTitle.trim()
      : undefined;
    const artist = typeof parsed.artist === 'string' && parsed.artist.trim()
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
