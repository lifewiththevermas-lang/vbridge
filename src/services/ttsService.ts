import { LocaleCode, VoiceGender, VoiceGenderPreference } from '../types';

export interface TtsQueueItem {
  id: string;
  text: string;
  locale: LocaleCode;
  rate: number;
  volume?: number;
  preferredVoiceName?: string;
  desiredGender?: VoiceGenderPreference | VoiceGender;
}

export interface VoiceSelectionResult {
  voice: SpeechSynthesisVoice | null;
  matchedGender: VoiceGender;
  pitch: number;
  usedFallbackPitch: boolean;
}

export interface TtsHooks {
  onSpeakStart?: (item: TtsQueueItem, selection: VoiceSelectionResult) => void;
  onSpeakEnd?: (item: TtsQueueItem) => void;
  onQueueIdle?: () => void;
  onVoicesUpdated?: (voices: SpeechSynthesisVoice[]) => void;
}

const LOCALE_FALLBACKS: Record<LocaleCode, string[]> = {
  'es-MX': ['es-MX', 'es-US', 'es-419', 'es-ES', 'es'],
  'en-US': ['en-US', 'en-CA', 'en-GB', 'en-AU', 'en-IN', 'en'],
  'en-IN': ['en-IN', 'en-GB', 'en-AU', 'en-US', 'en'],
  'en-GB': ['en-GB', 'en-IE', 'en-AU', 'en-US', 'en'],
  'en-AU': ['en-AU', 'en-NZ', 'en-GB', 'en-US', 'en'],
  'hi-IN': ['hi-IN', 'hi', 'en-IN'],
};

const NATURAL_VOICE_KEYWORDS = [
  'natural',
  'neural',
  'google',
  'pauline',
  'paulina',
  'karen',
  'catherine',
  'natasha',
  'samantha',
  'ava',
  'rishi',
  'veena',
  'heera',
  'neerja',
  'prabhat',
  'daniel',
  'serena',
  'martha',
  'sonia',
  'libby',
  'lekha',
  'swara',
  'madhur',
  'dalia',
  'jorge',
  'enhanced',
  'premium',
];

const MALE_VOICE_KEYWORDS = [
  'jorge',
  'raul',
  'raúl',
  'diego',
  'juan',
  'pablo',
  'carlos',
  'miguel',
  'andres',
  'andrés',
  'alonso',
  'enrique',
  'gerardo',
  'luciano',
  'daniel',
  'david',
  'rishi',
  'oliver',
  'aaron',
  'mark',
  'alex',
  'george',
  'william',
  'fred',
  'gordon',
  'prabhat',
  'madhur',
  'thomas',
  'arthur',
  'ryan',
  'matthew',
  'brian',
  'eric',
  'adam',
  'james',
  'liam',
  'noah',
  'guy',
  'male',
  'masculino',
];

const FEMALE_VOICE_KEYWORDS = [
  'paulina',
  'sabina',
  'dalia',
  'monica',
  'mónica',
  'angelica',
  'angélica',
  'valentina',
  'paloma',
  'marisol',
  'sofia',
  'sofía',
  'lucia',
  'lucía',
  'isabela',
  'elena',
  'carmen',
  'esperanza',
  'samantha',
  'karen',
  'moira',
  'veena',
  'tessa',
  'zira',
  'victoria',
  'susan',
  'ava',
  'zoe',
  'kate',
  'serena',
  'martha',
  'sonia',
  'libby',
  'heera',
  'neerja',
  'natasha',
  'catherine',
  'hazel',
  'jenny',
  'aria',
  'lekha',
  'swara',
  'clara',
  'nina',
  'female',
  'femenino',
];

function containsWord(haystack: string, needle: string): boolean {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-zà-ü])${escaped}(?:$|[^a-zà-ü])`, 'i').test(haystack);
}

/**
 * Classifies a Web Speech Synthesis voice as male, female, or unknown using curated
 * cross-platform heuristics (Chrome, Safari, Edge, Android, iOS).
 */
export function classifyVoiceGender(voice: Pick<SpeechSynthesisVoice, 'name'>): VoiceGender {
  const nameLower = (voice.name || '').toLowerCase();
  if (!nameLower) return 'unknown';

  // Check explicit labels first ("Female" before "Male" because "female" contains "male")
  if (containsWord(nameLower, 'female') || containsWord(nameLower, 'femenino')) {
    return 'female';
  }
  if (containsWord(nameLower, 'male') || containsWord(nameLower, 'masculino')) {
    return 'male';
  }

  if (FEMALE_VOICE_KEYWORDS.some((kw) => kw !== 'female' && kw !== 'femenino' && containsWord(nameLower, kw))) {
    return 'female';
  }
  if (MALE_VOICE_KEYWORDS.some((kw) => kw !== 'male' && kw !== 'masculino' && containsWord(nameLower, kw))) {
    return 'male';
  }
  return 'unknown';
}

export function resolveEffectiveGender(
  preference: VoiceGenderPreference,
  detected: VoiceGender
): VoiceGender {
  if (preference === 'male' || preference === 'female') return preference;
  return detected;
}

class TtsService {
  private queue: TtsQueueItem[] = [];
  private speaking = false;
  private unlocked = false;
  private voices: SpeechSynthesisVoice[] = [];
  private hooks: Set<TtsHooks> = new Set();
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private safetyTimer: ReturnType<typeof setTimeout> | null = null;
  private nextTimer: ReturnType<typeof setTimeout> | null = null;
  private playbackToken = 0;

  constructor() {
    this.initVoices();
  }

  private initVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const load = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length > 0) {
        this.voices = list;
        this.hooks.forEach((h) => h.onVoicesUpdated?.(this.voices));
      }
    };
    load();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', load);
    } else {
      window.speechSynthesis.onvoiceschanged = load;
    }
  }

  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  subscribe(hooks: TtsHooks): () => void {
    this.hooks.add(hooks);
    if (this.voices.length > 0) {
      hooks.onVoicesUpdated?.(this.voices);
    }
    return () => {
      this.hooks.delete(hooks);
    };
  }

  getVoices(): SpeechSynthesisVoice[] {
    if (this.isSupported() && this.voices.length === 0) {
      this.voices = window.speechSynthesis.getVoices();
    }
    return this.voices;
  }

  getVoicesForLocale(locale: LocaleCode): SpeechSynthesisVoice[] {
    const all = this.getVoices();
    const base = locale.split('-')[0].toLowerCase();
    return all
      .filter((v) => v.lang.toLowerCase().startsWith(base))
      .sort((a, b) => this.scoreVoice(b, locale, 'unknown') - this.scoreVoice(a, locale, 'unknown'));
  }

  /**
   * Selects the highest-ranked voice matching target locale and desired gender.
   * Applies a subtle, natural pitch adjustment ONLY when the device lacks a matching-gender voice.
   */
  selectVoice(
    locale: LocaleCode,
    preferredName?: string,
    desiredGender: VoiceGenderPreference | VoiceGender = 'unknown',
    overrideVoices?: SpeechSynthesisVoice[]
  ): VoiceSelectionResult {
    const all = overrideVoices ?? this.getVoices();
    const targetGender: VoiceGender =
      desiredGender === 'male' || desiredGender === 'female' ? desiredGender : 'unknown';

    if (all.length === 0) {
      return {
        voice: null,
        matchedGender: targetGender,
        pitch: targetGender === 'male' ? 0.91 : targetGender === 'female' ? 1.09 : 1.0,
        usedFallbackPitch: targetGender !== 'unknown',
      };
    }

    if (preferredName) {
      const exact = all.find((v) => v.name === preferredName);
      if (exact) {
        const g = classifyVoiceGender(exact);
        const needsFallback = targetGender !== 'unknown' && g !== targetGender;
        return {
          voice: exact,
          matchedGender: g !== 'unknown' ? g : targetGender,
          pitch: needsFallback ? (targetGender === 'male' ? 0.91 : 1.09) : 1.0,
          usedFallbackPitch: needsFallback,
        };
      }
    }

    let chosen: SpeechSynthesisVoice | null = null;
    const fallbacks = LOCALE_FALLBACKS[locale];

    // First look across the target language family (e.g. es-MX / es-US / es-ES) so a matching gender
    // in a sibling dialect can win over an opposite-gender voice when gender is explicitly desired.
    const baseLang = locale.split('-')[0].toLowerCase();
    const familyMatches = all.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
    if (familyMatches.length > 0 && targetGender !== 'unknown') {
      const sameGender = familyMatches.filter((v) => classifyVoiceGender(v) === targetGender);
      if (sameGender.length > 0) {
        sameGender.sort(
          (a, b) => this.scoreVoice(b, locale, targetGender) - this.scoreVoice(a, locale, targetGender)
        );
        chosen = sameGender[0];
      }
    }

    if (!chosen) {
      for (const candidateLang of fallbacks) {
        const matches = all.filter(
          (v) =>
            v.lang.toLowerCase() === candidateLang.toLowerCase() ||
            (candidateLang.length === 2 && v.lang.toLowerCase().startsWith(`${candidateLang}-`))
        );
        if (matches.length > 0) {
          matches.sort(
            (a, b) => this.scoreVoice(b, locale, targetGender) - this.scoreVoice(a, locale, targetGender)
          );
          chosen = matches[0];
          break;
        }
      }
    }

    if (!chosen) {
      chosen = all[0] ?? null;
    }

    const actualGender = chosen ? classifyVoiceGender(chosen) : 'unknown';
    const mismatch = targetGender !== 'unknown' && actualGender !== targetGender;
    const pitch = mismatch ? (targetGender === 'male' ? 0.91 : 1.09) : 1.0;

    return {
      voice: chosen,
      matchedGender: mismatch ? targetGender : actualGender,
      pitch,
      usedFallbackPitch: mismatch,
    };
  }

  pickBestVoice(
    locale: LocaleCode,
    preferredName?: string,
    desiredGender: VoiceGenderPreference | VoiceGender = 'unknown'
  ): SpeechSynthesisVoice | null {
    return this.selectVoice(locale, preferredName, desiredGender).voice;
  }

  private scoreVoice(
    voice: SpeechSynthesisVoice,
    targetLocale: LocaleCode,
    desiredGender: VoiceGender
  ): number {
    let score = 0;
    const langLower = voice.lang.toLowerCase();
    const targetLower = targetLocale.toLowerCase();
    const nameLower = voice.name.toLowerCase();

    if (langLower === targetLower) score += 50;
    else if (langLower.startsWith(targetLower.split('-')[0])) score += 20;

    if (desiredGender !== 'unknown') {
      const gender = classifyVoiceGender(voice);
      if (gender === desiredGender) score += 60;
      else if (gender !== 'unknown') score -= 40;
    }

    if (NATURAL_VOICE_KEYWORDS.some((kw) => nameLower.includes(kw))) score += 25;
    if (voice.localService) score += 8;
    if (voice.default) score += 4;
    if (nameLower.includes('compact') || nameLower.includes('espeak')) score -= 10;

    return score;
  }

  /**
   * Unlocks Web Audio + iOS Safari SpeechSynthesis on a direct user gesture.
   */
  unlockAudio(testSpeak = false): boolean {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0.001;
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        oscillator.start();
        oscillator.stop(ctx.currentTime + 0.03);
        // Close temporary unlock context shortly after so we don't leak AudioContexts
        setTimeout(() => {
          void ctx.close().catch(() => undefined);
        }, 120);
      }

      if (this.isSupported()) {
        window.speechSynthesis.resume();
        if (testSpeak) {
          this.enqueue({
            text: 'VBridge audio is ready.',
            locale: 'en-US',
            rate: 1.0,
            interrupt: true,
          });
        } else {
          const silent = new SpeechSynthesisUtterance('');
          silent.volume = 0;
          window.speechSynthesis.speak(silent);
        }
      }
      this.unlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Enqueues speech sequentially so audio never overlaps.
   * Pass `interrupt: true` on manual taps (Replay / Phrasebook) so rapid taps
   * immediately replace active audio cleanly without backlog or overlap.
   */
  enqueue(params: Omit<TtsQueueItem, 'id'> & { interrupt?: boolean }): VoiceSelectionResult {
    const id = `tts-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const clampedRate = Math.min(1.3, Math.max(0.8, params.rate));
    const item: TtsQueueItem = {
      id,
      text: params.text.trim(),
      locale: params.locale,
      rate: clampedRate,
      volume: params.volume ?? 1.0,
      preferredVoiceName: params.preferredVoiceName,
      desiredGender: params.desiredGender ?? 'unknown',
    };

    const previewSelection = this.selectVoice(
      item.locale,
      item.preferredVoiceName,
      item.desiredGender
    );

    if (!item.text || !this.isSupported()) {
      return previewSelection;
    }

    if (params.interrupt) {
      this.cancelActiveOnly();
    }

    this.queue.push(item);
    if (!this.speaking) {
      this.processNext();
    }
    return previewSelection;
  }

  /**
   * Immediately interrupts active speech and clears pending queue.
   */
  stop(): void {
    this.cancelActiveOnly();
    this.hooks.forEach((h) => h.onQueueIdle?.());
  }

  private cancelActiveOnly(): void {
    this.playbackToken += 1;
    this.clearTimers();
    this.queue = [];
    this.speaking = false;
    if (this.activeUtterance) {
      this.activeUtterance.onstart = null;
      this.activeUtterance.onend = null;
      this.activeUtterance.onerror = null;
      this.activeUtterance = null;
    }
    if (this.isSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel quirk
      }
    }
  }

  private processNext(): void {
    this.clearTimers();
    if (!this.isSupported()) {
      this.speaking = false;
      this.hooks.forEach((h) => h.onQueueIdle?.());
      return;
    }

    const next = this.queue.shift();
    if (!next) {
      this.speaking = false;
      this.activeUtterance = null;
      this.hooks.forEach((h) => h.onQueueIdle?.());
      return;
    }

    const token = ++this.playbackToken;
    this.speaking = true;
    this.unlocked = true;

    const selection = this.selectVoice(
      next.locale,
      next.preferredVoiceName,
      next.desiredGender
    );

    const utterance = new SpeechSynthesisUtterance(next.text);
    utterance.lang = next.locale;
    utterance.rate = next.rate;
    utterance.pitch = selection.pitch;
    utterance.volume = next.volume ?? 1.0;

    if (selection.voice) {
      utterance.voice = selection.voice;
      utterance.lang = selection.voice.lang || next.locale;
    }

    this.activeUtterance = utterance;

    let startedNotified = false;
    const notifyStartOnce = () => {
      if (startedNotified || token !== this.playbackToken) return;
      startedNotified = true;
      this.hooks.forEach((h) => h.onSpeakStart?.(next, selection));
    };

    let finished = false;
    const complete = () => {
      if (finished || token !== this.playbackToken) return;
      finished = true;
      this.clearTimers();
      this.hooks.forEach((h) => h.onSpeakEnd?.(next));
      // Brief breath between queued sentences
      this.nextTimer = setTimeout(() => {
        if (token !== this.playbackToken) return;
        if (this.queue.length > 0) {
          this.processNext();
        } else {
          this.speaking = false;
          this.activeUtterance = null;
          this.hooks.forEach((h) => h.onQueueIdle?.());
        }
      }, 120);
    };

    utterance.onstart = notifyStartOnce;
    utterance.onend = complete;
    utterance.onerror = complete;

    // Chrome/Safari occasionally drops `onend` on long utterances — safety watchdog prevents deadlock
    const estimatedMs = Math.max(
      4500,
      Math.min(28000, ((next.text.length / 10) * 1000) / next.rate + 4000)
    );
    this.safetyTimer = setTimeout(complete, estimatedMs);

    try {
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utterance);
      notifyStartOnce();
    } catch {
      complete();
    }
  }

  private clearTimers(): void {
    if (this.safetyTimer !== null) {
      clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
    if (this.nextTimer !== null) {
      clearTimeout(this.nextTimer);
      this.nextTimer = null;
    }
  }
}

export const ttsService = new TtsService();
