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

interface GroupDiarizeBody {
  audioBase64?: string;
  mimeType?: string;
  targetLang?: string;
  knownSpeakers?: string[];
  accent?: 'en-US' | 'en-IN' | 'en-GB' | 'en-AU';
  tone?: 'casual' | 'formal' | 'direct';
  voiceSampleBase64?: string;
  voiceSampleMimeType?: string;
}

export interface DiarizedTurn {
  speakerId: string;
  speakerLabel: string;
  originalText: string;
  translatedText: string;
  language: string;
  overlap: boolean;
  unclear: boolean;
}

const MAX_BASE64_LENGTH = 14 * 1024 * 1024; // ~10MB audio payload safety cap
const MIN_BASE64_LENGTH = 350; // Tiny/empty audio chunks treated as silence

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

function parseBody(raw: unknown): GroupDiarizeBody {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as GroupDiarizeBody;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') {
    return raw as GroupDiarizeBody;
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
      error: 'Server diarization service is not configured (missing GEMINI_API_KEY).',
      code: 'server_unconfigured',
    });
    return;
  }

  const body = parseBody(req.body);
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';

  // Handle empty or silent chunks gracefully without wasting tokens
  if (!audioBase64 || audioBase64.length < MIN_BASE64_LENGTH) {
    res.status(200).json({ turns: [], latencyMs: 1 });
    return;
  }

  if (audioBase64.length > MAX_BASE64_LENGTH) {
    res.status(400).json({ error: 'Audio chunk exceeds maximum allowed size.' });
    return;
  }

  const mimeType = sanitizeMimeType(body.mimeType);
  const accent =
    body.accent === 'en-IN' ||
    body.accent === 'en-GB' ||
    body.accent === 'en-AU' ||
    body.accent === 'en-US'
      ? body.accent
      : 'en-US';
  const accentName = accentDisplayName(accent);
  const tone =
    body.tone === 'formal' || body.tone === 'direct' || body.tone === 'casual'
      ? body.tone
      : 'casual';
  const targetLang =
    typeof body.targetLang === 'string' && body.targetLang.trim()
      ? body.targetLang.trim()
      : accent;

  const knownSpeakers = Array.isArray(body.knownSpeakers)
    ? body.knownSpeakers
        .map((s) => String(s).trim())
        .filter(Boolean)
        .slice(0, 10)
    : [];

  const hasVoiceSample =
    typeof body.voiceSampleBase64 === 'string' &&
    body.voiceSampleBase64.trim().length >= MIN_BASE64_LENGTH &&
    body.voiceSampleBase64.trim().length <= MAX_BASE64_LENGTH;

  const registerInstruction =
    tone === 'formal'
      ? 'Use polite formal Mexican Spanish ("usted") when translating into Spanish.'
      : tone === 'direct'
        ? 'Use concise, direct Mexican Spanish when translating into Spanish.'
        : 'Use natural everyday Mexican Spanish ("tú") when translating into Spanish.';

  const systemInstruction = [
    'You are VBridge Group Diarization Engine — a real-time multi-speaker audio transcriber and interpreter for English ↔ Mexican Spanish (es-MX).',
    'STRICT SPEAKER SEPARATION RULES:',
    '1. Auto-detect and separate every distinct speaker in the audio clip using speakerId values "S1", "S2", "S3", "S4", "S5" (and speakerLabel "Speaker 1", "Speaker 2", etc.).',
    knownSpeakers.length > 0
      ? `2. Known participant names/labels in this conversation: ${knownSpeakers.join(', ')}. Use matching labels if clearly identifiable; otherwise use "Speaker 1", "Speaker 2", etc.`
      : '2. Keep speaker IDs consistent within the clip ("S1", "S2", "S3", ...).',
    hasVoiceSample
      ? '3. A 4-second reference voice sample for the primary user ("Me") is attached first. Whenever the voice in the main audio clearly matches that reference sample, tag that turn with speakerId "Me" and speakerLabel "Me".'
      : '3. Distinguish voices by pitch, timbre, and cadence.',
    '4. OVERLAP / CROSSTALK RULE: NEVER merge two overlapping voices into one mashed sentence. When two or more people speak simultaneously, split them into separate turn objects in order of dominance/clarity and set "overlap": true on every overlapping turn.',
    '5. UNCLEAR AUDIO RULE: If a segment is too garbled, distant, or noisy to transcribe reliably, set "unclear": true and return only what was clearly heard (or "[unclear overlap]") — NEVER invent or hallucinate words.',
    '6. SILENCE RULE: If the clip contains only silence, breathing, clinking dishes, or background noise with no intelligible speech, return { "turns": [] }.',
    `7. TRANSLATION: Translate Mexican Spanish (es-MX) into natural ${accentName} (${targetLang}), and translate English into natural Mexican Spanish (es-MX). ${registerInstruction}`,
    'Return ONLY valid JSON matching the exact requested schema.',
  ].join('\n');

  const inputParts: Array<
    | { type: 'text'; text: string }
    | { type: 'audio'; data: string; mime_type: string }
  > = [];

  if (hasVoiceSample && body.voiceSampleBase64) {
    inputParts.push({
      type: 'text',
      text: 'Reference voice sample for speaker "Me" (do NOT transcribe this sample — use it only to recognize "Me" in the main group audio below):',
    });
    inputParts.push({
      type: 'audio',
      data: body.voiceSampleBase64.trim(),
      mime_type: sanitizeMimeType(body.voiceSampleMimeType),
    });
  }

  inputParts.push({
    type: 'text',
    text: `Transcribe, diarize, and translate this group conversation segment (English ${accentName} ↔ Mexican Spanish es-MX). Return { "turns": [] } on silence.`,
  });
  inputParts.push({
    type: 'audio',
    data: audioBase64,
    mime_type: mimeType,
  });

  const started = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      store: false,
      system_instruction: systemInstruction,
      input: inputParts,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            turns: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  speakerId: {
                    type: 'string',
                    description: 'Short speaker ID: S1, S2, S3, S4, S5, or Me.',
                  },
                  speakerLabel: {
                    type: 'string',
                    description: 'Display label such as Speaker 1, Speaker 2, or Me.',
                  },
                  originalText: {
                    type: 'string',
                    description: 'Exact heard utterance, or "[unclear overlap]" if unintelligible.',
                  },
                  translatedText: {
                    type: 'string',
                    description: 'Natural translation into the opposite language.',
                  },
                  language: {
                    type: 'string',
                    description: 'Detected source BCP-47 language, e.g. es-MX or en-US.',
                  },
                  overlap: {
                    type: 'boolean',
                    description: 'True if another person spoke simultaneously during this turn.',
                  },
                  unclear: {
                    type: 'boolean',
                    description: 'True if audio was garbled/noisy and reliability is low.',
                  },
                },
                required: [
                  'speakerId',
                  'speakerLabel',
                  'originalText',
                  'translatedText',
                  'language',
                  'overlap',
                  'unclear',
                ],
              },
            },
          },
          required: ['turns'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() ?? '';
    const latencyMs = Math.max(1, Date.now() - started);

    if (!rawText) {
      res.status(200).json({ turns: [], latencyMs });
      return;
    }

    const jsonCandidate = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let parsed: { turns?: unknown[] } = { turns: [] };
    try {
      parsed = JSON.parse(jsonCandidate) as { turns?: unknown[] };
    } catch {
      res.status(200).json({ turns: [], latencyMs });
      return;
    }

    const rawTurns = Array.isArray(parsed.turns) ? parsed.turns : [];
    const normalizedTurns: DiarizedTurn[] = rawTurns
      .map((item, idx): DiarizedTurn | null => {
        if (!item || typeof item !== 'object') return null;
        const t = item as Record<string, unknown>;
        const originalText = String(t.originalText ?? '').trim();
        const translatedText = String(t.translatedText ?? '').trim();
        if (!originalText && !translatedText) return null;

        const speakerId = String(t.speakerId ?? `S${idx + 1}`).trim() || `S${idx + 1}`;
        const speakerLabel =
          String(t.speakerLabel ?? (speakerId === 'Me' ? 'Me' : `Speaker ${speakerId.replace(/^S/i, '') || idx + 1}`)).trim();
        const language = String(t.language ?? 'es-MX').trim() || 'es-MX';
        const overlap = Boolean(t.overlap);
        const unclear = Boolean(t.unclear);

        return {
          speakerId,
          speakerLabel,
          originalText: originalText || '[unclear overlap]',
          translatedText: translatedText || originalText || '[unclear overlap]',
          language,
          overlap,
          unclear,
        };
      })
      .filter((t): t is DiarizedTurn => t !== null);

    res.status(200).json({ turns: normalizedTurns, latencyMs });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Group diarization request failed.';
    res.status(502).json({ error: message });
  }
}
