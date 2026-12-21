import { useState, type FormEvent } from 'react';
import { Check, Info } from 'lucide-react';
import {
  Button,
  DateInput,
  InlineError,
  MoneyInput,
  Select,
  Sheet,
  Textarea,
} from '@/components/ui';
import { api } from '@/lib/api';
import { cn, formatMoney, todayISO } from '@/lib/format';
import { LEDGER_INVALIDATION, useApiMutation } from '@/lib/query';
import {
  COST_CATEGORY_LABELS,
  COST_CATEGORY_ORDER,
  type AccountBasic,
  type CostCategory,
  type CostEntry,
  type Firm,
  type SaveCostInput,
} from '@/lib/types';
import { formatSignedMoney } from './ledger';

export interface CostSheetProps {
  open: boolean;
  /** null = create a new cost; otherwise edit this entry. */
  cost: CostEntry | null;
  firms: Firm[];
  accounts: AccountBasic[];
  defaultFirmId?: string | null;
  defaultAccountId?: string | null;
  onClose: () => void;
  onSaved: (entry: CostEntry, mode: 'create' | 'edit') => void;
}

export function CostSheet({
  open,
  cost,
  firms,
  accounts,
  defaultFirmId,
  defaultAccountId,
  onClose,
  onSaved,
}: CostSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="md"
      title={cost ? '编辑成本' : '记成本'}
      description={
        cost
          ? '修改成本信息，保存后会立即重算成本合计与已落袋净收益。'
          : '记录一笔账号或机构层面的成本；费用返还以正数金额登记并冲减总成本。'
      }
    >
      <CostForm
        key={cost?.id ?? 'new'}
        cost={cost}
        firms={firms}
        accounts={accounts}
        defaultFirmId={defaultFirmId}
        defaultAccountId={defaultAccountId}
        onClose={onClose}
        onSaved={onSaved}
      />
    </Sheet>
  );
}

interface CostFormProps {
  cost: CostEntry | null;
  firms: Firm[];
  accounts: AccountBasic[];
  defaultFirmId?: string | null;
  defaultAccountId?: string | null;
  onClose: () => void;
  onSaved: (entry: CostEntry, mode: 'create' | 'edit') => void;
}

interface FieldErrors {
  category?: string;
  firmId?: string;
  accountId?: string;
  amountCents?: string;
  incurredOn?: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function CostForm({
  cost,
  firms,
  accounts,
  defaultFirmId,
  defaultAccountId,
  onClose,
  onSaved,
}: CostFormProps) {
  const initialAccount = !cost && defaultAccountId ? accounts.find((a) => a.id === defaultAccountId) : undefined;
  const initialAccountId = cost?.accountId ?? initialAccount?.id ?? '';
  const initialFirmId = (() => {
    if (cost) {
      if (cost.firmId && firms.some((f) => f.id === cost.firmId)) return cost.firmId;
      const acc = accounts.find((a) => a.id === cost.accountId);
      if (acc) return acc.firmId;
    } else {
      if (initialAccount) return initialAccount.firmId;
      if (defaultFirmId && firms.some((f) => f.id === defaultFirmId)) return defaultFirmId;
    }
    return firms[0]?.id ?? '';
  })();

  const [category, setCategory] = useState<CostCategory>(cost?.category ?? 'purchase');
  const [firmId, setFirmId] = useState(initialFirmId);
  const [accountId, setAccountId] = useState(initialAccountId);
  const [amountCents, setAmountCents] = useState<number | null>(cost?.amountCents ?? null);
  const [incurredOn, setIncurredOn] = useState(cost?.incurredOn ?? todayISO());
  const [note, setNote] = useState(cost?.note ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const save = useApiMutation<SaveCostInput, CostEntry>((input) => api.saveCost(input));
  const isEdit = Boolean(cost);
  const isRefund = category === 'refund';

  const clearError = (key: keyof FieldErrors) => {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
    if (submitError) setSubmitError(null);
  };

  const handleFirmChange = (nextFirmId: string) => {
    setFirmId(nextFirmId);
    clearError('firmId');
    if (accountId) {
      const acc = accounts.find((a) => a.id === accountId);
      if (!acc || acc.firmId !== nextFirmId) {
        setAccountId('');
        clearError('accountId');
      }
    }
  };

  const handleAccountChange = (nextAccountId: string) => {
    setAccountId(nextAccountId);
    clearError('accountId');
    if (nextAccountId) {
      // Choosing an account automatically switches the firm to the account's firm.
      const acc = accounts.find((a) => a.id === nextAccountId);
      if (acc) {
        setFirmId(acc.firmId);
        clearError('firmId');
      }
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: FieldErrors = {};
    if (!COST_CATEGORY_ORDER.includes(category)) next.category = '请选择成本类型';
    if (!firmId || !firms.some((f) => f.id === firmId)) next.firmId = '请选择归属机构';
    if (accountId && !accounts.some((a) => a.id === accountId)) {
      next.accountId = '所选账号不存在，请重新选择';
    }
    if (amountCents === null) next.amountCents = '请输入大于 0 的成本金额';
    else if (!Number.isInteger(amountCents) || amountCents <= 0) next.amountCents = '金额必须大于 0';
    if (!incurredOn || !ISO_DATE_RE.test(incurredOn)) next.incurredOn = '请选择发生日期';

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const acc = accountId ? accounts.find((a) => a.id === accountId) : undefined;
    const input: SaveCostInput = {
      id: cost?.id ?? null,
      category,
      accountId: accountId || null,
      firmId: acc ? acc.firmId : firmId,
      amountCents: amountCents as number,
      incurredOn,
      note: note.trim(),
    };

    setSubmitError(null);
    const saved = await save.mutate(input, {
      invalidate: LEDGER_INVALIDATION,
      onError: (message) => setSubmitError(message),
    });
    if (saved) onSaved(saved, isEdit ? 'edit' : 'create');
  };

  const impactCents =
    amountCents !== null && amountCents > 0 ? (isRefund ? -amountCents : amountCents) : null;

  return (
    <form id="cost-form" noValidate onSubmit={handleSubmit} className="flex min-h-full flex-col">
      <div className="flex-1 space-y-4">
        {submitError && <InlineError compact message={submitError} />}

        <Select
          label="成本类型"
          required
          value={category}
          onValueChange={(value) => {
            setCategory(value as CostCategory);
            clearError('category');
          }}
          options={COST_CATEGORY_ORDER.map((value) => ({
            value,
            label: value === 'refund' ? `${COST_CATEGORY_LABELS[value]}（冲减成本）` : COST_CATEGORY_LABELS[value],
          }))}
          hint={
            isRefund
              ? '费用返还用于冲减已支付成本总额，金额请填写正数。'
              : '普通成本按 100% 计入已支付成本，不参与分成。'
          }
          error={errors.category}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="归属机构"
            required
            value={firmId}
            onValueChange={handleFirmChange}
            placeholder="请选择机构"
            options={firms.map((firm) => ({ value: firm.id, label: firm.name }))}
            disabled={firms.length === 0}
            error={errors.firmId}
          />
          <Select
            label="归属账号（可选）"
            value={accountId}
            onValueChange={handleAccountChange}
            placeholder="不绑定账号（机构级成本）"
            options={accounts.map((account) => ({
              value: account.id,
              label: `${account.name} · ${account.firmName}`,
            }))}
            disabled={accounts.length === 0}
            hint="不选则记为机构级成本；选择账号会自动切换归属机构。"
            error={errors.accountId}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyInput
            label="金额"
            required
            value={amountCents}
            onChange={(next) => {
              setAmountCents(next);
              clearError('amountCents');
            }}
            allowZero={false}
            placeholder="0.00"
            hint={isRefund ? '填写返还金额（正数）。' : '填写实际支付金额（正数）。'}
            error={errors.amountCents}
          />
          <DateInput
            label="发生日期"
            required
            value={incurredOn}
            onValueChange={(value) => {
              setIncurredOn(value);
              clearError('incurredOn');
            }}
            error={errors.incurredOn}
          />
        </div>

        <div
          className={cn(
            'flex items-center justify-between gap-3 rounded-md border px-3.5 py-3',
            isRefund ? 'border-profit-line/60 bg-profit-soft/40' : 'border-line bg-surface-2/45',
          )}
        >
          <div className="min-w-0">
            <div className="micro-label">{isRefund ? '冲减已支付成本' : '计入已支付成本'}</div>
            <div className="mt-0.5 text-xs text-ink-3">
              {isRefund ? '费用返还不参与分成，直接减少总成本。' : '成本 100% 计入，不参与分成。'}
            </div>
          </div>
          <div
            className={cn(
              'shrink-0 font-mono text-[18px] font-medium tabular-nums',
              impactCents === null ? 'text-ink-3' : isRefund ? 'text-profit' : 'text-loss',
            )}
          >
            {impactCents === null ? '—' : formatSignedMoney(impactCents)}
          </div>
        </div>

        <Textarea
          label="备注（可选）"
          rows={2}
          value={note}
          onValueChange={setNote}
          maxLength={200}
          placeholder="例如：50K 账号购买费、10 月平台数据费等"
          hint={`${note.length}/200`}
        />

        {isEdit && cost && cost.amountCents !== undefined && (
          <p className="flex items-start gap-1.5 text-[11.5px] leading-relaxed text-ink-3">
            <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              原记录：{COST_CATEGORY_LABELS[cost.category]} · {formatMoney(cost.amountCents)} ·{' '}
              {cost.accountName ?? '机构级'}
              {cost.firmName ? `（${cost.firmName}）` : ''}
            </span>
          </p>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
        <Button variant="ghost" onClick={onClose} disabled={save.loading}>
          取消
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={save.loading}
          icon={<Check className="h-4 w-4" />}
        >
          {isEdit ? '保存修改' : '保存成本'}
        </Button>
      </div>
    </form>
  );
}
