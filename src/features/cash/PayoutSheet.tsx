import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Info } from 'lucide-react';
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

export interface PayoutSheetProps {
  open: boolean;
  /** null = create a new payout; otherwise edit this entry. */
  payout: PayoutEntry | null;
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
  accounts,
  defaultAccountId,
  onClose,
  onSaved,
}: PayoutSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="md"
      title={payout ? '编辑出金' : '记出金'}
      description={
        payout
          ? '更新出金状态与到账金额；待处理改为已到账时会立即计入实际到账与已落袋净收益。'
          : '登记出金申请或已到账出金；只有「已到账」按实际到账金额计入已落袋收益。'
      }
    >
      <PayoutForm
        key={payout?.id ?? 'new'}
        payout={payout}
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

function PayoutForm({ payout, accounts, defaultAccountId, onClose, onSaved }: PayoutFormProps) {
  const initialAccountId = (() => {
    if (payout?.accountId) return payout.accountId;
    if (defaultAccountId && accounts.some((a) => a.id === defaultAccountId)) return defaultAccountId;
    return accounts[0]?.id ?? '';
  })();

  const [accountId, setAccountId] = useState(initialAccountId);
  const [requestedOn, setRequestedOn] = useState(payout?.requestedOn ?? todayISO());
  const [status, setStatus] = useState<PayoutStatus>(payout?.status ?? 'pending');
  const [grossCents, setGrossCents] = useState<number | null>(payout?.grossCents ?? null);
  const [paidOn, setPaidOn] = useState(payout?.paidOn ?? '');
  const [netCents, setNetCents] = useState<number | null>(payout?.netCents ?? null);
  // When editing a paid payout the actual net is authoritative; otherwise it follows the estimate until edited.
  const [netTouched, setNetTouched] = useState(payout ? payout.status === 'paid' : false);
  const [note, setNote] = useState(payout?.note ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const save = useApiMutation<SavePayoutInput, PayoutEntry>((input) => api.savePayout(input));
  const isEdit = Boolean(payout);
  const account = accounts.find((a) => a.id === accountId);

  // While status is paid and the user has not typed an actual net, keep it aligned with the live estimate.
  useEffect(() => {
    if (status !== 'paid' || netTouched) return;
    if (grossCents === null || grossCents <= 0 || !account) return;
    setNetCents(computeAfterSplit(grossCents, account.currentSplitBps));
  }, [status, netTouched, grossCents, account]);

  const expectedNetCents =
    grossCents !== null && grossCents > 0 && account
      ? computeAfterSplit(grossCents, account.currentSplitBps)
      : null;
  const diffCents =
    status === 'paid' && netCents !== null && expectedNetCents !== null ? netCents - expectedNetCents : null;
  const actualRatioBps =
    status === 'paid' && netCents !== null && grossCents !== null && grossCents > 0
      ? Math.round((netCents / grossCents) * 10000)
      : null;
  const netOverGross = netCents !== null && grossCents !== null && netCents > grossCents;
  const hasVariance = diffCents !== null && Math.abs(diffCents) > 1;

  const clearError = (key: keyof FieldErrors) => {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
    if (submitError) setSubmitError(null);
  };

  const handleStatusChange = (next: PayoutStatus) => {
    setStatus(next);
    setErrors((prev) => ({ ...prev, paidOn: undefined, netCents: undefined }));
    if (submitError) setSubmitError(null);
    if (next === 'paid' && !paidOn) setPaidOn(todayISO());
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
      if (netCents === null) next.netCents = '请输入实际到账金额';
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
                  ? '按实际到账金额计入已落袋。'
                  : '不计入任何统计，仅保留记录。'}
            </p>
          </div>
        </div>

        <MoneyInput
          label="申请金额（提出金额）"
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
            <MoneyInput
              label="实际到账（净额）"
              required
              value={netCents}
              onChange={(value) => {
                setNetTouched(true);
                setNetCents(value);
                clearError('netCents');
              }}
              allowZero
              placeholder="0.00"
              hint={
                <span className="inline-flex flex-wrap items-center gap-x-1.5">
                  <span>实际收到的净额。</span>
                  {expectedNetCents !== null && (
                    <button
                      type="button"
                      onClick={() => setNetTouched(false)}
                      className="cursor-pointer font-medium text-accent underline decoration-accent/40 underline-offset-2 transition-terminal hover:text-accent-hover"
                    >
                      按估算填入 {formatMoney(expectedNetCents)}
                    </button>
                  )}
                </span>
              }
              error={
                errors.netCents ??
                (netOverGross ? '实际到账金额不能高于申请金额' : undefined)
              }
            />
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
              {status === 'paid' && grossCents !== null && grossCents > 0 && (
                <div className="mt-0.5 text-[11px] text-ink-3">
                  {actualRatioBps !== null ? `实际比例 ${formatPercentBps(actualRatioBps, 2)}` : '实际比例 —'}
                </div>
              )}
            </div>
          </div>

          {status === 'paid' && (
            <>
              <div className="my-3 h-px bg-line-subtle" aria-hidden="true" />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-ink-3">实际到账与估算差异</span>
                {diffCents === null ? (
                  <span className="text-ink-3">填写实际到账后显示</span>
                ) : hasVariance ? (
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
                ? `账本会按到账日 ${paidOn ? formatDateCN(paidOn, { year: false }) : '（到账日）'} 生效的分成比例记录「预计到账」，上表仅按账号当前分成估算，精确值以保存后的账本为准。`
                : `账本会按申请日 ${requestedOn ? formatDateCN(requestedOn, { year: false }) : '（申请日）'} 生效的分成比例记录「预计到账」，上表仅按账号当前分成估算，精确值以保存后的账本为准。`}
            </span>
          </p>
        </div>

        {status !== 'paid' && (
          <p
            className={cn(
              'rounded-md border px-3.5 py-2.5 text-xs leading-relaxed',
              status === 'pending'
                ? 'border-warning-line/60 bg-warning-soft/40 text-ink-2'
                : 'border-line bg-surface-2/35 text-ink-3',
            )}
          >
            {status === 'pending'
              ? '待处理出金暂不计入「实际到账出金」与「已落袋净收益」，仅按申请金额计入「在途出金」。到账后编辑本记录改为「已到账」并填写实际到账金额即可。'
              : '已取消的出金不计入实际到账、在途出金或已落袋净收益，仅保留记录以便追溯。'}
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
        <Button variant="ghost" onClick={onClose} disabled={save.loading}>
          取消
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={save.loading}
          icon={<Check className="h-4 w-4" />}
        >
          {isEdit ? '保存修改' : '保存出金'}
        </Button>
      </div>
    </form>
  );
}
