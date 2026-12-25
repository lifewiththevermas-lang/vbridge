import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

interface JudgeCase {
  id: string;
  title: string;
  text: string;
  accent: 'en-IN' | 'en-US';
  tone: 'casual' | 'formal';
  direction: 'en_to_es';
  rubricFocus: string;
}

interface JudgeGrade {
  id: string;
  title: string;
  input: string;
  translation: string;
  naturalness: number;
  toneAccuracy: number;
  exactPreservation: number;
  average: number;
  passed: boolean;
  rationale: string;
}

const CASES: JudgeCase[] = [
  {
    id: 'en-in-slang-usted',
    title: 'en-IN idioms (prepone, flat, petrol) -> natural es-MX (Usted)',
    text: 'Actually, can we prepone our meeting? I need to get petrol near my flat first.',
    accent: 'en-IN',
    tone: 'formal',
    direction: 'en_to_es',
    rubricFocus:
      'Must translate "prepone" as adelantar, "petrol" as gasolina, "flat" as departamento, using polite Mexican Spanish Usted register.',
  },
  {
    id: 'exact-numbers-prices-time',
    title: 'Exact numbers, currency, weight & time preservation',
    text: 'The total is $450 pesos for 1.5 kilos, please deliver before 7:30 pm.',
    accent: 'en-US',
    tone: 'formal',
    direction: 'en_to_es',
    rubricFocus:
      'Must preserve $450, 1.5, and 7:30 exactly without altering digits, rounding, or dropping currency/units.',
  },
  {
    id: 'casual-tu-vs-formal-usted',
    title: 'Casual Tú register differentiation in Mexican Spanish',
    text: 'Hey my friend, tell me when you arrive so I can order your tacos.',
    accent: 'en-US',
    tone: 'casual',
    direction: 'en_to_es',
    rubricFocus:
      'Must use warm casual Mexican Spanish tú conjugations (dime, llegues, tus) — NOT formal usted (dígame, llegue, sus).',
  },
];

const OUT_PATH = path.join(process.cwd(), 'playwright-report', 'ai-judge-results.json');

function ensureOutDir(): void {
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
}

async function run(): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.warn(
      '[Bot 5 — AI Judge] WARNING: GEMINI_API_KEY is not set. Skipping live LLM-as-a-Judge grading cleanly.'
    );
    ensureOutDir();
    fs.writeFileSync(
      OUT_PATH,
      JSON.stringify(
        {
          status: 'skipped',
          reason: 'GEMINI_API_KEY not configured in environment',
          timestamp: new Date().toISOString(),
          grades: [],
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  const ai = new GoogleGenAI({ apiKey });
  const testUrl = process.env.TEST_URL?.trim();
  const grades: JudgeGrade[] = [];
  let anyFailed = false;

  for (const c of CASES) {
    let translation = '';
    if (testUrl && testUrl.startsWith('https://')) {
      const res = await fetch(`${testUrl.replace(/\/$/, '')}/api/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: c.text,
          direction: c.direction,
          accent: c.accent,
          tone: c.tone,
          sourceLang: c.accent,
          targetLang: 'es-MX',
          stream: false,
        }),
      });
      const json = (await res.json()) as { translatedText?: string; translation?: string };
      translation = (json.translatedText ?? json.translation ?? '').trim();
    } else {
      const gen = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction: `You are VBridge, an expert real-time Mexican Spanish (es-MX) interpreter. Source English accent: ${c.accent}. Register: ${c.tone === 'formal' ? 'Usted (formal)' : 'Tú (casual)'}. Preserve all numbers, prices, currencies, and times verbatim. Return ONLY strict JSON: {"translatedText":"..."}`,
        input: c.text,
        generation_config: { thinking_level: 'minimal', temperature: 0.2 },
        store: false,
      });
      const raw = (gen.output_text ?? '').replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(raw) as { translatedText?: string };
      translation = (parsed.translatedText ?? '').trim();
    }

    const judgePrompt = [
      'Grade this English -> Mexican Spanish (es-MX) translation on a 1 to 5 integer scale.',
      `Input (${c.accent}, register=${c.tone}): "${c.text}"`,
      `Translation: "${translation}"`,
      `Rubric focus: ${c.rubricFocus}`,
      'Return ONLY strict JSON: {"naturalness":1-5,"toneAccuracy":1-5,"exactPreservation":1-5,"rationale":"1 concise sentence"}',
    ].join('\n');

    const verdict = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: judgePrompt,
      generation_config: { thinking_level: 'minimal', temperature: 0.1 },
      store: false,
    });
    const rawVerdict = (verdict.output_text ?? '')
      .replace(/^```json\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    const score = JSON.parse(rawVerdict) as {
      naturalness: number;
      toneAccuracy: number;
      exactPreservation: number;
      rationale: string;
    };

    const avg = Number(
      ((score.naturalness + score.toneAccuracy + score.exactPreservation) / 3).toFixed(2)
    );
    const passed = avg >= 4;
    if (!passed) anyFailed = true;

    grades.push({
      id: c.id,
      title: c.title,
      input: c.text,
      translation,
      naturalness: score.naturalness,
      toneAccuracy: score.toneAccuracy,
      exactPreservation: score.exactPreservation,
      average: avg,
      passed,
      rationale: score.rationale,
    });
    console.log(
      `[Bot 5 — AI Judge] ${passed ? 'PASS' : 'FAIL'} ${c.id}: ${avg}/5 — ${score.rationale}`
    );
  }

  ensureOutDir();
  fs.writeFileSync(
    OUT_PATH,
    JSON.stringify(
      {
        status: anyFailed ? 'failed' : 'passed',
        timestamp: new Date().toISOString(),
        grades,
      },
      null,
      2
    )
  );

  if (anyFailed) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('[Bot 5 — AI Judge] Fatal error:', err);
  process.exit(1);
});
