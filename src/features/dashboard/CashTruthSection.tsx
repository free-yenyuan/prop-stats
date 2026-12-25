import { AlertTriangle } from 'lucide-react';
import { Badge, InfoHint, Panel } from '@/components/ui';
import { useDisplayCurrency } from '@/lib/currency';
import { cn, formatMoney, formatRoi, roiPercent } from '@/lib/format';
import type { MetricSummary } from '@/lib/types';
import { COCKPIT_RULE_HINT } from './parts';
import { signedMoney, toneTextClass } from './dashboard-utils';

export interface CashTruthSectionProps {
  summary: MetricSummary;
  rangeFrom?: string | null;
  rangeTo?: string | null;
}

function roiToneClass(cashNet: number, totalCosts: number): string {
  const pct = roiPercent(cashNet, totalCosts);
  if (pct === null || pct === 0) return 'text-ink-2';
  return pct > 0 ? 'text-profit' : 'text-loss';
}

function roiCaption(cashNet: number, totalCosts: number): string {
  if (totalCosts > 0) {
    return `净收益 ${signedMoney(cashNet)} ÷ 成本 ${formatMoney(totalCosts)}`;
  }
  if (totalCosts === 0) return '暂无成本投入，无法计算 ROI';
  return '成本为非正数，无法计算 ROI';
}

export function CashTruthSection({ summary }: CashTruthSectionProps) {
  const currency = useDisplayCurrency();
  const cashNet = summary.cashNetCents;
  const paidOut = summary.paidOutCents;
  const totalCosts = summary.totalCostsCents;
  const pendingOut = summary.pendingOutCents;
  const pre = summary.preSplitPnlCents;
  const after = summary.afterSplitPnlCents;
  const splitImpact = after - pre;
  const otherAdjust = summary.adjustmentCents + summary.otherCents;
  const cashTone = cashNet > 0 ? 'profit' : cashNet < 0 ? 'loss' : 'neutral';
  const cashLabel = cashNet > 0 ? '净流入' : cashNet < 0 ? '净流出' : '持平';

  const roi = formatRoi(cashNet, totalCosts);
  const roiClass = roiToneClass(cashNet, totalCosts);

  const components = [
    { label: '平仓盈亏', value: summary.grossTradePnlCents },
    { label: '佣金', value: summary.commissionCents },
    { label: '其他调整', value: otherAdjust },
    { label: '手工收益', value: summary.manualPnlCents },
  ];

  const hasZeroCashRecords = paidOut === 0 && totalCosts === 0;
  const gaugeTotal = Math.max(1, Math.max(0, totalCosts) + Math.max(0, paidOut) + Math.max(0, pendingOut));
  const costPct = Math.max(0, totalCosts) > 0 ? Math.max(4, (Math.max(0, totalCosts) / gaugeTotal) * 100) : 0;
  const paidPct = Math.max(0, paidOut) > 0 ? Math.max(4, (Math.max(0, paidOut) / gaugeTotal) * 100) : 0;
  const pendPct = Math.max(0, pendingOut) > 0 ? Math.max(4, (Math.max(0, pendingOut) / gaugeTotal) * 100) : 0;

  return (
    <section aria-label="对账单：现金与交易业绩">
      <Panel padding="none" className="relative overflow-hidden">
        <div className="grid lg:grid-cols-12">
          {/* LEFT — Obsidian Chronometer Cash Vault */}
          <div className="flex min-w-0 flex-col p-4 sm:p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-3">
              <div className="micro-label text-ink-3">REALIZED CASH TRUTH · 已落袋净收益</div>
              <Badge tone={cashTone} dot size="sm">
                {cashLabel}
              </Badge>
            </div>

            <div className="mt-3.5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <div
                    data-testid="cash-net"
                    className={cn(
                      'font-mono text-[44px] leading-[0.98] font-light tracking-[-0.04em] tabular-nums sm:text-[56px] xl:text-[64px]',
                      toneTextClass(cashNet, 'text-ink'),
                    )}
                  >
                    {signedMoney(cashNet)}
                  </div>
                  <span className="font-mono text-[11px] tracking-[0.08em] text-ink-3">
                    {currency.code}
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11.5px] tabular-nums text-ink-2">
                  <span>
                    <span className="font-sans text-ink-3">实收</span> {formatMoney(paidOut)}
                  </span>
                  <span className="text-ink-4" aria-hidden="true">−</span>
                  <span>
                    <span className="font-sans text-ink-3">成本</span> {formatMoney(totalCosts)}
                  </span>
                  <span className="text-ink-4" aria-hidden="true">=</span>
                  <span className={cn('font-medium', toneTextClass(cashNet))}>
                    {signedMoney(cashNet)}
                  </span>
                </div>
              </div>

              <div className="min-w-[144px] border-l border-line pb-0.5 pl-4 sm:pl-5">
                <div className="flex items-center gap-1.5">
                  <div className="micro-label">现金 ROI</div>
                  <InfoHint content={COCKPIT_RULE_HINT} label="查看现金 ROI 与口径说明" />
                </div>
                <div
                  data-testid="cash-roi"
                  className={cn(
                    'mt-1.5 font-mono text-[24px] leading-none font-light tracking-[-0.03em] tabular-nums sm:text-[28px]',
                    roiClass,
                  )}
                >
                  {roi}
                </div>
                <div className="mt-1.5 text-[11px] leading-snug text-ink-3 text-pretty">
                  {roiCaption(cashNet, totalCosts)}
                </div>
              </div>
            </div>

            {hasZeroCashRecords && (
              <p className="mt-3 max-w-2xl text-xs leading-relaxed text-ink-3">
                尚未登记出金与成本，已落袋暂为{' '}
                <span className="font-mono tabular-nums">{formatMoney(0)}</span>
                {summary.afterSplitPnlCents !== 0
                  ? '；交易业绩（分成后）不等于现金。'
                  : '；登记到账出金或成本后自动更新。'}
              </p>
            )}

            {/* 6px Calibrated Cashflow Gauge */}
            <div className="mt-auto pt-5">
              <div
                aria-hidden="true"
                className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-[2px] bg-canvas"
              >
                {costPct > 0 && (
                  <div className="h-full bg-loss/85" style={{ width: `${costPct}%` }} />
                )}
                {paidPct > 0 && (
                  <div className="h-full bg-profit/90" style={{ width: `${paidPct}%` }} />
                )}
                {pendPct > 0 && (
                  <div className="h-full bg-warning/90" style={{ width: `${pendPct}%` }} />
                )}
                {costPct === 0 && paidPct === 0 && pendPct === 0 && (
                  <div className="h-full w-full bg-line" />
                )}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] whitespace-nowrap text-ink-3">
                    <span className="h-1.5 w-1.5 rounded-full bg-loss" aria-hidden="true" />
                    已支付成本
                  </div>
                  <div className="mt-1 font-mono text-[14px] leading-none font-medium whitespace-nowrap tabular-nums text-ink sm:text-[16px]">
                    {formatMoney(totalCosts)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] whitespace-nowrap text-ink-3">
                    <span className="h-1.5 w-1.5 rounded-full bg-profit" aria-hidden="true" />
                    实际到账出金
                  </div>
                  <div
                    className={cn(
                      'mt-1 font-mono text-[14px] leading-none font-medium whitespace-nowrap tabular-nums sm:text-[16px]',
                      paidOut > 0 ? 'text-profit' : 'text-ink-2',
                    )}
                  >
                    {signedMoney(paidOut)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] whitespace-nowrap text-ink-3">
                    <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
                    在途出金
                  </div>
                  <div
                    className={cn(
                      'mt-1 font-mono text-[14px] leading-none font-medium whitespace-nowrap tabular-nums sm:text-[16px]',
                      pendingOut > 0 ? 'text-warning' : 'text-ink-2',
                    )}
                  >
                    {formatMoney(pendingOut)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT — Calibrated Trading P&L Ladder (Zero nested box) */}
          <div className="flex min-w-0 flex-col border-t border-line bg-canvas/45 p-4 sm:p-5 lg:col-span-5 lg:border-t-0 lg:border-l">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <div className="micro-label">TRADING P&L · 按日折算业绩</div>
              <div className="flex items-center gap-2">
                {summary.hasEstimatedDays && (
                  <span
                    data-testid="estimated-badge"
                    title="含估算日：未覆盖 Cash History 的日期使用 Performance 成交估算；实际到账与现金不受估算影响"
                  >
                    <Badge
                      tone="warning"
                      size="sm"
                      icon={<AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                    >
                      含估算日
                    </Badge>
                  </span>
                )}
                <span
                  className="font-mono text-[11px] text-ink-3 tabular-nums"
                  aria-label={`交易天数 ${summary.tradingDays}，盈利天数 ${summary.profitableDays}，亏损天数 ${summary.lossDays}`}
                >
                  {summary.tradingDays} 交易日 · <span className="text-profit">{summary.profitableDays} 盈</span> /{' '}
                  <span className="text-loss">{summary.lossDays} 亏</span>
                </span>
              </div>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-x-5">
              {components.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2 border-b border-line-subtle py-2"
                >
                  <dt className="text-xs text-ink-3">{row.label}</dt>
                  <dd
                    className={cn(
                      'font-mono text-xs tabular-nums',
                      row.value === 0 ? 'text-ink-3' : toneTextClass(row.value, 'text-ink-3'),
                    )}
                  >
                    {row.value === 0 ? formatMoney(0) : signedMoney(row.value)}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="mt-3 flex items-baseline justify-between gap-3">
              <div>
                <div className="text-[11px] text-ink-3">分成前交易净盈亏</div>
                <div className={cn('mt-0.5 font-mono text-[16px] font-medium tabular-nums', toneTextClass(pre))}>
                  {signedMoney(pre)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-ink-3">按日分成影响</div>
                <div className={cn('mt-0.5 font-mono text-[13px] tabular-nums', toneTextClass(splitImpact, 'text-ink-3'))}>
                  {splitImpact === 0 ? formatMoney(0) : signedMoney(splitImpact)}
                </div>
              </div>
            </div>

            <div className="mt-auto border-t border-line pt-3.5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="text-[11px] font-medium text-ink-2">分成后交易净收益</div>
                  <div
                    className={cn(
                      'mt-1 font-mono text-[28px] leading-none font-light tracking-[-0.03em] tabular-nums sm:text-[32px]',
                      toneTextClass(after),
                    )}
                  >
                    {signedMoney(after)}
                  </div>
                </div>
                {totalCosts > 0 && (
                  <div className="text-right text-[11px] leading-relaxed text-ink-3">
                    <div>
                      扣成本（前）
                      <span className={cn('ml-1.5 font-mono tabular-nums', toneTextClass(summary.preSplitNetCents))}>
                        {signedMoney(summary.preSplitNetCents)}
                      </span>
                    </div>
                    <div>
                      扣成本（后）
                      <span className={cn('ml-1.5 font-mono tabular-nums', toneTextClass(summary.afterSplitNetCents))}>
                        {signedMoney(summary.afterSplitNetCents)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </Panel>
    </section>
  );
}
