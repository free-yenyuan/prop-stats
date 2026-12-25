import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Banknote,
  Copy,
  Loader2,
  Pencil,
  Receipt,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  Badge,
  Button,
  InlineError,
  Skeleton,
  Tabs,
  useToast,
  type TabItem,
} from '@/components/ui';
import { api } from '@/lib/api';
import type {
  AccountDetail,
  BootstrapResponse,
  CostEntry,
  ManualPnlEntry,
  PayoutEntry,
} from '@/lib/types';
import {
  COST_CATEGORY_LABELS,
  SPLIT_SOURCE_LABELS,
} from '@/lib/types';
import {
  formatDateDot,
  formatMoney,
  formatSplitRate,
} from '@/lib/format';
import {
  LEDGER_INVALIDATION,
  invalidateQueries,
  useApiQuery,
} from '@/lib/query';
import { AccountSheet } from '@/features/accounts/AccountSheet';
import { CostSheet } from '@/features/accounts/CostSheet';
import { DeleteAccountDialog } from '@/features/accounts/DeleteAccountDialog';
import { FirmMark } from '@/features/accounts/FirmMark';
import { ManualPnlSheet } from '@/features/accounts/ManualPnlSheet';
import { MoreActionsMenu } from '@/features/accounts/MoreActionsMenu';
import { PayoutSheet } from '@/features/accounts/PayoutSheet';
import { SplitSheet } from '@/features/accounts/SplitSheet';
import { StatusMenu } from '@/features/accounts/StatusMenu';
import { errMessage } from '@/features/accounts/utils';
import { CostsPayoutsTab } from '@/features/accounts/detail/CostsPayoutsTab';
import { ImportsTab } from '@/features/accounts/detail/ImportsTab';
import { KpiStrip } from '@/features/accounts/detail/KpiStrip';
import { PnlTab } from '@/features/accounts/detail/PnlTab';
import { SplitStatusTab } from '@/features/accounts/detail/SplitStatusTab';
import { TradesTab } from '@/features/accounts/detail/TradesTab';

type SheetKind = 'cost' | 'payout' | 'pnl' | 'split' | 'edit' | 'duplicate' | null;
type TabKey = 'pnl' | 'cash' | 'trades' | 'split' | 'imports';

const QUERY_SHEETS = ['cost', 'payout', 'pnl', 'split'] as const;

function BackLink() {
  return (
    <Link
      to="/accounts"
      className="mb-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-ink-3 transition-terminal hover:text-ink"
    >
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
      <span>返回账号列表</span>
    </Link>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="正在加载账号详情">
      <Skeleton width={110} height={14} />
      <div className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <Skeleton width={44} height={44} />
          <div className="space-y-2">
            <Skeleton width={260} height={12} />
            <Skeleton width={200} height={24} />
            <Skeleton width={320} height={12} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton width={76} height={32} />
          <Skeleton width={76} height={32} />
          <Skeleton width={76} height={32} />
          <Skeleton width={88} height={32} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-lg border border-line bg-surface-1 px-4 py-3.5">
            <Skeleton width={80} height={11} />
            <div className="mt-3">
              <Skeleton width={150} height={26} />
            </div>
            <div className="mt-3">
              <Skeleton width="80%" height={11} />
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-4 border-b border-line pb-2">
        <Skeleton width={72} height={20} />
        <Skeleton width={88} height={20} />
        <Skeleton width={72} height={20} />
        <Skeleton width={88} height={20} />
      </div>
      <div className="rounded-lg border border-line bg-surface-1 p-5">
        <Skeleton lines={5} />
      </div>
    </div>
  );
}

export default function AccountDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const detailQuery = useApiQuery<AccountDetail>(id ? `account:${id}` : null, () =>
    api.getAccountDetail(id as string),
  );
  const bootstrapQuery = useApiQuery<BootstrapResponse>('bootstrap', () => api.getBootstrap());

  const detail = detailQuery.data;
  const account = detail?.account ?? null;
  const firms = bootstrapQuery.data?.firms ?? [];
  const accountTypes = bootstrapQuery.data?.accountTypes ?? [];

  const [tab, setTab] = useState<TabKey>('pnl');
  const [sheet, setSheet] = useState<SheetKind>(null);
  // Sheets stay mounted and toggle `open` (so useDialogOverlay restores focus to
  // the opener on close); bumping the nonce on open remounts a fresh, reset form.
  const [sheetNonce, setSheetNonce] = useState(0);
  const [editingCost, setEditingCost] = useState<CostEntry | null>(null);
  const [editingPayout, setEditingPayout] = useState<PayoutEntry | null>(null);
  const [payoutIntent, setPayoutIntent] = useState<'mark-paid' | null>(null);
  const [editingManual, setEditingManual] = useState<ManualPnlEntry | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const newParam = searchParams.get('new');

  // Reset transient UI when switching to another account (same route component).
  useEffect(() => {
    setSheet(null);
    setEditingCost(null);
    setEditingPayout(null);
    setPayoutIntent(null);
    setEditingManual(null);
    setDeleteOpen(false);
    setTab('pnl');
  }, [id]);

  // Quick actions: ?new=cost|payout|pnl|split -> open matching sheet, then clear the param.
  useEffect(() => {
    if (!newParam) return;
    if ((QUERY_SHEETS as ReadonlyArray<string>).includes(newParam)) {
      setEditingCost(null);
      setEditingPayout(null);
      setPayoutIntent(null);
      setEditingManual(null);
      setSheetNonce((n) => n + 1);
      setSheet(newParam as SheetKind);
    }
    setSearchParams({}, { replace: true });
  }, [newParam, setSearchParams]);

  const openSheet = (kind: Exclude<SheetKind, null>) => {
    setSheetNonce((n) => n + 1);
    setSheet(kind);
  };

  const closeSheet = () => {
    setSheet(null);
    setEditingCost(null);
    setEditingPayout(null);
    setPayoutIntent(null);
    setEditingManual(null);
  };

  const openCost = () => {
    setEditingCost(null);
    openSheet('cost');
  };
  const openCostEdit = (cost: CostEntry) => {
    setEditingCost(cost);
    openSheet('cost');
  };
  const openPayout = () => {
    setEditingPayout(null);
    setPayoutIntent(null);
    openSheet('payout');
  };
  const openPayoutEdit = (payout: PayoutEntry) => {
    setEditingPayout(payout);
    setPayoutIntent(null);
    openSheet('payout');
  };
  const openPayoutMarkPaid = (payout: PayoutEntry) => {
    setEditingPayout(payout);
    setPayoutIntent('mark-paid');
    openSheet('payout');
  };
  const openManual = () => {
    setEditingManual(null);
    openSheet('pnl');
  };
  const openManualEdit = (entry: ManualPnlEntry) => {
    setEditingManual(entry);
    openSheet('pnl');
  };
  const openSplit = () => openSheet('split');
  const openEdit = () => {
    if (!bootstrapQuery.data) {
      bootstrapQuery.reload();
      toast.info('正在加载机构与账号类型', { description: '加载完成后请再次点击「编辑资料」。' });
      return;
    }
    openSheet('edit');
  };
  const openDuplicate = () => {
    if (!bootstrapQuery.data) {
      bootstrapQuery.reload();
      toast.info('正在加载机构与账号类型', { description: '加载完成后请再次点击「复制账号」。' });
      return;
    }
    openSheet('duplicate');
  };

  /* ---------------- Ledger deletes with undo ---------------- */

  const undoDeleteCost = async (cost: CostEntry) => {
    try {
      await api.saveCost({
        accountId: cost.accountId ?? id,
        firmId: cost.firmId ?? undefined,
        category: cost.category,
        amountCents: cost.amountCents,
        incurredOn: cost.incurredOn,
        note: cost.note,
      });
      invalidateQueries(LEDGER_INVALIDATION);
      toast.info('已撤销，成本记录已恢复');
    } catch (err) {
      toast.error('撤销失败', { description: errMessage(err) });
    }
  };

  const handleDeleteCost = async (cost: CostEntry) => {
    try {
      await api.deleteCost(cost.id);
      invalidateQueries(LEDGER_INVALIDATION);
      toast.success('成本记录已删除', {
        description: `${COST_CATEGORY_LABELS[cost.category]} · ${formatMoney(cost.amountCents)} · ${formatDateDot(cost.incurredOn)}`,
        action: { label: '撤销', onClick: () => void undoDeleteCost(cost) },
      });
    } catch (err) {
      toast.error('删除成本失败', { description: errMessage(err) });
    }
  };

  const undoDeletePayout = async (payout: PayoutEntry) => {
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
      toast.info('已撤销，出金记录已恢复');
    } catch (err) {
      toast.error('撤销失败', { description: errMessage(err) });
    }
  };

  const handleDeletePayout = async (payout: PayoutEntry) => {
    try {
      await api.deletePayout(payout.id);
      invalidateQueries(LEDGER_INVALIDATION);
      toast.success('出金记录已删除', {
        description: `申请毛额 ${formatMoney(payout.grossCents)} · ${formatDateDot(payout.requestedOn)}`,
        action: { label: '撤销', onClick: () => void undoDeletePayout(payout) },
      });
    } catch (err) {
      toast.error('删除出金失败', { description: errMessage(err) });
    }
  };

  const undoDeleteManual = async (entry: ManualPnlEntry) => {
    try {
      await api.saveManualPnl({
        accountId: entry.accountId,
        tradeDate: entry.tradeDate,
        amountCents: entry.amountCents,
        note: entry.note,
      });
      invalidateQueries(LEDGER_INVALIDATION);
      toast.info('已撤销，手工收益已恢复');
    } catch (err) {
      toast.error('撤销失败', { description: errMessage(err) });
    }
  };

  const handleDeleteManual = async (entry: ManualPnlEntry) => {
    try {
      await api.deleteManualPnl(entry.id);
      invalidateQueries(LEDGER_INVALIDATION);
      toast.success('手工收益已删除', {
        description: `${entry.tradeDate} · ${formatMoney(entry.amountCents, { sign: 'always' })}`,
        action: { label: '撤销', onClick: () => void undoDeleteManual(entry) },
      });
    } catch (err) {
      toast.error('删除手工收益失败', { description: errMessage(err) });
    }
  };

  /* ---------------- Render states ---------------- */

  if (!id) {
    return (
      <div>
        <BackLink />
        <InlineError title="缺少账号 ID" message="请从账号列表进入账号详情。" />
      </div>
    );
  }

  if (!detail && detailQuery.loading) {
    return <DetailSkeleton />;
  }

  if (!detail) {
    return (
      <div>
        <BackLink />
        <InlineError
          title="账号详情加载失败"
          message={detailQuery.error ?? '账号不存在或已被删除。'}
          onRetry={detailQuery.reload}
        />
      </div>
    );
  }

  const refreshing = detailQuery.loading;
  const tabItems: TabItem<TabKey>[] = [
    { value: 'pnl', label: '收益明细', count: detail.dailyPnl.length },
    { value: 'cash', label: '成本与出金', count: detail.costs.length + detail.payouts.length },
    { value: 'trades', label: '交易记录', count: detail.trades.length },
    { value: 'split', label: '分成与状态' },
    { value: 'imports', label: '导入记录', count: detail.imports.length },
  ];

  return (
    <div>
      {/* Header */}
      <header className="mb-5 border-b border-line pb-5">
        <BackLink />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-3">
              <FirmMark name={account?.firmName ?? ''} size="lg" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
                  <span className="font-medium text-ink-2">{account?.firmName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{account?.accountTypeName ?? '未设置账号类型'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    规模{' '}
                    <span className="font-mono tabular-nums text-ink-2">
                      {formatMoney(account?.sizeCents ?? 0)}
                    </span>
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                  <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-[24px]">
                    {account?.name}
                  </h1>
                  {account && (
                    <StatusMenu
                      accountId={account.id}
                      accountName={account.name}
                      status={account.status}
                      size="md"
                    />
                  )}
                  {account && (
                    <button
                      type="button"
                      onClick={openSplit}
                      aria-label={`调整分成比例，当前 ${formatSplitRate(account.currentSplitBps)}（${SPLIT_SOURCE_LABELS[account.currentSplitSource]}）`}
                      title="点击调整分成比例"
                      className="cursor-pointer rounded-md transition-terminal hover:brightness-110 active:translate-y-[0.5px]"
                    >
                      <Badge tone="accent" mono className="gap-1">
                        分成 {formatSplitRate(account.currentSplitBps)}
                        <span className="font-sans font-normal text-accent">
                          · {SPLIT_SOURCE_LABELS[account.currentSplitSource]}
                        </span>
                      </Badge>
                    </button>
                  )}
                  {refreshing && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-ink-3" role="status">
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      更新中
                    </span>
                  )}
                </div>
              </div>
            </div>

            {account && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-3 sm:pl-14">
                <span>
                  开户{' '}
                  <span className="font-mono tabular-nums text-ink-2">
                    {formatDateDot(account.openedOn)}
                  </span>
                </span>
                {account.closedOn && (
                  <span>
                    关闭{' '}
                    <span className="font-mono tabular-nums text-ink-2">
                      {formatDateDot(account.closedOn)}
                    </span>
                  </span>
                )}
                <span>
                  最近活动{' '}
                  <span className="font-mono tabular-nums text-ink-2">
                    {account.lastActivityDate ? formatDateDot(account.lastActivityDate) : '—'}
                  </span>
                </span>
                {account.aliases.map((alias) => (
                  <span key={alias.id}>
                    Tradovate{' '}
                    <span className="font-mono tabular-nums text-ink-2">{alias.externalId}</span>
                  </span>
                ))}
              </div>
            )}
            {account?.notes && (
              <p className="mt-2 max-w-3xl text-xs leading-relaxed whitespace-pre-wrap text-ink-2 sm:pl-14">
                {account.notes}
              </p>
            )}
          </div>

          {/* Actions: three primary daily actions + overflow 更多 menu */}
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <Button
              variant="secondary"
              size="sm"
              icon={<Receipt className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={openCost}
            >
              记成本
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<Banknote className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={openPayout}
            >
              记出金
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={openManual}
            >
              记收益
            </Button>
            <MoreActionsMenu
              menuLabel="更多账号操作"
              items={[
                {
                  id: 'duplicate',
                  label: '复制账号',
                  icon: <Copy className="h-3.5 w-3.5" aria-hidden="true" />,
                  onSelect: openDuplicate,
                },
                {
                  id: 'split',
                  label: '调整分成',
                  icon: <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />,
                  onSelect: openSplit,
                },
                {
                  id: 'edit',
                  label: '编辑资料',
                  icon: <Pencil className="h-3.5 w-3.5" aria-hidden="true" />,
                  onSelect: openEdit,
                },
                {
                  id: 'delete',
                  label: '删除账号',
                  tone: 'danger',
                  icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
                  onSelect: () => setDeleteOpen(true),
                },
              ]}
            />
          </div>
        </div>
      </header>

      {detailQuery.error && (
        <InlineError
          compact
          className="mb-4"
          message={`刷新账号数据失败：${detailQuery.error}`}
          onRetry={detailQuery.reload}
        />
      )}

      {/* KPI strip */}
      <KpiStrip detail={detail} />

      {/* Tabs */}
      <div className="mt-6">
        <Tabs<TabKey>
          value={tab}
          onChange={setTab}
          items={tabItems}
          ariaLabel="账号明细标签页"
        />
        <div className="pt-4" role="tabpanel" aria-label={tabItems.find((t) => t.value === tab)?.label as string}>
          {tab === 'pnl' && (
            <PnlTab
              detail={detail}
              onEditManual={openManualEdit}
              onDeleteManual={handleDeleteManual}
            />
          )}
          {tab === 'cash' && (
            <CostsPayoutsTab
              detail={detail}
              onEditCost={openCostEdit}
              onDeleteCost={handleDeleteCost}
              onEditPayout={openPayoutEdit}
              onDeletePayout={handleDeletePayout}
              onMarkPayoutPaid={openPayoutMarkPaid}
            />
          )}
          {tab === 'trades' && <TradesTab detail={detail} onImport={() => navigate('/import')} />}
          {tab === 'split' && <SplitStatusTab detail={detail} onAdjustSplit={openSplit} />}
          {tab === 'imports' && <ImportsTab detail={detail} onImport={() => navigate('/import')} />}
        </div>
      </div>

      {/* Sheets: always mounted, toggled via `open` so closing restores focus to the opener */}
      {account && (
        <CostSheet
          key={`cost-${sheetNonce}`}
          open={sheet === 'cost'}
          onClose={closeSheet}
          accountId={account.id}
          accountName={account.name}
          cost={editingCost}
        />
      )}
      <PayoutSheet
        key={`payout-${sheetNonce}`}
        open={sheet === 'payout'}
        onClose={closeSheet}
        detail={detail}
        payout={editingPayout}
        intent={payoutIntent}
      />
      <ManualPnlSheet
        key={`pnl-${sheetNonce}`}
        open={sheet === 'pnl'}
        onClose={closeSheet}
        detail={detail}
        accounts={bootstrapQuery.data?.accounts}
        entry={editingManual}
      />
      <SplitSheet
        key={`split-${sheetNonce}`}
        open={sheet === 'split'}
        onClose={closeSheet}
        detail={detail}
      />
      {account && bootstrapQuery.data && (
        <>
          <AccountSheet
            key={`edit-${sheetNonce}`}
            open={sheet === 'edit'}
            mode="edit"
            firms={firms}
            accountTypes={accountTypes}
            account={account}
            onClose={closeSheet}
          />
          <AccountSheet
            key={`dup-${sheetNonce}`}
            open={sheet === 'duplicate'}
            mode="duplicate"
            firms={firms}
            accountTypes={accountTypes}
            account={account}
            onClose={closeSheet}
            onSaved={(created) => navigate(`/accounts/${created.id}`)}
          />
        </>
      )}
      {account && (
        <DeleteAccountDialog
          open={deleteOpen}
          onClose={() => setDeleteOpen(false)}
          account={account}
          onDeleted={() => navigate('/accounts', { replace: true })}
        />
      )}
    </div>
  );
}
