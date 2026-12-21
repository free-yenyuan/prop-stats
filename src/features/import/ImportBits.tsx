/**
 * File: src/features/import/ImportBits.tsx
 * Summary: Small shared presentational pieces for the import workspace.
 * Last modified: 2026-12-21
 */
import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui';
import { cn, formatMoney } from '@/lib/format';
import type { ReportType } from '@/lib/types';
import { reportTypeLabel, signedToneClass } from './importTypes';

const LINK_BUTTON_BASE =
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md border border-line-strong bg-surface-2 font-medium text-ink no-underline transition-terminal hover:border-white/22 hover:bg-surface-3 active:bg-surface-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export const LINK_BUTTON_MD = `${LINK_BUTTON_BASE} h-9 px-3.5 text-[13px]`;
export const LINK_BUTTON_SM = `${LINK_BUTTON_BASE} h-8 px-3 text-xs`;

export function ReportTypeBadge({
  reportType,
  size = 'sm',
}: {
  reportType: ReportType | null | undefined;
  size?: 'sm' | 'md';
}) {
  if (reportType === 'cash_history') {
    return (
      <Badge tone="accent" size={size} dot>
        {reportTypeLabel('cash_history')}
      </Badge>
    );
  }
  if (reportType === 'performance') {
    return (
      <Badge tone="info" size={size} dot>
        {reportTypeLabel('performance')}
      </Badge>
    );
  }
  return (
    <Badge tone="loss" size={size} icon={<AlertTriangle className="h-3 w-3" />}>
      {reportTypeLabel(null)}
    </Badge>
  );
}

export function MoneyValue({
  cents,
  sign = 'always',
  className,
  muted = false,
}: {
  cents: number;
  sign?: 'auto' | 'always' | 'never';
  className?: string;
  muted?: boolean;
}) {
  return (
    <span
      className={cn(
        'font-mono tabular-nums',
        muted ? 'text-ink-3' : sign === 'always' ? signedToneClass(cents) : undefined,
        className,
      )}
    >
      {formatMoney(cents, { sign })}
    </span>
  );
}

export function CountPill({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: number;
  tone?: 'neutral' | 'profit' | 'loss' | 'warning';
}) {
  const valueTone =
    value === 0 && tone !== 'neutral'
      ? 'text-ink-3'
      : tone === 'profit'
        ? 'text-profit'
        : tone === 'loss'
          ? 'text-loss'
          : tone === 'warning'
            ? 'text-warning'
            : 'text-ink-2';
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-[5px] border border-line bg-surface-2/60 px-2 text-[11px] text-ink-3">
      <span>{label}</span>
      <span className={cn('font-mono font-medium tabular-nums', valueTone)}>{value}</span>
    </span>
  );
}

export function MicroStat({
  label,
  children,
  title,
}: {
  label: ReactNode;
  children: ReactNode;
  title?: string;
}) {
  return (
    <div className="min-w-0" title={title}>
      <div className="micro-label truncate">{label}</div>
      <div className="mt-0.5 truncate font-mono text-[13px] tabular-nums text-ink">{children}</div>
    </div>
  );
}
