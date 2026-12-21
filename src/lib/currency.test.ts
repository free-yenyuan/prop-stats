import { beforeEach, describe, expect, it } from 'vitest';
import {
  convertUsdCentsToDisplay,
  formatCnyRate,
  getDisplayCurrency,
  parseCnyRateInput,
  resetDisplayCurrency,
  setDisplayCurrency,
  toggleDisplayCurrency,
} from './currency';
import { formatMoney, formatMoneyParts } from './format';

describe('display currency conversion', () => {
  beforeEach(() => resetDisplayCurrency());

  it('defaults to USD and leaves formatting unchanged', () => {
    expect(getDisplayCurrency().code).toBe('USD');
    expect(formatMoney(186525)).toBe('$1,865.25');
    expect(formatMoney(-5640)).toBe('−$56.40');
    expect(formatMoney(186525, { sign: 'always' })).toBe('+$1,865.25');
  });

  it('toggles USD -> CNY -> USD and converts all display output at the reference rate', () => {
    expect(toggleDisplayCurrency()).toBe('CNY');
    expect(getDisplayCurrency().cnyRateX10000).toBe(72000);
    // 186525 USD cents * 7.2 = 1342980 CNY cents
    expect(formatMoney(186525)).toBe('¥13,429.80');
    expect(formatMoney(-5640)).toBe('−¥406.08');
    expect(formatMoney(186525, { sign: 'always' })).toBe('+¥13,429.80');
    expect(formatMoney(186525, { compact: true })).toBe('¥13.43K');
    expect(formatMoneyParts(186525)).toEqual({ sign: '', dollars: '13,429', cents: '80' });
    expect(toggleDisplayCurrency()).toBe('USD');
    expect(formatMoney(186525)).toBe('$1,865.25');
  });

  it('rounds CNY conversion half away from zero for positive and negative amounts', () => {
    setDisplayCurrency({ code: 'CNY', cnyRateX10000: 72500 }); // 7.25
    // 1 cent * 7.25 = 7.25 cents -> 7 cents
    expect(convertUsdCentsToDisplay(1)).toBe(7);
    expect(convertUsdCentsToDisplay(-1)).toBe(-7);
    setDisplayCurrency({ cnyRateX10000: 75000 }); // 7.5
    // 1 cent * 7.5 = 7.5 cents -> 8 cents away from zero
    expect(convertUsdCentsToDisplay(1)).toBe(8);
    expect(convertUsdCentsToDisplay(-1)).toBe(-8);
    expect(formatCnyRate()).toBe('7.5');
    expect(formatMoney(10000)).toBe('¥750.00');
  });

  it('parses and validates the editable rate', () => {
    expect(parseCnyRateInput('7.2')).toEqual({ ok: true, rateX10000: 72000 });
    expect(parseCnyRateInput('7.2567')).toEqual({ ok: true, rateX10000: 72567 });
    expect(parseCnyRateInput('7')).toEqual({ ok: true, rateX10000: 70000 });
    expect(parseCnyRateInput('')).toMatchObject({ ok: false });
    expect(parseCnyRateInput('7.25678')).toMatchObject({ ok: false });
    expect(parseCnyRateInput('0.4')).toMatchObject({ ok: false });
    expect(parseCnyRateInput('20.1')).toMatchObject({ ok: false });
    expect(parseCnyRateInput('abc')).toMatchObject({ ok: false });
    expect(parseCnyRateInput('7,25')).toMatchObject({ ok: false });
  });

  it('persists the preference and sanitizes invalid patches', () => {
    setDisplayCurrency({ code: 'CNY', cnyRateX10000: 71050 });
    expect(getDisplayCurrency()).toEqual({ code: 'CNY', cnyRateX10000: 71050 });
    setDisplayCurrency({ cnyRateX10000: -5 });
    expect(getDisplayCurrency().cnyRateX10000).toBe(72000);
    resetDisplayCurrency();
    expect(getDisplayCurrency()).toEqual({ code: 'USD', cnyRateX10000: 72000 });
  });
});
