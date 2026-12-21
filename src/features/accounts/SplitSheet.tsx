import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  DateInput,
  InlineError,
  PercentInput,
  Sheet,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { SPLIT_SOURCE_LABELS, type AccountDetail } from '@/lib/types';
import {
  cn,
  computeAfterSplit,
  formatDateDot,
  formatSplitRate,
  parsePercentToBps,
  todayISO,
} from '@/lib/format';
import { LEDGER_INVALIDATION, invalidateQueries } from '@/lib/query';
import {
  errMessage,
  formatSignedMoney,
  isISODate,
  pnlTextClass,
  resolveSplitForDate,
  sortSplitRates,
} from './utils';

export interface SplitSheetProps {
  open: boolean;
  onClose: () => void;
  detail: AccountDetail;
}

export function SplitSheet({ open, onClose, detail }: SplitSheetProps) {
  const toast = useToast();
  const formId = useId();
  const percentRef = useRef<HTMLInputElement | null>(null);
  const { account, splitRates } = detail;

  const [effectiveFrom, setEffectiveFrom] = useState(todayISO());
  const [percentBps, setPercentBps] = useState<number | null>(account.currentSplitBps);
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

  const history = useMemo(
    () =>
      [...sortSplitRates(splitRates)]
        .reverse(),
    [splitRates],
  );

  const currentId = useMemo(() => {
    const asc = sortSplitRates(splitRates);
    return asc.length > 0 ? asc[asc.length - 1].id : null;
  }, [splitRates]);

  const preview = useMemo(() => {
    const date = isISODate(effectiveFrom) ? effectiveFrom : todayISO();
    const previous = resolveSplitForDate(
      splitRates,
      date,
      account.currentSplitBps,
      account.currentSplitSource,
    );
    const overridesExisting = splitRates.some((r) => r.effectiveFrom === date);
    const bps = percentBps;
    return {
      date,
      previous,
      overridesExisting,
      bps,
      plusExample: bps !== null ? computeAfterSplit(100_000, bps) : null,
      minusExample: bps !== null ? computeAfterSplit(-100_000, bps) : null,
      isNoop:
        bps !== null &&
        overridesExisting &&
        previous.effectiveFrom === date &&
        previous.bps === bps &&
        previous.source === 'account_override',
    };
  }, [effectiveFrom, percentBps, splitRates, account]);

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const nextErrors: Record<string, string> = {};
    if (!isISODate(effectiveFrom)) nextErrors.effectiveFrom = '请选择生效日期';
    const raw = percentRef.current?.value.trim() ?? '';
    let bps: number | null = percentBps;
    if (!raw) {
      nextErrors.percent = '请输入分成比例（0 ~ 100%）';
      bps = null;
    } else {
      const parsed = parsePercentToBps(raw);
      if (parsed === null) {
        nextErrors.percent = '请输入 0 ~ 100 之间的比例（最多两位小数）';
        bps = null;
      } else {
        bps = parsed;
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || bps === null) return;

    setSubmitting(true);
    try {
      await api.setAccountSplit({
        accountId: account.id,
        effectiveFrom,
        splitBps: bps,
      });
      invalidateQueries(LEDGER_INVALIDATION);
      toast.success(`分成比例已设为 ${formatSplitRate(bps)}`, {
        description: `自 ${effectiveFrom} 起生效 · 来源：${SPLIT_SOURCE_LABELS.account_override}`,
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
      title="调整分成比例"
      description={`${account.name} · 当前 ${formatSplitRate(account.currentSplitBps)}（${SPLIT_SOURCE_LABELS[account.currentSplitSource]}）`}
      width="lg"
      footer={
        <>
          <Button variant="ghost" onClick={safeClose} disabled={submitting}>
            取消
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            保存分成
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && <InlineError compact title="保存失败" message={submitError} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DateInput
            label="生效日期"
            required
            value={effectiveFrom}
            onChange={(e) => {
              setEffectiveFrom(e.target.value);
              clearError('effectiveFrom');
            }}
            error={errors.effectiveFrom}
            hint="该日期及之后的交易日按新比例计算，历史日期不受影响。"
            disabled={submitting}
          />
          <PercentInput
            ref={percentRef}
            label="交易员分成比例"
            required
            value={percentBps}
            onChange={(bps) => {
              setPercentBps(bps);
              clearError('percent');
            }}
            presets={[8000, 9000, 10000]}
            error={errors.percent}
            hint="写入分成历史时固定为「单账号自定义」来源。"
            disabled={submitting}
          />
        </div>

        {/* Live effect preview */}
        <div className="space-y-2 rounded-lg border border-line bg-surface-2/50 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="micro-label">调整预览</div>
            {preview.bps !== null && (
              <Badge size="sm" tone="accent" mono>
                {formatSplitRate(preview.bps)}
              </Badge>
            )}
          </div>

          {preview.bps === null ? (
            <p className="text-xs leading-relaxed text-ink-3">
              输入分成比例后，将显示生效范围与示例计算。
            </p>
          ) : (
            <>
              <p className="text-xs leading-relaxed text-ink-2">
                自 <span className="font-mono text-ink">{preview.date}</span> 起，该账号每个交易日的分成前盈亏（含亏损日）按{' '}
                <span className="font-mono font-medium text-accent">{formatSplitRate(preview.bps)}</span> 计算分成；
                {preview.overridesExisting ? (
                  <>
                    {' '}将覆盖该日期已有的{' '}
                    <span className="font-mono text-ink-2">{formatSplitRate(preview.previous.bps)}</span>
                    （{SPLIT_SOURCE_LABELS[preview.previous.source]}）记录。
                  </>
                ) : (
                  <>
                    {' '}此前生效比例为{' '}
                    <span className="font-mono text-ink-2">{formatSplitRate(preview.previous.bps)}</span>
                    （{SPLIT_SOURCE_LABELS[preview.previous.source]}），该日期之前的交易日沿用各自生效比例。
                  </>
                )}
              </p>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-md border border-line bg-surface-1 px-3 py-2">
                  <div className="text-[11px] text-ink-3">示例：当日分成前 +$1,000.00</div>
                  <div className={cn('mt-0.5 font-mono text-sm font-medium tabular-nums', pnlTextClass(preview.plusExample ?? 0))}>
                    分成后 {formatSignedMoney(preview.plusExample ?? 0)}
                  </div>
                </div>
                <div className="rounded-md border border-line bg-surface-1 px-3 py-2">
                  <div className="text-[11px] text-ink-3">示例：亏损日 −$1,000.00</div>
                  <div className={cn('mt-0.5 font-mono text-sm font-medium tabular-nums', pnlTextClass(preview.minusExample ?? 0))}>
                    分成后 {formatSignedMoney(preview.minusExample ?? 0)}
                  </div>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-ink-3">
                亏损日同样按比例缩放；成本 100% 由交易员承担，不参与分成。修改只影响 {preview.date} 及之后的交易日，历史收益与已记录出金不会重算。
                {preview.isNoop && ' 当前输入与该日期已有记录相同，保存不会产生变化。'}
              </p>
            </>
          )}
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-[13px] font-medium text-ink">分成历史</div>
            <span className="text-xs text-ink-3">{history.length > 0 ? `共 ${history.length} 条生效记录` : '暂无自定义记录'}</span>
          </div>
          {history.length === 0 ? (
            <div className="rounded-md border border-dashed border-line-strong px-3 py-4 text-center text-xs text-ink-3">
              该账号尚未记录分成行，当前使用 {formatSplitRate(account.currentSplitBps)}（{SPLIT_SOURCE_LABELS[account.currentSplitSource]}）。
            </div>
          ) : (
            <div className="overflow-hidden rounded-md border border-line">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-2/60 text-[11px] text-ink-3">
                    <th scope="col" className="px-3 py-2 text-left font-medium">生效日期</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">分成比例</th>
                    <th scope="col" className="px-3 py-2 text-left font-medium">来源</th>
                    <th scope="col" className="px-3 py-2 text-left font-medium">标记</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((row) => {
                    const isCurrent = row.id === currentId;
                    return (
                      <tr
                        key={row.id}
                        className={cn(
                          'border-b border-line-subtle last:border-0',
                          isCurrent && 'bg-accent-soft/40',
                        )}
                      >
                        <td className="px-3 py-2 font-mono tabular-nums text-ink-2">{formatDateDot(row.effectiveFrom)}</td>
                        <td className={cn('px-3 py-2 text-right font-mono font-medium tabular-nums', isCurrent ? 'text-accent' : 'text-ink')}>
                          {formatSplitRate(row.splitBps)}
                        </td>
                        <td className="px-3 py-2 text-ink-2">{SPLIT_SOURCE_LABELS[row.source]}</td>
                        <td className="px-3 py-2">
                          {isCurrent ? <Badge size="sm" tone="accent" dot>当前</Badge> : <span className="text-ink-3">历史</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </form>
    </Sheet>
  );
}
