export type PartyTargetLang = 'en' | 'es-MX';

export interface PartyLyricEntry {
  id: string;
  seq: number;
  verseGroup: number;
  timestamp: number;
  original: string;
  translated: string;
  sameLanguage?: boolean;
  sourceLang?: 'es' | 'en' | 'mixed';
}

export type PartyLyricsOutcome =
  | {
      status: 'ok';
      detected: boolean;
      sourceLang?: 'es' | 'en' | 'mixed';
      sameLanguage?: boolean;
      songTitle?: string;
      artist?: string;
      lines: Array<{ original: string; translated: string }>;
      latencyMs: number;
    }
  | { status: 'unavailable' }
  | { status: 'aborted' }
  | { status: 'transient_error'; message: string; rateLimited?: boolean };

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
      // Ignore unsupported check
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
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : '');
    };
    reader.onerror = () => reject(new Error('Could not encode party audio chunk.'));
    reader.readAsDataURL(blob);
  });
}

function normalizeLyricForCompare(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deduplicates incoming chunk boundary lines against the last rendered lyric
 * so progressive phrases never echo identical lines across chunk edges.
 */
export function dedupeBoundaryLines(
  existingEntries: PartyLyricEntry[],
  incomingLines: Array<{ original: string; translated: string }>
): Array<{ original: string; translated: string }> {
  const recent = existingEntries.slice(-2);
  const recentOrig = recent.map((e) => normalizeLyricForCompare(e.original)).filter(Boolean);
  const recentTrans = recent.map((e) => normalizeLyricForCompare(e.translated)).filter(Boolean);

  const filtered: Array<{ original: string; translated: string }> = [];
  for (const line of incomingLines) {
    const normOrig = normalizeLyricForCompare(line.original);
    const normTrans = normalizeLyricForCompare(line.translated);
    if (!normOrig && !normTrans) continue;

    const isDupOfRecent =
      recentOrig.some((r) => r === normOrig || (normOrig.length >= 10 && r.endsWith(normOrig))) ||
      recentTrans.some((r) => r === normTrans || (normTrans.length >= 10 && r.endsWith(normTrans)));

    const isDupOfBatch = filtered.some(
      (f) =>
        normalizeLyricForCompare(f.original) === normOrig &&
        normalizeLyricForCompare(f.translated) === normTrans
    );

    if (!isDupOfRecent && !isDupOfBatch) {
      filtered.push(line);
    }
  }
  return filtered;
}

export async function analyzePartyLyrics(params: {
  audioBase64: string;
  mimeType: string;
  targetLang: PartyTargetLang;
  currentSong?: { title?: string; artist?: string } | null;
  previousLines?: string[];
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<PartyLyricsOutcome> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'transient_error', message: 'Offline — waiting for connection' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 12_000);
  const onExternalAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const response = await fetch('/api/party-lyrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        audioBase64: params.audioBase64,
        mimeType: params.mimeType,
        targetLang: params.targetLang,
        ...(params.currentSong?.title || params.currentSong?.artist
          ? { currentSong: params.currentSong }
          : {}),
        ...(params.previousLines && params.previousLines.length > 0
          ? { previousLines: params.previousLines.slice(-2) }
          : {}),
      }),
    });

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return { status: 'unavailable' };
    }

    const payload = (await response.json()) as {
      detected?: boolean;
      sourceLang?: 'es' | 'en' | 'mixed';
      sameLanguage?: boolean;
      songTitle?: string;
      artist?: string;
      lines?: Array<{ original: string; translated: string }>;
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
          ? 'Rate limited — cooling down…'
          : payload.error || `Server busy (${response.status})`,
      };
    }

    return {
      status: 'ok',
      detected: Boolean(payload.detected),
      sourceLang: payload.sourceLang,
      sameLanguage: Boolean(payload.sameLanguage),
      songTitle: payload.songTitle,
      artist: payload.artist,
      lines: Array.isArray(payload.lines) ? payload.lines : [],
      latencyMs: typeof payload.latencyMs === 'number' ? payload.latencyMs : 1,
    };
  } catch (err) {
    if (params.signal?.aborted) {
      return { status: 'aborted' };
    }
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      status: 'transient_error',
      message: isAbort
        ? 'Chunk timed out — still listening'
        : 'Network hiccup — retrying next phrase',
    };
  } finally {
    clearTimeout(timeout);
    params.signal?.removeEventListener('abort', onExternalAbort);
  }
}

export interface PartyVocalRecorderCallbacks {
  onPhraseReady: (payload: { seq: number; base64: string; mimeType: string }) => void;
  onInstrumentalBeat: () => void;
  onError?: (message: string) => void;
}

/**
 * Phrase/Pause-Triggered Vocal-Band VAD Recorder for Party Mode:
 * - Shares ONE MediaStream between MediaRecorder (32 kbps mono) & AudioContext/AnalyserNode
 * - Monitors 300Hz–3.4kHz vocal frequency band (ignoring sub-bass / kick drops)
 * - Natural Break Trigger: flushes after ~520ms vocal drop once >= 1.8s of singing captured
 * - Hard Max Cap: forces flush at 5.5s for nonstop fast verses/rap
 * - Pure Beat Gate: skips uploading chunks with < 360ms vocal energy and notifies onInstrumentalBeat()
 * - Non-blocking monotonic seq dispatch + leak-free iOS Safari AudioContext/MediaStream teardown
 */
export class PartyVocalRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;
  private minVocalBin = 0;
  private maxVocalBin = 0;

  private recorder: MediaRecorder | null = null;
  private vadTimer: ReturnType<typeof setInterval> | null = null;
  private fallbackMaxTimer: ReturnType<typeof setTimeout> | null = null;

  private running = false;
  private seqCounter = 0;
  private segmentStartedAt = 0;
  private vocalActiveMs = 0;
  private trailingSilenceMs = 0;
  private adaptiveFloor = 26;
  private lastSampleAt = 0;

  private readonly callbacks: PartyVocalRecorderCallbacks;
  private readonly minVocalMs = 1800;
  private readonly pauseTriggerMs = 520;
  private readonly hardMaxMs = 5500;
  private readonly minSpeechToUploadMs = 360;

  constructor(callbacks: PartyVocalRecorderCallbacks) {
    this.callbacks = callbacks;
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

  async start(): Promise<boolean> {
    if (!PartyVocalRecorder.isSupported()) return false;
    this.stop();

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true,
        },
      });
    } catch (err) {
      this.stop();
      this.callbacks.onError?.(
        err instanceof Error ? err.message : 'Allow microphone access to listen to music.'
      );
      return false;
    }

    this.running = true;
    this.seqCounter = 0;
    this.adaptiveFloor = 26;
    this.attachVocalAnalyser(this.stream);
    this.startNextSegment();
    return true;
  }

  stop(): void {
    this.running = false;
    if (this.vadTimer) {
      clearInterval(this.vadTimer);
      this.vadTimer = null;
    }
    if (this.fallbackMaxTimer) {
      clearTimeout(this.fallbackMaxTimer);
      this.fallbackMaxTimer = null;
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
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    this.analyser = null;
    this.freqBins = null;
    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      void ctx.close().catch(() => undefined);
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

  private attachVocalAnalyser(stream: MediaStream): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.4;
      source.connect(analyser);

      const binHz = ctx.sampleRate / analyser.fftSize;
      this.minVocalBin = Math.max(1, Math.floor(300 / binHz));
      this.maxVocalBin = Math.min(analyser.frequencyBinCount - 1, Math.ceil(3400 / binHz));
      this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.audioCtx = ctx;
      this.sourceNode = source;
      this.analyser = analyser;

      this.lastSampleAt = Date.now();
      this.vadTimer = setInterval(() => this.sampleVocalBand(), 80);
    } catch {
      // Graceful fallback: hardMaxTimer still flushes cleanly every 5.5s
      this.analyser = null;
    }
  }

  private sampleVocalBand(): void {
    if (!this.running || !this.analyser || !this.freqBins || !this.recorder) return;
    if (this.recorder.state !== 'recording') return;

    const now = Date.now();
    const dt = Math.min(250, Math.max(20, now - this.lastSampleAt));
    this.lastSampleAt = now;

    this.analyser.getByteFrequencyData(this.freqBins);
    let sum = 0;
    let count = 0;
    for (let i = this.minVocalBin; i <= this.maxVocalBin; i++) {
      sum += this.freqBins[i];
      count += 1;
    }
    const avgVocalEnergy = count > 0 ? sum / count : 0;

    // Track rolling ambient floor slowly so club bass/reverb doesn't latch permanently
    if (avgVocalEnergy < this.adaptiveFloor) {
      this.adaptiveFloor = this.adaptiveFloor * 0.92 + avgVocalEnergy * 0.08;
    } else {
      this.adaptiveFloor = this.adaptiveFloor * 0.992 + avgVocalEnergy * 0.008;
    }

    const vocalThreshold = Math.max(24, this.adaptiveFloor + 12);
    const isVocalPresent = avgVocalEnergy >= vocalThreshold;

    if (isVocalPresent) {
      this.vocalActiveMs += dt;
      this.trailingSilenceMs = 0;
    } else {
      this.trailingSilenceMs += dt;
    }

    const elapsed = now - this.segmentStartedAt;

    // Natural Break Trigger: >= 1.8s singing followed by ~520ms vocal dip
    if (this.vocalActiveMs >= this.minVocalMs && this.trailingSilenceMs >= this.pauseTriggerMs) {
      this.flushCurrentSegment();
      return;
    }

    // Hard Max Cap: 5.5s continuous singing/rap
    if (elapsed >= this.hardMaxMs) {
      this.flushCurrentSegment();
    }
  }

  private flushCurrentSegment(): void {
    if (this.fallbackMaxTimer) {
      clearTimeout(this.fallbackMaxTimer);
      this.fallbackMaxTimer = null;
    }
    if (this.recorder && this.recorder.state === 'recording') {
      try {
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
  }

  private startNextSegment(): void {
    if (!this.running || !this.stream) return;

    const preferredMime = pickSupportedAudioMimeType();
    let rec: MediaRecorder;
    try {
      const opts: MediaRecorderOptions = { audioBitsPerSecond: 32000 };
      if (preferredMime) opts.mimeType = preferredMime;
      rec = new MediaRecorder(this.stream, opts);
    } catch {
      try {
        rec = preferredMime
          ? new MediaRecorder(this.stream, { mimeType: preferredMime })
          : new MediaRecorder(this.stream);
      } catch {
        this.stop();
        return;
      }
    }

    this.segmentStartedAt = Date.now();
    this.vocalActiveMs = 0;
    this.trailingSilenceMs = 0;
    this.lastSampleAt = Date.now();

    const chunks: Blob[] = [];
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    rec.onstop = () => {
      const hadVad = this.analyser !== null;
      const hadEnoughVocals = !hadVad || this.vocalActiveMs >= this.minSpeechToUploadMs;
      const mime = (rec.mimeType || preferredMime || 'audio/webm').split(';')[0];

      // Start the NEXT phrase recording immediately (non-blocking overlap!)
      if (this.running && this.stream) {
        this.startNextSegment();
      }

      if (!hadEnoughVocals) {
        // Pure bass drop / instrumental / quiet intro — skip API upload!
        this.callbacks.onInstrumentalBeat();
        return;
      }

      if (chunks.length > 0) {
        const seq = ++this.seqCounter;
        const blob = new Blob(chunks, { type: mime });
        void blobToBase64(blob)
          .then((base64) => {
            if (base64 && base64.length >= 350) {
              this.callbacks.onPhraseReady({ seq, base64, mimeType: mime });
            } else {
              this.callbacks.onInstrumentalBeat();
            }
          })
          .catch(() => undefined);
      }
    };

    this.recorder = rec;
    try {
      rec.start();
    } catch {
      this.stop();
      return;
    }

    // Safety hard-max timer (also acts as fallback if AudioContext is unavailable)
    this.fallbackMaxTimer = setTimeout(() => {
      this.fallbackMaxTimer = null;
      if (this.recorder === rec && rec.state === 'recording') {
        this.flushCurrentSegment();
      }
    }, this.hardMaxMs + 120);
  }
}
