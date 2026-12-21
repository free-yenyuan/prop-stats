import { useId } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { cn } from '../../lib/format';
import {
  CURRENCY_META,
  DISPLAY_CURRENCY_ORDER,
  formatCnyRate,
  fxRateSourceLabel,
  setDisplayCurrency,
  toggleDisplayCurrency,
  useDisplayCurrency,
  type DisplayCurrencyCode,
  type DisplayCurrencyState,
} from '../../lib/currency';

export interface CurrencySwitchProps {
  /** Mobile drawer widths: use a 44px touch target. */
  touch?: boolean;
}

function describeUsd(prefix = ''): string {
  return `${prefix}USD（${CURRENCY_META.USD.label}）· 仅折算显示，账本与录入仍以 USD 记账`;
}

/**
 * CNY active description: rate + source label (manual / auto provider · date /
 * default fallback) + USD-ledger reminder, then a short auto-refresh failure note.
 * The full `rateError` text is never placed in tooltips/titles.
 */
function describeCny(
  currency: DisplayCurrencyState,
  opts: { shortError?: boolean } = {},
): string {
  const base = `1 USD = ${formatCnyRate(currency.cnyRateX10000)} CNY（${fxRateSourceLabel(currency)}）· 仅折算显示，账本与录入仍以 USD 记账`;
  const autoFailed = currency.rateMode === 'auto' && Boolean(currency.rateError);
  if (!autoFailed) return base;
  return `${base}${opts.shortError ? '· 自动更新失败' : '· 自动更新失败，沿用当前汇率'}`;
}

/**
 * Top-bar display-currency toggle (USD ⇄ CNY).
 * - ≥ sm (640px): two-option segmented pill (`$ USD` / `¥ CNY`, `aria-pressed`,
 *   group label 「显示货币」) so both currencies stay visible at 768.
 * - < sm (640px): compact single toggle showing the active symbol + code; its
 *   `aria-label` states the current currency and `title` names the switch target.
 * Switching only changes display formatting; amounts and inputs stay USD-backed.
 */
export function CurrencySwitch({ touch = false }: CurrencySwitchProps) {
  const currency = useDisplayCurrency();
  const hintId = useId();
  const activeTitle =
    currency.code === 'CNY'
      ? describeCny(currency, { shortError: true })
      : describeUsd('当前显示货币：');
  const activeDescription =
    currency.code === 'CNY' ? describeCny(currency) : describeUsd('当前显示货币：');
  const nextCode: DisplayCurrencyCode = currency.code === 'USD' ? 'CNY' : 'USD';

  return (
    <>
      {/* sm+: two-option segmented pill (visible at 768) */}
      <div
        role="group"
        aria-label="显示货币"
        aria-describedby={hintId}
        title={activeTitle}
        className="hidden shrink-0 items-center rounded-md border border-line bg-surface-1 p-0.5 sm:inline-flex"
      >
        {DISPLAY_CURRENCY_ORDER.map((code) => {
          const active = currency.code === code;
          const meta = CURRENCY_META[code];
          return (
            <button
              key={code}
              type="button"
              aria-pressed={active}
              data-currency-option={code}
              title={
                active
                  ? activeTitle
                  : code === 'CNY'
                    ? `切换显示货币为 ${CURRENCY_META.CNY.code}（${CURRENCY_META.CNY.label}）· ${describeCny(currency)}`
                    : `切换显示货币为${describeUsd()}`
              }
              onClick={() => setDisplayCurrency({ code })}
              className={cn(
                'inline-flex h-8 min-w-[46px] cursor-pointer items-center justify-center gap-1 rounded-[5px] px-2 font-mono text-[11px] font-medium tabular-nums transition-terminal select-none',
                active
                  ? 'border border-accent-line bg-accent-soft text-accent hover:bg-accent/18 active:bg-accent/25'
                  : 'border border-transparent text-ink-3 hover:bg-white/[0.045] hover:text-ink active:bg-white/[0.08]',
              )}
            >
              <span aria-hidden="true" className="text-[12px] leading-none">
                {meta.symbol}
              </span>
              <span>{code}</span>
            </button>
          );
        })}
      </div>

      {/* < sm (640px): compact single toggle reflecting the active display currency */}
      <button
        type="button"
        onClick={() => toggleDisplayCurrency()}
        aria-label={`切换显示货币，当前 ${currency.code}`}
        aria-describedby={hintId}
        title={`${activeTitle}（点击切换为 ${nextCode}）`}
        data-currency-option={currency.code}
        className={cn(
          'inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-accent-line bg-accent-soft px-2.5 font-mono text-[11px] font-medium tracking-wide text-accent tabular-nums transition-terminal select-none',
          'hover:border-accent/50 hover:bg-accent/20 hover:text-accent-hover active:bg-accent/25',
          'sm:hidden',
          touch && 'min-h-11',
        )}
      >
        <ArrowLeftRight className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span aria-hidden="true" className="text-[12px] leading-none">
          {CURRENCY_META[currency.code].symbol}
        </span>
        <span>{currency.code}</span>
      </button>

      <span id={hintId} className="sr-only">
        {activeDescription}
      </span>
    </>
  );
}
