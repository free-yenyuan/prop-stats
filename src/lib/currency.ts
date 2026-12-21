/**
 * Display-currency preference (USD native / CNY converted reference).
 *
 * The ledger always stores USD cents. Switching the display currency only
 * converts formatted outputs; inputs, saves and API payloads stay in USD.
 * The CNY reference rate is refreshed automatically at most once per local
 * day from free, key-less public FX endpoints (ECB via Frankfurter, with
 * ExchangeRate-API as fallback). Users can override the rate manually; a
 * manual override pauses automatic updates until automatic mode is restored.
 */
import { useSyncExternalStore } from 'react';

export type DisplayCurrencyCode = 'USD' | 'CNY';
export type FxRateMode = 'auto' | 'manual';
export type FxRateSource = 'auto' | 'manual' | 'default';

export interface DisplayCurrencyState {
  code: DisplayCurrencyCode;
  /** CNY per 1 USD, scaled by 10,000 (6.7038 -> 67038). */
  cnyRateX10000: number;
  /** 'auto' = daily fetch allowed; 'manual' = user override, auto paused. */
  rateMode: FxRateMode;
  rateSource: FxRateSource;
  /** Human-readable provider of the current rate, e.g. "ECB · Frankfurter". */
  rateProvider: string | null;
  /** Provider's rate date (business day for ECB), YYYY-MM-DD. */
  rateDate: string | null;
  /** ISO timestamp of the last successful fetch or manual application. */
  rateFetchedAt: string | null;
  /** Local calendar date (YYYY-MM-DD) of the last automatic attempt. */
  rateFetchedOn: string | null;
  /** Last automatic refresh error, cleared on success/manual apply. */
  rateError: string | null;
}

export const CURRENCY_META: Record<
  DisplayCurrencyCode,
  { code: DisplayCurrencyCode; symbol: string; label: string; name: string }
> = {
  USD: { code: 'USD', symbol: '$', label: '美元', name: 'USD' },
  CNY: { code: 'CNY', symbol: '¥', label: '人民币', name: 'CNY' },
};

export const DISPLAY_CURRENCY_ORDER: DisplayCurrencyCode[] = ['USD', 'CNY'];
export const DEFAULT_CNY_RATE_X10000 = 72000; // offline fallback only
export const MIN_CNY_RATE_X10000 = 5000; // 0.5000
export const MAX_CNY_RATE_X10000 = 200000; // 20.0000

const STORAGE_KEY = 'propstats.currency.v1';
const FETCH_TIMEOUT_MS = 7000;

export interface FxProvider {
  id: 'open-er-api' | 'currency-api' | 'frankfurter';
  label: string;
  url: string;
}

/**
 * Free, key-less providers in priority order (all support browser CORS).
 * Order is based on measured availability: ExchangeRate-API answers quickly,
 * jsDelivr's currency-api is a fast CDN fallback, and ECB via Frankfurter is
 * the official last resort (its endpoints can be slow on some networks).
 */
export const FX_PROVIDERS: FxProvider[] = [
  {
    id: 'open-er-api',
    label: 'ExchangeRate-API',
    url: 'https://open.er-api.com/v6/latest/USD',
  },
  {
    id: 'currency-api',
    label: 'Currency API · jsDelivr',
    url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json',
  },
  {
    id: 'frankfurter',
    label: 'ECB · Frankfurter',
    url: 'https://api.frankfurter.app/latest?from=USD&to=CNY',
  },
];

export interface FxRefreshResult {
  /** Whether cnyRateX10000 changed (or a fresh auto rate was applied). */
  updated: boolean;
  /** True when the request was skipped (manual mode / already fetched today / no-op). */
  skipped: boolean;
  reason?: 'manual' | 'fresh' | 'in-flight' | 'auto-disabled';
  rateX10000: number;
  provider: string | null;
  rateDate: string | null;
  error: string | null;
}

export const DEFAULT_DISPLAY_CURRENCY_STATE: DisplayCurrencyState = {
  code: 'USD',
  cnyRateX10000: DEFAULT_CNY_RATE_X10000,
  rateMode: 'auto',
  rateSource: 'default',
  rateProvider: null,
  rateDate: null,
  rateFetchedAt: null,
  rateFetchedOn: null,
  rateError: null,
};

function localISODate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isISODateString(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isValidRateX10000(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_CNY_RATE_X10000 &&
    value <= MAX_CNY_RATE_X10000
  );
}

function sanitizeState(candidate: Partial<DisplayCurrencyState> | null | undefined): DisplayCurrencyState {
  const code: DisplayCurrencyCode =
    candidate?.code === 'CNY' || candidate?.code === 'USD' ? candidate.code : 'USD';
  const cnyRateX10000 = isValidRateX10000(candidate?.cnyRateX10000)
    ? candidate!.cnyRateX10000!
    : DEFAULT_CNY_RATE_X10000;

  // Backward compatibility: old persisted data only had { code, cnyRateX10000 }.
  // A custom-looking stored rate with no metadata is treated as a manual override.
  let rateMode: FxRateMode;
  if (candidate?.rateMode === 'manual' || candidate?.rateMode === 'auto') {
    rateMode = candidate.rateMode;
  } else {
    rateMode = cnyRateX10000 === DEFAULT_CNY_RATE_X10000 ? 'auto' : 'manual';
  }

  const rateSource: FxRateSource =
    candidate?.rateSource === 'auto' || candidate?.rateSource === 'manual' || candidate?.rateSource === 'default'
      ? candidate.rateSource
      : rateMode === 'manual'
        ? 'manual'
        : 'default';

  return {
    code,
    cnyRateX10000,
    rateMode,
    rateSource,
    rateProvider: typeof candidate?.rateProvider === 'string' ? candidate.rateProvider : null,
    rateDate: isISODateString(candidate?.rateDate) ? candidate.rateDate : null,
    rateFetchedAt: typeof candidate?.rateFetchedAt === 'string' ? candidate.rateFetchedAt : null,
    rateFetchedOn: isISODateString(candidate?.rateFetchedOn) ? candidate.rateFetchedOn : null,
    rateError: typeof candidate?.rateError === 'string' ? candidate.rateError : null,
  };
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
  return { ...DEFAULT_DISPLAY_CURRENCY_STATE };
}

let state: DisplayCurrencyState = loadState();
const listeners = new Set<() => void>();
let inFlight: Promise<FxRefreshResult> | null = null;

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

function commit(next: DisplayCurrencyState): void {
  state = next;
  persist();
  emit();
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

/** Update display preference. Passing a custom `cnyRateX10000` switches to manual mode. */
export function setDisplayCurrency(patch: Partial<DisplayCurrencyState>): void {
  const next = sanitizeState({ ...state, ...patch });
  const rateChanged = next.cnyRateX10000 !== state.cnyRateX10000;
  if (patch.cnyRateX10000 !== undefined && rateChanged) {
    next.rateMode = 'manual';
    next.rateSource = 'manual';
    next.rateProvider = null;
    next.rateDate = null;
    next.rateError = null;
    next.rateFetchedAt = new Date().toISOString();
  }
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  commit(next);
}

export function toggleDisplayCurrency(): DisplayCurrencyCode {
  setDisplayCurrency({ code: state.code === 'USD' ? 'CNY' : 'USD' });
  return state.code;
}

/** Restore defaults and clear storage (used by tests). */
export function resetDisplayCurrency(): void {
  inFlight = null;
  commit({ ...DEFAULT_DISPLAY_CURRENCY_STATE });
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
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

/** 1 USD = X CNY, e.g. "6.7038". */
export function formatCnyRate(rateX10000: number = state.cnyRateX10000): string {
  return cnyRateToInput(rateX10000);
}

/** Short source caption for the active rate, e.g. "ECB · Frankfurter · 2026-12-18". */
export function fxRateSourceLabel(s: DisplayCurrencyState = state): string {
  if (s.rateMode === 'manual' || s.rateSource === 'manual') return '手动设置';
  if (s.rateSource === 'auto' && s.rateProvider) {
    return s.rateDate ? `${s.rateProvider} · ${s.rateDate}` : s.rateProvider;
  }
  return '默认备用汇率';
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

/** Apply a user-entered manual rate; pauses automatic daily updates. */
export function setManualCnyRate(rateX10000: number): void {
  if (!isValidRateX10000(rateX10000)) throw new Error('汇率需在 0.5 到 20 之间');
  commit({
    ...state,
    cnyRateX10000: rateX10000,
    rateMode: 'manual',
    rateSource: 'manual',
    rateProvider: null,
    rateDate: null,
    rateFetchedAt: new Date().toISOString(),
    rateError: null,
  });
}

/* ------------------------------------------------------------------ */
/* Automatic daily FX refresh                                          */
/* ------------------------------------------------------------------ */

function parseProviderPayload(
  provider: FxProvider,
  payload: unknown,
): { rateX10000: number; rateDate: string | null } {
  const obj = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
  if (!obj) throw new Error('返回内容不是有效 JSON');

  if (provider.id === 'frankfurter') {
    const base = typeof obj.base === 'string' ? obj.base.toUpperCase() : '';
    const rates = obj.rates as Record<string, unknown> | undefined;
    const rate = rates && typeof rates.CNY === 'number' ? rates.CNY : NaN;
    if (base !== 'USD' || !Number.isFinite(rate) || rate <= 0) throw new Error('返回数据缺少 USD/CNY 汇率');
    const rateDate = isISODateString(obj.date) ? obj.date : null;
    return { rateX10000: Math.round(rate * 10000), rateDate };
  }

  if (provider.id === 'currency-api') {
    const usd = obj.usd as Record<string, unknown> | undefined;
    const rate = usd && typeof usd.cny === 'number' ? usd.cny : NaN;
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('返回数据缺少 USD/CNY 汇率');
    const rateDate = isISODateString(obj.date) ? obj.date : null;
    return { rateX10000: Math.round(rate * 10000), rateDate };
  }

  const result = typeof obj.result === 'string' ? obj.result : '';
  const base = typeof obj.base_code === 'string' ? obj.base_code.toUpperCase() : '';
  const rates = obj.rates as Record<string, unknown> | undefined;
  const rate = rates && typeof rates.CNY === 'number' ? rates.CNY : NaN;
  if (result !== 'success' || base !== 'USD' || !Number.isFinite(rate) || rate <= 0) {
    throw new Error('返回数据缺少 USD/CNY 汇率');
  }
  let rateDate: string | null = null;
  if (typeof obj.time_last_update_utc === 'string') {
    const parsed = new Date(obj.time_last_update_utc);
    if (!Number.isNaN(parsed.getTime())) rateDate = parsed.toISOString().slice(0, 10);
  }
  return { rateX10000: Math.round(rate * 10000), rateDate };
}

async function fetchProviderRate(
  provider: FxProvider,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<{ rateX10000: number; rateDate: string | null }> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(provider.url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json: unknown = await res.json();
    const parsed = parseProviderPayload(provider, json);
    if (!isValidRateX10000(parsed.rateX10000)) throw new Error('汇率超出合理范围');
    return parsed;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw new Error('请求超时');
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchAutoRateFromProviders(
  providers: FxProvider[],
): Promise<{ rateX10000: number; provider: FxProvider; rateDate: string | null }> {
  let lastError = '网络不可用';
  for (const provider of providers) {
    try {
      const r = await fetchProviderRate(provider, fetch, FETCH_TIMEOUT_MS);
      return { rateX10000: r.rateX10000, provider, rateDate: r.rateDate };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastError);
}

function currentFxResult(extra: Partial<FxRefreshResult> = {}): FxRefreshResult {
  return {
    updated: false,
    skipped: true,
    rateX10000: state.cnyRateX10000,
    provider: state.rateProvider,
    rateDate: state.rateDate,
    error: state.rateError,
    ...extra,
  };
}

/**
 * Refresh the automatic CNY rate.
 * - Manual mode: never fetches (pass force + manual? use restoreAutoCnyRate()).
 * - Without `force`, fetches at most once per local calendar day.
 * - On failure keeps the last known rate, records the error and marks today as attempted.
 */
export async function refreshDailyFxRate(opts: { force?: boolean } = {}): Promise<FxRefreshResult> {
  const force = opts.force === true;
  if (state.rateMode === 'manual') return currentFxResult({ reason: 'manual' });
  const today = localISODate();
  if (!force && state.rateFetchedOn === today) return currentFxResult({ reason: 'fresh' });
  if (inFlight) return inFlight;

  inFlight = (async () => {
    const modeAtStart = state.rateMode;
    try {
      const fetched = await fetchAutoRateFromProviders(FX_PROVIDERS);
      // If the user switched to a manual rate while the request was in flight, discard the result.
      if (state.rateMode !== modeAtStart) {
        return currentFxResult({ skipped: true, reason: 'manual' });
      }
      const changed = fetched.rateX10000 !== state.cnyRateX10000;
      commit({
        ...state,
        cnyRateX10000: fetched.rateX10000,
        rateMode: 'auto',
        rateSource: 'auto',
        rateProvider: fetched.provider.label,
        rateDate: fetched.rateDate,
        rateFetchedAt: new Date().toISOString(),
        rateFetchedOn: today,
        rateError: null,
      });
      return currentFxResult({
        updated: changed,
        skipped: false,
        rateX10000: fetched.rateX10000,
        provider: fetched.provider.label,
        rateDate: fetched.rateDate,
        error: null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (state.rateMode !== modeAtStart) {
        return currentFxResult({ skipped: true, reason: 'manual' });
      }
      commit({
        ...state,
        rateFetchedOn: today,
        rateError: `自动汇率更新失败：${message}`,
      });
      return currentFxResult({
        updated: false,
        skipped: false,
        rateX10000: state.cnyRateX10000,
        provider: state.rateProvider,
        rateDate: state.rateDate,
        error: state.rateError,
      });
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

/**
 * App-start / focus / hourly scheduler entry point: refreshes once per day in auto mode.
 * VITE_FX_AUTO=0 disables automatic calls (used by deterministic test suites).
 */
export async function ensureDailyFxRate(): Promise<FxRefreshResult> {
  if (import.meta.env.VITE_FX_AUTO === '0') {
    return currentFxResult({ skipped: true, reason: 'auto-disabled' });
  }
  return refreshDailyFxRate({ force: false });
}

/** Switch back to automatic rates and fetch immediately (ignores manual mode). */
export async function restoreAutoCnyRate(): Promise<FxRefreshResult> {
  if (state.rateMode === 'manual') {
    commit({ ...state, rateMode: 'auto', rateError: null });
  }
  return refreshDailyFxRate({ force: true });
}
