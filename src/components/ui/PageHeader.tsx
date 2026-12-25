import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { cn } from '../../lib/format';

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  badge?: ReactNode;
  backTo?: string;
  backLabel?: string;
  actions?: ReactNode;
  right?: ReactNode;
  meta?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  subtitle,
  description,
  eyebrow,
  badge,
  backTo,
  backLabel = '返回',
  actions,
  right,
  meta,
  className,
}: PageHeaderProps) {
  const sub = subtitle ?? description;
  const actionSlot = actions ?? right;

  return (
    <header
      className={cn(
        'mb-4 flex flex-col gap-3 border-b border-line pb-3.5 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        {backTo && (
          <Link
            to={backTo}
            className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink-3 transition-terminal hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
        )}
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="text-[17px] font-semibold tracking-tight text-ink sm:text-[18px]">
            {title}
          </h1>
          {badge}
          {sub && <p className="text-xs text-ink-3">{sub}</p>}
        </div>
        {meta && <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-ink-3">{meta}</div>}
      </div>
      {actionSlot && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actionSlot}</div>
      )}
    </header>
  );
}
