import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowDownToLine,
  FilterX,
  Plus,
  ReceiptText,
  Search,
  SearchX,
  SlidersHorizontal,
  Wallet,
  X,
} from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  InlineError,
  Input,
  PageHeader,
  Panel,
  SegmentedControl,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateDot, formatMoney } from '@/lib/format';
import { LEDGER_INVALIDATION, invalidateQueries, useApiQuery } from '@/lib/query';
import {
  COST_CATEGORY_LABELS,
  PAYOUT_STATUS_LABELS,
  type CostEntry,
  type PayoutEntry,
} from '@/lib/types';
import { CashSummaryStrip } from '@/features/cash/CashSummaryStrip';
import { CostSheet } from '@/features/cash/CostSheet';
import { LedgerTable } from '@/features/cash/LedgerTable';
import { PayoutSheet } from '@/features/cash/PayoutSheet';
import {
  buildLedgerRows,
  costCashFlowCents,
  filterLedgerRows,
  formatSignedMoney,
  payoutRelevantDate,
  summarizeRows,
  type LedgerTab,
  type PayoutStatusFilter,
} from '@/features/cash/ledger';

type DeleteTarget =
  | { kind: 'cost'; cost: CostEntry; error?: string }
  | { kind: 'payout'; payout: PayoutEntry; error?: string };

const ONBOARDING_STEPS = [
  {
    title: '创建机构与账号类型',
    desc: '在设置中配置机构默认分成与账号类型（可留空跟随公司默认）。',
  },
  {
    title: '新建账号',
    desc: '选择机构、账号类型和初始分成，开始追踪每个账号的收益。',
  },
  {
    title: '记录或导入',
    desc: '回到这里记成本、记出金，或导入 Tradovate Cash History / Performance。',
  },
];

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : '操作失败，请重试';
}

export default function CashPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const ledgerQuery = useApiQuery('cash:ledger', () => api.listCashLedger());
  const dashboardQuery = useApiQuery('dashboard', () => api.getDashboard({}));
  const bootstrapQuery = useApiQuery('bootstrap', () => api.getBootstrap());

  const bootstrap = bootstrapQuery.data;
  const firms = useMemo(() => bootstrap?.firms ?? [], [bootstrap]);
  const accounts = useMemo(() => bootstrap?.accounts ?? [], [bootstrap]);
  const costs = useMemo(() => ledgerQuery.data?.costs ?? [], [ledgerQuery.data]);
  const payouts = useMemo(() => ledgerQuery.data?.payouts ?? [], [ledgerQuery.data]);

  /* ----------------------------- filters ----------------------------- */
  const [tab, setTab] = useState<LedgerTab>('all');
  const [firmId, setFirmId] = useState('all');
  const [accountId, setAccountId] = useState('all');
  const [status, setStatus] = useState<PayoutStatusFilter>('all');
  const [query, setQuery] = useState('');

  /* ------------------------------ sheets ----------------------------- */
  const [costSheet, setCostSheet] = useState<{ open: boolean; cost: CostEntry | null }>({
    open: false,
    cost: null,
  });
  const [payoutSheet, setPayoutSheet] = useState<{
    open: boolean;
    payout: PayoutEntry | null;
    intent: 'create' | 'edit' | 'mark-paid';
  }>({
    open: false,
    payout: null,
    intent: 'create',
  });

  const openPayoutCreate = () => setPayoutSheet({ open: true, payout: null, intent: 'create' });
  const openPayoutEdit = (payout: PayoutEntry) =>
    setPayoutSheet({ open: true, payout, intent: 'edit' });
  const openPayoutMarkPaid = (payout: PayoutEntry) =>
    setPayoutSheet({ open: true, payout, intent: 'mark-paid' });
  const closePayoutSheet = () =>
    setPayoutSheet({ open: false, payout: null, intent: 'create' });

  /* ----------------------------- deletion ---------------------------- */
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const rows = useMemo(() => buildLedgerRows(costs, payouts, accounts), [costs, payouts, accounts]);

  const costCount = useMemo(() => rows.filter((row) => row.kind === 'cost').length, [rows]);
  const payoutCount = rows.length - costCount;
  const paidCount = useMemo(() => payouts.filter((p) => p.status === 'paid').length, [payouts]);
  const pendingCount = useMemo(() => payouts.filter((p) => p.status === 'pending').length, [payouts]);

  const filteredRows = useMemo(
    () => filterLedgerRows(rows, { tab, firmId, accountId, status, query }),
    [rows, tab, firmId, accountId, status, query],
  );
  const filteredSummary = useMemo(() => summarizeRows(filteredRows), [filteredRows]);

  const accountOptions = useMemo(
    () =>
      accounts
        .filter((account) => firmId === 'all' || account.firmId === firmId)
        .map((account) => ({
          value: account.id,
          label: firmId === 'all' ? `${account.name} · ${account.firmName}` : account.name,
        })),
    [accounts, firmId],
  );

  const statusFilterVisible = tab !== 'cost' && payouts.length > 0;
  const activeFilterCount =
    (firmId !== 'all' ? 1 : 0) +
    (accountId !== 'all' ? 1 : 0) +
    (query.trim() ? 1 : 0) +
    (statusFilterVisible && status !== 'all' ? 1 : 0);

  const clearFilters = useCallback(() => {
    setFirmId('all');
    setAccountId('all');
    setStatus('all');
    setQuery('');
  }, []);

  const handleFirmFilterChange = (nextFirmId: string) => {
    setFirmId(nextFirmId);
    if (accountId !== 'all') {
      const acc = accounts.find((item) => item.id === accountId);
      if (!acc || (nextFirmId !== 'all' && acc.firmId !== nextFirmId)) setAccountId('all');
    }
  };

  const reloadAll = useCallback(() => {
    ledgerQuery.reload();
    dashboardQuery.reload();
    bootstrapQuery.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerQuery.reload, dashboardQuery.reload, bootstrapQuery.reload]);

  /* --------------------------- quick actions ------------------------- */
  const newParam = searchParams.get('new');
  useEffect(() => {
    if (!newParam) return;
    if (!bootstrap) {
      if (bootstrapQuery.error) setSearchParams({}, { replace: true });
      return;
    }
    if (newParam === 'cost') {
      if (accounts.length > 0) setCostSheet({ open: true, cost: null });
      else toast.info('请先创建账号', { description: '记录成本前需要先有机构与账号。' });
    } else if (newParam === 'payout') {
      if (accounts.length > 0) setPayoutSheet({ open: true, payout: null, intent: 'create' });
      else toast.info('请先创建账号', { description: '出金记录需要绑定到具体账号。' });
    }
    setSearchParams({}, { replace: true });
  }, [newParam, bootstrap, bootstrapQuery.error, accounts.length, setSearchParams, toast]);

  /* --------------------------- save handlers ------------------------- */
  const handleCostSaved = (entry: CostEntry, mode: 'create' | 'edit') => {
    setCostSheet({ open: false, cost: null });
    const impact = costCashFlowCents(entry);
    if (mode === 'edit') {
      toast.success('成本记录已更新', {
        description: `${COST_CATEGORY_LABELS[entry.category]} · ${formatSignedMoney(impact)} · ${formatDateDot(entry.incurredOn)}`,
      });
    } else {
      toast.success(entry.category === 'refund' ? '已记录费用返还' : '已记录成本', {
        description: `${COST_CATEGORY_LABELS[entry.category]} · ${formatSignedMoney(impact)} · ${entry.accountName ?? entry.firmName ?? '机构级'}`,
      });
    }
  };

  const handlePayoutSaved = (entry: PayoutEntry, mode: 'create' | 'edit') => {
    const wasMarkPaid = payoutSheet.intent === 'mark-paid';
    closePayoutSheet();
    const detail =
      entry.status === 'paid'
        ? `实际到账 ${formatMoney(entry.netCents ?? 0)} · 申请 ${formatMoney(entry.grossCents)}`
        : entry.status === 'pending'
          ? `待处理 · 申请 ${formatMoney(entry.grossCents)} 计入在途`
          : `已取消 · 申请 ${formatMoney(entry.grossCents)}，不计入统计`;
    toast.success(
      wasMarkPaid ? '已标记到账' : mode === 'edit' ? '出金记录已更新' : '已记录出金',
      { description: `${entry.accountName} · ${detail}` },
    );
  };

  /* -------------------------- delete + undo -------------------------- */
  const restoreCost = async (cost: CostEntry) => {
    try {
      await api.saveCost({
        accountId: cost.accountId,
        firmId: cost.firmId,
        category: cost.category,
        amountCents: cost.amountCents,
        incurredOn: cost.incurredOn,
        note: cost.note,
      });
      invalidateQueries(LEDGER_INVALIDATION);
      toast.success('已恢复成本记录', {
        description: `${COST_CATEGORY_LABELS[cost.category]} · ${formatMoney(cost.amountCents)}`,
      });
    } catch (err) {
      toast.error('恢复成本记录失败', { description: errorMessage(err) });
    }
  };

  const restorePayout = async (payout: PayoutEntry) => {
    try {
      await api.savePayout({
        accountId: payout.accountId,
        requestedOn: payout.requestedOn,
        paidOn: payout.paidOn,
        grossCents: payout.grossCents,
        netCents: payout.netCents,
        status: payout.status,
        note: payout.note,
      });
      invalidateQueries(LEDGER_INVALIDATION);
      toast.success('已恢复出金记录', {
        description: `${payout.accountName} · ${formatMoney(payout.grossCents)} · ${PAYOUT_STATUS_LABELS[payout.status]}`,
      });
    } catch (err) {
      toast.error('恢复出金记录失败', { description: errorMessage(err) });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'cost') {
        const target = deleteTarget.cost;
        await api.deleteCost(target.id);
        invalidateQueries(LEDGER_INVALIDATION);
        setDeleteTarget(null);
        toast.success('已删除成本记录', {
          description: `${COST_CATEGORY_LABELS[target.category]} · ${formatSignedMoney(costCashFlowCents(target))} · ${formatDateDot(target.incurredOn)}`,
          action: {
            label: '撤销',
            onClick: () => {
              void restoreCost(target);
            },
          },
        });
      } else {
        const target = deleteTarget.payout;
        await api.deletePayout(target.id);
        invalidateQueries(LEDGER_INVALIDATION);
        setDeleteTarget(null);
        toast.success('已删除出金记录', {
          description: `${target.accountName} · ${formatMoney(target.grossCents)} · ${PAYOUT_STATUS_LABELS[target.status]}`,
          action: {
            label: '撤销',
            onClick: () => {
              void restorePayout(target);
            },
          },
        });
      }
    } catch (err) {
      const message = errorMessage(err);
      setDeleteTarget((prev) => (prev ? { ...prev, error: message } : prev));
    } finally {
      setDeleting(false);
    }
  };

  /* ------------------------------ header ----------------------------- */
  const bootstrapLoading = bootstrapQuery.loading && !bootstrap;
  const bootstrapFailed = Boolean(bootstrapQuery.error) && !bootstrap;
  const hasAccounts = accounts.length > 0;

  const header = (
    <PageHeader
      eyebrow="CASH LEDGER"
      title="资金流水"
      subtitle="记录成本与出金，以实际到账现金核对真实落袋收益：已落袋 = 实际到账出金 − 成本。"
      actions={
        hasAccounts ? (
          <>
            <Button
              variant="secondary"
              icon={<ReceiptText className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setCostSheet({ open: true, cost: null })}
            >
              记成本
            </Button>
            <Button
              variant="primary"
              icon={<ArrowDownToLine className="h-4 w-4" aria-hidden="true" />}
              onClick={openPayoutCreate}
            >
              记出金
            </Button>
          </>
        ) : undefined
      }
    />
  );

  if (bootstrapFailed) {
    return (
      <div className="space-y-5">
        {header}
        <InlineError
          title="无法读取机构与账号信息"
          message={bootstrapQuery.error ?? '加载失败，请重试。'}
          onRetry={reloadAll}
        />
      </div>
    );
  }

  if (bootstrapLoading) {
    return (
      <div className="space-y-5">
        {header}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="rounded-lg border border-line bg-surface-1 px-4 py-3.5">
              <Skeleton width={84} height={12} />
              <Skeleton className="mt-4" width="62%" height={24} />
              <Skeleton className="mt-3" width="82%" height={11} />
            </div>
          ))}
        </div>
        <Panel noPadding>
          <div className="p-5" aria-busy="true" aria-label="正在加载资金流水">
            <Skeleton lines={7} />
          </div>
        </Panel>
      </div>
    );
  }

  if (!hasAccounts) {
    return (
      <div className="space-y-5">
        {header}
        <Panel padding="lg">
          <EmptyState
            icon={<Wallet className="h-5 w-5" aria-hidden="true" />}
            title="还没有可记账的账号"
            description="资金流水需要绑定机构与账号。先创建你的第一个账号，或前往设置配置机构与默认分成；已有 Tradovate 报表也可以直接导入。"
            action={
              <>
                <Button
                  variant="primary"
                  icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => navigate('/accounts?new=1')}
                >
                  新建账号
                </Button>
                <Button
                  variant="secondary"
                  icon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => navigate('/settings')}
                >
                  前往设置
                </Button>
                <Button
                  variant="outline"
                  icon={<ArrowDownToLine className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => navigate('/import')}
                >
                  导入 Tradovate
                </Button>
              </>
            }
          />
          <div className="mx-auto mt-6 grid max-w-3xl gap-2.5 sm:grid-cols-3">
            {ONBOARDING_STEPS.map((step, index) => (
              <div
                key={step.title}
                className="rounded-md border border-line-subtle bg-surface-2/35 px-3.5 py-3"
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-accent-line bg-accent-soft font-mono text-[11px] text-accent">
                    {index + 1}
                  </span>
                  <span className="text-[12.5px] font-medium text-ink">{step.title}</span>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-3">{step.desc}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    );
  }

  /* ---------------------------- ledger body -------------------------- */
  const ledgerInitialLoading = ledgerQuery.loading && !ledgerQuery.data;
  const ledgerFailed = Boolean(ledgerQuery.error) && !ledgerQuery.data;

  let ledgerBody: ReactNode;
  if (ledgerInitialLoading) {
    ledgerBody = (
      <div className="p-5" aria-busy="true" aria-label="正在加载资金流水">
        <Skeleton lines={7} />
      </div>
    );
  } else if (ledgerFailed) {
    ledgerBody = (
      <div className="p-5">
        <InlineError
          title="资金流水加载失败"
          message={ledgerQuery.error ?? '无法读取成本与出金记录，请重试。'}
          onRetry={reloadAll}
        />
      </div>
    );
  } else if (rows.length === 0) {
    ledgerBody = (
      <div className="p-5 sm:p-6">
        <EmptyState
          icon={<ReceiptText className="h-5 w-5" aria-hidden="true" />}
          title="还没有资金记录"
          description="记录第一笔成本或出金，开始用真实现金核对落袋收益。成本 100% 计入不分成，出金按实际到账净额计入。"
          action={
            <>
              <Button
                variant="secondary"
                icon={<ReceiptText className="h-4 w-4" aria-hidden="true" />}
                onClick={() => setCostSheet({ open: true, cost: null })}
              >
                记成本
              </Button>
              <Button
                variant="secondary"
                icon={<ArrowDownToLine className="h-4 w-4" aria-hidden="true" />}
                onClick={openPayoutCreate}
              >
                记出金
              </Button>
            </>
          }
        />
      </div>
    );
  } else {
    ledgerBody = (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5 pb-3 sm:px-5">
          <SegmentedControl<LedgerTab>
            value={tab}
            onChange={setTab}
            ariaLabel="流水类型"
            options={[
              { value: 'all', label: '全部', count: rows.length },
              { value: 'cost', label: '成本', count: costCount },
              { value: 'payout', label: '出金', count: payoutCount },
            ]}
          />
          <span className="hidden text-[11.5px] text-ink-3 md:inline">
            成本按发生日 · 已到账按到账日 · 待处理 / 已取消按申请日
          </span>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-line px-4 py-3 sm:px-5 lg:flex-row lg:items-center">
          <div className="w-full lg:max-w-[300px] lg:flex-1">
            <Input
              aria-label="搜索流水"
              placeholder="搜索备注、账号或机构…"
              value={query}
              onValueChange={setQuery}
              prefix={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
              suffix={
                query ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => setQuery('')}
                    className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-ink-3 transition-terminal hover:bg-white/[0.07] hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : undefined
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div className="min-w-0 sm:w-[150px]">
              <Select
                aria-label="按机构筛选"
                value={firmId}
                onValueChange={handleFirmFilterChange}
                options={[
                  { value: 'all', label: '全部机构' },
                  ...firms.map((firm) => ({ value: firm.id, label: firm.name })),
                ]}
              />
            </div>
            <div className="min-w-0 sm:w-[168px]">
              <Select
                aria-label="按账号筛选"
                value={accountId}
                onValueChange={setAccountId}
                options={[
                  { value: 'all', label: firmId === 'all' ? '全部账号' : '所选机构全部账号' },
                  ...accountOptions,
                ]}
              />
            </div>
            {statusFilterVisible && (
              <div className="col-span-2 min-w-0 sm:col-span-1 sm:w-[140px]">
                <Select
                  aria-label="按出金状态筛选"
                  value={status}
                  onValueChange={(value) => setStatus(value as PayoutStatusFilter)}
                  options={[
                    { value: 'all', label: '全部出金状态' },
                    { value: 'pending', label: '待处理' },
                    { value: 'paid', label: '已到账' },
                    { value: 'cancelled', label: '已取消' },
                  ]}
                />
              </div>
            )}
            {activeFilterCount > 0 && (
              <Button
                variant="ghost"
                size="md"
                onClick={clearFilters}
                icon={<FilterX className="h-3.5 w-3.5" aria-hidden="true" />}
                className="col-span-2 text-xs sm:col-span-1"
              >
                清除筛选{activeFilterCount > 1 ? `（${activeFilterCount}）` : ''}
              </Button>
            )}
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <div className="border-t border-line p-5">
            <EmptyState
              compact
              icon={<SearchX className="h-4 w-4" aria-hidden="true" />}
              title="没有符合条件的记录"
              description="当前筛选或搜索条件下没有匹配的成本或出金记录，试试调整条件或清除筛选。"
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<FilterX className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={clearFilters}
                >
                  清除筛选
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-4 py-2 sm:px-5">
              <span className="text-[11.5px] text-ink-3">
                显示 <span className="font-mono text-ink-2">{filteredRows.length}</span> / {rows.length} 条记录
              </span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11.5px] tabular-nums text-ink-3">
                <span>成本 {formatMoney(filteredSummary.costContributionCents)}</span>
                <span>已到账 {formatMoney(filteredSummary.paidOutCents)}</span>
                {filteredSummary.pendingOutCents > 0 && (
                  <span>在途 {formatMoney(filteredSummary.pendingOutCents)}</span>
                )}
              </span>
            </div>
            <div className="border-t border-line">
              <LedgerTable
                rows={filteredRows}
                onEditCost={(cost) => setCostSheet({ open: true, cost })}
                onDeleteCost={(cost) => setDeleteTarget({ kind: 'cost', cost })}
                onEditPayout={openPayoutEdit}
                onMarkPayoutPaid={openPayoutMarkPaid}
                onDeletePayout={(payout) => setDeleteTarget({ kind: 'payout', payout })}
              />
            </div>
          </>
        )}
      </>
    );
  }

  const confirmTitle =
    deleteTarget?.kind === 'cost' ? '删除这条成本记录？' : '删除这条出金记录？';
  const confirmConsequences = (() => {
    if (!deleteTarget) return null;
    if (deleteTarget.kind === 'cost') {
      return deleteTarget.cost.category === 'refund'
        ? '删除后不再冲减成本，已支付成本会相应增加，并立即重算总览与账号统计。'
        : '删除后已支付成本会相应减少，并立即重算总览与账号统计。';
    }
    if (deleteTarget.payout.status === 'paid') {
      return '该笔已到账出金将从「实际到账出金」中移除，并重算已落袋净收益。';
    }
    if (deleteTarget.payout.status === 'pending') {
      return '该笔待处理出金将从「在途出金」中移除。';
    }
    return '仅删除这条已取消的出金记录，不影响任何统计。';
  })();

  return (
    <div className="space-y-5">
      {header}

      <CashSummaryStrip
        summary={dashboardQuery.data?.summary}
        loading={dashboardQuery.loading}
        error={dashboardQuery.error}
        costCount={costs.length}
        paidCount={paidCount}
        pendingCount={pendingCount}
        onRetry={reloadAll}
      />

      <Panel noPadding>{ledgerBody}</Panel>

      <p className="px-1 text-[12px] leading-relaxed text-ink-3">
        口径：成本 100% 计入且不参与分成（流水行以 − 号珊瑚色显示支出、+ 号翠绿色显示返还），费用返还冲减总成本；出金以「已到账」的实际到账净额计入已落袋，待处理按申请金额计入在途，已取消不计入任何统计。编辑或删除后，总览、账号与资金流水会同步刷新。
      </p>

      <CostSheet
        open={costSheet.open}
        cost={costSheet.cost}
        firms={firms}
        accounts={accounts}
        defaultFirmId={firmId !== 'all' ? firmId : null}
        defaultAccountId={accountId !== 'all' ? accountId : null}
        onClose={() => setCostSheet({ open: false, cost: null })}
        onSaved={handleCostSaved}
      />

      <PayoutSheet
        open={payoutSheet.open}
        payout={payoutSheet.payout}
        intent={payoutSheet.intent === 'mark-paid' ? 'mark-paid' : null}
        accounts={accounts}
        defaultAccountId={accountId !== 'all' ? accountId : null}
        onClose={closePayoutSheet}
        onSaved={handlePayoutSaved}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        loading={deleting}
        tone="danger"
        title={confirmTitle}
        confirmLabel={deleteTarget?.kind === 'cost' ? '删除成本' : '删除出金'}
        cancelLabel="取消"
        description={
          <div className="space-y-2">
            <p>
              {deleteTarget?.kind === 'cost'
                ? `将删除 ${formatDateDot(deleteTarget.cost.incurredOn)} 的「${COST_CATEGORY_LABELS[deleteTarget.cost.category]}」${formatMoney(deleteTarget.cost.amountCents)}（${deleteTarget.cost.accountName ?? '机构级'}${deleteTarget.cost.firmName ? ` · ${deleteTarget.cost.firmName}` : ''}）。`
                : deleteTarget
                  ? `将删除 ${formatDateDot(payoutRelevantDate(deleteTarget.payout))} 的${PAYOUT_STATUS_LABELS[deleteTarget.payout.status]}出金 ${formatMoney(deleteTarget.payout.grossCents)}（${deleteTarget.payout.accountName} · ${deleteTarget.payout.firmName}）${
                      deleteTarget.payout.status === 'paid' && deleteTarget.payout.netCents !== null
                        ? `，实际到账 ${formatMoney(deleteTarget.payout.netCents)}`
                        : ''
                    }。`
                  : ''}
            </p>
            {deleteTarget?.error && (
              <p
                role="alert"
                className="rounded-md border border-loss-line bg-loss-soft/80 px-2.5 py-2 text-xs leading-relaxed text-loss"
              >
                {deleteTarget.error}
              </p>
            )}
          </div>
        }
        consequences={confirmConsequences}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
