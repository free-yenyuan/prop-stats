import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CNY_RATE_X10000,
  FX_PROVIDERS,
  convertUsdCentsToDisplay,
  formatCnyRate,
  fxRateSourceLabel,
  getDisplayCurrency,
  parseCnyRateInput,
  refreshDailyFxRate,
  resetDisplayCurrency,
  restoreAutoCnyRate,
  setDisplayCurrency,
  setManualCnyRate,
  toggleDisplayCurrency,
} from './currency';
import { formatMoney, formatMoneyParts } from './format';

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as unknown as Response;
}

const frankfurterPayload = {
  amount: 1.0,
  base: 'USD',
  date: '2026-12-18',
  rates: { CNY: 6.7038 },
};

const openErPayload = {
  result: 'success',
  base_code: 'USD',
  time_last_update_utc: 'Mon, 21 Dec 2026 00:02:31 +0000',
  rates: { CNY: 6.708389 },
};

describe('display currency conversion', () => {
  beforeEach(() => {
    resetDisplayCurrency();
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resetDisplayCurrency();
  });

  it('defaults to USD / auto mode and leaves formatting unchanged', () => {
    const s = getDisplayCurrency();
    expect(s.code).toBe('USD');
    expect(s.rateMode).toBe('auto');
    expect(s.rateSource).toBe('default');
    expect(s.cnyRateX10000).toBe(DEFAULT_CNY_RATE_X10000);
    expect(formatMoney(186525)).toBe('$1,865.25');
    expect(formatMoney(-5640)).toBe('−$56.40');
    expect(formatMoney(186525, { sign: 'always' })).toBe('+$1,865.25');
  });

  it('toggles USD -> CNY -> USD and converts all display output at the active rate', () => {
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
    expect(convertUsdCentsToDisplay(1)).toBe(7);
    expect(convertUsdCentsToDisplay(-1)).toBe(-7);
    setDisplayCurrency({ cnyRateX10000: 75000 }); // 7.5
    expect(convertUsdCentsToDisplay(1)).toBe(8);
    expect(convertUsdCentsToDisplay(-1)).toBe(-8);
    expect(formatCnyRate()).toBe('7.5');
    expect(formatMoney(10000)).toBe('¥750.00');
  });

  it('parses and validates the editable rate', () => {
    expect(parseCnyRateInput('7.2')).toEqual({ ok: true, rateX10000: 72000 });
    expect(parseCnyRateInput('6.7038')).toEqual({ ok: true, rateX10000: 67038 });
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
    expect(getDisplayCurrency()).toMatchObject({
      code: 'CNY',
      cnyRateX10000: 71050,
      rateMode: 'manual',
      rateSource: 'manual',
    });
    setDisplayCurrency({ cnyRateX10000: -5 });
    expect(getDisplayCurrency().cnyRateX10000).toBe(72000);
    resetDisplayCurrency();
    expect(getDisplayCurrency()).toMatchObject({
      code: 'USD',
      cnyRateX10000: 72000,
      rateMode: 'auto',
      rateSource: 'default',
      rateError: null,
    });
  });
});

describe('automatic daily FX refresh', () => {
  beforeEach(() => {
    resetDisplayCurrency();
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resetDisplayCurrency();
  });

  it('uses ExchangeRate-API first and caches once per local day', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => jsonResponse(openErPayload));
    vi.stubGlobal('fetch', fetchMock);
    setDisplayCurrency({ code: 'CNY' });

    const r1 = await refreshDailyFxRate();
    expect(r1.skipped).toBe(false);
    expect(r1.error).toBeNull();
    expect(r1.provider).toBe('ExchangeRate-API');
    expect(r1.rateDate).toBe('2026-12-21');
    const s = getDisplayCurrency();
    expect(s.cnyRateX10000).toBe(67084);
    expect(s.rateMode).toBe('auto');
    expect(s.rateSource).toBe('auto');
    expect(s.rateProvider).toBe('ExchangeRate-API');
    expect(s.rateDate).toBe('2026-12-21');
    expect(s.rateFetchedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(s.rateFetchedAt).toBeTruthy();
    expect(fxRateSourceLabel(s)).toBe('ExchangeRate-API · 2026-12-21');
    expect(formatMoney(10000)).toBe('¥670.84');
    expect(formatMoney(186525)).toBe('¥12,512.84');

    // Second automatic call on the same day is skipped without another request.
    const r2 = await refreshDailyFxRate();
    expect(r2.skipped).toBe(true);
    expect(r2.reason).toBe('fresh');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Explicit force bypasses the daily cache.
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...openErPayload, time_last_update_utc: 'Tue, 22 Dec 2026 00:05:00 +0000', rates: { CNY: 6.7105 } }),
    );
    const r3 = await refreshDailyFxRate({ force: true });
    expect(r3.skipped).toBe(false);
    expect(getDisplayCurrency().cnyRateX10000).toBe(67105);
    expect(getDisplayCurrency().rateDate).toBe('2026-12-22');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe(FX_PROVIDERS[0].url);
  });

  it('falls back to currency-api on jsDelivr when the primary provider fails', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
      throw new Error('unset');
    });
    fetchMock
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(jsonResponse({ date: '2026-12-21', usd: { cny: 6.70595322 } }));
    vi.stubGlobal('fetch', fetchMock);
    setDisplayCurrency({ code: 'CNY' });

    const r = await refreshDailyFxRate();
    expect(r.error).toBeNull();
    expect(r.provider).toBe('Currency API · jsDelivr');
    expect(r.rateDate).toBe('2026-12-21');
    expect(r.rateX10000).toBe(67060);
    expect(getDisplayCurrency().rateProvider).toBe('Currency API · jsDelivr');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(FX_PROVIDERS[1].url);
  });

  it('falls back to ECB via Frankfurter when the first two providers fail', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
      throw new Error('unset');
    });
    fetchMock
      .mockRejectedValueOnce(new Error('down 1'))
      .mockRejectedValueOnce(new Error('down 2'))
      .mockResolvedValueOnce(jsonResponse(frankfurterPayload));
    vi.stubGlobal('fetch', fetchMock);
    setDisplayCurrency({ code: 'CNY' });

    const r = await refreshDailyFxRate();
    expect(r.error).toBeNull();
    expect(r.provider).toBe('ECB · Frankfurter');
    expect(r.rateDate).toBe('2026-12-18');
    expect(r.rateX10000).toBe(67038);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toBe(FX_PROVIDERS[2].url);
  });

  it('keeps the last rate on total failure, records the error and does not retry automatically the same day', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
      throw new Error('offline');
    });
    vi.stubGlobal('fetch', fetchMock);
    setDisplayCurrency({ code: 'CNY', cnyRateX10000: 72500 }); // manual 7.25 first

    // Manual mode never fetches automatically.
    const manual = await refreshDailyFxRate({ force: true });
    expect(manual.skipped).toBe(true);
    expect(manual.reason).toBe('manual');
    expect(fetchMock).not.toHaveBeenCalled();

    // Restore auto: force-fetch fails, keeps last known rate but switches mode to auto with error.
    const failed = await restoreAutoCnyRate();
    expect(failed.skipped).toBe(false);
    expect(failed.error).toContain('自动汇率更新失败');
    const s = getDisplayCurrency();
    expect(s.rateMode).toBe('auto');
    expect(s.cnyRateX10000).toBe(72500);
    expect(s.rateError).toBeTruthy();
    expect(s.rateSource).toBe('manual'); // rate value is still the last manual one until a fetch succeeds
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Later automatic attempts today are skipped; manual force can retry.
    const skipped = await refreshDailyFxRate();
    expect(skipped.skipped).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    fetchMock.mockResolvedValueOnce(jsonResponse(openErPayload));
    const retried = await refreshDailyFxRate({ force: true });
    expect(retried.error).toBeNull();
    expect(getDisplayCurrency().cnyRateX10000).toBe(67084);
    expect(getDisplayCurrency().rateError).toBeNull();
  });

  it('manual override pauses automatic updates and restoreAutoCnyRate switches back and fetches', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => jsonResponse(openErPayload));
    vi.stubGlobal('fetch', fetchMock);
    setDisplayCurrency({ code: 'CNY' });

    setManualCnyRate(72500);
    let s = getDisplayCurrency();
    expect(s).toMatchObject({
      rateMode: 'manual',
      rateSource: 'manual',
      cnyRateX10000: 72500,
      rateProvider: null,
      rateDate: null,
      rateError: null,
    });
    expect(fxRateSourceLabel(s)).toBe('手动设置');
    const autoSkipped = await refreshDailyFxRate({ force: true });
    expect(autoSkipped.reason).toBe('manual');
    expect(fetchMock).not.toHaveBeenCalled();

    const restored = await restoreAutoCnyRate();
    expect(restored.error).toBeNull();
    s = getDisplayCurrency();
    expect(s).toMatchObject({
      rateMode: 'auto',
      rateSource: 'auto',
      cnyRateX10000: 67084,
      rateProvider: 'ExchangeRate-API',
      rateError: null,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed provider payloads and invalid rates across all providers', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
      throw new Error('unset');
    });
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ result: 'success', base_code: 'EUR', rates: { CNY: 6.7 } }))
      .mockResolvedValueOnce(jsonResponse({ date: '2026-12-21', usd: { cny: 999 } }))
      .mockResolvedValueOnce(jsonResponse({ base: 'USD', rates: {}, date: '2026-12-18' }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await refreshDailyFxRate({ force: true });
    expect(r.error).toBeTruthy();
    expect(getDisplayCurrency().cnyRateX10000).toBe(DEFAULT_CNY_RATE_X10000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
