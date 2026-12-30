import { GoogleGenAI } from '@google/genai';
import {
  MAX_AUDIO_BASE64_CHARS,
  VercelRequestLike,
  VercelResponseLike,
  enforceApiSecurity,
  sanitizeOutputText,
} from './_security.js';

interface EnrollSpeakerBody {
  audioBase64?: string;
  mimeType?: string;
  existingNames?: string[];
}

const MAX_BASE64_LENGTH = Math.min(6 * 1024 * 1024, MAX_AUDIO_BASE64_CHARS);
const MIN_BASE64_LENGTH = 350;

function parseBody(raw: unknown): EnrollSpeakerBody {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as EnrollSpeakerBody;
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object') {
    return raw as EnrollSpeakerBody;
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

function makeSpeakerId(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 8);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SPK_${slug || 'USER'}_${rand}`;
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  if (!enforceApiSecurity(req, res, { routeName: 'enroll-speaker', maxRequestsPerMin: 20 })) {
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
    res.status(400).json({
      error: 'Voice sample was too short or silent. Please speak clearly for 4–5 seconds.',
    });
    return;
  }

  if (audioBase64.length > MAX_BASE64_LENGTH) {
    res.status(413).json({ error: 'Voice sample exceeds maximum allowed size.' });
    return;
  }

  const mimeType = sanitizeMimeType(body.mimeType);
  const existingNames = Array.isArray(body.existingNames)
    ? body.existingNames.map((n) => String(n).trim()).filter(Boolean)
    : [];

  const systemInstruction = [
    'You are VBridge Voice Enrollment Analyzer.',
    'Listen carefully to the 4–5 second voice sample where a speaker introduces themselves (e.g., "My name is Suman, I am Sandeep\'s friend" or "Me llamo Carlos, soy amigo de Ana").',
    '1. Extract the speaker\'s FIRST NAME (or preferred short name) cleanly capitalized (e.g., "Suman", "Carlos"). If no name is clearly spoken, return "Speaker " + next number.',
    '2. Write a concise, objective 1-sentence acoustic voiceProfile describing pitch range (low/medium/high), timbre (warm/crisp/deep/bright), speaking pace, and accent/language cues so a diarizer can recognize this speaker later.',
    existingNames.length > 0
      ? `Already enrolled speaker names: ${existingNames.join(', ')}. Avoid returning an exact duplicate unless the speaker clearly gave that name.`
      : '',
    'Return ONLY valid JSON with keys: {"name":"...","voiceProfile":"..."}.',
  ]
    .filter(Boolean)
    .join('\n');

  const started = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const envModel = process.env.GEMINI_MODEL?.trim();
    const candidateModels = Array.from(
      new Set(
        [envModel, 'gemini-3.5-flash-lite', 'gemini-3.5-flash'].filter(
          (m): m is string => Boolean(m)
        )
      )
    );

    let rawText = '';
    let lastErr: unknown = null;
    for (const candidateModel of candidateModels) {
      try {
        const genRes = await ai.models.generateContent({
          model: candidateModel,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: 'Extract the speaker name and concise vocal profile from this 4–5 second enrollment sample.',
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
          `[enroll-speaker] generateContent model=${candidateModel} failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }

      try {
        const interaction = await ai.interactions.create({
          model: candidateModel,
          store: false,
          system_instruction: systemInstruction,
          input: [
            {
              type: 'text',
              text: 'Extract the speaker name and concise vocal profile from this 4–5 second enrollment sample.',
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
          `[enroll-speaker] interactions.create model=${candidateModel} failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    if (!rawText) {
      throw lastErr ?? new Error('Empty response from Gemini speaker enrollment.');
    }
    const latencyMs = Math.max(1, Date.now() - started);

    const jsonCandidate = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const parsed = JSON.parse(jsonCandidate) as { name?: string; voiceProfile?: string };
    const baseName =
      sanitizeOutputText(parsed.name ?? '', 28) || `Speaker ${existingNames.length + 1}`;
    const existingLower = new Set(existingNames.map((n) => n.toLowerCase()));
    let extractedName = baseName;
    if (existingLower.has(extractedName.toLowerCase())) {
      let suffix = 2;
      while (existingLower.has(`${baseName} (${suffix})`.toLowerCase())) {
        suffix += 1;
      }
      extractedName = `${baseName} (${suffix})`;
    }
    const voiceProfile =
      sanitizeOutputText(parsed.voiceProfile ?? '', 240) ||
      'Natural conversational voice sample.';

    res.status(200).json({
      speakerId: makeSpeakerId(extractedName),
      name: extractedName,
      voiceProfile,
      latencyMs,
    });
  } catch {
    res.status(502).json({ error: 'Translation unavailable, please try again.' });
  }
}
