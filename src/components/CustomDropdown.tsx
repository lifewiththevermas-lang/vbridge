import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  badge?: string;
}

interface CustomDropdownProps<T extends string> {
  label?: string;
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  className?: string;
  buttonClassName?: string;
  compact?: boolean;
  mini?: boolean;
}

/**
 * Accessible custom dropdown (zero native <select> elements).
 * Features viewport collision flipping (up/down + left/right clamping),
 * Escape closing, and crisp shadow elevation.
 */
export function CustomDropdown<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Select an option',
  className = '',
  buttonClassName = '',
  compact = false,
  mini = false,
}: CustomDropdownProps<T>): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const labelId = useId();

  const selected = options.find((opt) => opt.value === value);

  useLayoutEffect(() => {
    if (!open || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    setOpenUpward(spaceBelow < 240 && spaceAbove > spaceBelow);
    setAlignRight(rect.left + 240 > window.innerWidth - 12);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <span
          id={labelId}
          className="block text-xs font-semibold uppercase tracking-wider vb-text-muted mb-1.5"
        >
          {label}
        </span>
      )}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-labelledby={label ? labelId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-1.5 vb-card hover:border-teal-500/60 font-medium text-left shadow-sm cursor-pointer ${
          mini
            ? 'h-8 rounded-lg px-2 text-[11px]'
            : compact
              ? 'min-h-[42px] rounded-xl px-3 py-1.5 text-xs'
              : 'min-h-[48px] rounded-xl px-3.5 py-2.5 text-sm'
        } ${buttonClassName}`}
      >
        <span className="truncate flex items-center gap-1.5 min-w-0">
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          {!mini && selected?.badge && (
            <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-400 border border-teal-500/30">
              {selected.badge}
            </span>
          )}
        </span>
        <ChevronDown
          className={`${mini ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0 vb-text-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          className={`absolute z-50 ${
            openUpward ? 'bottom-full mb-2' : 'top-full mt-2'
          } ${
            alignRight ? 'right-0' : 'left-0'
          } w-full min-w-[220px] max-w-[calc(100vw-1.5rem)] max-h-72 overflow-y-auto rounded-2xl vb-card shadow-2xl p-1.5 space-y-1 border border-slate-500/40 backdrop-blur-xl`}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full min-h-[48px] flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition cursor-pointer ${
                  isSelected
                    ? 'bg-teal-500/15 text-teal-300 border border-teal-500/40'
                    : 'hover:bg-slate-500/15 border border-transparent'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate flex items-center gap-2">
                    <span className="truncate">{opt.label}</span>
                    {opt.badge && (
                      <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-full vb-subtle vb-text-secondary">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  {opt.description && (
                    <div className="text-xs vb-text-muted mt-0.5 line-clamp-2">{opt.description}</div>
                  )}
                </div>
                {isSelected && <Check className="w-4 h-4 shrink-0 text-teal-400" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
