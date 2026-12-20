import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Headphones,
  HelpCircle,
  Loader2,
  Megaphone,
  MessageSquareText,
  Mic,
  Paperclip,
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
import { useLanguage } from '../contexts/LanguageContext';

interface QuickPhoneReply {
  id: string;
  formal: string;
  casual: string;
  en: string;
}

const PHONE_GUIDE_STORAGE_KEY = 'vbridge_phone_guide_dismissed_v1';

const CALL_INTRO_ES_USTED =
  'Hola, estoy usando una aplicación de traducción en tiempo real para comunicarme mejor con usted. Por favor hable con calma.';
const CALL_INTRO_ES_TU =
  'Hola, estoy usando una app de traducción en tiempo real para entenderte mejor. Habla con calma, por favor.';
const CALL_INTRO_EN =
  'Hello, I am using a real-time translation app to communicate clearly with you. Please speak calmly.';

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
  onSelectOneToOnePreset: (preset: 'chat' | 'quick' | 'phone') => void;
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
  onSelectOneToOnePreset,
  voiceGenderPreference,
  onChangeVoiceGender,
  ttsRate,
  onChangeTtsRate,
  status,
  activeSpeaker,
  committedBuffer,
  interimText,
  callerTurns,
  isTranslating,
  audioResult,
  audioBusy,
  audioError,
  onDismissAudioError,
  onToggleCallerMic,
  onToggleEnglishReplyMic,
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
  const { lang: uiLang, t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const voiceNoteRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceNoteStreamRef = useRef<MediaStream | null>(null);
  const voiceNoteTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [recordingVoiceNote, setRecordingVoiceNote] = useState(false);
  const [voiceNoteSec, setVoiceNoteSec] = useState(0);
  const [showOptions, setShowOptions] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [guideDismissed, setGuideDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PHONE_GUIDE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [guideForceOpen, setGuideForceOpen] = useState(false);
  const [phoneTypedInput, setPhoneTypedInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [introJustPlayed, setIntroJustPlayed] = useState(false);

  const handlePlayCallIntro = () => {
    if (uiLang === 'es') {
      // Spanish UI user calling an English speaker -> announce in English matching selected accent
      onSpeakEnglishText(CALL_INTRO_EN);
    } else {
      // English UI user calling a Spanish speaker -> announce in Mexican Spanish (Tú | Usted)
      const introText = tone === 'formal' ? CALL_INTRO_ES_USTED : CALL_INTRO_ES_TU;
      onSpeakSpanishReply(introText);
    }
    setIntroJustPlayed(true);
  };

  useEffect(() => {
    if (!introJustPlayed || status === 'speaking') return;
    const timer = setTimeout(() => setIntroJustPlayed(false), 2400);
    return () => clearTimeout(timer);
  }, [introJustPlayed, status]);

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

  const isListeningCaller =
    activeSpeaker === 'local' && (status === 'listening' || status === 'echo_guard');
  const isSpeakingAnswer =
    activeSpeaker === 'en' && (status === 'listening' || status === 'echo_guard');
  const isEchoGuard = status === 'echo_guard';
  const fullBuffer = `${committedBuffer} ${interimText}`.replace(/\s+/g, ' ').trim();
  const latestCallerTurn = callerTurns[0] ?? null;

  const showGuideCard = guideForceOpen || (!guideDismissed && callerTurns.length === 0 && !audioResult);

  const handleDismissGuide = () => {
    setGuideForceOpen(false);
    setGuideDismissed(true);
    try {
      localStorage.setItem(PHONE_GUIDE_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  };

  const handleToggleGuide = () => {
    if (showGuideCard) {
      handleDismissGuide();
    } else {
      setGuideForceOpen(true);
    }
  };

  const handlePhoneTypeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phoneTypedInput.trim();
    if (!cleaned || isTranslating) return;
    setPhoneTypedInput('');
    if (!guideDismissed) {
      handleDismissGuide();
    }
    await onTranslateTypedInCall(cleaned, 'auto');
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
    onSpeakSpanishReply(replyText);
    setShowQuickReplies(false);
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
    <div className="flex-1 min-h-0 flex flex-col gap-2 w-full max-w-full min-w-0 overflow-hidden">
      {/* =================================================================
          FLEXIBLE LIVE TRANSCRIPT CANVAS (Maximum vertical space)
         ================================================================= */}
      <section
        aria-label="Live phone call transcript"
        className="flex-1 min-h-0 overflow-y-auto vb-card rounded-2xl border border-slate-700/70 p-3 space-y-2.5 shadow-xl w-full max-w-full min-w-0"
      >
        {/* Symmetrical 1:1 Sub-Mode Pill: Chat | Quick | Phone */}
        <div className="flex items-center justify-between gap-2 shrink-0 flex-nowrap overflow-hidden">
          <div
            role="group"
            aria-label="1:1 conversation style"
            className="inline-flex items-center p-0.5 rounded-full vb-subtle shrink-0 h-7"
          >
            <button
              type="button"
              aria-pressed={false}
              onClick={() => onSelectOneToOnePreset('chat')}
              className="h-6 px-2.5 rounded-full text-[10.5px] font-extrabold whitespace-nowrap cursor-pointer vb-text-secondary hover:text-teal-300"
            >
              {t.oneToOne.chat}
            </button>
            <button
              type="button"
              aria-pressed={false}
              onClick={() => onSelectOneToOnePreset('quick')}
              className="h-6 px-2.5 rounded-full text-[10.5px] font-extrabold whitespace-nowrap cursor-pointer vb-text-secondary hover:text-amber-300"
            >
              {t.oneToOne.quick}
            </button>
            <button
              type="button"
              aria-pressed={true}
              onClick={() => onSelectOneToOnePreset('phone')}
              className="h-6 px-2.5 rounded-full text-[10.5px] font-extrabold whitespace-nowrap cursor-pointer bg-indigo-500 text-white shadow-sm"
            >
              {t.oneToOne.phone}
            </button>
          </div>

          {isTranslating ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-300 shrink-0">
              <Loader2 className="w-3 h-3 animate-spin" />
              {t.oneToOne.translatingDots}
            </span>
          ) : (
            <span
              title={t.phone.callDisclosure}
              className="flex-1 min-w-0 text-right text-[10.5px] sm:text-[11px] leading-tight vb-text-muted truncate"
            >
              <span className="sm:hidden">{t.phone.callDisclosureShort}</span>
              <span className="hidden sm:inline">{t.phone.callDisclosure}</span>
            </span>
          )}
        </div>

        {/* Crisp 3-Step First-Time Guide (Empty state or reopened via `?`) */}
        {showGuideCard && (
          <div
            role="region"
            aria-label={t.phone.howToUseAria}
            className="vb-subtle rounded-2xl border border-slate-700/70 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-teal-300">
                {t.phone.howToUseTitle}
              </h2>
              <button
                type="button"
                onClick={handleDismissGuide}
                aria-label={t.phone.gotIt}
                className="h-6 px-2 rounded-lg text-[11px] font-bold vb-text-muted hover:text-slate-200 cursor-pointer"
              >
                {t.phone.gotIt}
              </button>
            </div>
            <ol className="space-y-2 text-xs sm:text-sm leading-snug vb-text-secondary">
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-slate-700/80 text-slate-100 text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  <strong className="text-slate-100">{t.phone.step1Bold}</strong> {t.phone.step1Rest}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  <strong className="text-amber-300">{t.phone.step2Bold}</strong> {t.phone.step2Rest}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-teal-500/20 text-teal-300 text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  <strong className="text-teal-300">{t.phone.step3Bold}</strong> {t.phone.step3Rest}
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={handlePlayCallIntro}
              className="w-full h-9 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{introJustPlayed ? t.phone.callIntroPlayed : t.phone.playCallIntro}</span>
            </button>
          </div>
        )}

        {/* Live Transcript Buffer (only while listening/speaking or holding text) */}
        {(fullBuffer || isListeningCaller || isSpeakingAnswer) && (
          <div className="vb-subtle rounded-xl p-2.5 space-y-2 border border-slate-700/60">
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider vb-text-muted">
              <span className="truncate">
                {isSpeakingAnswer
                  ? t.phone.speakingReply
                  : isListeningCaller
                    ? t.phone.listening
                    : t.phone.captured}
              </span>
              {fullBuffer && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isTranslating}
                    onClick={onTranslateCallerNow}
                    className="h-6 px-2 rounded-md bg-emerald-500 text-slate-950 font-extrabold text-[10px] inline-flex items-center gap-1 cursor-pointer normal-case"
                  >
                    {isTranslating ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Send className="w-3 h-3" />
                    )}
                    {isSpeakingAnswer ? t.phone.send : t.phone.translate}
                  </button>
                  <button
                    type="button"
                    onClick={onClearCallerBuffer}
                    className="text-rose-300 hover:underline cursor-pointer normal-case"
                  >
                    {t.phone.clear}
                  </button>
                </div>
              )}
            </div>
            {fullBuffer && (
              <p className="text-sm font-medium leading-snug break-words">
                <span>{committedBuffer}</span>
                {interimText && (
                  <span
                    className={
                      committedBuffer ? 'ml-1.5 italic opacity-75' : 'italic opacity-75'
                    }
                  >
                    {interimText}
                  </span>
                )}
              </p>
            )}
          </div>
        )}

        {/* Audio Analysis Error (only when triggered by paperclip/voice note) */}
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

        {/* Audio Clip / Voice Note Result (only when user uploads or records one) */}
        {audioResult && (
          <div className="vb-subtle rounded-2xl p-3 space-y-2.5 border border-emerald-500/35">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/50 px-2 py-0.5 font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Audio • {audioResult.latencyMs}ms
              </span>
              <span className="vb-text-muted truncate max-w-[160px]">{audioResult.fileName}</span>
            </div>

            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider vb-text-muted">
                English ({englishLocale})
              </div>
              <p className="text-lg font-extrabold leading-snug break-words">
                {audioResult.translatedText}
              </p>
              <div className="flex gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => onSpeakEnglishText(audioResult.translatedText)}
                  className="h-8 inline-flex items-center gap-1 rounded-lg vb-card px-2.5 text-xs font-bold cursor-pointer hover:border-teal-400"
                >
                  <Volume2 className="w-3.5 h-3.5 text-teal-400" />
                  Speak EN
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy('audio-en', audioResult.translatedText)}
                  className="h-8 inline-flex items-center gap-1 rounded-lg vb-card px-2.5 text-xs font-bold cursor-pointer hover:border-teal-400"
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

            <div className="border-t border-slate-700/60 pt-2 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider vb-text-muted">
                Transcript
              </div>
              <p className="text-xs vb-text-secondary break-words">{audioResult.transcript}</p>
            </div>

            {audioResult.suggestedReplies.length > 0 && (
              <div className="border-t border-slate-700/60 pt-2 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  Suggested Replies
                </div>
                {audioResult.suggestedReplies.map((reply, idx) => (
                  <div
                    key={idx}
                    className="vb-card rounded-xl p-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-bold break-words flex-1 min-w-0">{reply}</span>
                    <button
                      type="button"
                      onClick={() => handleReplyTap(reply)}
                      className="h-8 inline-flex items-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-2.5 cursor-pointer shrink-0"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Speak
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Latest Translation Caption — crisp CALLER (left/amber) vs YOU (right/teal) */}
        {latestCallerTurn && (
          <div
            className={`rounded-2xl border p-3.5 space-y-1.5 ${
              latestCallerTurn.speaker === 'local'
                ? 'border-amber-400/50 vb-local-surface mr-2'
                : 'border-teal-400/50 vb-en-surface ml-2'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full font-extrabold uppercase tracking-wider text-[10px] border ${
                  latestCallerTurn.speaker === 'local'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                    : 'bg-teal-500/20 text-teal-300 border-teal-400/50'
                }`}
              >
                {latestCallerTurn.speaker === 'local' ? t.phone.caller : t.phone.yourAnswer}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onReplayTurn(latestCallerTurn)}
                  className="h-8 inline-flex items-center gap-1 rounded-lg vb-card px-2.5 text-xs font-bold cursor-pointer hover:border-teal-400"
                >
                  <Volume2 className="w-3.5 h-3.5 text-teal-400" />
                  {t.phone.replay}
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
                      {t.phone.copied}
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 vb-text-muted" />
                      {t.phone.copy}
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

        {/* Rolling Earlier Call Captions — crisp CALLER (left/amber) vs YOU (right/teal) with Replay & Copy */}
        {callerTurns.length > 1 && (
          <div className="space-y-1.5 pt-0.5">
            {callerTurns.slice(1, 15).map((turn) => {
              const isCaller = turn.speaker === 'local';
              return (
                <div
                  key={turn.id}
                  className={`vb-subtle rounded-xl p-2.5 text-xs border-l-4 space-y-1 ${
                    isCaller
                      ? 'border-l-amber-400 mr-3'
                      : 'border-l-teal-400 ml-3'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded-full font-extrabold uppercase tracking-wider text-[9px] border ${
                        isCaller
                          ? 'bg-amber-500/15 text-amber-300 border-amber-400/40'
                          : 'bg-teal-500/15 text-teal-300 border-teal-400/40'
                      }`}
                    >
                      {isCaller ? t.phone.caller : t.phone.yourAnswer}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onReplayTurn(turn)}
                        aria-label={t.phone.replay}
                        className="h-6 px-1.5 rounded-md vb-card hover:border-teal-400 inline-flex items-center gap-1 text-[10px] font-bold cursor-pointer"
                      >
                        <Volume2 className="w-3 h-3 text-teal-400" />
                        <span>{t.phone.replay}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(turn.id, turn.translatedText)}
                        aria-label={t.phone.copy}
                        className="h-6 px-1.5 rounded-md vb-card hover:border-teal-400 inline-flex items-center gap-1 text-[10px] font-bold cursor-pointer"
                      >
                        {copiedId === turn.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3 vb-text-muted" />
                        )}
                      </button>
                    </div>
                  </div>
                  <p className="font-bold text-sm break-words">{turn.translatedText}</p>
                  <p className="vb-text-muted break-words">{turn.sourceText}</p>
                </div>
              );
            })}
          </div>
        )}

        {/* Subtle idle hint only when guide is dismissed and no turns exist yet */}
        {!showGuideCard && !latestCallerTurn && !fullBuffer && !audioResult && !isListeningCaller && !isSpeakingAnswer && (
          <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center px-4 py-6">
            <p className="text-xs vb-text-muted">
              {t.phone.idleHintPrefix}{' '}
              <strong className="text-amber-300">{t.phone.translate}</strong>{' '}
              {t.phone.idleHintMid}{' '}
              <strong className="text-teal-300">{t.phone.answer}</strong>{' '}
              {t.phone.idleHintSuffix}
            </p>
          </div>
        )}
      </section>

      {/* =================================================================
          PINNED BOTTOM CONTROLS (Tight Utility Row + 2 Buttons + Input Dock)
         ================================================================= */}
      <div className="shrink-0 space-y-2 w-full max-w-full min-w-0">
        {/* Tight Single Row: Echo Guard dot + 1-Tap Play Call Intro (left) • ? + Replies + Options ▾ (right) */}
        <div className="h-7 px-0.5 flex items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              title={isEchoGuard ? t.phone.echoGuardActive : t.phone.echoGuardReady}
              aria-label={isEchoGuard ? t.phone.echoGuardActive : t.phone.echoGuardReady}
              className={`w-2 h-2 rounded-full shrink-0 ${
                isEchoGuard ? 'bg-indigo-400 animate-pulse' : 'bg-emerald-400/75'
              }`}
            />
            {status === 'speaking' ? (
              <button
                type="button"
                onClick={onStopAudio}
                className="h-6 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                {t.phone.stop}
              </button>
            ) : recordingVoiceNote ? (
              <button
                type="button"
                onClick={() => void handleToggleRecordVoiceNote()}
                className="h-6 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer tabular-nums shrink-0"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                {t.phone.stopNote} ({formatTimer(voiceNoteSec)})
              </button>
            ) : audioBusy ? (
              <span className="text-[10px] font-semibold text-indigo-300 inline-flex items-center gap-1 truncate">
                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                {t.phone.analyzing}
              </span>
            ) : (
              <button
                type="button"
                onClick={handlePlayCallIntro}
                className="h-6 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer min-w-0 truncate"
              >
                <Megaphone className="w-3 h-3 text-amber-300 shrink-0" />
                <span className="truncate">
                  {introJustPlayed ? t.phone.callIntroPlayed : t.phone.playCallIntro}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleGuide}
              aria-label={t.phone.howToUseAria}
              aria-pressed={showGuideCard}
              title={t.phone.howToUseTitle}
              className={`h-6 w-6 rounded-lg inline-flex items-center justify-center transition cursor-pointer ${
                showGuideCard
                  ? 'bg-teal-500/20 text-teal-300'
                  : 'vb-text-muted hover:text-slate-200'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              aria-expanded={showQuickReplies}
              onClick={() => {
                setShowQuickReplies((v) => !v);
                setShowOptions(false);
              }}
              className={`h-6 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer ${
                showQuickReplies
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'vb-text-muted hover:text-slate-200'
              }`}
            >
              <MessageSquareText className="w-3 h-3" />
              <span>{t.phone.replies}</span>
            </button>

            <button
              type="button"
              aria-expanded={showOptions}
              onClick={() => {
                setShowOptions((v) => !v);
                setShowQuickReplies(false);
              }}
              className={`h-6 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-0.5 transition cursor-pointer ${
                showOptions ? 'bg-slate-700/70 text-slate-100' : 'vb-text-muted hover:text-slate-200'
              }`}
            >
              <span>{t.phone.options}</span>
              {showOptions ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Options Drawer (Voice + Speed + Optional Voice Note) — NO duplicate Tú | Usted */}
        {showOptions && (
          <div className="vb-card rounded-xl p-2.5 space-y-2 border border-slate-700/70">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold vb-text-muted">{t.phone.voice}</span>
              <div
                className="inline-flex items-center gap-1"
                role="group"
                aria-label="Phone TTS voice gender"
              >
                {(
                  [
                    { value: 'auto', label: t.oneToOne.voiceAuto },
                    { value: 'male', label: t.oneToOne.voiceMale },
                    { value: 'female', label: t.oneToOne.voiceFemale },
                  ] as Array<{ value: VoiceGenderPreference; label: string }>
                ).map((opt) => {
                  const active = voiceGenderPreference === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeVoiceGender(opt.value)}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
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
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold vb-text-muted">{t.phone.speed}</span>
              <div
                className="inline-flex items-center gap-1 tabular-nums"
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
                      className={`h-7 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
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

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-700/50">
              <span className="text-[11px] font-semibold vb-text-muted">{t.phone.voiceNote}</span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={audioBusy}
                  onClick={() => void handleToggleRecordVoiceNote()}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                    recordingVoiceNote
                      ? 'bg-rose-600 text-white'
                      : 'vb-subtle vb-text-secondary hover:border-teal-400 border border-transparent'
                  }`}
                >
                  <Mic className="w-3 h-3" />
                  {recordingVoiceNote
                    ? `${t.phone.stop} (${formatTimer(voiceNoteSec)})`
                    : t.phone.record}
                </button>
                <button
                  type="button"
                  disabled={audioBusy || recordingVoiceNote}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-7 px-2.5 rounded-lg vb-subtle vb-text-secondary hover:border-indigo-400 border border-transparent text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3 h-3" />
                  {t.phone.upload}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Quick Spanish Replies Drawer (1-tap access without cluttering screen) */}
        {showQuickReplies && (
          <div className="vb-card rounded-xl p-2 border border-slate-700/70 max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {QUICK_PHONE_REPLIES.map((item) => {
              const spanishText = tone === 'formal' ? item.formal : item.casual;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleReplyTap(spanishText)}
                  className="rounded-xl vb-subtle hover:border-amber-400 px-2.5 py-2 text-left transition cursor-pointer flex items-center justify-between gap-2 border border-transparent"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-snug break-words">{spanishText}</div>
                    <div className="text-[10px] vb-text-muted break-words">{item.en}</div>
                  </div>
                  <Volume2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                </button>
              );
            })}
          </div>
        )}

        {/* STRICTLY 2 BIG SIDE-BY-SIDE BUTTONS: Translate | Answer (with crisp role micro-subtitles) */}
        <div className="grid grid-cols-2 gap-2.5 w-full max-w-full min-w-0">
          <button
            type="button"
            onClick={onToggleCallerMic}
            aria-pressed={isListeningCaller}
            className={`h-14 min-w-0 px-2.5 rounded-2xl font-extrabold inline-flex flex-col items-center justify-center shadow-md active:scale-[0.98] transition cursor-pointer ${
              isListeningCaller
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            {isListeningCaller ? (
              <span className="inline-flex items-center gap-1.5 max-w-full">
                <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse shrink-0" />
                <span className="truncate text-xs sm:text-sm">{t.phone.listeningStop}</span>
              </span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 text-sm leading-tight max-w-full">
                  <Headphones className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.phone.translate}</span>
                </span>
                <span className="text-[9.5px] sm:text-[10px] font-semibold opacity-80 leading-tight truncate max-w-full mt-0.5">
                  {t.phone.translateSub}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleEnglishReplyMic}
            aria-pressed={isSpeakingAnswer}
            className={`h-14 min-w-0 px-2.5 rounded-2xl font-extrabold inline-flex flex-col items-center justify-center shadow-md active:scale-[0.98] transition cursor-pointer ${
              isSpeakingAnswer
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-teal-500 hover:bg-teal-400 text-slate-950'
            }`}
          >
            {isSpeakingAnswer ? (
              <span className="inline-flex items-center gap-1.5 max-w-full">
                <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse shrink-0" />
                <span className="truncate text-xs sm:text-sm">{t.phone.speakingSend}</span>
              </span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 text-sm leading-tight max-w-full">
                  <Mic className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.phone.answer}</span>
                </span>
                <span className="text-[9.5px] sm:text-[10px] font-semibold opacity-80 leading-tight truncate max-w-full mt-0.5">
                  {t.phone.answerSub}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Simple Text Input Bar with subtle Paperclip audio upload button (16px text-base prevents iOS auto-zoom) */}
        <form
          onSubmit={(e) => void handlePhoneTypeSubmit(e)}
          className="flex items-center gap-1.5 w-full max-w-full min-w-0"
        >
          <button
            type="button"
            disabled={audioBusy || recordingVoiceNote}
            onClick={() => fileInputRef.current?.click()}
            aria-label={t.phone.uploadAudioAria}
            title={t.phone.uploadAudioAria}
            className="h-10 w-10 rounded-xl vb-subtle vb-text-secondary hover:text-indigo-300 disabled:opacity-45 inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            {audioBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Paperclip className="w-4 h-4" />
            )}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mp3,.wav,.m4a,.ogg,.opus,.webm,audio/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            type="text"
            value={phoneTypedInput}
            onChange={(e) => setPhoneTypedInput(e.target.value)}
            placeholder={t.phone.typePlaceholder}
            aria-label={t.phone.typeAria}
            className="flex-1 min-w-0 h-10 rounded-xl vb-subtle px-3 text-base sm:text-sm placeholder:text-slate-400 focus:border-teal-500 outline-none"
          />
          <button
            type="submit"
            disabled={!phoneTypedInput.trim() || isTranslating}
            aria-label={t.oneToOne.translateAria}
            className="h-10 w-10 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 disabled:opacity-45 inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            {isTranslating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
