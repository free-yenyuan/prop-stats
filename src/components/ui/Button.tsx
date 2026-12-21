import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/format';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'tonal';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  iconRight?: ReactNode;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-[#090B0E] border border-transparent font-medium hover:bg-accent-hover active:bg-[#D9A54C] disabled:bg-accent/45 disabled:text-[#090B0E]/70',
  secondary:
    'bg-surface-2 text-ink border border-line-strong hover:bg-surface-3 hover:border-white/22 active:bg-surface-4',
  outline:
    'bg-transparent text-ink-2 border border-line-strong hover:bg-surface-2 hover:text-ink active:bg-surface-3',
  /** Tonal brand button: tinted amber surface + accent text; quieter than primary. */
  tonal:
    'bg-accent-soft text-accent font-medium border border-accent-line hover:bg-accent/20 hover:border-accent/50 hover:text-accent-hover active:bg-accent/25',
  ghost:
    'bg-transparent text-ink-2 border border-transparent hover:bg-white/[0.055] hover:text-ink active:bg-white/[0.09]',
  danger:
    'bg-loss-soft text-[#FF8585] border border-loss-line hover:bg-loss/22 hover:text-ink active:bg-loss/30',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs gap-1.5 rounded-[5px]',
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-md',
  md: 'h-9 px-3.5 text-[13px] gap-2 rounded-md',
  lg: 'h-10 px-4 text-sm gap-2 rounded-lg',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    icon,
    leftIcon,
    rightIcon,
    iconRight,
    fullWidth = false,
    disabled,
    type = 'button',
    className,
    children,
    ...rest
  },
  ref,
) {
  const isDisabled = Boolean(disabled || loading);
  const leading = icon ?? leftIcon;
  const trailing = rightIcon ?? iconRight;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap select-none transition-terminal',
        'active:translate-y-[0.5px] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <Spinner size={size === 'xs' ? 'xs' : 'sm'} />
      ) : (
        leading && <span className="inline-flex shrink-0 items-center">{leading}</span>
      )}
      {children != null && <span>{children}</span>}
      {!loading && trailing && (
        <span className="inline-flex shrink-0 items-center">{trailing}</span>
      )}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  active?: boolean;
  icon?: ReactNode;
}

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-7 w-7 rounded-[5px]',
  sm: 'h-8 w-8 rounded-md',
  md: 'h-9 w-9 rounded-md',
  lg: 'h-10 w-10 rounded-lg',
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    variant = 'ghost',
    size = 'md',
    loading = false,
    active = false,
    icon,
    disabled,
    type = 'button',
    className,
    children,
    'aria-label': ariaLabel,
    title,
    ...rest
  },
  ref,
) {
  const isDisabled = Boolean(disabled || loading);
  const resolvedLabel = ariaLabel ?? label ?? title;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-label={resolvedLabel}
      aria-busy={loading || undefined}
      aria-pressed={active || undefined}
      title={title ?? label}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center select-none transition-terminal',
        'active:translate-y-[0.5px] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45',
        VARIANT_CLASSES[variant],
        ICON_SIZE_CLASSES[size],
        active && 'bg-surface-3 text-ink border-line-strong',
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner size="sm" /> : (icon ?? children)}
    </button>
  );
});
