import { useId, useState, type FormEvent } from 'react';
import {
  Button,
  DateInput,
  InlineError,
  Input,
  MoneyInput,
  Select,
  Sheet,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import {
  COST_CATEGORY_LABELS,
  COST_CATEGORY_ORDER,
  type CostCategory,
  type CostEntry,
} from '@/lib/types';
import { formatDateDot, formatMoney, todayISO } from '@/lib/format';
import { LEDGER_INVALIDATION, invalidateQueries } from '@/lib/query';
import { errMessage, isISODate } from './utils';

export interface CostSheetProps {
  open: boolean;
  onClose: () => void;
  accountId: string;
  accountName: string;
  /** Present when editing an existing cost entry. */
  cost?: CostEntry | null;
}

export function CostSheet({ open, onClose, accountId, accountName, cost }: CostSheetProps) {
  const toast = useToast();
  const formId = useId();
  const isEdit = Boolean(cost);

  const [category, setCategory] = useState<CostCategory>(cost?.category ?? 'purchase');
  const [amountCents, setAmountCents] = useState<number | null>(cost?.amountCents ?? null);
  const [incurredOn, setIncurredOn] = useState(cost?.incurredOn ?? todayISO());
  const [note, setNote] = useState(cost?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const nextErrors: Record<string, string> = {};
    if (amountCents === null) nextErrors.amount = '请输入大于 0 的成本金额';
    else if (amountCents <= 0) nextErrors.amount = '金额必须大于 0';
    if (!isISODate(incurredOn)) nextErrors.incurredOn = '请选择发生日期';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await api.saveCost({
        id: cost?.id ?? undefined,
        accountId,
        category,
        amountCents: amountCents as number,
        incurredOn,
        note: note.trim(),
      });
      invalidateQueries(LEDGER_INVALIDATION);
      const label = COST_CATEGORY_LABELS[category];
      toast.success(isEdit ? '成本记录已更新' : '成本已记录', {
        description: `${label} · ${formatMoney(amountCents as number)} · ${formatDateDot(incurredOn)}`,
      });
      onClose();
    } catch (err) {
      setSubmitError(errMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const safeClose = () => {
    if (!submitting) onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={safeClose}
      title={isEdit ? '编辑成本记录' : '记成本'}
      description={`归属账号：${accountName}`}
      width="md"
      footer={
        <>
          <Button variant="ghost" onClick={safeClose} disabled={submitting}>
            取消
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {isEdit ? '保存修改' : '记成本'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && <InlineError compact title="保存失败" message={submitError} />}

        <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-2/50 px-3 py-2 text-xs">
          <span className="text-ink-3">归属账号</span>
          <span className="font-medium text-ink">{accountName}</span>
        </div>

        <Select
          label="成本类别"
          required
          value={category}
          onChange={(e) => setCategory(e.target.value as CostCategory)}
          disabled={submitting}
          options={COST_CATEGORY_ORDER.map((c) => ({
            value: c,
            label: COST_CATEGORY_LABELS[c],
          }))}
          hint={
            category === 'refund'
              ? '费用返还：填正数金额，将从该账号总成本中冲减（不参与分成缩放）。'
              : '成本 100% 由交易员承担，不参与分成，会直接从已落袋收益中扣除。'
          }
        />

        <MoneyInput
          label={category === 'refund' ? '返还金额' : '成本金额'}
          required
          value={amountCents}
          onChange={(cents) => {
            setAmountCents(cents);
            clearError('amount');
          }}
          allowZero={false}
          error={errors.amount}
          placeholder="0.00"
          disabled={submitting}
        />

        <DateInput
          label="发生日期"
          required
          value={incurredOn}
          onChange={(e) => {
            setIncurredOn(e.target.value);
            clearError('incurredOn');
          }}
          error={errors.incurredOn}
          disabled={submitting}
        />

        <Input
          label="备注（可选）"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="例如：50K 评估报名、重置、12 月数据费…"
          maxLength={200}
          disabled={submitting}
        />
      </form>
    </Sheet>
  );
}
