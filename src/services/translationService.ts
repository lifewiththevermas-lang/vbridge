import { GoogleGenAI } from '@google/genai';
import {
  AudioTranslationResult,
  EnglishLocale,
  GeminiModelId,
  GlossaryTerm,
  LocaleCode,
  MexicoTone,
  SpeakerSide,
  TranslationAdapterId,
  TranslationRequest,
  TranslationResult,
  VoiceGender,
} from '../types';
import { getEnglishAccentLabel } from '../data/accents';
import { FAMILY_PHRASEBOOK, MEXICO_PHRASEBOOK } from '../data/phrasebooks';

export interface TranslationAdapter {
  readonly id: TranslationAdapterId;
  translate(request: TranslationRequest): Promise<TranslationResult>;
}

export class TranslationError extends Error {
  readonly code: 'missing_key' | 'offline' | 'api_error';
  constructor(code: 'missing_key' | 'offline' | 'api_error', message: string) {
    super(message);
    this.name = 'TranslationError';
    this.code = code;
  }
}

export const MISSING_KEY_MESSAGE =
  'Add your Gemini API key in Settings for accurate AI translation.';

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;
const SPANISH_HINT_REGEX =
  /[¿¡áéíóúüñ]|\b(hola|gracias|por favor|buenos|buenas|cómo|dónde|cuánto|quiero|necesito|puede|puedes|estoy|tengo|cuenta|despacio|calle|doctor|farmacia|agua|comida|disculpa|disculpe|señor|señora|amigo|sí|aquí|allá|ahora|mañana|claro|pesos|centro|avenida|nombre|llamas|llama)\b/i;

const HINDI_ROMANIZED_REGEX =
  /\b(namaste|kaise|kaisa|kaisi|khana|khaana|yaad|pyaar|maya|bane|ka hal|sapne|accha|achha|theek|thik|haan|nahi|kya|tum|aap|ham|tor|mor|aaj|kal|kha lis|hais|johar|sugghar|sangwari)\b/i;

const ENGLISH_STRONG_HINT_REGEX =
  /\b(i|you|we|they|the|is|are|was|were|have|had|did|do|does|can|could|would|should|please|thank|thanks|where|what|when|how|who|why|name|my|your|today|tomorrow|drew|ate|eat|miss|love|school|pharmacy|chemist|taxi|hotel|water|bill|check|cheque|address|speak|slowly|petrol|gas|flat|apartment|prepone|lift|elevator|mate|takeaway|takeout|queue|line|servo|arvo|loo|restroom|boot|trunk)\b/i;

function getResolvedEnglishLocale(request: TranslationRequest): EnglishLocale {
  if (request.resolvedEnglishLocale) return request.resolvedEnglishLocale;
  if (
    request.sourceLocale === 'en-IN' ||
    request.sourceLocale === 'en-GB' ||
    request.sourceLocale === 'en-AU' ||
    request.sourceLocale === 'en-US'
  ) {
    return request.sourceLocale;
  }
  return 'en-US';
}

function inferDirection(request: TranslationRequest): {
  sourceLocale: LocaleCode;
  targetLocale: LocaleCode;
  speaker: SpeakerSide;
} {
  if (!request.autoDetectDirection) {
    const speaker: SpeakerSide = request.sourceLocale.startsWith('en') ? 'en' : 'local';
    return {
      sourceLocale: request.sourceLocale,
      targetLocale: request.targetLocale,
      speaker,
    };
  }

  const text = request.text.trim();
  const enLocale = getResolvedEnglishLocale(request);
  if (request.corridor === 'mexico') {
    const isSpanish = SPANISH_HINT_REGEX.test(text);
    return isSpanish
      ? { sourceLocale: 'es-MX', targetLocale: enLocale, speaker: 'local' }
      : { sourceLocale: enLocale, targetLocale: 'es-MX', speaker: 'en' };
  }

  if (DEVANAGARI_REGEX.test(text)) {
    return { sourceLocale: 'hi-IN', targetLocale: 'en-AU', speaker: 'local' };
  }
  const hasEnglish = ENGLISH_STRONG_HINT_REGEX.test(text);
  const hasRomanizedHi = HINDI_ROMANIZED_REGEX.test(text);
  const isHindiOrChhattisgarhi = hasRomanizedHi && !hasEnglish;
  return isHindiOrChhattisgarhi
    ? { sourceLocale: 'hi-IN', targetLocale: 'en-AU', speaker: 'local' }
    : { sourceLocale: 'en-AU', targetLocale: 'hi-IN', speaker: 'en' };
}

/**
 * Normalizes text for strict 1-to-1 exact phrasebook matching.
 * Never performs substring or keyword guessing.
 */
function normalizeExact(text: string): string {
  return text
    .toLowerCase()
    .replace(/[¡!¿?.,;:"'()—–-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeHtmlEntities(input: string): string {
  if (typeof document === 'undefined') return input;
  const txt = document.createElement('textarea');
  txt.innerHTML = input;
  return txt.value;
}

function getRelevantGlossary(request: TranslationRequest): GlossaryTerm[] {
  return request.glossaryTerms.filter(
    (g) => g.enabled && (g.corridor === 'all' || g.corridor === request.corridor)
  );
}

/**
 * Exact 1-to-1 Offline Phrasebook Lookup.
 * Returns null unless the input matches a curated phrase verbatim (ignoring case/punctuation).
 */
export class ExactPhrasebookAdapter {
  readonly id = 'phrasebook' as const;

  findExact(request: TranslationRequest): TranslationResult | null {
    const started = performance.now();
    const { sourceLocale, targetLocale, speaker } = inferDirection(request);
    const normalizedInput = normalizeExact(request.text);
    if (!normalizedInput) return null;

    const book = request.corridor === 'mexico' ? MEXICO_PHRASEBOOK : FAMILY_PHRASEBOOK;
    const match = book.find((item) => {
      const candidates = [item.en, item.local, item.localAlt, item.kidFriendlyEn]
        .filter((s): s is string => Boolean(s))
        .map(normalizeExact);
      return candidates.some((c) => c === normalizedInput);
    });

    if (!match) return null;

    let translatedText: string;
    if (speaker === 'en') {
      if (request.corridor === 'mexico' && request.mexicoTone === 'formal' && match.localAlt) {
        translatedText = match.localAlt;
      } else if (
        request.corridor === 'family' &&
        request.familyDialect === 'hindi_chhattisgarhi' &&
        match.localAlt
      ) {
        translatedText = match.localAlt;
      } else {
        translatedText = match.local;
      }
    } else {
      translatedText =
        request.corridor === 'family' && request.familyRole === 'kid' && match.kidFriendlyEn
          ? match.kidFriendlyEn
          : match.en;
    }

    return {
      translatedText,
      detectedSourceLocale: sourceLocale,
      resolvedTargetLocale: targetLocale,
      speaker,
      adapter: 'phrasebook',
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      culturalNote: 'Exact offline phrasebook match',
    };
  }
}

const FREE_API_MAX_CHUNK_CHARS = 400;

const FREE_API_ERROR_REGEX =
  /QUERY LENGTH LIMIT|MAX ALLOWED QUERY|MYMEMORY WARNING|PLEASE SELECT TWO DISTINCT LANGUAGES|INVALID (TARGET|SOURCE|LANGUAGE|EMAIL)|NO QUERY SPECIFIED|QUOTA/i;

/**
 * Splits long text into natural sentence/clause chunks each <= maxChars (default 400).
 * Priority: sentence boundaries (. ? ! । ;) -> clause boundaries (, : — –) -> spaces -> hard slice.
 */
export function splitTextIntoChunks(text: string, maxChars = FREE_API_MAX_CHUNK_CHARS): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const hardSlice = (segment: string): string[] => {
    const pieces: string[] = [];
    for (let i = 0; i < segment.length; i += maxChars) {
      pieces.push(segment.slice(i, i + maxChars));
    }
    return pieces;
  };

  const splitByWords = (segment: string): string[] => {
    const words = segment.split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let current = '';
    for (const word of words) {
      if (word.length > maxChars) {
        if (current) {
          out.push(current);
          current = '';
        }
        out.push(...hardSlice(word));
        continue;
      }
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length <= maxChars) {
        current = candidate;
      } else {
        if (current) out.push(current);
        current = word;
      }
    }
    if (current) out.push(current);
    return out;
  };

  const packUnits = (units: string[], overflowSplitter: (u: string) => string[]): string[] => {
    const chunks: string[] = [];
    let current = '';
    for (const rawUnit of units) {
      const unit = rawUnit.trim();
      if (!unit) continue;
      if (unit.length > maxChars) {
        if (current) {
          chunks.push(current);
          current = '';
        }
        chunks.push(...overflowSplitter(unit));
        continue;
      }
      const candidate = current ? `${current} ${unit}` : unit;
      if (candidate.length <= maxChars) {
        current = candidate;
      } else {
        if (current) chunks.push(current);
        current = unit;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  };

  const sentences = normalized.split(/(?<=[.?!।;])\s+/);
  return packUnits(sentences, (longSentence) => {
    const clauses = longSentence.split(/(?<=[,:—–])\s+/);
    return packUnits(clauses, splitByWords);
  });
}

/**
 * Real Free Translation API Adapter (MyMemory) used ONLY when no Gemini API key is configured
 * and the device is online. Automatically splits speeches >400 chars into natural sentence/clause
 * chunks so MyMemory's 500-char limit is never hit. Never returns raw API errors as translations.
 */
export class FreeTranslationApiAdapter implements TranslationAdapter {
  readonly id = 'free_api' as const;

  private async translateSingleChunk(chunk: string, langPair: string): Promise<string> {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      chunk
    )}&langpair=${encodeURIComponent(langPair)}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        throw new TranslationError(
          'api_error',
          `Free translation service returned HTTP ${response.status}. ${MISSING_KEY_MESSAGE}`
        );
      }

      const data = (await response.json()) as {
        responseStatus?: number;
        responseDetails?: string;
        responseData?: { translatedText?: string };
      };

      const rawTranslated = data?.responseData?.translatedText?.trim() ?? '';
      const decoded = decodeHtmlEntities(rawTranslated).trim();
      const statusBad = typeof data?.responseStatus === 'number' && data.responseStatus >= 400;
      const detailsText = typeof data?.responseDetails === 'string' ? data.responseDetails : '';

      if (
        !decoded ||
        statusBad ||
        FREE_API_ERROR_REGEX.test(decoded) ||
        FREE_API_ERROR_REGEX.test(detailsText)
      ) {
        throw new TranslationError(
          'api_error',
          `Free translation limit or error reached. ${MISSING_KEY_MESSAGE}`
        );
      }

      return decoded;
    } catch (err) {
      if (err instanceof TranslationError) throw err;
      throw new TranslationError('missing_key', MISSING_KEY_MESSAGE);
    } finally {
      clearTimeout(timer);
    }
  }

  async translate(request: TranslationRequest): Promise<TranslationResult> {
    const started = performance.now();
    const { sourceLocale, targetLocale, speaker } = inferDirection(request);

    const srcLang = sourceLocale.split('-')[0]; // 'en' | 'es' | 'hi'
    const dstLang = targetLocale.split('-')[0];
    const langPair = `${srcLang}|${dstLang}`;

    const chunks = splitTextIntoChunks(request.text, FREE_API_MAX_CHUNK_CHARS);
    if (chunks.length === 0) {
      throw new TranslationError('api_error', 'Nothing to translate.');
    }

    const translatedParts: string[] = [];
    for (const chunk of chunks) {
      const part = await this.translateSingleChunk(chunk, langPair);
      translatedParts.push(part);
    }

    const fullTranslation = translatedParts.join(' ').replace(/\s+/g, ' ').trim();
    const latencyMs = Math.max(1, Math.round(performance.now() - started));

    return {
      translatedText: fullTranslation,
      detectedSourceLocale: sourceLocale,
      resolvedTargetLocale: targetLocale,
      speaker,
      adapter: 'free_api',
      latencyMs,
      culturalNote:
        chunks.length > 1
          ? `Free web translation (${chunks.length} sentence chunks) — add your Gemini API key in Settings for single-pass Tú/Usted tone & accent accuracy.`
          : 'Free web translation — add your Gemini API key in Settings for Tú/Usted tone & accent accuracy.',
    };
  }
}

/**
 * BYOK Gemini API Translation Adapter using the current `@google/genai` SDK
 * and Interactions API (`interactions.create`) with structured JSON output.
 * Errors propagate cleanly — never silently replaced with fake translations.
 */
export class GeminiTranslationAdapter implements TranslationAdapter {
  readonly id = 'gemini' as const;
  private readonly apiKey: string;
  private readonly model: GeminiModelId;

  constructor(apiKey: string, model: GeminiModelId = 'gemini-3.5-flash-lite') {
    this.apiKey = apiKey.trim();
    this.model = model;
  }

  async translate(request: TranslationRequest): Promise<TranslationResult> {
    const started = performance.now();
    const ai = new GoogleGenAI({ apiKey: this.apiKey });
    const glossary = getRelevantGlossary(request);
    const inferred = inferDirection(request);

    const systemInstruction = this.buildSystemInstruction(request, glossary, inferred);
    const userPrompt = this.buildUserPrompt(request);

    const interaction = await ai.interactions.create({
      model: this.model,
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
              description: 'Natural, spoken translation ready to be read aloud.',
            },
            detectedSourceLocale: {
              type: 'string',
              enum: ['en-US', 'en-IN', 'en-GB', 'en-AU', 'es-MX', 'hi-IN'],
            },
            resolvedTargetLocale: {
              type: 'string',
              enum: ['en-US', 'en-IN', 'en-GB', 'en-AU', 'es-MX', 'hi-IN'],
            },
            culturalNote: {
              type: 'string',
              description:
                'Optional brief note (<=12 words) if a regional idiom was adapted.',
            },
          },
          required: ['translatedText', 'detectedSourceLocale', 'resolvedTargetLocale'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() ?? '';
    const latencyMs = Math.max(1, Math.round(performance.now() - started));

    if (!rawText) {
      throw new TranslationError(
        'api_error',
        'Gemini returned an empty response. Please try again.'
      );
    }

    // Strip accidental markdown JSON fences if a model wraps structured output
    const jsonCandidate = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    try {
      const parsed = JSON.parse(jsonCandidate) as {
        translatedText?: string;
        translation?: string;
        detectedSourceLocale?: LocaleCode;
        resolvedTargetLocale?: LocaleCode;
        culturalNote?: string;
      };

      const translatedText = (parsed.translatedText ?? parsed.translation ?? '').trim();
      if (!translatedText) {
        throw new Error('Missing translatedText / translation field');
      }

      const detectedSourceLocale = parsed.detectedSourceLocale ?? inferred.sourceLocale;
      const resolvedTargetLocale = parsed.resolvedTargetLocale ?? inferred.targetLocale;
      const speaker: SpeakerSide = detectedSourceLocale.startsWith('en') ? 'en' : 'local';

      return {
        translatedText,
        detectedSourceLocale,
        resolvedTargetLocale,
        speaker,
        adapter: 'gemini',
        latencyMs,
        culturalNote: parsed.culturalNote || undefined,
      };
    } catch {
      // Plain text fallback ONLY if Gemini itself answered with non-JSON text
      return {
        translatedText: rawText,
        detectedSourceLocale: inferred.sourceLocale,
        resolvedTargetLocale: inferred.targetLocale,
        speaker: inferred.speaker,
        adapter: 'gemini',
        latencyMs,
      };
    }
  }

  private buildSystemInstruction(
    request: TranslationRequest,
    glossary: GlossaryTerm[],
    inferred: { sourceLocale: LocaleCode; targetLocale: LocaleCode }
  ): string {
    const lines: string[] = [
      'You are VBridge, a real-time spoken voice interpreter.',
      'Return ONLY valid JSON matching the requested schema. Keep translations accurate, natural, conversational, and ready for Text-to-Speech.',
    ];

    if (request.corridor === 'mexico') {
      const enLocale = getResolvedEnglishLocale(request);
      const accentLabel = getEnglishAccentLabel(enLocale);
      lines.push(
        `CORRIDOR: Everyday ${accentLabel} (${enLocale}) ↔ Mexican Spanish (es-MX). Always use natural Mexican Spanish vocabulary (e.g., carro, celular, camión, gasolinera, departamento, elevador, para llevar, ahorita, con permiso) instead of Spain Castilian.`
      );
      lines.push(
        `REGIONAL ENGLISH AWARENESS: Accurately interpret US, Indian, British, and Australian English idioms (e.g., petrol→gasolina, flat→departamento, cheque/bill→la cuenta, prepone→adelantar, lift→elevador, mate→amigo, takeaway→para llevar, queue→fila, chemist→farmacia, boot→cajuela, loo→baño, arvo→por la tarde, do the needful→ayudar con esto) into natural Mexican Spanish — never stiff literal translations.`
      );
      lines.push(
        `When translating FROM Mexican Spanish INTO English, respond in natural ${accentLabel} (${enLocale}) matching the speaker's selected accent vocabulary (e.g., gas/petrol, takeout/takeaway, apartment/flat, check/bill).`
      );
      if (request.mexicoTone === 'casual') {
        lines.push(
          'REGISTER: Casual Mexican Spanish using "tú" — warm, friendly, everyday speech.'
        );
      } else if (request.mexicoTone === 'formal') {
        lines.push(
          'REGISTER: Formal polite Mexican Spanish using "usted" — suitable for doctors, banks, pharmacies, and landlords.'
        );
      } else {
        lines.push(
          'REGISTER: Direct & short everyday Mexican Spanish for loud streets, markets, and tianguis — strip filler words (um, uh, well, like, I was wondering if) and return punchy, concise, arm\'s-length readable phrasing.'
        );
      }
    } else {
      lines.push(
        'CORRIDOR: Family Bridge (India Hindi/Chhattisgarhi hi-IN ↔ Australia en-AU).'
      );
    }

    if (request.autoDetectDirection) {
      lines.push(
        'DIRECTION: Auto-detect whether the input is English or Mexican Spanish and translate to the opposite language.'
      );
    } else {
      lines.push(
        `DIRECTION LOCKED: Translate strictly from ${inferred.sourceLocale} to ${inferred.targetLocale}.`
      );
    }

    if (glossary.length > 0) {
      const glossaryLines = glossary
        .map((g) => `- "${g.term}"${g.notes ? ` (${g.notes})` : ''}`)
        .join('\n');
      lines.push(
        `PERSONAL GLOSSARY (preserve these exact names/terms verbatim without translating or altering them):\n${glossaryLines}`
      );
    }

    return lines.join('\n');
  }

  private buildUserPrompt(request: TranslationRequest): string {
    const contextText =
      request.rollingContext.length > 0
        ? `Recent conversation context (last ${request.rollingContext.length} turns — use only to resolve pronouns and continuity):\n${request.rollingContext
            .map((c, idx) => `${idx + 1}. [${c.speaker}] "${c.source}" => "${c.translated}"`)
            .join('\n')}\n\n`
        : '';

    return `${contextText}Translate this utterance accurately:\n"${request.text}"`;
  }
}

function resolveAudioMimeType(file: File): string {
  const name = file.name.toLowerCase();
  if (name.endsWith('.mp3')) return 'audio/mp3';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.m4a')) return 'audio/m4a';
  if (name.endsWith('.ogg')) return 'audio/ogg';
  if (name.endsWith('.opus')) return 'audio/opus';
  if (name.endsWith('.webm')) return 'audio/webm';
  if (name.endsWith('.aac')) return 'audio/aac';
  if (name.endsWith('.flac')) return 'audio/flac';
  if (file.type && file.type.startsWith('audio/')) return file.type;
  return 'audio/mp3';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx >= 0) {
        resolve(result.slice(commaIdx + 1));
      } else {
        reject(new Error('Could not encode audio file to base64.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read audio file.'));
    reader.readAsDataURL(file);
  });
}

interface ServerTranslateResponse {
  translatedText?: string;
  translation?: string;
  detectedTone?: string;
  altPhrase?: string;
  detectedSourceLocale?: LocaleCode;
  resolvedTargetLocale?: LocaleCode;
  latencyMs?: number;
  error?: string;
  code?: string;
}

class ServerTranslateAdapter {
  async tryTranslate(
    request: TranslationRequest,
    model: GeminiModelId,
    onPartialText?: (partial: string) => void
  ): Promise<TranslationResult | null> {
    const started = performance.now();
    const inferred = inferDirection(request);
    const accent = getResolvedEnglishLocale(request);
    const direction = request.autoDetectDirection
      ? 'auto'
      : inferred.sourceLocale === 'es-MX'
        ? 'es_to_en'
        : 'en_to_es';

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);

    try {
      const wantStream = Boolean(onPartialText);
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: request.text,
          direction,
          accent,
          tone: request.mexicoTone,
          sourceLang: inferred.sourceLocale,
          targetLang: inferred.targetLocale,
          model,
          stream: wantStream,
          rollingContext: request.rollingContext.slice(-3),
          glossaryTerms: getRelevantGlossary(request).map((g) => ({
            term: g.term,
            notes: g.notes,
          })),
        }),
      });

      const contentType = response.headers.get('content-type') ?? '';

      // SSE Streaming Path: emit partial translated tokens live into the Output Card (< 1s first words)
      if (response.ok && contentType.includes('text/event-stream') && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let accumulated = '';
        let donePayload: ServerTranslateResponse | null = null;
        let streamError: string | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            const lines = frame.split('\n');
            let eventName = 'message';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;
            try {
              const parsed = JSON.parse(dataStr) as ServerTranslateResponse & { delta?: string };
              if (eventName === 'delta' && typeof parsed.delta === 'string') {
                accumulated += parsed.delta;
                onPartialText?.(accumulated);
              } else if (eventName === 'done') {
                donePayload = parsed;
              } else if (eventName === 'error') {
                streamError = parsed.error || 'Translation unavailable, please try again.';
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }

        if (streamError) {
          throw new TranslationError('api_error', streamError);
        }

        const translatedText = (
          donePayload?.translatedText ??
          donePayload?.translation ??
          accumulated
        ).trim();
        if (!translatedText) {
          throw new TranslationError('api_error', 'Server returned an empty translation.');
        }

        const detectedSource = donePayload?.detectedSourceLocale ?? inferred.sourceLocale;
        const resolvedTarget = donePayload?.resolvedTargetLocale ?? inferred.targetLocale;
        const speaker: SpeakerSide = detectedSource.startsWith('en') ? 'en' : 'local';
        const latencyMs =
          typeof donePayload?.latencyMs === 'number' && donePayload.latencyMs > 0
            ? donePayload.latencyMs
            : Math.max(1, Math.round(performance.now() - started));

        return {
          translatedText,
          detectedSourceLocale: detectedSource,
          resolvedTargetLocale: resolvedTarget,
          speaker,
          adapter: 'gemini',
          latencyMs,
          culturalNote: donePayload?.altPhrase?.trim() || undefined,
        };
      }

      if (!contentType.includes('application/json')) {
        // Local Vite dev/preview returns HTML or empty body for /api/translate
        return null;
      }

      const payload = (await response.json()) as ServerTranslateResponse;

      if (
        response.status === 404 ||
        response.status === 405 ||
        (response.status === 503 && payload.code === 'server_unconfigured')
      ) {
        return null;
      }

      if (!response.ok) {
        throw new TranslationError(
          'api_error',
          response.status === 429
            ? 'Rate limited (429) — please wait a few seconds and retry.'
            : payload.error || `Server translation error (${response.status}).`
        );
      }

      const translatedText = (payload.translatedText ?? payload.translation ?? '').trim();
      if (!translatedText) {
        throw new TranslationError('api_error', 'Server returned an empty translation.');
      }

      const detectedSource = payload.detectedSourceLocale ?? inferred.sourceLocale;
      const resolvedTarget = payload.resolvedTargetLocale ?? inferred.targetLocale;
      const speaker: SpeakerSide = detectedSource.startsWith('en') ? 'en' : 'local';
      const latencyMs =
        typeof payload.latencyMs === 'number' && payload.latencyMs > 0
          ? payload.latencyMs
          : Math.max(1, Math.round(performance.now() - started));

      return {
        translatedText,
        detectedSourceLocale: detectedSource,
        resolvedTargetLocale: resolvedTarget,
        speaker,
        adapter: 'gemini',
        latencyMs,
        culturalNote: payload.altPhrase?.trim() || undefined,
      };
    } catch (err) {
      if (err instanceof TranslationError) throw err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new TranslationError(
          'api_error',
          'Translation timed out (12s). Please check your connection and tap Retry.'
        );
      }
      // Network/local dev where /api/translate is not mounted: fall through cleanly
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}

class TranslationOrchestrator {
  private readonly serverAdapter = new ServerTranslateAdapter();
  private readonly phrasebookAdapter = new ExactPhrasebookAdapter();
  private readonly freeApiAdapter = new FreeTranslationApiAdapter();

  async translateAudioClip(
    file: File,
    options: {
      apiKey: string;
      model: GeminiModelId;
      englishLocale: EnglishLocale;
      tone: MexicoTone;
    }
  ): Promise<AudioTranslationResult> {
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
    if (!isOnline) {
      throw new TranslationError(
        'offline',
        'You are offline. Reconnect to analyze voice notes with Live AI.'
      );
    }

    const maxBytes = 14 * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new TranslationError(
        'api_error',
        'Audio file is too large (max 14 MB for inline voice note analysis).'
      );
    }

    const started = performance.now();
    const base64Audio = await fileToBase64(file);
    const mimeType = resolveAudioMimeType(file);
    const trimmedKey = options.apiKey.trim();

    // Default zero-setup path: route straight to Vercel serverless /api/translate-audio
    if (!trimmedKey) {
      try {
        const response = await fetch('/api/translate-audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64Audio,
            mimeType,
            englishLocale: options.englishLocale,
            tone: options.tone,
          }),
        });
        const contentType = response.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) {
          throw new TranslationError(
            'api_error',
            'Voice note translation requires the live Vercel backend (/api/translate-audio).'
          );
        }
        const payload = (await response.json()) as {
          transcript?: string;
          translatedText?: string;
          suggestedReplies?: string[];
          detectedVoiceGender?: VoiceGender;
          latencyMs?: number;
          error?: string;
        };
        if (!response.ok) {
          throw new TranslationError(
            'api_error',
            payload.error || `Audio translation failed (${response.status}).`
          );
        }
        const latencyMs =
          typeof payload.latencyMs === 'number' && payload.latencyMs > 0
            ? payload.latencyMs
            : Math.max(1, Math.round(performance.now() - started));
        return {
          transcript: (payload.transcript ?? '').trim() || '(No clear speech detected)',
          translatedText:
            (payload.translatedText ?? '').trim() ||
            (payload.transcript ?? '').trim() ||
            '(No clear speech detected)',
          suggestedReplies: Array.isArray(payload.suggestedReplies)
            ? payload.suggestedReplies.slice(0, 2)
            : [],
          detectedVoiceGender: payload.detectedVoiceGender ?? 'unknown',
          latencyMs,
          fileName: file.name,
        };
      } catch (err) {
        if (err instanceof TranslationError) throw err;
        throw new TranslationError(
          'api_error',
          err instanceof Error ? err.message : 'Could not reach /api/translate-audio.'
        );
      }
    }

    const accentLabel = getEnglishAccentLabel(options.englishLocale);
    const registerText =
      options.tone === 'formal' ? 'polite formal "usted"' : 'friendly casual "tú"';

    const ai = new GoogleGenAI({ apiKey: trimmedKey });
    try {
      const interaction = await ai.interactions.create({
        model: options.model,
        store: false,
        system_instruction: [
          'You are VBridge, transcribing and translating Mexican Spanish phone calls and WhatsApp voice notes.',
          `Translate naturally into ${accentLabel} (${options.englishLocale}) using accent-appropriate vocabulary.`,
          `Provide 2 short, practical suggested Mexican Spanish (es-MX) replies using ${registerText}.`,
          'Return ONLY valid JSON matching the requested schema.',
        ].join('\n'),
        input: [
          {
            type: 'text',
            text: `Transcribe this Spanish audio message accurately, translate it into ${accentLabel}, and suggest 2 short natural es-MX replies.`,
          },
          {
            type: 'audio',
            data: base64Audio,
            mime_type: mimeType,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              transcript: {
                type: 'string',
                description: 'Original Spanish transcription of the audio clip.',
              },
              translatedText: {
                type: 'string',
                description: `Natural English translation matching ${accentLabel}.`,
              },
              suggestedReplies: {
                type: 'array',
                items: { type: 'string' },
                description: '1 to 2 short suggested replies in Mexican Spanish (es-MX).',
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
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      if (!rawText) {
        throw new TranslationError(
          'api_error',
          'Gemini returned an empty response for this audio clip.'
        );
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
        detectedVoiceGender?: VoiceGender;
      };

      const transcript = (parsed.transcript ?? '').trim();
      const translatedText = (parsed.translatedText ?? parsed.translation ?? '').trim();
      if (!transcript && !translatedText) {
        throw new TranslationError(
          'api_error',
          'Could not extract transcript or translation from Gemini audio response.'
        );
      }

      const replies = Array.isArray(parsed.suggestedReplies)
        ? parsed.suggestedReplies.map((r) => String(r).trim()).filter(Boolean).slice(0, 2)
        : [];

      return {
        transcript: transcript || '(No clear speech detected)',
        translatedText: translatedText || transcript,
        suggestedReplies: replies,
        detectedVoiceGender: parsed.detectedVoiceGender ?? 'unknown',
        latencyMs,
        fileName: file.name,
      };
    } catch (err) {
      if (err instanceof TranslationError) throw err;
      const message = err instanceof Error ? err.message : 'Audio translation failed.';
      throw new TranslationError('api_error', `Gemini audio error: ${message}`);
    }
  }

  async translateLiveAudioBlob(
    blob: Blob,
    options: {
      direction: 'auto' | 'en_to_es' | 'es_to_en';
      englishLocale: EnglishLocale;
      tone: MexicoTone;
      timeoutMs?: number;
    }
  ): Promise<{
    transcript: string;
    translatedText: string;
    detectedSourceLocale: LocaleCode;
    resolvedTargetLocale: LocaleCode;
    speaker: SpeakerSide;
    detectedVoiceGender: VoiceGender;
    latencyMs: number;
  }> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new TranslationError(
        'offline',
        'You are offline. Reconnect to translate spoken audio.'
      );
    }
    if (blob.size < 400) {
      throw new TranslationError(
        'api_error',
        'No clear speech captured. Speak closer to the microphone and try again.'
      );
    }

    const started = performance.now();
    const mimeType = (blob.type || 'audio/webm').split(';')[0].trim().toLowerCase() || 'audio/webm';
    const file = new File([blob], 'live-utterance', { type: mimeType });
    const base64Audio = await fileToBase64(file);

    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? 25_000;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch('/api/translate-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          audioBase64: base64Audio,
          mimeType,
          direction: options.direction,
          englishLocale: options.englishLocale,
          tone: options.tone,
        }),
      });

      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        throw new TranslationError(
          'api_error',
          'Live audio translation requires the deployed backend (/api/translate-audio).'
        );
      }

      const payload = (await response.json()) as {
        transcript?: string;
        translatedText?: string;
        detectedSourceLocale?: LocaleCode;
        resolvedTargetLocale?: LocaleCode;
        detectedVoiceGender?: VoiceGender;
        latencyMs?: number;
        error?: string;
      };

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new TranslationError(
            'api_error',
            payload.error || `Gemini API key rejected (HTTP ${response.status}).`
          );
        }
        throw new TranslationError(
          'api_error',
          response.status === 429
            ? 'Rate limited (429) — wait a few seconds and tap Retry.'
            : payload.error || `Audio translation failed (HTTP ${response.status}).`
        );
      }

      const transcript = (payload.transcript ?? '').trim();
      const translatedText = (payload.translatedText ?? '').trim();
      if (!transcript && !translatedText) {
        throw new TranslationError(
          'api_error',
          'No clear speech detected in the recording. Please try speaking again.'
        );
      }

      const detectedSourceLocale: LocaleCode =
        payload.detectedSourceLocale ??
        (options.direction === 'en_to_es' ? options.englishLocale : 'es-MX');
      const resolvedTargetLocale: LocaleCode =
        payload.resolvedTargetLocale ??
        (options.direction === 'en_to_es' ? 'es-MX' : options.englishLocale);
      const speaker: SpeakerSide = detectedSourceLocale.startsWith('en') ? 'en' : 'local';
      const latencyMs =
        typeof payload.latencyMs === 'number' && payload.latencyMs > 0
          ? payload.latencyMs
          : Math.max(1, Math.round(performance.now() - started));

      return {
        transcript: transcript || translatedText,
        translatedText: translatedText || transcript,
        detectedSourceLocale,
        resolvedTargetLocale,
        speaker,
        detectedVoiceGender: payload.detectedVoiceGender ?? 'unknown',
        latencyMs,
      };
    } catch (err) {
      if (err instanceof TranslationError) throw err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        const secs = Math.round(timeoutMs / 1000);
        throw new TranslationError(
          'api_error',
          `Audio translation timed out (${secs}s). Tap Retry to send again.`
        );
      }
      throw new TranslationError(
        'api_error',
        err instanceof Error ? err.message : 'Could not reach /api/translate-audio.'
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  async translate(
    request: TranslationRequest,
    options: {
      apiKey: string;
      model: GeminiModelId;
      onPartialText?: (partial: string) => void;
    }
  ): Promise<TranslationResult> {
    const trimmedKey = options.apiKey.trim();
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

    // 1. Optional BYOK override: if the user saved their own Gemini API key in Settings, use it directly.
    if (trimmedKey.length > 0) {
      if (!isOnline) {
        throw new TranslationError(
          'offline',
          'You are offline. Reconnect to translate with Live Gemini AI.'
        );
      }
      try {
        const gemini = new GeminiTranslationAdapter(trimmedKey, options.model);
        return await gemini.translate(request);
      } catch (err) {
        if (err instanceof TranslationError) throw err;
        const message =
          err instanceof Error
            ? err.message
            : 'Gemini API request failed.';
        throw new TranslationError('api_error', `Gemini API error: ${message}`);
      }
    }

    // 2. Default zero-setup backend: call Vercel serverless /api/translate (SSE streaming when onPartialText given).
    if (isOnline) {
      const serverResult = await this.serverAdapter.tryTranslate(
        request,
        options.model,
        options.onPartialText
      );
      if (serverResult) {
        return serverResult;
      }
    }

    // 3. Offline or local dev (without /api/translate): check exact 1-to-1 phrasebook matches first.
    const exactMatch = this.phrasebookAdapter.findExact(request);
    if (exactMatch) {
      return exactMatch;
    }

    // 4. Online local-dev fallback: real chunked free translation API (MyMemory, <= 400-char chunks).
    if (isOnline) {
      return await this.freeApiAdapter.translate(request);
    }

    // 5. Offline & not an exact phrasebook match: NEVER guess or invent a translation.
    throw new TranslationError('missing_key', MISSING_KEY_MESSAGE);
  }

  async testApiKey(
    apiKey: string,
    model: GeminiModelId
  ): Promise<{ ok: boolean; latencyMs: number; message: string }> {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      return { ok: false, latencyMs: 0, message: 'Enter a Gemini API key first.' };
    }
    const started = performance.now();
    try {
      const ai = new GoogleGenAI({ apiKey: trimmed });
      const res = await ai.interactions.create({
        model,
        input: 'Reply with the single word: ready',
        store: false,
      });
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      return {
        ok: Boolean(res.output_text),
        latencyMs,
        message: `Connected to ${model} (${latencyMs} ms).`,
      };
    } catch (err) {
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      return {
        ok: false,
        latencyMs,
        message: err instanceof Error ? err.message : 'Could not reach Gemini API.',
      };
    }
  }
}

export const translationService = new TranslationOrchestrator();
