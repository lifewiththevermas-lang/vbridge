import { AppNotice, LocaleCode, PipelineStatus, VoiceGender } from '../types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

export interface AudioPipelineCallbacks {
  onSpeechChunk: (text: string, isFinal: boolean, confidence?: number) => void;
  onStatusChange: (status: PipelineStatus) => void;
  onNotice: (notice: AppNotice) => void;
  onRestartCountChange?: (count: number) => void;
  onBeforeRestart?: () => void;
  onVoiceGenderChange?: (gender: VoiceGender, medianHz: number | null) => void;
}

/**
 * Lightweight normalized autocorrelation pitch (F0) detector for voiced human speech.
 * Rejects silence, broadband street noise, and coughing via RMS energy + peak-clarity gates.
 */
export function detectPitchHz(buffer: Float32Array, sampleRate: number): number | null {
  const size = buffer.length;
  if (size < 512 || sampleRate < 8000) return null;

  // 1. RMS energy gate (ignore silence and faint ambient hiss)
  let sumSq = 0;
  for (let i = 0; i < size; i++) {
    sumSq += buffer[i] * buffer[i];
  }
  const rms = Math.sqrt(sumSq / size);
  if (rms < 0.018) return null;

  // 2. Normalized autocorrelation over human fundamental frequency range (75 Hz – 330 Hz)
  const minLag = Math.max(2, Math.floor(sampleRate / 330));
  const maxLag = Math.min(Math.floor(size / 2), Math.floor(sampleRate / 75));
  if (maxLag <= minLag) return null;

  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let cross = 0;
    let energyA = 0;
    let energyB = 0;
    const limit = size - lag;
    for (let i = 0; i < limit; i++) {
      const a = buffer[i];
      const b = buffer[i + lag];
      cross += a * b;
      energyA += a * a;
      energyB += b * b;
    }
    const denom = Math.sqrt(energyA * energyB);
    if (denom === 0) continue;
    const corr = cross / denom;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  // Clarity gate: reject unvoiced consonants, coughing, and noisy background chatter
  if (bestLag <= 0 || bestCorr < 0.55) return null;

  const hz = sampleRate / bestLag;
  if (hz < 75 || hz > 330) return null;
  return Math.round(hz);
}

export function computeRunningMedian(samples: number[]): number | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Maps smoothed median F0 (Hz) to vocal register.
 * Typical adult ranges: male ~85–160 Hz, female ~175–265 Hz.
 */
export function classifyPitchGender(medianHz: number | null): VoiceGender {
  if (medianHz === null || medianHz <= 0) return 'unknown';
  if (medianHz < 162) return 'male';
  if (medianHz >= 172) return 'female';
  return 'unknown';
}

/**
 * Detects environments where Web Speech API exists on `window` but lacks Google's
 * proprietary cloud speech keys or secure-context audio access (e.g. embedded webviews,
 * Electron/VS Code/IDE previews, unbranded Chromium, or non-HTTPS LAN URLs).
 */
function isLikelyEmbeddedOrRestrictedBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  const ua = navigator.userAgent || '';
  const isElectronOrWebview = /Electron|HeadlessChrome|wv\)/i.test(ua);
  const insecureNonLocal =
    !window.isSecureContext &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1';
  return inIframe || isElectronOrWebview || insecureNonLocal;
}

/**
 * Continuous Web Speech API Speech-to-Text pipeline with:
 * - Automatic watchdog restart on silence/browser 60s timeout
 * - Smart diagnostics distinguishing embedded preview, offline, denied mic, and transient network errors
 * - Half-Duplex Echo Guard (pauses mic during TTS playback, resumes cleanly after acoustic tail)
 * - Confidence filter to reject faint background chatter
 * - Zero-stale-state locale switching
 */
function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function cancelSpeechSynthesisSafely(): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    const wasActive = Boolean(window.speechSynthesis.speaking || window.speechSynthesis.pending);
    window.speechSynthesis.cancel();
    return wasActive;
  } catch {
    return false;
  }
}

export class AudioPipelineService {
  private recognition: SpeechRecognitionInstanceLike | null = null;
  private locale: LocaleCode = 'en-US';
  private minConfidence = 0.45;
  private echoGuardEnabled = true;

  private activeSession = false;
  private pausedForEchoGuard = false;
  private isRecognitionRunning = false;
  private hasReceivedAudio = false;
  private hasStartedBefore = false;
  private launchStartedAt = 0;
  private lastTtsEndedAt = 0;
  private restartCount = 0;
  private consecutiveErrorCount = 0;
  private invalidStateRetryCount = 0;
  private lastActivityAt = 0;

  private startDelayTimer: ReturnType<typeof setTimeout> | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private echoResumeTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;

  // Optional parallel acoustic pitch (F0) tracker — never blocks STT if denied/unsupported
  private pitchStream: MediaStream | null = null;
  private pitchAudioCtx: AudioContext | null = null;
  private pitchAnalyser: AnalyserNode | null = null;
  private pitchBuffer: Float32Array<ArrayBuffer> | null = null;
  private pitchTimer: ReturnType<typeof setInterval> | null = null;
  private pitchSamples: number[] = [];
  private detectedGender: VoiceGender = 'unknown';
  private detectedMedianHz: number | null = null;
  private pitchSessionToken = 0;

  private callbacks: AudioPipelineCallbacks;
  private visibilityListenerBound = () => this.handleVisibilityChange();

  constructor(callbacks: AudioPipelineCallbacks) {
    this.callbacks = callbacks;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.visibilityListenerBound);
    }
  }

  /**
   * Release hardware mic / AudioContext cleanly if iOS Safari or Android Chrome
   * backgrounds the tab mid-session, preventing stuck Bluetooth recording states.
   */
  private handleVisibilityChange(): void {
    if (typeof document === 'undefined' || !this.activeSession) return;
    if (document.visibilityState === 'hidden') {
      this.callbacks.onBeforeRestart?.();
      this.stopPitchDetection();
      this.teardownRecognition(true);
      this.callbacks.onStatusChange('paused');
    } else if (document.visibilityState === 'visible' && !this.pausedForEchoGuard) {
      this.lastActivityAt = Date.now();
      this.launchRecognition();
      if (!isIOSDevice()) {
        void this.startPitchDetection();
      }
    }
  }

  destroy(): void {
    this.stop();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListenerBound);
    }
  }

  static isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructorLike;
      webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
    };
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  }

  static isEmbeddedPreview(): boolean {
    return isLikelyEmbeddedOrRestrictedBrowser();
  }

  private getConstructor(): SpeechRecognitionConstructorLike | null {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructorLike;
      webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
    };
    return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
  }

  getLocale(): LocaleCode {
    return this.locale;
  }

  getRestartCount(): number {
    return this.restartCount;
  }

  isRunning(): boolean {
    return this.activeSession;
  }

  configure(options: { minConfidence?: number; echoGuardEnabled?: boolean }): void {
    if (typeof options.minConfidence === 'number') {
      this.minConfidence = options.minConfidence;
    }
    if (typeof options.echoGuardEnabled === 'boolean') {
      this.echoGuardEnabled = options.echoGuardEnabled;
    }
  }

  /**
   * Switches STT recognition locale cleanly with zero stale handlers.
   */
  setLocale(newLocale: LocaleCode): void {
    const changed = this.locale !== newLocale;
    this.locale = newLocale;
    if (changed && this.activeSession) {
      this.teardownRecognition(true);
      if (!this.pausedForEchoGuard) {
        this.scheduleRestart(180, false);
      }
    }
  }

  getDetectedVoiceGender(): { gender: VoiceGender; medianHz: number | null } {
    return { gender: this.detectedGender, medianHz: this.detectedMedianHz };
  }

  start(locale?: LocaleCode): boolean {
    if (locale) {
      this.locale = locale;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.callbacks.onStatusChange('paused');
      this.callbacks.onNotice({
        kind: 'offline',
        title: 'You are currently offline',
        message:
          'Browser live speech recognition requires an active internet connection on this device.',
        hint: 'Quick Type, Demo simulation, Offline Phrasebooks, Vault, and Glossary all continue working 100% offline below.',
      });
      return false;
    }

    if (!AudioPipelineService.isSupported()) {
      this.callbacks.onStatusChange('paused');
      this.callbacks.onNotice({
        kind: 'unsupported',
        title: 'Live Speech-to-Text unavailable in this browser',
        message:
          'This browser does not expose the Web Speech Recognition API.',
        hint: 'Open VBridge in Google Chrome, Microsoft Edge, or Safari on HTTPS or localhost for hands-free mic dictation, or use Quick Type / Demo below.',
      });
      return false;
    }

    if (
      typeof window !== 'undefined' &&
      !window.isSecureContext &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      this.callbacks.onStatusChange('paused');
      this.callbacks.onNotice({
        kind: 'embedded_preview',
        title: 'HTTPS required for mobile microphone',
        message:
          'Browsers block live microphone access on non-HTTPS network URLs.',
        hint: 'Serve VBridge over HTTPS (or localhost) for live mic — Quick Type and Demo modes work right away below.',
      });
      return false;
    }

    // Full cleanup of any previous session/timers/tracks before starting a fresh instance
    this.clearTimers();
    this.stopPitchDetection();
    this.teardownRecognition(true);

    const wasTtsActive = cancelSpeechSynthesisSafely();
    if (wasTtsActive) {
      this.lastTtsEndedAt = Date.now();
    }

    this.activeSession = true;
    this.pausedForEchoGuard = false;
    this.hasReceivedAudio = false;
    this.consecutiveErrorCount = 0;
    this.invalidStateRetryCount = 0;
    this.lastActivityAt = Date.now();
    this.pitchSamples = [];
    this.detectedGender = 'unknown';
    this.detectedMedianHz = null;
    this.callbacks.onVoiceGenderChange?.('unknown', null);
    this.startWatchdog();

    const isIOS = isIOSDevice();
    const recentlyPlayedTts = wasTtsActive || Date.now() - this.lastTtsEndedAt < 400;
    const needsSessionSwitchDelay = recentlyPlayedTts || (isIOS && this.hasStartedBefore);
    this.hasStartedBefore = true;

    if (needsSessionSwitchDelay) {
      // Give iOS Safari ~150ms to switch AVAudioSession cleanly from Playback to Record
      this.callbacks.onStatusChange('listening');
      this.startDelayTimer = setTimeout(() => {
        this.startDelayTimer = null;
        if (!this.activeSession || this.pausedForEchoGuard) return;
        this.launchRecognition();
        if (!isIOS) {
          void this.startPitchDetection();
        }
      }, 150);
    } else {
      this.launchRecognition();
      if (!isIOS) {
        void this.startPitchDetection();
      }
    }
    return true;
  }

  stop(): void {
    this.activeSession = false;
    this.pausedForEchoGuard = false;
    this.clearTimers();
    this.stopPitchDetection();
    this.teardownRecognition(true);
    this.callbacks.onStatusChange('idle');
  }

  /**
   * Half-Duplex Echo Guard: called right when TTS starts speaking.
   */
  notifyTtsStart(): void {
    this.lastTtsEndedAt = Date.now();
    if (!this.activeSession || !this.echoGuardEnabled) return;
    if (this.echoResumeTimer) {
      clearTimeout(this.echoResumeTimer);
      this.echoResumeTimer = null;
    }
    if (!this.pausedForEchoGuard) {
      this.pausedForEchoGuard = true;
      this.stopPitchDetection();
      this.teardownRecognition(true);
      this.callbacks.onStatusChange('echo_guard');
    }
  }

  /**
   * Half-Duplex Echo Guard: called when TTS queue finishes speaking.
   * Waits 360ms for speaker room-echo tail to decay, then resumes mic seamlessly.
   */
  notifyTtsEnd(): void {
    this.lastTtsEndedAt = Date.now();
    if (!this.activeSession || !this.pausedForEchoGuard) return;
    if (this.echoResumeTimer) {
      clearTimeout(this.echoResumeTimer);
    }
    this.echoResumeTimer = setTimeout(() => {
      this.echoResumeTimer = null;
      if (!this.activeSession) return;
      this.pausedForEchoGuard = false;
      this.lastActivityAt = Date.now();
      this.launchRecognition();
      if (!isIOSDevice()) {
        void this.startPitchDetection();
      }
    }, 360);
  }

  private launchRecognition(): void {
    if (!this.activeSession || this.pausedForEchoGuard) return;

    const Ctor = this.getConstructor();
    if (!Ctor) return;

    // Cancel any lingering speech synthesis and fully abort/detach any prior instance
    cancelSpeechSynthesisSafely();
    this.teardownRecognition(true);
    this.launchStartedAt = Date.now();

    // Always instantiate a brand new SpeechRecognition instance per session
    const rec = new Ctor();
    rec.lang = this.locale;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      this.isRecognitionRunning = true;
      this.invalidStateRetryCount = 0;
      this.lastActivityAt = Date.now();
      if (this.activeSession && !this.pausedForEchoGuard) {
        this.callbacks.onStatusChange('listening');
      }
    };

    rec.onaudiostart = () => {
      this.hasReceivedAudio = true;
      this.consecutiveErrorCount = 0;
      this.lastActivityAt = Date.now();
    };

    rec.onspeechstart = () => {
      this.hasReceivedAudio = true;
      this.consecutiveErrorCount = 0;
      this.lastActivityAt = Date.now();
    };

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      if (!this.activeSession || this.pausedForEchoGuard) return;
      this.hasReceivedAudio = true;
      this.consecutiveErrorCount = 0;
      this.lastActivityAt = Date.now();

      const interimParts: string[] = [];
      let latestInterimConfidence: number | undefined;

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const alt = result?.[0];
        if (!alt?.transcript) continue;

        const transcript = alt.transcript.replace(/\s+/g, ' ').trim();
        if (!transcript) continue;

        const confidence = typeof alt.confidence === 'number' ? alt.confidence : 0;

        if (result.isFinal) {
          // Confidence filter on final results (some mobile browsers report 0 on valid speech,
          // so only filter when confidence is explicitly > 0 and below threshold)
          if (confidence > 0 && confidence < this.minConfidence) {
            continue;
          }
          this.callbacks.onSpeechChunk(
            transcript,
            true,
            confidence > 0 ? confidence : undefined
          );
        } else {
          interimParts.push(transcript);
          if (confidence > 0) latestInterimConfidence = confidence;
        }
      }

      // Emit combined interim text (or empty string if all segments in this event finalized)
      this.callbacks.onSpeechChunk(
        interimParts.join(' ').trim(),
        false,
        latestInterimConfidence
      );
    };

    rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
      const code = event.error || 'unknown';
      if (code === 'aborted' && (!this.activeSession || this.pausedForEchoGuard)) {
        return;
      }

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        this.activeSession = false;
        this.clearTimers();
        this.callbacks.onStatusChange('error');
        this.callbacks.onNotice({
          kind: 'permission_denied',
          title: 'Microphone permission denied',
          message:
            'Your browser blocked microphone access for VBridge.',
          hint: 'Enable Microphone in browser Site Settings (or iOS Settings → Safari → Microphone → Allow), then tap Start again. Quick Type works immediately below.',
        });
        return;
      }

      if (code === 'audio-capture') {
        this.activeSession = false;
        this.clearTimers();
        this.callbacks.onStatusChange('error');
        this.callbacks.onNotice({
          kind: 'audio_capture',
          title: 'No microphone detected',
          message:
            'No active audio input device was found on this system.',
          hint: 'Connect a headset or check your OS microphone settings, or use Quick Type / Demo below.',
        });
        return;
      }

      if (code === 'network') {
        const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
        const failedImmediately = Date.now() - this.launchStartedAt < 2500 && !this.hasReceivedAudio;

        if (isOffline) {
          this.activeSession = false;
          this.clearTimers();
          this.callbacks.onStatusChange('paused');
          this.callbacks.onNotice({
            kind: 'offline',
            title: 'Device is offline — Keyboard Fallback active',
            message:
              'Browser speech recognition cannot reach its transcription service while offline.',
            hint: 'Use Quick Type, Demo simulation, or Offline Phrasebooks below until connectivity returns.',
          });
          return;
        }

        // Chromium / Electron / embedded preview browsers expose webkitSpeechRecognition
        // without Google's proprietary speech API keys, causing an immediate 'network' error
        // even when online. Stop immediately instead of looping!
        if (failedImmediately || isLikelyEmbeddedOrRestrictedBrowser()) {
          this.activeSession = false;
          this.clearTimers();
          this.callbacks.onStatusChange('paused');
          this.callbacks.onNotice({
            kind: 'embedded_preview',
            title: 'Embedded preview / Chromium STT blocked — Keyboard Fallback ready',
            message:
              'This preview webview or unbranded Chromium browser cannot reach Google Web Speech servers.',
            hint: 'Open VBridge directly in Google Chrome, Edge, or Safari on HTTPS or localhost for live mic — or use Quick Type / Demo buttons right here.',
          });
          return;
        }

        this.consecutiveErrorCount += 1;
        if (this.consecutiveErrorCount >= 2) {
          this.activeSession = false;
          this.clearTimers();
          this.callbacks.onStatusChange('paused');
          this.callbacks.onNotice({
            kind: 'network',
            title: 'Speech service connection interrupted',
            message:
              'Browser speech recognition lost connection to its cloud transcription service.',
            hint: 'Check your firewall/VPN or tap Start again. Quick Type and Offline Phrasebooks remain ready below.',
          });
        }
        return;
      }

      // 'no-speech' is normal during silence — let onend watchdog restart silently
      if (code === 'no-speech') {
        return;
      }

      this.consecutiveErrorCount += 1;
    };

    rec.onend = () => {
      this.isRecognitionRunning = false;
      if (this.recognition === rec) {
        this.recognition = null;
      }

      // Automatic seamless watchdog restart for long speeches (1–5+ min) & silence timeouts
      if (this.activeSession && !this.pausedForEchoGuard) {
        this.callbacks.onBeforeRestart?.();
        const delay = Math.min(1200, 140 + this.consecutiveErrorCount * 200);
        this.scheduleRestart(delay, true);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch (err) {
      // Safely handle InvalidStateError / rapid-tap race without freezing the UI
      this.teardownRecognition(true);
      const isInvalidState =
        err instanceof DOMException
          ? err.name === 'InvalidStateError'
          : err instanceof Error && /InvalidStateError|already started/i.test(err.message);
      this.invalidStateRetryCount += 1;
      if (this.invalidStateRetryCount <= 2) {
        this.scheduleRestart(isInvalidState ? 180 : 350, true);
      } else {
        this.activeSession = false;
        this.clearTimers();
        this.stopPitchDetection();
        this.callbacks.onStatusChange('idle');
      }
    }
  }

  private scheduleRestart(delayMs: number, incrementCounter: boolean): void {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
    }
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (!this.activeSession || this.pausedForEchoGuard) return;
      if (incrementCounter) {
        this.restartCount += 1;
        this.callbacks.onRestartCountChange?.(this.restartCount);
      }
      this.launchRecognition();
    }, delayMs);
  }

  /**
   * Periodic watchdog checks if recognition died silently after >52s without firing onend.
   */
  private startWatchdog(): void {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      if (!this.activeSession || this.pausedForEchoGuard) return;
      const elapsed = Date.now() - this.lastActivityAt;
      if (!this.isRecognitionRunning && !this.restartTimer) {
        this.scheduleRestart(150, true);
      } else if (elapsed > 52_000) {
        // Proactively cycle before Chrome/iOS 60s hard ceiling drops audio
        this.lastActivityAt = Date.now();
        this.callbacks.onBeforeRestart?.();
        this.teardownRecognition(true);
        this.scheduleRestart(140, true);
      }
    }, 6000);
  }

  private teardownRecognition(abort: boolean): void {
    const rec = this.recognition;
    this.recognition = null;
    this.isRecognitionRunning = false;
    if (!rec) return;
    rec.onstart = null;
    rec.onaudiostart = null;
    rec.onspeechstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (abort) rec.abort();
      else rec.stop();
    } catch {
      // Ignore already-stopped errors
    }
  }

  private clearTimers(): void {
    if (this.startDelayTimer) {
      clearTimeout(this.startDelayTimer);
      this.startDelayTimer = null;
    }
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.echoResumeTimer) {
      clearTimeout(this.echoResumeTimer);
      this.echoResumeTimer = null;
    }
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  /**
   * Starts lightweight parallel pitch (F0) sampling using getUserMedia + AudioContext + AnalyserNode.
   * Fails silently if blocked/unsupported (e.g., iOS Safari mic sharing restrictions) so STT is never interrupted.
   */
  private async startPitchDetection(): Promise<void> {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    // On iOS Safari, concurrent getUserMedia conflicts with webkitSpeechRecognition's
    // AVAudioSession route on 2nd+ taps. Skip gracefully and keep gender='unknown'.
    if (isIOSDevice()) return;
    if (!navigator.mediaDevices?.getUserMedia) return;

    this.stopPitchDetection();
    const token = ++this.pitchSessionToken;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      // User may have stopped/canceled while permission prompt was open — release immediately!
      if (!this.activeSession || this.pausedForEchoGuard || token !== this.pitchSessionToken) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => undefined);
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      this.pitchStream = stream;
      this.pitchAudioCtx = ctx;
      this.pitchAnalyser = analyser;
      this.pitchBuffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

      this.pitchTimer = setInterval(() => {
        if (!this.activeSession || this.pausedForEchoGuard || !this.pitchAnalyser || !this.pitchBuffer || !this.pitchAudioCtx) {
          return;
        }
        this.pitchAnalyser.getFloatTimeDomainData(this.pitchBuffer);
        const f0 = detectPitchHz(this.pitchBuffer, this.pitchAudioCtx.sampleRate);
        if (f0 === null) return;

        // Rolling window of last 25 voiced frames (~4.5s) smoothed by median
        this.pitchSamples = [...this.pitchSamples, f0].slice(-25);
        if (this.pitchSamples.length < 3) return;

        const median = computeRunningMedian(this.pitchSamples);
        const nextGender = classifyPitchGender(median);
        if (nextGender !== this.detectedGender || median !== this.detectedMedianHz) {
          this.detectedGender = nextGender;
          this.detectedMedianHz = median;
          this.callbacks.onVoiceGenderChange?.(nextGender, median);
        }
      }, 180);
    } catch {
      // Graceful degradation — keep detectedVoiceGender as 'unknown' and never block STT
      this.stopPitchDetection();
    }
  }

  /**
   * 100% leak-free release of microphone stream, interval, and AudioContext
   * so Bluetooth headsets disconnect cleanly.
   */
  private stopPitchDetection(): void {
    this.pitchSessionToken += 1;
    if (this.pitchTimer) {
      clearInterval(this.pitchTimer);
      this.pitchTimer = null;
    }
    this.pitchAnalyser = null;
    this.pitchBuffer = null;
    if (this.pitchStream) {
      this.pitchStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore already stopped track
        }
      });
      this.pitchStream = null;
    }
    if (this.pitchAudioCtx) {
      const ctx = this.pitchAudioCtx;
      this.pitchAudioCtx = null;
      void ctx.close().catch(() => undefined);
    }
  }
}
