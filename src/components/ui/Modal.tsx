import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/format';
import { useDialogOverlay } from '../../lib/hooks';
import { IconButton } from './Button';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';

export interface ModalProps {
  open: boolean;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  title?: ReactNode;
  description?: ReactNode;
  subtitle?: ReactNode;
  footer?: ReactNode;
  size?: ModalSize;
  width?: ModalSize;
  closeOnOverlayClick?: boolean;
  hideCloseButton?: boolean;
  className?: string;
  bodyClassName?: string;
  children?: ReactNode;
}

const MODAL_SIZES: Record<ModalSize, string> = {
  sm: 'max-w-[420px]',
  md: 'max-w-[520px]',
  lg: 'max-w-[640px]',
  xl: 'max-w-[780px]',
};

export function Modal({
  open,
  onClose,
  onOpenChange,
  title,
  description,
  subtitle,
  footer,
  size,
  width,
  closeOnOverlayClick = true,
  hideCloseButton = false,
  className,
  bodyClassName,
  children,
}: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const handleClose = () => {
    onClose?.();
    onOpenChange?.(false);
  };

  useDialogOverlay({
    open,
    onClose: handleClose,
    containerRef: dialogRef,
  });

  if (!open || typeof document === 'undefined') return null;

  const resolvedSize: ModalSize = size ?? width ?? 'md';
  const desc = description ?? subtitle;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div
        aria-hidden="true"
        onClick={() => {
          if (closeOnOverlayClick) handleClose();
        }}
        className="fixed inset-0 animate-fade-in bg-black/72"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={desc ? descId : undefined}
        tabIndex={-1}
        className={cn(
          'relative z-10 flex max-h-[88vh] w-full flex-col rounded-xl border border-line-strong bg-surface-1 text-ink shadow-2xl outline-none animate-modal-in',
          MODAL_SIZES[resolvedSize],
          className,
        )}
      >
        {(title || desc || !hideCloseButton) && (
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0 flex-1">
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
            </div>
            {!hideCloseButton && (
              <IconButton
                size="sm"
                variant="ghost"
                label="关闭对话框"
                data-dialog-close="true"
                onClick={handleClose}
                icon={<X className="h-4 w-4" />}
              />
            )}
          </div>
        )}

        {children != null && (
          <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-4', bodyClassName)}>
            {children}
          </div>
        )}

        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-line bg-surface-2/45 px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
