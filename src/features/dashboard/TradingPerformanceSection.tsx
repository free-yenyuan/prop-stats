import { AlertTriangle, ArrowRight } from 'lucide-react';
import { Badge, InfoHint, Panel } from '@/components/ui';
import { cn, formatMoney } from '@/lib/format';
import type { MetricSummary } from '@/lib/types';
import { ESTIMATED_HINT, SPLIT_RULE_HINT } from './parts';
import { signedMoney, toneTextClass } from './dashboard-utils';

export interface TradingPerformanceSectionProps {
  summary: MetricSummary;
}

export function TradingPerformanceSection({ summary }: TradingPerformanceSectionProps) {
  const pre = summary.preSplitPnlCents;
  const after = summary.afterSplitPnlCents;
  const splitImpact = after - pre;
  const otherAdjust = summary.adjustmentCents + summary.otherCents;

  const breakdown = [
    { label: '平仓盈亏', value: summary.grossTradePnlCents },
    { label: '佣金', value: summary.commissionCents },
    { label: '其他调整', value: otherAdjust },
    { label: '手工收益', value: summary.manualPnlCents },
  ];

  return (
    <Panel padding="none" className="overflow-hidden" aria-label="交易业绩">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <h2 className="text-[14px] font-semibold tracking-tight text-ink">交易业绩</h2>
          <span className="text-xs text-ink-3">按日折算 · 成本不参与分成</span>
          <InfoHint content={SPLIT_RULE_HINT} label="查看分成与折算规则" />
          {summary.hasEstimatedDays && (
            <span className="inline-flex items-center gap-1">
              <Badge tone="warning" size="sm" icon={<AlertTriangle className="h-3 w-3" aria-hidden="true" />}>
                含估算日
              </Badge>
              <InfoHint content={ESTIMATED_HINT} label="了解估算日" />
            </span>
          )}
        </div>
        <div className="font-mono text-[11px] tabular-nums text-ink-3">
          分成前 → 分成后
        </div>
      </div>

      <div className="grid gap-6 p-5 xl:grid-cols-12 xl:gap-8">
        <div className="min-w-0 xl:col-span-7">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <div className="min-w-0 rounded-lg border border-line bg-surface-2/50 px-4 py-3.5">
              <div className="micro-label">分成前交易净盈亏</div>
              <div
                className={cn(
                  'mt-2 font-mono text-[24px] leading-none tracking-tight tabular-nums sm:text-[27px] xl:text-[30px]',
                  toneTextClass(pre),
                )}
              >
                {signedMoney(pre)}
              </div>
              <div className="mt-2 text-[11px] leading-snug text-ink-3">交易与费用合计，未按分成缩减</div>
            </div>

            <div className="flex items-center justify-center" aria-hidden="true">
              <span className="inline-flex h-7 w-7 rotate-90 items-center justify-center rounded-full border border-accent-line bg-accent-soft text-accent sm:rotate-0">
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>

            <div className="relative min-w-0 overflow-hidden rounded-lg border border-accent-line bg-accent-soft/40 px-4 py-3.5">
              <div aria-hidden="true" className="absolute top-0 left-0 h-full w-[2px] bg-accent" />
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <div className="micro-label text-accent">分成后交易净收益</div>
                <span className="rounded border border-line bg-surface-1/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-ink-3">
                  分成影响 {signedMoney(splitImpact)}
                </span>
              </div>
              <div
                className={cn(
                  'mt-2 font-mono text-[26px] leading-none tracking-tight tabular-nums sm:text-[30px] xl:text-[33px]',
                  toneTextClass(after),
                )}
              >
                {signedMoney(after)}
              </div>
              <div className="mt-2 text-[11px] leading-snug text-ink-3">
                每账户每日按当日比例折算后汇总
              </div>
            </div>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-2/40 px-3.5 py-2.5">
              <div>
                <div className="text-xs text-ink-2">分成前净收益</div>
                <div className="mt-0.5 text-[10px] text-ink-3">扣除成本后</div>
              </div>
              <div
                className={cn(
                  'shrink-0 font-mono text-[13.5px] tabular-nums',
                  toneTextClass(summary.preSplitNetCents),
                )}
              >
                {signedMoney(summary.preSplitNetCents)}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-2/40 px-3.5 py-2.5">
              <div>
                <div className="text-xs text-ink-2">分成后净收益</div>
                <div className="mt-0.5 text-[10px] text-ink-3">扣除成本后</div>
              </div>
              <div
                className={cn(
                  'shrink-0 font-mono text-[13.5px] tabular-nums',
                  toneTextClass(summary.afterSplitNetCents),
                )}
              >
                {signedMoney(summary.afterSplitNetCents)}
              </div>
            </div>
          </div>

          {summary.tradingDays === 0 && (
            <p className="mt-3 rounded-md border border-line bg-surface-2/40 px-3.5 py-2.5 text-xs text-ink-3">
              当前区间暂无交易盈亏记录；导入 Tradovate 或记录手工收益后会在这里体现。
            </p>
          )}
        </div>

        <div className="min-w-0 xl:col-span-5">
          <div className="rounded-lg border border-line bg-surface-2/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="micro-label">盈亏构成</div>
              <span className="text-[10px] text-ink-3">四项相加 = 分成前</span>
            </div>

            <dl className="mt-2.5 divide-y divide-line-subtle">
              {breakdown.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-xs text-ink-2">{row.label}</dt>
                  <dd
                    className={cn(
                      'font-mono text-xs tabular-nums',
                      toneTextClass(row.value, 'text-ink-2'),
                    )}
                  >
                    {row.value === 0 ? formatMoney(0) : signedMoney(row.value)}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="mt-1 flex items-center justify-between gap-3 border-t border-line pt-3">
              <div className="text-xs font-medium text-ink">分成前交易净盈亏</div>
              <div className={cn('font-mono text-sm font-medium tabular-nums', toneTextClass(pre))}>
                {signedMoney(pre)}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3.5">
              <div>
                <div className="micro-label">交易天数</div>
                <div className="mt-1 font-mono text-[17px] leading-none tabular-nums text-ink">
                  {summary.tradingDays}
                  <span className="ml-1 font-sans text-[11px] text-ink-3">天</span>
                </div>
              </div>
              <div>
                <div className="micro-label">盈利天数</div>
                <div className="mt-1 font-mono text-[17px] leading-none tabular-nums text-profit">
                  {summary.profitableDays}
                  <span className="ml-1 font-sans text-[11px] text-ink-3">天</span>
                </div>
              </div>
              <div>
                <div className="micro-label">亏损天数</div>
                <div className="mt-1 font-mono text-[17px] leading-none tabular-nums text-loss">
                  {summary.lossDays}
                  <span className="ml-1 font-sans text-[11px] text-ink-3">天</span>
                </div>
              </div>
            </div>
          </div>

          {summary.hasEstimatedDays && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-warning-line bg-warning-soft px-3 py-2 text-[11px] leading-snug text-warning">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                含估算日：未覆盖 Cash History 的日期暂用 Performance 成交估算；导入流水后会自动以流水为准。
              </span>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}
