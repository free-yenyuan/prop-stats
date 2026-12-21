import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

export type ConfirmTone = 'danger' | 'warning' | 'default';

export interface ConfirmDialogProps {
  open: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onConfirm: () => void | Promise<void>;
  title: ReactNode;
  description?: ReactNode;
  message?: ReactNode;
  consequences?: ReactNode;
  confirmLabel?: string;
  confirmText?: string;
  cancelLabel?: string;
  cancelText?: string;
  tone?: ConfirmTone;
  danger?: boolean;
  loading?: boolean;
  children?: ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onCancel,
  onConfirm,
  title,
  description,
  message,
  consequences,
  confirmLabel,
  confirmText,
  cancelLabel,
  cancelText,
  tone,
  danger = false,
  loading = false,
  children,
}: ConfirmDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  const busy = loading || submitting;
  const effectiveTone: ConfirmTone = tone ?? (danger ? 'danger' : 'default');
  const body = description ?? message ?? children;

  const handleDismiss = () => {
    if (busy) return;
    if (onCancel) onCancel();
    else onClose?.();
  };

  const handleConfirm = async () => {
    if (busy) return;
    try {
      setSubmitting(true);
      await onConfirm();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleDismiss}
      title={title}
      size="sm"
      closeOnOverlayClick={!busy}
      footer={
        <>
          <Button variant="ghost" size="md" onClick={handleDismiss} disabled={busy}>
            {cancelLabel ?? cancelText ?? '取消'}
          </Button>
          <Button
            variant={effectiveTone === 'danger' ? 'danger' : 'primary'}
            size="md"
            loading={busy}
            data-autofocus="true"
            onClick={handleConfirm}
          >
            {confirmLabel ?? confirmText ?? (effectiveTone === 'danger' ? '确认删除' : '确认')}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[13px] leading-relaxed text-ink-2">
        {body && <div>{body}</div>}
        {consequences && (
          <div className="flex items-start gap-2.5 rounded-md border border-loss-line bg-loss-soft/75 px-3 py-2.5 text-xs text-ink">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-loss" aria-hidden="true" />
            <div className="min-w-0 leading-relaxed">{consequences}</div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Imperative useConfirm() hook + provider                             */
/* ------------------------------------------------------------------ */

export interface ConfirmOptions {
  title: ReactNode;
  description?: ReactNode;
  consequences?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    if (resolverRef.current) {
      resolverRef.current(false);
    }
    setActive(options);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const settle = (confirmed: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setActive(null);
    resolve?.(confirmed);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {active && (
        <ConfirmDialog
          open={true}
          title={active.title}
          description={active.description}
          consequences={active.consequences}
          confirmLabel={active.confirmLabel}
          cancelLabel={active.cancelLabel}
          tone={active.tone}
          danger={active.danger}
          onCancel={() => settle(false)}
          onClose={() => settle(false)}
          onConfirm={() => settle(true)}
        />
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm must be used within ConfirmProvider');
  }
  return ctx;
}
