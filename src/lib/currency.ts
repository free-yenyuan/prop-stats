/**
 * Display-currency preference (USD native / CNY converted reference).
 *
 * The ledger always stores USD cents. Switching the display currency only
 * converts formatted outputs; inputs, saves and API payloads stay in USD.
 * The preference and the reference rate live in localStorage.
 */
import { useSyncExternalStore } from 'react';

export type DisplayCurrencyCode = 'USD' | 'CNY';

export interface DisplayCurrencyState {
  code: DisplayCurrencyCode;
  /** CNY per 1 USD, scaled by 10,000 (7.2000 -> 72000). */
  cnyRateX10000: number;
}

export const CURRENCY_META: Record<
  DisplayCurrencyCode,
  { code: DisplayCurrencyCode; symbol: string; label: string; name: string }
> = {
  USD: { code: 'USD', symbol: '$', label: '美元', name: 'USD' },
  CNY: { code: 'CNY', symbol: '¥', label: '人民币', name: 'CNY' },
};

export const DISPLAY_CURRENCY_ORDER: DisplayCurrencyCode[] = ['USD', 'CNY'];
export const DEFAULT_CNY_RATE_X10000 = 72000; // 7.2000
export const MIN_CNY_RATE_X10000 = 5000; // 0.5000
export const MAX_CNY_RATE_X10000 = 200000; // 20.0000

const STORAGE_KEY = 'propstats.currency.v1';
const DEFAULT_STATE: DisplayCurrencyState = { code: 'USD', cnyRateX10000: DEFAULT_CNY_RATE_X10000 };

function sanitizeState(candidate: Partial<DisplayCurrencyState> | null | undefined): DisplayCurrencyState {
  const code: DisplayCurrencyCode =
    candidate?.code === 'CNY' || candidate?.code === 'USD' ? candidate.code : DEFAULT_STATE.code;
  const rate = candidate?.cnyRateX10000;
  const cnyRateX10000 =
    typeof rate === 'number' &&
    Number.isInteger(rate) &&
    rate >= MIN_CNY_RATE_X10000 &&
    rate <= MAX_CNY_RATE_X10000
      ? rate
      : DEFAULT_STATE.cnyRateX10000;
  return { code, cnyRateX10000 };
}

function loadState(): DisplayCurrencyState {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return sanitizeState(JSON.parse(raw) as Partial<DisplayCurrencyState>);
    }
  } catch {
    // ignore corrupt/unavailable storage
  }
  return { ...DEFAULT_STATE };
}

let state: DisplayCurrencyState = loadState();
const listeners = new Set<() => void>();

function persist(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage unavailable — keep in-memory preference
  }
}

function emit(): void {
  for (const listener of Array.from(listeners)) listener();
}

export function getDisplayCurrency(): DisplayCurrencyState {
  return state;
}

export function subscribeDisplayCurrency(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDisplayCurrency(): DisplayCurrencyState {
  return useSyncExternalStore(subscribeDisplayCurrency, getDisplayCurrency, getDisplayCurrency);
}

export function setDisplayCurrency(patch: Partial<DisplayCurrencyState>): void {
  const next = sanitizeState({ ...state, ...patch });
  if (next.code === state.code && next.cnyRateX10000 === state.cnyRateX10000) return;
  state = next;
  persist();
  emit();
}

export function toggleDisplayCurrency(): DisplayCurrencyCode {
  setDisplayCurrency({ code: state.code === 'USD' ? 'CNY' : 'USD' });
  return state.code;
}

/** Restore defaults and clear storage (used by tests). */
export function resetDisplayCurrency(): void {
  state = { ...DEFAULT_STATE };
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  emit();
}

export function currencySymbolFor(code: DisplayCurrencyCode = state.code): string {
  return CURRENCY_META[code].symbol;
}

/** Parse a CNY-per-USD rate input (up to 4 decimals, between 0.5 and 20). */
export function parseCnyRateInput(input: string): { ok: true; rateX10000: number } | { ok: false; error: string } {
  const s = input.trim().replace(/,/g, '').replace(/\s/g, '');
  if (!s) return { ok: false, error: '请输入汇率' };
  if (!/^\d+(\.\d{1,4})?$/.test(s)) return { ok: false, error: '汇率最多保留 4 位小数' };
  const [whole, frac = ''] = s.split('.');
  const rateX10000 = Number(whole) * 10000 + Number(frac.padEnd(4, '0'));
  if (!Number.isSafeInteger(rateX10000) || rateX10000 < MIN_CNY_RATE_X10000 || rateX10000 > MAX_CNY_RATE_X10000) {
    return { ok: false, error: '汇率需在 0.5 到 20 之间' };
  }
  return { ok: true, rateX10000 };
}

export function cnyRateToInput(rateX10000: number = state.cnyRateX10000): string {
  return String(Number((rateX10000 / 10000).toFixed(4)));
}

/** 1 USD = X CNY, e.g. "7.2". */
export function formatCnyRate(rateX10000: number = state.cnyRateX10000): string {
  return cnyRateToInput(rateX10000);
}

/**
 * Convert a USD cents amount into the active display currency's minor units.
 * CNY conversion uses integer math and rounds half away from zero.
 * Negative amounts convert with the same rule.
 */
export function convertUsdCentsToDisplay(usdCents: number): number {
  if (state.code === 'USD') return usdCents;
  const n = BigInt(Math.trunc(usdCents)) * BigInt(state.cnyRateX10000);
  const negative = n < 0n;
  const abs = negative ? -n : n;
  const rounded = (abs + 5000n) / 10000n;
  return Number(negative ? -rounded : rounded);
}

/** Display unit label for the current preference, e.g. "USD" / "CNY". */
export function displayCurrencyCode(): DisplayCurrencyCode {
  return state.code;
}
