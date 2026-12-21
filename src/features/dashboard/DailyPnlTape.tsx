import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BarChart3, ChevronDown } from 'lucide-react';
import { EmptyState, Panel } from '@/components/ui';
import { useDisplayCurrency } from '@/lib/currency';
import { cn, formatDateCN, formatDateShort } from '@/lib/format';
import type { DailyPnlRow } from '@/lib/types';
import { signedMoney, toneTextClass } from './dashboard-utils';

const RECENT_ROWS = 8;
const ROW_HEIGHT = 42;
const LIST_HEIGHT = RECENT_ROWS * ROW_HEIGHT;
const HIDE_NATIVE_SCROLLBAR = '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

function isEstimatedRow(row: DailyPnlRow): boolean {
  return row.isEstimated || row.sources.includes('trades');
}

function rowDetailLabel(row: DailyPnlRow): string {
  const adjust = row.adjustmentCents + row.otherCents;
  const estimated = isEstimatedRow(row);
  const sourceParts: string[] = [];
  if (row.sources.includes('ledger')) sourceParts.push('流水');
  if (row.sources.includes('manual')) sourceParts.push('手工收益');
  if (estimated) sourceParts.push('估算');
  const breakdown = [
    `平仓 ${signedMoney(row.grossTradePnlCents)}`,
    `佣金 ${signedMoney(row.commissionCents)}`,
    `其他调整 ${signedMoney(adjust)}`,
    `手工 ${signedMoney(row.manualPnlCents)}`,
    `分成前 ${signedMoney(row.preSplitCents)}`,
    `分成后 ${signedMoney(row.afterSplitCents)}`,
  ].join('，');
  return `${formatDateCN(row.date)}${sourceParts.length > 0 ? `（${sourceParts.join('、')}）` : ''}：${breakdown}`;
}

export interface DailyPnlTapeProps {
  rows: DailyPnlRow[];
  className?: string;
}

/**
 * Daily P&L Tape: fixed 8-row viewport with internal scrolling when expanded.
 * Newest-first rows show a diverging zero-axis bar, muted pre-split and
 * emphasized post-split amounts, visible source/estimated markers, and the
 * complete breakdown via title + aria-label. The toggle/footer stays outside
 * the scroll container so it can never cover a row.
 */
export function DailyPnlTape({ rows, className }: DailyPnlTapeProps) {
  useDisplayCurrency();
  const [expanded, setExpanded] = useState(false);
  const [scrollInfo, setScrollInfo] = useState({ scrollTop: 0, clientHeight: 0, scrollHeight: 0 });
  const listId = useId();
  const listRef = useRef<HTMLOListElement | null>(null);

  const sorted = useMemo(
    () => [...rows].sort((a, b) => b.date.localeCompare(a.date)),
    [rows],
  );
  const maxAbs = useMemo(
    () => sorted.reduce((max, row) => Math.max(max, Math.abs(row.afterSplitCents)), 0),
    [sorted],
  );

  const wins = rows.filter((row) => row.preSplitCents > 0).length;
  const losses = rows.filter((row) => row.preSplitCents < 0).length;

  let bestRow: DailyPnlRow | null = null;
  let worstRow: DailyPnlRow | null = null;
  for (const row of sorted) {
    if (row.preSplitCents > 0 && (!bestRow || row.preSplitCents > bestRow.preSplitCents)) {
      bestRow = row;
    }
    if (row.preSplitCents < 0 && (!worstRow || row.preSplitCents < worstRow.preSplitCents)) {
      worstRow = row;
    }
  }

  const canExpand = sorted.length > RECENT_ROWS;
  const visible = expanded ? sorted : sorted.slice(0, RECENT_ROWS);

  useEffect(() => {
    const el = listRef.current;
    if (!el || !expanded || !canExpand) return;
    el.scrollTop = 0;
    const update = () =>
      setScrollInfo({
        scrollTop: el.scrollTop,
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
      });
    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [expanded, canExpand, sorted.length]);

  const railVisible =
    expanded && canExpand && scrollInfo.scrollHeight > scrollInfo.clientHeight && scrollInfo.clientHeight > 0;
  const trackHeight = Math.max(0, scrollInfo.clientHeight - 8);
  const thumbHeight = railVisible
    ? Math.max(24, Math.round((scrollInfo.clientHeight / scrollInfo.scrollHeight) * trackHeight))
    : 0;
  const maxScroll = Math.max(0, scrollInfo.scrollHeight - scrollInfo.clientHeight);
  const thumbTop = railVisible
    ? Math.round((scrollInfo.scrollTop / Math.max(1, maxScroll)) * Math.max(0, trackHeight - thumbHeight))
    : 0;

  const recentDates = new Set(sorted.slice(0, RECENT_ROWS).map((row) => row.date));
  const hiddenEstimatedDates = sorted
    .filter((row) => isEstimatedRow(row) && !recentDates.has(row.date))
    .map((row) => formatDateShort(row.date));
  const estimatedHiddenHint = hiddenEstimatedDates.length > 0;

  return (
    <Panel
      padding="none"
      className={cn('flex h-full min-w-0 flex-col', className)}
      bodyClassName="flex flex-1 flex-col"
      title="每日盈亏 Tape"
      subtitle="按交易日倒序"
    >
      {rows.length === 0 ? (
        <div className="p-4">
          <EmptyState
            compact
            icon={<BarChart3 className="h-4 w-4" aria-hidden="true" />}
            title="所选区间暂无每日盈亏"
            description="导入 Tradovate 流水 / 成交或记录手工收益后，这里会按交易日显示分成前后 Tape。"
          />
        </div>
      ) : (
        <div className="flex flex-1 flex-col">
          <div className="border-b border-line px-4 py-2.5">
            <div className="text-[11px] leading-snug text-ink-2">
              共 <span className="font-mono text-ink tabular-nums">{rows.length}</span> 个交易日 ·{' '}
              <span className="text-profit">
                盈利 <span className="font-mono tabular-nums">{wins}</span>
              </span>{' '}
              /{' '}
              <span className="text-loss">
                亏损 <span className="font-mono tabular-nums">{losses}</span>
              </span>
            </div>
            {(bestRow || worstRow) && (
              <div className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-[11px] leading-snug text-ink-3">
                {bestRow && (
                  <span className="whitespace-nowrap">
                    最大盈利日{' '}
                    <span className="font-mono text-ink-2 tabular-nums">
                      {formatDateShort(bestRow.date)}
                    </span>{' '}
                    <span
                      className={cn(
                        'font-mono font-medium tabular-nums',
                        toneTextClass(bestRow.preSplitCents),
                      )}
                    >
                      {signedMoney(bestRow.preSplitCents)}
                    </span>
                  </span>
                )}
                {worstRow && (
                  <span className="whitespace-nowrap">
                    最大亏损日{' '}
                    <span className="font-mono text-ink-2 tabular-nums">
                      {formatDateShort(worstRow.date)}
                    </span>{' '}
                    <span
                      className={cn(
                        'font-mono font-medium tabular-nums',
                        toneTextClass(worstRow.preSplitCents),
                      )}
                    >
                      {signedMoney(worstRow.preSplitCents)}
                    </span>
                  </span>
                )}
              </div>
            )}
            {estimatedHiddenHint && (
              <div
                data-testid="tape-estimated-hint"
                className="mt-1 text-[11px] leading-snug text-warning"
              >
                含估算日：{hiddenEstimatedDates.join('、')}（{expanded ? '滚动查看' : '展开查看'}）
              </div>
            )}
          </div>

          <div
            aria-hidden="true"
            className="grid grid-cols-[56px_minmax(48px,1fr)_104px] items-center gap-2 border-b border-line px-4 py-1.5 text-[11px] leading-snug text-ink-3"
          >
            <span>日期</span>
            <span>零轴盈亏</span>
            <span className="text-right whitespace-nowrap">分成前 / 后</span>
          </div>

          <div
            className="relative"
            style={{ height: LIST_HEIGHT }}
            data-testid="tape-viewport"
          >
            <ol
              ref={listRef}
              id={listId}
              data-testid="tape-list"
              tabIndex={expanded && canExpand ? 0 : undefined}
              aria-label={expanded ? `每日盈亏列表，滚动查看全部 ${sorted.length} 天` : '最近交易日盈亏列表'}
              className={cn(
                'h-full snap-y snap-mandatory overflow-y-auto overscroll-contain px-2',
                HIDE_NATIVE_SCROLLBAR,
              )}
            >
              {visible.map((row) => {
                const post = row.afterSplitCents;
                const estimated = isEstimatedRow(row);
                const sourceMarkers: string[] = [];
                if (row.sources.includes('ledger')) sourceMarkers.push('流水');
                if (row.sources.includes('manual')) sourceMarkers.push('手工');
                const markerText = estimated
                  ? '估算'
                  : sourceMarkers.length > 0
                    ? sourceMarkers.join('·')
                    : '—';
                const detailLabel = rowDetailLabel(row);

                const pct = maxAbs > 0 ? (Math.abs(post) / maxAbs) * 50 : 0;
                const barWidth = post === 0 ? 0 : Math.max(pct, 1.5);
                const barStyle: CSSProperties =
                  post > 0
                    ? { left: '50%', width: `${barWidth}%` }
                    : post < 0
                      ? { right: '50%', width: `${barWidth}%` }
                      : {};

                return (
                  <li
                    key={row.date}
                    data-testid="tape-row"
                    data-estimated={estimated ? 'true' : undefined}
                    tabIndex={0}
                    title={detailLabel}
                    aria-label={detailLabel}
                    style={{ height: ROW_HEIGHT }}
                    className="grid snap-start grid-cols-[56px_minmax(48px,1fr)_104px] items-center gap-2 rounded-md border-b border-line-subtle px-2 transition-colors last:border-b-0 hover:bg-white/[0.025] focus-visible:bg-white/[0.035]"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[11.5px] leading-[14px] tabular-nums text-ink-2">
                        {formatDateShort(row.date)}
                      </div>
                      <div
                        data-testid={estimated ? 'tape-estimated-marker' : undefined}
                        className={cn(
                          'mt-0.5 truncate text-[11px] leading-[13px]',
                          estimated ? 'font-medium text-warning' : 'text-ink-3',
                        )}
                      >
                        {markerText}
                      </div>
                    </div>

                    <div
                      className="relative h-2.5 w-full max-w-[260px] overflow-hidden rounded-[2px] bg-surface-2/80"
                      aria-hidden="true"
                    >
                      <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/[0.18]" />
                      {post !== 0 && (
                        <span
                          className={cn(
                            'absolute top-[2px] bottom-[2px] rounded-[2px]',
                            post > 0 ? 'bg-profit/85' : 'bg-loss/85',
                          )}
                          style={barStyle}
                        />
                      )}
                    </div>

                    <div className="min-w-0 text-right">
                      <div className="font-mono text-[11px] leading-[13px] whitespace-nowrap tabular-nums text-ink-3">
                        <span className="font-sans">前</span> {signedMoney(row.preSplitCents)}
                      </div>
                      <div
                        className={cn(
                          'mt-0.5 font-mono text-[13px] leading-[16px] font-medium whitespace-nowrap tabular-nums',
                          toneTextClass(post),
                        )}
                      >
                        <span className="font-sans text-[11px] font-normal text-ink-3">后</span>{' '}
                        {signedMoney(post)}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            {railVisible && (
              <div
                aria-hidden="true"
                data-testid="tape-scroll-rail"
                className="pointer-events-none absolute top-1 right-0.5 bottom-1 w-1.5 rounded-full bg-white/[0.07]"
              >
                <div
                  data-testid="tape-scroll-thumb"
                  className="absolute left-0 w-full rounded-full bg-white/45"
                  style={{ top: thumbTop, height: thumbHeight }}
                />
              </div>
            )}
          </div>

          {canExpand && (
            <div
              data-testid="tape-footer"
              className="mt-auto flex h-12 shrink-0 items-center justify-between gap-2 border-t border-line px-3"
            >
              {expanded && (
                <span data-testid="tape-scroll-hint" className="text-[11px] leading-snug text-ink-3">
                  滚动查看全部 {sorted.length} 天
                </span>
              )}
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={listId}
                onClick={() => setExpanded((prev) => !prev)}
                className={cn(
                  'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium text-ink-2 transition-terminal hover:bg-white/[0.035] hover:text-ink focus-visible:bg-white/[0.04] active:bg-white/[0.06]',
                  expanded ? 'shrink-0' : 'flex-1',
                )}
              >
                {expanded ? '只看最近 8 天' : `展开全部 ${sorted.length} 天`}
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 transition-transform duration-150',
                    expanded && 'rotate-180',
                  )}
                  aria-hidden="true"
                />
              </button>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
