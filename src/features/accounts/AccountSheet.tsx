import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Info } from 'lucide-react';
import {
  Button,
  DateInput,
  InlineError,
  Input,
  MoneyInput,
  PercentInput,
  Select,
  Sheet,
  Textarea,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import {
  ACCOUNT_STATUS_DESCRIPTIONS,
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_STATUS_ORDER,
  COST_CATEGORY_LABELS,
  COST_CATEGORY_ORDER,
  SPLIT_SOURCE_LABELS,
  type AccountStatus,
  type AccountSummary,
  type AccountType,
  type CostCategory,
  type CreateAccountInput,
  type Firm,
} from '@/lib/types';
import { formatSplitRate, parseMoneyToCents, parsePercentToBps, todayISO } from '@/lib/format';
import { LEDGER_INVALIDATION, invalidateQueries } from '@/lib/query';
import { errMessage, isISODate, resolveInheritedSplit } from './utils';

export interface AccountSheetProps {
  open: boolean;
  onClose: () => void;
  /** create = blank form, duplicate = create prefilled from `account`, edit = update `account`. */
  mode: 'create' | 'edit' | 'duplicate';
  firms: Firm[];
  accountTypes: AccountType[];
  /** Required when mode === 'edit' (target) or mode === 'duplicate' (source config). */
  account?: AccountSummary | null;
  onSaved?: (account: AccountSummary) => void;
}

export function AccountSheet({
  open,
  onClose,
  mode,
  firms,
  accountTypes,
  account,
  onSaved,
}: AccountSheetProps) {
  const toast = useToast();
  const formId = useId();
  const splitRef = useRef<HTMLInputElement | null>(null);
  const costAmountRef = useRef<HTMLInputElement | null>(null);
  const isEdit = mode === 'edit';
  const isDuplicate = mode === 'duplicate';

  // Duplicate copies configuration only: firm, plan, size, notes and split rule.
  // It never copies ledger data, identities, status history, dates or costs.
  const initialFirmId = account?.firmId ?? firms[0]?.id ?? '';
  const [firmId, setFirmId] = useState(initialFirmId);
  const [accountTypeId, setAccountTypeId] = useState(
    isEdit || isDuplicate ? (account?.accountTypeId ?? '') : '',
  );
  const [name, setName] = useState(
    isDuplicate && account ? `${account.name} 副本` : isEdit ? (account?.name ?? '') : '',
  );
  const [sizeCents, setSizeCents] = useState<number | null>(account?.sizeCents ?? null);
  const [status, setStatus] = useState<AccountStatus>(
    isDuplicate ? 'eval' : isEdit ? (account?.status ?? 'eval') : 'eval',
  );
  const [openedOn, setOpenedOn] = useState(isEdit ? (account?.openedOn ?? todayISO()) : todayISO());
  const [closedOn, setClosedOn] = useState(isEdit ? (account?.closedOn ?? '') : '');
  const [notes, setNotes] = useState(isEdit || isDuplicate ? (account?.notes ?? '') : '');
  const [customSplitBps, setCustomSplitBps] = useState<number | null>(
    isDuplicate && account?.currentSplitSource === 'account_override'
      ? account.currentSplitBps
      : null,
  );
  const [costAmountCents, setCostAmountCents] = useState<number | null>(null);
  const [costDate, setCostDate] = useState(todayISO());
  const [costCategory, setCostCategory] = useState<CostCategory>('purchase');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const firm = useMemo(() => firms.find((f) => f.id === firmId), [firms, firmId]);
  const firmPlans = useMemo(
    () => accountTypes.filter((t) => t.firmId === firmId),
    [accountTypes, firmId],
  );
  const selectedPlan = useMemo(
    () => firmPlans.find((t) => t.id === accountTypeId),
    [firmPlans, accountTypeId],
  );
  const inherited = useMemo(() => resolveInheritedSplit(firm, selectedPlan), [firm, selectedPlan]);

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleFirmChange = (nextFirmId: string) => {
    setFirmId(nextFirmId);
    clearError('firm');
    // Keep the plan only when it belongs to the newly selected firm.
    const planStillValid = accountTypes.some(
      (t) => t.id === accountTypeId && t.firmId === nextFirmId,
    );
    if (!planStillValid) setAccountTypeId('');
  };

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const nextErrors: Record<string, string> = {};
    const trimmedName = name.trim();
    if (!firmId || !firms.some((f) => f.id === firmId)) nextErrors.firm = '请选择机构';
    if (!trimmedName) nextErrors.name = '请填写账号名称';
    if (sizeCents === null) nextErrors.size = '请输入有效的账号规模（大于 0）';
    else if (sizeCents <= 0) nextErrors.size = '账号规模必须大于 0';
    if (!isISODate(openedOn)) nextErrors.openedOn = '请选择开户日期';
    if (closedOn) {
      if (!isISODate(closedOn)) nextErrors.closedOn = '请选择有效的关闭日期';
      else if (isISODate(openedOn) && closedOn < openedOn) {
        nextErrors.closedOn = '关闭日期不能早于开户日期';
      }
    }

    let customSplit: number | null = null;
    let initialCost: CreateAccountInput['initialCost'] = null;
    if (!isEdit) {
      const splitRaw = splitRef.current?.value.trim() ?? '';
      if (splitRaw) {
        const parsed = parsePercentToBps(splitRaw);
        if (parsed === null) nextErrors.split = '请输入 0 ~ 100 之间的比例（最多两位小数）';
        else customSplit = parsed;
      }
      const costRaw = costAmountRef.current?.value.trim() ?? '';
      if (costRaw) {
        const parsedCost = parseMoneyToCents(costRaw);
        if (parsedCost === null) nextErrors.costAmount = '请输入有效金额（最多两位小数）';
        else if (parsedCost <= 0) nextErrors.costAmount = '购买成本必须大于 0';
        else if (!isISODate(costDate)) nextErrors.costDate = '请选择成本发生日期';
        else {
          initialCost = {
            category: costCategory,
            amountCents: parsedCost,
            incurredOn: costDate,
          };
        }
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      if (isEdit && account) {
        const updated = await api.updateAccount({
          id: account.id,
          firmId,
          accountTypeId: accountTypeId || null,
          name: trimmedName,
          sizeCents: sizeCents as number,
          openedOn,
          closedOn: closedOn || null,
          notes: notes.trim(),
        });
        invalidateQueries(LEDGER_INVALIDATION);
        toast.success('账号资料已更新', { description: trimmedName });
        onSaved?.(updated);
        onClose();
      } else {
        const input: CreateAccountInput = {
          firmId,
          accountTypeId: accountTypeId || null,
          name: trimmedName,
          sizeCents: sizeCents as number,
          status,
          openedOn,
          closedOn: closedOn || null,
          notes: notes.trim(),
          initialSplitBps: customSplit,
          initialCost,
        };
        const created = await api.createAccount(input);
        invalidateQueries(LEDGER_INVALIDATION);
        toast.success(isDuplicate ? '账号已复制' : '账号已创建', {
          description: isDuplicate
            ? `${trimmedName} · ${ACCOUNT_STATUS_LABELS[status]} · 分成 ${formatSplitRate(created.currentSplitBps)}（仅复制配置，无盈亏/成本/出金/导入记录）`
            : `${trimmedName} · ${ACCOUNT_STATUS_LABELS[status]} · 分成 ${formatSplitRate(created.currentSplitBps)}`,
        });
        onSaved?.(created);
        onClose();
      }
    } catch (err) {
      setSubmitError(errMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const safeClose = () => {
    if (!submitting) onClose();
  };

  const splitHint = (() => {
    if (customSplitBps !== null) {
      return `将使用自定义 ${formatSplitRate(customSplitBps)}（${SPLIT_SOURCE_LABELS.account_override}），不继承机构或类型默认。`;
    }
    const origin = inherited.source === 'account_type' && selectedPlan
      ? `账号类型「${selectedPlan.name}」`
      : `机构「${firm?.name ?? '—'}」默认`;
    return `留空 = 继承${origin}：${formatSplitRate(inherited.bps)}（${SPLIT_SOURCE_LABELS[inherited.source]}）。`;
  })();

  return (
    <Sheet
      open={open}
      onClose={safeClose}
      title={isEdit ? '编辑账号资料' : isDuplicate ? '复制账号' : '新建账号'}
      description={
        isEdit
          ? `修改「${account?.name ?? ''}」的基础资料；状态与分成比例请在账号详情中调整。`
          : isDuplicate
            ? `已从「${account?.name ?? ''}」复制账号配置；不会复制盈亏、成本、出金、交易与导入记录。`
            : '登记一个评估、资金或实盘账号，并设置初始状态与分成规则。'
      }
      width="lg"
      footer={
        <>
          <Button variant="ghost" onClick={safeClose} disabled={submitting}>
            取消
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {isEdit ? '保存修改' : isDuplicate ? '创建副本' : '创建账号'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && <InlineError compact title="保存失败" message={submitError} />}

        {isDuplicate && account && (
          <div className="flex items-start gap-2 rounded-md border border-info-line bg-info-soft/55 px-3 py-2.5 text-xs leading-relaxed text-ink-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-info" aria-hidden="true" />
            <span>
              仅复制「{account.name}」的账号配置（机构、类型、规模、备注与分成规则）。新账号默认状态为{' '}
              <span className="font-medium text-ink">Eval</span>、开户日期为今天；不会复制 Tradovate ID、盈亏、成本、出金、手工收益、导入记录或状态历史。初始成本需重新填写（可选）。
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="机构"
            required
            value={firmId}
            onChange={(e) => handleFirmChange(e.target.value)}
            error={errors.firm}
            options={firms.map((f) => ({
              value: f.id,
              label: `${f.name} · 默认 ${formatSplitRate(f.defaultSplitBps)}`,
            }))}
            placeholder={firms.length === 0 ? '请先创建机构' : undefined}
            disabled={submitting}
          />
          <Select
            label="账号类型 / 计划（可选）"
            value={accountTypeId}
            onChange={(e) => {
              setAccountTypeId(e.target.value);
              clearError('plan');
            }}
            disabled={submitting}
            options={[
              {
                value: '',
                label:
                  firmPlans.length > 0
                    ? `不选择类型（按机构默认 ${formatSplitRate(firm?.defaultSplitBps ?? 0)}）`
                    : '该机构暂无账号类型（按机构默认）',
              },
              ...firmPlans.map((t) => ({
                value: t.id,
                label: `${t.name} · ${
                  t.splitBps !== null
                    ? `分成 ${formatSplitRate(t.splitBps)}`
                    : `继承机构默认 ${formatSplitRate(firm?.defaultSplitBps ?? 0)}`
                }`,
              })),
            ]}
            hint={
              isEdit
                ? '账号类型仅用于分类，修改不会改写已有分成记录。'
                : firmPlans.length === 0
                  ? '可在「设置」中为该机构添加账号类型与独立分成。'
                  : undefined
            }
          />
        </div>

        <Input
          label="账号名称"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            clearError('name');
          }}
          error={errors.name}
          placeholder="例如：Apex 50K #2"
          maxLength={80}
          disabled={submitting}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <MoneyInput
            label="账号规模"
            required
            value={sizeCents}
            onChange={(cents) => {
              setSizeCents(cents);
              clearError('size');
            }}
            allowZero={false}
            error={errors.size}
            placeholder="50,000.00"
            hint="账户名义资金规模，例如 $50,000。"
            disabled={submitting}
          />
          {isEdit ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium tracking-wide text-ink-2">当前状态</span>
              <div className="flex h-9 items-center rounded-md border border-line bg-surface-1 px-3 text-[13px] text-ink-2">
                {account ? ACCOUNT_STATUS_LABELS[account.status] : '—'}
                <span className="ml-2 text-xs text-ink-3">在账号详情页头部可快速切换并记录历史</span>
              </div>
            </div>
          ) : (
            <Select
              label="初始状态"
              required
              value={status}
              onChange={(e) => setStatus(e.target.value as AccountStatus)}
              disabled={submitting}
              options={ACCOUNT_STATUS_ORDER.map((s) => ({
                value: s,
                label: `${ACCOUNT_STATUS_LABELS[s]} · ${ACCOUNT_STATUS_DESCRIPTIONS[s]}`,
              }))}
              hint={`${ACCOUNT_STATUS_LABELS[status]}：${ACCOUNT_STATUS_DESCRIPTIONS[status]}。创建后会记录为第一条状态历史，之后可随时自由切换。`}
            />
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DateInput
            label="开户日期"
            required
            value={openedOn}
            onChange={(e) => {
              setOpenedOn(e.target.value);
              clearError('openedOn');
            }}
            error={errors.openedOn}
            disabled={submitting}
          />
          <DateInput
            label="关闭日期（可选）"
            value={closedOn}
            onChange={(e) => {
              setClosedOn(e.target.value);
              clearError('closedOn');
            }}
            error={errors.closedOn}
            hint="仅作记录，与状态相互独立；未关闭可留空。"
            disabled={submitting}
          />
        </div>

        {!isEdit && (
          <div className="rounded-lg border border-line bg-surface-2/40 p-3.5">
            <p className="text-xs leading-relaxed text-ink-3">
              交易员分成百分比（0 ~ 100%）。留空则按账号类型或机构默认继承；填写后来源记为「
              {SPLIT_SOURCE_LABELS.account_override}」。
            </p>
            <div className="mt-3">
              <PercentInput
                ref={splitRef}
                label="自定义分成比例（可选）"
                value={customSplitBps}
                onChange={(bps) => {
                  setCustomSplitBps(bps);
                  clearError('split');
                }}
                presets={[8000, 9000, 10000]}
                placeholder={`留空继承 ${formatSplitRate(inherited.bps)}`}
                error={errors.split}
                hint={splitHint}
                disabled={submitting}
              />
            </div>
          </div>
        )}

        {!isEdit && (
          <div className="rounded-lg border border-line bg-surface-2/40 p-3.5">
            <div className="text-[13px] font-medium text-ink">初始购买成本（可选）</div>
            <p className="mt-0.5 text-xs text-ink-3">
              填写金额后，将在创建账号时同时记录一笔成本；留空金额则不记录。
            </p>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <MoneyInput
                ref={costAmountRef}
                label="成本金额"
                value={costAmountCents}
                onChange={(cents) => {
                  setCostAmountCents(cents);
                  clearError('costAmount');
                }}
                allowZero={false}
                error={errors.costAmount}
                placeholder="例如：150.00"
                disabled={submitting}
              />
              <DateInput
                label="成本发生日期"
                value={costDate}
                onChange={(e) => {
                  setCostDate(e.target.value);
                  clearError('costDate');
                }}
                error={errors.costDate}
                disabled={submitting}
              />
              <Select
                label="成本类别"
                value={costCategory}
                onChange={(e) => setCostCategory(e.target.value as CostCategory)}
                options={COST_CATEGORY_ORDER.map((c) => ({
                  value: c,
                  label: COST_CATEGORY_LABELS[c],
                }))}
                hint={
                  costCategory === 'refund'
                    ? '费用返还将冲减总成本。'
                    : '成本 100% 由交易员承担，不参与分成。'
                }
                disabled={submitting}
              />
            </div>
          </div>
        )}

        <Textarea
          label="备注（可选）"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="例如：促销折扣、规则要点、Tradovate 账号用途…"
          maxLength={500}
          disabled={submitting}
        />
      </form>
    </Sheet>
  );
}
