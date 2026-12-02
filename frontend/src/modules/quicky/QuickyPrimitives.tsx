import type { ButtonHTMLAttributes, ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  Moon,
  PackageX,
  Settings2,
  Sparkles,
  Sun,
} from 'lucide-react';

export interface QuickyButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  loading?: boolean;
  children: ReactNode;
}

export function QuickyButton({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  disabled,
  className = '',
  children,
  ...props
}: QuickyButtonProps) {
  const classes = [
    'q-btn',
    `q-btn-${variant}`,
    size !== 'md' ? `q-btn-${size}` : '',
    fullWidth ? 'q-btn-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={props.type ?? 'button'}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export type QuickyStatusVariant =
  | 'success'
  | 'pending'
  | 'error'
  | 'brand'
  | 'closed'
  | 'out_of_stock'
  | 'not_configured';

export type QuickyBadgeVariant = QuickyStatusVariant;

export function QuickyStatusBadge({
  variant,
  label,
  className = '',
}: {
  variant: QuickyStatusVariant;
  label: string;
  className?: string;
}) {
  const Icon =
    variant === 'success'
      ? CheckCircle2
      : variant === 'pending'
        ? Clock
        : variant === 'closed'
          ? Clock
          : variant === 'out_of_stock'
            ? PackageX
            : variant === 'error'
              ? AlertCircle
              : variant === 'not_configured'
                ? Settings2
                : Sparkles;

  return (
    <span className={`q-badge q-badge-${variant} ${className}`.trim()}>
      <Icon size={13} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function QuickyStatePanel({
  kind,
  variant,
  title,
  description,
  action,
  actionLabel,
  onAction,
}: {
  kind?: 'loading' | 'empty' | 'error' | 'unavailable' | 'not_configured';
  variant?: 'loading' | 'empty' | 'error' | 'unavailable' | 'not_configured';
  title: string;
  description?: string;
  action?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const resolvedKind = kind ?? variant ?? 'empty';
  const Icon =
    resolvedKind === 'loading'
      ? Loader2
      : resolvedKind === 'error'
        ? AlertCircle
        : resolvedKind === 'unavailable'
          ? AlertTriangle
          : resolvedKind === 'not_configured'
            ? Settings2
            : Inbox;

  return (
    <div className="q-state-panel" role={resolvedKind === 'error' ? 'alert' : 'status'}>
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 999,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          background:
            resolvedKind === 'error'
              ? 'var(--q-error-bg)'
              : resolvedKind === 'unavailable'
                ? 'var(--q-pending-bg)'
                : 'var(--q-purple-soft)',
          color:
            resolvedKind === 'error'
              ? 'var(--q-error)'
              : resolvedKind === 'unavailable'
                ? 'var(--q-pending)'
                : 'var(--q-purple)',
        }}
      >
        <Icon size={22} className={resolvedKind === 'loading' ? 'animate-spin' : ''} aria-hidden="true" />
      </div>
      <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--q-text-heading)' }}>
        {title}
      </h3>
      {description && (
        <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--q-text-body)', maxWidth: 460 }}>
          {description}
        </p>
      )}
      {(action || (actionLabel && onAction)) && (
        <div style={{ marginTop: '0.5rem' }}>
          {action ?? (
            <button type="button" className="q-btn q-btn-primary" onClick={onAction}>
              {actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function QuickyThemeToggle({
  theme,
  onChange,
}: {
  theme: string;
  onChange: (next: 'light' | 'dark') => void;
}) {
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      className="q-theme-toggle"
      onClick={() => onChange(isDark ? 'light' : 'dark')}
      aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
      title={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
    >
      <span className={`q-theme-toggle-dot ${!isDark ? 'active' : ''}`} aria-hidden="true">
        <Sun size={14} />
      </span>
      <span className={`q-theme-toggle-dot ${isDark ? 'active' : ''}`} aria-hidden="true">
        <Moon size={14} />
      </span>
    </button>
  );
}
