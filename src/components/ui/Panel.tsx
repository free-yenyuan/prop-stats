import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/format';

export type PanelPadding = 'none' | 'sm' | 'md' | 'lg';
export type PanelTone = 'default' | 'raised' | 'subtle' | 'accent' | 'danger';

export interface PanelProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  title?: ReactNode;
  subtitle?: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  action?: ReactNode;
  right?: ReactNode;
  footer?: ReactNode;
  padding?: PanelPadding;
  noPadding?: boolean;
  tone?: PanelTone;
  headerClassName?: string;
  bodyClassName?: string;
}

const PADDING_CLASSES: Record<PanelPadding, string> = {
  none: 'p-0',
  sm: 'p-3.5',
  md: 'p-5',
  lg: 'p-6',
};

const TONE_CLASSES: Record<PanelTone, string> = {
  default: 'bg-surface-1 border-line shadow-[inset_0_1px_0_rgba(245,243,238,0.03)]',
  raised: 'bg-surface-2 border-line-strong shadow-[inset_0_1px_0_rgba(245,243,238,0.04)]',
  subtle: 'bg-surface-1/60 border-line-subtle',
  accent: 'bg-surface-1 border-accent-line',
  danger: 'bg-surface-1 border-loss-line',
};

export const Panel = forwardRef<HTMLDivElement, PanelProps>(function Panel(
  {
    title,
    subtitle,
    description,
    eyebrow,
    actions,
    action,
    right,
    footer,
    padding = 'md',
    noPadding = false,
    tone = 'default',
    headerClassName,
    bodyClassName,
    className,
    children,
    ...rest
  },
  ref,
) {
  const effectivePadding: PanelPadding = noPadding ? 'none' : padding;
  const sub = subtitle ?? description;
  const headerRight = actions ?? action ?? right;
  const hasHeader = Boolean(title || sub || eyebrow || headerRight);

  return (
    <section
      ref={ref}
      className={cn(
        'min-w-0 rounded-[6px] border',
        TONE_CLASSES[tone],
        className,
      )}
      {...rest}
    >
      {hasHeader && (
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3',
            headerClassName,
          )}
        >
          <div className="min-w-0 flex-1">
            {eyebrow && <div className="micro-label mb-1">{eyebrow}</div>}
            {title && (
              <h2 className="text-[14px] font-semibold tracking-tight text-ink">
                {title}
              </h2>
            )}
            {sub && <p className="mt-0.5 text-xs text-ink-3">{sub}</p>}
          </div>
          {headerRight && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {headerRight}
            </div>
          )}
        </div>
      )}
      <div className={cn(PADDING_CLASSES[effectivePadding], bodyClassName)}>{children}</div>
      {footer && (
        <div className="border-t border-line bg-white/[0.015] px-5 py-3">{footer}</div>
      )}
    </section>
  );
});
