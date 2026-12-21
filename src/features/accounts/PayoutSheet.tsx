import { useId, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  Badge,
  Button,
  DateInput,
  Field,
  InlineError,
  Input,
  MoneyInput,
  SegmentedControl,
  Sheet,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import {
  PAYOUT_STATUS_LABELS,
  SPLIT_SOURCE_LABELS,
  type AccountDetail,
  type PayoutEntry,
  type PayoutStatus,
} from '@/lib/types';
import {
  cn,
  computeAfterSplit,
  formatMoney,
  formatSplitRate,
  todayISO,
} from '@/lib/format';
import { LEDGER_INVALIDATION, invalidateQueries } from '@/lib/query';
import {
  errMessage,
  formatSignedMoney,
  isISODate,
  pnlTextClass,
  resolveSplitForDate,
} from './utils';

export interface PayoutSheetProps {
  open: boolean;
  onClose: () => void;
  detail: AccountDetail;
  /** Present when editing an existing payout. */
  payout?: PayoutEntry | null;
}

const PAYOUT_STATUS_HINTS: Record<PayoutStatus, string> = {
  pending: '已申请但尚未到账：按申请毛额计入「待处理出金」，不计入已落袋收益。',
  paid: '已实际到账：按实际到账净额计入「已落袋」，必须填写到账日期与实际到账净额。',
  cancelled: '已取消或未获批：不计入任何收益指标。',
};

const PAYOUT_STATUS_TONES: Record<PayoutStatus, 'warning' | 'profit' | 'neutral'> = {
  pending: 'warning',
  paid: 'profit',
  cancelled: 'neutral',
};

export function PayoutSheet({ open, onClose, detail, payout }: PayoutSheetProps) {
  const toast = useToast();
  const formId = useId();
  const isEdit = Boolean(payout);
  const { account, splitRates } = detail;

  const [requestedOn, setRequestedOn] = useState(payout?.requestedOn ?? todayISO());
  const [status, setStatus] = useState<PayoutStatus>(payout?.status ?? 'pending');
  const [paidOn, setPaidOn] = useState(payout?.paidOn ?? '');
  const [grossCents, setGrossCents] = useState<number | null>(payout?.grossCents ?? null);
  const [netCents, setNetCents] = useState<number | null>(payout?.netCents ?? null);
  const [note, setNote] = useState(payout?.note ?? '');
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

  const handleStatusChange = (next: PayoutStatus) => {
    setStatus(next);
    setErrors({});
    if (next === 'paid' && !paidOn) setPaidOn(todayISO());
  };

  const gross = grossCents ?? 0;

  const preview = useMemo(() => {
    const rateDate =
      status === 'paid'
        ? isISODate(paidOn)
          ? paidOn
          : isISODate(requestedOn)
            ? requestedOn
            : todayISO()
        : isISODate(requestedOn)
          ? requestedOn
          : todayISO();
    const resolved = resolveSplitForDate(
      splitRates,
      rateDate,
      account.currentSplitBps,
      account.currentSplitSource,
    );
    const expectedNet = gross > 0 ? computeAfterSplit(gross, resolved.bps) : 0;
    const actualNet = status === 'paid' ? netCents : null;
    const actualRatio =
      gross > 0 && actualNet !== null ? Math.round((actualNet / gross) * 10000) : null;
    const diff = actualNet !== null && gross > 0 ? actualNet - expectedNet : null;
    return { rateDate, resolved, expectedNet, actualNet, actualRatio, diff };
  }, [status, paidOn, requestedOn, splitRates, account, gross, netCents]);

  const paidBeforeRequested =
    status === 'paid' && isISODate(paidOn) && isISODate(requestedOn) && paidOn < requestedOn;

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const nextErrors: Record<string, string> = {};
    if (!isISODate(requestedOn)) nextErrors.requestedOn = '请选择申请日期';
    if (grossCents === null) nextErrors.gross = '请输入大于 0 的申请出金金额';
    else if (grossCents <= 0) nextErrors.gross = '申请出金金额必须大于 0';
    if (status === 'paid') {
      if (!isISODate(paidOn)) nextErrors.paidOn = '已到账的出金需要填写到账日期';
      if (netCents === null) nextErrors.net = '已到账的出金需要填写实际到账净额';
      else if (netCents < 0) nextErrors.net = '实际到账净额不能为负数';
      else if (grossCents !== null && grossCents > 0 && netCents > grossCents) {
        nextErrors.net = '实际到账净额不能高于申请毛额';
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await api.savePayout({
        id: payout?.id ?? undefined,
        accountId: account.id,
        requestedOn,
        status,
        grossCents: grossCents as number,
        paidOn: status === 'paid' ? paidOn : null,
        netCents: status === 'paid' ? netCents : null,
        note: note.trim(),
      });
      invalidateQueries(LEDGER_INVALIDATION);
      toast.success(isEdit ? '出金记录已更新' : '出金已记录', {
        description:
          status === 'paid'
            ? `实际到账 ${formatMoney((netCents as number) ?? 0)} · ${PAYOUT_STATUS_LABELS[status]}`
            : `申请毛额 ${formatMoney((grossCents as number) ?? 0)} · ${PAYOUT_STATUS_LABELS[status]}`,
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
      title={isEdit ? '编辑出金记录' : '记出金'}
      description={`归属账号：${account.name} · 当前分成 ${formatSplitRate(account.currentSplitBps)}`}
      width="lg"
      footer={
        <>
          <Button variant="ghost" onClick={safeClose} disabled={submitting}>
            取消
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {isEdit ? '保存修改' : '记出金'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && <InlineError compact title="保存失败" message={submitError} />}

        <Field label="出金状态" required hint={PAYOUT_STATUS_HINTS[status]}>
          <SegmentedControl<PayoutStatus>
            value={status}
            onChange={handleStatusChange}
            fullWidth
            ariaLabel="出金状态"
            options={[
              { value: 'pending', label: PAYOUT_STATUS_LABELS.pending },
              { value: 'paid', label: PAYOUT_STATUS_LABELS.paid },
              { value: 'cancelled', label: PAYOUT_STATUS_LABELS.cancelled },
            ]}
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DateInput
            label="申请日期"
            required
            value={requestedOn}
            onChange={(e) => {
              setRequestedOn(e.target.value);
              clearError('requestedOn');
            }}
            error={errors.requestedOn}
            disabled={submitting}
          />
          <MoneyInput
            label="申请出金毛额"
            required
            value={grossCents}
            onChange={(cents) => {
              setGrossCents(cents);
              clearError('gross');
              clearError('net');
            }}
            allowZero={false}
            error={errors.gross}
            placeholder="例如：2,000.00"
            hint="向机构申请提取的税前/分成前金额。"
            disabled={submitting}
          />
        </div>

        {status === 'paid' && (
          <div className="grid grid-cols-1 gap-4 rounded-lg border border-profit-line/60 bg-profit-soft/25 p-3.5 sm:grid-cols-2">
            <DateInput
              label="实际到账日期"
              required
              value={paidOn}
              onChange={(e) => {
                setPaidOn(e.target.value);
                clearError('paidOn');
              }}
              error={errors.paidOn}
              hint={
                paidBeforeRequested ? (
                  <span className="text-warning">到账日期早于申请日期，请确认是否填写正确。</span>
                ) : (
                  '决定计入「已落袋」的日期，并用于匹配当日生效分成。'
                )
              }
              disabled={submitting}
            />
            <MoneyInput
              label="实际到账净额"
              required
              value={netCents}
              onChange={(cents) => {
                setNetCents(cents);
                clearError('net');
              }}
              error={errors.net}
              placeholder="例如：1,800.00"
              hint="银行/账户实际收到的净额，必填且不能高于申请毛额。"
              disabled={submitting}
            />
          </div>
        )}

        {/* Live expected-net preview */}
        <div className="space-y-2.5 rounded-lg border border-line bg-surface-2/50 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="micro-label">到账预览（参考）</div>
            <Badge size="sm" tone={PAYOUT_STATUS_TONES[status]} dot>
              {PAYOUT_STATUS_LABELS[status]}
            </Badge>
          </div>

          {gross <= 0 ? (
            <p className="text-xs leading-relaxed text-ink-3">
              填写申请金额后，将按 {preview.rateDate} 生效的分成比例显示预计到账金额。
            </p>
          ) : (
            <>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
                <dt className="text-ink-3">生效分成（{preview.rateDate}）</dt>
                <dd className="text-right font-mono text-ink-2 tabular-nums">
                  {formatSplitRate(preview.resolved.bps)} ·{' '}
                  {SPLIT_SOURCE_LABELS[preview.resolved.source]}
                </dd>
                <dt className="text-ink-3">预计到账（按分成）</dt>
                <dd className="text-right font-mono font-medium text-ink tabular-nums">
                  {formatMoney(preview.expectedNet)}
                </dd>
                {status === 'paid' && preview.actualNet !== null && preview.actualRatio !== null && (
                  <>
                    <dt className="text-ink-3">实际到账</dt>
                    <dd
                      className={cn(
                        'text-right font-mono font-medium tabular-nums',
                        preview.actualNet >= preview.expectedNet ? 'text-profit' : 'text-ink',
                      )}
                    >
                      {formatMoney(preview.actualNet)}
                    </dd>
                    <dt className="text-ink-3">实际比例</dt>
                    <dd className="text-right font-mono text-ink-2 tabular-nums">
                      {formatSplitRate(preview.actualRatio)}
                    </dd>
                    <dt className="text-ink-3">与预计差额</dt>
                    <dd
                      className={cn(
                        'text-right font-mono font-medium tabular-nums',
                        pnlTextClass(preview.diff ?? 0),
                      )}
                    >
                      {formatSignedMoney(preview.diff ?? 0)}
                    </dd>
                  </>
                )}
              </dl>

              {status === 'paid' && preview.actualNet === null && (
                <p className="text-[11px] leading-relaxed text-ink-3">
                  填写实际到账净额后，将显示实际比例、与预计的差额，并在有差异时提醒。
                </p>
              )}

              {status === 'paid' && preview.diff !== null && preview.diff !== 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-warning-line bg-warning-soft px-2.5 py-2 text-[11px] leading-relaxed text-warning"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    实际到账与按 {formatSplitRate(preview.resolved.bps)} 预计的{' '}
                    {formatMoney(preview.expectedNet)} 相差 {formatSignedMoney(preview.diff)}
                    （实际比例 {formatSplitRate(preview.actualRatio ?? 0)}）。将以实际到账净额计入「已落袋」，不会重复套用分成。
                  </span>
                </div>
              )}

              {status === 'pending' && (
                <p className="text-[11px] leading-relaxed text-ink-3">
                  待处理出金按申请毛额 {formatMoney(gross)} 计入「待处理出金」，不计入已落袋；到账后请改为「已到账」并填写实际到账净额。
                </p>
              )}
              {status === 'cancelled' && (
                <p className="text-[11px] leading-relaxed text-ink-3">
                  已取消的出金不计入「已落袋」或「待处理出金」。
                </p>
              )}
            </>
          )}
        </div>

        <Input
          label="备注（可选）"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="例如：第 1 次出金、机构代扣手续费…"
          maxLength={200}
          disabled={submitting}
        />
      </form>
    </Sheet>
  );
}
