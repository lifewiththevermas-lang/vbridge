import React from 'react';

interface SumSanBadgeProps {
  variant?: 'compact' | 'card';
}

/**
 * Interlocking teal (#0D9488) + indigo (#4F46E5) SVG studio mark for SUM & SAN LAB.
 */
export const SumSanBadge: React.FC<SumSanBadgeProps> = ({ variant = 'compact' }) => {
  if (variant === 'card') {
    return (
      <div className="vb-subtle rounded-xl p-4 flex items-center gap-3.5">
        <div className="shrink-0 w-11 h-11 rounded-xl bg-slate-950/60 border border-slate-700/60 flex items-center justify-center">
          <SumSanMark className="w-7 h-7" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold tracking-wider uppercase text-teal-400">
            SUM &amp; SAN LAB
          </div>
          <div className="text-sm font-medium vb-text-secondary">
            A Suman &amp; Sandeep creation
          </div>
          <div className="text-xs vb-text-muted mt-0.5">
            Offline-first, zero-paywall human communication tools.
          </div>
        </div>
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-2 rounded-full vb-subtle px-2.5 py-1 text-[11px] font-medium vb-text-secondary">
      <SumSanMark className="w-4 h-4 shrink-0" />
      <span className="tracking-wide">
        <strong className="font-bold text-teal-400">SUM &amp; SAN LAB</strong> • A Suman &amp; Sandeep creation
      </span>
    </span>
  );
};

export const SumSanMark: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 36 36"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Interlocking Teal (#0D9488) left ring/loop */}
    <rect
      x="3.5"
      y="7.5"
      width="17"
      height="17"
      rx="6"
      stroke="#0D9488"
      strokeWidth="3.2"
    />
    {/* Interlocking Indigo (#4F46E5) right ring/loop */}
    <rect
      x="15.5"
      y="11.5"
      width="17"
      height="17"
      rx="6"
      stroke="#4F46E5"
      strokeWidth="3.2"
    />
    {/* Overpass accent for interlocking weave */}
    <path
      d="M15.5 14.5V18.5C15.5 21.8137 18.1863 24.5 21.5 24.5"
      stroke="#0D9488"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
  </svg>
);
