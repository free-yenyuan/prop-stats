import {
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_STATUS_ORDER,
  type AccountStatus,
  type AccountType,
  type Firm,
  type SplitRate,
  type SplitSource,
  type StatusHistoryEntry,
} from '@/lib/types';
import { diffDaysISO, formatMoney, todayISO } from '@/lib/format';

export type StatusFilter = 'all' | AccountStatus;

export const STATUS_FILTER_ORDER: StatusFilter[] = ['all', ...ACCOUNT_STATUS_ORDER];

export const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  all: '全部',
  eval: ACCOUNT_STATUS_LABELS.eval,
  funded: ACCOUNT_STATUS_LABELS.funded,
  live: ACCOUNT_STATUS_LABELS.live,
  blown: ACCOUNT_STATUS_LABELS.blown,
  closed: ACCOUNT_STATUS_LABELS.closed,
};

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isISODate(value: string | null | undefined): value is string {
  if (!value || !ISO_DATE_RE.test(value)) return false;
  return !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function errMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return '操作失败，请重试';
}

/** Signed money for P&L-style values: "+$1.00", "−$1.00", "$0.00" for zero. */
export function formatSignedMoney(cents: number): string {
  if (cents === 0) return formatMoney(0);
  return formatMoney(cents, { sign: 'always' });
}

/** Semantic text color for a signed amount; zero stays neutral. */
export function pnlTextClass(cents: number): string {
  if (cents > 0) return 'text-profit';
  if (cents < 0) return 'text-loss';
  return 'text-ink-2';
}

export interface ResolvedSplit {
  bps: number;
  source: SplitSource;
  effectiveFrom: string | null;
  id: string | null;
}

export function sortSplitRates(rows: SplitRate[]): SplitRate[] {
  return [...rows].sort(
    (a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom) || a.createdAt.localeCompare(b.createdAt),
  );
}

/**
 * Effective split for a given calendar date: the row with the greatest
 * `effectiveFrom <= date`; if none, the earliest row; if no rows at all, the
 * account's current split. Mirrors the accounting rule in SPEC.md §3.
 */
export function resolveSplitForDate(
  rows: SplitRate[],
  date: string,
  fallbackBps: number,
  fallbackSource: SplitSource,
): ResolvedSplit {
  const sorted = sortSplitRates(rows);
  if (sorted.length === 0) {
    return { bps: fallbackBps, source: fallbackSource, effectiveFrom: null, id: null };
  }
  let chosen = sorted[0];
  for (const row of sorted) {
    if (row.effectiveFrom <= date) chosen = row;
  }
  return {
    bps: chosen.splitBps,
    source: chosen.source,
    effectiveFrom: chosen.effectiveFrom,
    id: chosen.id,
  };
}

/** Split a new account inherits when no custom override is entered. */
export function resolveInheritedSplit(
  firm: Firm | undefined,
  plan: AccountType | undefined,
): ResolvedSplit {
  if (plan && plan.splitBps !== null && plan.splitBps !== undefined) {
    return { bps: plan.splitBps, source: 'account_type', effectiveFrom: null, id: null };
  }
  return { bps: firm?.defaultSplitBps ?? 0, source: 'firm_default', effectiveFrom: null, id: null };
}

export interface BalanceStaleness {
  /** True when the snapshot is old or older than the latest recorded activity. */
  stale: boolean;
  /** Whole days between the balance snapshot date and today (null when unknown). */
  days: number | null;
  /** True when the account has activity dated after the balance snapshot. */
  behindActivity: boolean;
}

export function balanceStaleness(
  latestDate: string | null,
  lastActivityDate: string | null,
): BalanceStaleness {
  if (!latestDate) return { stale: false, days: null, behindActivity: false };
  const days = diffDaysISO(latestDate, todayISO());
  const behindActivity = Boolean(lastActivityDate && lastActivityDate > latestDate);
  return { stale: days > 3 || behindActivity, days, behindActivity };
}

/** "12/04 23:19:14" from an ISO local timestamp. */
export function formatTradeTime(value: string | null | undefined): string {
  if (!value) return '—';
  const [datePart, timePart = ''] = value.split('T');
  const md = datePart.slice(5, 10).replace('-', '/');
  const hms = timePart.slice(0, 8);
  return hms ? `${md} ${hms}` : md;
}

/** Newest-first status history (defensive sort; API already sorts). */
export function sortStatusHistoryDesc(entries: StatusHistoryEntry[]): StatusHistoryEntry[] {
  return [...entries].sort((a, b) => b.changedAt.localeCompare(a.changedAt));
}

export function historyStamp(value: string | null | undefined): string {
  if (!value) return '—';
  return value.replace('T', ' ').slice(0, 16);
}
