import type { HTMLAttributes, ReactNode } from 'react';
import { ACCOUNT_STATUS_LABELS, type AccountStatus } from '../../lib/types';
import { cn } from '../../lib/format';

export type BadgeTone =
  | 'neutral'
  | 'default'
  | 'accent'
  | 'profit'
  | 'success'
  | 'loss'
  | 'danger'
  | 'warning'
  | 'info';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  size?: 'sm' | 'md';
  dot?: boolean;
  mono?: boolean;
  icon?: ReactNode;
}

const TONE_STYLES: Record<BadgeTone, { wrap: string; dot: string }> = {
  neutral: {
    wrap: 'bg-white/[0.045] text-ink-2 border-line-strong',
    dot: 'bg-ink-3',
  },
  default: {
    wrap: 'bg-white/[0.045] text-ink-2 border-line-strong',
    dot: 'bg-ink-3',
  },
  accent: {
    wrap: 'bg-accent-soft text-accent border-accent-line',
    dot: 'bg-accent',
  },
  profit: {
    wrap: 'bg-profit-soft text-profit border-profit-line',
    dot: 'bg-profit',
  },
  success: {
    wrap: 'bg-profit-soft text-profit border-profit-line',
    dot: 'bg-profit',
  },
  loss: {
    wrap: 'bg-loss-soft text-loss border-loss-line',
    dot: 'bg-loss',
  },
  danger: {
    wrap: 'bg-loss-soft text-loss border-loss-line',
    dot: 'bg-loss',
  },
  warning: {
    wrap: 'bg-warning-soft text-warning border-warning-line',
    dot: 'bg-warning',
  },
  info: {
    wrap: 'bg-info-soft text-info border-info-line',
    dot: 'bg-info',
  },
};

export function Badge({
  tone = 'neutral',
  size = 'md',
  dot = false,
  mono = false,
  icon,
  className,
  children,
  ...rest
}: BadgeProps) {
  const styles = TONE_STYLES[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[5px] border font-medium whitespace-nowrap select-none',
        size === 'sm' ? 'h-5 px-1.5 text-[11px]' : 'h-6 px-2 text-xs',
        mono && 'font-mono tabular-nums',
        styles.wrap,
        className,
      )}
      {...rest}
    >
      {dot && <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', styles.dot)} aria-hidden="true" />}
      {icon && <span className="inline-flex shrink-0 items-center">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}

const ACCOUNT_STATUS_TONES: Record<AccountStatus, BadgeTone> = {
  eval: 'info',
  funded: 'warning',
  live: 'profit',
  blown: 'loss',
  closed: 'neutral',
};

export interface AccountStatusBadgeProps {
  status: AccountStatus;
  size?: 'sm' | 'md';
  showDot?: boolean;
  className?: string;
}

export function AccountStatusBadge({
  status,
  size = 'md',
  showDot = true,
  className,
}: AccountStatusBadgeProps) {
  return (
    <Badge
      tone={ACCOUNT_STATUS_TONES[status]}
      size={size}
      dot={showDot}
      className={className}
      data-account-status={status}
    >
      {ACCOUNT_STATUS_LABELS[status]}
    </Badge>
  );
}

/** Alias matching SPEC shorthand (`StatusBadge`). */
export const StatusBadge = AccountStatusBadge;
