import { useMemo } from 'react';
import { ArrowRight, Building2 } from 'lucide-react';
import { EmptyState, Panel } from '@/components/ui';
import { useDisplayCurrency } from '@/lib/currency';
import { cn, firmAccent, formatMoney } from '@/lib/format';
import type { FirmBreakdown } from '@/lib/types';
import { ActionLink } from './parts';
import {
  signedMoney,
  sortFirmsByCashNet,
  toneTextClass,
} from './dashboard-utils';

export interface FirmsBreakdownProps {
  firms: FirmBreakdown[];
}

interface FirmBar {
  label: string;
  valueLabel: string;
  pct: number;
  color: string;
  ariaLabel: string;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

/**
 * Pick a meaningful bar per firm:
 * 1. Actual payout share only when this firm has paid payouts;
 * 2. Otherwise payback progress when costs exist;
 * 3. Otherwise share of positive after-split trading P&L;
 * 4. Omit the bar when none apply.
 */
function buildFirmBar(
  firm: FirmBreakdown,
  totalPaidOut: number,
  totalPositiveAfter: number,
): FirmBar | null {
  if (firm.paidOutCents > 0 && totalPaidOut > 0) {
    const pct = clampPct((firm.paidOutCents / totalPaidOut) * 100);
    return {
      label: '到账出金占比',
      valueLabel: `${pct.toFixed(1)}%`,
      pct,
      color: 'var(--profit)',
      ariaLabel: `${firm.name} 到账出金占全部机构 ${pct.toFixed(1)}%`,
    };
  }

  if (firm.totalCostsCents > 0) {
    const rawPct = (firm.paidOutCents / firm.totalCostsCents) * 100;
    const complete = rawPct >= 100;
    const pct = clampPct(rawPct);
    return {
      label: complete ? '回本进度 · 已回本' : '回本进度',
      valueLabel: complete ? '已回本' : `${Math.floor(pct)}%`,
      pct,
      color: complete ? 'var(--profit)' : 'var(--accent)',
      ariaLabel: complete
        ? `${firm.name} 已回本，到账出金覆盖全部成本`
        : `${firm.name} 回本进度 ${Math.floor(pct)}%，还差 ${formatMoney(Math.max(0, firm.totalCostsCents - firm.paidOutCents))} 回本`,
    };
  }

  if (firm.afterSplitPnlCents > 0 && totalPositiveAfter > 0) {
    const pct = clampPct((firm.afterSplitPnlCents / totalPositiveAfter) * 100);
    return {
      label: '分成后正收益占比',
      valueLabel: `${pct.toFixed(1)}%`,
      pct,
      color: 'var(--profit)',
      ariaLabel: `${firm.name} 分成后正收益占全部机构 ${pct.toFixed(1)}%`,
    };
  }

  return null;
}

export function FirmsBreakdown({ firms }: FirmsBreakdownProps) {
  useDisplayCurrency();
  const sorted = useMemo(() => sortFirmsByCashNet(firms), [firms]);
  const totalPaidOut = useMemo(
    () => sorted.reduce((sum, firm) => sum + Math.max(0, firm.paidOutCents), 0),
    [sorted],
  );
  const totalPositiveAfter = useMemo(
    () => sorted.reduce((sum, firm) => sum + Math.max(0, firm.afterSplitPnlCents), 0),
    [sorted],
  );

  return (
    <Panel
      padding="md"
      className="min-w-0 xl:col-span-4"
      title="机构表现"
      subtitle="同一日期区间口径 · 按已落袋净收益降序"
      actions={
        <ActionLink
          to="/accounts"
          variant="ghost"
          size="sm"
          trailingIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          账号列表
        </ActionLink>
      }
    >
      {sorted.length === 0 ? (
        <EmptyState
          compact
          icon={<Building2 className="h-4 w-4" aria-hidden="true" />}
          title="还没有机构数据"
          description="在设置中新建机构后，这里会按机构汇总成本、出金与交易表现。"
          action={<ActionLink to="/settings?new=firm" variant="secondary" size="sm">新建机构</ActionLink>}
        />
      ) : (
        <div className="space-y-3">
          {sorted.map((firm) => {
            const accent = firmAccent(firm.firmId);
            const bar = buildFirmBar(firm, totalPaidOut, totalPositiveAfter);

            return (
              <article
                key={firm.firmId}
                className="rounded-lg border border-line bg-surface-2/35 p-4 transition-colors hover:border-line-strong"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: accent }}
                        aria-hidden="true"
                      />
                      <h3 className="truncate text-[13px] font-semibold text-ink" title={firm.name}>
                        {firm.name}
                      </h3>
                    </div>
                    <div className="mt-1 text-[11px] text-ink-3">
                      {firm.accountCount} 个账号 · {firm.activeAccountCount} 个活跃
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="micro-label">已落袋净收益</div>
                    <div
                      className={cn(
                        'mt-0.5 font-mono text-[16px] font-medium leading-tight whitespace-nowrap tabular-nums',
                        toneTextClass(firm.cashNetCents),
                      )}
                    >
                      {signedMoney(firm.cashNetCents)}
                    </div>
                  </div>
                </div>

                {bar && (
                  <div className="mt-3">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-3">
                      <span>{bar.label}</span>
                      <span className="font-mono tabular-nums text-ink-2">{bar.valueLabel}</span>
                    </div>
                    <div
                      className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3"
                      role="img"
                      aria-label={bar.ariaLabel}
                    >
                      <div
                        className="h-full rounded-full transition-[width] duration-500 ease-out"
                        style={{ width: `${bar.pct}%`, backgroundColor: bar.color }}
                      />
                    </div>
                  </div>
                )}

                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line-subtle pt-3 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-ink-3">成本</dt>
                    <dd className="font-mono tabular-nums text-ink-2">
                      {formatMoney(firm.totalCostsCents)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-ink-3">到账出金</dt>
                    <dd className="font-mono tabular-nums text-ink-2">
                      {formatMoney(firm.paidOutCents)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-ink-3">分成前</dt>
                    <dd className={cn('font-mono tabular-nums', toneTextClass(firm.preSplitPnlCents))}>
                      {signedMoney(firm.preSplitPnlCents)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-ink-3">分成后</dt>
                    <dd className={cn('font-mono tabular-nums', toneTextClass(firm.afterSplitPnlCents))}>
                      {signedMoney(firm.afterSplitPnlCents)}
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
