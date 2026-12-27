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
  model?: 'gemini-2.5-flash-lite' | 'gemini-2.5-flash';
  stream?: boolean;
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
  const model =
    body.model === 'gemini-2.5-flash' ? 'gemini-2.5-flash' : 'gemini-2.5-flash-lite';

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
    'Return ONLY valid JSON matching the requested schema.',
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

    // Low-latency SSE streaming path: first words land in < 1s in 1:1 Output Card
    if (body.stream === true && typeof res.write === 'function') {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');

      const streamInstruction = [
        systemInstruction,
        'STREAMING OUTPUT RULE: Output ONLY the final natural spoken translation text. Do NOT output JSON, markdown, quotes, or commentary. Preserve all numbers, prices, currencies, and times verbatim.',
      ].join('\n');

      try {
        const streamIter = await ai.interactions.create({
          model,
          input: userPrompt,
          system_instruction: streamInstruction,
          generation_config: { thinking_level: 'minimal', temperature: 0.2 },
          stream: true,
          store: false,
        });

        let fullText = '';
        for await (const chunk of streamIter as AsyncIterable<{
          event_type?: string;
          delta?: { type?: string; text?: string };
        }>) {
          if (chunk?.event_type === 'content.delta' && chunk.delta?.type === 'text' && chunk.delta.text) {
            const piece = chunk.delta.text;
            fullText += piece;
            res.write(`event: delta\ndata: ${JSON.stringify({ delta: piece })}\n\n`);
          }
        }

        const cleanedOut = sanitizeOutputText(fullText);
        if (!cleanedOut) {
          console.error(`[translate] empty SSE stream model=${model} latencyMs=${Date.now() - started}`);
          res.write(
            `event: error\ndata: ${JSON.stringify({ error: 'Translation returned an empty response. Please try again.' })}\n\n`
          );
          res.end();
          return;
        }

        // Infer direction accurately when auto-detecting on streamed text
        const looksSpanish = /[áéíóúñ¿¡]|\b(hola|gracias|por favor|cuánto|dónde|cómo|qué|buenos|tardes|noches|quiero|necesito|puedo|ahorita|junta|está|estoy)\b/i.test(
          text
        );
        const detectedSourceLocale =
          body.direction === 'auto' ? (looksSpanish ? 'es-MX' : accent) : sourceLang;
        const resolvedTargetLocale =
          body.direction === 'auto' ? (looksSpanish ? accent : 'es-MX') : targetLang;

        res.write(
          `event: done\ndata: ${JSON.stringify({
            translatedText: cleanedOut,
            detectedTone: tone,
            detectedSourceLocale,
            resolvedTargetLocale,
            latencyMs: Math.max(1, Date.now() - started),
          })}\n\n`
        );
        res.end();
        return;
      } catch (streamErr) {
        const errObj = streamErr as { status?: number; code?: number; message?: string };
        const status =
          typeof errObj?.status === 'number'
            ? errObj.status
            : typeof errObj?.code === 'number'
              ? errObj.code
              : 502;
        const rawMsg = streamErr instanceof Error ? streamErr.message : 'Upstream stream error';
        console.error(
          `[translate] SSE stream error status=${status} model=${model} latencyMs=${Date.now() - started} error=${rawMsg}`
        );
        const friendlyError =
          status === 429
            ? 'Rate limited (429) — please wait a few seconds and try again.'
            : status === 401 || status === 403
              ? `Gemini API key rejected (HTTP ${status}).`
              : 'Translation unavailable, please try again.';
        res.write(
          `event: error\ndata: ${JSON.stringify({ error: friendlyError, status })}\n\n`
        );
        res.end();
        return;
      }
    }

    const interaction = await ai.interactions.create({
      model,
      input: userPrompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'minimal', temperature: 0.2 },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            translatedText: {
              type: 'string',
              description: 'Natural, spoken translation ready for Text-to-Speech.',
            },
            detectedTone: {
              type: 'string',
              enum: ['casual', 'formal', 'direct'],
              description: 'Detected or applied conversational register.',
            },
            altPhrase: {
              type: 'string',
              description: 'Optional concise alternative phrasing in the target language.',
            },
            detectedSourceLocale: {
              type: 'string',
              enum: ['en-US', 'en-IN', 'en-GB', 'en-AU', 'es-MX'],
            },
            resolvedTargetLocale: {
              type: 'string',
              enum: ['en-US', 'en-IN', 'en-GB', 'en-AU', 'es-MX'],
            },
          },
          required: ['translatedText', 'detectedTone'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() ?? '';
    if (!rawText) {
      res.status(502).json({ error: 'Gemini returned an empty response.' });
      return;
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
