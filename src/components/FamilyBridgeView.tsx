import React, { useState } from 'react';
import {
  Heart,
  Maximize2,
  Mic,
  MicOff,
  PhoneCall,
  Send,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import {
  DisplayCardPayload,
  FamilyDialect,
  FamilyRole,
  FamilySubMode,
  PipelineStatus,
  TranscriptTurn,
} from '../types';
import { FAMILY_CATEGORIES, FAMILY_PHRASEBOOK } from '../data/phrasebooks';
import { StatusPill } from './StatusPill';

interface FamilyBridgeViewProps {
  dialect: FamilyDialect;
  onDialectChange: (dialect: FamilyDialect) => void;
  role: FamilyRole;
  onRoleChange: (role: FamilyRole) => void;
  subMode: FamilySubMode;
  onSubModeChange: (subMode: FamilySubMode) => void;
  grandmaPushToTalk: boolean;
  onToggleGrandmaPushToTalk: () => void;
  status: PipelineStatus;
  interimText: string;
  turns: TranscriptTurn[];
  errorMessage: string | null;
  lastAdapter: 'gemini' | 'fallback' | null;
  lastLatencyMs: number | null;
  onStartLiveSession: () => void;
  onStopLiveSession: () => void;
  onTranslateManualText: (text: string, openDisplayCard: boolean) => Promise<void>;
  onSpeak: (text: string, locale: 'hi-IN' | 'en-AU', rateOverride?: number) => void;
  onInterruptAudio: () => void;
  onShowCard: (payload: DisplayCardPayload) => void;
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export const FamilyBridgeView: React.FC<FamilyBridgeViewProps> = ({
  dialect,
  onDialectChange,
  role,
  onRoleChange,
  subMode,
  onSubModeChange,
  grandmaPushToTalk,
  onToggleGrandmaPushToTalk,
  status,
  interimText,
  turns,
  errorMessage,
  lastAdapter,
  lastLatencyMs,
  onStartLiveSession,
  onStopLiveSession,
  onTranslateManualText,
  onSpeak,
  onInterruptAudio,
  onShowCard,
}) => {
  const [typedInput, setTypedInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [phraseCategory, setPhraseCategory] = useState<string>('All');

  const isGrandma = role === 'grandma';
  const isChhattisgarhi = dialect === 'hindi_chhattisgarhi';
  const isActive =
    status === 'listening' ||
    status === 'translating' ||
    status === 'speaking' ||
    status === 'echo_guard';

  const latestTurn = turns[0] ?? null;

  const handleSubmitText = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = typedInput.trim();
    if (!cleaned || busy) return;
    setBusy(true);
    try {
      await onTranslateManualText(cleaned, false);
      setTypedInput('');
    } finally {
      setBusy(false);
    }
  };

  const quickAffectionatePhrases = FAMILY_PHRASEBOOK.slice(0, 5);
  const kidQuickReplies = FAMILY_PHRASEBOOK.filter((p) => p.category === 'Kid Replies' || p.id === 'fam-5' || p.id === 'fam-1');
  const filteredFamilyPhrases = FAMILY_PHRASEBOOK.filter(
    (p) => phraseCategory === 'All' || p.category === phraseCategory
  );

  const handleTapPhrase = (phraseId: string) => {
    const item = FAMILY_PHRASEBOOK.find((p) => p.id === phraseId);
    if (!item) return;

    if (isGrandma) {
      // Grandma taps Hindi/Chhattisgarhi phrase -> translate/speak to Australian granddaughter
      const sourceText = isChhattisgarhi && item.localAlt ? item.localAlt : item.local;
      void onTranslateManualText(sourceText, false);
    } else {
      // Kid taps friendly English phrase -> speak warm Hindi/Chhattisgarhi to Dadi
      const sourceText = item.kidFriendlyEn || item.en;
      void onTranslateManualText(sourceText, false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Family Bridge Controls: Role Switcher + Regional Dialect Toggle + Submode */}
      <div className="vb-card rounded-2xl p-3 sm:p-4 space-y-3">
        {/* Role Mode Switcher */}
        <div className="space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider vb-text-muted">
            {isGrandma ? 'मोड चुनें (किसके लिए स्क्रीन)' : 'Choose Who Is Holding This Phone'}
          </div>
          <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Family Bridge role mode">
            <button
              type="button"
              role="tab"
              aria-selected={isGrandma}
              onClick={() => onRoleChange('grandma')}
              className={`min-h-[56px] rounded-2xl px-3 py-2.5 text-left transition cursor-pointer border-2 ${
                isGrandma
                  ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-md'
                  : 'vb-subtle border-transparent hover:border-amber-500/40'
              }`}
            >
              <div className="font-devanagari text-base sm:text-lg font-extrabold leading-snug">
                👵 दादी / नानी मोड
              </div>
              <div
                className={`text-xs font-semibold ${
                  isGrandma ? 'text-slate-900/85' : 'vb-text-muted'
                }`}
              >
                Grandma • Simple Hindi
              </div>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={!isGrandma}
              onClick={() => onRoleChange('kid')}
              className={`min-h-[56px] rounded-2xl px-3 py-2.5 text-left transition cursor-pointer border-2 ${
                !isGrandma
                  ? 'bg-teal-500 text-slate-950 border-teal-300 shadow-md'
                  : 'vb-subtle border-transparent hover:border-teal-500/40'
              }`}
            >
              <div className="text-base sm:text-lg font-extrabold leading-snug">
                👧 Kid Mode (AU)
              </div>
              <div
                className={`text-xs font-semibold ${
                  !isGrandma ? 'text-slate-900/85' : 'vb-text-muted'
                }`}
              >
                6-Year-Old • Fun Emojis
              </div>
            </button>
          </div>
        </div>

        {/* Regional Dialect Toggle + Remote Call Helper Tab */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider vb-text-muted">
              {isGrandma ? 'भाषा / बोली चुनें' : 'Regional Dialect'}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onDialectChange('hindi')}
                className={`min-h-[48px] rounded-xl px-2.5 py-2 text-xs sm:text-sm font-bold transition cursor-pointer border ${
                  !isChhattisgarhi
                    ? 'bg-amber-500/20 text-amber-300 border-amber-400/60'
                    : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-600'
                }`}
              >
                <span className="font-devanagari block">हिन्दी</span>
                <span className="text-[10px] opacity-80">Standard Hindi</span>
              </button>
              <button
                type="button"
                onClick={() => onDialectChange('hindi_chhattisgarhi')}
                className={`min-h-[48px] rounded-xl px-2.5 py-2 text-xs sm:text-sm font-bold transition cursor-pointer border ${
                  isChhattisgarhi
                    ? 'bg-amber-500/20 text-amber-300 border-amber-400/60'
                    : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-600'
                }`}
              >
                <span className="font-devanagari block">हिन्दी + छत्तीसगढ़ी</span>
                <span className="text-[10px] opacity-80">Chhattisgarhi Aware</span>
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider vb-text-muted">
              {isGrandma ? 'स्क्रीन चुनें' : 'View'}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSubModeChange('live')}
                className={`min-h-[48px] rounded-xl px-2.5 py-2 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer border ${
                  subMode === 'live'
                    ? 'bg-teal-500/20 text-teal-300 border-teal-400/60'
                    : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-600'
                } ${isGrandma ? 'font-devanagari' : ''}`}
              >
                <Heart className="w-4 h-4 shrink-0" />
                <span className="truncate">{isGrandma ? 'सीधी बात' : 'Live Talk'}</span>
              </button>
              <button
                type="button"
                onClick={() => onSubModeChange('call_helper')}
                className={`min-h-[48px] rounded-xl px-2.5 py-2 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer border ${
                  subMode === 'call_helper'
                    ? 'bg-teal-500/20 text-teal-300 border-teal-400/60'
                    : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-600'
                } ${isGrandma ? 'font-devanagari' : ''}`}
              >
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span className="truncate">{isGrandma ? 'कॉल व वाक्य' : 'Call & Phrases'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/50 bg-rose-500/15 p-4 text-sm text-rose-200 leading-relaxed"
        >
          {errorMessage}
        </div>
      )}

      {/* ====================================================================
          LIVE TALK VIEW — GRANDMA MODE (SENIOR-ACCESSIBLE SIMPLE HINDI)
         ==================================================================== */}
      {subMode === 'live' && isGrandma && (
        <div className="space-y-4">
          <div className="vb-card rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl text-center">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusPill
                status={status}
                hindiMode
                adapter={lastAdapter}
                latencyMs={lastLatencyMs}
              />

              <button
                type="button"
                onClick={onToggleGrandmaPushToTalk}
                className="min-h-[48px] rounded-xl vb-subtle hover:border-amber-400/60 px-3.5 py-2 text-xs sm:text-sm font-devanagari font-bold transition cursor-pointer"
              >
                {grandmaPushToTalk ? '👆 दबाकर बोलें (PTT)' : '🔄 लगातार सुनें'}
              </button>
            </div>

            {/* GIANT 96px+ Senior-Accessible Microphone Button */}
            <div className="flex flex-col items-center gap-4 py-2">
              <div className="relative">
                {status === 'listening' && (
                  <span
                    aria-hidden="true"
                    className="vb-mic-pulse respect-motion pointer-events-none absolute -inset-3 rounded-full border-4 border-amber-400"
                  />
                )}
                <button
                  type="button"
                  onClick={
                    grandmaPushToTalk
                      ? undefined
                      : isActive
                        ? onStopLiveSession
                        : onStartLiveSession
                  }
                  onPointerDown={grandmaPushToTalk ? onStartLiveSession : undefined}
                  onPointerUp={grandmaPushToTalk ? onStopLiveSession : undefined}
                  onPointerCancel={grandmaPushToTalk ? onStopLiveSession : undefined}
                  aria-label={isActive ? 'बोलना बंद करें' : 'बोलने के लिए दबाएँ'}
                  className={`relative w-32 h-32 sm:w-36 sm:h-36 min-h-[112px] min-w-[112px] rounded-full flex flex-col items-center justify-center gap-1.5 shadow-2xl transition cursor-pointer border-4 ${
                    isActive
                      ? 'bg-rose-600 hover:bg-rose-500 border-rose-300 text-white'
                      : 'bg-amber-500 hover:bg-amber-400 border-amber-200 text-slate-950'
                  }`}
                >
                  {isActive ? <MicOff className="w-11 h-11" /> : <Mic className="w-11 h-11" />}
                  <span className="font-devanagari text-base font-extrabold leading-none">
                    {isActive ? 'रुकें' : grandmaPushToTalk ? 'दबाए रखें' : 'बोलें'}
                  </span>
                </button>
              </div>

              <p className="font-devanagari text-lg sm:text-xl font-bold vb-text-secondary max-w-md">
                {isActive
                  ? isChhattisgarhi
                    ? 'दादी, आराम से हिन्दी या छत्तीसगढ़ी में बोलिए — मैं सुन रहा हूँ'
                    : 'दादी, आराम से हिन्दी में बोलिए — मैं सुन रहा हूँ'
                  : 'बोलने के लिए ऊपर बड़े पीले बटन को दबाएँ'}
              </p>

              {status === 'speaking' && (
                <button
                  type="button"
                  onClick={onInterruptAudio}
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white font-devanagari font-bold px-5 py-2.5 cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-current" />
                  आवाज़ रोकें
                </button>
              )}

              {interimText && (
                <div className="w-full rounded-2xl vb-subtle p-4 text-center">
                  <p className="font-devanagari-xl text-2xl sm:text-3xl font-bold text-amber-300 break-words">
                    {interimText}
                  </p>
                </div>
              )}
            </div>

            {/* Ultra-Large Devanagari Latest Message Card + Extra-Loud Replay Button */}
            {latestTurn ? (
              <div className="rounded-3xl border-2 border-amber-400/60 vb-local-surface p-5 sm:p-7 space-y-4 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-devanagari text-sm font-bold text-amber-300">
                    {latestTurn.speaker === 'en' ? '👧 पोती ने कहा:' : '👵 आपने कहा (अनुवाद):'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onShowCard({
                        primaryText:
                          latestTurn.speaker === 'en'
                            ? latestTurn.translatedText
                            : latestTurn.sourceText,
                        secondaryText:
                          latestTurn.speaker === 'en'
                            ? latestTurn.sourceText
                            : latestTurn.translatedText,
                        locale: 'hi-IN',
                        speaker: 'local',
                        label: 'दादी के लिए बड़ा कार्ड',
                      })
                    }
                    className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl vb-card hover:border-amber-400 transition cursor-pointer"
                    aria-label="बड़ा कार्ड खोलें"
                  >
                    <Maximize2 className="w-5 h-5" />
                  </button>
                </div>

                <p className="font-devanagari-xl text-3xl sm:text-4xl font-extrabold break-words">
                  {latestTurn.speaker === 'en' ? latestTurn.translatedText : latestTurn.sourceText}
                </p>

                <p className="text-lg sm:text-xl text-teal-300 font-semibold break-words">
                  {latestTurn.speaker === 'en' ? latestTurn.sourceText : latestTurn.translatedText}
                </p>

                {/* Extra-Loud Prominent Replay Button (0.85x unhurried speed) */}
                <button
                  type="button"
                  onClick={() =>
                    onSpeak(
                      latestTurn.speaker === 'en'
                        ? latestTurn.translatedText
                        : latestTurn.translatedText,
                      latestTurn.speaker === 'en' ? 'hi-IN' : 'en-AU',
                      0.85
                    )
                  }
                  className="w-full min-h-[60px] rounded-2xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-devanagari text-xl font-extrabold inline-flex items-center justify-center gap-3 px-6 py-3 shadow-lg transition cursor-pointer"
                >
                  <Volume2 className="w-7 h-7 shrink-0" />
                  फिर से धीरे और साफ़ सुनें (0.85x)
                </button>
              </div>
            ) : (
              <div className="rounded-2xl vb-subtle p-4 space-y-3">
                <p className="font-devanagari text-base sm:text-lg font-semibold">
                  नीचे दिए गए प्यारे वाक्य एक टैप में भेजें:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {quickAffectionatePhrases.slice(0, 4).map((p) => {
                    const label = isChhattisgarhi && p.localAlt ? p.localAlt : p.local;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleTapPhrase(p.id)}
                        className="min-h-[60px] rounded-2xl vb-card hover:border-amber-400 px-4 py-3 text-left transition cursor-pointer flex items-center gap-3"
                      >
                        <span className="text-2xl shrink-0" aria-hidden="true">
                          {p.emoji}
                        </span>
                        <span className="font-devanagari text-base sm:text-lg font-bold break-words">
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Simple Hindi Type / Quick Test Bar */}
          <form onSubmit={handleSubmitText} className="vb-card rounded-2xl p-4 space-y-2.5">
            <label
              htmlFor="grandma-type-input"
              className="block font-devanagari text-base font-bold"
            >
              या लिखकर भेजें (हिन्दी / छत्तीसगढ़ी / English):
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="grandma-type-input"
                type="text"
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                placeholder={
                  isChhattisgarhi
                    ? 'जैसे: बेटा, आज बने से खाना खा लिस का?'
                    : 'जैसे: बेटा, आज अच्छे से खाना खाया क्या?'
                }
                className="flex-1 min-h-[52px] rounded-xl vb-subtle px-4 text-base font-devanagari placeholder:text-slate-400 focus:border-amber-400 outline-none"
              />
              <button
                type="submit"
                disabled={!typedInput.trim() || busy}
                className="min-h-[52px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-devanagari text-base font-extrabold px-5 py-2.5 inline-flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
              >
                <Send className="w-5 h-5" />
                {busy ? 'अनुवाद...' : 'बोलें व भेजें'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ====================================================================
          LIVE TALK VIEW — KID MODE (6-YEAR-OLD AUSTRALIAN ENGLISH + EMOJIS)
         ==================================================================== */}
      {subMode === 'live' && !isGrandma && (
        <div className="space-y-4">
          <div className="vb-card rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusPill status={status} adapter={lastAdapter} latencyMs={lastLatencyMs} />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/15 border border-teal-400/40 text-teal-300 px-3 py-1 text-xs font-bold">
                🐨 Australian English ↔ 💛 Dadi&apos;s {isChhattisgarhi ? 'Hindi + CG' : 'Hindi'}
              </span>
            </div>

            {/* Big friendly Kid Mic Button */}
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="relative w-full max-w-md">
                {status === 'listening' && (
                  <span
                    aria-hidden="true"
                    className="vb-mic-pulse respect-motion pointer-events-none absolute inset-0 rounded-3xl border-2 border-teal-400"
                  />
                )}
                <button
                  type="button"
                  onClick={isActive ? onStopLiveSession : onStartLiveSession}
                  className={`relative w-full min-h-[76px] rounded-3xl px-6 py-4 flex items-center justify-center gap-3 text-xl font-extrabold shadow-xl transition cursor-pointer ${
                    isActive
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-teal-500 hover:bg-teal-400 text-slate-950'
                  }`}
                >
                  {isActive ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
                  <span>{isActive ? 'Stop Talking' : 'Tap to Talk to Dadi!'}</span>
                </button>
              </div>

              {interimText ? (
                <div className="w-full rounded-2xl vb-subtle p-3.5 text-center">
                  <p className="text-lg font-bold text-teal-300 break-words">{interimText}</p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void onTranslateManualText(
                        isChhattisgarhi
                          ? 'नोनी, आज बने से खाना खा लिस का? दादी ला तोर बहुत याद आथे!'
                          : 'बेटा, आज अच्छे से खाना खाया क्या? मुझे तुम्हारी बहुत याद आती है!',
                        false
                      )
                    }
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl vb-subtle hover:border-amber-400/60 px-3.5 py-2 text-xs font-bold text-amber-300 transition cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    Hear Dadi Example 💛
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void onTranslateManualText(
                        'I drew a rainbow and a koala at school today for you Dadi!',
                        false
                      )
                    }
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl vb-subtle hover:border-teal-400/60 px-3.5 py-2 text-xs font-bold text-teal-300 transition cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    Try Kid Reply 🎨
                  </button>
                </div>
              )}
            </div>

            {/* Latest Friendly Story Bubble with Big Context Emoji Cue */}
            {latestTurn && (
              <div
                className={`rounded-3xl border-2 p-5 sm:p-6 space-y-3 ${
                  latestTurn.speaker === 'local' ? 'vb-en-surface' : 'vb-local-surface'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-4xl" aria-hidden="true">
                      {latestTurn.kidEmoji || '💛'}
                    </span>
                    <span className="text-sm font-extrabold uppercase tracking-wide text-teal-300">
                      {latestTurn.speaker === 'local' ? 'Dadi says to you:' : 'Sent to Dadi:'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSpeak(
                        latestTurn.translatedText,
                        latestTurn.targetLocale === 'hi-IN' ? 'hi-IN' : 'en-AU'
                      )
                    }
                    className="min-h-[48px] px-4 rounded-2xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold text-sm inline-flex items-center gap-2 transition cursor-pointer"
                  >
                    <Volume2 className="w-5 h-5" />
                    Hear Again
                  </button>
                </div>

                <p
                  className={`font-extrabold break-words ${
                    DEVANAGARI_RE.test(latestTurn.translatedText)
                      ? 'font-devanagari-xl text-2xl sm:text-3xl'
                      : 'text-2xl sm:text-4xl leading-snug'
                  }`}
                >
                  {latestTurn.translatedText}
                </p>

                <p
                  className={`text-sm sm:text-base vb-text-secondary break-words ${
                    DEVANAGARI_RE.test(latestTurn.sourceText) ? 'font-devanagari' : ''
                  }`}
                >
                  {latestTurn.sourceText}
                </p>
              </div>
            )}

            {/* Big 1-Tap Kid Replies */}
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider vb-text-muted">
                1-Tap Fun Replies to Dadi
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {kidQuickReplies.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleTapPhrase(item.id)}
                    className="min-h-[56px] rounded-2xl vb-subtle hover:border-teal-400 px-4 py-3 text-left flex items-center gap-3 transition cursor-pointer"
                  >
                    <span className="text-2xl shrink-0" aria-hidden="true">
                      {item.emoji}
                    </span>
                    <span className="text-sm sm:text-base font-bold leading-snug break-words">
                      {item.kidFriendlyEn || item.en}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Kid / Parent Type Box */}
          <form onSubmit={handleSubmitText} className="vb-card rounded-2xl p-4 flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={typedInput}
              onChange={(e) => setTypedInput(e.target.value)}
              placeholder="Type a message for Dadi (e.g., I ate pancakes and played at the park!)"
              aria-label="Type a message for Dadi"
              className="flex-1 min-h-[48px] rounded-xl vb-subtle px-3.5 text-sm placeholder:text-slate-400 focus:border-teal-400 outline-none"
            />
            <button
              type="submit"
              disabled={!typedInput.trim() || busy}
              className="min-h-[48px] rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm px-5 py-2.5 inline-flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              {busy ? 'Sending...' : 'Say to Dadi'}
            </button>
          </form>
        </div>
      )}

      {/* Rolling Transcript for Family Bridge Live View */}
      {subMode === 'live' && turns.length > 0 && (
        <section aria-label="Family conversation history" className="space-y-2.5">
          <h2
            className={`text-sm font-bold uppercase tracking-wider vb-text-muted px-1 ${
              isGrandma ? 'font-devanagari text-base' : ''
            }`}
          >
            {isGrandma ? `बातचीत (${turns.length})` : `Conversation (${turns.length})`}
          </h2>
          {turns.map((turn) => {
            const isAu = turn.speaker === 'en';
            return (
              <article
                key={turn.id}
                className={`vb-card rounded-2xl p-4 border-l-4 space-y-2 ${
                  isAu ? 'border-l-teal-400' : 'border-l-amber-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-bold ${isAu ? 'text-teal-400' : 'text-amber-400'}`}>
                    {isAu ? '👧 Australia (EN-AU)' : '👵 India (HI-IN / CG)'}
                  </span>
                  <span className="vb-text-muted">
                    {new Date(turn.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                <div className="flex items-start gap-2.5">
                  {turn.kidEmoji && (
                    <span className="text-2xl shrink-0" aria-hidden="true">
                      {turn.kidEmoji}
                    </span>
                  )}
                  <p
                    className={`font-extrabold break-words ${
                      DEVANAGARI_RE.test(turn.translatedText)
                        ? 'font-devanagari text-xl sm:text-2xl'
                        : 'text-xl sm:text-2xl leading-snug'
                    }`}
                  >
                    {turn.translatedText}
                  </p>
                </div>

                <p
                  className={`text-sm vb-text-secondary break-words ${
                    DEVANAGARI_RE.test(turn.sourceText) ? 'font-devanagari' : ''
                  }`}
                >
                  {turn.sourceText}
                </p>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onSpeak(
                        turn.translatedText,
                        turn.targetLocale === 'hi-IN' ? 'hi-IN' : 'en-AU',
                        isGrandma ? 0.85 : undefined
                      )
                    }
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl vb-subtle hover:border-teal-400 px-3.5 py-1.5 text-xs font-bold transition cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4 text-teal-400" />
                    <span className={isGrandma ? 'font-devanagari text-sm' : ''}>
                      {isGrandma ? 'फिर से सुनें' : 'Replay'}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* ====================================================================
          REMOTE CALL HELPER & AFFECTIONATE FAMILY PHRASEBOOK
         ==================================================================== */}
      {subMode === 'call_helper' && (
        <div className="space-y-4">
          {/* WhatsApp / FaceTime / Zoom Speaker Call Helper */}
          <div className="vb-card rounded-2xl p-4 sm:p-5 space-y-3 border-l-4 border-l-teal-400">
            <div className="flex items-center gap-2.5">
              <PhoneCall className="w-5 h-5 text-teal-400 shrink-0" />
              <h2 className={`text-base sm:text-lg font-extrabold ${isGrandma ? 'font-devanagari' : ''}`}>
                {isGrandma
                  ? 'WhatsApp / FaceTime / Zoom कॉल के साथ कैसे चलाएँ'
                  : 'Remote Call Helper (WhatsApp / FaceTime / Zoom)'}
              </h2>
            </div>

            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
              <li className="vb-subtle rounded-xl p-3 space-y-1">
                <div className="text-xs font-extrabold uppercase text-teal-400">Step 1 • Speaker On</div>
                <p className={isGrandma ? 'font-devanagari text-sm' : 'text-xs sm:text-sm vb-text-secondary'}>
                  {isGrandma
                    ? 'WhatsApp या FaceTime वीडियो कॉल को स्पीकर पर रखें और VozBridge दूसरे फोन या टैबलेट पर खोलें।'
                    : 'Put WhatsApp, FaceTime, or Zoom on speakerphone and open VozBridge on a second phone, tablet, or laptop beside it.'}
                </p>
              </li>
              <li className="vb-subtle rounded-xl p-3 space-y-1">
                <div className="text-xs font-extrabold uppercase text-amber-400">Step 2 • Echo Guard</div>
                <p className={isGrandma ? 'font-devanagari text-sm' : 'text-xs sm:text-sm vb-text-secondary'}>
                  {isGrandma
                    ? 'VozBridge का इको गार्ड बोलते समय माइक को अपने आप रोक देता है ताकि आवाज़ न गूंजे।'
                    : 'Keep Half-Duplex Echo Guard enabled in Settings so VozBridge pauses its mic while reading translations aloud.'}
                </p>
              </li>
              <li className="vb-subtle rounded-xl p-3 space-y-1">
                <div className="text-xs font-extrabold uppercase text-indigo-400">Step 3 • Gentle Pacing</div>
                <p className={isGrandma ? 'font-devanagari text-sm' : 'text-xs sm:text-sm vb-text-secondary'}>
                  {isGrandma
                    ? 'दादी मोड में आवाज़ धीमी (0.85x) और अक्षर बहुत बड़े रहते हैं ताकि हर बात प्यार से समझ आए।'
                    : 'Pause 1 second between thoughts so the rolling chunker translates full, warm family sentences cleanly.'}
                </p>
              </li>
            </ol>
          </div>

          {/* Family Phrasebook */}
          <div className="vb-card rounded-2xl p-4 space-y-3">
            <h3 className={`text-base font-extrabold ${isGrandma ? 'font-devanagari' : ''}`}>
              {isGrandma ? 'प्यारे पारिवारिक वाक्य (1-टैप बोलें)' : '1-Tap Affectionate Family Phrasebook'}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {FAMILY_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPhraseCategory(cat)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                    phraseCategory === cat
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-500'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredFamilyPhrases.map((phrase) => {
              const displayHi = isChhattisgarhi && phrase.localAlt ? phrase.localAlt : phrase.local;
              const displayEn = !isGrandma && phrase.kidFriendlyEn ? phrase.kidFriendlyEn : phrase.en;

              return (
                <article
                  key={phrase.id}
                  className="vb-card rounded-2xl p-4 flex flex-col justify-between gap-3 border-l-4 border-l-amber-400"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                        {phrase.category}
                      </span>
                      {phrase.emoji && (
                        <span className="text-xl" aria-hidden="true">
                          {phrase.emoji}
                        </span>
                      )}
                    </div>
                    <p className="font-devanagari text-xl sm:text-2xl font-extrabold break-words">
                      {displayHi}
                    </p>
                    <p className="text-sm sm:text-base font-semibold text-teal-400 break-words">
                      {displayEn}
                    </p>
                    {phrase.pronunciation && (
                      <p className="text-xs vb-text-muted italic">{phrase.pronunciation}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSpeak(displayHi, 'hi-IN', isGrandma ? 0.85 : undefined)}
                      className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm px-3 py-2 transition cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4 shrink-0" />
                      <span className="font-devanagari truncate">हिन्दी बोलें</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSpeak(displayEn, 'en-AU')}
                      className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs sm:text-sm px-3 py-2 transition cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4 shrink-0" />
                      <span className="truncate">Speak EN-AU</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
