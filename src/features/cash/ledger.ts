import {
  COST_CATEGORY_LABELS,
  PAYOUT_STATUS_LABELS,
  type AccountBasic,
  type CostEntry,
  type PayoutEntry,
  type PayoutStatus,
} from '@/lib/types';
import { formatMoney } from '@/lib/format';

export type LedgerTab = 'all' | 'cost' | 'payout';
export type PayoutStatusFilter = 'all' | PayoutStatus;

export interface CostLedgerRow {
  key: string;
  kind: 'cost';
  /** Date used for ordering and display (incurredOn). */
  date: string;
  sortStamp: string;
  firmId: string;
  accountId: string | null;
  searchText: string;
  cost: CostEntry;
}

export interface PayoutLedgerRow {
  key: string;
  kind: 'payout';
  /** paid payouts use paidOn; pending / cancelled use requestedOn. */
  date: string;
  sortStamp: string;
  firmId: string;
  accountId: string;
  searchText: string;
  payout: PayoutEntry;
}

export type LedgerRow = CostLedgerRow | PayoutLedgerRow;

export interface LedgerFilters {
  tab: LedgerTab;
  firmId: string;
  accountId: string;
  status: PayoutStatusFilter;
  query: string;
}

/** Positive = cost added to total costs; negative = refund reducing total costs. */
export function costContributionCents(cost: CostEntry): number {
  return cost.category === 'refund' ? -cost.amountCents : cost.amountCents;
}

/** Cash-flow sign shown in the ledger: costs are negative, refunds positive. */
export function costCashFlowCents(cost: CostEntry): number {
  return cost.category === 'refund' ? cost.amountCents : -cost.amountCents;
}

export function payoutRelevantDate(payout: PayoutEntry): string {
  if (payout.status === 'paid' && payout.paidOn) return payout.paidOn;
  return payout.requestedOn;
}

export function payoutVarianceCents(payout: PayoutEntry): number | null {
  if (payout.status !== 'paid' || payout.netCents === null) return null;
  return payout.netCents - payout.expectedNetCents;
}

/** True when a paid payout's actual net differs from expected by more than $0.01. */
export function hasPayoutVariance(payout: PayoutEntry): boolean {
  const diff = payoutVarianceCents(payout);
  return diff !== null && Math.abs(diff) > 1;
}

export function payoutActualRatioBps(payout: PayoutEntry): number | null {
  if (payout.status !== 'paid' || payout.netCents === null || payout.grossCents <= 0) return null;
  return Math.round((payout.netCents / payout.grossCents) * 10000);
}

/** Signed money with explicit sign for non-zero values ("+$1.00" / "−$1.00"), "$0.00" for zero. */
export function formatSignedMoney(cents: number): string {
  return formatMoney(cents, { sign: cents === 0 ? 'auto' : 'always' });
}

export function buildLedgerRows(
  costs: ReadonlyArray<CostEntry>,
  payouts: ReadonlyArray<PayoutEntry>,
  accounts: ReadonlyArray<AccountBasic>,
): LedgerRow[] {
  const accountFirm = new Map(accounts.map((a) => [a.id, a.firmId]));
  const rows: LedgerRow[] = [];

  for (const cost of costs) {
    const firmId = cost.firmId ?? (cost.accountId ? accountFirm.get(cost.accountId) ?? '' : '');
    rows.push({
      key: `cost:${cost.id}`,
      kind: 'cost',
      date: cost.incurredOn,
      sortStamp: cost.createdAt ?? '',
      firmId,
      accountId: cost.accountId,
      searchText: [
        cost.note,
        cost.accountName ?? '',
        cost.firmName ?? '',
        COST_CATEGORY_LABELS[cost.category],
        cost.category === 'refund' ? '返还 退款' : '',
      ]
        .join(' ')
        .toLowerCase(),
      cost,
    });
  }

  for (const payout of payouts) {
    rows.push({
      key: `payout:${payout.id}`,
      kind: 'payout',
      date: payoutRelevantDate(payout),
      sortStamp: payout.createdAt ?? '',
      firmId: payout.firmId,
      accountId: payout.accountId,
      searchText: [
        payout.note,
        payout.accountName,
        payout.firmName,
        PAYOUT_STATUS_LABELS[payout.status],
      ]
        .join(' ')
        .toLowerCase(),
      payout,
    });
  }

  rows.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      b.sortStamp.localeCompare(a.sortStamp) ||
      a.key.localeCompare(b.key),
  );
  return rows;
}

export function filterLedgerRows(rows: ReadonlyArray<LedgerRow>, filters: LedgerFilters): LedgerRow[] {
  const tokens = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const statusActive = filters.tab !== 'cost' && filters.status !== 'all';

  return rows.filter((row) => {
    if (filters.tab === 'cost' && row.kind !== 'cost') return false;
    if (filters.tab === 'payout' && row.kind !== 'payout') return false;

    // A payout status filter narrows the list to matching payouts only.
    if (statusActive) {
      if (row.kind !== 'payout') return false;
      if (row.payout.status !== filters.status) return false;
    }

    if (filters.firmId !== 'all' && row.firmId !== filters.firmId) return false;
    if (filters.accountId !== 'all' && row.accountId !== filters.accountId) return false;

    if (tokens.length > 0 && !tokens.every((token) => row.searchText.includes(token))) return false;
    return true;
  });
}

export function summarizeRows(rows: ReadonlyArray<LedgerRow>): {
  costContributionCents: number;
  paidOutCents: number;
  pendingOutCents: number;
} {
  let costContribution = 0;
  let paidOut = 0;
  let pendingOut = 0;
  for (const row of rows) {
    if (row.kind === 'cost') {
      costContribution += costContributionCents(row.cost);
    } else if (row.payout.status === 'paid') {
      paidOut += row.payout.netCents ?? 0;
    } else if (row.payout.status === 'pending') {
      pendingOut += row.payout.grossCents;
    }
  }
  return { costContributionCents: costContribution, paidOutCents: paidOut, pendingOutCents: pendingOut };
}
