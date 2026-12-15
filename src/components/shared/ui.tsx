import React, { useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Loader2,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type AccentTheme = 'sky' | 'indigo' | 'amber' | 'emerald' | 'violet' | 'client';
export type RoleAccent = AccentTheme;

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent';

const BADGE_STYLES: Record<BadgeTone, string> = {
  neutral: 'bg-white/[0.06] text-slate-300 border-white/12',
  info: 'bg-[#005EA6]/25 text-sky-200 border-[#00D7FF]/25',
  success: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30',
  warning: 'bg-amber-500/15 text-amber-200 border-amber-400/30',
  danger: 'bg-rose-500/15 text-rose-200 border-rose-400/30',
  accent: 'bg-[#00D7FF]/12 text-[#00D7FF] border-[#00D7FF]/30',
};

const TAB_ACCENT_STYLES: Record<RoleAccent, string> = {
  sky: 'bg-[#005EA6] text-white border-[#00D7FF]/45 shadow-[0_8px_24px_rgba(0,94,166,0.35)]',
  indigo: 'bg-indigo-600 text-white border-indigo-400/45 shadow-[0_8px_24px_rgba(79,70,229,0.3)]',
  amber: 'bg-amber-500 text-slate-950 border-amber-300/60 shadow-[0_8px_24px_rgba(245,158,11,0.28)]',
  emerald: 'bg-emerald-600 text-white border-emerald-400/45 shadow-[0_8px_24px_rgba(16,185,129,0.28)]',
  violet: 'bg-violet-600 text-white border-violet-400/45 shadow-[0_8px_24px_rgba(124,58,237,0.3)]',
  client: 'bg-[#005EA6] text-white border-[#00D7FF]/45 shadow-[0_8px_24px_rgba(0,94,166,0.35)]',
};

const STAT_ACCENT_STYLES: Record<RoleAccent, string> = {
  sky: 'text-[#00D7FF]',
  indigo: 'text-indigo-300',
  amber: 'text-amber-300',
  emerald: 'text-emerald-300',
  violet: 'text-violet-300',
  client: 'text-[#00D7FF]',
};

// Shared ICDD form field classes matching homepage crisp editorial design
export const ICDD_INPUT_CLASS =
  'w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-slate-950/90 border border-white/15 text-white placeholder:text-slate-500 text-xs sm:text-[13px] focus:outline-none focus:border-[#00D7FF]/65 focus:ring-2 focus:ring-[#00D7FF]/15 transition-colors disabled:opacity-55';

export const ICDD_SELECT_CLASS =
  'w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-slate-950/90 border border-white/15 text-white text-xs sm:text-[13px] focus:outline-none focus:border-[#00D7FF]/65 focus:ring-2 focus:ring-[#00D7FF]/15 transition-colors disabled:opacity-55';

export const ICDD_TEXTAREA_CLASS =
  'w-full px-3.5 py-3 rounded-2xl bg-slate-950/90 border border-white/15 text-white placeholder:text-slate-500 text-xs sm:text-[13px] focus:outline-none focus:border-[#00D7FF]/65 focus:ring-2 focus:ring-[#00D7FF]/15 transition-colors resize-y disabled:opacity-55';

export const ICDD_LABEL_CLASS =
  'block text-[11px] font-semibold tracking-wide text-slate-300 mb-1.5';

export const StatusBadge: React.FC<{
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
  mono?: boolean;
}> = ({ tone = 'neutral', children, className = '', mono = false }) => (
  <span
    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[10px] font-bold tracking-wide uppercase whitespace-nowrap ${
      BADGE_STYLES[tone]
    } ${mono ? 'font-mono tabular-nums' : ''} ${className}`}
  >
    {children}
  </span>
);

export const SectionCard: React.FC<{
  title?: string;
  subtitle?: string;
  kicker?: string;
  accent?: RoleAccent;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}> = ({ title, subtitle, kicker, accent = 'sky', action, children, className = '', bodyClassName = '' }) => {
  const kickerTone = STAT_ACCENT_STYLES[accent] || 'text-[#00D7FF]';
  return (
    <section
      className={`rounded-[24px] bg-slate-950/78 backdrop-blur-2xl border border-white/12 shadow-[0_18px_45px_rgba(0,0,0,0.38)] p-4 sm:p-6 ${className} ${bodyClassName}`}
    >
      {(title || subtitle || kicker || action) && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 mb-5 border-b border-white/10">
          <div className="min-w-0 space-y-1">
            {kicker && (
              <div className={`font-mono tabular-nums text-[10px] font-bold uppercase tracking-[0.16em] ${kickerTone}`}>
                {kicker}
              </div>
            )}
            {title && (
              <h3 className="font-display text-base sm:text-lg font-extrabold text-white tracking-tight leading-snug">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-xs text-slate-400 leading-relaxed">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0 flex flex-wrap items-center gap-2">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
};

export const StatCard: React.FC<{
  label: string;
  value: string | number;
  sub?: string;
  hint?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
  accent?: RoleAccent;
  onClick?: () => void;
}> = ({ label, value, sub, hint, icon, tone = 'default', accent = 'sky', onClick }) => {
  const toneBorder =
    tone === 'accent'
      ? 'border-[#00D7FF]/30 bg-slate-950/80'
      : tone === 'success'
        ? 'border-emerald-400/25 bg-slate-950/80'
        : tone === 'warning'
          ? 'border-amber-400/30 bg-slate-950/80'
          : tone === 'danger'
            ? 'border-rose-400/30 bg-slate-950/80'
            : 'border-white/12 bg-slate-950/75';

  const subtitleText = sub || hint;

  const content = (
    <>
      <div className="flex items-center justify-between gap-2 text-slate-400">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] truncate">
          {label}
        </span>
        {icon && (
          <span className={`shrink-0 ${STAT_ACCENT_STYLES[accent]}`}>
            {icon}
          </span>
        )}
      </div>
      <div className="font-display text-2xl sm:text-[26px] font-extrabold text-white mt-2 tracking-tight tabular-nums leading-none">
        {value}
      </div>
      {subtitleText && (
        <div className="text-[11px] text-slate-400 mt-2 truncate">{subtitleText}</div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-full text-left p-4 sm:p-4.5 rounded-[20px] border backdrop-blur-xl ${toneBorder} hover:border-white/25 hover:bg-slate-900/80 transition-all cursor-pointer min-h-[88px]`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={`p-4 sm:p-4.5 rounded-[20px] border backdrop-blur-xl ${toneBorder}`}>
      {content}
    </div>
  );
};

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="rounded-[24px] border border-dashed border-white/14 bg-slate-950/55 px-6 py-10 text-center flex flex-col items-center justify-center gap-3">
    {icon && (
      <div className="w-11 h-11 rounded-2xl bg-white/[0.04] border border-white/12 flex items-center justify-center text-[#00D7FF]">
        {icon}
      </div>
    )}
    <div className="space-y-1 max-w-sm">
      <div className="font-display text-sm font-bold text-white">{title}</div>
      {description && <p className="text-xs text-slate-400 leading-relaxed">{description}</p>}
    </div>
    {action && <div className="pt-1">{action}</div>}
  </div>
);

export const AlertBanner: React.FC<{
  tone?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}> = ({ tone = 'info', title, children, action, className = '' }) => {
  const styles = {
    info: 'bg-[#005EA6]/18 border-[#00D7FF]/25 text-sky-100',
    success: 'bg-emerald-950/45 border-emerald-400/25 text-emerald-100',
    warning: 'bg-amber-950/45 border-amber-400/28 text-amber-100',
    danger: 'bg-rose-950/50 border-rose-400/30 text-rose-100',
  }[tone];

  const Icon = {
    info: Info,
    success: CheckCircle2,
    warning: AlertCircle,
    danger: XCircle,
  }[tone];

  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${styles} ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className="w-4 h-4 shrink-0 mt-0.5 opacity-90" />
        <div className="min-w-0 space-y-0.5 leading-relaxed">
          {title && <div className="font-bold">{title}</div>}
          <div>{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

export const ModalShell: React.FC<{
  title: string;
  subtitle?: string;
  kicker?: string;
  onClose: () => void;
  maxWidth?: 'md' | 'lg' | 'xl' | '2xl' | '3xl';
  children: React.ReactNode;
}> = ({ title, subtitle, kicker, onClose, maxWidth = '2xl', children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const widthClass = {
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
  }[maxWidth];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-xl flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${widthClass} bg-slate-950 border border-white/15 rounded-t-[28px] sm:rounded-[28px] shadow-[0_24px_70px_rgba(0,0,0,0.7)] overflow-hidden flex flex-col max-h-[92dvh]`}
      >
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-white/10 shrink-0 bg-slate-950/95">
          <div className="min-w-0 space-y-0.5">
            {kicker && (
              <div className="font-mono tabular-nums text-[10px] font-bold uppercase tracking-[0.16em] text-[#00D7FF]">
                {kicker}
              </div>
            )}
            <h2 className="font-display text-base sm:text-lg font-extrabold text-white tracking-tight truncate">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-slate-400 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre"
            className="w-10 h-10 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 flex items-center justify-center text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 sm:p-6 overflow-y-auto custom-scrollbar flex-1 min-h-0">
          {children}
        </div>
      </div>
    </div>
  );
};

export interface StepItem {
  id: string;
  label: string;
  hint?: string;
}

export const StepFormWizard: React.FC<{
  steps: StepItem[];
  currentStep: number;
  onStepChange: (stepIndex: number) => void;
  canProceed?: boolean;
  validationMessage?: string | null;
  submitting?: boolean;
  submitLabel?: string;
  onSubmit?: () => void;
  onCancel?: () => void;
  children: React.ReactNode;
}> = ({
  steps,
  currentStep,
  onStepChange,
  canProceed = true,
  validationMessage,
  submitting = false,
  submitLabel = 'Enregistrer',
  onSubmit,
  onCancel,
  children,
}) => {
  const safeIndex = Math.max(0, Math.min(steps.length - 1, currentStep));
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;
  const progressPct = Math.round(((safeIndex + 1) / Math.max(1, steps.length)) * 100);

  return (
    <div className="space-y-5">
      {/* Compact numbered progress header */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-mono tabular-nums font-bold uppercase tracking-[0.14em] text-[#00D7FF]">
            Étape 0{safeIndex + 1} / 0{steps.length} · {steps[safeIndex]?.label}
          </span>
          <span className="font-mono tabular-nums text-slate-400">{progressPct}%</span>
        </div>

        <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#005EA6] to-[#00D7FF] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
          {steps.map((st, idx) => {
            const done = idx < safeIndex;
            const active = idx === safeIndex;
            const clickable = idx <= safeIndex || canProceed;
            return (
              <button
                key={st.id}
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onStepChange(idx)}
                className={`text-left px-2.5 py-2 rounded-xl border transition-all min-h-[40px] ${
                  active
                    ? 'bg-[#005EA6]/25 border-[#00D7FF]/45 text-white'
                    : done
                      ? 'bg-emerald-950/35 border-emerald-400/25 text-emerald-200 hover:bg-emerald-950/50 cursor-pointer'
                      : 'bg-white/[0.03] border-white/[0.08] text-slate-500 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] font-bold shrink-0">
                    {done ? <Check className="w-3 h-3 text-emerald-400 inline" /> : `0${idx + 1}`}
                  </span>
                  <span className="text-[11px] font-semibold truncate">{st.label}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step Content */}
      <div className="min-h-[140px] space-y-4">{children}</div>

      {validationMessage && (
        <AlertBanner tone="warning">{validationMessage}</AlertBanner>
      )}

      {/* Footer Actions */}
      <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          {isFirst ? (
            onCancel && (
              <button
                type="button"
                disabled={submitting}
                onClick={onCancel}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/12 text-slate-300 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-45"
              >
                Annuler
              </button>
            )
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => onStepChange(safeIndex - 1)}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/12 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-45"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Précédent</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isFirst && onCancel && (
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl text-slate-400 hover:text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Annuler
            </button>
          )}
          {!isLast ? (
            <button
              type="button"
              disabled={!canProceed}
              onClick={() => canProceed && onStepChange(safeIndex + 1)}
              className="min-h-[44px] px-5 py-2 rounded-2xl bg-[#005EA6] hover:bg-[#0074cc] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-[0_10px_25px_rgba(0,94,166,0.35)]"
            >
              <span>Suivant</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type={onSubmit ? 'button' : 'submit'}
              disabled={submitting || !canProceed}
              onClick={onSubmit}
              className="min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-[0_10px_25px_rgba(16,185,129,0.28)]"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>{submitLabel}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const HorizontalBarRow: React.FC<{
  label: string;
  value: number;
  max: number;
  valueSuffix?: string;
  colorClass?: string;
}> = ({ label, value, max, valueSuffix = '', colorClass = 'bg-[#00D7FF]' }) => {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-300 truncate">{label}</span>
        <span className="font-mono font-bold text-white tabular-nums shrink-0">
          {value}
          {valueSuffix}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${colorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

export const SearchFilterBar: React.FC<{
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  children?: React.ReactNode;
  ariaLabel?: string;
}> = ({ value, onChange, placeholder = 'Rechercher...', children, ariaLabel = 'Rechercher' }) => (
  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
    <div className="relative flex-1 min-w-0">
      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="search"
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-2xl bg-slate-950/85 border border-white/15 text-xs sm:text-[13px] text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00D7FF]/60"
      />
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);

export interface TabStripItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  badge?: number;
}

export const TabStrip: React.FC<{
  items: TabStripItem[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel: string;
  accent?: RoleAccent;
}> = ({ items, activeId, onSelect, ariaLabel, accent = 'sky' }) => (
  <nav
    aria-label={ariaLabel}
    className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none"
  >
    {items.map((item) => {
      const Icon = item.icon;
      const active = item.id === activeId;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item.id)}
          className={`min-h-[44px] px-3.5 py-2 rounded-2xl border text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all ${
            active
              ? TAB_ACCENT_STYLES[accent]
              : 'bg-slate-950/70 border-white/12 text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
          <span>{item.label}</span>
          {typeof item.badge === 'number' && item.badge > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] font-bold tabular-nums ${
                active
                  ? accent === 'amber'
                    ? 'bg-slate-950/20 text-slate-950'
                    : 'bg-white/20 text-white'
                  : 'bg-white/10 text-slate-200'
              }`}
            >
              {item.badge}
            </span>
          )}
        </button>
      );
    })}
  </nav>
);

export const PaginationBar: React.FC<{
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  label?: string;
}> = ({ page, pageSize, totalItems, onPageChange, label = 'éléments' }) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(totalItems, page * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-4 mt-2 border-t border-white/10 text-xs text-slate-400">
      <span className="font-mono tabular-nums text-[11px]">
        {from}–{to} sur <strong className="text-white">{totalItems}</strong> {label}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Page précédente"
          className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/12 text-slate-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed flex items-center justify-center"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="px-2.5 font-mono text-white font-semibold tabular-nums text-[11px]">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Page suivante"
          className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/12 text-slate-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed flex items-center justify-center"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
