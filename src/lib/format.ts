/** Shared formatting and money math helpers. Inputs are always USD cents; money formatters
 * convert to the active display currency (USD native or CNY reference). */
import { convertUsdCentsToDisplay, currencySymbolFor, getDisplayCurrency } from './currency';

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export interface MoneyFormatOptions {
  /** 'auto' (default): "-$56.40"; 'always': "+$1,865.25"; 'never': "$56.40" (absolute). */
  sign?: 'auto' | 'always' | 'never';
  /** Compact notation, e.g. $1.87K. */
  compact?: boolean;
}

export function formatMoney(cents: number, opts: MoneyFormatOptions = {}): string {
  const { sign = 'auto', compact = false } = opts;
  const displayCents = convertUsdCentsToDisplay(cents);
  const negative = displayCents < 0;
  const absCents = Math.abs(displayCents);
  const abs = absCents / 100;
  const symbol = currencySymbolFor(getDisplayCurrency().code);

  let body: string;
  if (compact) {
    body = `${symbol}${new Intl.NumberFormat('en-US', {
      notation: 'compact',
      maximumFractionDigits: abs >= 100_000 ? 1 : 2,
    }).format(abs)}`;
  } else {
    body = `${symbol}${new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(abs)}`;
  }

  if (sign === 'never') return body;
  if (sign === 'always') return `${negative ? '−' : '+'}${body}`;
  return negative ? `−${body}` : body;
}

export function formatMoneyParts(cents: number): { sign: '+' | '−' | ''; dollars: string; cents: string } {
  const displayCents = convertUsdCentsToDisplay(cents);
  const negative = displayCents < 0;
  const abs = Math.abs(displayCents);
  const dollars = Math.floor(abs / 100).toLocaleString('en-US');
  const fraction = String(abs % 100).padStart(2, '0');
  return { sign: negative ? '−' : '', dollars, cents: fraction };
}

export function formatCompactMoney(cents: number): string {
  return formatMoney(cents, { compact: true, sign: 'auto' });
}

/** Format basis points as a percentage, e.g. 9000 -> "90%" and 8750 -> "87.5%". */
export function formatPercentBps(bps: number, digits = 2): string {
  const pct = bps / 100;
  const rounded = Number(pct.toFixed(digits));
  return `${rounded}%`;
}

/** Trader's share label, e.g. 9000 -> "90%". */
export function formatSplitRate(bps: number): string {
  return formatPercentBps(bps, 2);
}

/** Parse a user money input to integer cents. Accepts "$1,234.56", "(37.50)", "-1.55". */
export function parseMoneyToCents(input: string): number | null {
  let s = input.trim();
  if (!s) return null;
  let negative = false;
  if ((s.startsWith('(') && s.endsWith(')')) || (s.startsWith('$(') && s.endsWith(')'))) {
    negative = true;
    s = s.replace(/^\$?\(/, '').slice(0, -1).trim();
  }
  s = s.replace(/[$,\s]/g, '');
  if (s.startsWith('−') || s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

/** Parse a percentage input (e.g. "90", "87.5%") into integer bps. */
export function parsePercentToBps(input: string): number | null {
  let s = input.trim().replace(/%/g, '').replace(/\s/g, '');
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const bps = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10000) return null;
  return bps;
}

/**
 * Apply a trader split to a pre-split amount, rounding half away from zero.
 * Negative amounts are scaled by the same rate (user-confirmed accounting rule).
 */
export function computeAfterSplit(preSplitCents: number, splitBps: number): number {
  const n = BigInt(Math.trunc(preSplitCents)) * BigInt(Math.trunc(splitBps));
  const negative = n < 0n;
  const abs = negative ? -n : n;
  const rounded = (abs + 5000n) / 10000n;
  return Number(negative ? -rounded : rounded);
}

/** Date in local calendar as YYYY-MM-DD. */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function monthStartISO(base = new Date()): string {
  return toISODate(new Date(base.getFullYear(), base.getMonth(), 1));
}

export function yearStartISO(base = new Date()): string {
  return `${base.getFullYear()}-01-01`;
}

export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/** Parse YYYY-MM-DD as a UTC calendar date (avoids timezone shifts in charts). */
export function isoToUtcDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function diffDaysISO(a: string, b: string): number {
  return Math.round((isoToUtcDate(b).getTime() - isoToUtcDate(a).getTime()) / 86_400_000);
}

/** Enumerate every calendar date from start to end inclusive. */
export function dateRangeISO(start: string, end: string): string[] {
  if (!start || !end || start > end) return [];
  const out: string[] = [];
  let cur = start;
  let guard = 0;
  while (cur <= end && guard < 8000) {
    out.push(cur);
    cur = addDaysISO(cur, 1);
    guard += 1;
  }
  return out;
}

export function formatDateCN(iso: string | null | undefined, opts: { year?: boolean } = {}): string {
  if (!iso) return '—';
  const datePart = iso.slice(0, 10);
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return iso;
  if (opts.year === false) return `${m}月${d}日`;
  return `${y}年${m}月${d}日`;
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso.slice(5, 10).replace('-', '/');
}

export function formatDateDot(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso.slice(0, 10).replaceAll('-', '.');
}

/** "2026-12-02T23:17:51" or ISO timestamp -> "12/02 23:17". */
export function formatDateTimeShort(value: string | null | undefined): string {
  if (!value) return '—';
  const [datePart, timePart = ''] = value.split('T');
  const hm = timePart.slice(0, 5);
  const md = datePart.slice(5, 10).replace('-', '/');
  return hm ? `${md} ${hm}` : md;
}

export function formatDateTimeFull(value: string | null | undefined): string {
  if (!value) return '—';
  const [datePart, timePart = ''] = value.split('T');
  const hms = timePart.slice(0, 8);
  return hms ? `${datePart} ${hms}` : datePart;
}

/** Format an integer duration in seconds as "1m 44s". */
export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '—';
  if (sec < 60) return `${sec}s`;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

/**
 * Cash ROI percent = 已落袋净收益 ÷ 已支付成本 × 100.
 * Returns null when there is no positive cost base (ROI would be undefined).
 */
export function roiPercent(cashNetCents: number, totalCostsCents: number): number | null {
  if (totalCostsCents <= 0) return null;
  return (cashNetCents / totalCostsCents) * 100;
}

/**
 * Format cash ROI with an explicit sign and one decimal by default:
 * "+50.0%", "−100.0%", "0.0%", or "—" when costs are zero/non-positive.
 */
export function formatRoi(cashNetCents: number, totalCostsCents: number, digits = 1): string {
  const pct = roiPercent(cashNetCents, totalCostsCents);
  if (pct === null) return '—';
  const rounded = Number(pct.toFixed(digits));
  const abs = Math.abs(rounded).toFixed(digits);
  if (rounded === 0) return `${abs}%`;
  return `${rounded > 0 ? '+' : '−'}${abs}%`;
}

/** Safe division returning a ratio (0 when denominator is 0). */
export function ratio(numerator: number, denominator: number): number {
  if (!denominator) return 0;
  return numerator / denominator;
}

/** Deterministic firm accent from the curated palette (no purple). */
const FIRM_ACCENTS = ['#E6B45C', '#43D19A', '#7FB4FF', '#F08A6C', '#E58AA8', '#8FD3D0'];
export function firmAccent(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return FIRM_ACCENTS[Math.abs(hash) % FIRM_ACCENTS.length];
}
