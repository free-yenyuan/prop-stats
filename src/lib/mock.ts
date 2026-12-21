/**
 * In-browser mock implementation of the PropStats command dispatcher.
 * Mirrors the wire contract in docs/SPEC.md so every UI track can build
 * without the Rust backend. Real accounting correctness is verified against
 * the Rust backend; this mock uses the same integer-cent rules.
 */
import type {
  AccountAlias,
  AccountBasic,
  AccountDetail,
  AccountStatus,
  AccountSummary,
  AccountType,
  ActivityItem,
  BootstrapResponse,
  CashEventKind,
  CashFlowRow,
  CashLedgerResponse,
  CostCategory,
  CostEntry,
  CreateAccountInput,
  DailyPnlRow,
  DashboardResponse,
  Firm,
  FirmBreakdown,
  ImportBatch,
  ImportCommitResponse,
  ImportFileInput,
  ImportFileSummary,
  ImportGroup,
  ImportPreviewFile,
  ImportPreviewResponse,
  ImportRequest,
  ManualPnlEntry,
  MetricSummary,
  PayoutEntry,
  PayoutStatus,
  PnlSource,
  ReportType,
  SaveAccountTypeInput,
  SaveCostInput,
  SaveFirmInput,
  SaveManualPnlInput,
  SavePayoutInput,
  SeedDemoResponse,
  SplitRate,
  SplitSource,
  StatusHistoryEntry,
  TradeRow,
  UpdateAccountInput,
} from './types';
import { computeAfterSplit, parseMoneyToCents, todayISO } from './format';
import samplePerformanceCsv from '../../samples/Performance.csv?raw';
import sampleCashCsv from '../../samples/Cash History.csv?raw';

/* ------------------------------------------------------------------ */
/* Internal state                                                      */
/* ------------------------------------------------------------------ */

interface MockAccount {
  id: string;
  firmId: string;
  accountTypeId: string | null;
  name: string;
  sizeCents: number;
  status: AccountStatus;
  openedOn: string;
  closedOn: string | null;
  notes: string;
  createdAt: string;
  aliases: AccountAlias[];
  splitRates: SplitRate[];
  statusHistory: StatusHistoryEntry[];
}

interface CostRecord {
  id: string;
  accountId: string | null;
  firmId: string | null;
  category: CostCategory;
  amountCents: number;
  incurredOn: string;
  note: string;
  createdAt: string;
}

interface PayoutRecord {
  id: string;
  accountId: string;
  requestedOn: string;
  paidOn: string | null;
  grossCents: number;
  netCents: number | null;
  status: PayoutStatus;
  note: string;
  createdAt: string;
}

interface ManualRecord {
  id: string;
  accountId: string;
  tradeDate: string;
  amountCents: number;
  note: string;
  createdAt: string;
}

interface CashEventRecord {
  id: string;
  accountId: string;
  batchId: string;
  externalId: string;
  occurredAt: string;
  tradeDate: string;
  deltaCents: number;
  balanceAfterCents: number;
  kind: CashEventKind;
  rawType: string;
  currency: string;
  contract: string;
  seq: number;
}

interface MockState {
  firms: Firm[];
  accountTypes: AccountType[];
  accounts: MockAccount[];
  costs: CostRecord[];
  payouts: PayoutRecord[];
  manual: ManualRecord[];
  cashEvents: CashEventRecord[];
  trades: TradeRow[];
  batches: ImportBatch[];
  rawFiles: Record<string, string>;
  groups: Array<{ groupId: string; importedAt: string; status: 'committed' | 'rolled_back' }>;
  seq: number;
}

const STORAGE_KEY = 'propstats.mock.v1';

function emptyState(): MockState {
  return {
    firms: [],
    accountTypes: [],
    accounts: [],
    costs: [],
    payouts: [],
    manual: [],
    cashEvents: [],
    trades: [],
    batches: [],
    rawFiles: {},
    groups: [],
    seq: 1,
  };
}

function loadState(): MockState {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<MockState>;
        return { ...emptyState(), ...parsed };
      }
    }
  } catch {
    // ignore corrupt/unavailable storage
  }
  return emptyState();
}

let state: MockState = loadState();

function persist(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage full/unavailable — keep in-memory state
  }
}

export function resetMockState(): void {
  state = emptyState();
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

if (typeof window !== 'undefined') {
  (window as unknown as { __propstatsMock?: unknown }).__propstatsMock = {
    reset: resetMockState,
    dump: () => state,
  };
}

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */

const PNL_KINDS: CashEventKind[] = ['trade_pnl', 'commission', 'adjustment', 'other_fee', 'other_income'];
const KNOWN_TYPES: Record<string, CashEventKind> = {
  'Trade Paired': 'trade_pnl',
  Commission: 'commission',
  'Manual Adjustment': 'adjustment',
  'Fund Transaction': 'funding',
};

let uidCounter = 0;
function uid(prefix: string): string {
  uidCounter += 1;
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${uidCounter.toString(36)}${rand}`;
}
function nowIso(): string {
  return new Date().toISOString();
}
function isISODate(s: string | null | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
}
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}
function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
function uniq<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}
function addMonths(dateIso: string, months: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}
void addMonths;

/* ------------------------------------------------------------------ */
/* Lookups & presentation                                              */
/* ------------------------------------------------------------------ */

function findFirm(id: string): Firm {
  const firm = state.firms.find((f) => f.id === id);
  assert(firm, '机构不存在');
  return firm;
}
function findAccount(id: string): MockAccount {
  const acc = state.accounts.find((a) => a.id === id);
  assert(acc, '账号不存在');
  return acc;
}
function findType(id: string | null | undefined): AccountType | undefined {
  if (!id) return undefined;
  return state.accountTypes.find((t) => t.id === id);
}
function aliasAccount(externalId: string): MockAccount | undefined {
  return state.accounts.find((a) => a.aliases.some((al) => al.externalId === externalId));
}

function sortedSplitRates(acc: MockAccount): SplitRate[] {
  return [...acc.splitRates].sort(
    (a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom) || a.createdAt.localeCompare(b.createdAt),
  );
}
function splitRowForDate(acc: MockAccount, date: string): SplitRate {
  const rows = sortedSplitRates(acc);
  if (rows.length === 0) {
    const firm = state.firms.find((f) => f.id === acc.firmId);
    return {
      id: 'fallback',
      accountId: acc.id,
      effectiveFrom: acc.openedOn,
      splitBps: firm?.defaultSplitBps ?? 0,
      source: 'firm_default',
      createdAt: nowIso(),
    };
  }
  let chosen = rows[0];
  for (const row of rows) if (row.effectiveFrom <= date) chosen = row;
  return chosen;
}
function currentSplit(acc: MockAccount): SplitRate {
  const rows = sortedSplitRates(acc);
  return rows.length > 0 ? rows[rows.length - 1] : splitRowForDate(acc, todayISO());
}

function resolveDefaultSplit(firmId: string, accountTypeId: string | null | undefined): { bps: number; source: SplitSource } {
  const firm = findFirm(firmId);
  const type = findType(accountTypeId);
  if (type && type.firmId !== firmId) throw new Error('账号类型不属于所选机构');
  if (type && type.splitBps !== null) return { bps: type.splitBps, source: 'account_type' };
  return { bps: firm.defaultSplitBps, source: 'firm_default' };
}

function toBasic(acc: MockAccount): AccountBasic {
  const firm = state.firms.find((f) => f.id === acc.firmId);
  const type = findType(acc.accountTypeId);
  const split = currentSplit(acc);
  return {
    id: acc.id,
    firmId: acc.firmId,
    firmName: firm?.name ?? '—',
    accountTypeId: acc.accountTypeId,
    accountTypeName: type?.name ?? null,
    name: acc.name,
    sizeCents: acc.sizeCents,
    status: acc.status,
    openedOn: acc.openedOn,
    closedOn: acc.closedOn,
    notes: acc.notes,
    createdAt: acc.createdAt,
    currentSplitBps: split.splitBps,
    currentSplitSource: split.source,
    aliases: acc.aliases.map((a) => ({ ...a })),
  };
}

function presentCost(c: CostRecord): CostEntry {
  const acc = c.accountId ? state.accounts.find((a) => a.id === c.accountId) : undefined;
  const firm = state.firms.find((f) => f.id === (c.firmId ?? acc?.firmId));
  return {
    id: c.id,
    accountId: c.accountId,
    firmId: c.firmId,
    accountName: acc?.name ?? null,
    firmName: firm?.name ?? null,
    category: c.category,
    amountCents: c.amountCents,
    incurredOn: c.incurredOn,
    note: c.note,
    createdAt: c.createdAt,
  };
}

function presentPayout(p: PayoutRecord): PayoutEntry {
  const acc = findAccount(p.accountId);
  const firm = findFirm(acc.firmId);
  const rateDate = p.paidOn ?? p.requestedOn;
  const split = splitRowForDate(acc, rateDate);
  return {
    id: p.id,
    accountId: p.accountId,
    accountName: acc.name,
    firmId: acc.firmId,
    firmName: firm.name,
    requestedOn: p.requestedOn,
    paidOn: p.paidOn,
    grossCents: p.grossCents,
    netCents: p.netCents,
    status: p.status,
    note: p.note,
    createdAt: p.createdAt,
    expectedNetCents: computeAfterSplit(p.grossCents, split.splitBps),
    expectedSplitBps: split.splitBps,
    actualRatioBps: p.status === 'paid' && p.netCents !== null ? Math.round((p.netCents / p.grossCents) * 10000) : null,
  };
}

function presentManual(m: ManualRecord): ManualPnlEntry {
  const acc = state.accounts.find((a) => a.id === m.accountId);
  return { ...m, accountName: acc?.name ?? '—' };
}

/* ------------------------------------------------------------------ */
/* Daily P&L & metrics                                                 */
/* ------------------------------------------------------------------ */

interface Coverage {
  min: string;
  max: string;
}
function ledgerCoverage(accountId: string): Coverage[] {
  const batchType = new Map(state.batches.map((b) => [b.id, b]));
  const grouped = new Map<string, Coverage>();
  for (const ev of state.cashEvents) {
    if (ev.accountId !== accountId) continue;
    const batch = batchType.get(ev.batchId);
    if (!batch || batch.status !== 'committed' || batch.reportType !== 'cash_history') continue;
    const cur = grouped.get(ev.batchId);
    if (!cur) grouped.set(ev.batchId, { min: ev.tradeDate, max: ev.tradeDate });
    else {
      if (ev.tradeDate < cur.min) cur.min = ev.tradeDate;
      if (ev.tradeDate > cur.max) cur.max = ev.tradeDate;
    }
  }
  return Array.from(grouped.values());
}

function computeAccountDaily(acc: MockAccount): DailyPnlRow[] {
  interface Bucket {
    gross: number;
    commission: number;
    adjustment: number;
    manual: number;
    other: number;
    sources: Set<PnlSource>;
    estimated: boolean;
    hasActivity: boolean;
  }
  const buckets = new Map<string, Bucket>();
  const get = (date: string): Bucket => {
    let b = buckets.get(date);
    if (!b) {
      b = { gross: 0, commission: 0, adjustment: 0, manual: 0, other: 0, sources: new Set(), estimated: false, hasActivity: false };
      buckets.set(date, b);
    }
    return b;
  };

  for (const ev of state.cashEvents) {
    if (ev.accountId !== acc.id) continue;
    if (ev.kind === 'funding' || ev.kind === 'transfer' || ev.kind === 'ignore') continue;
    const b = get(ev.tradeDate);
    b.hasActivity = true;
    b.sources.add('ledger');
    if (ev.kind === 'trade_pnl') b.gross += ev.deltaCents;
    else if (ev.kind === 'commission') b.commission += ev.deltaCents;
    else if (ev.kind === 'adjustment') b.adjustment += ev.deltaCents;
    else b.other += ev.deltaCents;
  }

  for (const m of state.manual) {
    if (m.accountId !== acc.id) continue;
    const b = get(m.tradeDate);
    b.hasActivity = true;
    b.sources.add('manual');
    b.manual += m.amountCents;
  }

  // Performance-only fallback for dates not covered by committed Cash History.
  const coverage = ledgerCoverage(acc.id);
  const isCovered = (date: string) => coverage.some((c) => c.min <= date && date <= c.max);
  for (const t of state.trades) {
    if (t.accountId !== acc.id) continue;
    if (isCovered(t.tradeDate)) continue;
    const b = get(t.tradeDate);
    b.hasActivity = true;
    b.sources.add('trades');
    b.gross += t.pnlCents;
    b.estimated = true;
  }

  const rows: DailyPnlRow[] = [];
  for (const [date, b] of buckets) {
    if (!b.hasActivity) continue;
    const pre = b.gross + b.commission + b.adjustment + b.manual + b.other;
    const split = splitRowForDate(acc, date);
    rows.push({
      date,
      accountId: acc.id,
      preSplitCents: pre,
      afterSplitCents: computeAfterSplit(pre, split.splitBps),
      grossTradePnlCents: b.gross,
      commissionCents: b.commission,
      adjustmentCents: b.adjustment,
      manualPnlCents: b.manual,
      otherCents: b.other,
      effectiveSplitBps: split.splitBps,
      isEstimated: b.estimated,
      sources: Array.from(b.sources),
    });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return rows;
}

function inRange(date: string, from?: string | null, to?: string | null): boolean {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function costContribution(c: CostRecord): number {
  return c.category === 'refund' ? -c.amountCents : c.amountCents;
}

function summarize(
  rows: DailyPnlRow[],
  costs: CostRecord[],
  payouts: PayoutRecord[],
  from: string | null,
  to: string | null,
): MetricSummary {
  const totalCosts = sum(costs.map(costContribution));
  const paid = payouts.filter((p) => p.status === 'paid');
  const pending = payouts.filter((p) => p.status === 'pending');
  const paidOut = sum(paid.map((p) => p.netCents ?? 0));
  const paidOutGross = sum(paid.map((p) => p.grossCents));
  const pendingOut = sum(pending.map((p) => p.grossCents));
  const gross = sum(rows.map((r) => r.grossTradePnlCents));
  const commission = sum(rows.map((r) => r.commissionCents));
  const adjustment = sum(rows.map((r) => r.adjustmentCents));
  const manual = sum(rows.map((r) => r.manualPnlCents));
  const other = sum(rows.map((r) => r.otherCents));
  const pre = sum(rows.map((r) => r.preSplitCents));
  const after = sum(rows.map((r) => r.afterSplitCents));
  return {
    from,
    to,
    totalCostsCents: totalCosts,
    paidOutCents: paidOut,
    pendingOutCents: pendingOut,
    cashNetCents: paidOut - totalCosts,
    paidOutGrossCents: paidOutGross,
    grossTradePnlCents: gross,
    commissionCents: commission,
    adjustmentCents: adjustment,
    manualPnlCents: manual,
    otherCents: other,
    preSplitPnlCents: pre,
    afterSplitPnlCents: after,
    preSplitNetCents: pre - totalCosts,
    afterSplitNetCents: after - totalCosts,
    tradingDays: rows.length,
    profitableDays: rows.filter((r) => r.preSplitCents > 0).length,
    lossDays: rows.filter((r) => r.preSplitCents < 0).length,
    hasEstimatedDays: rows.some((r) => r.isEstimated),
  };
}

function accountScopedData(acc: MockAccount) {
  const costs = state.costs.filter((c) => c.accountId === acc.id);
  const payouts = state.payouts.filter((p) => p.accountId === acc.id);
  const dailyRows = computeAccountDaily(acc);
  return { costs, payouts, dailyRows };
}

function latestBalance(accountId: string): { cents: number | null; date: string | null } {
  const events = state.cashEvents.filter((e) => e.accountId === accountId);
  if (events.length === 0) return { cents: null, date: null };
  events.sort((a, b) => {
    const byTime = a.occurredAt.localeCompare(b.occurredAt);
    if (byTime !== 0) return byTime;
    const bySeq = a.seq - b.seq;
    if (bySeq !== 0) return bySeq;
    return a.externalId.localeCompare(b.externalId, undefined, { numeric: true });
  });
  const last = events[events.length - 1];
  return { cents: last.balanceAfterCents, date: last.tradeDate };
}

function buildAccountSummary(acc: MockAccount): AccountSummary {
  const { costs, payouts, dailyRows } = accountScopedData(acc);
  const summary = summarize(dailyRows, costs, payouts, null, null);
  const bal = latestBalance(acc.id);
  const trades = state.trades.filter((t) => t.accountId === acc.id);
  const dates = [
    ...dailyRows.map((r) => r.date),
    ...costs.map((c) => c.incurredOn),
    ...payouts.map((p) => p.paidOn ?? p.requestedOn),
    ...trades.map((t) => t.tradeDate),
  ].filter(Boolean);
  dates.sort();
  return {
    ...toBasic(acc),
    summary,
    latestBalanceCents: bal.cents,
    latestBalanceDate: bal.date,
    tradeCount: trades.length,
    winTradeCount: trades.filter((t) => t.pnlCents > 0).length,
    lastActivityDate: dates.length > 0 ? dates[dates.length - 1] : null,
  };
}

function aggregateDaily(rows: DailyPnlRow[]): DailyPnlRow[] {
  const map = new Map<string, DailyPnlRow>();
  for (const r of rows) {
    let agg = map.get(r.date);
    if (!agg) {
      agg = {
        date: r.date,
        preSplitCents: 0,
        afterSplitCents: 0,
        grossTradePnlCents: 0,
        commissionCents: 0,
        adjustmentCents: 0,
        manualPnlCents: 0,
        otherCents: 0,
        effectiveSplitBps: null,
        isEstimated: false,
        sources: [],
      };
      map.set(r.date, agg);
    }
    agg.preSplitCents += r.preSplitCents;
    agg.afterSplitCents += r.afterSplitCents;
    agg.grossTradePnlCents += r.grossTradePnlCents;
    agg.commissionCents += r.commissionCents;
    agg.adjustmentCents += r.adjustmentCents;
    agg.manualPnlCents += r.manualPnlCents;
    agg.otherCents += r.otherCents;
    agg.isEstimated = agg.isEstimated || r.isEstimated;
    agg.sources = uniq([...agg.sources, ...r.sources]);
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

function getBootstrap(): BootstrapResponse {
  const accounts = state.accounts.map(toBasic);
  return {
    firms: state.firms.map((f) => ({ ...f })),
    accountTypes: state.accountTypes.map((t) => ({ ...t })),
    accounts,
    counts: {
      accounts: accounts.length,
      activeAccounts: accounts.filter((a) => ['eval', 'funded', 'live'].includes(a.status)).length,
      costs: state.costs.length,
      payouts: state.payouts.length,
      importGroups: state.groups.filter((g) => g.status === 'committed').length,
    },
  };
}

function getDashboard(req: { from?: string | null; to?: string | null } = {}): DashboardResponse {
  const from = req.from ?? null;
  const to = req.to ?? null;

  const allDailyByAccount = new Map<string, DailyPnlRow[]>();
  for (const acc of state.accounts) allDailyByAccount.set(acc.id, computeAccountDaily(acc));
  const allDaily = aggregateDaily(Array.from(allDailyByAccount.values()).flat());
  const dailyPnl = allDaily.filter((r) => inRange(r.date, from, to));

  const firmOfAccount = new Map(state.accounts.map((a) => [a.id, a.firmId]));
  const costsInRange = state.costs.filter((c) => inRange(c.incurredOn, from, to));
  const payoutsInRange = state.payouts.filter((p) => {
    const d = p.status === 'paid' ? p.paidOn : p.requestedOn;
    return d ? inRange(d, from, to) : false;
  });
  const summary = summarize(dailyPnl, costsInRange, payoutsInRange, from, to);

  const cashMap = new Map<string, CashFlowRow>();
  for (const c of costsInRange) {
    const row = cashMap.get(c.incurredOn) ?? { date: c.incurredOn, costsCents: 0, payoutsCents: 0, netCents: 0 };
    row.costsCents += costContribution(c);
    cashMap.set(c.incurredOn, row);
  }
  for (const p of payoutsInRange) {
    if (p.status !== 'paid' || !p.paidOn) continue;
    const row = cashMap.get(p.paidOn) ?? { date: p.paidOn, costsCents: 0, payoutsCents: 0, netCents: 0 };
    row.payoutsCents += p.netCents ?? 0;
    cashMap.set(p.paidOn, row);
  }
  const cashFlows = Array.from(cashMap.values())
    .map((r) => ({ ...r, netCents: r.payoutsCents - r.costsCents }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const firms: FirmBreakdown[] = state.firms.map((firm) => {
    const accs = state.accounts.filter((a) => a.firmId === firm.id);
    const rows = dailyPnl.filter((r) => r.accountId === undefined || firmOfAccount.get(r.accountId) === firm.id);
    // dailyPnl is aggregated without account ids; filter via per-account recomputation.
    const firmDaily = aggregateDaily(
      accs.flatMap((a) => allDailyByAccount.get(a.id) ?? []).filter((r) => inRange(r.date, from, to)),
    );
    void rows;
    const firmCosts = costsInRange.filter((c) => (c.firmId ?? (c.accountId ? firmOfAccount.get(c.accountId) : undefined)) === firm.id);
    const firmPayouts = payoutsInRange.filter((p) => firmOfAccount.get(p.accountId) === firm.id);
    const s = summarize(firmDaily, firmCosts, firmPayouts, from, to);
    return {
      firmId: firm.id,
      name: firm.name,
      accountCount: accs.length,
      activeAccountCount: accs.filter((a) => ['eval', 'funded', 'live'].includes(a.status)).length,
      totalCostsCents: s.totalCostsCents,
      paidOutCents: s.paidOutCents,
      pendingOutCents: s.pendingOutCents,
      cashNetCents: s.cashNetCents,
      preSplitPnlCents: s.preSplitPnlCents,
      afterSplitPnlCents: s.afterSplitPnlCents,
    };
  });

  const accounts = state.accounts.map(buildAccountSummary);

  // dataRange across all data (ignores date filter)
  const allDates: string[] = [
    ...allDaily.map((r) => r.date),
    ...state.costs.map((c) => c.incurredOn),
    ...state.payouts.map((p) => p.paidOn ?? p.requestedOn).filter((d): d is string => !!d),
    ...state.manual.map((m) => m.tradeDate),
    ...state.trades.map((t) => t.tradeDate),
  ];
  allDates.sort();
  const dataRange = { start: allDates[0] ?? null, end: allDates[allDates.length - 1] ?? null };

  const recentActivity: ActivityItem[] = [];
  for (const g of state.groups) {
    const files = state.batches.filter((b) => b.groupId === g.groupId);
    if (files.length === 0) continue;
    const committed = g.status === 'committed';
    const groupImpact = files.some((f) => f.reportType === 'cash_history')
      ? sum(files.filter((f) => f.reportType === 'cash_history').map((f) => f.summary.netPnlCents))
      : sum(files.filter((f) => f.reportType === 'performance').map((f) => f.summary.grossTradePnlCents));
    recentActivity.push({
      id: g.groupId,
      kind: 'import',
      title: committed ? '导入 Tradovate 报表' : '已回滚导入',
      detail: files.map((f) => f.fileName).join('、'),
      date: g.importedAt,
      amountCents: committed ? groupImpact : null,
      accountId: files.find((f) => f.accountId)?.accountId ?? null,
    });
  }
  for (const p of state.payouts) {
    const e = presentPayout(p);
    recentActivity.push({
      id: p.id,
      kind: 'payout',
      title: p.status === 'paid' ? '出金到账' : p.status === 'pending' ? '登记出金申请' : '出金已取消',
      detail: `${e.accountName}${p.note ? ` · ${p.note}` : ''}`,
      date: p.paidOn ?? p.requestedOn,
      amountCents: p.status === 'paid' ? p.netCents : p.grossCents,
      accountId: p.accountId,
    });
  }
  for (const c of state.costs) {
    const e = presentCost(c);
    recentActivity.push({
      id: c.id,
      kind: 'cost',
      title: c.category === 'refund' ? '费用返还' : '记录成本',
      detail: `${e.accountName ?? e.firmName ?? '机构'} · ${COST_LABELS[c.category]}`,
      date: c.incurredOn,
      amountCents: costContribution(c),
      accountId: c.accountId,
    });
  }
  for (const m of state.manual) {
    const e = presentManual(m);
    recentActivity.push({
      id: m.id,
      kind: 'manual_pnl',
      title: '手工收益记录',
      detail: `${e.accountName}${m.note ? ` · ${m.note}` : ''}`,
      date: m.tradeDate,
      amountCents: m.amountCents,
      accountId: m.accountId,
    });
  }
  recentActivity.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  return {
    summary,
    dailyPnl,
    cashFlows,
    firms,
    accounts,
    recentActivity: recentActivity.slice(0, 10),
    dataRange,
  };
}

const COST_LABELS: Record<CostCategory, string> = {
  purchase: '购买账号',
  activation: '激活费用',
  reset: '重置费用',
  monthly: '月费',
  data: '数据 / 平台费',
  other: '其他费用',
  refund: '费用返还',
};

function getAccountDetail(accountId: string): AccountDetail {
  const acc = findAccount(accountId);
  const firm = findFirm(acc.firmId);
  const type = findType(acc.accountTypeId) ?? null;
  const { costs, payouts, dailyRows } = accountScopedData(acc);
  const summary = buildAccountSummary(acc);
  const batchMap = new Map(state.batches.map((b) => [b.id, b]));
  return {
    account: summary,
    firm: { ...firm },
    accountType: type ? { ...type } : null,
    splitRates: sortedSplitRates(acc).map((r) => ({ ...r })),
    dailyPnl: dailyRows,
    costs: costs.map(presentCost).sort((a, b) => b.incurredOn.localeCompare(a.incurredOn)),
    payouts: payouts.map(presentPayout).sort((a, b) => b.requestedOn.localeCompare(a.requestedOn)),
    manualPnl: state.manual
      .filter((m) => m.accountId === accountId)
      .map(presentManual)
      .sort((a, b) => b.tradeDate.localeCompare(a.tradeDate)),
    trades: state.trades
      .filter((t) => t.accountId === accountId)
      .sort((a, b) => b.exitAt.localeCompare(a.exitAt)),
    imports: state.batches
      .filter((b) => b.accountId === accountId || state.cashEvents.some((e) => e.batchId === b.id && e.accountId === accountId))
      .map((b) => ({ ...b, accountName: b.accountId ? (state.accounts.find((a) => a.id === b.accountId)?.name ?? null) : null }))
      .sort((a, b) => b.importedAt.localeCompare(a.importedAt)),
    statusHistory: [...acc.statusHistory].sort((a, b) => b.changedAt.localeCompare(a.changedAt)),
  };
}

function listImports(): ImportGroup[] {
  const groups = [...state.groups].sort((a, b) => b.importedAt.localeCompare(a.importedAt));
  return groups.map((g) => {
    const files = state.batches
      .filter((b) => b.groupId === g.groupId)
      .map((b) => ({
        ...b,
        accountName: b.accountId ? (state.accounts.find((a) => a.id === b.accountId)?.name ?? null) : null,
      }));
    return {
      groupId: g.groupId,
      importedAt: g.importedAt,
      status: g.status,
      files,
      totals: {
        rowCount: sum(files.map((f) => f.rowCount)),
        newCount: sum(files.map((f) => f.newCount)),
        duplicateCount: sum(files.map((f) => f.duplicateCount)),
        errorCount: sum(files.map((f) => f.errorCount)),
      },
    };
  });
}

/* ------------------------------------------------------------------ */
/* Mutations: firms, types, accounts                                   */
/* ------------------------------------------------------------------ */

function validateSplit(bps: number): void {
  assert(Number.isInteger(bps) && bps >= 0 && bps <= 10000, '分成比例必须在 0% 到 100% 之间');
}

function saveFirm(input: SaveFirmInput): Firm {
  const name = (input.name ?? '').trim();
  assert(name.length > 0, '请填写机构名称');
  validateSplit(input.defaultSplitBps);
  const dup = state.firms.find((f) => f.name === name && f.id !== input.id);
  assert(!dup, '已存在同名机构');
  if (input.id) {
    const firm = findFirm(input.id);
    firm.name = name;
    firm.defaultSplitBps = input.defaultSplitBps;
    firm.notes = input.notes ?? '';
    persist();
    return { ...firm };
  }
  const firm: Firm = {
    id: uid('firm'),
    name,
    defaultSplitBps: input.defaultSplitBps,
    notes: input.notes ?? '',
    createdAt: nowIso(),
  };
  state.firms.push(firm);
  persist();
  return { ...firm };
}

function deleteFirm(id: string): { ok: true } {
  findFirm(id);
  assert(!state.accounts.some((a) => a.firmId === id), '该机构下还有账号，无法删除');
  assert(!state.costs.some((c) => c.firmId === id && c.accountId === null), '该机构还有机构级费用记录，无法删除');
  state.accountTypes = state.accountTypes.filter((t) => t.firmId !== id);
  state.firms = state.firms.filter((f) => f.id !== id);
  persist();
  return { ok: true };
}

function saveAccountType(input: SaveAccountTypeInput): AccountType {
  const firm = findFirm(input.firmId);
  const name = (input.name ?? '').trim();
  assert(name.length > 0, '请填写账号类型名称');
  if (input.splitBps !== null && input.splitBps !== undefined) validateSplit(input.splitBps);
  const dup = state.accountTypes.find((t) => t.firmId === firm.id && t.name === name && t.id !== input.id);
  assert(!dup, '该机构下已存在同名账号类型');
  if (input.id) {
    const type = state.accountTypes.find((t) => t.id === input.id);
    assert(type, '账号类型不存在');
    type.name = name;
    type.splitBps = input.splitBps ?? null;
    if (input.sortOrder !== undefined) type.sortOrder = input.sortOrder;
    persist();
    return { ...type };
  }
  const type: AccountType = {
    id: uid('type'),
    firmId: firm.id,
    name,
    splitBps: input.splitBps ?? null,
    sortOrder: input.sortOrder ?? state.accountTypes.filter((t) => t.firmId === firm.id).length,
    createdAt: nowIso(),
  };
  state.accountTypes.push(type);
  persist();
  return { ...type };
}

function deleteAccountType(id: string): { ok: true } {
  const type = findType(id);
  assert(type, '账号类型不存在');
  assert(!state.accounts.some((a) => a.accountTypeId === id), '仍有账号使用该类型，无法删除');
  state.accountTypes = state.accountTypes.filter((t) => t.id !== id);
  persist();
  return { ok: true };
}

function createAccount(input: CreateAccountInput): AccountSummary {
  const firm = findFirm(input.firmId);
  const name = (input.name ?? '').trim();
  assert(name.length > 0, '请填写账号名称');
  assert(Number.isInteger(input.sizeCents) && input.sizeCents > 0, '账号规模必须大于 0');
  assert(isISODate(input.openedOn), '请选择开户日期');
  if (input.accountTypeId) {
    const type = findType(input.accountTypeId);
    assert(type && type.firmId === firm.id, '账号类型不属于所选机构');
  }
  let bps: number;
  let source: SplitSource;
  if (input.initialSplitBps !== null && input.initialSplitBps !== undefined) {
    validateSplit(input.initialSplitBps);
    bps = input.initialSplitBps;
    source = 'account_override';
  } else {
    const resolved = resolveDefaultSplit(firm.id, input.accountTypeId);
    bps = resolved.bps;
    source = resolved.source;
  }
  if (input.initialCost) {
    assert(Number.isInteger(input.initialCost.amountCents) && input.initialCost.amountCents > 0, '购买成本必须大于 0');
    assert(isISODate(input.initialCost.incurredOn), '请选择成本发生日期');
  }
  const id = uid('acc');
  const created = nowIso();
  const acc: MockAccount = {
    id,
    firmId: firm.id,
    accountTypeId: input.accountTypeId ?? null,
    name,
    sizeCents: input.sizeCents,
    status: input.status,
    openedOn: input.openedOn,
    closedOn: input.closedOn ?? null,
    notes: input.notes ?? '',
    createdAt: created,
    aliases: [],
    splitRates: [
      {
        id: uid('split'),
        accountId: id,
        effectiveFrom: input.openedOn,
        splitBps: bps,
        source,
        createdAt: created,
      },
    ],
    statusHistory: [{ id: uid('st'), accountId: id, status: input.status, changedAt: created }],
  };
  state.accounts.push(acc);
  if (input.initialCost) {
    state.costs.push({
      id: uid('cost'),
      accountId: id,
      firmId: firm.id,
      category: input.initialCost.category ?? 'purchase',
      amountCents: input.initialCost.amountCents,
      incurredOn: input.initialCost.incurredOn,
      note: input.initialCost.note ?? '',
      createdAt: created,
    });
  }
  persist();
  return buildAccountSummary(acc);
}

function updateAccount(input: UpdateAccountInput): AccountSummary {
  const acc = findAccount(input.id);
  const firm = findFirm(input.firmId);
  const name = (input.name ?? '').trim();
  assert(name.length > 0, '请填写账号名称');
  assert(Number.isInteger(input.sizeCents) && input.sizeCents > 0, '账号规模必须大于 0');
  assert(isISODate(input.openedOn), '请选择开户日期');
  if (input.accountTypeId) {
    const type = findType(input.accountTypeId);
    assert(type && type.firmId === firm.id, '账号类型不属于所选机构');
  }
  acc.name = name;
  acc.sizeCents = input.sizeCents;
  acc.openedOn = input.openedOn;
  acc.closedOn = input.closedOn ?? null;
  acc.notes = input.notes ?? '';
  if (acc.firmId !== firm.id) {
    acc.firmId = firm.id;
    // keep account type only if it belongs to the new firm
    if (input.accountTypeId && findType(input.accountTypeId)?.firmId !== firm.id) acc.accountTypeId = null;
    for (const c of state.costs) if (c.accountId === acc.id) c.firmId = firm.id;
  }
  acc.accountTypeId = input.accountTypeId ?? null;
  persist();
  return buildAccountSummary(acc);
}

function setAccountStatus(accountId: string, status: AccountStatus): AccountSummary {
  const acc = findAccount(accountId);
  assert(['eval', 'funded', 'live', 'blown', 'closed'].includes(status), '无效的账号状态');
  if (acc.status !== status) {
    acc.status = status;
    acc.statusHistory.push({ id: uid('st'), accountId, status, changedAt: nowIso() });
    persist();
  }
  return buildAccountSummary(acc);
}

function setAccountSplit(accountId: string, effectiveFrom: string, splitBps: number): AccountSummary {
  const acc = findAccount(accountId);
  assert(isISODate(effectiveFrom), '请选择生效日期');
  validateSplit(splitBps);
  const existing = acc.splitRates.find((r) => r.effectiveFrom === effectiveFrom);
  if (existing) {
    existing.splitBps = splitBps;
    existing.source = 'account_override';
  } else {
    acc.splitRates.push({
      id: uid('split'),
      accountId,
      effectiveFrom,
      splitBps,
      source: 'account_override',
      createdAt: nowIso(),
    });
  }
  persist();
  return buildAccountSummary(acc);
}

function syncSplitDefaults(firmId: string, effectiveFrom: string): { updated: number } {
  findFirm(firmId);
  assert(isISODate(effectiveFrom), '请选择生效日期');
  let updated = 0;
  for (const acc of state.accounts) {
    if (acc.firmId !== firmId) continue;
    const cur = currentSplit(acc);
    if (cur.source === 'account_override') continue;
    const resolved = resolveDefaultSplit(firmId, acc.accountTypeId);
    if (resolved.bps === cur.splitBps && resolved.source === cur.source) continue;
    const existing = acc.splitRates.find((r) => r.effectiveFrom === effectiveFrom);
    if (existing) {
      existing.splitBps = resolved.bps;
      existing.source = resolved.source;
    } else {
      acc.splitRates.push({
        id: uid('split'),
        accountId: acc.id,
        effectiveFrom,
        splitBps: resolved.bps,
        source: resolved.source,
        createdAt: nowIso(),
      });
    }
    updated += 1;
  }
  persist();
  return { updated };
}

function deleteAccount(accountId: string): { ok: true } {
  findAccount(accountId);
  const batchIds = new Set(state.batches.filter((b) => b.accountId === accountId).map((b) => b.id));
  const cashBatchIds = new Set(state.cashEvents.filter((e) => e.accountId === accountId).map((e) => e.batchId));
  const tradeBatchIds = new Set(state.trades.filter((t) => t.accountId === accountId).map((t) => t.batchId));
  for (const id of [...cashBatchIds, ...tradeBatchIds]) batchIds.add(id);
  state.batches = state.batches.filter((b) => !batchIds.has(b.id));
  state.groups = state.groups.filter((g) => state.batches.some((b) => b.groupId === g.groupId));
  state.cashEvents = state.cashEvents.filter((e) => e.accountId !== accountId);
  state.trades = state.trades.filter((t) => t.accountId !== accountId);
  state.costs = state.costs.filter((c) => c.accountId !== accountId);
  state.payouts = state.payouts.filter((p) => p.accountId !== accountId);
  state.manual = state.manual.filter((m) => m.accountId !== accountId);
  state.accounts = state.accounts.filter((a) => a.id !== accountId);
  persist();
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Costs, payouts, manual P&L                                          */
/* ------------------------------------------------------------------ */

const COST_CATEGORIES: CostCategory[] = ['purchase', 'activation', 'reset', 'monthly', 'data', 'other', 'refund'];

function saveCost(input: SaveCostInput): CostEntry {
  assert(COST_CATEGORIES.includes(input.category), '请选择成本类型');
  assert(Number.isInteger(input.amountCents) && input.amountCents > 0, '金额必须大于 0');
  assert(isISODate(input.incurredOn), '请选择发生日期');
  let firmId: string | null = input.firmId ?? null;
  let accountId: string | null = input.accountId ?? null;
  if (accountId) {
    const acc = findAccount(accountId);
    if (firmId) assert(firmId === acc.firmId, '账号与机构不匹配');
    firmId = acc.firmId;
  } else {
    assert(firmId, '请选择归属账号或机构');
    findFirm(firmId);
  }
  if (input.id) {
    const rec = state.costs.find((c) => c.id === input.id);
    assert(rec, '成本记录不存在');
    Object.assign(rec, {
      accountId,
      firmId,
      category: input.category,
      amountCents: input.amountCents,
      incurredOn: input.incurredOn,
      note: input.note ?? '',
    });
    persist();
    return presentCost(rec);
  }
  const rec: CostRecord = {
    id: uid('cost'),
    accountId,
    firmId,
    category: input.category,
    amountCents: input.amountCents,
    incurredOn: input.incurredOn,
    note: input.note ?? '',
    createdAt: nowIso(),
  };
  state.costs.push(rec);
  persist();
  return presentCost(rec);
}

function savePayout(input: SavePayoutInput): PayoutEntry {
  const acc = findAccount(input.accountId);
  assert(isISODate(input.requestedOn), '请选择申请日期');
  assert(Number.isInteger(input.grossCents) && input.grossCents > 0, '申请出金金额必须大于 0');
  assert(['pending', 'paid', 'cancelled'].includes(input.status), '无效的出金状态');
  let paidOn: string | null = null;
  let netCents: number | null = null;
  if (input.status === 'paid') {
    assert(isISODate(input.paidOn), '已到账的出金需要填写到账日期');
    assert(Number.isInteger(input.netCents) && (input.netCents ?? -1) >= 0, '已到账的出金需要填写实际到账金额');
    assert((input.netCents as number) <= input.grossCents, '实际到账金额不能高于申请金额');
    paidOn = input.paidOn as string;
    netCents = input.netCents as number;
  }
  if (input.id) {
    const rec = state.payouts.find((p) => p.id === input.id);
    assert(rec, '出金记录不存在');
    Object.assign(rec, {
      accountId: acc.id,
      requestedOn: input.requestedOn,
      paidOn,
      grossCents: input.grossCents,
      netCents,
      status: input.status,
      note: input.note ?? '',
    });
    persist();
    return presentPayout(rec);
  }
  const rec: PayoutRecord = {
    id: uid('pay'),
    accountId: acc.id,
    requestedOn: input.requestedOn,
    paidOn,
    grossCents: input.grossCents,
    netCents,
    status: input.status,
    note: input.note ?? '',
    createdAt: nowIso(),
  };
  state.payouts.push(rec);
  persist();
  return presentPayout(rec);
}

function saveManualPnl(input: SaveManualPnlInput): ManualPnlEntry {
  findAccount(input.accountId);
  assert(isISODate(input.tradeDate), '请选择收益日期');
  assert(Number.isInteger(input.amountCents) && input.amountCents !== 0, '金额不能为 0');
  if (input.id) {
    const rec = state.manual.find((m) => m.id === input.id);
    assert(rec, '手工收益记录不存在');
    Object.assign(rec, {
      accountId: input.accountId,
      tradeDate: input.tradeDate,
      amountCents: input.amountCents,
      note: input.note ?? '',
    });
    persist();
    return presentManual(rec);
  }
  const rec: ManualRecord = {
    id: uid('pnl'),
    accountId: input.accountId,
    tradeDate: input.tradeDate,
    amountCents: input.amountCents,
    note: input.note ?? '',
    createdAt: nowIso(),
  };
  state.manual.push(rec);
  persist();
  return presentManual(rec);
}

/* ------------------------------------------------------------------ */
/* Tradovate CSV parsing                                               */
/* ------------------------------------------------------------------ */

function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\n') {
      row.push(cur.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cur = '';
    } else cur += ch;
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function hashText(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function parseUsTimestamp(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const [month, day, year, hh, mm, ss] = [Number(m[1]), Number(m[2]), Number(m[3]), m[4], m[5], m[6]];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${hh}:${mm}:${ss}`;
}

function parseDurationSec(s: string): number {
  let total = 0;
  const re = /(\d+)\s*(h|hr|hour|min|m|sec|s)/gi;
  let m: RegExpExecArray | null;
  let matched = false;
  while ((m = re.exec(s)) !== null) {
    matched = true;
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit.startsWith('h')) total += n * 3600;
    else if (unit === 'min' || unit === 'm') total += n * 60;
    else total += n;
  }
  return matched ? total : 0;
}

interface ParsedPerfTrade {
  symbol: string;
  buyFillId: string;
  sellFillId: string;
  qty: number;
  buyPrice: string;
  sellPrice: string;
  pnlCents: number;
  boughtAt: string;
  soldAt: string;
  exitAt: string;
  durationSec: number;
}

function parsePerfContent(content: string): { ok: boolean; trades: ParsedPerfTrade[]; errors: string[]; rowCount: number; missing: string[] } {
  const rows = parseCsv(content);
  if (rows.length === 0) return { ok: false, trades: [], errors: ['文件为空'], rowCount: 0, missing: [] };
  const header = rows[0].map((h) => h.trim());
  const required = ['symbol', 'buyFillId', 'sellFillId', 'qty', 'buyPrice', 'sellPrice', 'pnl', 'boughtTimestamp', 'soldTimestamp'];
  const missing = required.filter((c) => !header.includes(c));
  if (missing.length > 0) return { ok: false, trades: [], errors: [`缺少列：${missing.join(', ')}`], rowCount: Math.max(0, rows.length - 1), missing };
  const idx = (name: string) => header.indexOf(name);
  const trades: ParsedPerfTrade[] = [];
  const errors: string[] = [];
  const dataRows = rows.slice(1);
  dataRows.forEach((r, i) => {
    const line = i + 2;
    const get = (name: string) => (r[idx(name)] ?? '').trim();
    const symbol = get('symbol');
    const qty = Number(get('qty'));
    const pnlStr = get('pnl');
    const pnl = parseMoneyToCents(pnlStr);
    const boughtAt = parseUsTimestamp(get('boughtTimestamp'));
    const soldAt = parseUsTimestamp(get('soldTimestamp'));
    if (!symbol || !Number.isInteger(qty) || qty <= 0 || pnl === null || !boughtAt || !soldAt) {
      errors.push(`第 ${line} 行数据无效`);
      return;
    }
    trades.push({
      symbol,
      buyFillId: get('buyFillId'),
      sellFillId: get('sellFillId'),
      qty,
      buyPrice: get('buyPrice'),
      sellPrice: get('sellPrice'),
      pnlCents: pnl,
      boughtAt,
      soldAt,
      exitAt: boughtAt > soldAt ? boughtAt : soldAt,
      durationSec: parseDurationSec(get('duration')),
    });
  });
  return { ok: errors.length === 0, trades, errors, rowCount: dataRows.length, missing: [] };
}

interface ParsedCashRow {
  account: string;
  txId: string;
  occurredAt: string;
  tradeDate: string;
  deltaCents: number;
  balanceAfterCents: number;
  rawType: string;
  currency: string;
  contract: string;
}

function parseCashContent(content: string): {
  ok: boolean;
  rows: ParsedCashRow[];
  errors: string[];
  rowCount: number;
  missing: string[];
  balanceChainOk: boolean;
} {
  const rows = parseCsv(content);
  if (rows.length === 0) return { ok: false, rows: [], errors: ['文件为空'], rowCount: 0, missing: [], balanceChainOk: true };
  const header = rows[0].map((h) => h.trim());
  const required = ['Account', 'Transaction ID', 'Timestamp', 'Date', 'Delta', 'Amount', 'Cash Change Type', 'Currency', 'Contract'];
  const missing = required.filter((c) => !header.includes(c));
  if (missing.length > 0) {
    return { ok: false, rows: [], errors: [`缺少列：${missing.join(', ')}`], rowCount: Math.max(0, rows.length - 1), missing, balanceChainOk: true };
  }
  const idx = (name: string) => header.indexOf(name);
  const parsed: ParsedCashRow[] = [];
  const errors: string[] = [];
  const dataRows = rows.slice(1);
  dataRows.forEach((r, i) => {
    const line = i + 2;
    const get = (name: string) => (r[idx(name)] ?? '').trim();
    const account = get('Account');
    const txId = get('Transaction ID');
    const occurredAt = parseUsTimestamp(get('Timestamp'));
    const tradeDate = get('Date');
    const delta = parseMoneyToCents(get('Delta'));
    const amount = parseMoneyToCents(get('Amount'));
    const rawType = get('Cash Change Type');
    const currency = get('Currency').toUpperCase();
    if (!account || !txId || !occurredAt || !isISODate(tradeDate) || delta === null || amount === null || !rawType) {
      errors.push(`第 ${line} 行数据无效`);
      return;
    }
    if (currency !== 'USD') {
      errors.push(`第 ${line} 行币种 ${currency || '未知'} 不受支持（仅支持 USD）`);
      return;
    }
    parsed.push({ account, txId, occurredAt, tradeDate, deltaCents: delta, balanceAfterCents: amount, rawType, currency, contract: get('Contract') });
  });

  // Balance chain check per account, in file order.
  let balanceChainOk = true;
  const lastByAccount = new Map<string, number>();
  for (const row of parsed) {
    const prev = lastByAccount.get(row.account);
    if (prev !== undefined && prev + row.deltaCents !== row.balanceAfterCents) balanceChainOk = false;
    lastByAccount.set(row.account, row.balanceAfterCents);
  }
  return { ok: errors.length === 0, rows: parsed, errors, rowCount: dataRows.length, missing: [], balanceChainOk };
}

function detectReport(content: string): ReportType | null {
  const rows = parseCsv(content);
  if (rows.length === 0) return null;
  const header = rows[0].map((h) => h.trim());
  if (['buyFillId', 'sellFillId', 'pnl', 'boughtTimestamp', 'soldTimestamp'].every((c) => header.includes(c))) return 'performance';
  if (['Account', 'Transaction ID', 'Timestamp', 'Date', 'Delta', 'Amount', 'Cash Change Type', 'Currency', 'Contract'].every((c) => header.includes(c))) return 'cash_history';
  return null;
}

/* ------------------------------------------------------------------ */
/* Import preview / commit / rollback                                  */
/* ------------------------------------------------------------------ */

interface CashCandidate {
  accountRef: string; // account id or "new:<externalId>"
  externalId: string;
  occurredAt: string;
  tradeDate: string;
  deltaCents: number;
  balanceAfterCents: number;
  kind: CashEventKind;
  rawType: string;
  currency: string;
  contract: string;
}

interface TradeCandidate {
  accountRef: string;
  trade: ParsedPerfTrade;
}

interface PlanFile {
  input: ImportFileInput;
  fileName: string;
  fileHash: string;
  reportType: ReportType | null;
  preview: ImportPreviewFile;
  cashCandidates: CashCandidate[];
  tradeCandidates: TradeCandidate[];
  skipped: number;
}

interface ExternalTarget {
  externalId: string;
  ref: string | null; // existing account id, "new:<externalId>", or null
  mode: 'existing' | 'create' | 'skip' | 'unresolved';
  existingAccountId: string | null;
  existingAccountName: string | null;
  resolution?: ImportRequest['resolutions'] extends Record<string, infer R> | undefined ? R : never;
}

interface ImportPlan {
  files: PlanFile[];
  targets: Map<string, ExternalTarget>;
  preview: ImportPreviewResponse;
}

function emptySummary(): ImportFileSummary {
  return {
    grossTradePnlCents: 0,
    commissionCents: 0,
    adjustmentCents: 0,
    otherCents: 0,
    netPnlCents: 0,
    fundingCents: 0,
    startingBalanceCents: null,
    endingBalanceCents: null,
    balanceChainOk: null,
    tradeCount: 0,
    winTradeCount: 0,
    matchedTrades: 0,
    unmatchedTrades: 0,
    zeroPnlTrades: 0,
  };
}

function buildImportPlan(req: ImportRequest): ImportPlan {
  const filesInput = (req.files ?? []).filter((f) => f.fileName && typeof f.content === 'string');
  assert(filesInput.length > 0, '请选择要导入的 CSV 文件');
  const resolutions = req.resolutions ?? {};
  const typeMappings = req.typeMappings ?? {};

  // Parse all files up front.
  const parsedFiles = filesInput.map((input) => {
    const fileHash = hashText(input.content);
    const reportType = detectReport(input.content);
    return { input, fileName: input.fileName, fileHash, reportType };
  });

  // 1) External accounts from Cash History files.
  const targets = new Map<string, ExternalTarget>();
  const externalInfo = new Map<string, { currency: string; rowCount: number; min: string | null; max: string | null }>();
  for (const pf of parsedFiles) {
    if (pf.reportType !== 'cash_history') continue;
    const parsed = parseCashContent(pf.input.content);
    for (const row of parsed.rows) {
      const info = externalInfo.get(row.account) ?? { currency: row.currency, rowCount: 0, min: null, max: null };
      info.rowCount += 1;
      if (!info.min || row.tradeDate < info.min) info.min = row.tradeDate;
      if (!info.max || row.tradeDate > info.max) info.max = row.tradeDate;
      externalInfo.set(row.account, info);
    }
  }
  for (const [externalId, info] of externalInfo) {
    const existingAcc = aliasAccount(externalId);
    const resolution = resolutions[externalId];
    if (resolution) {
      if (resolution.mode === 'existing') {
        const acc = state.accounts.find((a) => a.id === resolution.accountId);
        targets.set(externalId, {
          externalId,
          ref: acc ? acc.id : null,
          mode: acc ? 'existing' : 'unresolved',
          existingAccountId: existingAcc?.id ?? null,
          existingAccountName: existingAcc?.name ?? null,
          resolution,
        });
      } else if (resolution.mode === 'create') {
        targets.set(externalId, {
          externalId,
          ref: `new:${externalId}`,
          mode: 'create',
          existingAccountId: existingAcc?.id ?? null,
          existingAccountName: existingAcc?.name ?? null,
          resolution,
        });
      } else {
        targets.set(externalId, {
          externalId,
          ref: null,
          mode: 'skip',
          existingAccountId: existingAcc?.id ?? null,
          existingAccountName: existingAcc?.name ?? null,
          resolution,
        });
      }
    } else if (existingAcc) {
      targets.set(externalId, {
        externalId,
        ref: existingAcc.id,
        mode: 'existing',
        existingAccountId: existingAcc.id,
        existingAccountName: existingAcc.name,
      });
    } else {
      targets.set(externalId, {
        externalId,
        ref: null,
        mode: 'unresolved',
        existingAccountId: null,
        existingAccountName: null,
      });
    }
    void info;
  }

  // 2) Unknown cash types across all files.
  const unknownMap = new Map<string, { rawType: string; count: number; totalCents: number }>();
  for (const pf of parsedFiles) {
    if (pf.reportType !== 'cash_history') continue;
    const parsed = parseCashContent(pf.input.content);
    for (const row of parsed.rows) {
      if (KNOWN_TYPES[row.rawType]) continue;
      const mapped = typeMappings[row.rawType];
      if (mapped === 'ignore') continue;
      if (!mapped) {
        const u = unknownMap.get(row.rawType) ?? { rawType: row.rawType, count: 0, totalCents: 0 };
        u.count += 1;
        u.totalCents += row.deltaCents;
        unknownMap.set(row.rawType, u);
      }
    }
  }

  // 3) Build file plans.
  const files: PlanFile[] = [];
  const committedHashes = new Set(state.batches.filter((b) => b.status === 'committed').map((b) => b.fileHash));
  const accountRefName = (ref: string): string => {
    if (ref.startsWith('new:')) {
      const ext = ref.slice(4);
      const target = targets.get(ext);
      if (target && target.resolution?.mode === 'create') return target.resolution.name;
      return ext;
    }
    return state.accounts.find((a) => a.id === ref)?.name ?? '—';
  };

  // Collect ALL cash candidates up front so Performance matching is file-order independent.
  const sharedExistingIds = new Map<string, Set<string>>();
  const cashCandidatesByFile = new Map<string, CashCandidate[]>();
  for (const pf of parsedFiles) {
    if (pf.reportType !== 'cash_history') continue;
    const parsed = parseCashContent(pf.input.content);
    cashCandidatesByFile.set(
      pf.fileName,
      buildFileCashCandidates(parsed, targets, typeMappings, committedHashes.has(pf.fileHash), sharedExistingIds),
    );
  }
  const allCashCandidates: CashCandidate[] = Array.from(cashCandidatesByFile.values()).flat();
  const existingTradePnlRefs = state.cashEvents
    .filter((e) => e.kind === 'trade_pnl')
    .map((e) => ({
      accountRef: e.accountId,
      contract: e.contract,
      occurredAt: e.occurredAt,
      deltaCents: e.deltaCents,
      tradeDate: e.tradeDate,
    }));
  const cashForMatchingBase = [
    ...allCashCandidates.filter((c) => c.kind === 'trade_pnl'),
    ...existingTradePnlRefs,
  ];

  for (const pf of parsedFiles) {
    const { input, fileName, fileHash, reportType } = pf;
    const alreadyImported = committedHashes.has(fileHash);
    const warnings: string[] = [];
    const errors: string[] = [];
    const previewBase: ImportPreviewFile = {
      fileName,
      fileHash,
      reportType,
      periodStart: null,
      periodEnd: null,
      rowCount: 0,
      newCount: 0,
      duplicateCount: 0,
      skippedCount: 0,
      errorCount: 0,
      accountExternalId: null,
      resolvedAccountId: null,
      resolvedAccountName: null,
      needsAccount: false,
      alreadyImported,
      summary: emptySummary(),
      warnings,
      errors,
      dailyPreview: [],
    };

    if (!reportType) {
      errors.push('无法识别该文件：需要 Tradovate 的 Performance 或 Cash History CSV');
      previewBase.errorCount = 1;
      files.push({ input, fileName, fileHash, reportType: null, preview: previewBase, cashCandidates: [], tradeCandidates: [], skipped: 0 });
      continue;
    }

    if (reportType === 'cash_history') {
      const parsed = parseCashContent(input.content);
      previewBase.rowCount = parsed.rowCount;
      previewBase.errors.push(...parsed.errors);
      previewBase.errorCount = parsed.errors.length;
      if (alreadyImported) warnings.push('该文件与已导入文件完全相同，不会重复记账');
      if (parsed.balanceChainOk === false) warnings.push('余额链不连续：可能只导出了部分日期区间，请核对余额');
      const extIds = uniq(parsed.rows.map((r) => r.account));
      previewBase.accountExternalId = extIds.length === 1 ? extIds[0] : null;

      const existingIdsByAccount = new Map<string, Set<string>>();
      const pendingNewIds = new Set<string>();
      let skipped = 0;
      let duplicates = 0;
      let unknownPending = 0;
      const dayMap = new Map<string, number>();
      let gross = 0;
      let commission = 0;
      let adjustment = 0;
      let other = 0;
      let funding = 0;

      // balance start/end per file (first/last row overall for single-account; aggregated if multiple)
      if (parsed.rows.length > 0) {
        previewBase.summary.startingBalanceCents = parsed.rows[0].balanceAfterCents - parsed.rows[0].deltaCents;
        previewBase.summary.endingBalanceCents = parsed.rows[parsed.rows.length - 1].balanceAfterCents;
        previewBase.summary.balanceChainOk = parsed.balanceChainOk;
        const dates = parsed.rows.map((r) => r.tradeDate).sort();
        previewBase.periodStart = dates[0];
        previewBase.periodEnd = dates[dates.length - 1];
      }

      let resolvedRefs = new Set<string>();
      for (const row of parsed.rows) {
        const target = targets.get(row.account);
        if (!target || target.mode === 'unresolved') continue;
        resolvedRefs.add(target.ref ?? 'skip');
      }
      if (resolvedRefs.size === 1) {
        const ref = Array.from(resolvedRefs)[0];
        if (ref && ref !== 'skip') {
          previewBase.resolvedAccountId = ref;
          previewBase.resolvedAccountName = accountRefName(ref);
        }
      }

      if (!alreadyImported) {
        for (const row of parsed.rows) {
          const target = targets.get(row.account);
          if (!target || target.mode === 'unresolved') continue;
          if (target.mode === 'skip' || !target.ref) {
            skipped += 1;
            continue;
          }
          const kind = KNOWN_TYPES[row.rawType] ?? typeMappings[row.rawType];
          if (!kind) {
            unknownPending += 1;
            continue;
          }
          if (kind === 'ignore') {
            skipped += 1;
            continue;
          }
          if (target.mode === 'existing') {
            let ids = existingIdsByAccount.get(target.ref);
            if (!ids) {
              ids = new Set(state.cashEvents.filter((e) => e.accountId === target.ref).map((e) => e.externalId));
              existingIdsByAccount.set(target.ref, ids);
            }
            if (ids.has(row.txId) || pendingNewIds.has(`${target.ref}|${row.txId}`)) {
              duplicates += 1;
              continue;
            }
          }
          pendingNewIds.add(`${target.ref}|${row.txId}`);
          // per-file stats
          previewBase.newCount += 1;
          if (kind === 'trade_pnl') {
            gross += row.deltaCents;
            dayMap.set(row.tradeDate, (dayMap.get(row.tradeDate) ?? 0) + row.deltaCents);
          } else if (kind === 'commission') {
            commission += row.deltaCents;
            dayMap.set(row.tradeDate, (dayMap.get(row.tradeDate) ?? 0) + row.deltaCents);
          } else if (kind === 'adjustment') {
            adjustment += row.deltaCents;
            dayMap.set(row.tradeDate, (dayMap.get(row.tradeDate) ?? 0) + row.deltaCents);
          } else if (kind === 'other_fee' || kind === 'other_income') {
            other += row.deltaCents;
            dayMap.set(row.tradeDate, (dayMap.get(row.tradeDate) ?? 0) + row.deltaCents);
          } else if (kind === 'funding' || kind === 'transfer') {
            funding += row.deltaCents;
          }
        }
      } else {
        duplicates = parsed.rows.length;
      }
      if (unknownPending > 0) warnings.push(`${unknownPending} 行使用了未识别的 Cash Change Type，需指定归类后才能导入`);
      previewBase.duplicateCount = duplicates;
      previewBase.skippedCount = skipped;
      previewBase.summary.grossTradePnlCents = gross;
      previewBase.summary.commissionCents = commission;
      previewBase.summary.adjustmentCents = adjustment;
      previewBase.summary.otherCents = other;
      previewBase.summary.fundingCents = funding;
      previewBase.summary.netPnlCents = gross + commission + adjustment + other;
      previewBase.dailyPreview = Array.from(dayMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(0, 20)
        .map(([date, amountCents]) => ({ date, label: date, amountCents }));

      files.push({
        input,
        fileName,
        fileHash,
        reportType,
        preview: previewBase,
        cashCandidates: cashCandidatesByFile.get(fileName) ?? [],
        tradeCandidates: [],
        skipped,
      });
      continue;
    }

    // ---------- Performance ----------
    const parsed = parsePerfContent(input.content);
    previewBase.rowCount = parsed.rowCount;
    previewBase.errors.push(...parsed.errors);
    previewBase.errorCount = parsed.errors.length;
    if (alreadyImported) warnings.push('该文件与已导入文件完全相同，不会重复记账');
    if (parsed.trades.length > 0) {
      const exitDates = parsed.trades.map((t) => t.exitAt.slice(0, 10)).sort();
      previewBase.periodStart = exitDates[0];
      previewBase.periodEnd = exitDates[exitDates.length - 1];
    }

    // Determine target account.
    let targetRef: string | null = null;
    const explicit = req.performanceAssignments?.[fileName];
    if (explicit) {
      if (explicit.startsWith('new:')) {
        const ext = explicit.slice(4);
        const target = targets.get(ext);
        if (target && target.mode === 'create' && target.ref) targetRef = target.ref;
      } else if (state.accounts.some((a) => a.id === explicit)) {
        targetRef = explicit;
      }
    }
    if (!targetRef) {
      const possible = new Set<string>();
      for (const t of targets.values()) {
        if (t.ref && t.mode !== 'skip') possible.add(t.ref);
      }
      if (possible.size === 1) targetRef = Array.from(possible)[0];
    }
    if (targetRef) {
      previewBase.resolvedAccountId = targetRef;
      previewBase.resolvedAccountName = accountRefName(targetRef);
    } else {
      previewBase.needsAccount = true;
      // For preview counts, assume a new account target if none resolved; rows still count as potential.
      targetRef = `new:unassigned`;
    }

    const existingTradeKeys = new Set<string>();
    if (!targetRef.startsWith('new:')) {
      for (const t of state.trades) if (t.accountId === targetRef) existingTradeKeys.add(`${t.buyFillId}|${t.sellFillId}`);
    }
    const seen = new Set<string>();
    let newCount = 0;
    let duplicates = 0;
    let skipped = 0;
    let gross = 0;
    let wins = 0;
    let zero = 0;
    let matched = 0;
    const dayMap = new Map<string, number>();
    const tradeCandidates: TradeCandidate[] = [];
    const cashForMatching = cashForMatchingBase;

    if (alreadyImported) duplicates = parsed.trades.length;
    else {
      for (const trade of parsed.trades) {
        const key = `${trade.buyFillId}|${trade.sellFillId}`;
        if (existingTradeKeys.has(key) || seen.has(key)) {
          duplicates += 1;
          continue;
        }
        seen.add(key);
        const matchedEvent = cashForMatching.find(
          (c) => c.accountRef === targetRef && c.contract === trade.symbol && c.occurredAt === trade.exitAt && c.deltaCents === trade.pnlCents,
        );
        const tradeDate = matchedEvent?.tradeDate ?? trade.exitAt.slice(0, 10);
        if (matchedEvent) matched += 1;
        tradeCandidates.push({ accountRef: targetRef, trade });
        newCount += 1;
        gross += trade.pnlCents;
        if (trade.pnlCents > 0) wins += 1;
        if (trade.pnlCents === 0) zero += 1;
        dayMap.set(tradeDate, (dayMap.get(tradeDate) ?? 0) + trade.pnlCents);
      }
    }
    previewBase.newCount = newCount;
    previewBase.duplicateCount = duplicates;
    previewBase.skippedCount = skipped;
    previewBase.summary = {
      ...previewBase.summary,
      grossTradePnlCents: gross,
      netPnlCents: gross,
      tradeCount: newCount,
      winTradeCount: wins,
      matchedTrades: matched,
      unmatchedTrades: newCount - matched,
      zeroPnlTrades: zero,
    };
    previewBase.dailyPreview = Array.from(dayMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(0, 20)
      .map(([date, amountCents]) => ({ date, label: date, amountCents }));
    if (!targetRef.startsWith('new:') && targetRef !== 'new:unassigned') {
      // matching is meaningful only when bound
    } else if (targetRef === 'new:unassigned') {
      warnings.push('请选择该 Performance 文件对应的账号');
    }
    // Matching against new cash events only valid when the account binding matches. For unassigned,
    // reset matched stats to 0 to avoid claiming reconciliation.
    if (targetRef === 'new:unassigned') {
      previewBase.summary.matchedTrades = 0;
      previewBase.summary.unmatchedTrades = newCount;
    }
    files.push({ input, fileName, fileHash, reportType, preview: previewBase, cashCandidates: [], tradeCandidates, skipped });
  }

  // 4) External account list & blocking reasons.
  const externalAccounts = Array.from(targets.values()).map((t) => {
    const info = externalInfo.get(t.externalId);
    return {
      externalId: t.externalId,
      existingAccountId: t.existingAccountId,
      existingAccountName: t.existingAccountName,
      currency: info?.currency ?? 'USD',
      rowCount: info?.rowCount ?? 0,
      periodStart: info?.min ?? null,
      periodEnd: info?.max ?? null,
      suggestedName: t.existingAccountName ?? `Tradovate · ${t.externalId.slice(-6)}`,
    };
  });
  const sortedExternalAccounts = externalAccounts.sort((a, b) => a.externalId.localeCompare(b.externalId));
  const externalAccountResolved = (externalId: string): string | null => {
    const target = targets.get(externalId);
    if (!target || target.mode === 'unresolved') return null;
    if (target.mode === 'skip') return 'skip';
    return target.ref;
  };
  void externalAccountResolved;

  const unknownCashTypes = Array.from(unknownMap.values()).sort((a, b) => b.count - a.count);
  const blockingReasons: string[] = [];
  const globalWarnings: string[] = [];
  const globalErrors: string[] = [];

  for (const f of files) {
    if (!f.reportType) blockingReasons.push(`${f.fileName}：无法识别报表类型`);
    else if (f.preview.errors.length > 0) blockingReasons.push(`${f.fileName}：有 ${f.preview.errors.length} 行无法解析`);
    if (f.preview.needsAccount) blockingReasons.push(`请为 ${f.fileName} 选择目标账号`);
    if (f.preview.periodStart && f.preview.periodEnd) {
      // no-op, periods already set
    }
  }
  for (const t of targets.values()) {
    if (t.mode === 'unresolved') blockingReasons.push(`请为 Tradovate 账号 ${t.externalId} 指定归属账号、新建账号或跳过`);
    if (t.mode === 'create' && t.resolution?.mode === 'create') {
      const r = t.resolution;
      if (!r.name?.trim()) blockingReasons.push(`请填写 Tradovate 账号 ${t.externalId} 的新账号名称`);
      if (!r.firmId || !state.firms.some((f) => f.id === r.firmId)) blockingReasons.push(`请为 Tradovate 账号 ${t.externalId} 选择机构`);
      if (!Number.isInteger(r.sizeCents) || r.sizeCents <= 0) blockingReasons.push(`请填写 Tradovate 账号 ${t.externalId} 的账号规模`);
    }
    if (t.mode === 'existing' && !t.ref) blockingReasons.push(`Tradovate 账号 ${t.externalId} 关联的账号不存在`);
  }
  for (const u of unknownCashTypes) blockingReasons.push(`请为未识别的资金类型「${u.rawType}」指定归类`);

  // No-double-count totals: Cash History is authoritative for every account it covers in this
  // request; Performance adds to totals only when its target is not covered by Cash History.
  const coveredRefs = new Set<string>();
  for (const t of targets.values()) if (t.mode !== 'skip' && t.ref) coveredRefs.add(t.ref);
  const cashFiles = files.filter((f) => f.reportType === 'cash_history');
  const perfOnlyFiles = files.filter((f) => {
    if (f.reportType !== 'performance' || f.preview.needsAccount) return false;
    const refs = new Set<string>();
    if (f.preview.resolvedAccountId) refs.add(f.preview.resolvedAccountId);
    for (const c of f.tradeCandidates) refs.add(c.accountRef);
    if (refs.size === 0) return false;
    for (const ref of refs) if (coveredRefs.has(ref)) return false;
    return true;
  });
  const totalsGross =
    sum(cashFiles.map((f) => f.preview.summary.grossTradePnlCents)) +
    sum(perfOnlyFiles.map((f) => f.preview.summary.grossTradePnlCents));
  const totalsCommission = sum(cashFiles.map((f) => f.preview.summary.commissionCents));
  const totalsAdjustment = sum(cashFiles.map((f) => f.preview.summary.adjustmentCents));
  const totalsOther = sum(cashFiles.map((f) => f.preview.summary.otherCents));
  const totals = {
    rowCount: sum(files.map((f) => f.preview.rowCount)),
    newRows: sum(files.map((f) => f.preview.newCount)),
    duplicateRows: sum(files.map((f) => f.preview.duplicateCount)),
    skippedRows: sum(files.map((f) => f.preview.skippedCount)),
    errorRows: sum(files.map((f) => f.preview.errorCount)),
    newCashEvents: sum(cashFiles.map((f) => f.preview.newCount)),
    newTrades: sum(files.filter((f) => f.reportType === 'performance').map((f) => f.preview.newCount)),
    grossTradePnlCents: totalsGross,
    commissionCents: totalsCommission,
    adjustmentCents: totalsAdjustment,
    otherCents: totalsOther,
    netPnlCents: totalsGross + totalsCommission + totalsAdjustment + totalsOther,
  };
  if (totals.newRows === 0) blockingReasons.push('没有可导入的新记录（可能已导入过，或所有账号被跳过）');

  const preview: ImportPreviewResponse = {
    files: files.map((f) => f.preview),
    externalAccounts: sortedExternalAccounts,
    unknownCashTypes,
    totals,
    warnings: globalWarnings,
    errors: globalErrors,
    canCommit: blockingReasons.length === 0,
    blockingReasons,
  };

  return { files, targets, preview };
}

/** Build this file's new cash candidates in the same order/logic as the preview counting pass. */
function buildFileCashCandidates(
  parsed: ReturnType<typeof parseCashContent>,
  targets: Map<string, ExternalTarget>,
  typeMappings: Record<string, CashEventKind>,
  alreadyImported: boolean,
  existingIdsByAccount: Map<string, Set<string>>,
): CashCandidate[] {
  if (alreadyImported) return [];
  const out: CashCandidate[] = [];
  const pendingNewIds = new Set<string>();
  for (const row of parsed.rows) {
    const target = targets.get(row.account);
    if (!target || target.mode === 'unresolved' || target.mode === 'skip' || !target.ref) continue;
    const kind = KNOWN_TYPES[row.rawType] ?? typeMappings[row.rawType];
    if (!kind || kind === 'ignore') continue;
    if (target.mode === 'existing') {
      let ids = existingIdsByAccount.get(target.ref);
      if (!ids) {
        ids = new Set(state.cashEvents.filter((e) => e.accountId === target.ref).map((e) => e.externalId));
        existingIdsByAccount.set(target.ref, ids);
      }
      if (ids.has(row.txId) || pendingNewIds.has(`${target.ref}|${row.txId}`)) continue;
    }
    pendingNewIds.add(`${target.ref}|${row.txId}`);
    out.push({
      accountRef: target.ref,
      externalId: row.txId,
      occurredAt: row.occurredAt,
      tradeDate: row.tradeDate,
      deltaCents: row.deltaCents,
      balanceAfterCents: row.balanceAfterCents,
      kind,
      rawType: row.rawType,
      currency: row.currency,
      contract: row.contract,
    });
  }
  return out;
}

function previewImport(req: ImportRequest): ImportPreviewResponse {
  return buildImportPlan(req).preview;
}

function commitImport(req: ImportRequest): ImportCommitResponse {
  const plan = buildImportPlan(req);
  if (!plan.preview.canCommit) throw new Error(plan.preview.blockingReasons[0] ?? '无法导入，请检查文件');
  const groupId = uid('grp');
  const importedAt = nowIso();

  // 1) Create accounts for `create` resolutions.
  const refMap = new Map<string, string>();
  for (const t of plan.targets.values()) {
    if (t.mode === 'create' && t.resolution && t.resolution.mode === 'create') {
      const r = t.resolution;
      const accountId = uid('acc');
      const openedOn = r.openedOn && isISODate(r.openedOn) ? r.openedOn : earliestDateForExternal(plan, t.externalId) ?? todayISO();
      const resolved = r.initialSplitBps !== null && r.initialSplitBps !== undefined ? { bps: r.initialSplitBps, source: 'account_override' as SplitSource } : resolveDefaultSplit(r.firmId, r.accountTypeId);
      validateSplit(resolved.bps);
      const status = r.status ?? 'funded';
      const acc: MockAccount = {
        id: accountId,
        firmId: r.firmId,
        accountTypeId: r.accountTypeId ?? null,
        name: r.name.trim(),
        sizeCents: r.sizeCents,
        status,
        openedOn,
        closedOn: null,
        notes: '',
        createdAt: importedAt,
        aliases: [{ id: uid('alias'), accountId, provider: 'tradovate', externalId: t.externalId, label: '', createdAt: importedAt }],
        splitRates: [{ id: uid('split'), accountId, effectiveFrom: openedOn, splitBps: resolved.bps, source: resolved.source, createdAt: importedAt }],
        statusHistory: [{ id: uid('st'), accountId, status, changedAt: importedAt }],
      };
      state.accounts.push(acc);
      refMap.set(`new:${t.externalId}`, accountId);
    }
  }
  const resolveRef = (ref: string): string => refMap.get(ref) ?? ref;

  // 2) Persist file batches. Cash History events are inserted before Performance trades so
  //    trade matching never depends on the order files were dropped/selected.
  const createdBatches: ImportBatch[] = [];
  const commitFiles = [...plan.files].sort(
    (a, b) => Number(b.reportType === 'cash_history') - Number(a.reportType === 'cash_history'),
  );
  for (const f of commitFiles) {
    const batchId = uid('bat');
    const filePreview = f.preview;
    const fileAccountRef =
      f.cashCandidates.length > 0 && uniq(f.cashCandidates.map((c) => c.accountRef)).length === 1
        ? f.cashCandidates[0].accountRef
        : f.tradeCandidates.length > 0 && uniq(f.tradeCandidates.map((c) => c.accountRef)).length === 1
          ? f.tradeCandidates[0].accountRef
          : filePreview.resolvedAccountId;
    const accountId = fileAccountRef ? resolveRef(fileAccountRef) : null;

    if (f.reportType === 'cash_history') {
      for (const c of f.cashCandidates) {
        state.seq += 1;
        state.cashEvents.push({
          id: uid('ev'),
          accountId: resolveRef(c.accountRef),
          batchId,
          externalId: c.externalId,
          occurredAt: c.occurredAt,
          tradeDate: c.tradeDate,
          deltaCents: c.deltaCents,
          balanceAfterCents: c.balanceAfterCents,
          kind: c.kind,
          rawType: c.rawType,
          currency: c.currency,
          contract: c.contract,
          seq: state.seq,
        });
      }
    } else if (f.reportType === 'performance') {
      for (const c of f.tradeCandidates) {
        const resolvedAccount = resolveRef(c.accountRef);
        const matchedEvent = state.cashEvents.find(
          (e) =>
            e.accountId === resolvedAccount &&
            e.kind === 'trade_pnl' &&
            e.contract === c.trade.symbol &&
            e.occurredAt === c.trade.exitAt &&
            e.deltaCents === c.trade.pnlCents,
        );
        state.trades.push({
          id: uid('trd'),
          accountId: resolvedAccount,
          batchId,
          buyFillId: c.trade.buyFillId,
          sellFillId: c.trade.sellFillId,
          symbol: c.trade.symbol,
          qty: c.trade.qty,
          buyPrice: c.trade.buyPrice,
          sellPrice: c.trade.sellPrice,
          pnlCents: c.trade.pnlCents,
          boughtAt: c.trade.boughtAt,
          soldAt: c.trade.soldAt,
          exitAt: c.trade.exitAt,
          durationSec: c.trade.durationSec,
          tradeDate: matchedEvent?.tradeDate ?? c.trade.exitAt.slice(0, 10),
          matchedLedger: !!matchedEvent,
        });
      }
    }

    const batch: ImportBatch = {
      id: batchId,
      groupId,
      fileName: f.fileName,
      fileHash: f.fileHash,
      reportType: f.reportType as ReportType,
      accountId,
      accountName: accountId ? (state.accounts.find((a) => a.id === accountId)?.name ?? null) : null,
      importedAt,
      periodStart: filePreview.periodStart,
      periodEnd: filePreview.periodEnd,
      rowCount: filePreview.rowCount,
      newCount: filePreview.newCount,
      duplicateCount: filePreview.duplicateCount,
      errorCount: filePreview.errorCount,
      status: 'committed',
      rolledBackAt: null,
      summary: filePreview.summary,
    };
    state.batches.push(batch);
    state.rawFiles[batchId] = f.input.content;
    createdBatches.push(batch);
  }
  state.groups.push({ groupId, importedAt, status: 'committed' });
  persist();

  // new accounts summaries (after events imported so latest balance etc. work)
  const accountsCreated = Array.from(refMap.values())
    .map((id) => state.accounts.find((a) => a.id === id))
    .filter((a): a is MockAccount => !!a)
    .map(buildAccountSummary);

  return {
    groupId,
    files: createdBatches,
    accountsCreated,
    newCashEvents: plan.files.filter((f) => f.reportType === 'cash_history').reduce((acc, f) => acc + f.preview.newCount, 0),
    newTrades: plan.files.filter((f) => f.reportType === 'performance').reduce((acc, f) => acc + f.preview.newCount, 0),
    duplicateRows: sum(plan.files.map((f) => f.preview.duplicateCount)),
    netPnlCents: plan.preview.totals.netPnlCents,
  };
}

function earliestDateForExternal(plan: ImportPlan, externalId: string): string | null {
  for (const f of plan.files) {
    if (f.reportType !== 'cash_history') continue;
    const parsed = parseCashContent(f.input.content);
    const dates = parsed.rows.filter((r) => r.account === externalId).map((r) => r.tradeDate).sort();
    if (dates.length > 0) return dates[0];
  }
  return null;
}

function rollbackImport(groupId: string): { removedCashEvents: number; removedTrades: number } {
  const group = state.groups.find((g) => g.groupId === groupId);
  assert(group, '导入记录不存在');
  assert(group.status === 'committed', '该次导入已经撤销');
  const batches = state.batches.filter((b) => b.groupId === groupId && b.status === 'committed');
  const batchIds = new Set(batches.map((b) => b.id));
  const beforeEvents = state.cashEvents.length;
  const beforeTrades = state.trades.length;
  state.cashEvents = state.cashEvents.filter((e) => !batchIds.has(e.batchId));
  state.trades = state.trades.filter((t) => !batchIds.has(t.batchId));
  const rolledAt = nowIso();
  for (const b of state.batches) {
    if (batchIds.has(b.id)) {
      b.status = 'rolled_back';
      b.rolledBackAt = rolledAt;
    }
  }
  group.status = 'rolled_back';
  persist();
  return { removedCashEvents: beforeEvents - state.cashEvents.length, removedTrades: beforeTrades - state.trades.length };
}

function seedDemo(): SeedDemoResponse {
  if (state.firms.length > 0) return { seeded: false, message: '已有数据，未载入示例' };
  const now = nowIso();
  const firm: Firm = {
    id: uid('firm'),
    name: 'Apex Trader Funding',
    defaultSplitBps: 9000,
    notes: '示例机构',
    createdAt: now,
  };
  state.firms.push(firm);
  const type: AccountType = {
    id: uid('type'),
    firmId: firm.id,
    name: 'Funded 50K',
    splitBps: 9000,
    sortOrder: 0,
    createdAt: now,
  };
  state.accountTypes.push(type);
  const accountId = uid('acc');
  const acc: MockAccount = {
    id: accountId,
    firmId: firm.id,
    accountTypeId: type.id,
    name: 'Apex 50K',
    sizeCents: 5_000_000,
    status: 'funded',
    openedOn: '2026-12-01',
    closedOn: null,
    notes: '',
    createdAt: now,
    aliases: [{ id: uid('alias'), accountId, provider: 'tradovate', externalId: 'PAAPEX2514430000043', label: '', createdAt: now }],
    splitRates: [{ id: uid('split'), accountId, effectiveFrom: '2026-12-01', splitBps: 9000, source: 'account_type', createdAt: now }],
    statusHistory: [{ id: uid('st'), accountId, status: 'funded', changedAt: now }],
  };
  state.accounts.push(acc);
  persist();
  const result = commitImport({
    files: [
      { fileName: 'Performance.csv', content: samplePerformanceCsv },
      { fileName: 'Cash History.csv', content: sampleCashCsv },
    ],
  });
  return { seeded: true, groupId: result.groupId };
}

/* ------------------------------------------------------------------ */
/* Dispatcher                                                          */
/* ------------------------------------------------------------------ */

export async function mockDispatch(command: string, rawArgs: unknown): Promise<unknown> {
  const args = (rawArgs ?? {}) as Record<string, unknown>;
  // Simulate a tiny async hop so loading states are exercised.
  await Promise.resolve();
  switch (command) {
    case 'get_bootstrap':
      return getBootstrap();
    case 'seed_demo':
      return seedDemo();
    case 'get_dashboard': {
      const req = args as { from?: string | null; to?: string | null };
      return getDashboard(req);
    }
    case 'list_accounts':
      return state.accounts.map(buildAccountSummary);
    case 'get_account_detail':
      return getAccountDetail(args.accountId as string);
    case 'save_firm':
      return saveFirm(args as unknown as SaveFirmInput);
    case 'delete_firm':
      return deleteFirm(args.id as string);
    case 'save_account_type':
      return saveAccountType(args as unknown as SaveAccountTypeInput);
    case 'delete_account_type':
      return deleteAccountType(args.id as string);
    case 'create_account':
      return createAccount(args as unknown as CreateAccountInput);
    case 'update_account':
      return updateAccount(args as unknown as UpdateAccountInput);
    case 'set_account_status':
      return setAccountStatus(args.accountId as string, args.status as AccountStatus);
    case 'set_account_split':
      return setAccountSplit(args.accountId as string, args.effectiveFrom as string, args.splitBps as number);
    case 'sync_split_defaults':
      return syncSplitDefaults(args.firmId as string, args.effectiveFrom as string);
    case 'delete_account':
      return deleteAccount(args.accountId as string);
    case 'list_cash_ledger': {
      const res: CashLedgerResponse = {
        costs: state.costs.map(presentCost).sort((a, b) => b.incurredOn.localeCompare(a.incurredOn)),
        payouts: state.payouts.map(presentPayout).sort((a, b) => b.requestedOn.localeCompare(a.requestedOn)),
      };
      return res;
    }
    case 'save_cost':
      return saveCost(args as unknown as SaveCostInput);
    case 'delete_cost': {
      const id = args.id as string;
      assert(state.costs.some((c) => c.id === id), '成本记录不存在');
      state.costs = state.costs.filter((c) => c.id !== id);
      persist();
      return { ok: true };
    }
    case 'save_payout':
      return savePayout(args as unknown as SavePayoutInput);
    case 'delete_payout': {
      const id = args.id as string;
      assert(state.payouts.some((p) => p.id === id), '出金记录不存在');
      state.payouts = state.payouts.filter((p) => p.id !== id);
      persist();
      return { ok: true };
    }
    case 'list_manual_pnl': {
      const accountId = args.accountId as string | undefined;
      return state.manual
        .filter((m) => !accountId || m.accountId === accountId)
        .map(presentManual)
        .sort((a, b) => b.tradeDate.localeCompare(a.tradeDate));
    }
    case 'save_manual_pnl':
      return saveManualPnl(args as unknown as SaveManualPnlInput);
    case 'delete_manual_pnl': {
      const id = args.id as string;
      assert(state.manual.some((m) => m.id === id), '手工收益记录不存在');
      state.manual = state.manual.filter((m) => m.id !== id);
      persist();
      return { ok: true };
    }
    case 'preview_import':
      return previewImport(args as unknown as ImportRequest);
    case 'commit_import':
      return commitImport(args as unknown as ImportRequest);
    case 'list_imports':
      return listImports();
    case 'rollback_import':
      return rollbackImport(args.groupId as string);
    default:
      throw new Error(`未知命令：${command}`);
  }
}
