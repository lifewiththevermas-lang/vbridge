import { GoogleGenAI } from '@google/genai';
import {
  MAX_TEXT_CHARS,
  VercelRequestLike,
  VercelResponseLike,
  enforceApiSecurity,
  sanitizeOutputText,
} from './_security.js';

interface TranslateBody {
  text?: string;
  direction?: 'auto' | 'en_to_es' | 'es_to_en';
  accent?: 'auto' | 'en-US' | 'en-IN' | 'en-GB' | 'en-AU';
  tone?: 'casual' | 'formal' | 'direct';
  sourceLang?: string;
  targetLang?: string;
  model?: string;
  rollingContext?: Array<{ speaker: string; source: string; translated: string }>;
  glossaryTerms?: Array<{ term: string; notes?: string }>;
}

const MAX_TEXT_LENGTH = MAX_TEXT_CHARS;

function accentDisplayName(locale: string): string {
  switch (locale) {
    case 'en-IN':
      return 'Indian English';
    case 'en-GB':
      return 'British English';
    case 'en-AU':
      return 'Australian English';
    case 'en-US':
    default:
      return 'US English';
  }
}

function parseBody(raw: unknown): TranslateBody {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as TranslateBody;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') return raw as TranslateBody;
  return {};
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  if (!enforceApiSecurity(req, res, { routeName: 'translate', maxRequestsPerMin: 60 })) {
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
  const text = typeof body.text === 'string' ? body.text.trim() : '';

  if (!text) {
    res.status(400).json({ error: 'Missing required "text" field.' });
    return;
  }

  if (text.length > MAX_TEXT_LENGTH) {
    res.status(413).json({
      error: `Input exceeds maximum allowed length of ${MAX_TEXT_LENGTH} characters.`,
    });
    return;
  }

  const accent =
    body.accent === 'en-IN' ||
    body.accent === 'en-GB' ||
    body.accent === 'en-AU' ||
    body.accent === 'en-US'
      ? body.accent
      : 'en-US';

  const tone =
    body.tone === 'formal' || body.tone === 'direct' || body.tone === 'casual'
      ? body.tone
      : 'casual';

  const sourceLang = typeof body.sourceLang === 'string' ? body.sourceLang : accent;
  const targetLang = typeof body.targetLang === 'string' ? body.targetLang : 'es-MX';
  const direction = body.direction ?? 'auto';
  const envModel = process.env.GEMINI_MODEL?.trim();
  const requestedModel =
    body.model === 'gemini-flash-latest' ? 'gemini-flash-latest' : 'gemini-flash-lite-latest';

  const accentName = accentDisplayName(accent);
  const registerLine =
    tone === 'formal'
      ? 'REGISTER: Formal polite Mexican Spanish using "usted" (doctors, banks, landlords, elders).'
      : tone === 'direct'
        ? 'REGISTER: Direct & short everyday Mexican Spanish for loud streets, markets, and tianguis — strip filler words (um, uh, well, like, I was wondering if) and return punchy, concise, arm\'s-length readable phrasing.'
        : 'REGISTER: Casual Mexican Spanish using "tú" — warm, natural everyday Mexico phrasing.';

  const directionLine =
    direction === 'auto'
      ? `DIRECTION: Auto-detect whether the input is English (${accent}) or Mexican Spanish (es-MX) and translate to the opposite language.`
      : `DIRECTION LOCKED: Translate strictly from ${sourceLang} to ${targetLang}.`;

  const glossaryBlock =
    Array.isArray(body.glossaryTerms) && body.glossaryTerms.length > 0
      ? `PERSONAL GLOSSARY (preserve verbatim):\n${body.glossaryTerms
          .slice(0, 25)
          .map((g) => `- "${String(g.term)}"${g.notes ? ` (${String(g.notes)})` : ''}`)
          .join('\n')}`
      : '';

  const systemInstruction = [
    'You are VBridge, a real-time spoken voice interpreter between English and Mexican Spanish (es-MX).',
    `Always use natural Mexican Spanish vocabulary (carro, celular, gasolinera, departamento, elevador, para llevar, ahorita, con permiso) instead of Spain Castilian.`,
    `REGIONAL ENGLISH AWARENESS: Accurately interpret US, Indian, British, and Australian English idioms (petrol→gasolina, flat→departamento, cheque/bill→la cuenta, prepone→adelantar, lift→elevador, mate→amigo, takeaway→para llevar, queue→fila, chemist→farmacia, boot→cajuela, loo→baño, arvo→por la tarde, do the needful→ayudar con esto).`,
    `NUMBERS, CURRENCY & ADDRESSES RULE: Preserve ALL digits, prices ($450 pesos), decimals (1.5 kilos), times (7:30 pm), dates, phone numbers, and street/place names verbatim — NEVER alter, round, or drop numbers.`,
    `When translating FROM Mexican Spanish INTO English, respond in natural ${accentName} (${accent}).`,
    registerLine,
    directionLine,
    glossaryBlock,
    'Return ONLY valid JSON with keys: {"translatedText":"...","detectedTone":"casual|formal|direct","detectedSourceLocale":"en-US|en-IN|en-GB|en-AU|es-MX","resolvedTargetLocale":"en-US|en-IN|en-GB|en-AU|es-MX"}.',
  ]
    .filter(Boolean)
    .join('\n');

  const contextPrefix =
    Array.isArray(body.rollingContext) && body.rollingContext.length > 0
      ? `Recent conversation context:\n${body.rollingContext
          .slice(-3)
          .map((c, idx) => `${idx + 1}. [${c.speaker}] "${c.source}" => "${c.translated}"`)
          .join('\n')}\n\n`
      : '';

  const userPrompt = `${contextPrefix}Translate this utterance accurately:\n"${text}"`;

  const started = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const fallbackOrder =
      requestedModel === 'gemini-flash-latest'
        ? ['gemini-flash-latest', 'gemini-flash-lite-latest']
        : ['gemini-flash-lite-latest', 'gemini-flash-latest'];
    const candidateModels = Array.from(
      new Set([envModel, ...fallbackOrder].filter((m): m is string => Boolean(m)))
    );

    let rawText = '';
    let lastErr: unknown = null;
    for (const candidateModel of candidateModels) {
      // 1. Primary path: universal GA models.generateContent
      try {
        const genRes = await ai.models.generateContent({
          model: candidateModel,
          contents: userPrompt,
          config: {
            systemInstruction,
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        });
        rawText = (genRes.text ?? '').trim();
        if (rawText) break;
      } catch (err) {
        lastErr = err;
        console.error(
          `[translate] generateContent model=${candidateModel} failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }

      // 2. Fallback to interactions.create without response_format restrictions
      try {
        const interaction = await ai.interactions.create({
          model: candidateModel,
          input: userPrompt,
          system_instruction: systemInstruction,
          store: false,
        });
        rawText = (interaction.output_text ?? '').trim();
        if (rawText) break;
      } catch (err) {
        lastErr = err;
        console.error(
          `[translate] interactions.create model=${candidateModel} failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    if (!rawText) {
      throw lastErr ?? new Error('Gemini returned an empty response.');
    }

    const jsonCandidate = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let translatedText = '';
    let detectedTone: 'casual' | 'formal' | 'direct' = tone;
    let altPhrase = '';
    let detectedSourceLocale = sourceLang;
    let resolvedTargetLocale = targetLang;

    try {
      const parsed = JSON.parse(jsonCandidate) as {
        translatedText?: string;
        translation?: string;
        detectedTone?: 'casual' | 'formal' | 'direct';
        altPhrase?: string;
        detectedSourceLocale?: string;
        resolvedTargetLocale?: string;
      };
      translatedText = sanitizeOutputText(parsed.translatedText ?? parsed.translation ?? '');
      if (parsed.detectedTone) detectedTone = parsed.detectedTone;
      if (typeof parsed.altPhrase === 'string') altPhrase = sanitizeOutputText(parsed.altPhrase, 600);
      if (parsed.detectedSourceLocale) detectedSourceLocale = parsed.detectedSourceLocale;
      if (parsed.resolvedTargetLocale) resolvedTargetLocale = parsed.resolvedTargetLocale;
    } catch {
      translatedText = sanitizeOutputText(rawText);
    }

    if (!translatedText) {
      res.status(502).json({ error: 'Translation unavailable, please try again.' });
      return;
    }

    res.status(200).json({
      translatedText,
      detectedTone,
      altPhrase: altPhrase || undefined,
      detectedSourceLocale,
      resolvedTargetLocale,
      latencyMs: Math.max(1, Date.now() - started),
    });
  } catch {
    res.status(502).json({ error: 'Translation unavailable, please try again.' });
  }
}
