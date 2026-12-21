import { cn } from '../../lib/format';

export interface SpinnerProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | number;
  label?: string;
  className?: string;
}

const SPINNER_SIZES: Record<'xs' | 'sm' | 'md' | 'lg', number> = {
  xs: 12,
  sm: 14,
  md: 18,
  lg: 24,
};

export function Spinner({ size = 'md', label = '加载中', className }: SpinnerProps) {
  const px = typeof size === 'number' ? size : SPINNER_SIZES[size];
  return (
    <span
      role="status"
      aria-label={label}
      className={cn('inline-flex shrink-0 items-center justify-center', className)}
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 20 20"
        fill="none"
        className="animate-spin"
        aria-hidden="true"
      >
        <circle
          cx="10"
          cy="10"
          r="7.5"
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="2.2"
        />
        <path
          d="M17.5 10a7.5 7.5 0 0 0-7.5-7.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
