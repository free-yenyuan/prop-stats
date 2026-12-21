import { useId, useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { Badge, EmptyState, Panel, type BadgeTone } from '@/components/ui';
import { useDisplayCurrency } from '@/lib/currency';
import { cn, formatDateCN, formatDateShort, formatMoney } from '@/lib/format';
import type { DailyPnlRow } from '@/lib/types';
import {
  computeChartYAxis,
  dailyFeeParts,
  formatAxisMoney,
  signedMoney,
  toneTextClass,
} from './dashboard-utils';

const SOURCE_BADGES: Array<{
  key: 'ledger' | 'manual' | 'trades';
  label: string;
  tone: BadgeTone;
}> = [
  { key: 'ledger', label: '流水', tone: 'info' },
  { key: 'manual', label: '手工', tone: 'neutral' },
  { key: 'trades', label: '估算', tone: 'warning' },
];

const PLOT_HEIGHT = 184;
const TOOLTIP_RESERVE = 84;

function SourceBadges({ row }: { row: DailyPnlRow }) {
  const visible = SOURCE_BADGES.filter((item) => {
    if (item.key === 'trades') return row.isEstimated || row.sources.includes('trades');
    return row.sources.includes(item.key);
  });

  if (visible.length === 0) {
    return <span className="text-ink-3">—</span>;
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      {visible.map((item) => (
        <Badge key={item.key} tone={item.tone} size="sm">
          {item.label}
        </Badge>
      ))}
    </div>
  );
}

function DailyPnlBars({ rows }: { rows: DailyPnlRow[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const tooltipId = useId();

  const values = rows.map((row) => row.preSplitCents);
  const axis = computeChartYAxis(values);
  const axisSpan = axis.max - axis.min;
  const zeroPct = axisSpan > 0 ? ((axis.max - 0) / axisSpan) * 100 : 50;

  const activeRow = activeIndex != null && activeIndex < rows.length ? rows[activeIndex] : null;

  let bestRow: DailyPnlRow | null = null;
  let worstRow: DailyPnlRow | null = null;
  for (const row of rows) {
    if (row.preSplitCents > 0 && (!bestRow || row.preSplitCents > bestRow.preSplitCents)) {
      bestRow = row;
    }
    if (row.preSplitCents < 0 && (!worstRow || row.preSplitCents < worstRow.preSplitCents)) {
      worstRow = row;
    }
  }

  const axisIndices = rows.length <= 1
    ? [0]
    : Array.from(new Set([0, Math.floor((rows.length - 1) / 2), rows.length - 1])).sort((a, b) => a - b);

  return (
    <div className="mt-3" data-testid="daily-pnl-chart">
      <div className="relative" style={{ paddingTop: TOOLTIP_RESERVE }}>
        <div className="flex">
          {/* Y axis ticks */}
          <div
            className="relative w-14 shrink-0"
            style={{ height: PLOT_HEIGHT }}
            aria-hidden="true"
          >
            {axis.ticks.map((tick) => {
              const topPct = axisSpan > 0 ? ((axis.max - tick) / axisSpan) * 100 : 50;
              const isZero = tick === 0;
              return (
                <span
                  key={tick}
                  data-testid="daily-axis-tick"
                  data-axis-zero={isZero ? 'true' : undefined}
                  className={cn(
                    'absolute right-2 -translate-y-1/2 font-mono text-[11px] tabular-nums',
                    isZero ? 'text-ink-2' : 'text-ink-3',
                  )}
                  style={{ top: `${topPct}%` }}
                >
                  {formatAxisMoney(tick)}
                </span>
              );
            })}
          </div>

          {/* Plot */}
          <div className="relative min-w-0 flex-1" style={{ height: PLOT_HEIGHT }}>
            {activeRow && activeIndex != null && (
              <div
                id={tooltipId}
                role="tooltip"
                className="pointer-events-none absolute z-10 w-[190px] -translate-x-1/2 rounded-md border border-line-strong bg-surface-3 px-3 py-2 shadow-lg"
                style={{
                  top: -TOOLTIP_RESERVE,
                  left: `clamp(98px, ${((activeIndex + 0.5) / rows.length) * 100}%, calc(100% - 98px))`,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-ink-2">
                    {formatDateCN(activeRow.date)}
                  </span>
                  {activeRow.isEstimated && (
                    <Badge tone="warning" size="sm">
                      估算
                    </Badge>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[11px] text-ink-3">分成前</div>
                    <div
                      className={cn(
                        'mt-0.5 font-mono text-xs tabular-nums',
                        toneTextClass(activeRow.preSplitCents),
                      )}
                    >
                      {signedMoney(activeRow.preSplitCents)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-ink-3">分成后</div>
                    <div
                      className={cn(
                        'mt-0.5 font-mono text-xs tabular-nums',
                        toneTextClass(activeRow.afterSplitCents),
                      )}
                    >
                      {signedMoney(activeRow.afterSplitCents)}
                    </div>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-3">
                  <span>当日费用</span>
                  <span className="font-mono tabular-nums text-ink-2">
                    {dailyFeeParts(activeRow).totalCents === 0
                      ? formatMoney(0)
                      : signedMoney(dailyFeeParts(activeRow).totalCents)}
                  </span>
                </div>
              </div>
            )}

            {/* Grid + zero baseline */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              {axis.ticks.map((tick) => {
                const topPct = axisSpan > 0 ? ((axis.max - tick) / axisSpan) * 100 : 50;
                const isZero = tick === 0;
                return (
                  <div
                    key={tick}
                    className="absolute inset-x-0 h-px"
                    style={{
                      top: `${topPct}%`,
                      backgroundColor: isZero
                        ? 'rgba(255,255,255,0.18)'
                        : 'rgba(255,255,255,0.06)',
                    }}
                  />
                );
              })}
            </div>

            {/* Bars */}
            <div
              className="relative flex h-full items-stretch"
              role="group"
              aria-label="每日盈亏柱状图，柱高为分成前盈亏，含零基线与刻度；悬停或聚焦柱子查看当天分成前与分成后金额"
            >
              {rows.map((row, index) => {
                const isZero = row.preSplitCents === 0;
                const topPct =
                  row.preSplitCents >= 0
                    ? ((axis.max - row.preSplitCents) / axisSpan) * 100
                    : zeroPct;
                const heightPct = (Math.abs(row.preSplitCents) / axisSpan) * 100;
                const barStyle = isZero
                  ? { top: `calc(${zeroPct}% - 1px)`, height: '2px' }
                  : { top: `${topPct}%`, height: `max(2px, ${heightPct}%)` };
                const isActive = activeIndex === index;
                const label = `${formatDateCN(row.date)}，分成前 ${signedMoney(row.preSplitCents)}，分成后 ${signedMoney(row.afterSplitCents)}${row.isEstimated ? '，含估算' : ''}`;

                return (
                  <button
                    key={row.date}
                    type="button"
                    aria-label={label}
                    aria-describedby={isActive && activeRow ? tooltipId : undefined}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseLeave={() => setActiveIndex((prev) => (prev === index ? null : prev))}
                    onFocus={() => setActiveIndex(index)}
                    onBlur={() => setActiveIndex((prev) => (prev === index ? null : prev))}
                    onClick={() => setActiveIndex(index)}
                    className={cn(
                      'group relative h-full min-w-0 flex-1 cursor-default rounded-[3px] transition-colors focus-visible:z-10',
                      isActive ? 'bg-white/[0.045]' : 'hover:bg-white/[0.025]',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute left-1/2 w-[58%] min-w-[4px] max-w-[15px] -translate-x-1/2 rounded-[2px] transition-colors',
                        row.preSplitCents > 0
                          ? 'bg-profit/85 group-hover:bg-profit'
                          : row.preSplitCents < 0
                            ? 'bg-loss/85 group-hover:bg-loss'
                            : 'bg-ink-4',
                      )}
                      style={barStyle}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* X axis labels */}
        <div className="mt-2 ml-14 flex items-center justify-between font-mono text-[11px] text-ink-3">
          {rows.length <= 1 ? (
            <span className="w-full text-center">{rows[0] ? formatDateShort(rows[0].date) : '—'}</span>
          ) : (
            axisIndices.map((index) => (
              <span
                key={index}
                className={cn(
                  index === 0 && 'text-left',
                  index === rows.length - 1 && 'text-right',
                )}
              >
                {formatDateShort(rows[index].date)}
              </span>
            ))
          )}
        </div>

        {/* Max profit / max loss callouts */}
        {(bestRow || worstRow) && (
          <div
            data-testid="daily-extremes"
            className="mt-2 ml-14 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] leading-snug"
          >
            {bestRow && (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="h-1.5 w-1.5 shrink-0 rounded-[2px] bg-profit" aria-hidden="true" />
                <span className="text-ink-3">最大盈利日</span>
                <span className="font-mono text-ink-2 tabular-nums">{formatDateShort(bestRow.date)}</span>
                <span className={cn('font-mono font-medium tabular-nums', toneTextClass(bestRow.preSplitCents))}>
                  {signedMoney(bestRow.preSplitCents)}
                </span>
              </span>
            )}
            {worstRow && (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="h-1.5 w-1.5 shrink-0 rounded-[2px] bg-loss" aria-hidden="true" />
                <span className="text-ink-3">最大亏损日</span>
                <span className="font-mono text-ink-2 tabular-nums">{formatDateShort(worstRow.date)}</span>
                <span className={cn('font-mono font-medium tabular-nums', toneTextClass(worstRow.preSplitCents))}>
                  {signedMoney(worstRow.preSplitCents)}
                </span>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export interface DailyPnlPanelProps {
  rows: DailyPnlRow[];
}

export function DailyPnlPanel({ rows }: DailyPnlPanelProps) {
  useDisplayCurrency();
  const ascending = useMemo(() => [...rows].sort((a, b) => a.date.localeCompare(b.date)), [rows]);
  const barRows = ascending.slice(-16);
  const tableRows = useMemo(
    () => [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8),
    [rows],
  );

  return (
    <Panel
      title="每日盈亏"
      subtitle="最近 16 个交易日 · 明细按日期倒序"
      actions={
        rows.length > 0 ? (
          <Badge tone="neutral" size="sm" mono>
            {rows.length} 个交易日
          </Badge>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <EmptyState
          compact
          icon={<BarChart3 className="h-4 w-4" aria-hidden="true" />}
          title="所选区间暂无每日盈亏"
          description="导入 Tradovate Cash History / Performance，或记录手工收益后，这里会按交易日展示盈亏与分成。"
        />
      ) : (
        <div className="grid gap-7 xl:grid-cols-12 xl:gap-8">
          <div className="min-w-0 xl:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="micro-label">最近 {barRows.length} 个交易日</div>
              <div className="flex items-center gap-3 text-[11px] text-ink-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-[2px] bg-profit" aria-hidden="true" />
                  盈利
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-[2px] bg-loss" aria-hidden="true" />
                  亏损
                </span>
              </div>
            </div>
            <DailyPnlBars rows={barRows} />
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-3">
              柱高为分成前盈亏，零线以上盈利、以下亏损；悬停或聚焦柱子查看分成后。
            </p>
          </div>

          <div className="min-w-0 xl:col-span-7">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="micro-label">每日盈亏明细 · 最近 8 天</div>
              <span className="text-[11px] text-ink-3">费用 = 佣金 + 其他调整</span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[440px] border-collapse text-xs">
                <caption className="sr-only">每日盈亏明细，最近 8 个交易日</caption>
                <thead className="sticky top-0 z-[1] bg-surface-2 text-[11px] text-ink-3">
                  <tr className="border-b border-line">
                    <th scope="col" className="px-3 py-2 text-left font-medium">
                      日期
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      分成前
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      分成后
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      费用
                    </th>
                    <th scope="col" className="px-3 py-2 text-left font-medium">
                      来源
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map((row) => {
                    const fee = dailyFeeParts(row).totalCents;
                    return (
                      <tr
                        key={row.date}
                        className="border-b border-line-subtle transition-colors last:border-0 hover:bg-white/[0.025]"
                      >
                        <td
                          className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] tabular-nums text-ink-2"
                          title={formatDateCN(row.date)}
                        >
                          {formatDateShort(row.date)}
                        </td>
                        <td
                          className={cn(
                            'whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs tabular-nums',
                            toneTextClass(row.preSplitCents),
                          )}
                        >
                          {signedMoney(row.preSplitCents)}
                        </td>
                        <td
                          className={cn(
                            'whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs tabular-nums',
                            toneTextClass(row.afterSplitCents),
                          )}
                        >
                          {signedMoney(row.afterSplitCents)}
                        </td>
                        <td
                          className={cn(
                            'whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs tabular-nums',
                            toneTextClass(fee, 'text-ink-3'),
                          )}
                        >
                          {fee === 0 ? formatMoney(0) : signedMoney(fee)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <SourceBadges row={row} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rows.length > 8 && (
              <div className="mt-2 text-right text-[11px] text-ink-3">
                仅显示最近 8 天，共 {rows.length} 个交易日
              </div>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
