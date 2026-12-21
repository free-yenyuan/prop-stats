/**
 * PropStats API contract — shared by the frontend, mock adapter and Rust backend.
 * All monetary values are integer cents (USD). Split rates are basis points
 * (10000 bps = 100%, 9000 bps = 90%).
 */

export type AccountStatus = 'eval' | 'funded' | 'live' | 'blown' | 'closed';

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  eval: 'Eval',
  funded: 'Funded',
  live: 'Live',
  blown: '已爆仓',
  closed: '已关闭',
};

export const ACCOUNT_STATUS_DESCRIPTIONS: Record<AccountStatus, string> = {
  eval: '评估阶段，尚未注资',
  funded: '已通过评估的资金账户',
  live: '实盘账户',
  blown: '爆仓或未通过评估',
  closed: '主动关闭或归档',
};

export const ACCOUNT_STATUS_ORDER: AccountStatus[] = ['eval', 'funded', 'live', 'blown', 'closed'];

export type SplitSource = 'firm_default' | 'account_type' | 'account_override';

export const SPLIT_SOURCE_LABELS: Record<SplitSource, string> = {
  firm_default: '公司默认',
  account_type: '账号类型',
  account_override: '单账号自定义',
};

export type CostCategory =
  | 'purchase'
  | 'activation'
  | 'reset'
  | 'monthly'
  | 'data'
  | 'other'
  | 'refund';

export const COST_CATEGORY_LABELS: Record<CostCategory, string> = {
  purchase: '购买账号',
  activation: '激活费用',
  reset: '重置费用',
  monthly: '月费',
  data: '数据 / 平台费',
  other: '其他费用',
  refund: '费用返还',
};

export const COST_CATEGORY_ORDER: CostCategory[] = [
  'purchase',
  'activation',
  'reset',
  'monthly',
  'data',
  'other',
  'refund',
];

export type PayoutStatus = 'pending' | 'paid' | 'cancelled';

export const PAYOUT_STATUS_LABELS: Record<PayoutStatus, string> = {
  pending: '待处理',
  paid: '已到账',
  cancelled: '已取消',
};

export type CashEventKind =
  | 'trade_pnl'
  | 'commission'
  | 'adjustment'
  | 'funding'
  | 'transfer'
  | 'other_fee'
  | 'other_income'
  | 'ignore';

export const CASH_EVENT_KIND_LABELS: Record<CashEventKind, string> = {
  trade_pnl: '平仓盈亏',
  commission: '佣金',
  adjustment: '手工调整 / 其他费用',
  funding: '入金（不计盈亏）',
  transfer: '资金划转（不计盈亏）',
  other_fee: '其他费用（计入盈亏）',
  other_income: '其他收益（计入盈亏）',
  ignore: '忽略，不导入',
};

export type ReportType = 'performance' | 'cash_history';

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  performance: 'Performance 交易明细',
  cash_history: 'Cash History 资金流水',
};

export type PnlSource = 'ledger' | 'trades' | 'manual';

/* ------------------------------------------------------------------ */
/* Core entities                                                       */
/* ------------------------------------------------------------------ */

export interface Firm {
  id: string;
  name: string;
  /** Trader's share of profit, in basis points (9000 = 90%). */
  defaultSplitBps: number;
  notes: string;
  createdAt: string;
}

export interface AccountType {
  id: string;
  firmId: string;
  name: string;
  /** null = inherit the firm's default split. */
  splitBps: number | null;
  sortOrder: number;
  createdAt: string;
}

export interface AccountAlias {
  id: string;
  accountId: string;
  provider: 'tradovate';
  externalId: string;
  label: string;
  createdAt: string;
}

export interface AccountBasic {
  id: string;
  firmId: string;
  firmName: string;
  accountTypeId: string | null;
  accountTypeName: string | null;
  name: string;
  sizeCents: number;
  status: AccountStatus;
  openedOn: string;
  closedOn: string | null;
  notes: string;
  createdAt: string;
  currentSplitBps: number;
  currentSplitSource: SplitSource;
  aliases: AccountAlias[];
}

export interface SplitRate {
  id: string;
  accountId: string;
  effectiveFrom: string;
  splitBps: number;
  source: SplitSource;
  createdAt: string;
}

export interface StatusHistoryEntry {
  id: string;
  accountId: string;
  status: AccountStatus;
  changedAt: string;
}

/* ------------------------------------------------------------------ */
/* Metrics                                                             */
/* ------------------------------------------------------------------ */

/**
 * Signed money contributions to P&L unless noted.
 * commissionCents / adjustmentCents / otherCents are signed (usually negative).
 * preSplitPnlCents = grossTradePnl + commission + adjustment + manual + other.
 * afterSplitPnlCents = sum over days of round_half_away_from_zero(dayPre * rate / 10000).
 * Costs are never scaled by the split.
 */
export interface MetricSummary {
  from: string | null;
  to: string | null;
  /** Direct + firm-level costs in range, net of refunds. */
  totalCostsCents: number;
  /** Actual received (net) on paid payouts in range. */
  paidOutCents: number;
  /** Gross requested on pending payouts in range. */
  pendingOutCents: number;
  /** paidOutCents - totalCostsCents (cash truth). */
  cashNetCents: number;
  /** Paid payout gross in range (for split transparency). */
  paidOutGrossCents: number;
  grossTradePnlCents: number;
  commissionCents: number;
  adjustmentCents: number;
  manualPnlCents: number;
  otherCents: number;
  preSplitPnlCents: number;
  afterSplitPnlCents: number;
  /** preSplitPnlCents - totalCostsCents. */
  preSplitNetCents: number;
  /** afterSplitPnlCents - totalCostsCents. */
  afterSplitNetCents: number;
  tradingDays: number;
  profitableDays: number;
  lossDays: number;
  /** True when any daily P&L in the range comes from Performance-only estimates. */
  hasEstimatedDays: boolean;
}

export interface DailyPnlRow {
  date: string;
  preSplitCents: number;
  afterSplitCents: number;
  grossTradePnlCents: number;
  commissionCents: number;
  adjustmentCents: number;
  manualPnlCents: number;
  otherCents: number;
  /** Only present on account-scoped rows; null for mixed dashboard rows. */
  effectiveSplitBps: number | null;
  isEstimated: boolean;
  sources: PnlSource[];
  /** Account-scoped rows only (dashboard rows aggregate all accounts). */
  accountId?: string;
}

export interface CashFlowRow {
  date: string;
  costsCents: number;
  /** Paid net payout received on this date. */
  payoutsCents: number;
  /** payoutsCents - costsCents. */
  netCents: number;
}

export interface FirmBreakdown {
  firmId: string;
  name: string;
  accountCount: number;
  activeAccountCount: number;
  totalCostsCents: number;
  paidOutCents: number;
  pendingOutCents: number;
  cashNetCents: number;
  preSplitPnlCents: number;
  afterSplitPnlCents: number;
}

export interface ActivityItem {
  id: string;
  kind: 'import' | 'payout' | 'cost' | 'account' | 'manual_pnl';
  title: string;
  detail: string;
  date: string;
  amountCents: number | null;
  accountId: string | null;
}

export interface DashboardRequest {
  from?: string | null;
  to?: string | null;
}

export interface DashboardResponse {
  summary: MetricSummary;
  dailyPnl: DailyPnlRow[];
  cashFlows: CashFlowRow[];
  firms: FirmBreakdown[];
  accounts: AccountSummary[];
  recentActivity: ActivityItem[];
  dataRange: { start: string | null; end: string | null };
}

export interface AccountSummary extends AccountBasic {
  summary: MetricSummary;
  latestBalanceCents: number | null;
  latestBalanceDate: string | null;
  tradeCount: number;
  winTradeCount: number;
  lastActivityDate: string | null;
}

export interface CostEntry {
  id: string;
  accountId: string | null;
  firmId: string | null;
  accountName: string | null;
  firmName: string | null;
  category: CostCategory;
  amountCents: number;
  incurredOn: string;
  note: string;
  createdAt: string;
}

export interface PayoutEntry {
  id: string;
  accountId: string;
  accountName: string;
  firmId: string;
  firmName: string;
  requestedOn: string;
  paidOn: string | null;
  grossCents: number;
  netCents: number | null;
  status: PayoutStatus;
  note: string;
  createdAt: string;
  /** grossCents * effective split rate at paidOn/requestedOn. */
  expectedNetCents: number;
  /** Effective trader split used for expectedNetCents. */
  expectedSplitBps: number;
  /** netCents / grossCents in basis points when paid. */
  actualRatioBps: number | null;
}

export interface ManualPnlEntry {
  id: string;
  accountId: string;
  accountName: string;
  tradeDate: string;
  amountCents: number;
  note: string;
  createdAt: string;
}

export interface TradeRow {
  id: string;
  accountId: string;
  batchId: string;
  buyFillId: string;
  sellFillId: string;
  symbol: string;
  qty: number;
  buyPrice: string;
  sellPrice: string;
  pnlCents: number;
  boughtAt: string;
  soldAt: string;
  exitAt: string;
  durationSec: number;
  tradeDate: string;
  matchedLedger: boolean;
}

export interface ImportBatch {
  id: string;
  groupId: string;
  fileName: string;
  fileHash: string;
  reportType: ReportType;
  accountId: string | null;
  accountName: string | null;
  importedAt: string;
  periodStart: string | null;
  periodEnd: string | null;
  rowCount: number;
  newCount: number;
  duplicateCount: number;
  errorCount: number;
  status: 'committed' | 'rolled_back';
  rolledBackAt: string | null;
  summary: ImportFileSummary;
}

export interface ImportGroup {
  groupId: string;
  importedAt: string;
  status: 'committed' | 'rolled_back';
  files: ImportBatch[];
  totals: {
    rowCount: number;
    newCount: number;
    duplicateCount: number;
    errorCount: number;
  };
}

export interface AccountDetail {
  account: AccountSummary;
  firm: Firm;
  accountType: AccountType | null;
  splitRates: SplitRate[];
  dailyPnl: DailyPnlRow[];
  costs: CostEntry[];
  payouts: PayoutEntry[];
  manualPnl: ManualPnlEntry[];
  trades: TradeRow[];
  imports: ImportBatch[];
  statusHistory: StatusHistoryEntry[];
}

/* ------------------------------------------------------------------ */
/* Import preview / commit                                             */
/* ------------------------------------------------------------------ */

export interface ImportFileInput {
  fileName: string;
  content: string;
}

export type ExternalAccountResolution =
  | { mode: 'existing'; accountId: string }
  | {
      mode: 'create';
      firmId: string;
      name: string;
      accountTypeId?: string | null;
      sizeCents: number;
      initialSplitBps?: number | null;
      openedOn?: string | null;
      status?: AccountStatus;
    }
  | { mode: 'skip' };

export interface ImportRequest {
  files: ImportFileInput[];
  /** Keyed by Tradovate external account id (Cash History `Account`). */
  resolutions?: Record<string, ExternalAccountResolution>;
  /**
   * Keyed by fileName. Value is an existing account id, or `new:<externalId>`
   * to attach the Performance file to a Cash History account being created.
   */
  performanceAssignments?: Record<string, string>;
  /** Keyed by trimmed raw `Cash Change Type`; required for unknown types. */
  typeMappings?: Record<string, CashEventKind>;
}

export interface ImportFileSummary {
  grossTradePnlCents: number;
  commissionCents: number;
  adjustmentCents: number;
  otherCents: number;
  netPnlCents: number;
  fundingCents: number;
  startingBalanceCents: number | null;
  endingBalanceCents: number | null;
  balanceChainOk: boolean | null;
  tradeCount: number;
  winTradeCount: number;
  matchedTrades: number;
  unmatchedTrades: number;
  zeroPnlTrades: number;
}

export interface ImportPreviewFile {
  fileName: string;
  fileHash: string;
  reportType: ReportType | null;
  periodStart: string | null;
  periodEnd: string | null;
  rowCount: number;
  newCount: number;
  duplicateCount: number;
  skippedCount: number;
  errorCount: number;
  accountExternalId: string | null;
  resolvedAccountId: string | null;
  resolvedAccountName: string | null;
  needsAccount: boolean;
  alreadyImported: boolean;
  summary: ImportFileSummary;
  warnings: string[];
  errors: string[];
  dailyPreview: { date: string; label: string; amountCents: number }[];
}

export interface ImportExternalAccount {
  externalId: string;
  existingAccountId: string | null;
  existingAccountName: string | null;
  currency: string;
  rowCount: number;
  periodStart: string | null;
  periodEnd: string | null;
  suggestedName: string;
}

export interface ImportUnknownCashType {
  rawType: string;
  count: number;
  totalCents: number;
}

export interface ImportPreviewResponse {
  files: ImportPreviewFile[];
  externalAccounts: ImportExternalAccount[];
  unknownCashTypes: ImportUnknownCashType[];
  totals: {
    rowCount: number;
    newRows: number;
    duplicateRows: number;
    skippedRows: number;
    errorRows: number;
    newCashEvents: number;
    newTrades: number;
    grossTradePnlCents: number;
    commissionCents: number;
    adjustmentCents: number;
    otherCents: number;
    netPnlCents: number;
  };
  warnings: string[];
  errors: string[];
  canCommit: boolean;
  blockingReasons: string[];
}

export interface ImportCommitResponse {
  groupId: string;
  files: ImportBatch[];
  accountsCreated: AccountSummary[];
  newCashEvents: number;
  newTrades: number;
  duplicateRows: number;
  netPnlCents: number;
}

/* ------------------------------------------------------------------ */
/* Bootstrap & request payloads                                        */
/* ------------------------------------------------------------------ */

export interface BootstrapResponse {
  firms: Firm[];
  accountTypes: AccountType[];
  accounts: AccountBasic[];
  counts: {
    accounts: number;
    activeAccounts: number;
    costs: number;
    payouts: number;
    importGroups: number;
  };
}

export interface SaveFirmInput {
  id?: string | null;
  name: string;
  defaultSplitBps: number;
  notes?: string;
}

export interface SaveAccountTypeInput {
  id?: string | null;
  firmId: string;
  name: string;
  splitBps?: number | null;
  sortOrder?: number;
}

export interface CreateAccountInput {
  firmId: string;
  accountTypeId?: string | null;
  name: string;
  sizeCents: number;
  status: AccountStatus;
  openedOn: string;
  closedOn?: string | null;
  notes?: string;
  /** Custom split; omit to inherit plan or firm default. */
  initialSplitBps?: number | null;
  initialCost?: {
    category?: CostCategory;
    amountCents: number;
    incurredOn: string;
    note?: string;
  } | null;
}

export interface UpdateAccountInput {
  id: string;
  firmId: string;
  accountTypeId?: string | null;
  name: string;
  sizeCents: number;
  openedOn: string;
  closedOn?: string | null;
  notes?: string;
}

export interface SetAccountStatusInput {
  accountId: string;
  status: AccountStatus;
}

export interface SetAccountSplitInput {
  accountId: string;
  effectiveFrom: string;
  splitBps: number;
}

export interface SyncSplitDefaultsInput {
  firmId: string;
  effectiveFrom: string;
}

export interface SaveCostInput {
  id?: string | null;
  accountId?: string | null;
  firmId?: string | null;
  category: CostCategory;
  amountCents: number;
  incurredOn: string;
  note?: string;
}

export interface SavePayoutInput {
  id?: string | null;
  accountId: string;
  requestedOn: string;
  paidOn?: string | null;
  grossCents: number;
  netCents?: number | null;
  status: PayoutStatus;
  note?: string;
}

export interface SaveManualPnlInput {
  id?: string | null;
  accountId: string;
  tradeDate: string;
  amountCents: number;
  note?: string;
}

export interface CashLedgerResponse {
  costs: CostEntry[];
  payouts: PayoutEntry[];
}

export interface SeedDemoResponse {
  seeded: boolean;
  groupId?: string;
  message?: string;
}

/** Command names accepted by the shared dispatcher (`api_dispatch` / HTTP `/api/:command`). */
export type ApiCommand =
  | 'get_bootstrap'
  | 'seed_demo'
  | 'get_dashboard'
  | 'list_accounts'
  | 'get_account_detail'
  | 'save_firm'
  | 'delete_firm'
  | 'save_account_type'
  | 'delete_account_type'
  | 'create_account'
  | 'update_account'
  | 'set_account_status'
  | 'set_account_split'
  | 'sync_split_defaults'
  | 'delete_account'
  | 'list_cash_ledger'
  | 'save_cost'
  | 'delete_cost'
  | 'save_payout'
  | 'delete_payout'
  | 'list_manual_pnl'
  | 'save_manual_pnl'
  | 'delete_manual_pnl'
  | 'preview_import'
  | 'commit_import'
  | 'list_imports'
  | 'rollback_import';

export interface ApiClient {
  getBootstrap(): Promise<BootstrapResponse>;
  seedDemo(): Promise<SeedDemoResponse>;
  getDashboard(req?: DashboardRequest): Promise<DashboardResponse>;
  listAccounts(): Promise<AccountSummary[]>;
  getAccountDetail(accountId: string): Promise<AccountDetail>;
  saveFirm(input: SaveFirmInput): Promise<Firm>;
  deleteFirm(id: string): Promise<{ ok: true }>;
  saveAccountType(input: SaveAccountTypeInput): Promise<AccountType>;
  deleteAccountType(id: string): Promise<{ ok: true }>;
  createAccount(input: CreateAccountInput): Promise<AccountSummary>;
  updateAccount(input: UpdateAccountInput): Promise<AccountSummary>;
  setAccountStatus(input: SetAccountStatusInput): Promise<AccountSummary>;
  setAccountSplit(input: SetAccountSplitInput): Promise<AccountSummary>;
  syncSplitDefaults(input: SyncSplitDefaultsInput): Promise<{ updated: number }>;
  deleteAccount(accountId: string): Promise<{ ok: true }>;
  listCashLedger(): Promise<CashLedgerResponse>;
  saveCost(input: SaveCostInput): Promise<CostEntry>;
  deleteCost(id: string): Promise<{ ok: true }>;
  savePayout(input: SavePayoutInput): Promise<PayoutEntry>;
  deletePayout(id: string): Promise<{ ok: true }>;
  listManualPnl(accountId?: string): Promise<ManualPnlEntry[]>;
  saveManualPnl(input: SaveManualPnlInput): Promise<ManualPnlEntry>;
  deleteManualPnl(id: string): Promise<{ ok: true }>;
  previewImport(req: ImportRequest): Promise<ImportPreviewResponse>;
  commitImport(req: ImportRequest): Promise<ImportCommitResponse>;
  listImports(): Promise<ImportGroup[]>;
  rollbackImport(groupId: string): Promise<{ removedCashEvents: number; removedTrades: number }>;
}
