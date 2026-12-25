import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  ChevronRight,
  Copy,
  Database,
  Plus,
  Search,
  TrendingUp,
  Upload,
  WalletCards,
  X,
} from 'lucide-react';
import {
  Button,
  EmptyState,
  IconButton,
  InlineError,
  InfoHint,
  Input,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import type { AccountStatus, AccountSummary, BootstrapResponse } from '@/lib/types';
import { cn, formatDateDot, formatMoney, formatSplitRate } from '@/lib/format';
import {
  LEDGER_INVALIDATION,
  invalidateQueries,
  useApiQuery,
} from '@/lib/query';
import { useMediaQuery } from '@/lib/hooks';
import { AccountSheet } from '@/features/accounts/AccountSheet';
import { AccountsCards } from '@/features/accounts/AccountsCards';
import { FirmMark } from '@/features/accounts/FirmMark';
import { ManualPnlSheet } from '@/features/accounts/ManualPnlSheet';
import { StatusMenu } from '@/features/accounts/StatusMenu';
import {
  STATUS_FILTER_LABELS,
  STATUS_FILTER_ORDER,
  balanceStaleness,
  errMessage,
  formatSignedMoney,
  pnlTextClass,
  type StatusFilter,
} from '@/features/accounts/utils';

type AccountSheetState = { mode: 'create' } | { mode: 'duplicate'; source: AccountSummary };

function SummaryTile({
  label,
  value,
  valueClass,
  sub,
  hint,
}: {
  label: string;
  value: ReactNode;
  valueClass?: string;
  sub: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col px-4 py-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="micro-label">{label}</div>
        {hint}
      </div>
      <div
        className={cn(
          'mt-1.5 font-mono text-[22px] leading-7 font-light tracking-[-0.03em] tabular-nums break-words sm:text-[26px]',
          valueClass ?? 'text-ink',
        )}
      >
        {value}
      </div>
      <div className="mt-1.5 text-[11.5px] leading-snug text-ink-3">{sub}</div>
    </div>
  );
}

export default function AccountsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const accountsQuery = useApiQuery<AccountSummary[]>('accounts:list', () => api.listAccounts());
  const bootstrapQuery = useApiQuery<BootstrapResponse>('bootstrap', () => api.getBootstrap());

  const accounts = accountsQuery.data ?? [];
  const firms = bootstrapQuery.data?.firms ?? [];
  const accountTypes = bootstrapQuery.data?.accountTypes ?? [];

  const accountsLoading = accountsQuery.loading && accountsQuery.data === undefined;
  const bootLoading = bootstrapQuery.loading && bootstrapQuery.data === undefined;
  const bootResolved = !bootLoading;
  const initialLoading = accountsLoading || bootLoading;
  const fatalError =
    (!accountsQuery.data && accountsQuery.error) || (!bootstrapQuery.data && bootstrapQuery.error)
      ? (accountsQuery.error ?? bootstrapQuery.error)
      : null;
  const softError = accountsQuery.data && accountsQuery.error ? accountsQuery.error : null;
  const noFirms = bootResolved && !fatalError && firms.length === 0;

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [firmFilter, setFirmFilter] = useState<string>('all');

  // Create / duplicate sheet (both use AccountSheet create flow) + Copytrade batch P&L sheet
  const [accountSheet, setAccountSheet] = useState<AccountSheetState | null>(null);
  const [pnlSheetOpen, setPnlSheetOpen] = useState(false);
  const [pnlSheetNonce, setPnlSheetNonce] = useState(0);
  const [seeding, setSeeding] = useState(false);
  const newParam = searchParams.get('new');

  // Below 1024px the table switches to stacked cards; the extra secondary
  // columns (规模 / 直接成本) only return when there is room for all eight.
  const isWideTable = useMediaQuery('(min-width: 1024px)', true);
  const showExtraCols = useMediaQuery('(min-width: 1360px)', true);

  const retryAll = () => {
    accountsQuery.reload();
    bootstrapQuery.reload();
  };

  // Reset a stale firm filter after data changes (e.g. firm deleted in settings).
  useEffect(() => {
    if (!bootResolved || firmFilter === 'all') return;
    if (!firms.some((f) => f.id === firmFilter)) setFirmFilter('all');
  }, [bootResolved, firmFilter, firms]);

  // ?new=1 -> open 新建账号 sheet; ?new=pnl -> open Copytrade 批量记收益 sheet.
  useEffect(() => {
    if (newParam !== '1' && newParam !== 'pnl') return;
    if (!bootResolved) return;
    if (newParam === '1' && firms.length > 0) {
      setAccountSheet({ mode: 'create' });
    } else if (newParam === 'pnl' && accounts.length > 0) {
      setPnlSheetNonce((n) => n + 1);
      setPnlSheetOpen(true);
    }
    setSearchParams({}, { replace: true });
  }, [newParam, bootResolved, firms.length, accounts.length, setSearchParams]);

  const q = search.trim().toLowerCase();
  const filtersActive = q.length > 0 || statusFilter !== 'all' || firmFilter !== 'all';

  // Accounts matching search + firm (before the status chip is applied) so
  // the chip counts reflect the current search/firm scope.
  const baseFiltered = useMemo(() => {
    return accounts.filter((a) => {
      if (firmFilter !== 'all' && a.firmId !== firmFilter) return false;
      if (!q) return true;
      const haystack = [a.name, a.firmName, a.accountTypeName ?? '', ...a.aliases.map((al) => al.externalId)]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [accounts, firmFilter, q]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: baseFiltered.length,
      eval: 0,
      funded: 0,
      live: 0,
      blown: 0,
      closed: 0,
    };
    for (const a of baseFiltered) counts[a.status] += 1;
    return counts;
  }, [baseFiltered]);

  const visibleAccounts = useMemo(
    () =>
      statusFilter === 'all'
        ? baseFiltered
        : baseFiltered.filter((a) => a.status === statusFilter),
    [baseFiltered, statusFilter],
  );

  const totals = useMemo(() => {
    const byStatus: Record<AccountStatus, number> = {
      eval: 0,
      funded: 0,
      live: 0,
      blown: 0,
      closed: 0,
    };
    let cashNetCents = 0;
    let paidOutCents = 0;
    let totalCostsCents = 0;
    let pendingOutCents = 0;
    let preSplitPnlCents = 0;
    let afterSplitPnlCents = 0;
    for (const a of accounts) {
      byStatus[a.status] += 1;
      cashNetCents += a.summary.cashNetCents;
      paidOutCents += a.summary.paidOutCents;
      totalCostsCents += a.summary.totalCostsCents;
      pendingOutCents += a.summary.pendingOutCents;
      preSplitPnlCents += a.summary.preSplitPnlCents;
      afterSplitPnlCents += a.summary.afterSplitPnlCents;
    }
    const active = byStatus.eval + byStatus.funded + byStatus.live;
    return {
      count: accounts.length,
      byStatus,
      active,
      cashNetCents,
      paidOutCents,
      totalCostsCents,
      pendingOutCents,
      preSplitPnlCents,
      afterSplitPnlCents,
    };
  }, [accounts]);

  const firmOptions = useMemo(() => {
    const opts = firms.map((f) => ({ value: f.id, label: f.name }));
    const seen = new Set(opts.map((o) => o.value));
    for (const a of accounts) {
      if (!seen.has(a.firmId)) {
        seen.add(a.firmId);
        opts.push({ value: a.firmId, label: a.firmName });
      }
    }
    return [{ value: 'all', label: '全部机构' }, ...opts];
  }, [firms, accounts]);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setFirmFilter('all');
  };

  const openCreate = () => {
    if (firms.length === 0) {
      toast.warning('请先创建机构', { description: '新建账号前需要一个 Prop Firm 机构。' });
      return;
    }
    setAccountSheet({ mode: 'create' });
  };

  const openDuplicate = (source: AccountSummary) => {
    setAccountSheet({ mode: 'duplicate', source });
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const res = await api.seedDemo();
      invalidateQueries(LEDGER_INVALIDATION);
      if (res.seeded) {
        toast.success('示例数据已载入', {
          description: '已创建 Apex Trader Funding 与 Apex 50K，并导入示例现金流与交易明细。',
        });
      } else {
        toast.info('未载入示例数据', { description: res.message ?? '当前已有数据。' });
      }
    } catch (err) {
      toast.error('载入示例数据失败', { description: errMessage(err) });
    } finally {
      setSeeding(false);
    }
  };

  const thBase = 'whitespace-nowrap px-2.5 py-2.5 text-[11px] font-medium tracking-wide text-ink-3';
  const thNum = `${thBase} text-right`;
  const tdNum = 'whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-xs tabular-nums';

  return (
    <div>
      <PageHeader
        eyebrow="ACCOUNTS"
        title="账号"
        subtitle="管理 Prop Firm 账号的规模、状态与分成比例，对比每个账号的分成前后表现与真实落袋。"
        actions={
          <>
            <Button
              variant="secondary"
              icon={<TrendingUp className="h-3.5 w-3.5 text-profit" aria-hidden="true" />}
              onClick={() => {
                setPnlSheetNonce((n) => n + 1);
                setPnlSheetOpen(true);
              }}
              disabled={!bootResolved || accounts.length === 0}
              title={accounts.length === 0 ? '请先创建账号' : '支持 Copytrade 多账号批量录入当日盈亏'}
            >
              记每日盈亏
            </Button>
            <Link
              to="/import"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-transparent px-3 text-[13px] font-medium text-ink-2 transition-terminal hover:border-line-strong hover:bg-surface-2 hover:text-ink"
            >
              <Upload className="h-3.5 w-3.5 text-ink-3" aria-hidden="true" />
              <span>导入 CSV</span>
            </Link>
            <Button
              variant="primary"
              icon={<Plus className="h-3.5 w-3.5 stroke-[2.4]" aria-hidden="true" />}
              onClick={openCreate}
              disabled={!bootResolved || firms.length === 0}
              title={noFirms ? '请先创建机构' : undefined}
            >
              新建账号
            </Button>
          </>
        }
      />

      {/* No-firms callout */}
      {noFirms && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-accent-line bg-accent-soft/45 px-4 py-3.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-ink">尚未创建 Prop Firm 机构</div>
              <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-ink-2">
                每个账号都必须归属于一个机构。请先到设置中新建机构（可配置默认分成与账号类型），或直接载入示例数据快速体验，然后再回来新建账号。
              </p>
            </div>
          </div>
          <Link
            to="/settings?new=firm"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 text-xs font-medium text-[#090B0E] transition-terminal hover:bg-accent-hover active:bg-[#D9A54C]"
          >
            前往新建机构
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {initialLoading ? (
        <div className="space-y-5" aria-busy="true" aria-label="正在加载账号列表">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="rounded-lg border border-line bg-surface-1 px-4 py-3.5">
                <Skeleton width={72} height={11} />
                <div className="mt-3">
                  <Skeleton width={130} height={24} />
                </div>
                <div className="mt-3">
                  <Skeleton width="75%" height={11} />
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-line bg-surface-1">
            <div className="flex flex-wrap items-center gap-2.5 border-b border-line p-4">
              <Skeleton width={280} height={36} />
              <Skeleton width={200} height={36} />
            </div>
            <div className="space-y-3 p-4">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} height={44} />
              ))}
            </div>
          </div>
        </div>
      ) : fatalError ? (
        <InlineError
          title="账号数据加载失败"
          message={fatalError}
          onRetry={retryAll}
        />
      ) : (
        <div className="space-y-5">
          {softError && (
            <InlineError compact message={`刷新账号列表失败：${softError}`} onRetry={retryAll} />
          )}

          {/* Summary strip */}
          <section
            aria-label="账号汇总"
            className="grid grid-cols-1 divide-y divide-line overflow-hidden rounded-[6px] border border-line bg-surface-1 shadow-[inset_0_1px_0_rgba(245,243,238,0.03)] sm:grid-cols-2 sm:divide-x xl:grid-cols-4 xl:divide-y-0"
          >
            <SummaryTile
              label="账号总数"
              value={
                <>
                  {totals.count}
                  <span className="ml-1 font-sans text-sm font-normal text-ink-3">个</span>
                </>
              }
              sub={
                <>
                  活跃 {totals.active} 个 · 已爆仓 / 已关闭 {totals.count - totals.active} 个
                </>
              }
            />
            <SummaryTile
              label="活跃账号"
              value={
                <>
                  {totals.active}
                  <span className="ml-1 font-sans text-sm font-normal text-ink-3">个</span>
                </>
              }
              sub={
                <>
                  <span className="text-info">Eval {totals.byStatus.eval}</span>
                  <span className="mx-1.5 text-ink-3" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-accent">Funded {totals.byStatus.funded}</span>
                  <span className="mx-1.5 text-ink-3" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-profit">Live {totals.byStatus.live}</span>
                  <span className="block">Eval / Funded / Live 计入活跃账号</span>
                </>
              }
            />
            <SummaryTile
              label="已落袋净收益合计"
              value={formatSignedMoney(totals.cashNetCents)}
              valueClass={pnlTextClass(totals.cashNetCents)}
              sub={
                <>
                  到账出金 <span className="font-mono tabular-nums text-ink-2">{formatMoney(totals.paidOutCents)}</span> − 总成本{' '}
                  <span className="font-mono tabular-nums text-ink-2">{formatMoney(totals.totalCostsCents)}</span>
                  {totals.pendingOutCents > 0 && (
                    <span className="block">
                      另有待处理出金{' '}
                      <span className="font-mono tabular-nums text-warning">{formatMoney(totals.pendingOutCents)}</span>
                    </span>
                  )}
                </>
              }
              hint={
                <InfoHint
                  label="已落袋净收益合计说明"
                  content="全部账号「已到账出金实际净额 − 总成本（扣除费用返还）」之和。待处理出金不计入，出金不再套用分成。"
                />
              }
            />
            <SummaryTile
              label="分成前 → 分成后 P&L"
              value={
                <span className="flex flex-wrap items-baseline gap-x-1 text-base sm:text-lg">
                  <span className={pnlTextClass(totals.preSplitPnlCents)}>
                    {formatSignedMoney(totals.preSplitPnlCents)}
                  </span>
                  <span className="text-ink-3" aria-hidden="true">
                    →
                  </span>
                  <span className={pnlTextClass(totals.afterSplitPnlCents)}>
                    {formatSignedMoney(totals.afterSplitPnlCents)}
                  </span>
                </span>
              }
              sub={
                <>
                  全部账号交易净收益累计（不含成本）
                  <span className="block">分成后按每日生效比例逐日计算后加总</span>
                </>
              }
            />
          </section>

          {/* Table panel */}
          <Panel
            padding="none"
            footer={
              accounts.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
                  <span>
                    显示 <span className="font-mono tabular-nums text-ink-2">{visibleAccounts.length}</span> /{' '}
                    <span className="font-mono tabular-nums text-ink-2">{accounts.length}</span> 个账号
                    {filtersActive && '（已应用筛选）'}
                  </span>
                  <span>点击行进入账号详情；状态标签可直接点击切换并记录历史</span>
                </div>
              ) : undefined
            }
          >
            {/* Toolbar */}
            <div className="space-y-3 border-b border-line p-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="min-w-[200px] flex-1 sm:max-w-[320px]">
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索账号、机构、类型或 Tradovate ID…"
                    aria-label="搜索账号或机构"
                    prefix={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                    suffix={
                      search ? (
                        <button
                          type="button"
                          aria-label="清除搜索"
                          onClick={() => setSearch('')}
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink-3 transition-terminal hover:bg-white/[0.06] hover:text-ink"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : undefined
                    }
                  />
                </div>
                <div className="w-[210px] max-w-full">
                  <Select
                    value={firmFilter}
                    onChange={(e) => setFirmFilter(e.target.value)}
                    options={firmOptions}
                    aria-label="按机构筛选"
                  />
                </div>
                {filtersActive && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={clearFilters}
                    className="ml-auto"
                  >
                    清除筛选
                  </Button>
                )}
              </div>

              <div
                role="group"
                aria-label="按状态筛选账号"
                className="flex flex-wrap items-center gap-1.5"
              >
                {STATUS_FILTER_ORDER.map((f) => {
                  const active = statusFilter === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(f)}
                      className={cn(
                        'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-terminal',
                        active
                          ? 'border-accent-line bg-accent-soft text-accent'
                          : 'border-line bg-surface-1 text-ink-2 hover:border-line-strong hover:bg-surface-2 hover:text-ink',
                      )}
                    >
                      <span>{STATUS_FILTER_LABELS[f]}</span>
                      <span
                        className={cn(
                          'rounded px-1 py-px font-mono text-[11px] tabular-nums',
                          active ? 'bg-accent/15 text-accent' : 'bg-white/[0.05] text-ink-3',
                        )}
                      >
                        {statusCounts[f]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {accounts.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<WalletCards className="h-5 w-5" aria-hidden="true" />}
                  title="还没有账号"
                  description={
                    noFirms
                      ? '先创建 Prop Firm 机构与账号类型，再登记第一个账号；也可以载入示例数据快速体验，或导入 Tradovate 报表自动建号。'
                      : '新建第一个账号，或导入 Tradovate Cash History.csv 自动识别并创建账号；已有数据时可直接载入示例体验。'
                  }
                  action={
                    <>
                      {noFirms ? (
                        <Link
                          to="/settings?new=firm"
                          className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-3.5 text-[13px] font-medium text-[#090B0E] transition-terminal hover:bg-accent-hover active:bg-[#D9A54C]"
                        >
                          <Building2 className="h-4 w-4" aria-hidden="true" />
                          新建机构
                        </Link>
                      ) : (
                        <Button
                          variant="primary"
                          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                          onClick={openCreate}
                        >
                          新建账号
                        </Button>
                      )}
                      {noFirms && (
                        <Button
                          variant="secondary"
                          loading={seeding}
                          icon={<Database className="h-4 w-4" aria-hidden="true" />}
                          onClick={handleSeed}
                        >
                          载入示例数据
                        </Button>
                      )}
                      <Link
                        to="/import"
                        className="inline-flex h-9 items-center gap-2 rounded-md border border-line-strong bg-surface-2 px-3.5 text-[13px] font-medium text-ink transition-terminal hover:bg-surface-3 active:bg-surface-4"
                      >
                        <Upload className="h-3.5 w-3.5 text-ink-2" aria-hidden="true" />
                        导入 Tradovate
                      </Link>
                    </>
                  }
                />
              </div>
            ) : visibleAccounts.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  compact
                  icon={<Search className="h-4 w-4" aria-hidden="true" />}
                  title="没有匹配的账号"
                  description={`当前筛选条件下没有账号（共 ${accounts.length} 个账号）。尝试更换关键词、状态或机构筛选。`}
                  action={
                    <Button variant="secondary" size="sm" onClick={clearFilters}>
                      清除筛选
                    </Button>
                  }
                />
              </div>
            ) : !isWideTable ? (
              <AccountsCards
                accounts={visibleAccounts}
                onOpen={(a) => navigate(`/accounts/${a.id}`)}
                onDuplicate={openDuplicate}
              />
            ) : (
              <table className="w-full table-fixed text-[13px]">
                <caption className="sr-only">
                  账号列表：规模、状态、分成比例、已落袋净收益、分成前后交易净收益与 Tradovate 余额
                </caption>
                <colgroup>
                  <col />
                  {showExtraCols && <col style={{ width: 96 }} />}
                  <col style={{ width: 112 }} />
                  <col style={{ width: 52 }} />
                  {showExtraCols && <col style={{ width: 96 }} />}
                  <col style={{ width: 96 }} />
                  <col style={{ width: 190 }} />
                  <col style={{ width: 146 }} />
                  <col style={{ width: 56 }} />
                </colgroup>
                <thead>
                  <tr className="border-b border-line bg-surface-2/50">
                    <th scope="col" className={`${thBase} pl-4 text-left`}>
                      账号 / 机构 · 类型
                    </th>
                    {showExtraCols && (
                      <th scope="col" className={thNum}>
                        规模
                      </th>
                    )}
                    <th scope="col" className={`${thBase} text-left`}>
                      状态
                    </th>
                    <th scope="col" className={thNum}>
                      分成
                    </th>
                    {showExtraCols && (
                      <th scope="col" className={thNum}>
                        直接成本
                      </th>
                    )}
                    <th scope="col" className={thNum}>
                      已落袋净收益
                    </th>
                    <th scope="col" className={thNum}>
                      分成前 → 分成后
                    </th>
                    <th scope="col" className={`${thNum} align-bottom leading-snug`}>
                      <span className="block">Tradovate 余额</span>
                      <span className="block font-normal text-ink-3">/ 最近动态</span>
                    </th>
                    <th scope="col" className={`${thBase} pr-4 text-right`}>
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAccounts.map((a) => {
                    const staleness = balanceStaleness(a.latestBalanceDate, a.lastActivityDate);
                    return (
                      <tr
                        key={a.id}
                        onClick={() => navigate(`/accounts/${a.id}`)}
                        className="group cursor-pointer border-b border-line-subtle transition-terminal last:border-0 hover:bg-white/[0.03]"
                      >
                        <td className="py-3 pr-2 pl-4">
                          <div className="flex items-center gap-2.5">
                            <FirmMark name={a.firmName} size="sm" />
                            <div className="min-w-0 flex-1">
                              <Link
                                to={`/accounts/${a.id}`}
                                onClick={(e) => e.stopPropagation()}
                                title={a.name}
                                className="block truncate text-[13.5px] font-medium text-ink transition-terminal group-hover:text-accent focus-visible:text-accent"
                              >
                                {a.name}
                              </Link>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] leading-snug text-ink-3">
                                <span className="truncate">{a.firmName}</span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">
                                  {a.accountTypeName ?? '未设置类型'}
                                </span>
                              </div>
                            </div>
                            <ChevronRight
                              className="h-4 w-4 shrink-0 text-ink-3 transition-terminal group-hover:translate-x-0.5 group-hover:text-accent"
                              aria-hidden="true"
                            />
                          </div>
                        </td>
                        {showExtraCols && (
                          <td className={cn(tdNum, 'text-ink-2')}>
                            {formatMoney(a.sizeCents, { sign: 'never' })}
                          </td>
                        )}
                        <td
                          className="whitespace-nowrap px-2.5 py-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <StatusMenu
                            accountId={a.id}
                            accountName={a.name}
                            status={a.status}
                            size="sm"
                          />
                        </td>
                        <td className={cn(tdNum, 'text-ink-2')}>
                          {formatSplitRate(a.currentSplitBps)}
                        </td>
                        {showExtraCols && (
                          <td className={cn(tdNum, 'text-ink-2')}>
                            {formatMoney(a.summary.totalCostsCents)}
                          </td>
                        )}
                        <td
                          className={cn(
                            tdNum,
                            'font-semibold',
                            pnlTextClass(a.summary.cashNetCents),
                          )}
                        >
                          {formatSignedMoney(a.summary.cashNetCents)}
                        </td>
                        <td className={cn(tdNum, 'font-medium')}>
                          <span className="text-ink-2">
                            {formatSignedMoney(a.summary.preSplitPnlCents)}
                          </span>
                          <span className="mx-0.5 text-ink-3" aria-hidden="true">
                            →
                          </span>
                          <span className={pnlTextClass(a.summary.afterSplitPnlCents)}>
                            {formatSignedMoney(a.summary.afterSplitPnlCents)}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2.5 text-right font-mono text-xs tabular-nums">
                          {a.latestBalanceCents !== null ? (
                            <>
                              <div className="font-medium whitespace-nowrap text-ink">
                                {formatMoney(a.latestBalanceCents)}
                              </div>
                              <div className="mt-0.5 font-sans text-[11px] leading-snug text-ink-3">
                                截至{' '}
                                <span className="whitespace-nowrap font-mono tabular-nums">
                                  {formatDateDot(a.latestBalanceDate)}
                                </span>
                                {staleness.stale && (
                                  <span className="mt-0.5 block text-warning">
                                    {staleness.behindActivity && a.lastActivityDate
                                      ? `余额可能滞后：最近活动 ${formatDateDot(a.lastActivityDate)}`
                                      : '余额快照已超过 3 天未更新'}
                                  </span>
                                )}
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="text-ink-3">—</div>
                              <div className="mt-0.5 font-sans text-[11px] leading-snug text-ink-3">
                                {a.lastActivityDate ? (
                                  <>
                                    最近活动{' '}
                                    <span className="whitespace-nowrap font-mono tabular-nums">
                                      {formatDateDot(a.lastActivityDate)}
                                    </span>
                                  </>
                                ) : (
                                  '暂无活动'
                                )}
                              </div>
                            </>
                          )}
                        </td>
                        <td
                          className="py-2.5 pr-4 pl-1 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <IconButton
                            size="sm"
                            variant="ghost"
                            label={`复制账号 ${a.name}`}
                            title={`复制账号 ${a.name}`}
                            icon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={(e) => {
                              e.stopPropagation();
                              openDuplicate(a);
                            }}
                            className="hover:border-accent-line hover:bg-accent-soft hover:text-accent"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Panel>

          <p className="text-xs leading-relaxed text-ink-3">
            状态说明：Eval / Funded / Live 计入活跃账号；已爆仓 / 已关闭仍保留全部收益与成本记录。状态可随时手动切换，不设强制流转。
          </p>
        </div>
      )}

      {accountSheet && (
        <AccountSheet
          open
          mode={accountSheet.mode}
          firms={firms}
          accountTypes={accountTypes}
          account={accountSheet.mode === 'duplicate' ? accountSheet.source : null}
          onClose={() => setAccountSheet(null)}
          onSaved={(created) => navigate(`/accounts/${created.id}`)}
        />
      )}

      {accounts.length > 0 && (
        <ManualPnlSheet
          key={`batch-pnl-${pnlSheetNonce}`}
          open={pnlSheetOpen}
          onClose={() => setPnlSheetOpen(false)}
          accounts={accounts}
        />
      )}
    </div>
  );
}
