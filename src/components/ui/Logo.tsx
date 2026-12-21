import { cn } from '../../lib/format';

export interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | number;
  showWordmark?: boolean;
  subtitle?: string;
  collapsed?: boolean;
  className?: string;
}

const SIZE_MAP: Record<'sm' | 'md' | 'lg', number> = {
  sm: 24,
  md: 30,
  lg: 38,
};

export function Logo({
  size = 'md',
  showWordmark = false,
  subtitle = '账户收益管理',
  collapsed = false,
  className,
}: LogoProps) {
  const px = typeof size === 'number' ? size : SIZE_MAP[size];

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <span
        className="relative inline-flex shrink-0 items-center justify-center rounded-md border border-accent-line bg-surface-2"
        style={{ width: px, height: px }}
        aria-hidden="true"
      >
        <svg
          width={Math.round(px * 0.64)}
          height={Math.round(px * 0.64)}
          viewBox="0 0 20 20"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Baseline ledger rule */}
          <path d="M2.5 16.5H17.5" stroke="#6F7B8A" strokeWidth="1.4" strokeLinecap="square" />
          {/* Ascending step bars (eval -> funded -> payout) */}
          <rect x="3.5" y="10.5" width="3" height="4.5" rx="0.5" fill="#A6B0BD" fillOpacity="0.65" />
          <rect x="8.5" y="7" width="3" height="8" rx="0.5" fill="#E6B45C" fillOpacity="0.88" />
          <rect x="13.5" y="3.5" width="3" height="11.5" rx="0.5" fill="#43D19A" />
        </svg>
      </span>
      {showWordmark && !collapsed && (
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="font-sans text-[15px] font-semibold tracking-tight text-ink">
              PropStats
            </span>
            <span className="rounded-[3px] border border-accent-line bg-accent-soft px-1 py-px font-mono text-[9px] font-medium tracking-wider text-accent">
              PRO
            </span>
          </div>
          {subtitle && <div className="mt-0.5 truncate text-[11px] text-ink-3">{subtitle}</div>}
        </div>
      )}
    </div>
  );
}
