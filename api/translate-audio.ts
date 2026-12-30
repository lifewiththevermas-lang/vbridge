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
      ? 'polite formal Mexican Spanish ("usted")'
      : body.tone === 'direct'
        ? 'direct, short everyday Mexican Spanish'
        : 'friendly casual Mexican Spanish ("tú")';

  const directionRule =
    direction === 'en_to_es'
      ? `DIRECTION LOCKED: Speaker is speaking ${accentLabel} (${englishLocale}). Transcribe in English and translate into natural ${registerText} (es-MX).`
      : direction === 'es_to_en'
        ? `DIRECTION LOCKED: Speaker is speaking Mexican Spanish (es-MX). Transcribe in Spanish and translate into natural ${accentLabel} (${englishLocale}).`
        : `AUTO-DETECT LANGUAGE: Detect whether the speaker spoke English (${accentLabel}) or Mexican Spanish (es-MX). If English -> translate into ${registerText} (es-MX). If Spanish -> translate into natural ${accentLabel} (${englishLocale}).`;

  const started = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const envModel = process.env.GEMINI_MODEL?.trim();
    const candidateModels = Array.from(
      new Set(
        [envModel, 'gemini-flash-lite-latest', 'gemini-flash-latest'].filter(
          (m): m is string => Boolean(m)
        )
      )
    );

    const audioSystemInstruction = [
      'You are VBridge, transcribing and translating spoken English ↔ Mexican Spanish (es-MX) conversations, phone calls, and voice notes.',
      directionRule,
      'Preserve all numbers, prices, currencies, dates, times, and addresses verbatim.',
      `Optionally provide 1-2 short, practical suggested Mexican Spanish (es-MX) replies using ${registerText}.`,
      'Return ONLY valid JSON with keys: {"transcript":"...","translatedText":"...","detectedSourceLocale":"en-US|en-IN|en-GB|en-AU|es-MX","resolvedTargetLocale":"en-US|en-IN|en-GB|en-AU|es-MX","suggestedReplies":["..."],"detectedVoiceGender":"male|female|unknown"}.',
    ].join('\n');

    let rawText = '';
    let lastErr: unknown = null;
    for (const candidateModel of candidateModels) {
      // 1. Try universal GA generateContent with inlineData audio
      try {
        const genRes = await ai.models.generateContent({
          model: candidateModel,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: 'Transcribe this audio accurately, detect source/target locales, and translate naturally.',
                },
                {
                  inlineData: {
                    data: audioBase64,
                    mimeType,
                  },
                },
              ],
            },
          ],
          config: {
            systemInstruction: audioSystemInstruction,
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        });
        rawText = (genRes.text ?? '').trim();
        if (rawText) break;
      } catch (err) {
        lastErr = err;
        console.error(
          `[translate-audio] generateContent model=${candidateModel} failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }

      // 2. Fallback to interactions.create
      try {
        const interaction = await ai.interactions.create({
          model: candidateModel,
          store: false,
          system_instruction: audioSystemInstruction,
          input: [
            {
              type: 'text',
              text: 'Transcribe this audio accurately, detect source/target locales, and translate naturally.',
            },
            {
              type: 'audio',
              data: audioBase64,
              mime_type: mimeType,
            },
          ],
        });
        rawText = (interaction.output_text ?? '').trim();
        if (rawText) break;
      } catch (err) {
        lastErr = err;
        console.error(
          `[translate-audio] interactions.create model=${candidateModel} failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    const latencyMs = Math.max(1, Date.now() - started);
    if (!rawText) {
      throw lastErr ?? new Error('Empty response from Gemini audio engine.');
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

    res.status(200).json({
      transcript,
      translatedText: translatedText || transcript,
      detectedSourceLocale: parsed.detectedSourceLocale || fallbackSource,
      resolvedTargetLocale: parsed.resolvedTargetLocale || fallbackTarget,
      suggestedReplies,
      detectedVoiceGender: parsed.detectedVoiceGender ?? 'unknown',
      latencyMs,
    });
  } catch {
    res.status(502).json({ error: 'Translation unavailable, please try again.' });
  }
}
