import { useState, type FormEvent } from 'react';
import { AlertTriangle, Calculator, Check, Info } from 'lucide-react';
import {
  Button,
  DateInput,
  InlineError,
  MoneyInput,
  SegmentedControl,
  Select,
  Sheet,
  Textarea,
  type SegmentedOption,
} from '@/components/ui';
import { api } from '@/lib/api';
import {
  cn,
  computeAfterSplit,
  formatMoney,
  formatPercentBps,
  formatSplitRate,
  formatDateCN,
  todayISO,
} from '@/lib/format';
import { LEDGER_INVALIDATION, useApiMutation } from '@/lib/query';
import {
  PAYOUT_STATUS_LABELS,
  type AccountBasic,
  type PayoutEntry,
  type PayoutStatus,
  type SavePayoutInput,
} from '@/lib/types';
import { formatSignedMoney } from './ledger';

/** `mark-paid`: opened from a pending row's 标记到账 button (paid preselected, actual net empty). */
export type PayoutSheetIntent = 'mark-paid' | null;

export interface PayoutSheetProps {
  open: boolean;
  /** null = create a new payout; otherwise edit this entry. */
  payout: PayoutEntry | null;
  intent?: PayoutSheetIntent;
  accounts: AccountBasic[];
  defaultAccountId?: string | null;
  onClose: () => void;
  onSaved: (entry: PayoutEntry, mode: 'create' | 'edit') => void;
}

const STATUS_OPTIONS: ReadonlyArray<SegmentedOption<PayoutStatus>> = [
  { value: 'pending', label: PAYOUT_STATUS_LABELS.pending },
  { value: 'paid', label: PAYOUT_STATUS_LABELS.paid },
  { value: 'cancelled', label: PAYOUT_STATUS_LABELS.cancelled },
];

export function PayoutSheet({
  open,
  payout,
  intent = null,
  accounts,
  defaultAccountId,
  onClose,
  onSaved,
}: PayoutSheetProps) {
  const markPaidIntent = intent === 'mark-paid' && payout?.status === 'pending';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="md"
      title={payout ? '编辑出金' : '记出金'}
      description={
        payout
          ? markPaidIntent
            ? '将这笔待处理出金标记为已到账：请按银行实际到账填写净额后保存。'
            : '更新出金状态与到账信息；改为「已到账」时需按银行实际到账填写净额。'
          : '登记出金申请或已到账出金；只有「已到账」按实际到账净额计入已落袋，净额需手动填写。'
      }
    >
      <PayoutForm
        key={`${payout?.id ?? 'new'}:${markPaidIntent ? 'mark-paid' : 'edit'}`}
        payout={payout}
        markPaidIntent={markPaidIntent}
        accounts={accounts}
        defaultAccountId={defaultAccountId}
        onClose={onClose}
        onSaved={onSaved}
      />
    </Sheet>
  );
}

interface PayoutFormProps {
  payout: PayoutEntry | null;
  markPaidIntent: boolean;
  accounts: AccountBasic[];
  defaultAccountId?: string | null;
  onClose: () => void;
  onSaved: (entry: PayoutEntry, mode: 'create' | 'edit') => void;
}

interface FieldErrors {
  accountId?: string;
  requestedOn?: string;
  grossCents?: string;
  paidOn?: string;
  netCents?: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function PayoutForm({
  payout,
  markPaidIntent,
  accounts,
  defaultAccountId,
  onClose,
  onSaved,
}: PayoutFormProps) {
  const initialAccountId = (() => {
    if (payout?.accountId) return payout.accountId;
    if (defaultAccountId && accounts.some((a) => a.id === defaultAccountId)) return defaultAccountId;
    return accounts[0]?.id ?? '';
  })();

  const initialStatus: PayoutStatus = payout
    ? markPaidIntent
      ? 'paid'
      : payout.status
    : 'pending';

  const [accountId, setAccountId] = useState(initialAccountId);
  const [requestedOn, setRequestedOn] = useState(payout?.requestedOn ?? todayISO());
  const [status, setStatus] = useState<PayoutStatus>(initialStatus);
  const [grossCents, setGrossCents] = useState<number | null>(payout?.grossCents ?? null);
  const [paidOn, setPaidOn] = useState(
    payout?.paidOn ?? (initialStatus === 'paid' ? todayISO() : ''),
  );
  // Only an already-paid record keeps its saved actual net; new / pending / cancelled records start empty.
  // Entering 已到账 never prefills an estimate — actual net must match the bank.
  const [netCents, setNetCents] = useState<number | null>(
    payout && payout.status === 'paid' ? (payout.netCents ?? null) : null,
  );
  const [note, setNote] = useState(payout?.note ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const save = useApiMutation<SavePayoutInput, PayoutEntry>((input) => api.savePayout(input));
  const isEdit = Boolean(payout);
  const account = accounts.find((a) => a.id === accountId);

  const expectedNetCents =
    grossCents !== null && grossCents > 0 && account
      ? computeAfterSplit(grossCents, account.currentSplitBps)
      : null;
  const netOverGross = netCents !== null && grossCents !== null && netCents > grossCents;
  const netMissing =
    status === 'paid' &&
    (netCents === null || !Number.isInteger(netCents) || netCents < 0 || netOverGross);
  const showComparison = status === 'paid' && netCents !== null && netCents >= 0 && !netOverGross;
  const diffCents =
    showComparison && expectedNetCents !== null ? (netCents as number) - expectedNetCents : null;
  const actualRatioBps =
    showComparison && grossCents !== null && grossCents > 0
      ? Math.round(((netCents as number) / grossCents) * 10000)
      : null;
  const hasVariance = diffCents !== null && Math.abs(diffCents) > 1;
  const saveDisabled = netMissing;

  const clearError = (key: keyof FieldErrors) => {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
    if (submitError) setSubmitError(null);
  };

  const handleStatusChange = (next: PayoutStatus) => {
    if (next === status) return;
    setStatus(next);
    setErrors((prev) => ({ ...prev, paidOn: undefined, netCents: undefined }));
    if (submitError) setSubmitError(null);
    if (next === 'paid') {
      if (!paidOn) setPaidOn(todayISO());
      // Actual net always starts empty when entering 已到账; fill it from the bank (or the explicit estimate button).
      setNetCents(null);
    }
  };

  const handleFillFromEstimate = () => {
    if (expectedNetCents === null) return;
    setNetCents(expectedNetCents);
    clearError('netCents');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: FieldErrors = {};
    if (!accountId || !accounts.some((a) => a.id === accountId)) next.accountId = '请选择出金账号';
    if (!requestedOn || !ISO_DATE_RE.test(requestedOn)) next.requestedOn = '请选择申请日期';
    if (grossCents === null) next.grossCents = '请输入大于 0 的申请金额';
    else if (!Number.isInteger(grossCents) || grossCents <= 0) next.grossCents = '申请金额必须大于 0';

    if (status === 'paid') {
      if (!paidOn || !ISO_DATE_RE.test(paidOn)) next.paidOn = '请选择到账日期';
      if (netCents === null) next.netCents = '请按银行实际到账填写实际到账净额';
      else if (!Number.isInteger(netCents) || netCents < 0) next.netCents = '实际到账金额不能为负数';
      else if (grossCents !== null && netCents > grossCents) next.netCents = '实际到账金额不能高于申请金额';
    }

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const input: SavePayoutInput = {
      id: payout?.id ?? null,
      accountId,
      requestedOn,
      status,
      grossCents: grossCents as number,
      paidOn: status === 'paid' ? paidOn : null,
      netCents: status === 'paid' ? netCents : null,
      note: note.trim(),
    };

    setSubmitError(null);
    const saved = await save.mutate(input, {
      invalidate: LEDGER_INVALIDATION,
      onError: (message) => setSubmitError(message),
    });
    if (saved) onSaved(saved, isEdit ? 'edit' : 'create');
  };

  return (
    <form id="payout-form" noValidate onSubmit={handleSubmit} className="flex min-h-full flex-col">
      <div className="flex-1 space-y-4">
        {submitError && <InlineError compact message={submitError} />}

        <Select
          label="出金账号"
          required
          value={accountId}
          onValueChange={(value) => {
            setAccountId(value);
            clearError('accountId');
          }}
          placeholder="请选择账号"
          options={accounts.map((item) => ({
            value: item.id,
            label: `${item.name} · ${item.firmName}`,
          }))}
          disabled={accounts.length === 0}
          hint={
            account
              ? `当前分成 ${formatSplitRate(account.currentSplitBps)}（${account.accountTypeName ?? '无账号类型'}）`
              : undefined
          }
          error={errors.accountId}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <DateInput
            label="申请日期"
            required
            value={requestedOn}
            onValueChange={(value) => {
              setRequestedOn(value);
              clearError('requestedOn');
            }}
            error={errors.requestedOn}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium tracking-wide text-ink-2 select-none">
              状态
            </span>
            <SegmentedControl<PayoutStatus>
              value={status}
              onChange={handleStatusChange}
              options={STATUS_OPTIONS}
              fullWidth
              ariaLabel="出金状态"
            />
            <p className="text-xs leading-snug text-ink-3">
              {status === 'pending'
                ? '按申请金额计入在途出金。'
                : status === 'paid'
                  ? '按实际到账净额计入已落袋。'
                  : '不计入任何统计，仅保留记录。'}
            </p>
          </div>
        </div>

        <MoneyInput
          label="申请金额"
          required
          value={grossCents}
          onChange={(value) => {
            setGrossCents(value);
            clearError('grossCents');
            if (value === null) clearError('netCents');
          }}
          allowZero={false}
          placeholder="0.00"
          hint="机构批准的出金总额（分成前）。"
          error={errors.grossCents}
        />

        {status === 'paid' && (
          <div className="grid gap-4 rounded-lg border border-line bg-surface-2/35 p-4 sm:grid-cols-2">
            <DateInput
              label="到账日期"
              required
              value={paidOn}
              onValueChange={(value) => {
                setPaidOn(value);
                clearError('paidOn');
              }}
              error={errors.paidOn}
            />
            <div className="flex flex-col gap-2">
              <MoneyInput
                label="实际到账（净额）"
                required
                value={netCents}
                onChange={(value) => {
                  setNetCents(value);
                  clearError('netCents');
                }}
                allowZero
                placeholder="0.00"
                hint="按银行实际到账填写，不是估算值。"
                error={
                  errors.netCents ??
                  (netOverGross ? '实际到账金额不能高于申请金额' : undefined)
                }
              />
              {expectedNetCents !== null && (
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  className="self-start"
                  icon={<Calculator className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={handleFillFromEstimate}
                >
                  按估算填入 {formatMoney(expectedNetCents)}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Live estimate preview */}
        <div className="rounded-lg border border-line bg-surface-1 px-4 py-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="micro-label">预计到账 · 按当前分成估算</div>
              <div className="mt-1 text-xs leading-relaxed text-ink-3">
                {account
                  ? `当前分成 ${formatSplitRate(account.currentSplitBps)} · 申请金额 × ${formatSplitRate(account.currentSplitBps)}`
                  : '选择账号后按当前分成估算'}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="font-mono text-[18px] font-medium tabular-nums text-ink">
                {expectedNetCents === null ? '—' : formatMoney(expectedNetCents)}
              </div>
              {status === 'paid' && showComparison && actualRatioBps !== null && (
                <div className="mt-0.5 text-[11px] text-ink-3">
                  实际比例{' '}
                  <span className="font-mono tabular-nums text-ink-2">
                    {formatPercentBps(actualRatioBps, 2)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {status === 'paid' && showComparison && (
            <>
              <div className="my-3 h-px bg-line-subtle" aria-hidden="true" />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-ink-3">实际到账与估算差异</span>
                {hasVariance && diffCents !== null ? (
                  <span className="inline-flex items-center gap-1.5 font-mono font-medium tabular-nums text-warning">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatSignedMoney(diffCents)}
                    <span className="font-sans font-normal text-ink-3">
                      （{diffCents > 0 ? '高于' : '低于'}估算）
                    </span>
                  </span>
                ) : (
                  <span className="font-medium text-profit">与按当前分成估算一致</span>
                )}
              </div>
            </>
          )}

          <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-ink-3">
            <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {status === 'paid'
                ? `账本会按到账日 ${paidOn ? formatDateCN(paidOn, { year: false }) : '（到账日）'} 生效的比例记录「预计到账」，精确值以保存后的账本为准；上表仅按当前分成估算。`
                : `账本会按申请日 ${requestedOn ? formatDateCN(requestedOn, { year: false }) : '（申请日）'} 生效的比例记录「预计到账」；上表仅按当前分成估算，精确值以保存后的账本为准。`}
            </span>
          </p>
        </div>

        {status !== 'paid' && (
          <p
            className={cn(
              'rounded-md border px-3.5 py-2.5 text-xs leading-relaxed',
              status === 'pending'
                ? 'border-warning-line/60 bg-warning-soft/35 text-ink-2'
                : 'border-line bg-surface-2/35 text-ink-3',
            )}
          >
            {status === 'pending'
              ? '待处理仅按申请金额计入在途出金；到账后改为「已到账」并按银行实际到账填写净额。'
              : '已取消的出金不计入任何统计，仅保留记录以便追溯。'}
          </p>
        )}

        <Textarea
          label="备注（可选）"
          rows={2}
          value={note}
          onValueChange={setNote}
          maxLength={200}
          placeholder="例如：12 月首次出金、扣除通道手续费等"
          hint={`${note.length}/200`}
        />

        {isEdit && payout && (
          <p className="flex items-start gap-1.5 text-[11.5px] leading-relaxed text-ink-3">
            <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              原记录：{payout.accountName} · 申请 {formatMoney(payout.grossCents)} ·{' '}
              {PAYOUT_STATUS_LABELS[payout.status]}
              {payout.status === 'paid' && payout.netCents !== null
                ? ` · 实际到账 ${formatMoney(payout.netCents)}`
                : ''}
            </span>
          </p>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
        {saveDisabled && (
          <span className="mr-auto text-[11.5px] leading-snug text-warning">
            按银行实际到账填写净额后才能保存
          </span>
        )}
        <Button variant="ghost" onClick={onClose} disabled={save.loading}>
          取消
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={save.loading}
          disabled={saveDisabled}
          icon={<Check className="h-4 w-4" />}
        >
          {isEdit ? '保存修改' : '保存出金'}
        </Button>
      </div>
    </form>
  );
}
