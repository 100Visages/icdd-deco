import React, { useEffect, useState } from 'react';
import { AlertTriangle, Info, Loader2, ShieldAlert, X } from 'lucide-react';

export type ConfirmSeverity = 'danger' | 'warning' | 'info';

export interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  itemName?: string;
  message: string;
  consequences?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  severity?: ConfirmSeverity;
  /** Optional phrase the user must type verbatim before confirming a critical operation. */
  requireConfirmText?: string;
  confirmTextHint?: string;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  itemName,
  message,
  consequences,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  severity = 'danger',
  requireConfirmText,
  confirmTextHint,
  onConfirm,
  onCancel,
}) => {
  const [typedText, setTypedText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTypedText('');
      setError(null);
      setLoading(false);
    }
  }, [isOpen, title, itemName]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, loading, onCancel]);

  if (!isOpen) return null;

  const isTextRequirementMet =
    !requireConfirmText || typedText.trim().toUpperCase() === requireConfirmText.trim().toUpperCase();

  const handleConfirm = async () => {
    if (loading || !isTextRequirementMet) return;
    setLoading(true);
    setError(null);
    try {
      await onConfirm();
      setLoading(false);
      onCancel();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Une erreur est survenue lors de l’exécution de l’action.';
      setError(msg);
      setLoading(false);
    }
  };

  const styles =
    severity === 'danger'
      ? {
          iconWrap: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
          btn: 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500/50',
          Icon: ShieldAlert,
        }
      : severity === 'warning'
      ? {
          iconWrap: 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
          btn: 'bg-amber-600 hover:bg-amber-500 text-white border-amber-500/50',
          Icon: AlertTriangle,
        }
      : {
          iconWrap: 'bg-sky-500/15 text-sky-400 border border-sky-500/30',
          btn: 'bg-[#005EA6] hover:bg-[#0074cc] text-white border-sky-500/50',
          Icon: Info,
        };

  const Icon = styles.Icon;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-slate-900 border border-white/15 shadow-2xl overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${styles.iconWrap}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <h3 id="confirm-modal-title" className="text-base font-bold text-white leading-snug">
                  {title}
                </h3>
                {itemName && (
                  <p className="text-xs font-medium text-sky-300 mt-0.5 break-all">
                    {itemName}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition disabled:opacity-40"
              aria-label="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="mt-4 text-sm text-slate-300 leading-relaxed">{message}</p>

          {consequences && consequences.length > 0 && (
            <ul className="mt-3 space-y-1.5 rounded-xl bg-slate-950/70 border border-white/10 p-3 text-xs text-slate-300">
              {consequences.map((c, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1 w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          )}

          {requireConfirmText && (
            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {confirmTextHint || (
                  <>
                    Saisissez <span className="font-mono font-bold text-white">{requireConfirmText}</span> pour confirmer :
                  </>
                )}
              </label>
              <input
                type="text"
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
                disabled={loading}
                placeholder={requireConfirmText}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400"
                autoFocus
              />
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 sm:px-6 py-3.5 bg-slate-950/60 border-t border-white/10 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-white/5 hover:bg-white/10 border border-white/10 transition disabled:opacity-40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={loading || !isTextRequirementMet}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed ${styles.btn}`}
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
