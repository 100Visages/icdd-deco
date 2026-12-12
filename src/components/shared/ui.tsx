import React, { useEffect, useId, useRef } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Search,
  X,
} from 'lucide-react';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent';
export type AccentTheme = 'sky' | 'indigo' | 'amber' | 'emerald' | 'violet';

const ACCENT_ACTIVE_TAB: Record<AccentTheme, string> = {
  sky: 'bg-[#005EA6] text-white border-sky-400/55 shadow-sm shadow-sky-950/50',
  indigo: 'bg-indigo-600 text-white border-indigo-400/55 shadow-sm shadow-indigo-950/50',
  amber: 'bg-amber-500 text-slate-950 border-amber-300/70 shadow-sm shadow-amber-950/40',
  emerald: 'bg-emerald-600 text-white border-emerald-400/55 shadow-sm shadow-emerald-950/50',
  violet: 'bg-violet-600 text-white border-violet-400/55 shadow-sm shadow-violet-950/50',
};

const ACCENT_ICON_IDLE: Record<AccentTheme, string> = {
  sky: 'text-sky-400',
  indigo: 'text-indigo-400',
  amber: 'text-amber-400',
  emerald: 'text-emerald-400',
  violet: 'text-violet-400',
};

const ACCENT_ICON_ACTIVE: Record<AccentTheme, string> = {
  sky: 'text-[#00D7FF]',
  indigo: 'text-indigo-100',
  amber: 'text-slate-950',
  emerald: 'text-emerald-100',
  violet: 'text-violet-100',
};

const ACCENT_HOVER_BORDER: Record<AccentTheme, string> = {
  sky: 'hover:border-sky-400/45 hover:bg-slate-800/85',
  indigo: 'hover:border-indigo-400/45 hover:bg-slate-800/85',
  amber: 'hover:border-amber-400/45 hover:bg-slate-800/85',
  emerald: 'hover:border-emerald-400/45 hover:bg-slate-800/85',
  violet: 'hover:border-violet-400/45 hover:bg-slate-800/85',
};

const ACCENT_CARD_TOP: Record<AccentTheme, string> = {
  sky: 'border-t-sky-400/35',
  indigo: 'border-t-indigo-400/35',
  amber: 'border-t-amber-400/35',
  emerald: 'border-t-emerald-400/35',
  violet: 'border-t-violet-400/35',
};

const TONE_STYLES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-800/80 text-slate-300 border-slate-700/70',
  info: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  success: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  warning: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  danger: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  accent: 'bg-[#005EA6]/25 text-[#00D7FF] border-[#00D7FF]/35',
};

export const StatusBadge: React.FC<{
  children: React.ReactNode;
  tone?: BadgeTone;
  mono?: boolean;
  className?: string;
}> = ({ children, tone = 'neutral', mono = false, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold tracking-wide ${
      mono ? 'font-mono' : ''
    } ${TONE_STYLES[tone]} ${className}`}
  >
    {children}
  </span>
);

export const SectionCard: React.FC<{
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  accent?: AccentTheme;
}> = ({ title, subtitle, action, children, className = '', bodyClassName = 'p-4 sm:p-5', accent }) => (
  <section
    className={`rounded-2xl bg-slate-900/80 border border-white/10 ${
      accent ? ACCENT_CARD_TOP[accent] : ''
    } ${className}`}
  >
    {(title || action) && (
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {title && <h3 className="text-sm font-bold text-white tracking-tight">{title}</h3>}
          {subtitle && <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{subtitle}</p>}
        </div>
        {action}
      </div>
    )}
    <div className={bodyClassName}>{children}</div>
  </section>
);

export const StatCard: React.FC<{
  label: string;
  value: string | number;
  sub?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  accent?: AccentTheme;
  onClick?: () => void;
}> = ({ label, value, sub, icon, tone = 'default', accent = 'sky', onClick }) => {
  const borderTone =
    tone === 'danger'
      ? 'border-rose-500/35 bg-rose-950/25'
      : tone === 'warning'
      ? 'border-amber-500/30 bg-amber-950/20'
      : tone === 'success'
      ? 'border-emerald-500/25 bg-slate-900/80'
      : tone === 'info'
      ? 'border-sky-500/25 bg-slate-900/80'
      : 'border-white/10 bg-slate-900/80';

  const valueTone =
    tone === 'success'
      ? 'text-emerald-400'
      : tone === 'danger'
      ? 'text-rose-300'
      : tone === 'warning'
      ? 'text-amber-300'
      : tone === 'info'
      ? 'text-sky-300'
      : 'text-white';

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left w-full rounded-2xl border p-4 sm:p-5 transition-colors duration-150 ${borderTone} ${
        onClick ? `${ACCENT_HOVER_BORDER[accent]} cursor-pointer` : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-300 leading-snug">{label}</span>
        {icon}
      </div>
      <div className={`text-2xl font-extrabold tracking-tight mt-2 tabular-nums ${valueTone}`}>
        {value}
      </div>
      {sub && <p className="text-[11px] text-slate-400 mt-1 leading-snug">{sub}</p>}
    </Tag>
  );
};

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="rounded-2xl bg-slate-900/50 border border-dashed border-white/10 p-8 sm:p-10 text-center space-y-2.5">
    {icon && (
      <div className="mx-auto w-10 h-10 rounded-xl bg-slate-800/80 flex items-center justify-center text-slate-400">
        {icon}
      </div>
    )}
    <p className="text-sm font-semibold text-slate-200">{title}</p>
    {description && <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">{description}</p>}
    {action && <div className="pt-2">{action}</div>}
  </div>
);

export const AlertBanner: React.FC<{
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}> = ({ tone = 'info', title, children, action, className = '' }) => {
  const styles = {
    info: 'bg-sky-500/10 border-sky-500/30 text-sky-100',
    warning: 'bg-amber-500/10 border-amber-500/35 text-amber-100',
    danger: 'bg-rose-500/10 border-rose-500/35 text-rose-100',
    success: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100',
  }[tone];

  const Icon = {
    info: Info,
    warning: AlertTriangle,
    danger: AlertCircle,
    success: CheckCircle2,
  }[tone];

  const iconColor = {
    info: 'text-sky-400',
    warning: 'text-amber-400',
    danger: 'text-rose-400',
    success: 'text-emerald-400',
  }[tone];

  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${styles} ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} aria-hidden="true" />
        <div className="text-xs leading-relaxed space-y-0.5 min-w-0">
          {title && <p className="font-bold text-white">{title}</p>}
          <div className="opacity-95">{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

export const ModalShell: React.FC<{
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: 'md' | 'lg' | 'xl' | '2xl' | '3xl';
  children: React.ReactNode;
}> = ({ title, subtitle, onClose, maxWidth = 'xl', children }) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [onClose]);

  const widthMap = {
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
  };

  return (
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`w-full ${widthMap[maxWidth]} max-h-[90vh] flex flex-col rounded-2xl bg-slate-900 border border-white/15 shadow-2xl text-slate-100 overflow-hidden outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-4 sm:px-6 py-4 bg-slate-900 border-b border-white/10 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base font-bold text-white truncate">
              {title}
            </h3>
            {subtitle && <p className="text-xs text-slate-400 mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            aria-label="Fermer la fenêtre"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
};

export const HorizontalBarRow: React.FC<{
  label: string;
  value: number;
  max: number;
  colorClass?: string;
  valueSuffix?: string;
}> = ({ label, value, max, colorClass = 'bg-sky-500', valueSuffix = '' }) => {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300 truncate pr-2">{label}</span>
        <span className="font-semibold text-white tabular-nums shrink-0">
          {value.toLocaleString('fr-FR')}
          {valueSuffix}
        </span>
      </div>
      <div
        className="w-full h-2 rounded-full bg-slate-800 overflow-hidden"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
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
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  children?: React.ReactNode;
}> = ({ value, onChange, placeholder = 'Rechercher...', ariaLabel = 'Rechercher', children }) => (
  <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
    <div className="relative flex-1 min-w-[200px]">
      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-900 border border-white/12 text-xs text-white placeholder:text-slate-400 focus:border-sky-400"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Effacer la recherche"
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
    {children}
  </div>
);

export const TabStrip: React.FC<{
  items: { id: string; label: string; icon?: React.ElementType; badge?: number }[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel?: string;
  accent?: AccentTheme;
}> = ({ items, activeId, onSelect, ariaLabel = 'Navigation des onglets', accent = 'sky' }) => (
  <div
    role="tablist"
    aria-label={ariaLabel}
    className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar p-1.5 rounded-2xl bg-slate-950/75 border border-white/10"
  >
    {items.map((item) => {
      const Icon = item.icon;
      const active = activeId === item.id;
      const isAmberActive = active && accent === 'amber';
      return (
        <button
          key={item.id}
          role="tab"
          type="button"
          aria-selected={active}
          onClick={() => onSelect(item.id)}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors duration-150 cursor-pointer ${
            active
              ? ACCENT_ACTIVE_TAB[accent]
              : 'bg-transparent text-slate-300 border-transparent hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          {Icon && (
            <Icon
              className={`w-3.5 h-3.5 shrink-0 ${
                active ? ACCENT_ICON_ACTIVE[accent] : ACCENT_ICON_IDLE[accent]
              }`}
              aria-hidden="true"
            />
          )}
          <span>{item.label}</span>
          {typeof item.badge === 'number' && item.badge > 0 && (
            <span
              className={`ml-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                isAmberActive
                  ? 'bg-slate-950/20 text-slate-950'
                  : active
                  ? 'bg-white/20 text-white'
                  : 'bg-white/10 text-slate-200'
              }`}
            >
              {item.badge}
            </span>
          )}
        </button>
      );
    })}
  </div>
);

export const PaginationBar: React.FC<{
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  label?: string;
}> = ({ page, pageSize, totalItems, onPageChange, label = 'éléments' }) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08] text-xs text-slate-300"
    >
      <span className="tabular-nums text-[11px] text-slate-400">
        Affichage <strong className="text-white">{start}–{end}</strong> sur{' '}
        <strong className="text-white">{totalItems}</strong> {label}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Page précédente"
          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Précédent</span>
        </button>
        <span className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 font-mono text-[11px] tabular-nums text-white">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Page suivante"
          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
        >
          <span className="hidden sm:inline">Suivant</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </nav>
  );
};
