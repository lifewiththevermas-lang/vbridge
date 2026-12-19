import { SpeakerSide } from '../types';

export interface RollingContextEntry {
  speaker: SpeakerSide;
  source: string;
  translated: string;
}

export interface ChunkerFlushPayload {
  text: string;
  reason: 'punctuation' | 'pause' | 'word_limit' | 'final' | 'manual';
  confidence?: number;
  rollingContext: RollingContextEntry[];
}

export interface ChunkerOptions {
  pauseMs?: number; // default 900ms
  maxWords?: number; // default 14 (within 12-15 words)
  maxContextTurns?: number; // default 3
  onFlush: (payload: ChunkerFlushPayload) => void;
  onInterimChange?: (bufferedText: string) => void;
}

const CLAUSE_END_REGEX = /[.?!।¿¡]\s*$/;

export class ChunkerService {
  private readonly pauseMs: number;
  private readonly maxWords: number;
  private readonly maxContextTurns: number;
  private readonly onFlush: (payload: ChunkerFlushPayload) => void;
  private readonly onInterimChange?: (bufferedText: string) => void;

  private committedBuffer = '';
  private latestInterim = '';
  private lastConfidence: number | undefined;
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;
  private rollingContext: RollingContextEntry[] = [];

  constructor(options: ChunkerOptions) {
    this.pauseMs = options.pauseMs ?? 900;
    this.maxWords = options.maxWords ?? 14;
    this.maxContextTurns = options.maxContextTurns ?? 3;
    this.onFlush = options.onFlush;
    this.onInterimChange = options.onInterimChange;
  }

  /**
   * Ingest live STT text chunks (interim or final).
   * Buffers interim text and flushes natural clauses on punctuation,
   * word limit (~12-15 words), or a >=900ms pause.
   */
  ingest(text: string, isFinal: boolean, confidence?: number): void {
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;

    if (typeof confidence === 'number') {
      this.lastConfidence = confidence;
    }

    this.clearPauseTimer();

    if (isFinal) {
      this.committedBuffer = this.joinSegments(this.committedBuffer, cleaned);
      this.latestInterim = '';
      this.emitInterim();

      if (this.shouldFlushImmediately(this.committedBuffer)) {
        const reason = CLAUSE_END_REGEX.test(this.committedBuffer)
          ? 'punctuation'
          : 'word_limit';
        this.flushBuffer(reason);
        return;
      }

      // Wait for natural pause (>=900ms) in case speaker continues clause
      this.schedulePauseFlush('final');
    } else {
      this.latestInterim = cleaned;
      const combined = this.joinSegments(this.committedBuffer, this.latestInterim);
      this.emitInterim();

      // If interim itself exceeds word limit significantly, wait slightly shorter pause or flush committed
      if (this.countWords(this.committedBuffer) >= this.maxWords) {
        this.flushBuffer('word_limit');
      } else if (this.countWords(combined) >= this.maxWords + 4 && CLAUSE_END_REGEX.test(combined)) {
        this.committedBuffer = combined;
        this.latestInterim = '';
        this.flushBuffer('punctuation');
        return;
      }

      this.schedulePauseFlush('pause');
    }
  }

  /**
   * Records a completed translated turn into the rolling 3-turn context window.
   */
  recordContextTurn(entry: RollingContextEntry): void {
    this.rollingContext = [...this.rollingContext, entry].slice(-this.maxContextTurns);
  }

  getRollingContext(): RollingContextEntry[] {
    return [...this.rollingContext];
  }

  /**
   * Forces any pending buffered speech to flush immediately (e.g. when user stops mic).
   */
  forceFlush(reason: ChunkerFlushPayload['reason'] = 'manual'): void {
    this.clearPauseTimer();
    const combined = this.joinSegments(this.committedBuffer, this.latestInterim);
    this.committedBuffer = '';
    this.latestInterim = '';
    this.emitInterim();

    if (combined.length > 0) {
      this.onFlush({
        text: combined,
        reason,
        confidence: this.lastConfidence,
        rollingContext: this.getRollingContext(),
      });
    }
  }

  /**
   * Resets all buffers and rolling context (essential when switching corridors).
   */
  reset(clearContext = true): void {
    this.clearPauseTimer();
    this.committedBuffer = '';
    this.latestInterim = '';
    this.lastConfidence = undefined;
    if (clearContext) {
      this.rollingContext = [];
    }
    this.emitInterim();
  }

  private schedulePauseFlush(reason: 'pause' | 'final'): void {
    this.clearPauseTimer();
    this.pauseTimer = setTimeout(() => {
      const combined = this.joinSegments(this.committedBuffer, this.latestInterim);
      if (!combined) return;
      this.committedBuffer = '';
      this.latestInterim = '';
      this.emitInterim();
      this.onFlush({
        text: combined,
        reason,
        confidence: this.lastConfidence,
        rollingContext: this.getRollingContext(),
      });
    }, this.pauseMs);
  }

  private flushBuffer(reason: ChunkerFlushPayload['reason']): void {
    this.clearPauseTimer();
    const text = this.committedBuffer.trim();
    this.committedBuffer = '';
    this.emitInterim();
    if (!text) return;

    this.onFlush({
      text,
      reason,
      confidence: this.lastConfidence,
      rollingContext: this.getRollingContext(),
    });
  }

  private shouldFlushImmediately(text: string): boolean {
    if (CLAUSE_END_REGEX.test(text)) return true;
    return this.countWords(text) >= this.maxWords;
  }

  private countWords(text: string): number {
    if (!text.trim()) return 0;
    return text.trim().split(/\s+/).length;
  }

  private joinSegments(a: string, b: string): string {
    if (!a) return b;
    if (!b) return a;
    return `${a} ${b}`.replace(/\s+/g, ' ').trim();
  }

  private emitInterim(): void {
    if (this.onInterimChange) {
      this.onInterimChange(this.joinSegments(this.committedBuffer, this.latestInterim));
    }
  }

  private clearPauseTimer(): void {
    if (this.pauseTimer !== null) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
  }
}
