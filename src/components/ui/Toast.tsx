import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../../lib/format';
import { IconButton } from './Button';

export type ToastTone = 'default' | 'success' | 'profit' | 'error' | 'loss' | 'warning' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastInput {
  title: ReactNode;
  description?: ReactNode;
  tone?: ToastTone;
  action?: ToastAction;
  /** Auto-dismiss in ms (0 = sticky). Defaults to 6000ms when action is set, 3800ms otherwise. */
  duration?: number;
}

interface ToastRecord extends ToastInput {
  id: string;
}

export interface ToastApi {
  toast: ((input: ToastInput | string) => string) & {
    success: (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) => string;
    error: (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) => string;
    warning: (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) => string;
    info: (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) => string;
  };
  success: (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) => string;
  error: (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) => string;
  warning: (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) => string;
  info: (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const ToastContext = createContext<ToastApi | null>(null);

let toastSeq = 0;

function ToastCard({
  item,
  onDismiss,
}: {
  item: ToastRecord;
  onDismiss: (id: string) => void;
}) {
  const [paused, setPaused] = useState(false);
  const tone = item.tone ?? 'default';
  const duration = item.duration ?? (item.action ? 6000 : 3800);

  useEffect(() => {
    if (duration <= 0 || paused) return;
    const timer = window.setTimeout(() => onDismiss(item.id), duration);
    return () => window.clearTimeout(timer);
  }, [duration, item.id, onDismiss, paused]);

  const toneConfig = {
    default: {
      bar: 'bg-accent',
      icon: <Info className="h-4 w-4 text-accent" aria-hidden="true" />,
    },
    success: {
      bar: 'bg-profit',
      icon: <CheckCircle2 className="h-4 w-4 text-profit" aria-hidden="true" />,
    },
    profit: {
      bar: 'bg-profit',
      icon: <CheckCircle2 className="h-4 w-4 text-profit" aria-hidden="true" />,
    },
    error: {
      bar: 'bg-loss',
      icon: <AlertCircle className="h-4 w-4 text-loss" aria-hidden="true" />,
    },
    loss: {
      bar: 'bg-loss',
      icon: <AlertCircle className="h-4 w-4 text-loss" aria-hidden="true" />,
    },
    warning: {
      bar: 'bg-warning',
      icon: <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />,
    },
    info: {
      bar: 'bg-info',
      icon: <Info className="h-4 w-4 text-info" aria-hidden="true" />,
    },
  }[tone];

  return (
    <div
      role={tone === 'error' || tone === 'loss' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        'pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-lg border border-line-strong bg-surface-2 px-3.5 py-3 text-ink shadow-lg animate-toast-in',
      )}
    >
      <span
        aria-hidden="true"
        className={cn('absolute top-0 bottom-0 left-0 w-[3px]', toneConfig.bar)}
      />
      <div className="mt-0.5 shrink-0">{toneConfig.icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium leading-snug text-ink">{item.title}</div>
        {item.description && (
          <div className="mt-0.5 text-xs leading-relaxed text-ink-2">{item.description}</div>
        )}
        {item.action && (
          <div className="mt-2">
            <button
              type="button"
              onClick={() => {
                item.action?.onClick();
                onDismiss(item.id);
              }}
              className="inline-flex h-6 cursor-pointer items-center rounded border border-accent-line bg-accent-soft px-2 text-xs font-medium text-accent transition-terminal hover:bg-accent/20"
            >
              {item.action.label}
            </button>
          </div>
        )}
      </div>
      <IconButton
        size="sm"
        variant="ghost"
        label="关闭通知"
        onClick={() => onDismiss(item.id)}
        icon={<X className="h-3.5 w-3.5" />}
        className="shrink-0 max-sm:min-h-11 max-sm:min-w-11"
      />
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastRecord[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clear = useCallback(() => {
    setItems([]);
  }, []);

  const push = useCallback((input: ToastInput | string): string => {
    toastSeq += 1;
    const id = `toast-${toastSeq}`;
    const normalized: ToastInput = typeof input === 'string' ? { title: input } : input;
    setItems((prev) => [...prev.slice(-4), { ...normalized, id }]);
    return id;
  }, []);

  const api = useMemo<ToastApi>(() => {
    const success = (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) =>
      push({ ...opts, title, tone: 'success' });
    const error = (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) =>
      push({ ...opts, title, tone: 'error' });
    const warning = (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) =>
      push({ ...opts, title, tone: 'warning' });
    const info = (title: ReactNode, opts?: Omit<ToastInput, 'title' | 'tone'>) =>
      push({ ...opts, title, tone: 'info' });

    const toastFn = Object.assign(
      (input: ToastInput | string) => push(input),
      { success, error, warning, info },
    );

    return {
      toast: toastFn,
      success,
      error,
      warning,
      info,
      dismiss,
      clear,
    };
  }, [clear, dismiss, push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Toasts sit top-center below the sticky top bar (h-14) so they never
          overlap Sheet/Modal footers or close buttons at 1440/1024/768. */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            aria-live="polite"
            aria-label="系统通知"
            className="pointer-events-none fixed top-[68px] left-1/2 z-[100] flex w-full max-w-[420px] -translate-x-1/2 flex-col items-stretch gap-2.5 px-3 sm:px-0"
          >
            {items.map((item) => (
              <ToastCard key={item.id} item={item} onDismiss={dismiss} />
            ))}
          </div>,
          document.body,
        )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
