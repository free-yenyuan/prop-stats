import { useMemo } from 'react';
import { useDisplayCurrency } from '@/lib/currency';
import { cn, formatMoney, formatRoi, roiPercent } from '@/lib/format';
import type { FirmBreakdown } from '@/lib/types';
import { signedMoney, sortFirmsByCashNet, toneTextClass } from './dashboard-utils';

export interface FirmsBreakdownProps {
  firms: FirmBreakdown[];
  className?: string;
}

function roiToneClass(cashNet: number, totalCosts: number): string {
  const pct = roiPercent(cashNet, totalCosts);
  if (pct === null || pct === 0) return 'text-ink-2';
  return pct > 0 ? 'text-profit' : 'text-loss';
}

/**
 * Compact multi-firm summary strip for the merged accounts panel.
 * Neutral ink marker, right-aligned value column and consistent
 * “分成前 → 分成后” grammar; ROI is text-only (no bars).
 */
export function FirmsBreakdown({ firms, className }: FirmsBreakdownProps) {
  useDisplayCurrency();
  const sorted = useMemo(() => sortFirmsByCashNet(firms), [firms]);

  if (sorted.length === 0) return null;

  return (
    <div className={cn('border-b border-line bg-surface-2/25 px-4 py-3 sm:px-5', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="micro-label">机构摘要 · {sorted.length} 家</div>
        <span className="text-[11px] text-ink-3">按已落袋净收益降序</span>
      </div>

      <div className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {sorted.map((firm) => {
          const roi = formatRoi(firm.cashNetCents, firm.totalCostsCents);
          const roiClass = roiToneClass(firm.cashNetCents, firm.totalCostsCents);
          return (
            <div
              key={firm.firmId}
              role="group"
              className="min-w-0"
              aria-label={`${firm.name}，${firm.accountCount} 个账号，已落袋净收益 ${signedMoney(firm.cashNetCents)}，成本 ${formatMoney(firm.totalCostsCents)}，ROI ${roi}，分成前 ${signedMoney(firm.preSplitPnlCents)} → 分成后 ${signedMoney(firm.afterSplitPnlCents)}`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-[2px] bg-ink-3"
                  aria-hidden="true"
                />
                <span className="truncate text-[12px] leading-snug font-medium text-ink" title={firm.name}>
                  {firm.name}
                </span>
                <span className="shrink-0 text-[11px] leading-snug text-ink-3">
                  · {firm.accountCount} 账号
                </span>
              </div>

              <dl className="mt-1 space-y-0.5 text-[11px] leading-snug">
                <div className="flex items-baseline justify-between gap-x-3">
                  <dt className="text-ink-3">已落袋净收益</dt>
                  <dd
                    className={cn(
                      'text-right font-mono font-medium whitespace-nowrap tabular-nums',
                      toneTextClass(firm.cashNetCents),
                    )}
                  >
                    {signedMoney(firm.cashNetCents)}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-x-3">
                  <dt className="text-ink-3">成本</dt>
                  <dd className="text-right font-mono whitespace-nowrap text-ink-2 tabular-nums">
                    {formatMoney(firm.totalCostsCents)}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-x-3">
                  <dt className="text-ink-3">ROI</dt>
                  <dd className={cn('text-right font-mono font-medium whitespace-nowrap tabular-nums', roiClass)}>
                    {roi}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-x-3">
                  <dt className="whitespace-nowrap text-ink-3">分成前 → 分成后</dt>
                  <dd className="flex flex-wrap items-baseline justify-end gap-x-1.5 gap-y-0.5 text-right font-mono tabular-nums">
                    <span className={cn('whitespace-nowrap', toneTextClass(firm.preSplitPnlCents))}>
                      {signedMoney(firm.preSplitPnlCents)}
                    </span>
                    <span className="text-ink-3" aria-hidden="true">
                      →
                    </span>
                    <span
                      className={cn(
                        'font-medium whitespace-nowrap',
                        toneTextClass(firm.afterSplitPnlCents),
                      )}
                    >
                      {signedMoney(firm.afterSplitPnlCents)}
                    </span>
                  </dd>
                </div>
              </dl>
            </div>
          );
        })}
      </div>
    </div>
  );
}
