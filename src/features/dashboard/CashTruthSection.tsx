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

  return (
    <section aria-label="对账单：现金与交易业绩">
      <Panel padding="none" className="relative overflow-hidden">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-line" />
        <div aria-hidden="true" className="absolute top-0 left-0 h-px w-24 bg-accent" />

        <div className="grid lg:grid-cols-12">
          {/* LEFT — cash truth + ROI */}
          <div className="flex min-w-0 flex-col p-5 sm:p-6 lg:col-span-7">
            <div className="flex items-center justify-between gap-3">
              <div className="micro-label text-accent">CASH TRUTH · 已落袋现金</div>
              <Badge tone={cashTone} dot size="sm">
                {cashLabel}
              </Badge>
            </div>

            <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-3.5 sm:gap-x-6">
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-ink-2">已落袋净收益</div>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <div
                    data-testid="cash-net"
                    className={cn(
                      'font-mono text-[42px] leading-[1.02] font-medium tracking-[-0.03em] tabular-nums sm:text-[52px] xl:text-[60px]',
                      toneTextClass(cashNet, 'text-ink'),
                    )}
                  >
                    {signedMoney(cashNet)}
                  </div>
                  <span className="font-mono text-[11px] tracking-wide text-ink-3">
                    {currency.code}
                  </span>
                </div>
              </div>

              <div className="min-w-[150px] border-l border-line pb-0.5 pl-4 sm:pl-5">
                <div className="flex items-center gap-1.5">
                  <div className="micro-label">ROI · 现金回报率</div>
                  <InfoHint content={COCKPIT_RULE_HINT} label="查看现金 ROI 与口径说明" />
                </div>
                <div
                  data-testid="cash-roi"
                  className={cn(
                    'mt-1 font-mono text-[24px] leading-none font-medium tracking-tight tabular-nums sm:text-[28px]',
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

            {hasZeroCashRecords ? (
              <p className="mt-2.5 max-w-2xl text-xs leading-relaxed text-ink-2 text-balance">
                尚未登记出金与成本，已落袋暂为{' '}
                <span className="font-mono tabular-nums">{formatMoney(0)}</span>
                {summary.afterSplitPnlCents !== 0
                  ? '；交易业绩（分成后）不等于现金。'
                  : '；登记到账出金或成本后自动更新。'}
              </p>
            ) : (
              <p className="mt-2.5 text-xs leading-relaxed text-ink-3 text-pretty">
                实际到账净额减去已支付成本，不再乘分成。
              </p>
            )}

            {/* Cash reconciliation equation */}
            <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-y border-line py-2 font-mono text-[11.5px] leading-snug tabular-nums text-ink-2">
              <span>
                <span className="font-sans text-ink-3">实际到账</span> {formatMoney(paidOut)}
              </span>
              <span className="text-ink-3" aria-hidden="true">
                −
              </span>
              <span>
                <span className="font-sans text-ink-3">已支付成本</span> {formatMoney(totalCosts)}
              </span>
              <span className="text-ink-3" aria-hidden="true">
                =
              </span>
              <span className={cn('font-medium', toneTextClass(cashNet))}>
                <span className="font-sans text-ink-3">已落袋</span> {signedMoney(cashNet)}
              </span>
            </div>

            {/* Compact cash metrics */}
            <div className="mt-auto grid grid-cols-3 divide-x divide-line pt-3.5">
              <div className="min-w-0 pr-2.5 sm:pr-4">
                <div className="text-[11px] whitespace-nowrap text-ink-3">实际到账出金</div>
                <div
                  className={cn(
                    'mt-1 font-mono text-[13px] leading-none font-medium whitespace-nowrap tabular-nums min-[420px]:text-[15px] sm:text-[18px]',
                    paidOut > 0 ? 'text-profit' : 'text-ink-2',
                  )}
                >
                  {signedMoney(paidOut)}
                </div>
                <div className="mt-1 text-[11px] text-ink-3">实际净额</div>
              </div>
              <div className="min-w-0 px-2.5 sm:px-4">
                <div className="text-[11px] whitespace-nowrap text-ink-3">已支付成本</div>
                <div className="mt-1 font-mono text-[13px] leading-none font-medium whitespace-nowrap tabular-nums text-ink min-[420px]:text-[15px] sm:text-[18px]">
                  {formatMoney(totalCosts)}
                </div>
                <div className="mt-1 text-[11px] text-ink-3">100% 计入</div>
              </div>
              <div className="min-w-0 pl-2.5 sm:pl-4">
                <div className="text-[11px] whitespace-nowrap text-ink-3">在途出金</div>
                <div
                  className={cn(
                    'mt-1 font-mono text-[13px] leading-none font-medium whitespace-nowrap tabular-nums min-[420px]:text-[15px] sm:text-[18px]',
                    pendingOut > 0 ? 'text-warning' : 'text-ink-2',
                  )}
                >
                  {formatMoney(pendingOut)}
                </div>
                <div className="mt-1 text-[11px] text-ink-3">待处理 · 未计现金</div>
              </div>
            </div>
          </div>

          {/* RIGHT — trading P&L ladder */}
          <div className="flex min-w-0 flex-col border-t border-line p-5 sm:p-6 lg:col-span-5 lg:border-t-0 lg:border-l">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <div className="micro-label">TRADING P&L · 交易业绩 · 按日折算</div>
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
            </div>

            <dl className="mt-2.5">
              {components.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 border-b border-line-subtle py-1.5 last:border-b-0"
                >
                  <dt className="text-xs text-ink-2">{row.label}</dt>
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

            <div className="mt-1 flex items-center justify-between gap-3 border-t border-line pt-2">
              <div className="text-xs font-medium text-ink-2">分成前交易净盈亏</div>
              <div className={cn('font-mono text-[14px] font-medium tabular-nums', toneTextClass(pre))}>
                {signedMoney(pre)}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 py-1.5 text-[11px] text-ink-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="font-mono text-accent" aria-hidden="true">
                  ×
                </span>
                按每日分成比例折算
              </span>
              <span className={cn('font-mono tabular-nums', toneTextClass(splitImpact, 'text-ink-3'))}>
                分成影响 {splitImpact === 0 ? formatMoney(0) : signedMoney(splitImpact)}
              </span>
            </div>

            <div className="rounded-md border border-accent-line bg-accent-soft/50 px-3 py-2.5">
              <div className="text-[11px] font-medium text-accent">分成后交易净收益</div>
              <div
                className={cn(
                  'mt-1 font-mono text-[23px] leading-none font-medium tracking-tight tabular-nums sm:text-[25px]',
                  toneTextClass(after),
                )}
              >
                {signedMoney(after)}
              </div>
            </div>

            <div className="mt-auto pt-3">
              <div className="border-t border-line pt-2.5">
                {totalCosts > 0 && (
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-ink-3">
                    <span className="whitespace-nowrap">
                      分成前净收益（扣成本）
                      <span
                        className={cn(
                          'ml-1.5 font-mono text-[11.5px] tabular-nums',
                          toneTextClass(summary.preSplitNetCents),
                        )}
                      >
                        {signedMoney(summary.preSplitNetCents)}
                      </span>
                    </span>
                    <span className="whitespace-nowrap">
                      分成后净收益（扣成本）
                      <span
                        className={cn(
                          'ml-1.5 font-mono text-[11.5px] tabular-nums',
                          toneTextClass(summary.afterSplitNetCents),
                        )}
                      >
                        {signedMoney(summary.afterSplitNetCents)}
                      </span>
                    </span>
                  </div>
                )}
                <div
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-3"
                  aria-label={`交易天数 ${summary.tradingDays}，盈利天数 ${summary.profitableDays}，亏损天数 ${summary.lossDays}`}
                >
                  <span>
                    <span className="font-mono text-ink-2 tabular-nums">{summary.tradingDays}</span> 交易日
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <span className="font-mono text-profit tabular-nums">{summary.profitableDays}</span> 盈
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <span className="font-mono text-loss tabular-nums">{summary.lossDays}</span> 亏
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Panel>
    </section>
  );
}
