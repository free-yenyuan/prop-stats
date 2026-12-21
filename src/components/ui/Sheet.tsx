import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/format';
import { useDialogOverlay } from '../../lib/hooks';
import { IconButton } from './Button';

export type SheetWidth = 'sm' | 'md' | 'lg' | 'xl';

export interface SheetProps {
  open: boolean;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  title?: ReactNode;
  description?: ReactNode;
  subtitle?: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  width?: SheetWidth;
  size?: SheetWidth;
  closeOnOverlayClick?: boolean;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

const WIDTH_CLASSES: Record<SheetWidth, string> = {
  sm: 'max-w-[400px]',
  md: 'max-w-[480px]',
  lg: 'max-w-[580px]',
  xl: 'max-w-[720px]',
};

export function Sheet({
  open,
  onClose,
  onOpenChange,
  title,
  description,
  subtitle,
  header,
  footer,
  width,
  size,
  closeOnOverlayClick = true,
  className,
  bodyClassName,
  children,
}: SheetProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);

  const handleClose = () => {
    onClose?.();
    onOpenChange?.(false);
  };

  useDialogOverlay({
    open,
    onClose: handleClose,
    containerRef: panelRef,
  });

  if (!open || typeof document === 'undefined') return null;

  const resolvedWidth: SheetWidth = width ?? size ?? 'md';
  const desc = description ?? subtitle;

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={() => {
          if (closeOnOverlayClick) handleClose();
        }}
        className="fixed inset-0 animate-fade-in bg-black/68"
      />
      {/* Drawer */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={desc ? descId : undefined}
        tabIndex={-1}
        className={cn(
          'relative z-10 flex h-full w-full flex-col border-l border-line-strong bg-surface-1 text-ink shadow-2xl outline-none animate-sheet-in',
          WIDTH_CLASSES[resolvedWidth],
          className,
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            {header ?? (
              <>
                {title && (
                  <h2 id={titleId} className="text-[15px] font-semibold tracking-tight text-ink">
                    {title}
                  </h2>
                )}
                {desc && (
                  <p id={descId} className="mt-1 text-xs leading-relaxed text-ink-2">
                    {desc}
                  </p>
                )}
              </>
            )}
          </div>
          <IconButton
            size="sm"
            variant="ghost"
            label="关闭面板"
            data-dialog-close="true"
            onClick={handleClose}
            icon={<X className="h-4 w-4" />}
          />
        </div>

        <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-5', bodyClassName)}>
          {children}
        </div>

        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-line bg-surface-2/50 px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
