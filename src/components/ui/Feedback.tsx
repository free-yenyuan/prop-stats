import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { AlertTriangle, Inbox, RotateCw } from 'lucide-react';
import { cn } from '../../lib/format';
import { Button } from './Button';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  actions?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  actions,
  compact = false,
  className,
}: EmptyStateProps) {
  const actionContent = action ?? actions;

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-lg border border-dashed border-line-strong bg-surface-1/60 text-center',
        compact ? 'px-5 py-7' : 'px-6 py-12',
        className,
      )}
    >
      <div
        className={cn(
          'mb-3.5 inline-flex items-center justify-center rounded-lg border border-line-strong bg-surface-2 text-ink-2',
          compact ? 'h-9 w-9' : 'h-11 w-11',
        )}
        aria-hidden="true"
      >
        {icon ?? <Inbox className={compact ? 'h-4 w-4' : 'h-5 w-5'} />}
      </div>
      <h3 className={cn('font-semibold text-ink', compact ? 'text-sm' : 'text-[15px]')}>
        {title}
      </h3>
      {description && (
        <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-ink-3">
          {description}
        </p>
      )}
      {actionContent && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {actionContent}
        </div>
      )}
    </div>
  );
}

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  lines?: number;
  width?: number | string;
  height?: number | string;
}

export function Skeleton({
  lines,
  width,
  height,
  className,
  style,
  ...rest
}: SkeletonProps) {
  if (lines && lines > 1) {
    return (
      <div className={cn('space-y-2.5', className)} aria-hidden="true" {...rest}>
        {Array.from({ length: lines }).map((_, idx) => (
          <div
            key={idx}
            className={cn(
              'skeleton-shimmer h-3.5 rounded-[4px] bg-surface-2',
              idx === lines - 1 ? 'w-3/5' : 'w-full',
            )}
          />
        ))}
      </div>
    );
  }

  const mergedStyle: CSSProperties = {
    ...style,
    ...(width !== undefined ? { width } : null),
    ...(height !== undefined ? { height } : null),
  };

  return (
    <div
      aria-hidden="true"
      style={mergedStyle}
      className={cn('skeleton-shimmer h-4 rounded-[5px] bg-surface-2', className)}
      {...rest}
    />
  );
}

export interface InlineErrorProps {
  title?: ReactNode;
  message?: ReactNode;
  error?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
  className?: string;
}

export function InlineError({
  title = '加载或操作未完成',
  message,
  error,
  onRetry,
  retryLabel = '重试',
  compact = false,
  className,
}: InlineErrorProps) {
  const detail = message ?? error ?? '发生未知错误，请稍后重试。';

  return (
    <div
      role="alert"
      className={cn(
        'flex items-start justify-between gap-3 rounded-lg border border-loss-line bg-loss-soft/75 text-ink',
        compact ? 'px-3.5 py-2.5 text-xs' : 'px-4 py-3.5 text-[13px]',
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertTriangle
          className={cn('mt-0.5 shrink-0 text-loss', compact ? 'h-3.5 w-3.5' : 'h-4 w-4')}
          aria-hidden="true"
        />
        <div className="min-w-0">
          {!compact && title && <div className="font-medium text-ink">{title}</div>}
          <div className={cn('break-words text-ink-2', !compact && Boolean(title) && 'mt-0.5')}>
            {detail}
          </div>
        </div>
      </div>
      {onRetry && (
        <Button
          variant="secondary"
          size="xs"
          onClick={onRetry}
          icon={<RotateCw className="h-3 w-3" />}
          className="shrink-0"
        >
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
