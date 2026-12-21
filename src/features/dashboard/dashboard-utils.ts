import type {
  AccountSummary,
  ActivityItem,
  DailyPnlRow,
  DashboardResponse,
  FirmBreakdown,
} from '@/lib/types';
import {
  addDaysISO,
  dateRangeISO,
  formatDateDot,
  formatMoney,
  todayISO,
} from '@/lib/format';

/* ------------------------------------------------------------------ */
/* Money presentation                                                  */
/* ------------------------------------------------------------------ */

export type MoneyTone = 'profit' | 'loss' | 'neutral';

/** Signed money for display: +$X for gains, −$X for losses, $0.00 for zero. */
export function signedMoney(cents: number): string {
  if (cents > 0) return formatMoney(cents, { sign: 'always' });
  if (cents < 0) return formatMoney(cents, { sign: 'auto' });
  return formatMoney(0);
}

export function moneyTone(cents: number): MoneyTone {
  if (cents > 0) return 'profit';
  if (cents < 0) return 'loss';
  return 'neutral';
}

export function toneTextClass(cents: number, neutralClass = 'text-ink'): string {
  const tone = moneyTone(cents);
  if (tone === 'profit') return 'text-profit';
  if (tone === 'loss') return 'text-loss';
  return neutralClass;
}

/** Compact label for SVG axis ticks, e.g. "$1.2K", "−$500", "$0". */
export function formatAxisMoney(cents: number): string {
  if (cents === 0) return '$0';
  return formatMoney(cents, { compact: true, sign: 'auto' });
}

/* ------------------------------------------------------------------ */
/* Date presets                                                        */
/* ------------------------------------------------------------------ */

export type DatePreset = 'all' | 'month' | 'year' | '30d' | 'custom';

export const DATE_PRESET_OPTIONS: ReadonlyArray<{ value: DatePreset; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'month', label: '本月' },
  { value: 'year', label: '今年' },
  { value: '30d', label: '近30天' },
  { value: 'custom', label: '自定义' },
];

export function rangeForPreset(
  preset: Exclude<DatePreset, 'custom'>,
  today = todayISO(),
): { from: string | null; to: string | null } {
  switch (preset) {
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case '30d':
      return { from: addDaysISO(today, -29), to: today };
    case 'all':
    default:
      return { from: null, to: null };
  }
}

export function formatRangeLabel(from: string | null, to: string | null): string {
  if (!from && !to) return '全部时间';
  if (from && to) return `${formatDateDot(from)} – ${formatDateDot(to)}`;
  if (from) return `${formatDateDot(from)} 起`;
  if (to) return `截至 ${formatDateDot(to)}`;
  return '全部时间';
}

/* ------------------------------------------------------------------ */
/* Cumulative chart data                                               */
/* ------------------------------------------------------------------ */

export type CumulativeSeriesKey = 'cash' | 'pre' | 'post';

export interface CumulativePoint {
  date: string;
  value: number;
  delta: number;
}

export interface CumulativeSeries {
  points: CumulativePoint[];
  finalValue: number;
  periodChange: number;
}

export interface DashboardChartData {
  dates: string[];
  hasData: boolean;
  series: Record<CumulativeSeriesKey, CumulativeSeries>;
}

const emptySeries = (): CumulativeSeries => ({ points: [], finalValue: 0, periodChange: 0 });

function sumByDate(rows: Array<{ date: string; amount: number }>): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.date, (map.get(row.date) ?? 0) + row.amount);
  }
  return map;
}

function accumulateSeries(dates: string[], deltas: Map<string, number>): CumulativeSeries {
  let running = 0;
  const points: CumulativePoint[] = dates.map((date) => {
    const delta = deltas.get(date) ?? 0;
    running += delta;
    return { date, value: running, delta };
  });
  return { points, finalValue: running, periodChange: running };
}

/**
 * Build a continuous calendar axis from the active filter (falling back to
 * `dataRange`), then accumulate cash / pre-split / post-split daily values.
 */
export function buildDashboardChartData(
  data: DashboardResponse,
  from: string | null,
  to: string | null,
): DashboardChartData {
  const hasData = data.dailyPnl.length > 0 || data.cashFlows.length > 0;
  if (!hasData) {
    return {
      dates: [],
      hasData: false,
      series: { cash: emptySeries(), pre: emptySeries(), post: emptySeries() },
    };
  }

  const rowDates = [...data.dailyPnl.map((r) => r.date), ...data.cashFlows.map((r) => r.date)].sort();
  const fallbackStart = rowDates[0] ?? null;
  const fallbackEnd = rowDates[rowDates.length - 1] ?? null;

  let start = from ?? data.dataRange.start ?? fallbackStart;
  let end = to ?? data.dataRange.end ?? fallbackEnd;
  if (start && end && start > end) {
    start = fallbackStart;
    end = fallbackEnd;
  }
  if (!start || !end) {
    start = fallbackStart;
    end = fallbackEnd;
  }

  const dates = start && end ? dateRangeISO(start, end) : [];
  if (dates.length === 0) {
    return {
      dates: [],
      hasData: false,
      series: { cash: emptySeries(), pre: emptySeries(), post: emptySeries() },
    };
  }

  const cashDeltas = sumByDate(data.cashFlows.map((r) => ({ date: r.date, amount: r.netCents })));
  const preDeltas = sumByDate(data.dailyPnl.map((r) => ({ date: r.date, amount: r.preSplitCents })));
  const postDeltas = sumByDate(data.dailyPnl.map((r) => ({ date: r.date, amount: r.afterSplitCents })));

  return {
    dates,
    hasData: true,
    series: {
      cash: accumulateSeries(dates, cashDeltas),
      pre: accumulateSeries(dates, preDeltas),
      post: accumulateSeries(dates, postDeltas),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Watchlist, firm, and activity helpers                               */
/* ------------------------------------------------------------------ */

export function sortAccountsByAfterSplit(accounts: AccountSummary[]): AccountSummary[] {
  return [...accounts].sort(
    (a, b) =>
      b.summary.afterSplitNetCents - a.summary.afterSplitNetCents ||
      b.summary.cashNetCents - a.summary.cashNetCents ||
      a.name.localeCompare(b.name, 'zh-Hans-CN'),
  );
}

export function sortFirmsByCashNet(firms: FirmBreakdown[]): FirmBreakdown[] {
  return [...firms].sort(
    (a, b) =>
      b.cashNetCents - a.cashNetCents ||
      b.afterSplitPnlCents - a.afterSplitPnlCents ||
      a.name.localeCompare(b.name, 'zh-Hans-CN'),
  );
}

export interface DailyFeeParts {
  commissionCents: number;
  adjustmentCents: number;
  otherCents: number;
  totalCents: number;
}

/** Fees on a daily row = commission + adjustments + other fees (manual P&L excluded). */
export function dailyFeeParts(row: DailyPnlRow): DailyFeeParts {
  const totalCents = row.commissionCents + row.adjustmentCents + row.otherCents;
  return {
    commissionCents: row.commissionCents,
    adjustmentCents: row.adjustmentCents,
    otherCents: row.otherCents,
    totalCents,
  };
}

export interface ActivityDisplay {
  flowCents: number | null;
  display: string;
  toneClass: string;
  isPending: boolean;
}

/**
 * Convert raw activity amounts into a cash-flow style display:
 * costs are outflows (negative), refunds are inflows, pending/cancelled
 * payouts show their requested amount without profit/loss tone.
 */
export function activityDisplay(item: ActivityItem): ActivityDisplay {
  if (item.amountCents == null) {
    return { flowCents: null, display: '—', toneClass: 'text-ink-3', isPending: false };
  }
  if (item.kind === 'cost') {
    const flow = -item.amountCents;
    return {
      flowCents: flow,
      display: flow === 0 ? formatMoney(0) : signedMoney(flow),
      toneClass: toneTextClass(flow, 'text-ink-2'),
      isPending: false,
    };
  }
  if (item.kind === 'payout') {
    const isPending = /申请|待处理/.test(item.title);
    const isCancelled = /取消/.test(item.title);
    if (isPending || isCancelled) {
      return {
        flowCents: null,
        display: formatMoney(item.amountCents),
        toneClass: isPending ? 'text-warning' : 'text-ink-3',
        isPending,
      };
    }
    return {
      flowCents: item.amountCents,
      display: item.amountCents === 0 ? formatMoney(0) : signedMoney(item.amountCents),
      toneClass: toneTextClass(item.amountCents, 'text-ink-2'),
      isPending: false,
    };
  }
  const flow = item.amountCents;
  return {
    flowCents: flow,
    display: flow === 0 ? formatMoney(0) : signedMoney(flow),
    toneClass: toneTextClass(flow, 'text-ink-2'),
    isPending: false,
  };
}
