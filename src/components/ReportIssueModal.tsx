import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageSquareWarning,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { UsageMode } from '../services/analyticsService';
import {
  APP_VERSION,
  IssueCategory,
  submitIssueReport,
} from '../services/issueReportService';

interface ReportIssueModalProps {
  open: boolean;
  onClose: () => void;
  activeMode: UsageMode;
  onSubmitted?: (confirmationText: string) => void;
}

const MODE_LABELS: Record<UsageMode, { en: string; es: string }> = {
  chat: { en: '1:1 Chat', es: '1:1 Chat' },
  quick: { en: '1:1 Quick', es: '1:1 Rápido' },
  phone: { en: '1:1 Phone', es: '1:1 Teléfono' },
  group: { en: 'Group', es: 'Grupo' },
  party: { en: 'Party', es: 'Fiesta' },
};

const CATEGORY_OPTIONS: Array<{
  id: IssueCategory;
  en: string;
  es: string;
}> = [
  { id: 'audio_mic', en: 'Audio / Mic', es: 'Audio / Mic' },
  { id: 'translation_quality', en: 'Translation Quality', es: 'Calidad de traducción' },
  { id: 'ui_layout', en: 'UI / Layout', es: 'Diseño / Pantalla' },
  { id: 'other', en: 'Other', es: 'Otro' },
];

export const ReportIssueModal: React.FC<ReportIssueModalProps> = ({
  open,
  onClose,
  activeMode,
  onSubmitted,
}) => {
  const { lang } = useLanguage();
  const isEs = lang === 'es';

  const [category, setCategory] = useState<IssueCategory>('audio_mic');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedDetails, setCopiedDetails] = useState(false);
  const [submittedOk, setSubmittedOk] = useState(false);

  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : 'unknown';

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      setCopiedDetails(false);
      setSubmittedOk(false);
    }
  }, [open]);

  if (!open) return null;

  const trimmedLen = message.trim().length;
  const canSubmit = trimmedLen >= 10 && trimmedLen <= 500 && !submitting;
  const modeLabel = isEs ? MODE_LABELS[activeMode].es : MODE_LABELS[activeMode].en;

  const handleCopyDetails = async () => {
    const catLabel =
      CATEGORY_OPTIONS.find((c) => c.id === category)?.en ?? category;
    const text = [
      `VBridge Feedback (${APP_VERSION})`,
      `Category: ${catLabel}`,
      `Context: ${MODE_LABELS[activeMode].en} • ${lang.toUpperCase()} • ${viewport}`,
      `Details: ${message.trim() || '(no details entered yet)'}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDetails(true);
      setTimeout(() => setCopiedDetails(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      setErrorMsg(
        isEs
          ? 'Escribe al menos 10 caracteres para describir el problema.'
          : 'Please enter at least 10 characters describing the issue.'
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await submitIssueReport({
        category,
        message,
        mode: activeMode,
        uiLang: lang,
        appVersion: APP_VERSION,
        viewport,
      });

      if (!res.ok) {
        setErrorMsg(res.error || (isEs ? 'No se pudo enviar.' : 'Could not send report.'));
        return;
      }

      const confirmText = isEs
        ? '¡Gracias! Tu reporte ha sido enviado al equipo.'
        : 'Thanks! Your report has been sent to the team.';
      setSubmittedOk(true);
      setMessage('');
      onSubmitted?.(confirmText);
      setTimeout(() => {
        onClose();
      }, 900);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEs ? 'Reportar un problema o comentario' : 'Report an Issue or Feedback'}
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="vb-card w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-2xl border border-slate-600/80">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
              <MessageSquareWarning className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold leading-tight truncate">
                {isEs ? 'Reportar problema / Comentarios' : 'Report an Issue / Feedback'}
              </h2>
              <p className="text-[11px] vb-text-muted truncate">
                {isEs ? 'Ayúdanos a mejorar VBridge' : 'Help us make VBridge even smoother'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label={isEs ? 'Cerrar' : 'Close'}
            className="h-9 w-9 rounded-xl vb-subtle inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submittedOk ? (
          <div className="py-6 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
            <p className="text-sm font-extrabold text-emerald-300">
              {isEs
                ? '¡Gracias! Tu reporte ha sido enviado al equipo.'
                : 'Thanks! Your report has been sent to the team.'}
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {/* Category Chips */}
            <div className="space-y-1.5">
              <span className="block text-[11px] font-bold uppercase tracking-wider vb-text-muted">
                {isEs ? 'Categoría' : 'Category'}
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Issue category">
                {CATEGORY_OPTIONS.map((opt) => {
                  const active = category === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setCategory(opt.id)}
                      className={`h-8 px-3 rounded-full text-xs font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-teal-500 text-slate-950 border-teal-400 shadow-sm'
                          : 'vb-subtle vb-text-secondary border-transparent hover:border-slate-500'
                      }`}
                    >
                      {isEs ? opt.es : opt.en}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Description Textarea (16px font to prevent iOS Safari zoom) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label
                  htmlFor="issue-desc"
                  className="font-bold uppercase tracking-wider vb-text-muted"
                >
                  {isEs ? '¿Qué sucedió?' : 'What happened?'}
                </label>
                <span className="vb-text-muted tabular-nums">{trimmedLen}/500</span>
              </div>
              <textarea
                id="issue-desc"
                rows={4}
                required
                minLength={10}
                maxLength={500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  isEs
                    ? 'Cuéntanos brevemente qué pasó o qué podríamos mejorar...'
                    : 'Briefly describe what happened or what could work better...'
                }
                className="w-full rounded-xl vb-subtle px-3 py-2.5 text-base sm:text-sm leading-relaxed placeholder:text-slate-400 focus:border-teal-500 outline-none resize-none"
              />
              <p className="text-[11px] vb-text-muted flex items-start gap-1.5 leading-snug">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                <span>
                  {isEs
                    ? 'Por favor no incluyas conversaciones privadas ni datos personales sensibles.'
                    : 'Please do not include private conversations or sensitive personal details.'}
                </span>
              </p>
            </div>

            {/* Auto-attached Read-Only Non-PII Context Pill */}
            <div className="rounded-xl bg-slate-900/50 border border-slate-700/70 px-3 py-2 flex items-center justify-between gap-2 text-[11px] vb-text-muted">
              <span className="font-semibold truncate tabular-nums">
                {APP_VERSION} • {modeLabel} • {lang.toUpperCase()} • {viewport}
              </span>
              <span className="shrink-0 text-[10px] text-emerald-400 font-bold">
                {isEs ? 'Sin datos personales' : 'Non-PII'}
              </span>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/45 bg-rose-500/12 px-3 py-2 text-xs text-rose-200 font-semibold"
              >
                {errorMsg}
              </div>
            )}

            {/* Actions: Subtle Copy Details + Primary Send */}
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => void handleCopyDetails()}
                className="h-11 px-3 rounded-xl vb-subtle hover:border-slate-500 text-xs font-bold vb-text-secondary inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedDetails ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{isEs ? 'Copiado' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isEs ? 'Copiar' : 'Copy Details'}</span>
                  </>
                )}
              </button>

              <button
                type="submit"
                disabled={!canSubmit}
                className="flex-1 h-11 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{isEs ? 'Enviar reporte' : 'Send Report'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
