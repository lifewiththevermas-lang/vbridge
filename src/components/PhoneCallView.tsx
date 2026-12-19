import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileAudio,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  Send,
  Settings,
  ShieldCheck,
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

interface PhoneCallViewProps {
  tone: MexicoTone;
  englishLocale: EnglishLocale;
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
  onToggleCallerMic: () => void;
  onToggleEnglishReplyMic: () => void;
  onTranslateCallerNow: () => void;
  onClearCallerBuffer: () => void;
  onSpeakSpanishReply: (text: string) => void;
  onSpeakEnglishText: (text: string) => void;
  onStopAudio: () => void;
  onUploadAudio: (file: File) => void;
  onOpenSettings: () => void;
}

export const PhoneCallView: React.FC<PhoneCallViewProps> = ({
  tone,
  englishLocale,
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
  hasApiKey,
  audioResult,
  audioBusy,
  audioError,
  onDismissAudioError,
  onToggleCallerMic,
  onToggleEnglishReplyMic,
  onTranslateCallerNow,
  onClearCallerBuffer,
  onSpeakSpanishReply,
  onSpeakEnglishText,
  onStopAudio,
  onUploadAudio,
  onOpenSettings,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastReplyPlayed, setLastReplyPlayed] = useState<string | null>(null);

  const isListeningCaller = activeSpeaker === 'local' && status === 'listening';
  const isListeningEnglishReply = activeSpeaker === 'en' && status === 'listening';
  const isEchoGuard = status === 'echo_guard';
  const fullBuffer = `${committedBuffer} ${interimText}`.replace(/\s+/g, ' ').trim();
  const latestCallerTurn = callerTurns[0] ?? null;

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
          TOP: LIVE INCOMING SPANISH CAPTIONS (CALLER ON SPEAKER)
         ================================================================= */}
      <section
        aria-label="Live incoming Spanish caller captions"
        className="vb-card rounded-3xl border-2 border-amber-400/50 p-4 sm:p-5 space-y-3.5 shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
              <PhoneCall className="w-3.5 h-3.5" />
              Caller (es-MX → {englishLocale})
            </span>

            {isEchoGuard && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 px-2.5 py-1 text-[11px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                Echo Guard (Mic Paused)
              </span>
            )}

            {detectedGender !== 'unknown' && (
              <span className="inline-flex items-center rounded-full vb-subtle px-2 py-0.5 text-[10px] font-bold vb-text-secondary">
                {detectedGender === 'male' ? 'Male' : 'Female'}
                {detectedMedianHz ? ` ~${detectedMedianHz} Hz` : ''}
              </span>
            )}
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={autoTranslateCaller}
            onClick={onToggleAutoTranslateCaller}
            className={`min-h-[36px] px-3 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
              autoTranslateCaller
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                : 'vb-subtle vb-text-muted border-transparent hover:border-slate-500'
            }`}
          >
            Auto-Translate 1.5s Pause: {autoTranslateCaller ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Live Spanish Incoming Transcript Box */}
        <div className="vb-subtle rounded-2xl p-3.5 min-h-[76px] max-h-40 overflow-y-auto space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider vb-text-muted">
            <span>
              {isListeningCaller
                ? 'Listening to caller on speaker...'
                : isListeningEnglishReply
                  ? 'Listening to your English reply...'
                  : 'Incoming Spanish Transcript'}
            </span>
            {fullBuffer && (
              <button
                type="button"
                onClick={onClearCallerBuffer}
                className="text-rose-300 hover:underline cursor-pointer normal-case"
              >
                Clear
              </button>
            )}
          </div>
          {fullBuffer ? (
            <p className="text-base sm:text-lg font-medium leading-relaxed break-words">
              <span>{committedBuffer}</span>
              {interimText && (
                <span className={committedBuffer ? 'ml-1.5 italic opacity-75' : 'italic opacity-75'}>
                  {interimText}
                </span>
              )}
            </p>
          ) : (
            <p className="text-sm vb-text-muted italic">
              Put your Spanish phone call on speaker nearby and tap{' '}
              <strong>Listen to Caller</strong> below.
            </p>
          )}
        </div>

        {/* Large Readable Latest English Translation Caption */}
        {latestCallerTurn && (
          <div className="rounded-2xl border border-teal-400/50 vb-en-surface p-4 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-teal-300 uppercase tracking-wider">
                {latestCallerTurn.speaker === 'local'
                  ? `Caller Said (${latestCallerTurn.targetLocale})`
                  : 'Your Reply Sent (es-MX)'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onSpeakEnglishText(latestCallerTurn.translatedText)}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg vb-card px-2.5 text-xs font-bold cursor-pointer hover:border-teal-400"
                >
                  <Volume2 className="w-3.5 h-3.5 text-teal-400" />
                  Replay
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(latestCallerTurn.id, latestCallerTurn.translatedText)
                  }
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg vb-card px-2.5 text-xs font-bold cursor-pointer hover:border-teal-400"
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

            <p className="text-2xl sm:text-3xl font-extrabold leading-tight break-words">
              {latestCallerTurn.translatedText}
            </p>
            <p className="text-xs sm:text-sm vb-text-secondary break-words">
              {latestCallerTurn.sourceText}
            </p>
          </div>
        )}

        {/* Caller Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onToggleCallerMic}
            className={`min-h-[56px] rounded-2xl px-4 py-3 font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-lg transition cursor-pointer ${
              isListeningCaller
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            {isListeningCaller ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            {isListeningCaller ? 'Pause Caller Mic' : 'Listen to Caller (es-MX)'}
          </button>

          <button
            type="button"
            disabled={!fullBuffer || isTranslating}
            onClick={onTranslateCallerNow}
            className="min-h-[56px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-extrabold text-sm sm:text-base px-4 py-3 inline-flex items-center justify-center gap-2 shadow-lg transition cursor-pointer"
          >
            {isTranslating ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Send className="w-5 h-5" />
            )}
            {isTranslating ? 'Translating...' : 'Translate Caller Now'}
          </button>
        </div>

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
          MIDDLE: AUDIO CLIP / VOICEMAIL UPLOAD (WHATSAPP VOICE NOTES)
         ================================================================= */}
      <section
        aria-label="Upload audio clip or voicemail"
        className="vb-card rounded-2xl p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileAudio className="w-5 h-5 text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold">WhatsApp Voice Notes &amp; Voicemail</h2>
              <p className="text-[11px] vb-text-muted">
                Upload .mp3, .wav, .m4a, .ogg, .opus, or .webm for instant transcript + replies.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={audioBusy}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white font-extrabold text-xs sm:text-sm px-4 py-2 transition cursor-pointer shrink-0"
          >
            {audioBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            {audioBusy ? 'Analyzing Audio...' : 'Upload Audio'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".mp3,.wav,.m4a,.ogg,.opus,.webm,audio/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {!hasApiKey && !audioError && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>Add your Gemini API key in Settings to transcribe &amp; translate uploaded audio notes.</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-slate-900/60 hover:bg-slate-900 border border-amber-400/40 px-2.5 text-xs font-bold cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              Open Settings
            </button>
          </div>
        )}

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
          BOTTOM: 1-TAP PHONE REPLY BAR (ES-MX) + SPEAK ENGLISH REPLY
         ================================================================= */}
      <section
        aria-label="Quick Spanish phone replies"
        className="vb-card rounded-3xl p-4 space-y-3 shadow-lg"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold">1-Tap Phone Reply Bar (es-MX)</h2>
            <p className="text-[11px] vb-text-muted">
              Uses {tone === 'formal' ? 'Usted (formal)' : 'Tú (casual)'} • Echo Guard pauses caller mic while speaking.
            </p>
          </div>
          {status === 'speaking' && (
            <button
              type="button"
              onClick={onStopAudio}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold px-3 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop Audio
            </button>
          )}
        </div>

        {/* Speak English Reply → Play Spanish into Call */}
        <button
          type="button"
          onClick={onToggleEnglishReplyMic}
          className={`w-full min-h-[56px] rounded-2xl px-4 py-3 font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-md transition cursor-pointer ${
            isListeningEnglishReply
              ? 'bg-rose-600 hover:bg-rose-500 text-white'
              : 'bg-teal-500 hover:bg-teal-400 text-slate-950'
          }`}
        >
          {isListeningEnglishReply ? (
            <>
              <MicOff className="w-5 h-5" />
              Stop &amp; Translate Reply
            </>
          ) : (
            <>
              <Mic className="w-5 h-5" />
              Speak English Reply → Play Spanish into Call
            </>
          )}
        </button>

        {lastReplyPlayed && (
          <div className="text-[11px] text-amber-300 font-semibold truncate">
            Last spoken: &ldquo;{lastReplyPlayed}&rdquo;
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
