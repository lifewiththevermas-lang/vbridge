import { GoogleGenAI } from '@google/genai';
import {
  MAX_AUDIO_BASE64_CHARS,
  VercelRequestLike,
  VercelResponseLike,
  enforceApiSecurity,
  sanitizeOutputText,
} from './_security.js';

interface TranslateAudioBody {
  audioBase64?: string;
  mimeType?: string;
  direction?: 'auto' | 'en_to_es' | 'es_to_en';
  englishLocale?: 'en-US' | 'en-IN' | 'en-GB' | 'en-AU';
  tone?: 'casual' | 'formal' | 'direct';
}

const MAX_BASE64_LENGTH = MAX_AUDIO_BASE64_CHARS;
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
  if (!enforceApiSecurity(req, res, { routeName: 'translate-audio', maxRequestsPerMin: 30 })) {
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({
      error: 'Translation unavailable, please try again.',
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
  const direction =
    body.direction === 'en_to_es' || body.direction === 'es_to_en' ? body.direction : 'auto';
  const registerText =
    body.tone === 'formal'
      ? 'formal polite Mexican Spanish ("usted")'
      : body.tone === 'direct'
        ? 'direct, short everyday Mexican Spanish (strip filler words)'
        : 'friendly casual Mexican Spanish ("tú")';

  const directionRule =
    direction === 'en_to_es'
      ? `DIRECTION LOCKED: The speaker is speaking ${accentLabel} (${englishLocale}). Transcribe in English and translate into natural ${registerText} (es-MX).`
      : direction === 'es_to_en'
        ? `DIRECTION LOCKED: The speaker is speaking Mexican Spanish (es-MX). Transcribe in Spanish and translate into natural ${accentLabel} (${englishLocale}).`
        : `AUTO-DETECT LANGUAGE: Detect whether the speaker spoke English (${accentLabel}) or Mexican Spanish (es-MX). If English -> translate into natural ${registerText} (es-MX). If Spanish -> translate into natural ${accentLabel} (${englishLocale}).`;

  const started = Date.now();
  const uploadBytes = Math.round((audioBase64.length * 3) / 4);
  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      generation_config: { thinking_level: 'minimal', temperature: 0.2 },
      store: false,
      system_instruction: [
        'You are VBridge, a real-time spoken voice interpreter for everyday English ↔ Mexican Spanish (es-MX).',
        directionRule,
        'Handle regional idioms naturally (prepone, flat, petrol, ahorita, junta) and preserve ALL numbers, prices, currencies, dates, and times verbatim (e.g., $450, 1.5, 7:30).',
        'If the audio contains only silence or unintelligible background noise, return empty transcript and empty translatedText (never hallucinate speech).',
        `Optionally provide 1-2 short, practical suggested Mexican Spanish (es-MX) replies using ${registerText}.`,
        'Return ONLY valid JSON matching the requested schema.',
      ].join('\n'),
      input: [
        {
          type: 'text',
          text: 'Transcribe the spoken audio accurately, detect source/target locales, and translate naturally in one step.',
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
            detectedSourceLocale: {
              type: 'string',
              enum: ['en-US', 'en-IN', 'en-GB', 'en-AU', 'es-MX'],
            },
            resolvedTargetLocale: {
              type: 'string',
              enum: ['en-US', 'en-IN', 'en-GB', 'en-AU', 'es-MX'],
            },
            suggestedReplies: {
              type: 'array',
              items: { type: 'string' },
            },
            detectedVoiceGender: {
              type: 'string',
              enum: ['male', 'female', 'unknown'],
            },
          },
          required: ['transcript', 'translatedText', 'detectedSourceLocale', 'resolvedTargetLocale'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() ?? '';
    const latencyMs = Math.max(1, Date.now() - started);
    if (!rawText) {
      res.status(502).json({ error: 'Translation unavailable, please try again.' });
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
      detectedSourceLocale?: string;
      resolvedTargetLocale?: string;
      suggestedReplies?: string[];
      detectedVoiceGender?: 'male' | 'female' | 'unknown';
    };

    const transcript = sanitizeOutputText(parsed.transcript ?? '');
    const translatedText = sanitizeOutputText(parsed.translatedText ?? parsed.translation ?? '');
    const suggestedReplies = Array.isArray(parsed.suggestedReplies)
      ? parsed.suggestedReplies
          .map((r) => sanitizeOutputText(String(r), 240))
          .filter(Boolean)
          .slice(0, 2)
      : [];

    const fallbackSource = direction === 'en_to_es' ? englishLocale : 'es-MX';
    const fallbackTarget = direction === 'en_to_es' ? 'es-MX' : englishLocale;
    const detectedSourceLocale = parsed.detectedSourceLocale || fallbackSource;
    const resolvedTargetLocale = parsed.resolvedTargetLocale || fallbackTarget;

    console.info(
      `[translate-audio] ok uploadBytes=${uploadBytes} mime=${mimeType} latencyMs=${latencyMs} dir=${direction}`
    );

    res.status(200).json({
      transcript,
      translatedText: translatedText || transcript,
      detectedSourceLocale,
      resolvedTargetLocale,
      suggestedReplies,
      detectedVoiceGender: parsed.detectedVoiceGender ?? 'unknown',
      latencyMs,
      uploadBytes,
    });
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - started);
    const errObj = err as { status?: number; code?: number; message?: string };
    const status =
      typeof errObj?.status === 'number'
        ? errObj.status
        : typeof errObj?.code === 'number'
          ? errObj.code
          : 502;
    const rawMsg = err instanceof Error ? err.message : 'Unknown upstream error';
    console.error(
      `[translate-audio] failed status=${status} uploadBytes=${uploadBytes} mime=${mimeType} latencyMs=${latencyMs} error=${rawMsg}`
    );

    if (status === 429) {
      res.status(429).json({
        error: 'Rate limited (429) — please wait a few seconds and tap Retry.',
        code: 'rate_limited',
        latencyMs,
        uploadBytes,
      });
      return;
    }

    if (status === 401 || status === 403) {
      res.status(status).json({
        error: `Gemini API key rejected (HTTP ${status}).`,
        code: 'invalid_api_key',
        latencyMs,
        uploadBytes,
      });
      return;
    }

    res.status(status >= 400 && status < 600 ? status : 502).json({
      error: `Audio translation failed (HTTP ${status}). Please tap Retry.`,
      code: 'upstream_error',
      latencyMs,
      uploadBytes,
    });
  }
}
