import React from 'react';
import {
  Activity,
  AlertCircle,
  Loader2,
  Mic,
  PauseCircle,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import { PipelineStatus } from '../types';

interface StatusPillProps {
  status: PipelineStatus;
  hindiMode?: boolean;
  adapter?: 'gemini' | 'fallback' | null;
  latencyMs?: number | null;
}

export const StatusPill: React.FC<StatusPillProps> = ({
  status,
  hindiMode = false,
  adapter,
  latencyMs,
}) => {
  const config: Record<
    PipelineStatus,
    { label: string; hiLabel: string; classes: string; icon: React.ReactNode }
  > = {
    idle: {
      label: 'Ready',
      hiLabel: 'तैयार',
      classes: 'bg-slate-700/60 text-slate-200 border-slate-600/80',
      icon: <Activity className="w-3.5 h-3.5" />,
    },
    listening: {
      label: 'Listening',
      hiLabel: 'सुन रहा है...',
      classes: 'bg-teal-500/20 text-teal-300 border-teal-400/50',
      icon: <Mic className="w-3.5 h-3.5 animate-pulse" />,
    },
    translating: {
      label: 'Translating',
      hiLabel: 'अनुवाद हो रहा है...',
      classes: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/50',
      icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
    },
    speaking: {
      label: 'Speaking',
      hiLabel: 'बोल रहा है...',
      classes: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
      icon: <Volume2 className="w-3.5 h-3.5" />,
    },
    echo_guard: {
      label: 'Echo Guard (Mic Paused)',
      hiLabel: 'बोलते समय माइक रुका है',
      classes: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
      icon: <ShieldCheck className="w-3.5 h-3.5" />,
    },
    paused: {
      label: 'Paused',
      hiLabel: 'रुका हुआ',
      classes: 'bg-slate-700/60 text-slate-300 border-slate-600/80',
      icon: <PauseCircle className="w-3.5 h-3.5" />,
    },
    error: {
      label: 'Attention Needed',
      hiLabel: 'माइक जांचें',
      classes: 'bg-rose-500/20 text-rose-300 border-rose-400/50',
      icon: <AlertCircle className="w-3.5 h-3.5" />,
    },
  };

  const c = config[status];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        role="status"
        aria-live="polite"
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold tracking-wide ${c.classes} ${
          hindiMode ? 'font-devanagari text-sm' : ''
        }`}
      >
        {c.icon}
        <span>{hindiMode ? c.hiLabel : c.label}</span>
      </span>

      {adapter && (
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
            adapter === 'gemini'
              ? 'bg-teal-500/15 text-teal-300 border-teal-500/40'
              : 'bg-slate-700/50 text-slate-300 border-slate-600'
          }`}
        >
          {adapter === 'gemini' ? 'Gemini AI' : 'Offline Fallback'}
          {typeof latencyMs === 'number' && <span className="opacity-80">• {latencyMs}ms</span>}
        </span>
      )}
    </div>
  );
};
