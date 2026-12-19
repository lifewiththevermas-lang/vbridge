import React from 'react';
import { SumSanBadge } from './SumSanBadge';

interface FooterDisclaimerProps {
  hindiMode?: boolean;
}

export const FooterDisclaimer: React.FC<FooterDisclaimerProps> = ({ hindiMode = false }) => {
  return (
    <footer className="mt-8 border-t border-slate-700/60 pt-4 pb-6 px-3 sm:px-4">
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
        <p className="text-xs vb-text-muted leading-relaxed max-w-2xl">
          VBridge provides AI-assisted real-time translation for everyday communication and is not
          a certified medical or legal interpreter.
          {hindiMode && (
            <span className="block font-devanagari mt-1 text-[13px] vb-text-secondary">
              VozBridge रोज़मर्रा की बातचीत के लिए AI अनुवाद सहायता देता है — यह प्रमाणित मेडिकल या कानूनी दुभाषिया नहीं है।
            </span>
          )}
        </p>
        <div className="shrink-0">
          <SumSanBadge variant="compact" />
        </div>
      </div>
    </footer>
  );
};
