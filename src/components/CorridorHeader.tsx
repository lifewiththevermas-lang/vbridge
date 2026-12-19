import React from 'react';
import {
  Archive,
  BookMarked,
  HeartHandshake,
  Languages,
  Moon,
  Settings,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AppSection, CorridorId, ThemeMode } from '../types';

interface CorridorHeaderProps {
  corridor: CorridorId;
  onCorridorChange: (corridor: CorridorId) => void;
  section: AppSection;
  onSectionChange: (section: AppSection) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  online: boolean;
  hasApiKey: boolean;
  hindiNav?: boolean;
}

export const CorridorHeader: React.FC<CorridorHeaderProps> = ({
  corridor,
  onCorridorChange,
  section,
  onSectionChange,
  theme,
  onToggleTheme,
  online,
  hasApiKey,
  hindiNav = false,
}) => {
  const navItems: Array<{
    id: AppSection;
    label: string;
    hiLabel: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'interpret',
      label: 'Live',
      hiLabel: 'बातचीत',
      icon: <Languages className="w-4 h-4" />,
    },
    {
      id: 'vault',
      label: 'Vault',
      hiLabel: 'रिकॉर्ड',
      icon: <Archive className="w-4 h-4" />,
    },
    {
      id: 'glossary',
      label: 'Glossary',
      hiLabel: 'नाम सूची',
      icon: <BookMarked className="w-4 h-4" />,
    },
    {
      id: 'settings',
      label: 'Settings',
      hiLabel: 'सेटिंग्स',
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-700/70 backdrop-blur-md bg-slate-900/90 light:bg-white/90" style={{ backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 92%, transparent)' }}>
      <div className="max-w-5xl mx-auto px-3 sm:px-4 py-2.5 space-y-2.5">
        {/* Top Row: Brand + Status + Theme */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/icon.svg" alt="" className="w-9 h-9 rounded-xl shrink-0 shadow-sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight truncate">
                  VozBridge
                </h1>
                <span
                  className={`hidden xs:inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                    hasApiKey && online
                      ? 'bg-teal-500/15 text-teal-400 border-teal-500/40'
                      : 'bg-amber-500/15 text-amber-400 border-amber-500/40'
                  }`}
                >
                  {hasApiKey && online ? 'Gemini Live' : 'Offline Ready'}
                </span>
              </div>
              <p className="text-[11px] vb-text-muted truncate hidden sm:block">
                Hands-Free Real-Time Voice Interpreter
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              title={online ? 'Online' : 'Offline mode — history, phrasebooks, and fallback active'}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                online
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-400 border-amber-500/40'
              }`}
            >
              {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{online ? 'Online' : 'Offline'}</span>
            </span>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl vb-card hover:border-teal-500/60 transition cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-5 h-5 text-amber-400" />
              ) : (
                <Moon className="w-5 h-5 text-indigo-600" />
              )}
            </button>
          </div>
        </div>

        {/* Sharp Custom Corridor Switcher (Pill Toggle — zero native <select>) */}
        <div
          role="tablist"
          aria-label="Voice interpretation corridor"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl vb-subtle"
        >
          <button
            type="button"
            role="tab"
            aria-selected={corridor === 'mexico'}
            onClick={() => onCorridorChange('mexico')}
            className={`min-h-[48px] rounded-xl px-2.5 sm:px-4 py-2 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
              corridor === 'mexico'
                ? 'bg-teal-600 text-white shadow-md'
                : 'vb-text-secondary hover:bg-slate-700/30'
            }`}
          >
            <Languages className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Mexico <span className="hidden sm:inline font-medium opacity-90">(EN ↔ ES-MX)</span>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={corridor === 'family'}
            onClick={() => onCorridorChange('family')}
            className={`min-h-[48px] rounded-xl px-2.5 sm:px-4 py-2 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
              corridor === 'family'
                ? 'bg-amber-500 text-slate-950 shadow-md'
                : 'vb-text-secondary hover:bg-slate-700/30'
            }`}
          >
            <HeartHandshake className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Family Bridge{' '}
              <span className="hidden sm:inline font-medium opacity-90">(HI/CG ↔ EN-AU)</span>
            </span>
          </button>
        </div>

        {/* Primary Section Navigation */}
        <nav aria-label="Primary sections" className="grid grid-cols-4 gap-1.5">
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSectionChange(item.id)}
                className={`min-h-[48px] rounded-xl px-2 py-2 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer border ${
                  active
                    ? 'bg-teal-500/15 border-teal-500/60 text-teal-400'
                    : 'vb-card border-transparent hover:border-slate-600 vb-text-secondary'
                } ${hindiNav ? 'font-devanagari' : ''}`}
              >
                {item.icon}
                <span className="truncate">{hindiNav ? item.hiLabel : item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
