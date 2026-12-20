import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { SumSanBadge } from './SumSanBadge';

interface AppDisclaimerProps {
  onOpenAdmin?: () => void;
  hideAdminLink?: boolean;
}

export const AppDisclaimer: React.FC<AppDisclaimerProps> = ({
  onOpenAdmin,
  hideAdminLink = false,
}) => {
  const isEnrolledAdminDevice = (() => {
    try {
      return window.localStorage.getItem('vbridge_admin_device') === 'true';
    } catch {
      return false;
    }
  })();

  return (
    <footer className="mt-8 border-t border-slate-700/40 pt-4 vb-safe-bottom">
      <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
        <p className="text-xs vb-text-muted leading-relaxed max-w-2xl">
          VBridge provides AI-assisted real-time translation for everyday communication and is not
          a certified medical, legal, or emergency interpreter.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2 shrink-0">
          <SumSanBadge variant="compact" />
          {!hideAdminLink && isEnrolledAdminDevice && (
            <button
              type="button"
              onClick={() => {
                if (onOpenAdmin) onOpenAdmin();
                else window.location.hash = '#admin';
              }}
              className="text-[11px] vb-text-muted hover:text-teal-400 px-1.5 py-1 rounded transition cursor-pointer"
              aria-label="Open admin console"
            >
              Admin
            </button>
          )}
        </div>
      </div>
    </footer>
  );
};

export const PrivacyVoiceConsentNote: React.FC = () => (
  <div className="rounded-xl vb-subtle p-3 flex items-start gap-2.5 text-[11px] vb-text-secondary leading-relaxed border border-slate-700/60">
    <ShieldAlert className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
    <p>
      API keys, conversation history, and optional voice profiles stay strictly on your device
      unless you explicitly send audio to a configured AI provider. You may delete your account and
      voice sample at any time.
    </p>
  </div>
);
