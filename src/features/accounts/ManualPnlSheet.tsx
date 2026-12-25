import { useId, useMemo, useState, type FormEvent } from 'react';
import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  Layers,
  RotateCcw,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  AccountStatusBadge,
  Badge,
  Button,
  DateInput,
  InlineError,
  Input,
  MoneyInput,
  Sheet,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import {
  SPLIT_SOURCE_LABELS,
  type AccountBasic,
  type AccountDetail,
  type ManualPnlEntry,
} from '@/lib/types';
import { cn, computeAfterSplit, formatSplitRate, todayISO } from '@/lib/format';
import { LEDGER_INVALIDATION, invalidateQueries } from '@/lib/query';
import {
  errMessage,
  formatSignedMoney,
  isISODate,
  pnlTextClass,
  resolveSplitForDate,
} from './utils';

export interface ManualPnlSheetProps {
  open: boolean;
  onClose: () => void;
  /** Provided when opened from an individual account detail page. */
  detail?: AccountDetail;
  /** Full list of accounts to support Copytrade multi-account batch entry. */
  accounts?: AccountBasic[];
  /** Present when editing an existing single manual P&L entry. */
  entry?: ManualPnlEntry | null;
}

interface CopytradeGroup {
  id: string;
  name: string;
  accountIds: string[];
}

const GROUPS_STORAGE_KEY = 'propstats.copytradeGroups.v1';

function loadCopytradeGroups(): CopytradeGroup[] {
  try {
    const raw = window.localStorage.getItem(GROUPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (g): g is CopytradeGroup =>
        Boolean(g) &&
        typeof g.id === 'string' &&
        typeof g.name === 'string' &&
        Array.isArray(g.accountIds),
    );
  } catch {
    return [];
  }
}

function saveCopytradeGroups(groups: CopytradeGroup[]) {
  try {
    window.localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(groups));
  } catch {
    // ignore storage quota errors
  }
}

function yesterdayISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const ACTIVE_STATUSES: ReadonlySet<AccountBasic['status']> = new Set(['eval', 'funded', 'live']);

function isActiveStatus(status: AccountBasic['status']): boolean {
  return ACTIVE_STATUSES.has(status);
}

export function ManualPnlSheet({
  open,
  onClose,
  detail,
  accounts,
  entry,
}: ManualPnlSheetProps) {
  const toast = useToast();
  const formId = useId();
  const isEdit = Boolean(entry);

  const allAccounts = useMemo<AccountBasic[]>(() => {
    const map = new Map<string, AccountBasic>();
    if (detail?.account) map.set(detail.account.id, detail.account);
    for (const acc of accounts ?? []) {
      if (!map.has(acc.id)) map.set(acc.id, acc);
    }
    return Array.from(map.values()).sort((a, b) => {
      const aActive = isActiveStatus(a.status) ? 0 : 1;
      const bActive = isActiveStatus(b.status) ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
  }, [detail, accounts]);

  const initialSelectedIds = useMemo<string[]>(() => {
    if (entry?.accountId) return [entry.accountId];
    if (detail?.account) return [detail.account.id];
    const active = allAccounts.filter((a) => isActiveStatus(a.status));
    if (active.length > 0) return active.map((a) => a.id);
    return allAccounts.slice(0, 1).map((a) => a.id);
  }, [entry, detail, allAccounts]);

  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelectedIds);
  const [tradeDate, setTradeDate] = useState(entry?.tradeDate ?? todayISO());
  const [amountCents, setAmountCents] = useState<number | null>(entry?.amountCents ?? null);
  const [note, setNote] = useState(entry?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Per-account slippage overrides (only in Copytrade multi-select mode)
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [editingOverrideId, setEditingOverrideId] = useState<string | null>(null);

  // Saved Copytrade groups in localStorage
  const [groups, setGroups] = useState<CopytradeGroup[]>(() => loadCopytradeGroups());
  const [savingGroup, setSavingGroup] = useState(false);
  const [groupName, setGroupName] = useState('');

  // Track per-account batch results so partial failures can retry safely without duplicating
  const [succeededIds, setSucceededIds] = useState<string[]>([]);
  const [failedMap, setFailedMap] = useState<Record<string, string>>({});

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const selectedAccounts = useMemo(
    () => allAccounts.filter((a) => selectedIds.includes(a.id)),
    [allAccounts, selectedIds],
  );

  const activeAccounts = useMemo(
    () => allAccounts.filter((a) => isActiveStatus(a.status)),
    [allAccounts],
  );
  const fundedAccounts = useMemo(
    () => allAccounts.filter((a) => a.status === 'funded'),
    [allAccounts],
  );

  const validAccountIdSet = useMemo(
    () => new Set(allAccounts.map((a) => a.id)),
    [allAccounts],
  );

  const validGroups = useMemo(
    () =>
      groups
        .map((g) => ({
          ...g,
          accountIds: g.accountIds.filter((id) => validAccountIdSet.has(id)),
        }))
        .filter((g) => g.accountIds.length > 0),
    [groups, validAccountIdSet],
  );

  const toggleAccount = (id: string) => {
    if (succeededIds.includes(id)) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
    clearError('accounts');
  };

  const selectPreset = (ids: string[]) => {
    const locked = succeededIds;
    const merged = Array.from(new Set([...locked, ...ids]));
    setSelectedIds(merged);
    clearError('accounts');
  };

  const handleSaveGroup = () => {
    const trimmed = groupName.trim();
    if (!trimmed || selectedIds.length === 0) return;
    const next: CopytradeGroup[] = [
      ...groups.filter((g) => g.name !== trimmed),
      { id: `grp_${Date.now()}`, name: trimmed, accountIds: [...selectedIds] },
    ];
    setGroups(next);
    saveCopytradeGroups(next);
    setGroupName('');
    setSavingGroup(false);
    toast.success(`已保存常用组「${trimmed}」`, {
      description: `包含 ${selectedIds.length} 个账号，下次记收益可一键勾选。`,
    });
  };

  const handleDeleteGroup = (id: string) => {
    const next = groups.filter((g) => g.id !== id);
    setGroups(next);
    saveCopytradeGroups(next);
  };

  const clearOverride = (accountId: string) => {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[accountId];
      return next;
    });
    if (editingOverrideId === accountId) setEditingOverrideId(null);
  };

  const flipAmountSign = (wantNegative: boolean) => {
    if (amountCents === null || amountCents === 0) return;
    const abs = Math.abs(amountCents);
    setAmountCents(wantNegative ? -abs : abs);
    clearError('amount');
  };

  const effectiveAmountFor = (accountId: string): number | null => {
    if (accountId in overrides) {
      const ov = overrides[accountId];
      return ov !== null && ov !== 0 ? ov : null;
    }
    return amountCents !== null && amountCents !== 0 ? amountCents : null;
  };

  const preview = useMemo(() => {
    const date = isISODate(tradeDate) ? tradeDate : todayISO();

    const rows = selectedAccounts.map((acc) => {
      const resolved =
        detail && detail.account.id === acc.id
          ? resolveSplitForDate(
              detail.splitRates,
              date,
              acc.currentSplitBps,
              acc.currentSplitSource,
            )
          : { bps: acc.currentSplitBps, source: acc.currentSplitSource };
      const pre =
        acc.id in overrides
          ? overrides[acc.id] !== null && overrides[acc.id] !== 0
            ? (overrides[acc.id] as number)
            : null
          : amountCents !== null && amountCents !== 0
            ? amountCents
            : null;
      const after = pre !== null ? computeAfterSplit(pre, resolved.bps) : null;
      const overridden = acc.id in overrides && overrides[acc.id] !== null && overrides[acc.id] !== amountCents;
      return { account: acc, resolved, pre, after, overridden };
    });

    const allValid = rows.length > 0 && rows.every((r) => r.pre !== null);
    const totalPre = allValid ? rows.reduce((sum, r) => sum + (r.pre ?? 0), 0) : null;
    const totalAfter = allValid ? rows.reduce((sum, r) => sum + (r.after ?? 0), 0) : null;

    return { date, rows, allValid, totalPre, totalAfter };
  }, [tradeDate, amountCents, overrides, selectedAccounts, detail]);

  const pendingTargetIds = selectedIds.filter((id) => !succeededIds.includes(id));

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const nextErrors: Record<string, string> = {};
    if (!isEdit && pendingTargetIds.length === 0) {
      nextErrors.accounts = '请至少选择一个账号';
    }
    if (!isISODate(tradeDate)) nextErrors.tradeDate = '请选择收益日期';

    const missingAmount = isEdit
      ? amountCents === null || amountCents === 0
      : pendingTargetIds.some((id) => effectiveAmountFor(id) === null);

    if (missingAmount) {
      nextErrors.amount =
        amountCents === 0 ? '金额不能为 0' : '请输入有效金额（正数盈利，负数亏损）';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      if (isEdit && entry) {
        await api.saveManualPnl({
          id: entry.id,
          accountId: entry.accountId,
          tradeDate,
          amountCents: amountCents as number,
          note: note.trim(),
        });
        invalidateQueries(LEDGER_INVALIDATION);
        toast.success('手工收益已更新', {
          description: `${tradeDate} · 分成前 ${formatSignedMoney(amountCents as number)}`,
        });
        onClose();
        return;
      }

      // Copytrade batch submission: save per account using its effective (possibly overridden) amount
      const newlySucceeded: string[] = [];
      const nextFailed: Record<string, string> = {};
      let sumPre = 0;

      for (const accountId of pendingTargetIds) {
        const amt = effectiveAmountFor(accountId) as number;
        try {
          await api.saveManualPnl({
            accountId,
            tradeDate,
            amountCents: amt,
            note: note.trim(),
          });
          newlySucceeded.push(accountId);
          sumPre += amt;
        } catch (err) {
          nextFailed[accountId] = errMessage(err);
        }
      }

      const allDoneIds = Array.from(new Set([...succeededIds, ...newlySucceeded]));
      setSucceededIds(allDoneIds);
      setFailedMap(nextFailed);

      if (newlySucceeded.length > 0) {
        invalidateQueries(LEDGER_INVALIDATION);
      }

      const failedCount = Object.keys(nextFailed).length;
      if (failedCount === 0) {
        const count = allDoneIds.length;
        const hasOverrides = selectedIds.some(
          (id) => id in overrides && overrides[id] !== null && overrides[id] !== amountCents,
        );
        toast.success(
          count > 1 ? `已为 ${count} 个账号批量记录收益` : '手工收益已记录',
          {
            description:
              count > 1
                ? `${tradeDate} · 合计分成前 ${formatSignedMoney(sumPre)}${hasOverrides ? '（含滑点微调）' : ''}`
                : `${tradeDate} · 分成前 ${formatSignedMoney(sumPre)}`,
          },
        );
        onClose();
      } else {
        setSubmitError(
          `已成功 ${allDoneIds.length} 个账号，仍有 ${failedCount} 个失败；已成功的账号已锁定，可直接点击重试失败项。`,
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const safeClose = () => {
    if (!submitting) onClose();
  };

  const isNegative = amountCents !== null && amountCents < 0;
  const isPositive = amountCents !== null && amountCents > 0;
  const multiMode = !isEdit && allAccounts.length > 1;
  const failedCount = Object.keys(failedMap).length;

  const submitLabel = isEdit
    ? '保存修改'
    : failedCount > 0
      ? `重试失败项 (${pendingTargetIds.length})`
      : selectedIds.length > 1
        ? `批量记入 ${selectedIds.length} 个账号`
        : '记收益';

  const sheetDescription = isEdit
    ? `归属账号：${detail?.account.name ?? allAccounts.find((a) => a.id === entry?.accountId)?.name ?? ''} · 修改该笔手工每日盈亏`
    : multiMode
      ? '支持 Copytrade 同日同盈亏一次同步录入多个账号，并支持个别账号单独微调滑点与保存常用组。'
      : `归属账号：${selectedAccounts[0]?.name ?? '当前账号'} · 手工录入当日分成前盈亏（正数盈利，负数亏损）`;

  return (
    <Sheet
      open={open}
      onClose={safeClose}
      title={isEdit ? '编辑手工收益' : '记收益'}
      description={sheetDescription}
      width="md"
      footer={
        <>
          <Button variant="ghost" onClick={safeClose} disabled={submitting}>
            取消
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={submitting}
            disabled={!isEdit && pendingTargetIds.length === 0}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && <InlineError compact title="保存未完全成功" message={submitError} />}

        {/* Date + quick today/yesterday chips */}
        <div className="relative">
          <div className="absolute top-0 right-0 z-10 flex items-center gap-1">
            {[
              { label: '今天', value: todayISO() },
              { label: '昨天', value: yesterdayISO() },
            ].map((chip) => {
              const active = tradeDate === chip.value;
              return (
                <button
                  key={chip.label}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setTradeDate(chip.value);
                    clearError('tradeDate');
                  }}
                  className={cn(
                    'cursor-pointer rounded-[4px] border px-2 py-0.5 text-[11px] transition-terminal',
                    active
                      ? 'border-line-strong bg-surface-3 text-ink'
                      : 'border-line bg-surface-1 text-ink-3 hover:text-ink-2',
                  )}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
          <DateInput
            label="收益日期（交易日）"
            required
            value={tradeDate}
            onChange={(e) => {
              setTradeDate(e.target.value);
              clearError('tradeDate');
            }}
            error={errors.tradeDate}
            disabled={submitting}
          />
        </div>

        {/* Amount + quick profit/loss sign flip */}
        <div className="relative">
          <div
            role="group"
            aria-label="盈亏方向快捷切换"
            className="absolute -top-0.5 right-0 z-10 inline-flex items-center rounded-[5px] border border-line bg-surface-1 p-0.5"
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => flipAmountSign(false)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 rounded-[4px] px-2 py-0.5 text-[11px] font-medium transition-terminal',
                isPositive
                  ? 'bg-profit-soft text-profit'
                  : 'text-ink-3 hover:text-ink-2',
              )}
            >
              <TrendingUp className="h-3 w-3" aria-hidden="true" />
              盈利 +
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => flipAmountSign(true)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 rounded-[4px] px-2 py-0.5 text-[11px] font-medium transition-terminal',
                isNegative
                  ? 'bg-loss-soft text-loss'
                  : 'text-ink-3 hover:text-ink-2',
              )}
            >
              <TrendingDown className="h-3 w-3" aria-hidden="true" />
              亏损 −
            </button>
          </div>
          <MoneyInput
            label="分成前盈亏金额"
            required
            value={amountCents}
            onChange={(cents) => {
              setAmountCents(cents);
              clearError('amount');
            }}
            allowNegative
            allowZero={false}
            error={errors.amount}
            placeholder="盈利填 1250.00，亏损填 -420.00"
            hint="默认同步应用到全部选中账号；如需处理个别账号滑点，可在下方账号行点击「微调」。"
            disabled={submitting}
          />
        </div>

        {/* Copytrade Multi-Account Selector + Saved Groups (Create mode) */}
        {!isEdit && allAccounts.length > 0 && (
          <div className="space-y-2" data-testid="copytrade-account-selector">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-3.5 w-3.5 text-ink-2" aria-hidden="true" />
                <span className="text-xs font-medium text-ink-2">
                  同步录入账号（Copytrade）
                </span>
                <Badge tone="neutral" size="sm" mono>
                  已选 {selectedIds.length} / {allAccounts.length}
                </Badge>
              </div>
              {allAccounts.length > 1 && selectedIds.length >= 2 && !savingGroup && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setSavingGroup(true)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-line bg-surface-1 px-2 py-0.5 text-[11px] text-ink-2 transition-terminal hover:border-line-strong hover:text-ink"
                >
                  <BookmarkPlus className="h-3 w-3" aria-hidden="true" />
                  存为常用组
                </button>
              )}
            </div>

            {/* Inline Save Group Bar */}
            {savingGroup && (
              <div className="flex items-center gap-1.5 rounded-[5px] border border-line-strong bg-surface-2 p-2">
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveGroup();
                    } else if (e.key === 'Escape') {
                      setSavingGroup(false);
                    }
                  }}
                  placeholder="输入常用组名（如：Apex 5 连号）"
                  maxLength={32}
                  className="h-7 min-w-0 flex-1 rounded-[4px] border border-line bg-canvas px-2 text-xs text-ink outline-none focus:border-line-strong"
                  autoFocus
                />
                <Button
                  size="xs"
                  variant="primary"
                  onClick={handleSaveGroup}
                  disabled={!groupName.trim()}
                >
                  保存
                </Button>
                <Button size="xs" variant="ghost" onClick={() => setSavingGroup(false)}>
                  取消
                </Button>
              </div>
            )}

            {/* Quick Presets + Saved Groups */}
            {allAccounts.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {activeAccounts.length > 1 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => selectPreset(activeAccounts.map((a) => a.id))}
                    className="cursor-pointer rounded-[4px] border border-line bg-surface-1 px-2 py-0.5 text-[11px] text-ink-2 transition-terminal hover:border-line-strong hover:text-ink"
                  >
                    全部活跃 ({activeAccounts.length})
                  </button>
                )}
                {fundedAccounts.length > 0 && fundedAccounts.length < activeAccounts.length && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => selectPreset(fundedAccounts.map((a) => a.id))}
                    className="cursor-pointer rounded-[4px] border border-line bg-surface-1 px-2 py-0.5 text-[11px] text-ink-2 transition-terminal hover:border-line-strong hover:text-ink"
                  >
                    仅 Funded ({fundedAccounts.length})
                  </button>
                )}
                {validGroups.map((grp) => (
                  <span
                    key={grp.id}
                    data-copytrade-group={grp.id}
                    className="inline-flex items-center overflow-hidden rounded-[4px] border border-accent-line bg-accent-soft text-[11px] text-ink"
                  >
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => selectPreset(grp.accountIds)}
                      className="cursor-pointer px-2 py-0.5 transition-terminal hover:bg-accent/20"
                    >
                      {grp.name} ({grp.accountIds.length})
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      aria-label={`删除常用组 ${grp.name}`}
                      onClick={() => handleDeleteGroup(grp.id)}
                      className="cursor-pointer border-l border-accent-line px-1 py-0.5 text-ink-3 hover:bg-loss-soft hover:text-loss"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
                {detail?.account && selectedIds.length !== 1 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => selectPreset([detail.account.id])}
                    className="cursor-pointer rounded-[4px] border border-line bg-surface-1 px-2 py-0.5 text-[11px] text-ink-3 transition-terminal hover:text-ink-2"
                  >
                    仅当前
                  </button>
                )}
                {selectedIds.length > 0 && succeededIds.length === 0 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => selectPreset([])}
                    className="cursor-pointer rounded-[4px] px-1.5 py-0.5 text-[11px] text-ink-3 transition-terminal hover:text-ink-2"
                  >
                    清空
                  </button>
                )}
              </div>
            )}

            {errors.accounts && (
              <p role="alert" className="text-xs text-loss">
                {errors.accounts}
              </p>
            )}

            <div className="max-h-56 divide-y divide-line-subtle overflow-y-auto rounded-[6px] border border-line bg-surface-1">
              {allAccounts.map((acc) => {
                const checked = selectedIds.includes(acc.id);
                const done = succeededIds.includes(acc.id);
                const failMsg = failedMap[acc.id];
                const hasOverride =
                  acc.id in overrides && overrides[acc.id] !== null && overrides[acc.id] !== amountCents;
                const isEditingThis = editingOverrideId === acc.id;

                return (
                  <div
                    key={acc.id}
                    data-copytrade-account={acc.id}
                    className={cn(
                      'px-3 py-2.5 text-xs transition-terminal',
                      checked ? 'bg-surface-2/60' : 'hover:bg-white/[0.02]',
                      (done || submitting) && 'opacity-80',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <label
                        className={cn(
                          'flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 select-none',
                          (done || submitting) && 'cursor-default',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={done || submitting}
                          onChange={() => toggleAccount(acc.id)}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={cn(
                            'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-terminal',
                            done
                              ? 'border-profit bg-profit-soft text-profit'
                              : checked
                                ? 'border-accent bg-accent text-[#0D0D0C]'
                                : 'border-line-strong bg-canvas',
                          )}
                        >
                          {(checked || done) && <Check className="h-3 w-3 stroke-[2.8]" />}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-medium text-ink">{acc.name}</span>
                            <AccountStatusBadge status={acc.status} size="sm" showDot={false} />
                            {hasOverride && (
                              <span className="rounded bg-warning-soft px-1.5 py-px font-mono text-[10.5px] text-warning tabular-nums">
                                微调 {formatSignedMoney(overrides[acc.id] as number)}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-ink-3">
                            {acc.firmName}
                            {acc.accountTypeName ? ` · ${acc.accountTypeName}` : ''} ·{' '}
                            <span className="font-mono">{formatSplitRate(acc.currentSplitBps)}</span>
                          </div>
                          {failMsg && (
                            <div className="mt-0.5 text-[11px] text-loss">失败：{failMsg}</div>
                          )}
                        </div>
                      </label>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {done ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-profit">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            已写入
                          </span>
                        ) : (
                          checked &&
                          selectedIds.length > 1 && (
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() =>
                                setEditingOverrideId((prev) => (prev === acc.id ? null : acc.id))
                              }
                              className={cn(
                                'inline-flex cursor-pointer items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[11px] transition-terminal',
                                isEditingThis || hasOverride
                                  ? 'border-warning-line bg-warning-soft text-warning'
                                  : 'border-line bg-canvas text-ink-3 hover:border-line-strong hover:text-ink-2',
                              )}
                            >
                              <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                              {hasOverride ? '已微调' : '微调'}
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Inline per-account slippage override editor */}
                    {checked && !done && isEditingThis && (
                      <div className="mt-2.5 flex items-end gap-2 border-t border-line-subtle pt-2.5 pl-6">
                        <div className="min-w-0 flex-1">
                          <MoneyInput
                            aria-label={`${acc.name} 单独分成前金额`}
                            value={acc.id in overrides ? overrides[acc.id] : amountCents}
                            onChange={(cents) => {
                              setOverrides((prev) => ({ ...prev, [acc.id]: cents }));
                              clearError('amount');
                            }}
                            allowNegative
                            allowZero={false}
                            placeholder="输入该账号实际金额（含滑点）"
                            disabled={submitting}
                          />
                        </div>
                        {acc.id in overrides && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => clearOverride(acc.id)}
                          >
                            恢复统一
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Real-time Split Preview */}
        <div className="space-y-2 rounded-[6px] border border-line bg-surface-2/40 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="micro-label">
              分成预览{preview.rows.length > 1 ? ` · 共 ${preview.rows.length} 个账号` : ''}
            </div>
            <span className="font-mono text-[11px] text-ink-3 tabular-nums">{preview.date}</span>
          </div>

          {!preview.allValid || preview.rows.length === 0 ? (
            <p className="text-xs leading-relaxed text-ink-3">
              {preview.rows.length === 0
                ? '请选择至少一个账号以查看分成预览。'
                : `填写有效金额后，将按 ${preview.date} 生效的分成比例显示计入后的收益。`}
            </p>
          ) : preview.rows.length === 1 ? (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
              <dt className="text-ink-3">当日生效分成</dt>
              <dd className="text-right font-mono text-ink-2 tabular-nums">
                {formatSplitRate(preview.rows[0].resolved.bps)} ·{' '}
                {SPLIT_SOURCE_LABELS[preview.rows[0].resolved.source]}
              </dd>
              <dt className="text-ink-3">分成前（计入当日）</dt>
              <dd
                className={cn(
                  'text-right font-mono font-medium tabular-nums',
                  pnlTextClass(preview.rows[0].pre ?? 0),
                )}
              >
                {formatSignedMoney(preview.rows[0].pre ?? 0)}
              </dd>
              <dt className="text-ink-3">分成后收益</dt>
              <dd
                className={cn(
                  'text-right font-mono font-medium tabular-nums',
                  pnlTextClass(preview.rows[0].after ?? 0),
                )}
              >
                {formatSignedMoney(preview.rows[0].after ?? 0)}
              </dd>
            </dl>
          ) : (
            <div className="space-y-2">
              <div className="max-h-28 divide-y divide-line-subtle overflow-y-auto text-xs">
                {preview.rows.map((row) => (
                  <div
                    key={row.account.id}
                    className="flex items-center justify-between gap-2 py-1.5"
                  >
                    <span className="truncate text-ink-2">
                      {row.account.name}{' '}
                      <span className="font-mono text-[11px] text-ink-3">
                        ({formatSplitRate(row.resolved.bps)})
                      </span>
                      {row.overridden && (
                        <span className="ml-1.5 text-[10.5px] text-warning">微调</span>
                      )}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums">
                      {row.overridden && (
                        <span className="mr-1.5 text-[11px] text-ink-3">
                          {formatSignedMoney(row.pre ?? 0)} →
                        </span>
                      )}
                      <span className={pnlTextClass(row.after ?? 0)}>
                        {formatSignedMoney(row.after ?? 0)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-line pt-2 text-xs">
                <span className="font-medium text-ink-2">
                  合计（{preview.rows.length} 个账号）
                </span>
                <span className="font-mono tabular-nums">
                  <span className="text-ink-3">前 {formatSignedMoney(preview.totalPre ?? 0)}</span>
                  <span className="mx-1.5 text-ink-4">→</span>
                  <span className={cn('font-semibold', pnlTextClass(preview.totalAfter ?? 0))}>
                    后 {formatSignedMoney(preview.totalAfter ?? 0)}
                  </span>
                </span>
              </div>
            </div>
          )}
        </div>

        <Input
          label="备注（可选）"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="例如：Copytrade NQ 多单、未导入日期补录…"
          maxLength={200}
          disabled={submitting}
        />
      </form>
    </Sheet>
  );
}
