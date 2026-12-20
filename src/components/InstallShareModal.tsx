import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

export interface BeforeInstallPromptEventLike extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface InstallShareModalProps {
  open: boolean;
  onClose: () => void;
  deferredPrompt: BeforeInstallPromptEventLike | null;
  onTriggerAndroidInstall: () => Promise<boolean>;
  isStandalone: boolean;
  hasAccessCode: boolean;
}

function detectIsIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/**
 * OS-Aware PWA Install & Client-Side QR Share Modal:
 * - Renders a zero-tracking client-side SVG QR code pointing to window.location.origin
 * - Android Chrome/Edge: 1-tap native "Install App Now" button via beforeinstallprompt
 * - iOS Safari: crisp 2-step visual guide (Share ↑ -> Add to Home Screen)
 * - Standalone PWA: shows green "Installed as App" badge
 */
export const InstallShareModal: React.FC<InstallShareModalProps> = ({
  open,
  onClose,
  deferredPrompt,
  onTriggerAndroidInstall,
  isStandalone,
  hasAccessCode,
}) => {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [installing, setInstalling] = useState(false);

  if (!open) return null;

  const shareUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://vbridge.vercel.app';
  const isIOS = detectIsIOS();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked on non-HTTPS context
    }
  };

  const handleInstallClick = async () => {
    setInstalling(true);
    try {
      await onTriggerAndroidInstall();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install VBridge"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vb-card w-full sm:max-w-sm max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl border border-slate-600/80">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-5 h-5 text-teal-400 shrink-0" />
            <h2 className="text-base font-extrabold truncate">{t.install.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.install.closeAria}
            className="h-9 w-9 rounded-xl vb-subtle inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Already Installed Badge */}
        {isStandalone && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3 py-2 flex items-center gap-2 text-xs font-bold text-emerald-400">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{t.install.installedBadge}</span>
          </div>
        )}

        {/* Client-Side Live QR Code (Zero External Tracking) */}
        <div className="flex flex-col items-center gap-2.5">
          <div className="p-3 rounded-2xl bg-white shadow-lg border border-slate-200">
            <QRCodeSVG
              value={shareUrl}
              size={172}
              level="M"
              includeMargin={false}
              bgColor="#FFFFFF"
              fgColor="#0B1120"
            />
          </div>
          <p className="text-[11px] vb-text-muted text-center">{t.install.scanHint}</p>
          <div className="w-full flex items-center gap-1.5">
            <div className="flex-1 min-w-0 h-9 rounded-xl vb-subtle px-3 flex items-center text-[11px] font-mono vb-text-secondary truncate">
              {shareUrl}
            </div>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="h-9 px-3 rounded-xl vb-subtle hover:border-teal-400 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{t.install.copied}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-teal-400" />
                  <span>{t.install.copy}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* OS-Aware Native Install Action */}
        {!isStandalone && deferredPrompt && (
          <button
            type="button"
            disabled={installing}
            onClick={() => void handleInstallClick()}
            className="w-full h-12 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-md cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{installing ? t.install.openingInstall : t.install.installNow}</span>
          </button>
        )}

        {!isStandalone && isIOS && (
          <div className="rounded-2xl vb-subtle border border-indigo-400/35 p-3.5 space-y-2.5">
            <p className="text-xs font-extrabold text-indigo-300">{t.install.iosTitle}</p>
            <ol className="space-y-2 text-xs vb-text-secondary">
              <li className="flex items-center gap-2">
                <span className="h-5 w-5 rounded-full bg-indigo-500/20 text-indigo-300 font-extrabold text-[10px] inline-flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="inline-flex items-center gap-1 flex-wrap">
                  {t.install.iosStep1Prefix} <strong>{t.install.iosShare}</strong>
                  <span className="inline-flex items-center justify-center h-5 w-5 rounded bg-slate-700/60 text-teal-300">
                    <Share className="w-3 h-3" />
                  </span>
                  {t.install.iosStep1Suffix}
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-5 w-5 rounded-full bg-indigo-500/20 text-indigo-300 font-extrabold text-[10px] inline-flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="inline-flex items-center gap-1 flex-wrap">
                  {t.install.iosStep2Prefix} <strong>{t.install.iosAddHome}</strong>
                  <PlusSquare className="w-3.5 h-3.5 text-teal-400 inline" />
                </span>
              </li>
            </ol>
          </div>
        )}

        {!isStandalone && !isIOS && !deferredPrompt && (
          <div className="rounded-xl vb-subtle p-3 text-[11px] vb-text-muted leading-relaxed text-center">
            {t.install.androidHintPrefix} <strong>{t.install.androidChrome}</strong>{' '}
            {t.install.androidHintMid} <strong>{t.install.androidInstallMenu}</strong>{' '}
            {t.install.androidHintSuffix}
          </div>
        )}

        {hasAccessCode && (
          <p className="text-[10.5px] text-amber-300/90 text-center font-medium">
            {t.install.accessCodeNote}
          </p>
        )}
      </div>
    </div>
  );
};
