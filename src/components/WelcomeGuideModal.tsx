import React from 'react';
import { MessageSquare, ShieldAlert, Sparkles, Users, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

export const WELCOME_GUIDE_STORAGE_KEY = 'vbridge_seen_guide';

interface WelcomeGuideModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * First-Time App Welcome Guide Modal:
 * - Auto-shows once for new users/guests (persisted in localStorage as vbridge_seen_guide = 'true')
 * - Reopenable anytime via the `?` Help icon in the top-right header
 * - Fully localized in EN and ES
 */
export const WelcomeGuideModal: React.FC<WelcomeGuideModalProps> = ({ open, onClose }) => {
  const { t } = useLanguage();

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.welcomeGuide.title}
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vb-card w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl border border-slate-600/80">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500/20 to-indigo-500/25 border border-teal-400/40 flex items-center justify-center text-teal-300 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold leading-tight truncate">
                {t.welcomeGuide.title}
              </h2>
              <p className="text-[11px] vb-text-muted truncate">{t.welcomeGuide.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.welcomeGuide.closeAria}
            className="h-9 w-9 rounded-xl vb-subtle inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Compact Steps */}
        <div className="space-y-2.5">
          <div className="rounded-2xl vb-subtle border border-teal-500/25 p-3 flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-teal-500/15 text-teal-300 inline-flex items-center justify-center shrink-0 mt-0.5">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-xs sm:text-sm font-extrabold text-teal-300">
                1. {t.welcomeGuide.step1Title}
              </h3>
              <p className="text-xs vb-text-secondary leading-relaxed">
                {t.welcomeGuide.step1Body}
              </p>
            </div>
          </div>

          <div className="rounded-2xl vb-subtle border border-indigo-500/25 p-3 flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-300 inline-flex items-center justify-center shrink-0 mt-0.5">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-xs sm:text-sm font-extrabold text-indigo-300">
                2. {t.welcomeGuide.step2Title}
              </h3>
              <p className="text-xs vb-text-secondary leading-relaxed">
                {t.welcomeGuide.step2Body}
              </p>
            </div>
          </div>

          <div className="rounded-2xl vb-subtle border border-amber-500/30 p-3 flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-300 inline-flex items-center justify-center shrink-0 mt-0.5">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-xs sm:text-sm font-extrabold text-amber-300">
                3. {t.welcomeGuide.step3Title}
              </h3>
              <p className="text-xs vb-text-secondary leading-relaxed">
                {t.welcomeGuide.step3Body}
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold text-sm shadow-md active:scale-[0.98] transition cursor-pointer"
        >
          {t.welcomeGuide.startBtn}
        </button>
      </div>
    </div>
  );
};
