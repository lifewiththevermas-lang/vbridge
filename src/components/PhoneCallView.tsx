import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileAudio,
  Loader2,
  Mic,
  PhoneCall,
  Send,
  Settings,
  Square,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  AudioTranslationResult,
  EnglishLocale,
  MexicoTone,
  PipelineStatus,
  SpeakerSide,
  TranscriptTurn,
  VoiceGender,
  VoiceGenderPreference,
} from '../types';

interface QuickPhoneReply {
  id: string;
  formal: string;
  casual: string;
  en: string;
}

const QUICK_PHONE_REPLIES: QuickPhoneReply[] = [
  {
    id: 'reply-translator',
    formal: 'Un momento por favor, estoy usando un traductor.',
    casual: 'Un momento por favor, estoy usando un traductor.',
    en: 'One moment please, I am using a translator.',
  },
  {
    id: 'reply-slower',
    formal: '¿Puede hablar más despacio, por favor?',
    casual: '¿Puedes hablar más despacio, por favor?',
    en: 'Can you speak more slowly, please?',
  },
  {
    id: 'reply-repeat',
    formal: '¿Me puede repetir eso, por favor?',
    casual: '¿Me puedes repetir eso, por favor?',
    en: 'Can you repeat that, please?',
  },
  {
    id: 'reply-whatsapp',
    formal: '¿Me puede mandar esa información por WhatsApp?',
    casual: '¿Me puedes mandar esa información por WhatsApp?',
    en: 'Can you send that info on WhatsApp?',
  },
  {
    id: 'reply-understand',
    formal: 'Sí, entiendo. Gracias.',
    casual: 'Sí, entiendo. Gracias.',
    en: 'Yes, I understand. Thank you.',
  },
  {
    id: 'reply-second',
    formal: 'No hablo mucho español, un segundo.',
    casual: 'No hablo mucho español, un segundo.',
    en: "I don't speak much Spanish, one second.",
  },
];

export type PhoneDirection = 'auto' | 'es_to_en' | 'en_to_es';

interface PhoneCallViewProps {
  tone: MexicoTone;
  englishLocale: EnglishLocale;
  phoneDirection: PhoneDirection;
  onChangePhoneDirection: (dir: PhoneDirection) => void;
  voiceGenderPreference: VoiceGenderPreference;
  onChangeVoiceGender: (pref: VoiceGenderPreference) => void;
  ttsRate: number;
  onChangeTtsRate: (rate: number) => void;
  status: PipelineStatus;
  activeSpeaker: SpeakerSide | null;
  committedBuffer: string;
  interimText: string;
  detectedGender: VoiceGender;
  detectedMedianHz: number | null;
  autoTranslateCaller: boolean;
  onToggleAutoTranslateCaller: () => void;
  callerTurns: TranscriptTurn[];
  isTranslating: boolean;
  hasApiKey: boolean;
  audioResult: AudioTranslationResult | null;
  audioBusy: boolean;
  audioError: { kind: 'missing_key' | 'offline' | 'api_error'; message: string } | null;
  onDismissAudioError: () => void;
  onToggleUnifiedMic: () => void;
  onToggleCallerMic: () => void;
  onToggleEnglishReplyMic: () => void;
  onTranslateCallerNow: () => void;
  onTranslateTypedInCall: (text: string, direction: PhoneDirection) => Promise<void>;
  onClearCallerBuffer: () => void;
  onSpeakSpanishReply: (text: string) => void;
  onSpeakEnglishText: (text: string) => void;
  onReplayTurn: (turn: TranscriptTurn) => void;
  onStopAudio: () => void;
  onUploadAudio: (file: File) => void;
  onOpenSettings: () => void;
}

export const PhoneCallView: React.FC<PhoneCallViewProps> = ({
  tone,
  englishLocale,
  phoneDirection,
  onChangePhoneDirection,
  voiceGenderPreference,
  onChangeVoiceGender,
  ttsRate,
  onChangeTtsRate,
  status,
  activeSpeaker,
  committedBuffer,
  interimText,
  detectedGender,
  detectedMedianHz,
  autoTranslateCaller,
  onToggleAutoTranslateCaller,
  callerTurns,
  isTranslating,
  audioResult,
  audioBusy,
  audioError,
  onDismissAudioError,
  onToggleUnifiedMic,
  onTranslateCallerNow,
  onTranslateTypedInCall,
  onClearCallerBuffer,
  onSpeakSpanishReply,
  onSpeakEnglishText,
  onReplayTurn,
  onStopAudio,
  onUploadAudio,
  onOpenSettings,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const voiceNoteRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceNoteStreamRef = useRef<MediaStream | null>(null);
  const voiceNoteTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [recordingVoiceNote, setRecordingVoiceNote] = useState(false);
  const [voiceNoteSec, setVoiceNoteSec] = useState(0);
  const [phoneTypedInput, setPhoneTypedInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastReplyPlayed, setLastReplyPlayed] = useState<string | null>(null);

  const stopVoiceNoteTracks = () => {
    if (voiceNoteTimerRef.current) {
      clearInterval(voiceNoteTimerRef.current);
      voiceNoteTimerRef.current = null;
    }
    if (voiceNoteStreamRef.current) {
      voiceNoteStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      voiceNoteStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (voiceNoteRecorderRef.current && voiceNoteRecorderRef.current.state !== 'inactive') {
        try {
          voiceNoteRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopVoiceNoteTracks();
    };
  }, []);

  const handleToggleRecordVoiceNote = async () => {
    if (recordingVoiceNote && voiceNoteRecorderRef.current) {
      try {
        if (voiceNoteRecorderRef.current.state !== 'inactive') {
          voiceNoteRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      setRecordingVoiceNote(false);
      return;
    }

    if (
      typeof window === 'undefined' ||
      typeof MediaRecorder === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      voiceNoteStreamRef.current = stream;

      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      let mimeType = '';
      for (const c of candidates) {
        if (MediaRecorder.isTypeSupported(c)) {
          mimeType = c;
          break;
        }
      }

      let rec: MediaRecorder;
      try {
        const opts: MediaRecorderOptions = { audioBitsPerSecond: 32000 };
        if (mimeType) opts.mimeType = mimeType;
        rec = new MediaRecorder(stream, opts);
      } catch {
        rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      }

      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        const finalMime = (rec.mimeType || mimeType || 'audio/webm').split(';')[0];
        const ext = finalMime.includes('mp4') ? 'm4a' : finalMime.includes('ogg') ? 'ogg' : 'webm';
        stopVoiceNoteTracks();
        voiceNoteRecorderRef.current = null;
        setRecordingVoiceNote(false);
        setVoiceNoteSec(0);
        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: finalMime });
          const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: finalMime });
          onUploadAudio(file);
        }
      };

      voiceNoteRecorderRef.current = rec;
      setVoiceNoteSec(0);
      setRecordingVoiceNote(true);
      voiceNoteTimerRef.current = setInterval(() => {
        setVoiceNoteSec((s) => s + 1);
      }, 1000);
      rec.start();
    } catch {
      stopVoiceNoteTracks();
      setRecordingVoiceNote(false);
    }
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  const isListeningAny =
    status === 'listening' || status === 'echo_guard' || activeSpeaker !== null;
  const isEchoGuard = status === 'echo_guard';
  const fullBuffer = `${committedBuffer} ${interimText}`.replace(/\s+/g, ' ').trim();
  const latestCallerTurn = callerTurns[0] ?? null;

  const handleSwitchDirection = (next: PhoneDirection) => {
    if (next === phoneDirection) return;
    onChangePhoneDirection(next);
  };

  const cycleTypedDirection = () => {
    const order: PhoneDirection[] = ['auto', 'es_to_en', 'en_to_es'];
    const next = order[(order.indexOf(phoneDirection) + 1) % order.length];
    handleSwitchDirection(next);
  };

  const handlePhoneTypeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phoneTypedInput.trim();
    if (!cleaned || isTranslating) return;
    setPhoneTypedInput('');
    await onTranslateTypedInCall(cleaned, phoneDirection);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked on non-HTTPS context
    }
  };

  const handleReplyTap = (replyText: string) => {
    setLastReplyPlayed(replyText);
    onSpeakSpanishReply(replyText);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadAudio(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* =================================================================
          TOP: DEAD-SIMPLE LIVE PHONE CONTROLS (Listen • ES → EN | Speak • EN → ES)
         ================================================================= */}
      <section
        aria-label="Live bidirectional phone call interpreter"
        className="vb-card rounded-2xl border border-slate-700/70 p-3 space-y-2.5 shadow-xl w-full max-w-full min-w-0"
      >
        {/* Minimal Status Bar: Echo Guard dot + Auto 1.5s + Stop Audio */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border shrink-0 ${
                isEchoGuard
                  ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-300'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  isEchoGuard ? 'bg-indigo-400 animate-pulse' : 'bg-emerald-400'
                }`}
              />
              {isEchoGuard ? 'Echo Guard paused mic' : 'Echo Guard on'}
            </span>

            {detectedGender !== 'unknown' && (
              <span className="inline-flex items-center rounded-full vb-subtle px-1.5 py-0.5 text-[10px] font-bold vb-text-secondary shrink-0">
                {detectedGender === 'male' ? 'M' : 'F'}
                {detectedMedianHz ? ` ${detectedMedianHz}Hz` : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {status === 'speaking' && (
              <button
                type="button"
                onClick={onStopAudio}
                className="h-7 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                Stop
              </button>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={autoTranslateCaller}
              onClick={onToggleAutoTranslateCaller}
              className={`h-7 px-2 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                autoTranslateCaller
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                  : 'vb-subtle vb-text-muted border-transparent hover:border-slate-500'
              }`}
            >
              Auto 1.5s: {autoTranslateCaller ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* UNIFIED PHONE VOICE BAR: 3-Way Direction Pill (Auto | ES→EN | EN→ES) + One Full-Width Mic Button */}
        <div className="space-y-2 w-full max-w-full min-w-0">
          <div
            role="group"
            aria-label="Phone call direction"
            className="grid grid-cols-3 gap-1 p-0.5 rounded-xl vb-subtle w-full"
          >
            {(
              [
                { value: 'auto', label: 'Auto' },
                { value: 'es_to_en', label: 'ES→EN' },
                { value: 'en_to_es', label: 'EN→ES' },
              ] as Array<{ value: PhoneDirection; label: string }>
            ).map((opt) => {
              const active = phoneDirection === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSwitchDirection(opt.value)}
                  className={`h-7 px-2 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                    active
                      ? opt.value === 'es_to_en'
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : opt.value === 'en_to_es'
                          ? 'bg-teal-500 text-slate-950 shadow-sm'
                          : 'bg-gradient-to-r from-teal-500 to-indigo-500 text-white shadow-sm'
                      : 'vb-text-secondary hover:opacity-90'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleUnifiedMic}
            aria-pressed={isListeningAny}
            className={`w-full h-12 min-w-0 px-3 rounded-xl font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-md transition cursor-pointer ${
              isListeningAny
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : phoneDirection === 'es_to_en'
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  : phoneDirection === 'en_to_es'
                    ? 'bg-teal-500 hover:bg-teal-400 text-slate-950'
                    : 'bg-gradient-to-r from-teal-500 to-indigo-500 hover:opacity-95 text-white'
            }`}
          >
            {isListeningAny ? (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse shrink-0" />
                <span className="truncate">Listening... Tap to Stop</span>
              </>
            ) : phoneDirection === 'es_to_en' ? (
              <>
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span className="truncate">Listen • ES → EN</span>
              </>
            ) : phoneDirection === 'en_to_es' ? (
              <>
                <Mic className="w-4 h-4 shrink-0" />
                <span className="truncate">Speak • EN → ES</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4 shrink-0" />
                <span className="truncate">Speak / Listen • Auto (ES ↔ EN)</span>
              </>
            )}
          </button>
        </div>

        {/* Compact Voice (Auto | M | F) & Speed (0.85x | 1.0x | 1.15x) Micro-Row */}
        <div className="h-7 w-full max-w-full min-w-0 overflow-hidden flex items-center justify-between gap-1.5">
          <div
            className="inline-flex items-center gap-1 min-w-0 shrink"
            role="group"
            aria-label="Phone TTS voice gender"
          >
            {(
              [
                { value: 'auto', label: 'Auto' },
                { value: 'male', label: 'M' },
                { value: 'female', label: 'F' },
              ] as Array<{ value: VoiceGenderPreference; label: string }>
            ).map((opt) => {
              const active = voiceGenderPreference === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeVoiceGender(opt.value)}
                  className={`h-7 px-2 rounded-lg text-[11px] font-bold border cursor-pointer shrink-0 ${
                    active
                      ? 'bg-teal-500 text-slate-950 border-teal-400'
                      : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div
            className="inline-flex items-center gap-1 tabular-nums min-w-0 shrink"
            role="group"
            aria-label="Phone TTS playback speed"
          >
            {(
              [
                { rate: 0.85, label: '0.85×' },
                { rate: 1.0, label: '1.0×' },
                { rate: 1.15, label: '1.15×' },
              ] as const
            ).map((opt) => {
              const active = Math.abs(ttsRate - opt.rate) < 0.03;
              return (
                <button
                  key={opt.rate}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeTtsRate(opt.rate)}
                  className={`h-7 px-2 rounded-lg text-[11px] font-bold border cursor-pointer shrink-0 ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Transcript Strip (only expands with Translate button when capturing) */}
        {(fullBuffer || isListeningAny) && (
          <div className="vb-subtle rounded-xl p-2.5 space-y-2 border border-slate-700/60">
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider vb-text-muted">
              <span className="truncate">
                {isListeningAny
                  ? phoneDirection === 'en_to_es'
                    ? 'Listening (EN → ES)…'
                    : phoneDirection === 'es_to_en'
                      ? 'Listening (ES → EN)…'
                      : 'Listening (Auto ES ↔ EN)…'
                  : 'Captured speech'}
              </span>
              {fullBuffer && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isTranslating}
                    onClick={onTranslateCallerNow}
                    className="h-6 px-2 rounded-md bg-emerald-500 text-slate-950 font-extrabold text-[10px] inline-flex items-center gap-1 cursor-pointer normal-case"
                  >
                    {isTranslating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                    {phoneDirection === 'en_to_es' ? 'Play ES' : 'Translate'}
                  </button>
                  <button
                    type="button"
                    onClick={onClearCallerBuffer}
                    className="text-rose-300 hover:underline cursor-pointer normal-case"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>
            {fullBuffer && (
              <p className="text-sm font-medium leading-snug break-words">
                <span>{committedBuffer}</span>
                {interimText && (
                  <span className={committedBuffer ? 'ml-1.5 italic opacity-75' : 'italic opacity-75'}>
                    {interimText}
                  </span>
                )}
              </p>
            )}
          </div>
        )}

        {/* Compact Bidirectional Type / Paste Bar (16px text-base prevents iOS auto-zoom) */}
        <form
          onSubmit={(e) => void handlePhoneTypeSubmit(e)}
          className="flex items-center gap-1.5 w-full max-w-full min-w-0"
        >
          <button
            type="button"
            onClick={cycleTypedDirection}
            title="Cycle direction (Auto / ES→EN / EN→ES)"
            className={`h-10 px-2 rounded-xl text-[10px] font-extrabold shrink-0 cursor-pointer border ${
              phoneDirection === 'en_to_es'
                ? 'bg-teal-500/20 text-teal-300 border-teal-400/50'
                : phoneDirection === 'es_to_en'
                  ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                  : 'bg-indigo-500/20 text-indigo-300 border-indigo-400/50'
            }`}
          >
            {phoneDirection === 'en_to_es'
              ? 'EN→ES'
              : phoneDirection === 'es_to_en'
                ? 'ES→EN'
                : 'Auto'}
          </button>
          <input
            type="text"
            value={phoneTypedInput}
            onChange={(e) => setPhoneTypedInput(e.target.value)}
            placeholder={
              phoneDirection === 'en_to_es'
                ? 'Type English reply…'
                : phoneDirection === 'es_to_en'
                  ? 'Type Spanish caller…'
                  : 'Type English or Spanish…'
            }
            aria-label="Type or paste message to translate in call"
            className="flex-1 min-w-0 h-10 rounded-xl vb-subtle px-2.5 text-base sm:text-sm placeholder:text-slate-400 focus:border-teal-500 outline-none"
          />
          <button
            type="submit"
            disabled={!phoneTypedInput.trim() || isTranslating}
            aria-label="Send phone text translation"
            className={`h-10 w-10 rounded-xl disabled:opacity-45 inline-flex items-center justify-center shrink-0 cursor-pointer ${
              phoneDirection === 'es_to_en'
                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                : 'bg-teal-500 hover:bg-teal-400 text-slate-950'
            }`}
          >
            {isTranslating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>

        {/* Large Readable Latest Translation Caption */}
        {latestCallerTurn && (
          <div
            className={`rounded-2xl border p-3.5 space-y-1.5 ${
              latestCallerTurn.speaker === 'en'
                ? 'border-amber-400/50 vb-local-surface'
                : 'border-teal-400/50 vb-en-surface'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span
                className={`font-bold uppercase tracking-wider text-[10px] ${
                  latestCallerTurn.speaker === 'en' ? 'text-amber-300' : 'text-teal-300'
                }`}
              >
                {latestCallerTurn.speaker === 'local'
                  ? `Caller Said (${latestCallerTurn.targetLocale})`
                  : `Your Reply (es-MX • ${tone === 'formal' ? 'Usted' : 'Tú'})`}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onReplayTurn(latestCallerTurn)}
                  className="h-8 inline-flex items-center gap-1 rounded-lg vb-card px-2.5 text-xs font-bold cursor-pointer hover:border-teal-400"
                >
                  <Volume2 className="w-3.5 h-3.5 text-teal-400" />
                  Replay
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(latestCallerTurn.id, latestCallerTurn.translatedText)
                  }
                  className="h-8 inline-flex items-center gap-1 rounded-lg vb-card px-2.5 text-xs font-bold cursor-pointer hover:border-teal-400"
                >
                  {copiedId === latestCallerTurn.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 vb-text-muted" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            <p className="text-xl sm:text-2xl font-extrabold leading-tight break-words">
              {latestCallerTurn.translatedText}
            </p>
            <p className="text-xs vb-text-secondary break-words">
              {latestCallerTurn.sourceText}
            </p>
          </div>
        )}

        {/* Rolling Previous Call Captions */}
        {callerTurns.length > 1 && (
          <div className="space-y-1.5 pt-1 max-h-48 overflow-y-auto pr-1">
            <div className="text-[11px] font-bold uppercase tracking-wider vb-text-muted">
              Earlier in This Call
            </div>
            {callerTurns.slice(1, 8).map((turn) => (
              <div
                key={turn.id}
                className={`vb-subtle rounded-xl p-2.5 text-xs border-l-4 ${
                  turn.speaker === 'local' ? 'border-l-amber-400' : 'border-l-teal-400'
                }`}
              >
                <p className="font-bold text-sm break-words">{turn.translatedText}</p>
                <p className="vb-text-muted break-words mt-0.5">{turn.sourceText}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* =================================================================
          MIDDLE: WHATSAPP VOICE NOTES & VOICEMAIL (RECORD + UPLOAD)
         ================================================================= */}
      <section
        aria-label="Record or upload audio clip or voicemail"
        className="vb-card rounded-2xl p-3.5 space-y-2.5"
      >
        <div className="flex items-center gap-2 min-w-0">
          <FileAudio className="w-4 h-4 text-indigo-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-extrabold truncate">
              WhatsApp Voice Notes &amp; Voicemail
            </h2>
            <p className="text-[10.5px] vb-text-muted truncate">
              Record a voice note or upload audio for instant transcript + replies.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 w-full max-w-full min-w-0">
          <button
            type="button"
            disabled={audioBusy}
            onClick={() => void handleToggleRecordVoiceNote()}
            className={`h-10 min-w-0 px-2.5 rounded-xl font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
              recordingVoiceNote
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-teal-500 hover:bg-teal-400 text-slate-950'
            }`}
          >
            {recordingVoiceNote ? (
              <>
                <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
                <span className="truncate tabular-nums">Stop ({formatTimer(voiceNoteSec)})</span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Record Voice Note</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={audioBusy || recordingVoiceNote}
            onClick={() => fileInputRef.current?.click()}
            className="h-10 min-w-0 px-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            {audioBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Upload className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">{audioBusy ? 'Analyzing…' : 'Upload Audio'}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".mp3,.wav,.m4a,.ogg,.opus,.webm,audio/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {audioError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/45 bg-rose-500/12 p-3 text-xs text-rose-200 flex items-start justify-between gap-2"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="break-words leading-relaxed">{audioError.message}</p>
                {audioError.kind === 'missing_key' && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-slate-900/60 hover:bg-slate-900 border border-rose-300/40 px-2.5 text-xs font-bold cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Open Settings
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissAudioError}
              aria-label="Dismiss audio error"
              className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg hover:bg-black/20 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {audioResult && (
          <div className="vb-subtle rounded-2xl p-3.5 space-y-3 border border-emerald-500/35">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/50 px-2.5 py-0.5 font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Live Gemini AI • {audioResult.latencyMs}ms
              </span>
              <span className="vb-text-muted truncate max-w-[180px]">{audioResult.fileName}</span>
            </div>

            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider vb-text-muted">
                English Translation ({englishLocale})
              </div>
              <p className="text-lg sm:text-xl font-extrabold leading-snug break-words">
                {audioResult.translatedText}
              </p>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onSpeakEnglishText(audioResult.translatedText)}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg vb-card px-2.5 text-xs font-bold cursor-pointer hover:border-teal-400"
                >
                  <Volume2 className="w-3.5 h-3.5 text-teal-400" />
                  Speak EN
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy('audio-en', audioResult.translatedText)}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg vb-card px-2.5 text-xs font-bold cursor-pointer hover:border-teal-400"
                >
                  {copiedId === 'audio-en' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 vb-text-muted" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="border-t border-slate-700/60 pt-2.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider vb-text-muted">
                Original Spanish Transcript
              </div>
              <p className="text-sm vb-text-secondary break-words">{audioResult.transcript}</p>
            </div>

            {audioResult.suggestedReplies.length > 0 && (
              <div className="border-t border-slate-700/60 pt-2.5 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  Suggested es-MX Replies
                </div>
                <div className="space-y-1.5">
                  {audioResult.suggestedReplies.map((reply, idx) => (
                    <div
                      key={idx}
                      className="vb-card rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="text-xs sm:text-sm font-bold break-words flex-1 min-w-[160px]">
                        {reply}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleReplyTap(reply)}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-2.5 cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          Speak
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(`sug-${idx}`, reply)}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-lg vb-subtle px-2.5 text-xs font-bold cursor-pointer hover:border-amber-400"
                        >
                          {copiedId === `sug-${idx}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 vb-text-muted" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* =================================================================
          BOTTOM: COMPACT QUICK SPANISH PHRASES
         ================================================================= */}
      <section
        aria-label="Quick Spanish phone replies"
        className="vb-card rounded-2xl p-3 space-y-2.5 shadow-lg"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold uppercase tracking-wider vb-text-muted">
            Quick Replies ({tone === 'formal' ? 'Usted' : 'Tú'})
          </h2>
          {lastReplyPlayed && (
            <span className="text-[10px] text-amber-300 font-semibold truncate max-w-[180px]">
              Spoken: &ldquo;{lastReplyPlayed}&rdquo;
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {QUICK_PHONE_REPLIES.map((item) => {
            const spanishText = tone === 'formal' ? item.formal : item.casual;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleReplyTap(spanishText)}
                className="min-h-[56px] rounded-2xl vb-subtle hover:border-amber-400 px-3.5 py-2.5 text-left transition cursor-pointer flex items-center justify-between gap-2.5 border border-transparent"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold leading-snug break-words">
                    {spanishText}
                  </div>
                  <div className="text-[11px] vb-text-muted mt-0.5 break-words">{item.en}</div>
                </div>
                <Volume2 className="w-4 h-4 text-amber-400 shrink-0" />
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
