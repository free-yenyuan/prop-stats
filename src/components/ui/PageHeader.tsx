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
        'mb-6 flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        {backTo && (
          <Link
            to={backTo}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-ink-3 transition-terminal hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
        )}
        {eyebrow && <div className="micro-label mb-1">{eyebrow}</div>}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-[22px]">
            {title}
          </h1>
          {badge}
        </div>
        {sub && <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-2">{sub}</p>}
        {meta && <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-3">{meta}</div>}
      </div>
      {actionSlot && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actionSlot}</div>
      )}
    </header>
  );
}
