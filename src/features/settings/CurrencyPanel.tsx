import { useEffect, useState, type KeyboardEvent } from 'react';
import { ArrowRight, Check, Coins, Info, Undo2 } from 'lucide-react';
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
  parseCnyRateInput,
  setDisplayCurrency,
  useDisplayCurrency,
  type DisplayCurrencyCode,
} from '@/lib/currency';
import { cn, formatMoney } from '@/lib/format';

const CURRENCY_OPTIONS: ReadonlyArray<{ value: DisplayCurrencyCode; label: string }> = [
  { value: 'USD', label: `USD（${CURRENCY_META.USD.symbol} ${CURRENCY_META.USD.label}）` },
  { value: 'CNY', label: `CNY（${CURRENCY_META.CNY.symbol} ${CURRENCY_META.CNY.label}）` },
];

/** 1 USD = 1,000.00 USD in cents → CNY display example base. */
const SAMPLE_USD_CENTS = 100_000;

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

/**
 * 显示货币 panel: USD ⇄ CNY display toggle plus the CNY reference rate editor.
 * Nothing here touches ledger data — only the localStorage display preference.
 */
export function CurrencyPanel() {
  const currency = useDisplayCurrency();
  const toast = useToast();

  const appliedInput = cnyRateToInput(currency.cnyRateX10000);
  const [draft, setDraft] = useState(appliedInput);
  const [rateError, setRateError] = useState<string | null>(null);

  // Keep the editor in sync when the applied rate changes (apply / restore default / external change).
  useEffect(() => {
    setDraft(cnyRateToInput(currency.cnyRateX10000));
    setRateError(null);
  }, [currency.cnyRateX10000]);

  const parsedDraft = parseCnyRateInput(draft);
  const dirty = draft.trim() !== appliedInput;
  const previewRate = parsedDraft.ok ? parsedDraft.rateX10000 : currency.cnyRateX10000;
  const previewUsesDraft = parsedDraft.ok && parsedDraft.rateX10000 !== currency.cnyRateX10000;
  const isDefaultRate = currency.cnyRateX10000 === DEFAULT_CNY_RATE_X10000 && !dirty && !rateError;

  const handleCurrencyChange = (code: DisplayCurrencyCode) => {
    setDisplayCurrency({ code });
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (rateError) setRateError(null);
  };

  const applyRate = () => {
    const parsed = parseCnyRateInput(draft);
    if (!parsed.ok) {
      setRateError(parsed.error);
      return;
    }
    const nextInput = cnyRateToInput(parsed.rateX10000);
    setDraft(nextInput);
    setRateError(null);
    updateRate(parsed.rateX10000);
  };

  const updateRate = (rateX10000: number) => {
    const unchanged = rateX10000 === currency.cnyRateX10000;
    setDisplayCurrency({ cnyRateX10000: rateX10000 });
    const rateLabel = formatCnyRate(rateX10000);
    toast.success('汇率已应用', {
      description: unchanged
        ? `当前已按 1 USD = ${rateLabel} CNY 折算。`
        : currency.code === 'CNY'
          ? `1 USD = ${rateLabel} CNY，页面金额已按新汇率折算。`
          : `1 USD = ${rateLabel} CNY，切换到 CNY 后将按此汇率折算。`,
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyRate();
    }
  };

  const handleRestoreDefault = () => {
    setRateError(null);
    setDraft(cnyRateToInput(DEFAULT_CNY_RATE_X10000));
    setDisplayCurrency({ cnyRateX10000: DEFAULT_CNY_RATE_X10000 });
    toast.success('已恢复默认汇率', {
      description: `1 USD = ${formatCnyRate(DEFAULT_CNY_RATE_X10000)} CNY`,
    });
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
      <div className="grid gap-5 lg:grid-cols-[1.05fr_1fr] lg:items-start">
        {/* Left: toggle, explanation, live preview */}
        <div className="min-w-0 space-y-3.5">
          <div>
            <div className="text-xs font-medium tracking-wide text-ink-2">显示货币</div>
            <div className="mt-1.5 max-w-[320px]">
              <SegmentedControl<DisplayCurrencyCode>
                value={currency.code}
                onChange={handleCurrencyChange}
                options={CURRENCY_OPTIONS}
                ariaLabel="显示货币"
                fullWidth
              />
            </div>
          </div>

          <p className="text-[12.5px] leading-relaxed text-ink-2">
            账本与所有录入 / 导入始终以 <span className="font-mono text-ink">USD</span>{' '}
            记账；显示货币开关只改变金额的展示单位，不修改任何历史数据。CNY 使用参考汇率折算（逐项按四舍五入到分）。
          </p>

          <ul className="space-y-1.5 rounded-md border border-line-subtle bg-surface-2/35 px-3.5 py-3 text-xs leading-relaxed text-ink-3">
            <li className="flex gap-2">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-profit" aria-hidden="true" />
              <span>录入、编辑、导入与保存的数据保持 USD 分值不变，切换只影响展示。</span>
            </li>
            <li className="flex gap-2">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-profit" aria-hidden="true" />
              <span>CNY 金额 = USD 金额 × 参考汇率，逐项四舍五入到分。</span>
            </li>
            <li className="flex gap-2">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
              <span>顶部栏可随时切换 USD / CNY，无需回到设置页。</span>
            </li>
          </ul>

          <div
            className="rounded-md border border-line bg-surface-2/35 px-3.5 py-3"
            data-testid="currency-preview"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="micro-label">实时预览</span>
              <span className="inline-flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-ink-3">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                <span>
                  当前显示货币{' '}
                  <span className="font-mono font-medium text-ink-2">{currency.code}</span>
                </span>
                <span className="text-ink-4" aria-hidden="true">
                  ·
                </span>
                <span>
                  1 USD ={' '}
                  <span className="font-mono tabular-nums text-ink-2">
                    {formatCnyRate(currency.cnyRateX10000)}
                  </span>{' '}
                  CNY
                </span>
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="text-xs text-ink-3">示例：</span>
              <span className="font-mono text-[19px] leading-none font-medium tabular-nums text-ink">
                $1,000.00
              </span>
              <ArrowRight className="h-4 w-4 text-ink-4" aria-hidden="true" />
              <span
                className="font-mono text-[19px] leading-none font-medium tabular-nums text-accent"
                data-testid="cny-rate-preview"
              >
                {formatCnyAtRate(SAMPLE_USD_CENTS, previewRate)}
              </span>
            </div>

            <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">
              {previewUsesDraft
                ? `预览按输入中的汇率 ${formatCnyRate(previewRate)} 折算，点击「应用汇率」后生效。`
                : `按已应用汇率 ${formatCnyRate(currency.cnyRateX10000)} 折算，逐项四舍五入到分。`}
            </p>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line-subtle pt-2.5 text-[11.5px]">
              <span className="text-ink-3">当前显示效果（随顶部栏切换）</span>
              <span className="font-mono tabular-nums text-ink-2">
                {formatMoney(123_456)}
                <span className="px-1.5 text-ink-4" aria-hidden="true">
                  ·
                </span>
                {formatMoney(-56_000)}
                <span className="px-1.5 text-ink-4" aria-hidden="true">
                  ·
                </span>
                {formatMoney(186_525)}
              </span>
            </div>
          </div>
        </div>

        {/* Right: CNY reference rate editor */}
        <div className="min-w-0 space-y-3 rounded-lg border border-line bg-surface-2/25 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="micro-label">CNY 参考汇率</div>
            <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-3">
              当前生效
              <span className="font-mono font-medium tabular-nums text-ink-2">
                1 USD = {formatCnyRate(currency.cnyRateX10000)} CNY
              </span>
            </span>
          </div>

          <Field
            label="参考汇率"
            htmlFor="cny-rate-input"
            error={rateError ?? undefined}
            hint="1 USD 可兑换的人民币金额，范围 0.5 ~ 20，最多 4 位小数；仅用于 CNY 展示折算。"
            extra={<span className="text-[11px] text-ink-4">默认 7.2</span>}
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
                  placeholder="7.2"
                  autoComplete="off"
                  aria-invalid={rateError ? true : undefined}
                />
              </div>
              <span className="shrink-0 font-mono text-xs whitespace-nowrap text-ink-2 select-none">
                CNY
              </span>
            </div>
          </Field>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <Button
              variant="secondary"
              size="sm"
              icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={applyRate}
            >
              应用汇率
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
              disabled={isDefaultRate}
              onClick={handleRestoreDefault}
            >
              恢复默认 7.2
            </Button>
            <span
              aria-live="polite"
              className={cn(
                'ml-auto inline-flex items-center gap-1.5 text-[11.5px]',
                dirty
                  ? parsedDraft.ok
                    ? 'text-warning'
                    : 'text-loss'
                  : 'text-ink-4',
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
            按 Enter 也可应用汇率。汇率保存在本机，仅用于展示折算，不会写入账本或改动任何历史记录；未应用的输入不会保留。当前显示
            USD 时修改汇率同样会保存，切换到 CNY 后立即按新汇率折算。
          </p>
        </div>
      </div>
    </Panel>
  );
}
