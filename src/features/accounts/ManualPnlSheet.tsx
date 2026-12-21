import { useId, useMemo, useState, type FormEvent } from 'react';
import {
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
  detail: AccountDetail;
  /** Present when editing an existing manual P&L entry. */
  entry?: ManualPnlEntry | null;
}

export function ManualPnlSheet({ open, onClose, detail, entry }: ManualPnlSheetProps) {
  const toast = useToast();
  const formId = useId();
  const isEdit = Boolean(entry);
  const { account, splitRates } = detail;

  const [tradeDate, setTradeDate] = useState(entry?.tradeDate ?? todayISO());
  const [amountCents, setAmountCents] = useState<number | null>(entry?.amountCents ?? null);
  const [note, setNote] = useState(entry?.note ?? '');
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

  const preview = useMemo(() => {
    const date = isISODate(tradeDate) ? tradeDate : todayISO();
    const resolved = resolveSplitForDate(
      splitRates,
      date,
      account.currentSplitBps,
      account.currentSplitSource,
    );
    const amount = amountCents !== null && amountCents !== 0 ? amountCents : null;
    const after = amount !== null ? computeAfterSplit(amount, resolved.bps) : null;
    return { date, resolved, amount, after };
  }, [tradeDate, splitRates, account, amountCents]);

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const nextErrors: Record<string, string> = {};
    if (!isISODate(tradeDate)) nextErrors.tradeDate = '请选择收益日期';
    if (amountCents === null) nextErrors.amount = '请输入有效金额（正数盈利，负数亏损）';
    else if (amountCents === 0) nextErrors.amount = '金额不能为 0';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await api.saveManualPnl({
        id: entry?.id ?? undefined,
        accountId: account.id,
        tradeDate,
        amountCents: amountCents as number,
        note: note.trim(),
      });
      invalidateQueries(LEDGER_INVALIDATION);
      toast.success(isEdit ? '手工收益已更新' : '手工收益已记录', {
        description: `${tradeDate} · 分成前 ${formatSignedMoney(amountCents as number)}`,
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
      title={isEdit ? '编辑手工收益' : '记收益'}
      description={`归属账号：${account.name} · 手工录入当日分成前盈亏（正数盈利，负数亏损）`}
      width="md"
      footer={
        <>
          <Button variant="ghost" onClick={safeClose} disabled={submitting}>
            取消
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {isEdit ? '保存修改' : '记收益'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && <InlineError compact title="保存失败" message={submitError} />}

        <DateInput
          label="收益日期（交易日）"
          required
          value={tradeDate}
          onChange={(e) => {
            setTradeDate(e.target.value);
            clearError('tradeDate');
          }}
          error={errors.tradeDate}
          hint="计入该交易日，并采用当日生效的分成比例。"
          disabled={submitting}
        />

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
          hint="可正可负：正数为盈利，负数为亏损（可用负号或括号表示亏损）。"
          disabled={submitting}
        />

        <div className="space-y-2 rounded-lg border border-line bg-surface-2/50 p-3.5">
          <div className="micro-label">分成预览</div>
          {preview.amount === null ? (
            <p className="text-xs leading-relaxed text-ink-3">
              填写金额后，将按 {preview.date} 生效的分成比例显示计入后的收益。
            </p>
          ) : (
            <>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
                <dt className="text-ink-3">当日生效分成（{preview.date}）</dt>
                <dd className="text-right font-mono text-ink-2 tabular-nums">
                  {formatSplitRate(preview.resolved.bps)} ·{' '}
                  {SPLIT_SOURCE_LABELS[preview.resolved.source]}
                </dd>
                <dt className="text-ink-3">分成前（计入当日）</dt>
                <dd
                  className={cn(
                    'text-right font-mono font-medium tabular-nums',
                    pnlTextClass(preview.amount),
                  )}
                >
                  {formatSignedMoney(preview.amount)}
                </dd>
                <dt className="text-ink-3">分成后收益</dt>
                <dd
                  className={cn(
                    'text-right font-mono font-medium tabular-nums',
                    pnlTextClass(preview.after ?? 0),
                  )}
                >
                  {formatSignedMoney(preview.after ?? 0)}
                </dd>
              </dl>
              <p className="text-[11px] leading-relaxed text-ink-3">
                手工金额计入当日「分成前」盈亏，并按当日比例逐日计算分成；亏损日同样按比例缩放。若当日已有流水或手工记录，将合并到同一行显示。
              </p>
            </>
          )}
        </div>

        <Input
          label="备注（可选）"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="例如：未导入流水的日期补录、平台调整…"
          maxLength={200}
          disabled={submitting}
        />
      </form>
    </Sheet>
  );
}
