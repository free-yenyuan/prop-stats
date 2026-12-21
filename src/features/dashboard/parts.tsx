import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/format';

export type ActionLinkVariant = 'primary' | 'secondary' | 'outline' | 'ghost';

const ACTION_LINK_CLASSES: Record<ActionLinkVariant, string> = {
  primary:
    'bg-accent text-[#090B0E] border border-transparent font-medium hover:bg-accent-hover active:bg-[#D9A54C]',
  secondary:
    'bg-surface-2 text-ink border border-line-strong hover:bg-surface-3 hover:border-white/20 active:bg-surface-4',
  outline:
    'bg-transparent text-ink-2 border border-line-strong hover:bg-surface-2 hover:text-ink active:bg-surface-3',
  ghost:
    'bg-transparent text-ink-2 border border-transparent hover:bg-white/[0.055] hover:text-ink active:bg-white/[0.09]',
};

export interface ActionLinkProps {
  to: string;
  children: ReactNode;
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  variant?: ActionLinkVariant;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  'aria-label'?: string;
}

const ACTION_LINK_SIZES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-md',
  md: 'h-9 px-3.5 text-[13px] gap-2 rounded-md',
  lg: 'h-10 px-4 text-sm gap-2 rounded-lg',
};

/** Router link styled to match the shared Button variants. */
export function ActionLink({
  to,
  children,
  icon,
  trailingIcon,
  variant = 'secondary',
  size = 'md',
  className,
  'aria-label': ariaLabel,
}: ActionLinkProps) {
  return (
    <Link
      to={to}
      aria-label={ariaLabel}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap select-none transition-terminal active:translate-y-[0.5px]',
        ACTION_LINK_CLASSES[variant],
        ACTION_LINK_SIZES[size],
        className,
      )}
    >
      {icon && <span className="inline-flex shrink-0 items-center">{icon}</span>}
      <span>{children}</span>
      {trailingIcon && <span className="inline-flex shrink-0 items-center">{trailingIcon}</span>}
    </Link>
  );
}

/** Unified cockpit explanation — the single InfoHint rendered on the dashboard. */
export const COCKPIT_RULE_HINT = (
  <div className="space-y-1.5">
    <p className="text-xs font-medium text-ink">口径说明</p>
    <p>现金 ROI = 已落袋净收益 ÷ 已支付成本；已落袋净收益 = 实际到账出金净额 − 已支付总成本。</p>
    <p>成本为 0 或非正数时无法计算 ROI，显示「—」。</p>
    <p>分成按日折算，亏损日同比例折算；成本 100% 由交易员承担，不参与分成。</p>
    <p>出金按实际到账净额计入，不再乘分成；待处理出金不计入现金。</p>
    <p>未覆盖 Cash History 的日期用 Performance 成交估算，并标记为「估算」。</p>
  </div>
);

/** Legacy tooltip copy kept for unused panels. */
export const CASH_TRUTH_HINT = (
  <div className="space-y-1.5">
    <p className="text-xs font-medium text-ink">已落袋净收益 · 现金口径</p>
    <p>已落袋净收益 = 实际到账出金 − 已支付成本。</p>
    <p>出金只按「已到账」的实际净额计入，不再乘分成；待处理出金单列在途，不计入已落袋。</p>
    <p>成本 100% 由交易员承担；费用返还会冲减总成本。</p>
  </div>
);

/** Required explanation of daily split scaling, costs, and cash truth. */
export const SPLIT_RULE_HINT = (
  <div className="space-y-1.5">
    <p className="text-xs font-medium text-ink">分成与折算规则</p>
    <p>分成按日折算：每个账号的每个交易日分别计算分成后金额，再汇总，避免跨日舍入误差。</p>
    <p>亏损日同比例折算：亏损日也按同一分成比例缩减，而不是由交易员全额承担。</p>
    <p>成本 100% 计入：所有成本由交易员承担，不参与分成。</p>
    <p>已落袋为实际到账：出金按实际到账净额计入，不再乘分成。</p>
  </div>
);

export const ESTIMATED_HINT = (
  <div className="space-y-1.5">
    <p className="text-xs font-medium text-ink">估算日说明</p>
    <p>没有 Cash History 流水覆盖的日期，暂用 Performance 成交明细估算当日盈亏，并标记为「估算」。</p>
    <p>导入覆盖该日期的 Cash History 后，盈亏会自动改为以流水为准，不会重复计算。</p>
  </div>
);

