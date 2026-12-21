import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { cn } from '../../lib/format';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: TooltipSide;
  maxWidth?: number;
  disabled?: boolean;
  className?: string;
}

interface Coords {
  top: number;
  left: number;
  resolvedSide: TooltipSide;
}

export function Tooltip({
  content,
  children,
  side = 'top',
  maxWidth = 260,
  disabled = false,
  className,
}: TooltipProps) {
  const tooltipId = useId();
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const bubble = bubbleRef.current;
    const bw = bubble?.offsetWidth ?? 180;
    const bh = bubble?.offsetHeight ?? 34;
    const gap = 8;
    const pad = 10;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let resolvedSide = side;
    if (side === 'top' && rect.top - bh - gap < pad) resolvedSide = 'bottom';
    else if (side === 'bottom' && rect.bottom + bh + gap > vh - pad) resolvedSide = 'top';
    else if (side === 'left' && rect.left - bw - gap < pad) resolvedSide = 'right';
    else if (side === 'right' && rect.right + bw + gap > vw - pad) resolvedSide = 'left';

    let top = 0;
    let left = 0;

    if (resolvedSide === 'top') {
      top = rect.top - bh - gap;
      left = rect.left + rect.width / 2 - bw / 2;
    } else if (resolvedSide === 'bottom') {
      top = rect.bottom + gap;
      left = rect.left + rect.width / 2 - bw / 2;
    } else if (resolvedSide === 'left') {
      top = rect.top + rect.height / 2 - bh / 2;
      left = rect.left - bw - gap;
    } else {
      top = rect.top + rect.height / 2 - bh / 2;
      left = rect.right + gap;
    }

    left = Math.max(pad, Math.min(vw - bw - pad, left));
    top = Math.max(pad, Math.min(vh - bh - pad, top));

    setCoords({ top, left, resolvedSide });
  }, [side]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, updatePosition]);

  if (disabled || content == null || content === '') {
    return <>{children}</>;
  }

  return (
    <>
      <span
        ref={triggerRef}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-describedby={open ? tooltipId : undefined}
        className={cn('inline-flex items-center', className)}
      >
        {children}
      </span>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={bubbleRef}
            id={tooltipId}
            role="tooltip"
            style={{
              position: 'fixed',
              top: coords ? `${coords.top}px` : '-9999px',
              left: coords ? `${coords.left}px` : '-9999px',
              maxWidth,
              zIndex: 90,
            }}
            className="pointer-events-none animate-fade-in rounded-md border border-line-strong bg-surface-3 px-2.5 py-1.5 text-xs leading-relaxed text-ink shadow-lg"
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}

export interface InfoHintProps {
  content?: ReactNode;
  text?: ReactNode;
  children?: ReactNode;
  label?: string;
  side?: TooltipSide;
  className?: string;
}

export function InfoHint({
  content,
  text,
  children,
  label = '查看说明',
  side = 'top',
  className,
}: InfoHintProps) {
  const tip = content ?? text ?? children;
  if (!tip) return null;

  return (
    <Tooltip content={tip} side={side}>
      <button
        type="button"
        aria-label={label}
        className={cn(
          'inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full text-ink-3 transition-terminal hover:text-ink-2 focus-visible:text-accent',
          className,
        )}
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
