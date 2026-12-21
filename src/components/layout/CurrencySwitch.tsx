import { useId } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { cn } from '../../lib/format';
import {
  CURRENCY_META,
  DISPLAY_CURRENCY_ORDER,
  formatCnyRate,
  setDisplayCurrency,
  toggleDisplayCurrency,
  useDisplayCurrency,
  type DisplayCurrencyCode,
} from '../../lib/currency';

export interface CurrencySwitchProps {
  /** Mobile drawer widths: use a 44px touch target. */
  touch?: boolean;
}

function describeCurrency(
  code: DisplayCurrencyCode,
  rateX10000: number,
  prefix = '',
): string {
  const meta = CURRENCY_META[code];
  if (code === 'CNY') {
    return `${prefix}${meta.code}（${meta.label}）· 1 USD = ${formatCnyRate(rateX10000)} CNY · 仅折算显示，账本与录入仍以 USD 记账 · 汇率可在设置中修改`;
  }
  return `${prefix}${meta.code}（${meta.label}）· 仅折算显示，账本与录入仍以 USD 记账`;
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
  const activeTitle = describeCurrency(currency.code, currency.cnyRateX10000, '当前显示货币：');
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
                  : `切换显示货币为${describeCurrency(code, currency.cnyRateX10000)}`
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
        {activeTitle}
      </span>
    </>
  );
}
