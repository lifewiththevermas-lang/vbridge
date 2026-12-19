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

interface EnrolledSpeakerPayload {
  speakerId?: string;
  name?: string;
  voiceProfile?: string;
  sampleAudioBase64?: string;
  sampleMimeType?: string;
}

interface GroupDiarizeBody {
  audioBase64?: string;
  mimeType?: string;
  targetLang?: string;
  autoDetectLanguage?: boolean;
  knownSpeakers?: string[];
  enrolledSpeakers?: EnrolledSpeakerPayload[];
  accent?: 'en-US' | 'en-IN' | 'en-GB' | 'en-AU';
  tone?: 'casual' | 'formal' | 'direct';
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

const MAX_BASE64_LENGTH = 14 * 1024 * 1024;
const MIN_BASE64_LENGTH = 350;
const MAX_INLINE_AUDIO_REFS = 7; // Support full audio refs for up to 7-speaker tables
const MAX_TOTAL_REF_BASE64_BYTES = 2.6 * 1024 * 1024;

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
    res.status(413).json({ error: 'Audio chunk exceeds maximum allowed size.' });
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

  const enrolled = Array.isArray(body.enrolledSpeakers)
    ? body.enrolledSpeakers
        .map((s, idx) => ({
          speakerId: String(s?.speakerId ?? `SPK_${idx + 1}`).trim(),
          name: String(s?.name ?? '').trim(),
          voiceProfile: String(s?.voiceProfile ?? '').trim(),
          sampleAudioBase64:
            typeof s?.sampleAudioBase64 === 'string' ? s.sampleAudioBase64.trim() : '',
          sampleMimeType: sanitizeMimeType(s?.sampleMimeType),
        }))
        .filter((s) => s.name.length > 0)
        .slice(0, 20)
    : [];

  const registerInstruction =
    tone === 'formal'
      ? 'Use polite formal Mexican Spanish ("usted") when translating into Spanish.'
      : tone === 'direct'
        ? 'Use concise, direct Mexican Spanish when translating into Spanish.'
        : 'Use natural everyday Mexican Spanish ("tú") when translating into Spanish.';

  const enrolledRosterBlock =
    enrolled.length > 0
      ? [
          'ENROLLED SPEAKERS ROSTER (compare every voice in the main audio against these enrolled speakers):',
          ...enrolled.map(
            (s, i) =>
              `  ${i + 1}. speakerId="${s.speakerId}", speakerLabel="${s.name}"${s.voiceProfile ? ` — Voice profile: ${s.voiceProfile}` : ''}`
          ),
        ].join('\n')
      : 'No speakers enrolled yet. Label distinct voices automatically as speakerId="GUEST_1" / speakerLabel="Guest 1", speakerId="GUEST_2" / speakerLabel="Guest 2", etc.';

  const autoDetectLanguage = body.autoDetectLanguage !== false;

  const systemInstruction = [
    'You are VBridge Hands-Free Automatic Voice-Recognition Group Diarizer for bilingual English ↔ Mexican Spanish (es-MX) conversations.',
    enrolledRosterBlock,
    'STRICT SPEAKER RECOGNITION, AUTO-LANGUAGE & SEPARATION RULES:',
    '1. AUTO-DETECT LANGUAGE PER TURN: Automatically detect whether each turn is spoken in English (return language="' + accent + '") or Mexican Spanish (return language="es-MX"). A single 7-second clip may contain BOTH English and Spanish turns from different speakers.',
    autoDetectLanguage
      ? `2. BIDIRECTIONAL AUTO-TRANSLATION: Automatically translate every Mexican Spanish turn into natural ${accentName} (${targetLang}), AND automatically translate every English turn into natural Mexican Spanish (es-MX) in the SAME session. ${registerInstruction}`
      : `2. TRANSLATION: Translate Mexican Spanish (es-MX) into natural ${accentName} (${targetLang}), and English into natural Mexican Spanish (es-MX). ${registerInstruction}`,
    '3. VOICE MATCHING: Automatically compare every spoken voice in the main conversation audio against the enrolled speakers (using both their attached reference voice clips and their vocal profiles). When matched, ALWAYS use that speaker\'s exact speakerId and speakerLabel (e.g., speakerLabel="Suman", speakerLabel="Linda") — switching automatically as speakers take turns.',
    '4. UNENROLLED VOICES: If an unenrolled voice speaks, NEVER drop their speech and NEVER force-match them to a wrong enrolled name — assign a clean fallback speakerId="GUEST_1" / speakerLabel="Guest 1", "Guest 2", etc.',
    '5. SHORT INTERJECTIONS & RAPID BANTER: NEVER skip or drop fast 1–2 word interjections ("¡Exacto!", "Wait, really?", "No manches", "Totally", "Órale", "¡Salud!"). Emit each interjection as its own turn in chronological order with the right speaker.',
    '6. SPANGLISH & REGIONAL IDIOMS: Accurately handle mid-sentence Spanglish code-switching, Indian English idioms ("prepone"→adelantar, "shift to"→cambiar a), British English ("cheers", "mate"), and casual Mexican Spanish ("ahorita", "órale", "pues", "no manches").',
    '7. NUMBERS, CURRENCY & ADDRESSES RULE: Preserve ALL digits, prices ($450 pesos), decimals (1.5 kilos), times (7:30 pm), dates, phone numbers, and street names verbatim — NEVER alter, round, or omit numbers.',
    '8. OVERLAP / CROSSTALK RULE: NEVER merge two overlapping voices into one mashed sentence. When two or more people speak simultaneously, split them into separate turn objects in order of dominance/clarity and set "overlap": true on every overlapping turn.',
    '9. UNCLEAR AUDIO RULE: If a segment is too garbled, distorted, or noisy (e.g., 4-way shouting/laughter) to transcribe reliably, set "unclear": true and return only what was clearly heard (or "[unclear overlap]") — NEVER invent or hallucinate words.',
    '10. SILENCE & PARTY NOISE RULE: If the main conversation audio contains only music, clinking glasses, laughter without words, breathing, or silence, return { "turns": [] }.',
    'Return ONLY valid JSON matching the exact requested schema.',
  ].join('\n');

  const inputParts: Array<
    | { type: 'text'; text: string }
    | { type: 'audio'; data: string; mime_type: string }
  > = [];

  // Attach lightweight reference audio clips for enrolled speakers (capped for payload safety)
  let attachedAudioCount = 0;
  let totalRefBytes = 0;
  for (const sp of enrolled) {
    if (
      attachedAudioCount < MAX_INLINE_AUDIO_REFS &&
      sp.sampleAudioBase64.length >= MIN_BASE64_LENGTH &&
      sp.sampleAudioBase64.length <= 1.2 * 1024 * 1024 &&
      totalRefBytes + sp.sampleAudioBase64.length <= MAX_TOTAL_REF_BASE64_BYTES
    ) {
      inputParts.push({
        type: 'text',
        text: `Reference voice sample for enrolled speaker "${sp.name}" (speakerId="${sp.speakerId}"). Do NOT transcribe this reference sample — use it only to recognize "${sp.name}" in the main audio below:`,
      });
      inputParts.push({
        type: 'audio',
        data: sp.sampleAudioBase64,
        mime_type: sp.sampleMimeType,
      });
      attachedAudioCount += 1;
      totalRefBytes += sp.sampleAudioBase64.length;
    }
  }

  inputParts.push({
    type: 'text',
    text: `MAIN GROUP CONVERSATION AUDIO — identify speakers automatically, split any overlapping voices into separate turns with overlap=true, translate between ${accentName} and Mexican Spanish (es-MX), and return { "turns": [] } on silence:`,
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
                    description: 'Matched enrolled speakerId (e.g. SPK_SUMAN_...) or GUEST_1 / GUEST_2.',
                  },
                  speakerLabel: {
                    type: 'string',
                    description: 'Matched enrolled speaker name (e.g. "Suman") or "Guest 1".',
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
                    description: 'True if multiple speakers spoke simultaneously during this turn.',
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

        const speakerId = String(t.speakerId ?? `GUEST_${idx + 1}`).trim() || `GUEST_${idx + 1}`;
        const speakerLabel =
          String(t.speakerLabel ?? `Guest ${idx + 1}`).trim() || `Guest ${idx + 1}`;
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
