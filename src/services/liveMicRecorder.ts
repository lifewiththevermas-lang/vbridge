/**
 * Cross-browser MediaRecorder + Web Audio RMS volume meter for 1:1 live voice capture.
 * - Uses webm/opus (Chrome/Edge/Android) with mp4 fallback (iOS Safari).
 * - Computes live RMS level (0..1) so the UI always displays a responsive volume meter.
 * - Supports optional 2-second silence auto-send after voice activity is detected.
 * - Guarantees complete MediaStreamTrack.stop() and AudioContext.close() cleanup.
 */

export interface LiveMicRecordingResult {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  hadVoice: boolean;
}

export interface LiveMicRecorderCallbacks {
  onLevel: (level: number) => void;
  onAutoSilence?: () => void;
  onError?: (message: string) => void;
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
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

export class LiveMicRecorder {
  private callbacks: LiveMicRecorderCallbacks;
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private meterTimer: ReturnType<typeof setInterval> | null = null;
  private chunks: Blob[] = [];
  private active = false;
  private startedAt = 0;
  private mimeType = 'audio/webm';
  private hadVoice = false;
  private voiceDetectedMs = 0;
  private silenceStartAt: number | null = null;
  private autoSilenceFired = false;
  private autoSendOnSilenceMs: number | null = null;

  constructor(callbacks: LiveMicRecorderCallbacks) {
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
    return this.active;
  }

  setAutoSendOnSilenceMs(ms: number | null): void {
    this.autoSendOnSilenceMs = ms;
    if (ms === null) {
      this.silenceStartAt = null;
    }
  }

  async start(options: { autoSendOnSilenceMs?: number | null } = {}): Promise<boolean> {
    if (this.active) return true;
    if (!LiveMicRecorder.isSupported()) {
      this.callbacks.onError?.('Microphone recording is not supported in this browser.');
      return false;
    }

    this.autoSendOnSilenceMs = options.autoSendOnSilenceMs ?? null;
    this.chunks = [];
    this.hadVoice = false;
    this.voiceDetectedMs = 0;
    this.silenceStartAt = null;
    this.autoSilenceFired = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.stream = stream;

      const preferred = pickSupportedAudioMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = preferred
          ? new MediaRecorder(stream, { mimeType: preferred, audioBitsPerSecond: 24000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      } catch {
        recorder = preferred
          ? new MediaRecorder(stream, { mimeType: preferred })
          : new MediaRecorder(stream);
      }

      this.recorder = recorder;
      this.mimeType = recorder.mimeType || preferred || 'audio/webm';
      this.startedAt = Date.now();
      this.active = true;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.chunks.push(ev.data);
        }
      };

      recorder.onerror = () => {
        this.callbacks.onError?.('Microphone capture interrupted. Please tap again.');
        this.cleanupHardware();
      };

      this.startRmsMeter(stream);
      // 250ms timeslice ensures short phrases and iOS Safari flush data reliably
      recorder.start(250);
      return true;
    } catch (err) {
      this.cleanupHardware();
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        this.callbacks.onError?.('Microphone permission denied. Allow mic access in browser settings.');
      } else if (name === 'NotFoundError') {
        this.callbacks.onError?.('No microphone found on this device.');
      } else {
        this.callbacks.onError?.('Could not start microphone. Please try again.');
      }
      return false;
    }
  }

  private startRmsMeter(stream: MediaStream): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.55;
      source.connect(analyser);

      this.audioCtx = ctx;
      this.analyser = analyser;

      const timeData = new Uint8Array(analyser.fftSize);
      const POLL_MS = 65;

      this.meterTimer = setInterval(() => {
        if (!this.active || !this.analyser) return;
        this.analyser.getByteTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const centered = (timeData[i] - 128) / 128;
          sumSq += centered * centered;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        // Scale to 0..1 with gentle sensitivity for speech
        const normalized = Math.min(1, rms * 4.2);
        this.callbacks.onLevel(normalized);

        const now = Date.now();
        if (rms >= 0.028) {
          this.voiceDetectedMs += POLL_MS;
          if (this.voiceDetectedMs >= 195) {
            this.hadVoice = true;
          }
          this.silenceStartAt = null;
        } else if (
          this.autoSendOnSilenceMs &&
          this.hadVoice &&
          !this.autoSilenceFired &&
          now - this.startedAt >= 900
        ) {
          if (this.silenceStartAt === null) {
            this.silenceStartAt = now;
          } else if (now - this.silenceStartAt >= this.autoSendOnSilenceMs) {
            this.autoSilenceFired = true;
            this.callbacks.onAutoSilence?.();
          }
        }
      }, POLL_MS);
    } catch {
      // If AudioContext fails (e.g. restricted headless browser), MediaRecorder still works
    }
  }

  async stop(): Promise<LiveMicRecordingResult | null> {
    if (!this.active && !this.recorder) {
      this.cleanupHardware();
      return null;
    }

    const recorder = this.recorder;
    const durationMs = Math.max(0, Date.now() - this.startedAt);
    const hadVoice = this.hadVoice;
    const fallbackMime = this.mimeType;

    this.active = false;
    this.stopMeter();

    if (!recorder || recorder.state === 'inactive') {
      const blob =
        this.chunks.length > 0 ? new Blob(this.chunks, { type: fallbackMime }) : null;
      this.chunks = [];
      this.cleanupHardware();
      if (!blob || blob.size === 0) return null;
      return { blob, mimeType: blob.type || fallbackMime, durationMs, hadVoice };
    }

    return new Promise<LiveMicRecordingResult | null>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        const finalMime = recorder.mimeType || fallbackMime || 'audio/webm';
        const blob = new Blob(this.chunks, { type: finalMime });
        this.chunks = [];
        this.cleanupHardware();
        if (blob.size === 0) {
          resolve(null);
          return;
        }
        resolve({ blob, mimeType: finalMime, durationMs, hadVoice });
      };

      const safety = setTimeout(finish, 900);
      recorder.onstop = () => {
        clearTimeout(safety);
        finish();
      };

      try {
        recorder.stop();
      } catch {
        clearTimeout(safety);
        finish();
      }
    });
  }

  cancel(): void {
    this.active = false;
    this.chunks = [];
    this.stopMeter();
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.onstop = null;
        this.recorder.ondataavailable = null;
        this.recorder.stop();
      } catch {
        // Ignore stop error
      }
    }
    this.cleanupHardware();
  }

  private stopMeter(): void {
    if (this.meterTimer) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    this.callbacks.onLevel(0);
  }

  private cleanupHardware(): void {
    this.active = false;
    this.stopMeter();
    this.recorder = null;
    this.analyser = null;

    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // Ignore close error
      }
      this.audioCtx = null;
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop error
        }
      }
      this.stream = null;
    }
  }
}
