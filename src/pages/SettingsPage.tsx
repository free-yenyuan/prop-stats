import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Check,
  HardDrive,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  IconButton,
  InlineError,
  PageHeader,
  Panel,
  Skeleton,
  Tabs,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { firmAccent, formatDateCN, formatSplitRate } from '@/lib/format';
import { LEDGER_INVALIDATION, invalidateQueries, useApiQuery } from '@/lib/query';
import type { AccountType, Firm } from '@/lib/types';
import { CurrencyPanel } from '@/features/settings/CurrencyPanel';
import { FirmSheet } from '@/features/settings/FirmSheet';
import { PlanSheet } from '@/features/settings/PlanSheet';
import { SyncSplitSheet, type SyncSplitResult } from '@/features/settings/SyncSplitSheet';

type DeleteTarget =
  | { kind: 'firm'; firm: Firm; error?: string }
  | { kind: 'plan'; plan: AccountType; firmName: string; error?: string };

const ACCOUNTING_RULES = [
  {
    term: '分成前',
    formula: '平仓盈亏 − 佣金 − 其他调整',
    desc: '含手工收益与其他费用；入金与资金划转只影响余额，不计入盈亏。',
  },
  {
    term: '分成后',
    formula: '按日 × 当日生效比例',
    desc: '亏损日同比例折算；逐日四舍五入到分，再汇总为区间合计。',
  },
  {
    term: '成本',
    formula: '100% 计入，不分成',
    desc: '购买、激活、重置、月费、数据等成本全部由交易者承担；费用返还冲减总成本。',
  },
  {
    term: '已落袋',
    formula: '实际到账出金 − 成本',
    desc: '出金按实际到账净额计入，不再套用分成比例；待处理与已取消的出金不计入。',
  },
];

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : '操作失败，请重试';
}

export default function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const bootstrapQuery = useApiQuery('bootstrap', () => api.getBootstrap());
  const data = bootstrapQuery.data;

  const firms = useMemo(() => data?.firms ?? [], [data]);
  const accountTypes = useMemo(() => data?.accountTypes ?? [], [data]);
  const accounts = useMemo(() => data?.accounts ?? [], [data]);
  const counts = data?.counts;

  const [firmSheet, setFirmSheet] = useState<{ open: boolean; firm: Firm | null }>({
    open: false,
    firm: null,
  });
  const [planSheet, setPlanSheet] = useState<{
    open: boolean;
    plan: AccountType | null;
    firmId: string | null;
  }>({ open: false, plan: null, firmId: null });
  const [syncOpen, setSyncOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [activeTab, setActiveTab] = useState<'firms' | 'currency' | 'ledger'>('firms');

  const isEmpty = Boolean(data) && firms.length === 0 && (counts?.costs ?? 0) === 0 && (counts?.payouts ?? 0) === 0 && (counts?.importGroups ?? 0) === 0;
  const bootstrapLoading = bootstrapQuery.loading && !data;
  const bootstrapFailed = Boolean(bootstrapQuery.error) && !data;

  /* --------------------------- quick actions ------------------------- */
  const newParam = searchParams.get('new');
  useEffect(() => {
    if (newParam !== 'firm') return;
    setFirmSheet({ open: true, firm: null });
    setSearchParams({}, { replace: true });
  }, [newParam, setSearchParams]);

  /* ------------------------------ actions ---------------------------- */
  const openFirmCreate = () => setFirmSheet({ open: true, firm: null });
  const openFirmEdit = (firm: Firm) => setFirmSheet({ open: true, firm });
  const openPlanCreate = (firmId: string) => setPlanSheet({ open: true, plan: null, firmId });
  const openPlanEdit = (plan: AccountType) => setPlanSheet({ open: true, plan, firmId: plan.firmId });

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const result = await api.seedDemo();
      if (result.seeded) {
        invalidateQueries(LEDGER_INVALIDATION);
        toast.success('示例数据已载入', {
          description: '已创建 Apex Trader Funding 示例机构、账号类型与样例流水，正在打开总览。',
        });
        navigate('/');
      } else {
        invalidateQueries(LEDGER_INVALIDATION);
        toast.warning('未载入示例数据', { description: result.message ?? '账本中已有数据。' });
      }
    } catch (err) {
      toast.error('载入示例数据失败', { description: errorMessage(err) });
    } finally {
      setSeeding(false);
    }
  };

  const handleFirmSaved = (firm: Firm, mode: 'create' | 'edit') => {
    setFirmSheet({ open: false, firm: null });
    toast.success(mode === 'edit' ? '机构已更新' : '已创建机构', {
      description:
        mode === 'edit'
          ? `${firm.name} · 默认分成 ${formatSplitRate(firm.defaultSplitBps)}；已有账号保留原比例，如需生效请执行同步。`
          : `${firm.name} · 默认分成 ${formatSplitRate(firm.defaultSplitBps)}`,
    });
  };

  const handlePlanSaved = (plan: AccountType, mode: 'create' | 'edit') => {
    setPlanSheet({ open: false, plan: null, firmId: null });
    const firmName = firms.find((firm) => firm.id === plan.firmId)?.name ?? '';
    const splitLabel = plan.splitBps === null ? '跟随公司默认' : `自定义 ${formatSplitRate(plan.splitBps)}`;
    toast.success(mode === 'edit' ? '账号类型已更新' : '已创建账号类型', {
      description: `${firmName} · ${plan.name} · ${splitLabel}`,
    });
  };

  const handleSynced = (result: SyncSplitResult) => {
    setSyncOpen(false);
    if (result.updated > 0) {
      toast.success(`已更新 ${result.updated} 个账号`, {
        description: `${result.firmName} · 新分成比例自 ${formatDateCN(result.effectiveFrom)} 起生效，此前日期保持不变。`,
      });
    } else {
      toast.info('没有需要更新的账号', {
        description: `${result.firmName} 下的账号已与目标默认分成一致，或均为「单账号自定义」。`,
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'firm') {
        const target = deleteTarget.firm;
        await api.deleteFirm(target.id);
        invalidateQueries(LEDGER_INVALIDATION);
        setDeleteTarget(null);
        toast.success('已删除机构', { description: `${target.name} 及其账号类型已移除。` });
      } else {
        const target = deleteTarget.plan;
        const firmName = deleteTarget.firmName;
        await api.deleteAccountType(target.id);
        invalidateQueries(LEDGER_INVALIDATION);
        setDeleteTarget(null);
        toast.success('已删除账号类型', { description: `${target.name}（${firmName}）` });
      }
    } catch (err) {
      const message = errorMessage(err);
      setDeleteTarget((prev) => (prev ? { ...prev, error: message } : prev));
    } finally {
      setDeleting(false);
    }
  };

  /* ------------------------------ header ----------------------------- */
  const header = (
    <PageHeader
      eyebrow="SETTINGS"
      title="设置"
      subtitle="管理机构与账号类型、同步默认分成，并查看账本的计算口径与本地存储信息。"
      actions={
        data && !isEmpty ? (
          <Button
            variant="primary"
            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={openFirmCreate}
          >
            新建机构
          </Button>
        ) : undefined
      }
    />
  );

  if (bootstrapLoading) {
    return (
      <div className="space-y-5">
        {header}
        <Panel>
          <Skeleton lines={3} />
        </Panel>
        <Panel>
          <Skeleton lines={4} />
        </Panel>
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel>
            <Skeleton lines={4} />
          </Panel>
          <Panel>
            <Skeleton lines={5} />
          </Panel>
        </div>
      </div>
    );
  }

  if (bootstrapFailed) {
    return (
      <div className="space-y-5">
        {header}
        <InlineError
          title="设置加载失败"
          message={bootstrapQuery.error ?? '无法读取机构与账号类型信息，请重试。'}
          onRetry={() => bootstrapQuery.reload()}
        />
      </div>
    );
  }

  const ledgerSummary = [
    `${firms.length} 个机构`,
    `${accountTypes.length} 个账号类型`,
    `${counts?.accounts ?? accounts.length} 个账号（活跃 ${counts?.activeAccounts ?? 0}）`,
    `${counts?.costs ?? 0} 条成本`,
    `${counts?.payouts ?? 0} 条出金`,
    `${counts?.importGroups ?? 0} 个导入批次`,
  ].join(' · ');

  const confirmTitle =
    deleteTarget?.kind === 'firm'
      ? `删除机构「${deleteTarget.firm.name}」？`
      : deleteTarget
        ? `删除账号类型「${deleteTarget.plan.name}」？`
        : '';
  const confirmDescription = (() => {
    if (!deleteTarget) return null;
    if (deleteTarget.kind === 'firm') {
      const planCount = accountTypes.filter((type) => type.firmId === deleteTarget.firm.id).length;
      return (
        <div className="space-y-2">
          <p>
            将删除机构「{deleteTarget.firm.name}」
            {planCount > 0 ? `，其下 ${planCount} 个账号类型会一并删除` : ''}。
          </p>
          {deleteTarget.error && (
            <p
              role="alert"
              className="rounded-md border border-loss-line bg-loss-soft/80 px-2.5 py-2 text-xs leading-relaxed text-loss"
            >
              {deleteTarget.error}
            </p>
          )}
        </div>
      );
    }
    return (
      <div className="space-y-2">
        <p>
          将删除 {deleteTarget.firmName} 的账号类型「{deleteTarget.plan.name}」。
        </p>
        {deleteTarget.error && (
          <p
            role="alert"
            className="rounded-md border border-loss-line bg-loss-soft/80 px-2.5 py-2 text-xs leading-relaxed text-loss"
          >
            {deleteTarget.error}
          </p>
        )}
      </div>
    );
  })();
  const confirmConsequences =
    deleteTarget?.kind === 'firm'
      ? '若机构下仍有账号或机构级成本记录，系统会阻止删除并说明原因。删除后无法撤销。'
      : '仍有账号使用该类型时无法删除；已有账号的分成历史不受影响。';

  return (
    <div className="space-y-4">
      {header}

      {isEmpty && (
        <Panel tone="accent" padding="lg" className="relative overflow-hidden">
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[2px] bg-accent/70"
          />
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="micro-label text-accent">LOCAL LEDGER · 空账本</div>
              <h2 className="mt-1 text-[16px] font-semibold tracking-tight text-ink">
                本地账本还没有数据
              </h2>
              <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-2">
                先新建机构并配置默认分成，再到「账号」创建第一个账号；也可以载入示例数据（Apex Trader Funding + 样例 Tradovate 流水）快速查看完整效果。示例数据只写入本机账本，不会上传。
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={openFirmCreate}
              >
                新建机构
              </Button>
              <Button
                variant="primary"
                icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
                loading={seeding}
                onClick={() => {
                  void handleSeed();
                }}
              >
                载入示例数据
              </Button>
              <Button
                variant="outline"
                icon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                onClick={() => navigate('/import')}
              >
                导入 Tradovate
              </Button>
            </div>
          </div>
        </Panel>
      )}

      <Tabs
        ariaLabel="设置分组"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          {
            value: 'firms',
            label: '机构与计划',
            count: firms.length,
            icon: <Building2 className="h-3.5 w-3.5" aria-hidden="true" />,
          },
          {
            value: 'currency',
            label: '显示货币与汇率',
            icon: <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />,
          },
          {
            value: 'ledger',
            label: '账本与口径',
            icon: <Scale className="h-3.5 w-3.5" aria-hidden="true" />,
          },
        ]}
      />

      {activeTab === 'firms' && (
        <div className="space-y-4">
          {/* ------------------------------- 机构 ------------------------------ */}
          <Panel
            noPadding
            title={
              <span className="inline-flex items-center gap-2">
                <Building2 className="h-4 w-4 text-ink-2" aria-hidden="true" />
                机构
                <Badge tone="neutral" size="sm" mono>
                  {firms.length}
                </Badge>
              </span>
            }
            subtitle="管理机构名称、默认分成比例与备注；默认分成用于之后新建的账号与账号类型。"
            actions={
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                  disabled={firms.length === 0}
                  onClick={() => setSyncOpen(true)}
                >
                  同步默认分成
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-ink-2 hover:text-ink"
                  icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={openFirmCreate}
                >
                  新建机构
                </Button>
              </div>
            }
          >
            {firms.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  compact
                  icon={<Building2 className="h-4 w-4" aria-hidden="true" />}
                  title="还没有机构"
                  description="创建第一个 Prop Firm 机构，并设置它的默认分成比例（例如 90%）。"
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={openFirmCreate}
                    >
                      新建机构
                    </Button>
                  }
                />
              </div>
            ) : (
              <ul className="divide-y divide-line-subtle">
                {firms.map((firm) => {
                  const firmAccountCount = accounts.filter((account) => account.firmId === firm.id).length;
                  const firmPlanCount = accountTypes.filter((type) => type.firmId === firm.id).length;
                  return (
                    <li
                      key={firm.id}
                      data-firm-row={firm.id}
                      className="relative flex flex-col gap-3 px-5 py-3.5 transition-terminal hover:bg-white/[0.018] sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute top-3.5 bottom-3.5 left-0 w-[2px] rounded-r"
                        style={{ background: firmAccent(firm.id), opacity: 0.8 }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] font-medium text-ink">{firm.name}</span>
                          <Badge tone="accent" size="sm" mono>
                            默认分成 {formatSplitRate(firm.defaultSplitBps)}
                          </Badge>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-3">
                          <span className="truncate">{firm.notes || '暂无备注'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Wallet className="h-3 w-3" aria-hidden="true" />
                            {firmAccountCount} 个账号
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Layers className="h-3 w-3" aria-hidden="true" />
                            {firmPlanCount} 个账号类型
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => openFirmEdit(firm)}
                          aria-label={`编辑机构 ${firm.name}`}
                        >
                          编辑
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          className="hover:bg-loss-soft hover:text-loss"
                          onClick={() => setDeleteTarget({ kind: 'firm', firm })}
                          aria-label={`删除机构 ${firm.name}`}
                        >
                          删除
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          {/* --------------------------- 账号类型 / 计划 ------------------------- */}
          <Panel
            noPadding
            title={
              <span className="inline-flex items-center gap-2">
                <Layers className="h-4 w-4 text-ink-2" aria-hidden="true" />
                账号类型 / 计划
                <Badge tone="neutral" size="sm" mono>
                  {accountTypes.length}
                </Badge>
              </span>
            }
            subtitle="按机构分组；未单独设置分成的账号类型跟随公司默认，并随公司默认变化。"
          >
            {firms.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  compact
                  icon={<Layers className="h-4 w-4" aria-hidden="true" />}
                  title="先创建机构"
                  description="账号类型需要归属于某个机构，创建机构后即可按机构添加账号类型。"
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={openFirmCreate}
                    >
                      新建机构
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="divide-y divide-line">
                {firms.map((firm) => {
                  const plans = accountTypes
                    .filter((type) => type.firmId === firm.id)
                    .slice()
                    .sort(
                      (a, b) =>
                        a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt),
                    );
                  const firmAccountCount = accounts.filter((account) => account.firmId === firm.id).length;
                  return (
                    <div key={firm.id} className="px-5 py-4" data-firm-plans={firm.id}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ background: firmAccent(firm.id) }}
                          />
                          <span className="truncate text-[13.5px] font-medium text-ink">{firm.name}</span>
                          <span className="text-[11.5px] text-ink-3">
                            公司默认{' '}
                            <span className="font-mono tabular-nums text-ink-2">
                              {formatSplitRate(firm.defaultSplitBps)}
                            </span>
                          </span>
                          {firmAccountCount > 0 && (
                            <span className="text-[11.5px] text-ink-3">· {firmAccountCount} 个账号</span>
                          )}
                        </div>
                        <Button
                          variant="secondary"
                          size="xs"
                          icon={<Plus className="h-3 w-3" aria-hidden="true" />}
                          onClick={() => openPlanCreate(firm.id)}
                        >
                          新建类型
                        </Button>
                      </div>

                      {plans.length === 0 ? (
                        <p className="mt-2.5 text-xs leading-relaxed text-ink-3">
                          暂无账号类型。新建账号时可直接跟随公司默认{' '}
                          <span className="font-mono tabular-nums text-ink-2">
                            {formatSplitRate(firm.defaultSplitBps)}
                          </span>
                          ，也可以新建类型单独覆盖分成。
                        </p>
                      ) : (
                        <ul className="mt-2.5 divide-y divide-line-subtle border-t border-line-subtle">
                          {plans.map((plan) => (
                            <li
                              key={plan.id}
                              data-plan-row={plan.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-2.5 transition-terminal hover:bg-white/[0.015]"
                            >
                              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                <span className="truncate text-[13px] text-ink">{plan.name}</span>
                                {plan.splitBps === null ? (
                                  <Badge tone="neutral" size="sm">
                                    跟随公司默认 {formatSplitRate(firm.defaultSplitBps)}
                                  </Badge>
                                ) : (
                                  <Badge tone="accent" size="sm" mono>
                                    自定义 {formatSplitRate(plan.splitBps)}
                                  </Badge>
                                )}
                                <span className="text-[11px] text-ink-3">排序 {plan.sortOrder}</span>
                              </div>
                              <div className="flex shrink-0 items-center gap-0.5">
                                <IconButton
                                  size="xs"
                                  variant="ghost"
                                  label={`编辑账号类型 ${plan.name}`}
                                  title="编辑"
                                  icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                                  onClick={() => openPlanEdit(plan)}
                                />
                                <IconButton
                                  size="xs"
                                  variant="ghost"
                                  label={`删除账号类型 ${plan.name}`}
                                  title="删除"
                                  className="hover:bg-loss-soft hover:text-loss"
                                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                  onClick={() =>
                                    setDeleteTarget({ kind: 'plan', plan, firmName: firm.name })
                                  }
                                />
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          {/* 同步默认分成规则提示条（平铺无嵌套框） */}
          <div className="flex flex-col gap-3 rounded-[6px] border border-line bg-surface-1/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
                <RefreshCw className="h-3.5 w-3.5 text-ink-2" aria-hidden="true" />
                同步默认分成到现有账号
              </div>
              <p className="text-xs leading-relaxed text-ink-3">
                修改默认分成不会自动改写已有账号或历史日期；如需从某天起统一生效，点击右侧选择机构与生效日期（单账号自定义会被跳过）。
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px] text-ink-3">
                <span className="inline-flex items-center gap-1">
                  <Check className="h-3 w-3 text-profit" aria-hidden="true" />
                  不追溯历史流水
                </span>
                <span className="inline-flex items-center gap-1">
                  <X className="h-3 w-3 text-ink-3" aria-hidden="true" />
                  跳过单账号自定义
                </span>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0 self-start sm:self-center"
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              disabled={firms.length === 0}
              onClick={() => setSyncOpen(true)}
            >
              选择机构与生效日期
            </Button>
          </div>
        </div>
      )}

      {activeTab === 'currency' && <CurrencyPanel />}

      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <Panel
            title={
              <span className="inline-flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-ink-2" aria-hidden="true" />
                本地账本
              </span>
            }
            subtitle="数据存储在本机 SQLite / 本地账本，自动保存，不会上传云端。"
            actions={
              !isEmpty ? (
                <Button
                  variant="outline"
                  size="sm"
                  icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => navigate('/')}
                >
                  打开总览
                </Button>
              ) : undefined
            }
          >
            <p
              className="font-mono text-[12.5px] leading-relaxed tabular-nums text-ink-2"
              data-testid="local-ledger-summary"
            >
              {ledgerSummary}
            </p>
            {isEmpty ? (
              <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-ink">还没有数据？载入示例数据快速开始</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-3">
                    将创建示例机构 Apex Trader Funding、Funded 50K 账号类型与 Apex 50K 账号，并导入内置样例流水，随后打开总览。
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                  loading={seeding}
                  onClick={() => {
                    void handleSeed();
                  }}
                >
                  载入示例数据
                </Button>
              </div>
            ) : (
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-3">
                所有修改自动保存到本机账本，不依赖网络。迁移或备份设备时，请一并保留本机数据库文件。
              </p>
            )}
          </Panel>

          <Panel
            noPadding
            title={
              <span className="inline-flex items-center gap-2">
                <Scale className="h-4 w-4 text-ink-2" aria-hidden="true" />
                计算口径
              </span>
            }
            subtitle="账本使用的固定公式；所有金额以整数分计算，逐日四舍五入到分。"
          >
            <dl className="divide-y divide-line-subtle">
              {ACCOUNTING_RULES.map((rule) => (
                <div
                  key={rule.term}
                  className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
                >
                  <div className="min-w-0 flex-1">
                    <dt className="text-[13px] font-medium text-ink">{rule.term}</dt>
                    <dd className="mt-0.5 text-xs leading-relaxed text-ink-3">{rule.desc}</dd>
                  </div>
                  <span className="shrink-0 font-mono text-[12px] tabular-nums text-ink-2">
                    {rule.formula}
                  </span>
                </div>
              ))}
            </dl>
            <div className="border-t border-line bg-canvas/45 px-5 py-3 text-[11.5px] leading-relaxed text-ink-3">
              出金的「预计到账」= 申请金额 × 到账日（未到账时按申请日）生效比例，用于与实际到账对照，不会二次套用到已落袋收益。
            </div>
          </Panel>
        </div>
      )}

      {/* ------------------------------ sheets ----------------------------- */}
      <FirmSheet
        open={firmSheet.open}
        firm={firmSheet.firm}
        onClose={() => setFirmSheet({ open: false, firm: null })}
        onSaved={handleFirmSaved}
      />

      <PlanSheet
        open={planSheet.open}
        plan={planSheet.plan}
        defaultFirmId={planSheet.firmId}
        firms={firms}
        onClose={() => setPlanSheet({ open: false, plan: null, firmId: null })}
        onSaved={handlePlanSaved}
      />

      <SyncSplitSheet
        open={syncOpen}
        firms={firms}
        accountTypes={accountTypes}
        accounts={accounts}
        onClose={() => setSyncOpen(false)}
        onSynced={handleSynced}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        loading={deleting}
        tone="danger"
        title={confirmTitle}
        confirmLabel={deleteTarget?.kind === 'firm' ? '删除机构' : '删除账号类型'}
        cancelLabel="取消"
        description={confirmDescription}
        consequences={confirmConsequences}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
