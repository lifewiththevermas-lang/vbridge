import type { EnglishLocale, MexicoTone } from '../types';

export interface GroupDiarizedTurn {
  speakerId: string;
  speakerLabel: string;
  originalText: string;
  translatedText: string;
  language: string;
  overlap: boolean;
  unclear: boolean;
}

export type GroupDiarizeOutcome =
  | { status: 'ok'; turns: GroupDiarizedTurn[]; latencyMs: number }
  | { status: 'unavailable' }
  | { status: 'transient_error'; message: string; rateLimited?: boolean };

export interface EnrolledSpeaker {
  speakerId: string;
  name: string;
  voiceProfile: string;
  colorIndex: number;
  sampleAudioBase64?: string;
  sampleMimeType?: string;
  enrolledAt: number;
}

export interface EnrollSpeakerResponse {
  speakerId: string;
  name: string;
  voiceProfile: string;
  latencyMs?: number;
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    } catch {
      // Ignore unsupported mime check
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx >= 0) {
        resolve(result.slice(commaIdx + 1));
      } else {
        resolve('');
      }
    };
    reader.onerror = () => reject(new Error('Could not encode audio segment.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Sends a 4–5 second voice sample to POST /api/enroll-speaker so Gemini
 * automatically extracts the speaker's name and concise vocal profile.
 */
export async function enrollSpeakerFromAudio(params: {
  audioBase64: string;
  mimeType: string;
  existingNames: string[];
}): Promise<{ ok: true; data: EnrollSpeakerResponse } | { ok: false; error: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, error: 'You are offline. Reconnect to enroll a speaker voice.' };
  }

  try {
    const response = await fetch('/api/enroll-speaker', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: params.audioBase64,
        mimeType: params.mimeType,
        existingNames: params.existingNames,
      }),
    });

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        error: 'Voice enrollment requires the live Vercel backend (/api/enroll-speaker).',
      };
    }

    const payload = (await response.json()) as {
      speakerId?: string;
      name?: string;
      voiceProfile?: string;
      latencyMs?: number;
      error?: string;
    };

    if (!response.ok || !payload.name) {
      return {
        ok: false,
        error: payload.error || `Enrollment failed (${response.status}).`,
      };
    }

    return {
      ok: true,
      data: {
        speakerId:
          payload.speakerId ||
          `SPK_${Date.now().toString(36).toUpperCase()}`,
        name: payload.name.trim(),
        voiceProfile: (payload.voiceProfile ?? 'Natural voice profile.').trim(),
        latencyMs: payload.latencyMs,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not reach /api/enroll-speaker.',
    };
  }
}

/**
 * Calls POST /api/group-diarize with a rolling audio segment + enrolled speakers list.
 * Returns null if the serverless endpoint is unavailable (404/503/HTML/offline),
 * allowing Group Mode to fall back gracefully.
 */
export async function diarizeGroupSegment(params: {
  audioBase64: string;
  mimeType: string;
  targetLang: EnglishLocale;
  autoDetectLanguage?: boolean;
  enrolledSpeakers: EnrolledSpeaker[];
  accent: EnglishLocale;
  tone: MexicoTone;
  timeoutMs?: number;
}): Promise<GroupDiarizeOutcome> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'transient_error', message: 'Offline — retrying next chunk' };
  }

  // Keep total POST body well below Vercel's 4.5MB serverless limit even with 7+ enrolled speakers
  const MAX_CLIENT_REF_BYTES = 2 * 1024 * 1024;
  let usedRefBytes = 0;
  const compactEnrolledSpeakers = params.enrolledSpeakers.map((s) => {
    const sample = s.sampleAudioBase64 ?? '';
    const canAttachAudio =
      sample.length >= 350 &&
      sample.length <= 450 * 1024 &&
      usedRefBytes + sample.length <= MAX_CLIENT_REF_BYTES;
    if (canAttachAudio) {
      usedRefBytes += sample.length;
    }
    return {
      speakerId: s.speakerId,
      name: s.name,
      voiceProfile: s.voiceProfile,
      ...(canAttachAudio
        ? { sampleAudioBase64: sample, sampleMimeType: s.sampleMimeType }
        : {}),
    };
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 12_000);

  try {
    const response = await fetch('/api/group-diarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        audioBase64: params.audioBase64,
        mimeType: params.mimeType,
        targetLang: params.targetLang,
        autoDetectLanguage: params.autoDetectLanguage ?? true,
        accent: params.accent,
        tone: params.tone,
        enrolledSpeakers: compactEnrolledSpeakers,
      }),
    });

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return { status: 'unavailable' };
    }

    const payload = (await response.json()) as {
      turns?: GroupDiarizedTurn[];
      latencyMs?: number;
      code?: string;
      error?: string;
    };

    if (
      response.status === 404 ||
      response.status === 405 ||
      (response.status === 503 && payload.code === 'server_unconfigured')
    ) {
      return { status: 'unavailable' };
    }

    if (!response.ok) {
      const rateLimited = response.status === 429;
      return {
        status: 'transient_error',
        rateLimited,
        message: rateLimited
          ? 'Rate limited (429) — cooling down…'
          : payload.error || `Server busy (${response.status}) — retrying next chunk`,
      };
    }

    return {
      status: 'ok',
      turns: Array.isArray(payload.turns) ? payload.turns : [],
      latencyMs: typeof payload.latencyMs === 'number' ? payload.latencyMs : 1,
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      status: 'transient_error',
      message: isAbort
        ? 'Chunk timed out — listening continues'
        : 'Network hiccup — retrying next chunk',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Records a 4.5-second voice sample via MediaRecorder for "+ Add Speaker" enrollment.
 * Releases all microphone tracks immediately when finished or on error.
 */
export async function recordVoiceEnrollmentSample(
  durationMs = 4500,
  onSecondLeft?: (secondsLeft: number) => void
): Promise<{ base64: string; mimeType: string } | null> {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return null;
  }

  let stream: MediaStream | null = null;
  let countdownTimer: ReturnType<typeof setInterval> | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const preferredMime = pickSupportedAudioMimeType();
    const recorder = preferredMime
      ? new MediaRecorder(stream, { mimeType: preferredMime })
      : new MediaRecorder(stream);

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: recorder.mimeType || preferredMime || 'audio/webm' }));
      };
    });

    const totalSec = Math.max(1, Math.ceil(durationMs / 1000));
    let remaining = totalSec;
    onSecondLeft?.(remaining);
    countdownTimer = setInterval(() => {
      remaining = Math.max(0, remaining - 1);
      onSecondLeft?.(remaining);
    }, 1000);

    recorder.start();
    await new Promise((r) => setTimeout(r, durationMs));
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }

    const blob = await donePromise;
    const base64 = await blobToBase64(blob);
    if (!base64 || base64.length < 350) return null;

    return {
      base64,
      mimeType: (blob.type || preferredMime || 'audio/webm').split(';')[0],
    };
  } catch {
    return null;
  } finally {
    if (countdownTimer) clearInterval(countdownTimer);
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    }
  }
}

export interface GroupRecorderCallbacks {
  onSegmentReady: (base64: string, mimeType: string) => void;
  onError?: (message: string) => void;
}

/**
 * Captures rolling ~8.5-second self-contained audio segments via MediaRecorder.
 * Stops & restarts the recorder on the same live MediaStream so every segment has
 * a valid WebM/MP4 container header for Gemini audio diarization.
 */
export class GroupAudioRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private cycleTimer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private paused = false;
  private readonly segmentMs: number;
  private readonly callbacks: GroupRecorderCallbacks;

  constructor(callbacks: GroupRecorderCallbacks, segmentMs = 7000) {
    this.callbacks = callbacks;
    this.segmentMs = segmentMs;
  }

  static isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia)
    );
  }

  isRunning(): boolean {
    return this.running;
  }

  setPaused(nextPaused: boolean): void {
    this.paused = nextPaused;
  }

  async start(): Promise<boolean> {
    if (!GroupAudioRecorder.isSupported()) return false;
    this.stop();

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.running = true;
      this.paused = false;
      this.startNextSegment();
      return true;
    } catch (err) {
      this.stop();
      this.callbacks.onError?.(
        err instanceof Error ? err.message : 'Microphone unavailable for group diarization.'
      );
      return false;
    }
  }

  stop(): void {
    this.running = false;
    if (this.cycleTimer) {
      clearTimeout(this.cycleTimer);
      this.cycleTimer = null;
    }
    if (this.recorder) {
      const rec = this.recorder;
      this.recorder = null;
      rec.ondataavailable = null;
      rec.onstop = null;
      try {
        if (rec.state !== 'inactive') rec.stop();
      } catch {
        // ignore
      }
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      this.stream = null;
    }
  }

  private startNextSegment(): void {
    if (!this.running || !this.stream) return;

    const preferredMime = pickSupportedAudioMimeType();
    let rec: MediaRecorder;
    try {
      rec = preferredMime
        ? new MediaRecorder(this.stream, { mimeType: preferredMime })
        : new MediaRecorder(this.stream);
    } catch {
      this.stop();
      return;
    }

    const chunks: Blob[] = [];
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    rec.onstop = () => {
      const shouldEmit = !this.paused && chunks.length > 0;
      const mime = (rec.mimeType || preferredMime || 'audio/webm').split(';')[0];
      if (shouldEmit) {
        const blob = new Blob(chunks, { type: mime });
        void blobToBase64(blob)
          .then((b64) => {
            if (b64 && b64.length >= 350) {
              this.callbacks.onSegmentReady(b64, mime);
            }
          })
          .catch(() => undefined);
      }

      if (this.running && this.stream) {
        this.startNextSegment();
      }
    };

    this.recorder = rec;
    try {
      rec.start();
    } catch {
      this.stop();
      return;
    }

    this.cycleTimer = setTimeout(() => {
      this.cycleTimer = null;
      if (this.recorder === rec && rec.state !== 'inactive') {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
    }, this.segmentMs);
  }
}
