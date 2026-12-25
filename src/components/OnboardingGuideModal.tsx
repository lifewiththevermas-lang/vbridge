import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  MessageSquare,
  MoreVertical,
  Share,
  ShieldAlert,
  Sliders,
  Smartphone,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { AuthUser } from '../services/authService';

const GUIDE_SEEN_PREFIX = 'vbridge_guide_seen_';
const LIVE_APP_URL = 'https://vbridge-omega.vercel.app';

export function shouldShowOnboardingGuide(user: AuthUser | null): boolean {
  if (!user) return false;
  // Guest users always see the guide on every Guest entry (1-tap dismiss)
  if (user.role === 'guest') return true;
  // Registered / signed-in users see it ONCE per user.id
  try {
    return window.localStorage.getItem(`${GUIDE_SEEN_PREFIX}${user.id}`) !== 'true';
  } catch {
    return false;
  }
}

export function markOnboardingGuideSeen(user: AuthUser | null): void {
  if (!user || user.role === 'guest') return;
  try {
    window.localStorage.setItem(`${GUIDE_SEEN_PREFIX}${user.id}`, 'true');
  } catch {
    // ignore storage errors
  }
}

type GuideTab = 'quick_start' | 'install';

interface OnboardingGuideModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: GuideTab;
  onOpenReportIssue?: () => void;
}

const SHAREABLE_GUIDE_EN = [
  'VBridge — Real-Time Voice Bridge (EN ↔ Mexican Spanish)',
  `Open: ${LIVE_APP_URL}`,
  '',
  'QUICK START:',
  '• 1:1 Mode: Tap Speak (Auto-Detect EN ↔ es-MX), or lock EN/ES in noisy places. Switch between Chat, Quick (Market & Errands), and Phone (call helper).',
  '• Voice & Tone: Switch Tú / Usted / Direct, match Auto / M / F voice, set 0.85×–1.15× speed, or Flip 180° to show the screen.',
  '• Group & Party: Group gives live multi-speaker & lecture captions; Party translates live music lyrics.',
  '',
  'INSTALL ON YOUR PHONE:',
  '• iPhone / iPad (Safari): Open vbridge-omega.vercel.app → tap Share (↑) → Add to Home Screen → Add.',
  '• Android (Chrome): Open vbridge-omega.vercel.app → tap ⋮ (Menu) → Install app (or Add to Home screen) → Install.',
].join('\n');

const SHAREABLE_GUIDE_ES = [
  'VBridge — Puente de Voz en Tiempo Real (EN ↔ Español MX)',
  `Abrir: ${LIVE_APP_URL}`,
  '',
  'INICIO RÁPIDO:',
  '• Modo 1:1: Toca Hablar (Auto EN ↔ es-MX) o fija EN/ES en lugares ruidosos. Cambia entre Chat, Rápido (Mercado) y Teléfono (llamadas).',
  '• Voz y tono: Usa Tú / Usted / Directo, voz Auto / H / M, velocidad 0.85×–1.15× o Voltear 180°.',
  '• Grupo y Fiesta: Grupo traduce mesas y clases en vivo; Fiesta traduce letras de música.',
  '',
  'INSTALAR EN TU TELÉFONO:',
  '• iPhone / iPad (Safari): Abre vbridge-omega.vercel.app → toca Compartir (↑) → Agregar a inicio → Agregar.',
  '• Android (Chrome): Abre vbridge-omega.vercel.app → toca ⋮ (Menú) → Instalar app (o Agregar a pantalla principal) → Instalar.',
].join('\n');

/**
 * Mobile-Friendly User Guide & Phone Install Manual:
 * - Registered users: auto-shows ONCE (persisted via vbridge_guide_seen_${user.id})
 * - Guest users: auto-shows on every Guest entry with 1-tap "Got It • Start Translating"
 * - Reopenable anytime via the `?` Help icon in the top header
 * - 2 clean tabs: Quick Start | Install App (with 1-tap Copy Shareable Guide)
 */
export const OnboardingGuideModal: React.FC<OnboardingGuideModalProps> = ({
  open,
  onClose,
  initialTab = 'quick_start',
  onOpenReportIssue,
}) => {
  const { lang } = useLanguage();
  const isEs = lang === 'es';
  const [activeTab, setActiveTab] = useState<GuideTab>(initialTab);
  const [copiedGuide, setCopiedGuide] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setCopiedGuide(false);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const handleCopyShareableGuide = async () => {
    const text = isEs ? SHAREABLE_GUIDE_ES : SHAREABLE_GUIDE_EN;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedGuide(true);
      setTimeout(() => setCopiedGuide(false), 2200);
    } catch {
      // Fallback copy via temporary textarea for older mobile browsers
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        setCopiedGuide(true);
        setTimeout(() => setCopiedGuide(false), 2200);
      } catch {
        // ignore clipboard block
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEs ? 'Guía de uso e instalación de VBridge' : 'VBridge User Guide & Install Manual'}
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vb-card w-full sm:max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 gap-3.5 shadow-2xl border border-slate-600/80 overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500/20 to-indigo-500/25 border border-teal-400/40 flex items-center justify-center text-teal-300 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold leading-tight truncate">
                {isEs ? 'Guía de VBridge' : 'VBridge User Guide'}
              </h2>
              <p className="text-[11px] vb-text-muted truncate">
                {isEs ? 'Inicio rápido e instalación en tu teléfono' : 'Quick start & phone install manual'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEs ? 'Cerrar guía' : 'Close guide'}
            className="h-9 w-9 rounded-xl vb-subtle inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2 Clean Tabs: Quick Start | Install App */}
        <div
          role="tablist"
          aria-label={isEs ? 'Secciones de la guía' : 'Guide sections'}
          className="grid grid-cols-2 gap-1 p-1 rounded-xl vb-subtle shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'quick_start'}
            onClick={() => setActiveTab('quick_start')}
            className={`h-9 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'quick_start'
                ? 'bg-teal-500 text-slate-950 shadow-sm'
                : 'vb-text-secondary hover:text-teal-300'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{isEs ? 'Inicio rápido' : 'Quick Start'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'install'}
            onClick={() => setActiveTab('install')}
            className={`h-9 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'install'
                ? 'bg-indigo-500 text-white shadow-sm'
                : 'vb-text-secondary hover:text-indigo-300'
            }`}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>{isEs ? 'Instalar app' : 'Install App'}</span>
          </button>
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-0.5">
          {activeTab === 'quick_start' ? (
            <>
              {/* 1:1 Mode */}
              <div className="rounded-2xl vb-subtle border border-teal-500/25 p-3 flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-teal-500/15 text-teal-300 inline-flex items-center justify-center shrink-0 mt-0.5">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-extrabold text-teal-300">
                    {isEs ? 'Modo 1:1 (Auto-Detección)' : '1:1 Mode (Auto-Detect Mic)'}
                  </h3>
                  <p className="text-xs vb-text-secondary leading-relaxed">
                    {isEs ? (
                      <>
                        Un solo botón <strong>Auto (EN ↔ es-MX)</strong> con selector{' '}
                        <strong>Auto | EN | ES</strong> para lugares ruidosos. Cambia entre{' '}
                        <strong>Chat</strong> (pláticas completas), <strong>Rápido</strong>{' '}
                        (tarjetas de mercado) y <strong>Teléfono</strong> (ayuda en llamadas).
                      </>
                    ) : (
                      <>
                        Single <strong>Auto-Detect (EN ↔ es-MX)</strong> mic with an{' '}
                        <strong>Auto | EN | ES</strong> override pill for noisy places. Switch
                        between <strong>Chat</strong> (full talks), <strong>Quick</strong> (big
                        Market &amp; Errands cards), and <strong>Phone</strong> (call helper).
                      </>
                    )}
                  </p>
                </div>
              </div>

              {/* Cultural & Voice Controls */}
              <div className="rounded-2xl vb-subtle border border-amber-500/25 p-3 flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-300 inline-flex items-center justify-center shrink-0 mt-0.5">
                  <Sliders className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-extrabold text-amber-300">
                    {isEs ? 'Controles culturales y de voz' : 'Cultural & Voice Controls'}
                  </h3>
                  <p className="text-xs vb-text-secondary leading-relaxed">
                    {isEs ? (
                      <>
                        Tono <strong>Tú | Usted | Directo</strong>, coincidencia de voz{' '}
                        <strong>Auto | H | M</strong>, velocidad{' '}
                        <strong>0.85× | 1.0× | 1.15×</strong>, además de{' '}
                        <strong>Voltear 180°</strong>, <strong>Repetir</strong> y{' '}
                        <strong>Copiar</strong>.
                      </>
                    ) : (
                      <>
                        <strong>Tú | Usted | Direct</strong> tone toggle,{' '}
                        <strong>Auto | M | F</strong> voice matching,{' '}
                        <strong>0.85× | 1.0× | 1.15×</strong> playback speed, plus{' '}
                        <strong>Flip 180°</strong>, <strong>Replay</strong>, and{' '}
                        <strong>Copy</strong>.
                      </>
                    )}
                  </p>
                </div>
              </div>

              {/* Group & Party Modes */}
              <div className="rounded-2xl vb-subtle border border-indigo-500/25 p-3 flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-300 inline-flex items-center justify-center shrink-0 mt-0.5">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-extrabold text-indigo-300">
                    {isEs ? 'Modos Grupo y Fiesta' : 'Group & Party Modes'}
                  </h3>
                  <p className="text-xs vb-text-secondary leading-relaxed">
                    {isEs ? (
                      <>
                        <strong>Grupo</strong> ofrece subtítulos en vivo para mesas, juntas y
                        clases; <strong>Fiesta</strong> traduce letras de música en tiempo real.
                      </>
                    ) : (
                      <>
                        <strong>Group</strong> delivers hands-free multi-speaker &amp; lecture
                        captions; <strong>Party</strong> translates live music &amp; club lyrics.
                      </>
                    )}
                  </p>
                </div>
              </div>

              {/* Calm Privacy Note */}
              <div className="rounded-xl bg-slate-800/40 border border-slate-700/60 px-3 py-2 flex items-start gap-2 text-[11px] vb-text-muted">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {isEs
                    ? 'Ayuda con IA para uso cotidiano — avisa al usar traductor en llamadas y no la uses para emergencias médicas o legales.'
                    : 'AI assistance for everyday talk — announce translation on calls, and never rely on it for medical or legal emergencies.'}
                </span>
              </div>
            </>
          ) : (
            <>
              {/* iPhone / iPad (Safari) */}
              <div className="rounded-2xl vb-subtle border border-teal-500/25 p-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-teal-500/15 text-teal-300 inline-flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-teal-300">
                    {isEs ? 'iPhone / iPad (Safari)' : 'iPhone / iPad (Safari)'}
                  </h3>
                </div>
                <ol className="text-xs vb-text-secondary space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>
                    {isEs ? 'Abre ' : 'Open '}
                    <span className="font-mono text-[11px] text-teal-300">
                      vbridge-omega.vercel.app
                    </span>
                    {isEs ? ' en Safari.' : ' in Safari.'}
                  </li>
                  <li>
                    {isEs ? 'Toca ' : 'Tap '}
                    <span className="inline-flex items-center gap-0.5 font-extrabold text-slate-100">
                      <Share className="w-3 h-3 text-teal-400 inline" />{' '}
                      {isEs ? 'Compartir' : 'Share'}
                    </span>
                    {isEs ? ' (cuadro con flecha arriba).' : ' (square with arrow up).'}
                  </li>
                  <li>
                    {isEs ? 'Toca ' : 'Tap '}
                    <strong className="text-slate-100">
                      {isEs ? 'Agregar a inicio' : 'Add to Home Screen'}
                    </strong>
                    {isEs ? ' → toca ' : ' → tap '}
                    <strong className="text-slate-100">{isEs ? 'Agregar' : 'Add'}</strong>.
                  </li>
                </ol>
              </div>

              {/* Android (Chrome) */}
              <div className="rounded-2xl vb-subtle border border-indigo-500/25 p-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-indigo-500/15 text-indigo-300 inline-flex items-center justify-center shrink-0">
                    <Download className="w-4 h-4" />
                  </div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-indigo-300">
                    {isEs ? 'Android (Chrome)' : 'Android (Chrome)'}
                  </h3>
                </div>
                <ol className="text-xs vb-text-secondary space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>
                    {isEs ? 'Abre ' : 'Open '}
                    <span className="font-mono text-[11px] text-indigo-300">
                      vbridge-omega.vercel.app
                    </span>
                    {isEs ? ' en Chrome.' : ' in Chrome.'}
                  </li>
                  <li>
                    {isEs ? 'Toca ' : 'Tap '}
                    <span className="inline-flex items-center gap-0.5 font-extrabold text-slate-100">
                      <MoreVertical className="w-3 h-3 text-indigo-300 inline" />{' '}
                      {isEs ? 'Menú (⋮)' : 'Menu (⋮)'}
                    </span>
                    {isEs ? ' arriba a la derecha.' : ' in the top-right corner.'}
                  </li>
                  <li>
                    {isEs ? 'Toca ' : 'Tap '}
                    <strong className="text-slate-100">
                      {isEs ? 'Instalar app' : 'Install app'}
                    </strong>{' '}
                    {isEs ? '(o ' : '(or '}
                    <strong className="text-slate-100">
                      {isEs ? 'Agregar a pantalla principal' : 'Add to Home screen'}
                    </strong>
                    {isEs ? ') → confirma ' : ') → confirm '}
                    <strong className="text-slate-100">{isEs ? 'Instalar' : 'Install'}</strong>.
                  </li>
                </ol>
              </div>

              {/* 1-Tap Copy Shareable Guide Button */}
              <button
                type="button"
                onClick={() => void handleCopyShareableGuide()}
                className={`w-full h-11 rounded-xl border font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer ${
                  copiedGuide
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'vb-subtle hover:border-teal-400/70 text-teal-300 border-teal-500/40'
                }`}
              >
                {copiedGuide ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{isEs ? '¡Copiado! Pégalo en WhatsApp o SMS' : 'Copied! Paste into WhatsApp or SMS'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>{isEs ? 'Copiar guía para compartir' : 'Copy Shareable Guide'}</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>

        {/* 1-Tap Dismiss / Start CTA */}
        <div className="shrink-0 space-y-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold text-sm shadow-md active:scale-[0.98] transition cursor-pointer"
          >
            {isEs ? 'Entendido • Comenzar a traducir' : 'Got It • Start Translating'}
          </button>
          {onOpenReportIssue && (
            <button
              type="button"
              onClick={onOpenReportIssue}
              className="w-full text-center text-[11px] vb-text-muted hover:text-teal-300 transition cursor-pointer py-0.5"
            >
              {isEs
                ? '¿Algo no funciona bien? Reportar un problema →'
                : 'Something not working? Report an issue →'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
