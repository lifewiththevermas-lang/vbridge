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

interface TranslateAudioBody {
  audioBase64?: string;
  mimeType?: string;
  englishLocale?: 'en-US' | 'en-IN' | 'en-GB' | 'en-AU';
  tone?: 'casual' | 'formal' | 'direct';
}

const MAX_BASE64_LENGTH = 18 * 1024 * 1024;
const MIN_BASE64_LENGTH = 350;

function parseBody(raw: unknown): TranslateAudioBody {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as TranslateAudioBody;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') {
    return raw as TranslateAudioBody;
  }
  return {};
}

function accentDisplayName(accent: string): string {
  switch (accent) {
    case 'en-IN':
      return 'Indian English';
    case 'en-GB':
      return 'British English';
    case 'en-AU':
      return 'Australian English';
    default:
      return 'US English';
  }
}

function sanitizeMimeType(mime?: string): string {
  if (!mime || typeof mime !== 'string') return 'audio/webm';
  const clean = mime.split(';')[0].trim().toLowerCase();
  if (clean.startsWith('audio/')) return clean;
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
      error: 'Server audio translation is not configured (missing GEMINI_API_KEY).',
      code: 'server_unconfigured',
    });
    return;
  }

  const body = parseBody(req.body);
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';

  if (!audioBase64 || audioBase64.length < MIN_BASE64_LENGTH) {
    res.status(400).json({ error: 'Audio clip was empty or too short.' });
    return;
  }

  if (audioBase64.length > MAX_BASE64_LENGTH) {
    res.status(413).json({ error: 'Audio clip exceeds maximum allowed size.' });
    return;
  }

  const mimeType = sanitizeMimeType(body.mimeType);
  const englishLocale =
    body.englishLocale === 'en-IN' ||
    body.englishLocale === 'en-GB' ||
    body.englishLocale === 'en-AU' ||
    body.englishLocale === 'en-US'
      ? body.englishLocale
      : 'en-US';
  const accentLabel = accentDisplayName(englishLocale);
  const registerText =
    body.tone === 'formal' ? 'polite formal "usted"' : 'friendly casual "tú"';

  const started = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      store: false,
      system_instruction: [
        'You are VBridge, transcribing and translating Mexican Spanish phone calls, voicemails, and WhatsApp voice notes.',
        `Translate naturally into ${accentLabel} (${englishLocale}) using accent-appropriate vocabulary and preserving all numbers, prices, dates, and addresses verbatim.`,
        `Provide 2 short, practical suggested Mexican Spanish (es-MX) replies using ${registerText}.`,
        'Return ONLY valid JSON matching the requested schema.',
      ].join('\n'),
      input: [
        {
          type: 'text',
          text: `Transcribe this audio message accurately, translate it into ${accentLabel}, and suggest 2 short natural es-MX replies.`,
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
            transcript: { type: 'string' },
            translatedText: { type: 'string' },
            suggestedReplies: {
              type: 'array',
              items: { type: 'string' },
            },
            detectedVoiceGender: {
              type: 'string',
              enum: ['male', 'female', 'unknown'],
            },
          },
          required: ['transcript', 'translatedText', 'suggestedReplies'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() ?? '';
    const latencyMs = Math.max(1, Date.now() - started);
    if (!rawText) {
      res.status(502).json({ error: 'Empty response from Gemini audio engine.' });
      return;
    }

    const jsonCandidate = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const parsed = JSON.parse(jsonCandidate) as {
      transcript?: string;
      translatedText?: string;
      translation?: string;
      suggestedReplies?: string[];
      detectedVoiceGender?: 'male' | 'female' | 'unknown';
    };

    const transcript = (parsed.transcript ?? '').trim();
    const translatedText = (parsed.translatedText ?? parsed.translation ?? '').trim();
    const suggestedReplies = Array.isArray(parsed.suggestedReplies)
      ? parsed.suggestedReplies.map((r) => String(r).trim()).filter(Boolean).slice(0, 2)
      : [];

    res.status(200).json({
      transcript: transcript || '(No clear speech detected)',
      translatedText: translatedText || transcript,
      suggestedReplies,
      detectedVoiceGender: parsed.detectedVoiceGender ?? 'unknown',
      latencyMs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Audio translation failed.';
    res.status(502).json({ error: message });
  }
}
