import { useEffect, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, ArrowRight, Check, Coins, RefreshCw, Undo2 } from 'lucide-react';
import {
  Badge,
  Button,
  Field,
  Input,
  Panel,
  SegmentedControl,
  useToast,
} from '@/components/ui';
import {
  CURRENCY_META,
  DEFAULT_CNY_RATE_X10000,
  cnyRateToInput,
  formatCnyRate,
  fxRateSourceLabel,
  parseCnyRateInput,
  refreshDailyFxRate,
  restoreAutoCnyRate,
  setDisplayCurrency,
  setManualCnyRate,
  useDisplayCurrency,
  type DisplayCurrencyCode,
  type FxRefreshResult,
} from '@/lib/currency';
import { cn, formatMoney } from '@/lib/format';

const CURRENCY_OPTIONS: ReadonlyArray<{ value: DisplayCurrencyCode; label: string }> = [
  { value: 'USD', label: `USD（${CURRENCY_META.USD.symbol} ${CURRENCY_META.USD.label}）` },
  { value: 'CNY', label: `CNY（${CURRENCY_META.CNY.symbol} ${CURRENCY_META.CNY.label}）` },
];

/** 1 USD = 1,000.00 USD in cents → CNY display example base. */
const SAMPLE_USD_CENTS = 100_000;

/** "2026-12-21T09:30:00.000Z" → local "2026-12-21 17:30" (null when missing/invalid). */
function formatLocalTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Convert USD cents at an explicit CNY rate (same integer rounding as lib/currency). */
function convertUsdCentsAtRate(usdCents: number, rateX10000: number): number {
  const n = BigInt(Math.trunc(usdCents)) * BigInt(Math.trunc(rateX10000));
  const negative = n < 0n;
  const abs = negative ? -n : n;
  const rounded = (abs + 5000n) / 10000n;
  return Number(negative ? -rounded : rounded);
}

function formatCnyAtRate(usdCents: number, rateX10000: number): string {
  const cnyCents = convertUsdCentsAtRate(usdCents, rateX10000);
  const negative = cnyCents < 0;
  const abs = Math.abs(cnyCents) / 100;
  const body = `¥${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs)}`;
  return negative ? `−${body}` : body;
}

function resultMeta(result: FxRefreshResult): string {
  return [result.provider, result.rateDate].filter(Boolean).join(' · ');
}

function resultToastTitle(prefix: string, result: FxRefreshResult): string {
  const meta = resultMeta(result);
  return `${prefix} 1 USD = ${formatCnyRate(result.rateX10000)} CNY${meta ? `（${meta}）` : ''}`;
}

/**
 * 显示货币 panel: always ordered 币种 → 汇率 → 预览 on every width.
 * Currency preference, daily auto FX rate, manual override and live preview —
 * nothing here touches ledger data (only the local display preference).
 */
export function CurrencyPanel() {
  const currency = useDisplayCurrency();
  const toast = useToast();

  const appliedInput = cnyRateToInput(currency.cnyRateX10000);
  const [draft, setDraft] = useState(appliedInput);
  const [draftDirty, setDraftDirty] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'refresh' | 'restore' | null>(null);

  // Follow the applied rate whenever the user is not editing the field.
  // A manual draft (or a pending validation error) is never overwritten by a refresh.
  useEffect(() => {
    if (!draftDirty) setDraft(appliedInput);
  }, [appliedInput, draftDirty]);

  const parsedDraft = parseCnyRateInput(draft);
  const dirty = draft.trim() !== appliedInput;
  const previewRate = parsedDraft.ok ? parsedDraft.rateX10000 : currency.cnyRateX10000;
  const previewUsesDraft = parsedDraft.ok && parsedDraft.rateX10000 !== currency.cnyRateX10000;

  const isManual = currency.rateMode === 'manual';
  // restoreAutoCnyRate() switches rateMode to auto before the request settles; keep the manual
  // badge + loading 恢复自动汇率 button until the restore attempt finishes.
  const manualView = isManual || busy === 'restore';
  const modeLabel = manualView ? '手动汇率 · 已暂停自动更新' : '自动更新 · 每日一次';
  const sourceLabel = fxRateSourceLabel(currency);
  const fetchedLabel = formatLocalTimestamp(currency.rateFetchedAt);
  const defaultRateLabel = formatCnyRate(DEFAULT_CNY_RATE_X10000);
  const isDefaultUnfetched = !manualView && currency.rateSource === 'default' && !currency.rateFetchedAt;

  const handleCurrencyChange = (code: DisplayCurrencyCode) => {
    setDisplayCurrency({ code });
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    setDraftDirty(value.trim() !== appliedInput);
    if (inputError) setInputError(null);
  };

  const applyRate = () => {
    if (busy) return;
    const parsed = parseCnyRateInput(draft);
    if (!parsed.ok) {
      setInputError(parsed.error);
      return;
    }
    const nextInput = cnyRateToInput(parsed.rateX10000);
    setInputError(null);
    setDraft(nextInput);
    setDraftDirty(false);
    try {
      setManualCnyRate(parsed.rateX10000);
    } catch (err) {
      setInputError(err instanceof Error ? err.message : '汇率无效');
      return;
    }
    toast.success(
      `已应用手动汇率 1 USD = ${formatCnyRate(parsed.rateX10000)} CNY，已暂停每日自动更新`,
      {
        description:
          currency.code === 'CNY'
            ? 'CNY 金额已按手动汇率折算；点击「恢复自动汇率」可重新开启自动更新。'
            : '当前显示 USD；切换到 CNY 后按手动汇率折算。',
      },
    );
  };

  const handleRefreshNow = async () => {
    if (busy) return;
    setBusy('refresh');
    try {
      const result = await refreshDailyFxRate({ force: true });
      if (result.error) {
        toast.error('未能更新自动汇率', { description: result.error });
      } else if (result.skipped) {
        if (result.reason === 'manual') {
          toast.info('已切换为手动汇率，未采用自动汇率。');
        } else {
          toast.info('自动汇率已是最新，无需重复获取。');
        }
      } else {
        toast.success(resultToastTitle('汇率已更新为', result), {
          description: result.updated ? 'CNY 金额已按新汇率折算。' : '与上次汇率一致。',
        });
      }
    } catch (err) {
      toast.error('未能更新自动汇率', {
        description: err instanceof Error ? err.message : '请稍后重试',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleRestoreAuto = async () => {
    if (busy) return;
    setBusy('restore');
    try {
      const result = await restoreAutoCnyRate();
      setInputError(null);
      setDraft(cnyRateToInput(result.rateX10000));
      setDraftDirty(false);
      if (result.error) {
        toast.error('未能恢复自动汇率', { description: result.error });
      } else if (result.skipped) {
        toast.info('自动汇率未更新', {
          description: result.reason === 'manual' ? '当前为手动汇率。' : '请稍后重试。',
        });
      } else {
        toast.success(resultToastTitle('已恢复自动汇率', result), {
          description: '每日自动更新已重新启用。',
        });
      }
    } catch (err) {
      toast.error('未能恢复自动汇率', {
        description: err instanceof Error ? err.message : '请稍后重试',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyRate();
    }
  };

  return (
    <Panel
      data-testid="currency-panel"
      title={
        <span className="inline-flex items-center gap-2">
          <Coins className="h-4 w-4 text-accent" aria-hidden="true" />
          显示货币
          <Badge tone={currency.code === 'CNY' ? 'accent' : 'neutral'} size="sm" mono>
            {currency.code}
          </Badge>
        </span>
      }
      subtitle="账本与录入始终以 USD 记账；显示货币只改变金额的展示单位，不修改历史数据。"
    >
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        {/* 1 · 币种 */}
        <div className="min-w-0 space-y-3">
          <div className="text-xs font-medium tracking-wide text-ink-2">显示货币</div>
          <div className="max-w-[320px]">
            <SegmentedControl<DisplayCurrencyCode>
              value={currency.code}
              onChange={handleCurrencyChange}
              options={CURRENCY_OPTIONS}
              ariaLabel="显示货币"
              fullWidth
            />
          </div>
          <p className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-2">
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-profit" aria-hidden="true" />
            <span>
              CNY 金额 = USD 金额 × 参考汇率，逐项四舍五入到分；录入、导入与保存的数据始终保持 USD 不变。
            </span>
          </p>
          <ul className="list-disc space-y-1 rounded-md border border-line-subtle bg-surface-2/35 py-2.5 pr-3.5 pl-7 text-[11.5px] leading-relaxed text-ink-3">
            <li>
              自动来源：ExchangeRate-API（主）→ Currency API · jsDelivr → ECB · Frankfurter（备）；免费、无 Key、无需配置。
            </li>
            <li>自动模式每个本地自然日最多获取一次；周末与节假日沿用最近交易日汇率。</li>
            <li>汇率仅用于 CNY 展示折算，不会写入或修改账本。</li>
          </ul>
        </div>

        {/* 2 · 汇率 */}
        <div className="min-w-0 space-y-3 rounded-lg border border-line bg-surface-2/25 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="micro-label">CNY 参考汇率</div>
            <span data-testid="fx-mode-badge">
              <Badge tone={manualView ? 'warning' : 'neutral'} size="sm" dot>
                {modeLabel}
              </Badge>
            </span>
          </div>

          <div className="rounded-md border border-line bg-surface-1/70 px-3.5 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-[11.5px] text-ink-3">当前生效</span>
                <span
                  className="font-mono text-[17px] leading-tight font-medium tabular-nums text-ink"
                  data-testid="fx-current-rate"
                >
                  1 USD = {formatCnyRate(currency.cnyRateX10000)} CNY
                </span>
              </div>
              <span className="text-[11.5px] text-ink-3" data-testid="fx-source-label">
                来源：<span className="text-ink-2">{sourceLabel}</span>
              </span>
            </div>
            {fetchedLabel && (
              <div className="mt-1 text-[11.5px] leading-relaxed text-ink-3">
                本地更新{' '}
                <span className="font-mono tabular-nums text-ink-2" data-testid="fx-fetched-at">
                  {fetchedLabel}
                </span>
              </div>
            )}
          </div>

          {currency.rateError ? (
            <div
              role="status"
              data-testid="fx-rate-error"
              className="flex items-start gap-2 rounded-md border border-warning-line/55 bg-warning-soft/25 px-3 py-2.5 text-[11.5px] leading-relaxed text-ink-2"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              <div className="min-w-0 space-y-0.5">
                <p>{currency.rateError}</p>
                <p className="text-ink-3">
                  {isDefaultUnfetched
                    ? `尚未成功获取，当前为默认备用汇率 ${defaultRateLabel}，可点击「立即更新」重试。`
                    : `当前沿用上次汇率 1 USD = ${formatCnyRate(currency.cnyRateX10000)} CNY，可点击「立即更新」重试。`}
                </p>
              </div>
            </div>
          ) : isDefaultUnfetched ? (
            <p
              data-testid="fx-default-hint"
              className="rounded-md border border-line bg-surface-2/35 px-3 py-2 text-[11.5px] leading-relaxed text-ink-2"
            >
              尚未成功获取，当前为默认备用汇率 {defaultRateLabel}，点击「立即更新」重试。
            </p>
          ) : null}

          {manualView && (
            <p className="text-[11.5px] leading-relaxed text-ink-3">
              当前使用手动汇率并暂停每日自动更新；点击「恢复自动汇率」将重新获取并恢复每日自动更新。
            </p>
          )}

          <Field
            label="参考汇率"
            htmlFor="cny-rate-input"
            error={inputError ?? undefined}
            hint="手动覆盖：1 USD 可兑换的人民币金额，范围 0.5 ~ 20，最多 4 位小数；应用后暂停每日自动更新。"
          >
            <div className="flex items-center gap-2">
              <span className="shrink-0 font-mono text-xs whitespace-nowrap text-ink-2 select-none">
                1 USD =
              </span>
              <div className="min-w-0 flex-1">
                <Input
                  id="cny-rate-input"
                  value={draft}
                  onValueChange={handleDraftChange}
                  onKeyDown={handleKeyDown}
                  onFocus={(event) => event.currentTarget.select()}
                  inputMode="decimal"
                  mono
                  placeholder="6.7"
                  autoComplete="off"
                  aria-invalid={inputError ? true : undefined}
                />
              </div>
              <span className="shrink-0 font-mono text-xs whitespace-nowrap text-ink-2 select-none">
                CNY
              </span>
            </div>
          </Field>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {manualView ? (
              <Button
                variant="secondary"
                size="sm"
                icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
                loading={busy === 'restore'}
                disabled={busy !== null}
                onClick={() => {
                  void handleRestoreAuto();
                }}
              >
                恢复自动汇率
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                loading={busy === 'refresh'}
                disabled={busy !== null}
                onClick={() => {
                  void handleRefreshNow();
                }}
              >
                立即更新
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
              disabled={busy !== null}
              onClick={applyRate}
            >
              应用汇率
            </Button>
            <span
              aria-live="polite"
              className={cn(
                'ml-auto inline-flex items-center gap-1.5 text-[11.5px]',
                dirty ? (parsedDraft.ok ? 'text-warning' : 'text-loss') : 'text-ink-3',
              )}
            >
              {dirty ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                  {parsedDraft.ok
                    ? `输入 ${formatCnyRate(parsedDraft.rateX10000)} 待应用`
                    : '输入有误，尚未应用'}
                </>
              ) : (
                '已应用'
              )}
            </span>
          </div>

          <p className="text-[11.5px] leading-relaxed text-ink-3">
            按 Enter 可应用手动汇率；手动输入不会覆盖已保存的账本数据。
          </p>
        </div>

        {/* 3 · 预览（整行，位于币种与汇率下方） */}
        <div
          className="min-w-0 rounded-md border border-line bg-surface-2/35 px-3.5 py-3 lg:col-span-2"
          data-testid="currency-preview"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="micro-label">示例预览</span>
            <span className="inline-flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-ink-3">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              <span>
                当前显示货币{' '}
                <span className="font-mono font-medium text-ink-2">{currency.code}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                1 USD ={' '}
                <span className="font-mono tabular-nums text-ink-2">
                  {formatCnyRate(currency.cnyRateX10000)}
                </span>{' '}
                CNY
              </span>
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="text-xs text-ink-3">示例：</span>
            <span className="font-mono text-[19px] leading-none font-medium tabular-nums text-ink">
              $1,000.00
            </span>
            <ArrowRight className="h-4 w-4 self-center text-ink-3" aria-hidden="true" />
            <span
              className="font-mono text-[19px] leading-none font-medium tabular-nums text-accent"
              data-testid="cny-rate-preview"
            >
              {formatCnyAtRate(SAMPLE_USD_CENTS, previewRate)}
            </span>
            <span className="text-[11.5px] leading-relaxed text-ink-3">
              {previewUsesDraft
                ? `按输入中的汇率 ${formatCnyRate(previewRate)} 预览，点击「应用汇率」后生效。`
                : `按已应用汇率 ${formatCnyRate(currency.cnyRateX10000)} 折算，逐项四舍五入到分。`}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line-subtle pt-2.5 text-[11.5px]">
            <span className="text-ink-3">当前显示效果</span>
            <span className="font-mono tabular-nums text-ink-2">
              {formatMoney(123_456)}
              <span className="px-1.5 text-ink-3" aria-hidden="true">
                ·
              </span>
              {formatMoney(-56_000)}
              <span className="px-1.5 text-ink-3" aria-hidden="true">
                ·
              </span>
              {formatMoney(186_525)}
            </span>
          </div>
        </div>
      </div>
    </Panel>
  );
}
