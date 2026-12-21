import type { ReactNode } from 'react';
import {
  ArrowDownToLine,
  Clock3,
  PiggyBank,
  ReceiptText,
} from 'lucide-react';
import { InlineError, Skeleton } from '@/components/ui';
import { formatCnyRate, useDisplayCurrency } from '@/lib/currency';
import { cn, formatMoney } from '@/lib/format';
import type { MetricSummary } from '@/lib/types';
import { formatSignedMoney } from './ledger';

export interface CashSummaryStripProps {
  summary: MetricSummary | undefined;
  loading: boolean;
  error: string | null;
  costCount: number;
  paidCount: number;
  pendingCount: number;
  onRetry: () => void;
}

type Tone = 'profit' | 'loss' | 'warning' | 'neutral';

const VALUE_TONE: Record<Tone, string> = {
  profit: 'text-profit',
  loss: 'text-loss',
  warning: 'text-warning',
  neutral: 'text-ink-2',
};

const BAR_TONE: Record<Tone, string> = {
  profit: 'bg-profit/65',
  loss: 'bg-loss/65',
  warning: 'bg-warning/65',
  neutral: 'bg-line-strong',
};

const ICON_TONE: Record<Tone, string> = {
  profit: 'text-profit',
  loss: 'text-loss',
  warning: 'text-warning',
  neutral: 'text-ink-3',
};

function MetricCard({
  metric,
  label,
  value,
  caption,
  tone,
  icon,
}: {
  metric: string;
  label: string;
  value: string;
  caption: ReactNode;
  tone: Tone;
  icon: ReactNode;
}) {
  return (
    <div
      data-metric={metric}
      className="relative overflow-hidden rounded-lg border border-line bg-surface-1 px-4 py-3.5 transition-terminal hover:border-line-strong"
    >
      <span aria-hidden="true" className={cn('absolute inset-x-0 top-0 h-[2px]', BAR_TONE[tone])} />
      <div className="flex items-center justify-between gap-2">
        <span className="micro-label">{label}</span>
        <span className="flex items-center gap-1">
          <span
            aria-hidden="true"
            className={cn(
              'inline-flex h-6 w-6 items-center justify-center rounded-md border border-line-subtle bg-surface-2/70',
              ICON_TONE[tone],
            )}
          >
            {icon}
          </span>
        </span>
      </div>
      <div
        className={cn(
          'mt-2.5 truncate font-mono text-[22px] leading-none font-medium tracking-tight tabular-nums sm:text-[25px]',
          VALUE_TONE[tone],
        )}
        title={value}
      >
        {value}
      </div>
      <div className="mt-2 text-[11.5px] leading-snug text-ink-3">{caption}</div>
    </div>
  );
}

export function CashSummaryStrip({
  summary,
  loading,
  error,
  costCount,
  paidCount,
  pendingCount,
  onRetry,
}: CashSummaryStripProps) {
  const currency = useDisplayCurrency();
  if (!summary && loading) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true" aria-label="正在加载资金汇总">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="rounded-lg border border-line bg-surface-1 px-4 py-3.5">
            <Skeleton width={84} height={12} />
            <Skeleton className="mt-4" width="62%" height={24} />
            <Skeleton className="mt-3" width="82%" height={11} />
          </div>
        ))}
      </div>
    );
  }

  if (!summary) {
    return (
      <InlineError
        title="资金汇总加载失败"
        message={error ?? '无法读取总览数据，请重试。'}
        onRetry={onRetry}
      />
    );
  }

  const costCashFlow = -summary.totalCostsCents;
  const costTone: Tone = costCashFlow < 0 ? 'loss' : costCashFlow > 0 ? 'profit' : 'neutral';
  const paidTone: Tone = summary.paidOutCents > 0 ? 'profit' : 'neutral';
  const pendingTone: Tone = summary.pendingOutCents > 0 ? 'warning' : 'neutral';
  const netTone: Tone =
    summary.cashNetCents > 0 ? 'profit' : summary.cashNetCents < 0 ? 'loss' : 'neutral';

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          metric="costs"
          label="已支付成本"
          value={formatSignedMoney(costCashFlow)}
          tone={costTone}
          icon={<ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />}
          caption={
            costCount > 0 ? `共 ${costCount} 笔 · 已扣除费用返还` : '暂无成本记录'
          }
        />
        <MetricCard
          metric="paid-out"
          label="实际到账出金"
          value={formatSignedMoney(summary.paidOutCents)}
          tone={paidTone}
          icon={<ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />}
          caption={
            paidCount > 0
              ? `已到账 ${paidCount} 笔 · 申请金额 ${formatMoney(summary.paidOutGrossCents)}`
              : '暂无已到账出金'
          }
        />
        <MetricCard
          metric="pending-out"
          label="在途出金"
          value={formatMoney(summary.pendingOutCents)}
          tone={pendingTone}
          icon={<Clock3 className="h-3.5 w-3.5" aria-hidden="true" />}
          caption={
            pendingCount > 0
              ? `待处理 ${pendingCount} 笔 · 按申请金额计`
              : '暂无待处理出金'
          }
        />
        <MetricCard
          metric="cash-net"
          label="已落袋净收益"
          value={formatSignedMoney(summary.cashNetCents)}
          tone={netTone}
          icon={<PiggyBank className="h-3.5 w-3.5" aria-hidden="true" />}
          caption="实际到账出金 − 已支付成本"
        />
      </div>
      <div className="flex justify-end px-1 text-[11px] text-ink-3" data-testid="cash-summary-currency">
        显示货币 {currency.code}
        {currency.code === 'CNY'
          ? ` · 1 USD = ${formatCnyRate(currency.cnyRateX10000)} CNY · 账本以 USD 记账`
          : ' · 账本基准货币'}
      </div>
      {error && (
        <InlineError
          compact
          message={`汇总数据刷新失败：${error}`}
          onRetry={onRetry}
        />
      )}
    </div>
  );
}
