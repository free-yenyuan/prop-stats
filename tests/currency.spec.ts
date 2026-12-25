/**
 * Display currency USD ⇄ CNY + auto FX spec (mock profile).
 *  - Default USD; topbar 显示货币 group (≥640 incl. 768) with aria-pressed $ USD / ¥ CNY.
 *  - CNY at deterministic 7.2 default: $1,865.25 → ¥13,429.80; $1,678.72 → ¥12,086.78;
 *    balance $51,865.25 → ¥373,429.80 on dashboard, accounts, detail and cash; cash
 *    summary currency note; ledger header 金额 (CNY); cost input stays "$ / USD" with CNY
 *    preview; saved ledger amount stays USD cents (60000).
 *  - Persistence in localStorage 'propstats.currency.v1' across reload; switching back to
 *    USD restores exact USD formatting while the ledger stays untouched.
 *  - Settings 显示货币 panel (Phase 5 auto FX): 币种 → 汇率 → 预览 order, auto/manual badges,
 *    default fallback hint, 立即更新 / 应用汇率 / 恢复自动汇率, validation, Enter apply,
 *    manual draft preview, draft never overwritten while dirty, old 恢复默认 7.2 removed.
 *  - Route-stubbed FX flows (VITE_FX_AUTO=0 in Playwright config): primary ExchangeRate-API
 *    success (6.708389 → 67084 → 1 USD = 6.7084 CNY; dashboard +¥12,512.84 / +¥11,261.53;
 *    cost $100 → +¥670.84), jsDelivr fallback, ECB · Frankfurter third fallback, all-provider
 *    failure (keeps default 7.2, records today, no auto retry), manual override pause,
 *    restore auto success/failure, topbar/cash/dashboard source notes.
 *  - Topbar switch at 1440 / 1024 / 768 (group) and 600 (compact) without overflow.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import {
  attachDiagnostics,
  dismissToasts,
  mockCall,
  navigateHash,
  openApp,
  panel,
  resetMockState,
  waitForApp,
  waitForSettled,
} from './helpers';

const FX_PATTERNS = {
  primary: /^https:\/\/open\.er-api\.com\/v6\/latest\/USD$/,
  jsdelivr: /^https:\/\/cdn\.jsdelivr\.net\/npm\/@fawazahmed0\/currency-api@latest\/v1\/currencies\/usd\.json$/,
  frankfurter: /^https:\/\/api\.frankfurter\.app\/latest\?from=USD&to=CNY$/,
} as const;
type FxProviderKey = keyof typeof FX_PATTERNS;

const PRIMARY_OK = {
  result: 'success',
  base_code: 'USD',
  time_last_update_utc: 'Mon, 21 Dec 2026 09:00:00 +0000',
  rates: { CNY: 6.708389 },
};
const JSDELIVR_OK = { date: '2026-12-20', usd: { cny: 6.71234 } };
const FRANKFURTER_OK = { base: 'USD', date: '2026-12-19', rates: { CNY: 6.7 } };
const INVALID_PRIMARY = { result: 'error', base_code: 'USD', rates: {} };
const INVALID_JSDELIVR = { date: '2026-12-20', usd: {} };
const INVALID_FRANKFURTER = { base: 'USD', date: '2026-12-19', rates: {} };

interface FxReply {
  status?: number;
  json?: unknown;
}

/** Install route stubs for all 3 FX providers; `reply` is evaluated per request. */
async function installFxRoutes(
  page: Page,
  reply: (key: FxProviderKey) => FxReply,
): Promise<FxProviderKey[]> {
  const calls: FxProviderKey[] = [];
  for (const key of Object.keys(FX_PATTERNS) as FxProviderKey[]) {
    await page.route(FX_PATTERNS[key], async (route: Route) => {
      calls.push(key);
      const spec = reply(key);
      await route.fulfill({
        status: spec.status ?? 200,
        headers: {
          'access-control-allow-origin': '*',
          'content-type': 'application/json',
        },
        body: spec.json !== undefined ? JSON.stringify(spec.json) : 'fail',
      });
    });
  }
  return calls;
}

const topbarGroup = (page: Page) =>
  page.locator('header').first().getByRole('group', { name: '显示货币' });

async function htmlCurrency(page: Page): Promise<string | undefined> {
  return page.evaluate(() => document.documentElement.dataset.displayCurrency);
}

interface CurrencyState {
  code: string;
  cnyRateX10000: number;
  rateMode: string;
  rateSource: string;
  rateProvider: string | null;
  rateDate: string | null;
  rateFetchedAt: string | null;
  rateFetchedOn: string | null;
  rateError: string | null;
}

async function currencyState(page: Page): Promise<CurrencyState | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('propstats.currency.v1');
    return raw ? (JSON.parse(raw) as CurrencyState) : null;
  });
}

async function localToday(page: Page): Promise<string> {
  return page.evaluate(() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  });
}

async function seedDemo(page: Page): Promise<void> {
  await openApp(page, '#/');
  await resetMockState(page);
  await waitForSettled(page);
  await page.locator('main').getByRole('button', { name: /载入示例数据/ }).first().click();
  await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
  await waitForSettled(page);
  await dismissToasts(page);
}

const heroOf = (page: Page) =>
  page.locator('main').locator('section[aria-label="对账单：现金与交易业绩"]');
const watchLink = (page: Page, name: RegExp) =>
  page.locator('main').locator('a[href^="#/accounts/"]').filter({ hasText: name }).first();

test.describe('Display currency USD/CNY (mock)', () => {
  test('default USD -> CNY at 7.2 across pages; USD-backed cost input with CNY preview; persists; back to USD', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const main = page.locator('main');

    /* ---------- 1. Default USD (deterministic 7.2 fallback, no auto fetch) ---------- */
    expect(await htmlCurrency(page)).toBe('USD');
    expect(await currencyState(page)).toBeNull();
    await expect(topbarGroup(page)).toBeVisible();
    await expect(topbarGroup(page).getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true');
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('button', { name: /切换显示货币，当前/ })).toBeHidden();
    await expect(topbarGroup(page)).toHaveAttribute(
      'title',
      '当前显示货币：USD（美元）· 仅折算显示，账本与录入仍以 USD 记账',
    );
    const hero = heroOf(page);
    await expect(hero).toContainText('+$1,865.25');
    await expect(hero).toContainText('+$1,678.72');
    await expect(watchLink(page, /Apex 50K/)).toContainText('$51,865.25');

    /* ---------- 2. Switch to CNY at default 7.2 ---------- */
    await topbarGroup(page).getByRole('button', { name: 'CNY' }).click();
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'true');
    await expect(topbarGroup(page).getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'false');
    expect(await htmlCurrency(page)).toBe('CNY');
    expect(await currencyState(page)).toEqual({
      code: 'CNY',
      cnyRateX10000: 72000,
      rateMode: 'auto',
      rateSource: 'default',
      rateProvider: null,
      rateDate: null,
      rateFetchedAt: null,
      rateFetchedOn: null,
      rateError: null,
    });
    await waitForSettled(page, 200);
    await expect(topbarGroup(page)).toHaveAttribute(
      'title',
      '1 USD = 7.2 CNY（默认备用汇率）· 仅折算显示，账本与录入仍以 USD 记账',
    );

    // Dashboard: meta note + expected CNY numbers.
    await expect(main).toContainText(
      '显示 CNY · 1 USD = 7.2 CNY · 默认备用汇率 · 账本以 USD 记账',
    );
    await expect(hero).toContainText('+¥13,429.80');
    await expect(hero).toContainText('+¥12,086.78');
    await expect(hero).not.toContainText('+$1,865.25');
    await expect(hero).not.toContainText('+$1,678.72');
    await expect(main.getByTestId('cash-net')).toHaveText('¥0.00');
    // Cumulative axis zero tick follows the display currency (¥0 in CNY).
    const cnyCumulativeZero = main.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]');
    await expect(cnyCumulativeZero).toHaveCount(1);
    await expect(cnyCumulativeZero).toHaveText('¥0');
    const watch = watchLink(page, /Apex 50K/);
    await expect(watch).toContainText('+¥13,429.80');
    await expect(watch).toContainText('+¥12,086.78');
    await expect(watch).toContainText('¥373,429.80');

    /* ---------- 3. Accounts page in CNY ---------- */
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    const summary = main.locator('section[aria-label="账号汇总"]');
    await expect(summary).toContainText('+¥13,429.80');
    await expect(summary).toContainText('+¥12,086.78');
    const apexRow = main.getByRole('row', { name: /Apex 50K/ });
    await expect(apexRow).toContainText('90%'); // split stays a percentage
    await expect(apexRow).toContainText('+¥13,429.80');
    await expect(apexRow).toContainText('+¥12,086.78');
    await expect(apexRow).toContainText('¥373,429.80');
    await expect(apexRow).not.toContainText('$51,865.25');

    /* ---------- 4. Account detail in CNY ---------- */
    await main.getByRole('link', { name: 'Apex 50K' }).click();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await waitForSettled(page);
    await expect(main.locator('header').first()).toContainText('¥360,000.00');
    const kpi = main.locator('section[aria-label="账号关键指标"]');
    await expect(kpi).toContainText(/已落袋净收益\s*¥0\.00/);
    await expect(kpi).toContainText(/\+¥13,429\.80\s*→\s*\+¥12,086\.78/);
    await expect(kpi).toContainText(/Tradovate 余额\s*¥373,429\.80/);
    await expect(kpi).not.toContainText('$51,865.25');
    // No costs yet -> ROI is undefined (—) with the explicit caption.
    await expect(kpi.getByTestId('roi-value')).toHaveText('—');
    await expect(kpi).toContainText('暂无成本投入，无法计算 ROI');
    const daily = panel(page, '每日收益明细');
    const rowDec02 = daily.getByRole('row').filter({ hasText: '2026.12.02' });
    await expect(rowDec02).toContainText('+¥3,837.74');
    await expect(rowDec02).toContainText('+¥3,453.98');
    await expect(rowDec02).toContainText('90%');
    const totalRow = daily.getByRole('row').filter({ hasText: '合计' });
    await expect(totalRow).toContainText('+¥13,429.80');
    await expect(totalRow).toContainText('+¥12,086.78');
    await expect(totalRow).toContainText('−¥3,675.96');

    /* ---------- 5. Cash page in CNY: summary note + empty ledger ---------- */
    await navigateHash(page, '#/cash');
    await waitForSettled(page);
    const note = main.getByTestId('cash-summary-currency');
    await expect(note).toHaveText('显示货币 CNY · 1 USD = 7.2 CNY（默认备用汇率） · 账本以 USD 记账');
    await expect(main.locator('[data-metric="costs"]')).toContainText('¥0.00');
    await expect(main.locator('[data-metric="cash-net"]')).toContainText('¥0.00');

    /* ---------- 6. 记成本 sheet in CNY: input stays $ / USD, preview shows CNY ---------- */
    await navigateHash(page, '#/cash?new=cost');
    const costDlg = page.getByRole('dialog', { name: '记成本' });
    await expect(costDlg).toBeVisible();
    const amount = costDlg.getByLabel('金额');
    await amount.fill('600');
    // Input keeps the raw USD amount (no conversion inside the input) with $ prefix / USD suffix.
    await expect(amount).toHaveValue('600');
    expect(await amount.evaluate((el) => el.parentElement?.textContent)).toBe('$USD');
    // Live preview converts for display only: $600.00 → +¥4,320.00 in 计入已支付成本.
    await expect(costDlg).toContainText('计入已支付成本');
    await expect(costDlg).toContainText('+¥4,320.00');
    // Preview did not write anything to the ledger.
    const ledgerBefore = await mockCall<{ costs: unknown[] }>(page, 'list_cash_ledger');
    expect(ledgerBefore.costs).toEqual([]);

    await costDlg.getByLabel('发生日期').fill('2026-12-05');
    await costDlg.getByLabel('备注（可选）').fill('重置费用');
    await dismissToasts(page);
    await costDlg.getByRole('button', { name: '保存成本' }).click();
    await expect(page.getByText('已记录成本').first()).toBeVisible();
    await expect(costDlg).toHaveCount(0);
    await waitForSettled(page, 300);

    // Cash summary + ledger in CNY; summary figures are positive neutral (only 已落袋净收益
    // is signed/colored), ledger rows keep their signed −/+ direction. Stored amount = 60000 USD cents.
    await expect(main.locator('[data-metric="costs"]')).toContainText(/已支付成本\s*¥4,320\.00/);
    await expect(main.locator('[data-metric="costs"]')).not.toContainText('−');
    await expect(main.locator('[data-metric="cash-net"]')).toContainText('−¥4,320.00');
    const ledger = main.getByTestId('cash-ledger-table');
    await expect(ledger.locator('thead')).toContainText('金额 (CNY)');
    await expect(ledger.getByRole('row').filter({ hasText: '购买账号' })).toContainText('−¥4,320.00');
    const ledgerAfter = await mockCall<{ costs: Array<{ amountCents: number; category: string }> }>(
      page,
      'list_cash_ledger',
    );
    expect(ledgerAfter.costs).toHaveLength(1);
    expect(ledgerAfter.costs[0]).toMatchObject({ amountCents: 60000, category: 'purchase' });
    const dashCny = await mockCall<{ summary: { totalCostsCents: number; cashNetCents: number } }>(
      page,
      'get_dashboard',
      {},
    );
    expect(dashCny.summary.totalCostsCents).toBe(60000);
    expect(dashCny.summary.cashNetCents).toBe(-60000);

    /* ---------- 7. Persistence across reload (CNY 7.2) ---------- */
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForApp(page);
    await waitForSettled(page);
    expect(await htmlCurrency(page)).toBe('CNY');
    expect(await currencyState(page)).toMatchObject({ code: 'CNY', cnyRateX10000: 72000, rateSource: 'default' });
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('main').getByTestId('cash-summary-currency')).toHaveText(
      '显示货币 CNY · 1 USD = 7.2 CNY（默认备用汇率） · 账本以 USD 记账',
    );
    await expect(page.locator('main').locator('[data-metric="costs"]')).toContainText(/已支付成本\s*¥4,320\.00/);

    /* ---------- 8. Switch back to USD: exact USD formatting, ledger still USD cents ---------- */
    await topbarGroup(page).getByRole('button', { name: 'USD' }).click();
    await expect(topbarGroup(page).getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true');
    expect(await htmlCurrency(page)).toBe('USD');
    expect(await currencyState(page)).toMatchObject({ code: 'USD', cnyRateX10000: 72000, rateSource: 'default' });
    const cashMain = page.locator('main');
    await expect(cashMain.locator('[data-metric="costs"]')).toContainText(/已支付成本\s*\$600\.00/);
    await expect(cashMain.locator('[data-metric="costs"]')).not.toContainText('−');
    await expect(cashMain.locator('[data-metric="cash-net"]')).toContainText('−$600.00');
    await expect(cashMain.getByTestId('cash-ledger-table').locator('thead')).toContainText('金额 (USD)');
    await expect(cashMain.getByTestId('cash-ledger-table').getByRole('row').filter({ hasText: '购买账号' })).toContainText(
      '−$600.00',
    );
    await expect(cashMain.getByTestId('cash-summary-currency')).toHaveText('显示货币 USD · 账本基准货币');
    const ledgerUsd = await mockCall<{ costs: Array<{ amountCents: number }> }>(page, 'list_cash_ledger');
    expect(ledgerUsd.costs[0].amountCents).toBe(60000);

    await navigateHash(page, '#/');
    await waitForSettled(page);
    const dashMain = page.locator('main');
    const heroUsd = heroOf(page);
    await expect(heroUsd).toContainText('+$1,865.25');
    await expect(heroUsd).toContainText('+$1,678.72');
    await expect(heroUsd).not.toContainText('¥13,429.80');
    await expect(dashMain.getByTestId('cash-net')).toHaveText('−$600.00');
    // The $600 cost was recorded without an account (机构级成本): global cash truth −$600.00,
    // while the Apex 50K watchlist row keeps its own $0.00 已落袋 and $51,865.25 balance.
    const apexUsd = watchLink(page, /Apex 50K/);
    await expect(apexUsd).toContainText('$51,865.25');
    await expect(apexUsd).toContainText('$0.00');
    const dashUsd = await mockCall<{ summary: { totalCostsCents: number; cashNetCents: number } }>(
      page,
      'get_dashboard',
      {},
    );
    expect(dashUsd.summary.totalCostsCents).toBe(60000);
    expect(dashUsd.summary.cashNetCents).toBe(-60000);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('settings 显示货币 panel: auto/manual badges, 7.25 manual apply/Enter/validation, persistence, topbar switch 1440/1024/768/600', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);

    // Switch to CNY at 7.2, then open Settings.
    await topbarGroup(page).getByRole('button', { name: 'CNY' }).click();
    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    await page.getByRole('tab', { name: /显示货币与汇率/ }).click();
    const panelEl = page.getByTestId('currency-panel');
    await expect(panelEl).toBeVisible();
    await expect(panelEl).toContainText('显示货币');
    // Phase 5 FX copy: deduped explanation + auto source order + daily cadence + manual note.
    await expect(panelEl).toContainText('账本与录入始终以 USD 记账');
    await expect(panelEl).toContainText('CNY 金额 = USD 金额 × 参考汇率，逐项四舍五入到分');
    await expect(panelEl).toContainText(
      '自动来源：ExchangeRate-API（主）→ Currency API · jsDelivr → ECB · Frankfurter（备）；免费、无 Key、无需配置。',
    );
    await expect(panelEl).toContainText('自动模式每个本地自然日最多获取一次；周末与节假日沿用最近交易日汇率。');
    await expect(panelEl).toContainText('按 Enter 可应用手动汇率；手动输入不会覆盖已保存的账本数据。');
    await expect(panelEl.getByRole('button', { name: /恢复默认/ })).toHaveCount(0);
    await expect(panelEl.getByRole('radio', { name: /CNY/ })).toHaveAttribute('aria-checked', 'true');
    await expect(panelEl.getByRole('radio', { name: /USD/ })).toHaveAttribute('aria-checked', 'false');
    // Default fallback state (never fetched; VITE_FX_AUTO=0 keeps tests deterministic).
    await expect(page.getByTestId('fx-mode-badge')).toHaveText('自动更新 · 每日一次');
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 7.2 CNY');
    await expect(page.getByTestId('fx-source-label')).toContainText('来源：默认备用汇率');
    await expect(page.getByTestId('fx-default-hint')).toContainText(
      '尚未成功获取，当前为默认备用汇率 7.2，点击「立即更新」重试。',
    );
    await expect(page.getByTestId('fx-rate-error')).toHaveCount(0);
    await expect(page.getByTestId('fx-fetched-at')).toHaveCount(0);
    const preview = page.getByTestId('currency-preview');
    await expect(preview).toContainText('示例预览');
    await expect(preview).toContainText('当前显示货币 CNY');
    await expect(preview).toContainText('1 USD = 7.2 CNY');
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,200.00');

    // Order 币种 → 汇率 → 预览; preview is full-width below the two columns.
    const layout = await panelEl.evaluate((root) => {
      const panelRect = root.getBoundingClientRect();
      const findText = (needle: string) =>
        Array.from(root.querySelectorAll<HTMLElement>('*')).find(
          (el) => el.children.length === 0 && (el.textContent ?? '').trim() === needle,
        ) ?? null;
      const radio = root.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
      const rateInput = root.querySelector<HTMLElement>('#cny-rate-input');
      const previewEl = root.querySelector<HTMLElement>('[data-testid="currency-preview"]');
      const r = (el: HTMLElement | null) => (el ? el.getBoundingClientRect() : null);
      const headingCurrency = findText('显示货币');
      return {
        headingBottom: headingCurrency ? headingCurrency.getBoundingClientRect().bottom : -1,
        radioTop: r(radio)?.top ?? -1,
        radioBottom: r(radio)?.bottom ?? -1,
        rateInputTop: r(rateInput)?.top ?? -1,
        rateInputBottom: r(rateInput)?.bottom ?? -1,
        previewTop: r(previewEl)?.top ?? -1,
        previewWidth: r(previewEl)?.width ?? 0,
        panelWidth: panelRect.width,
      };
    });
    expect(layout.headingBottom, '币种 label first').toBeLessThan(layout.radioTop);
    expect(layout.radioBottom, '币种 block above 汇率 block').toBeLessThanOrEqual(layout.rateInputTop);
    expect(layout.rateInputBottom, '汇率 block above 预览 block').toBeLessThanOrEqual(layout.previewTop);
    expect(layout.previewTop, 'preview sits below the 币种/汇率 row').toBeGreaterThan(layout.radioBottom);
    expect(layout.previewWidth, 'preview spans the panel width below both columns').toBeGreaterThanOrEqual(
      layout.panelWidth * 0.8,
    );
    // Panel toggle also switches currency (USD, then back to CNY).
    await panelEl.getByRole('radio', { name: /USD（/ }).click();
    expect(await htmlCurrency(page)).toBe('USD');
    await panelEl.getByRole('radio', { name: /CNY（/ }).click();
    expect(await htmlCurrency(page)).toBe('CNY');

    /* ---------- Manual rate 7.25: draft preview before apply, storage untouched ---------- */
    const rateInput = panelEl.getByLabel('参考汇率');
    await expect(rateInput).toHaveValue('7.2');
    await rateInput.fill('7.25');
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,250.00');
    await expect(panelEl).toContainText('输入 7.25 待应用');
    await expect(panelEl).toContainText('按输入中的汇率 7.25 预览');
    await expect(panelEl).toContainText('点击「应用汇率」后生效');
    expect((await currencyState(page))?.cnyRateX10000).toBe(72000);
    expect((await currencyState(page))?.rateSource).toBe('default');

    await dismissToasts(page);
    await panelEl.getByRole('button', { name: '应用汇率' }).click();
    await expect(page.getByText(/^已应用手动汇率 1 USD = 7\.25 CNY，已暂停每日自动更新$/).first()).toBeVisible();
    const manualState = await currencyState(page);
    expect(manualState).toMatchObject({
      code: 'CNY',
      cnyRateX10000: 72500,
      rateMode: 'manual',
      rateSource: 'manual',
      rateProvider: null,
      rateDate: null,
      rateError: null,
    });
    expect(manualState?.rateFetchedAt).toBeTruthy();
    await expect(page.getByTestId('fx-mode-badge')).toHaveText('手动汇率 · 已暂停自动更新');
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 7.25 CNY');
    await expect(page.getByTestId('fx-source-label')).toContainText('来源：手动设置');
    await expect(page.getByTestId('fx-fetched-at')).toBeVisible();
    await expect(page.getByTestId('fx-default-hint')).toHaveCount(0);
    await expect(page.getByTestId('fx-rate-error')).toHaveCount(0);
    await expect(panelEl).toContainText(
      '当前使用手动汇率并暂停每日自动更新；点击「恢复自动汇率」将重新获取并恢复每日自动更新。',
    );
    await expect(panelEl.getByRole('button', { name: '恢复自动汇率' })).toBeVisible();
    await expect(panelEl.getByRole('button', { name: '立即更新' })).toHaveCount(0);
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,250.00');
    await expect(panelEl).toContainText('按已应用汇率 7.25 折算');
    await expect(panelEl).not.toContainText('待应用');
    await expect(topbarGroup(page)).toHaveAttribute(
      'title',
      '1 USD = 7.25 CNY（手动设置）· 仅折算显示，账本与录入仍以 USD 记账',
    );

    // Dashboard at 7.25: +¥13,523.06 / +¥12,170.72 / balance ¥376,023.06.
    await dismissToasts(page);
    await navigateHash(page, '#/');
    await waitForSettled(page);
    const main = page.locator('main');
    await expect(main).toContainText(
      '显示 CNY · 1 USD = 7.25 CNY · 手动设置 · 账本以 USD 记账',
    );
    const hero = heroOf(page);
    await expect(hero).toContainText('+¥13,523.06');
    await expect(hero).toContainText('+¥12,170.72');
    await expect(hero).not.toContainText('¥13,429.80');
    const watch = watchLink(page, /Apex 50K/);
    await expect(watch).toContainText('¥376,023.06');
    await expect(watch).toContainText('+¥13,523.06');
    await expect(watch).toContainText('+¥12,170.72');

    // Cost $600 in CNY at 7.25 → summary ¥4,350.00 neutral, ledger row −¥4,350.00.
    await navigateHash(page, '#/cash');
    await waitForSettled(page);
    await navigateHash(page, '#/cash?new=cost');
    const costDlg = page.getByRole('dialog', { name: '记成本' });
    await expect(costDlg).toBeVisible();
    await costDlg.getByLabel('金额').fill('600');
    await expect(costDlg).toContainText('+¥4,350.00');
    expect(await costDlg.getByLabel('金额').inputValue()).toBe('600');
    await dismissToasts(page);
    await costDlg.getByRole('button', { name: '保存成本' }).click();
    await expect(costDlg).toHaveCount(0);
    await waitForSettled(page, 250);
    await expect(page.locator('main').locator('[data-metric="costs"]')).toContainText(/已支付成本\s*¥4,350\.00/);
    await expect(page.locator('main').locator('[data-metric="costs"]')).not.toContainText('−');
    await expect(page.locator('main').getByTestId('cash-summary-currency')).toHaveText(
      '显示货币 CNY · 1 USD = 7.25 CNY（手动设置） · 账本以 USD 记账',
    );
    await expect(page.locator('main').getByTestId('cash-ledger-table').getByRole('row').filter({ hasText: '购买账号' })).toContainText(
      '−¥4,350.00',
    );

    /* ---------- Validation: invalid inputs never change the applied manual rate ---------- */
    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    await page.getByRole('tab', { name: /显示货币与汇率/ }).click();
    const panelAgain = page.getByTestId('currency-panel');
    const rateInput2 = panelAgain.getByLabel('参考汇率');
    const tryApply = async (value: string, expectedError: string) => {
      await rateInput2.fill(value);
      await dismissToasts(page);
      await panelAgain.getByRole('button', { name: '应用汇率' }).click();
      await expect(panelAgain.getByRole('alert').first()).toContainText(expectedError);
      expect((await currencyState(page))?.cnyRateX10000).toBe(72500);
      expect((await currencyState(page))?.rateMode).toBe('manual');
    };
    await tryApply('0.1', '汇率需在 0.5 到 20 之间');
    await tryApply('abc', '汇率最多保留 4 位小数');
    await tryApply('', '请输入汇率');

    // Enter applies a manual rate too (7.3), then return to 7.25 via Enter for persistence.
    await rateInput2.fill('7.3');
    await expect(panelAgain).toContainText('按输入中的汇率 7.3 预览');
    expect((await currencyState(page))?.cnyRateX10000).toBe(72500);
    await rateInput2.press('Enter');
    await expect(page.getByText(/^已应用手动汇率 1 USD = 7\.3 CNY，已暂停每日自动更新$/).first()).toBeVisible();
    expect((await currencyState(page))?.cnyRateX10000).toBe(73000);
    await dismissToasts(page);
    await rateInput2.fill('7.25');
    await rateInput2.press('Enter');
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,250.00');
    expect((await currencyState(page))?.cnyRateX10000).toBe(72500);

    // Persisted manual state across a full reload.
    await dismissToasts(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForApp(page);
    await waitForSettled(page);
    await page.getByRole('tab', { name: /显示货币与汇率/ }).click();
    expect(await currencyState(page)).toMatchObject({
      code: 'CNY',
      cnyRateX10000: 72500,
      rateMode: 'manual',
      rateSource: 'manual',
    });
    expect(await htmlCurrency(page)).toBe('CNY');
    await expect(panelAgain.getByLabel('参考汇率')).toHaveValue('7.25');
    await expect(page.getByTestId('fx-mode-badge')).toHaveText('手动汇率 · 已暂停自动更新');

    /* ---------- Topbar switch at 1440 / 1024 / 768 / 600 without overflow ---------- */
    const noHeaderOverflow = async () => {
      const info = await page.evaluate(() => {
        const header = document.querySelector('header');
        const vw = window.innerWidth;
        const children = Array.from(header?.querySelectorAll('button, a') ?? []);
        const outside = children
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0 && (r.right > vw + 1 || r.left < -1)).length;
        return {
          headerScroll: header ? header.scrollWidth <= header.clientWidth + 1 : false,
          docFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
          outside,
        };
      });
      expect(info.headerScroll, 'header should not scroll horizontally').toBe(true);
      expect(info.docFits, 'document should not scroll horizontally').toBe(true);
      expect(info.outside, 'topbar controls must stay inside the viewport').toBe(0);
    };

    await navigateHash(page, '#/');
    await waitForSettled(page);
    await expect(topbarGroup(page)).toBeVisible();
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /切换显示货币，当前/ })).toBeHidden();
    await noHeaderOverflow();

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(350);
    await expect(topbarGroup(page)).toBeVisible();
    await expect(page.getByRole('button', { name: /切换显示货币，当前/ })).toBeHidden();
    await noHeaderOverflow();

    // 768 (≥640): the segmented group is still visible (breakpoint sm), compact hidden.
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(400);
    await expect(topbarGroup(page)).toBeVisible();
    await expect(page.getByRole('button', { name: /切换显示货币，当前/ })).toBeHidden();
    await noHeaderOverflow();
    // Toggle CNY -> USD directly from the 768 group and back; manual mode is preserved.
    await topbarGroup(page).getByRole('button', { name: 'USD' }).click();
    await expect(topbarGroup(page).getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true');
    expect(await htmlCurrency(page)).toBe('USD');
    expect(await currencyState(page)).toMatchObject({ code: 'USD', cnyRateX10000: 72500, rateMode: 'manual' });
    await noHeaderOverflow();
    await topbarGroup(page).getByRole('button', { name: 'CNY' }).click();
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'true');
    expect(await htmlCurrency(page)).toBe('CNY');
    await noHeaderOverflow();

    // 600 (<640): group hidden, compact single toggle visible with aria-label reflecting the state.
    await page.setViewportSize({ width: 600, height: 900 });
    await page.waitForTimeout(400);
    await expect(topbarGroup(page)).toBeHidden();
    const compact = page.getByRole('button', { name: '切换显示货币，当前 CNY' });
    await expect(compact).toBeVisible();
    await expect(compact).toHaveAttribute('title', /1 USD = 7\.25 CNY（手动设置）· 仅折算显示，账本与录入仍以 USD 记账/);
    await noHeaderOverflow();
    await compact.click();
    const compactUsd = page.getByRole('button', { name: '切换显示货币，当前 USD' });
    await expect(compactUsd).toBeVisible();
    expect(await htmlCurrency(page)).toBe('USD');
    expect((await currencyState(page))?.code).toBe('USD');
    await noHeaderOverflow();
    await compactUsd.click();
    await expect(page.getByRole('button', { name: '切换显示货币，当前 CNY' })).toBeVisible();
    expect(await htmlCurrency(page)).toBe('CNY');
    expect((await currencyState(page))?.code).toBe('CNY');
    await noHeaderOverflow();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('auto FX primary success: 6.708389 -> 67084 (6.7084), converted dashboard/cost amounts, source notes, fetched-once-per-day, dirty draft preserved', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    await topbarGroup(page).getByRole('button', { name: 'CNY' }).click();
    const today = await localToday(page);

    const calls = await installFxRoutes(page, (key) =>
      key === 'primary' ? { json: PRIMARY_OK } : { json: key === 'jsdelivr' ? JSDELIVR_OK : FRANKFURTER_OK },
    );

    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    await page.getByRole('tab', { name: /显示货币与汇率/ }).click();
    const panelEl = page.getByTestId('currency-panel');
    await expect(page.getByTestId('fx-default-hint')).toBeVisible();
    // VITE_FX_AUTO=0: no background fetch on mount/focus, calls stay empty until 立即更新.
    await page.waitForTimeout(300);
    expect(calls).toEqual([]);

    // Dirty draft must not be overwritten by an applied auto refresh.
    await panelEl.getByLabel('参考汇率').fill('7.5');
    await expect(panelEl).toContainText('按输入中的汇率 7.5 预览');
    await panelEl.getByRole('button', { name: '立即更新' }).click();
    const successToast = page
      .getByRole('status')
      .filter({ hasText: '汇率已更新为 1 USD = 6.7084 CNY（ExchangeRate-API · 2026-12-21）' });
    await expect(successToast).toBeVisible();
    await expect(successToast).toContainText('CNY 金额已按新汇率折算。');

    expect(calls).toEqual(['primary']);
    const autoState = await currencyState(page);
    expect(autoState).toMatchObject({
      code: 'CNY',
      cnyRateX10000: 67084,
      rateMode: 'auto',
      rateSource: 'auto',
      rateProvider: 'ExchangeRate-API',
      rateDate: '2026-12-21',
      rateFetchedOn: today,
      rateError: null,
    });
    expect(autoState?.rateFetchedAt).toBeTruthy();

    await expect(page.getByTestId('fx-mode-badge')).toHaveText('自动更新 · 每日一次');
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 6.7084 CNY');
    await expect(page.getByTestId('fx-source-label')).toContainText('来源：ExchangeRate-API · 2026-12-21');
    await expect(page.getByTestId('fx-fetched-at')).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    await expect(page.getByTestId('fx-default-hint')).toHaveCount(0);
    await expect(page.getByTestId('fx-rate-error')).toHaveCount(0);
    // Draft remained dirty at 7.5 (not overwritten by 6.7084).
    await expect(panelEl.getByLabel('参考汇率')).toHaveValue('7.5');
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,500.00');
    await expect(panelEl).toContainText('按输入中的汇率 7.5 预览');

    // Once-per-day: non-forced refresh on the same local day skips with reason 'fresh', no call.
    const skip = await page.evaluate(async () => {
      const mod = (await import(/* @vite-ignore */ '/src/lib/currency.ts')) as {
        refreshDailyFxRate: (opts?: { force?: boolean }) => Promise<Record<string, unknown>>;
      };
      return mod.refreshDailyFxRate({ force: false });
    });
    expect(skip).toMatchObject({
      updated: false,
      skipped: true,
      reason: 'fresh',
      rateX10000: 67084,
      provider: 'ExchangeRate-API',
      rateDate: '2026-12-21',
      error: null,
    });
    expect(calls).toEqual(['primary']);

    // Reload rehydrates from localStorage; draft resets to the applied rate; still no auto fetch.
    await dismissToasts(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForApp(page);
    await waitForSettled(page);
    await page.getByRole('tab', { name: /显示货币与汇率/ }).click();
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 6.7084 CNY');
    await expect(page.getByTestId('fx-source-label')).toContainText('来源：ExchangeRate-API · 2026-12-21');
    await expect(panelEl.getByLabel('参考汇率')).toHaveValue('6.7084');
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥6,708.40');
    expect(calls).toEqual(['primary']);
    expect((await currencyState(page))?.rateFetchedOn).toBe(today);

    // Topbar description/title with auto source + date.
    const autoTitle =
      '1 USD = 6.7084 CNY（ExchangeRate-API · 2026-12-21）· 仅折算显示，账本与录入仍以 USD 记账';
    await expect(topbarGroup(page)).toHaveAttribute('title', autoTitle);
    const describedBy = await topbarGroup(page).evaluate((el) => {
      const id = el.getAttribute('aria-describedby');
      return id ? document.getElementById(id)?.textContent ?? null : null;
    });
    expect(describedBy).toBe(autoTitle);

    // Dashboard at 6.7084: 186525 → ¥12,512.84; 1678.72 → ¥11,261.53; balance ¥347,932.84.
    await navigateHash(page, '#/');
    await waitForSettled(page);
    const main = page.locator('main');
    await expect(main).toContainText(
      '显示 CNY · 1 USD = 6.7084 CNY · ExchangeRate-API · 2026-12-21 · 账本以 USD 记账',
    );
    const hero = heroOf(page);
    await expect(hero).toContainText('+¥12,512.84');
    await expect(hero).toContainText('+¥11,261.53');
    await expect(hero).not.toContainText('+¥13,429.80');
    await expect(main.getByTestId('cash-net')).toHaveText('¥0.00');
    const watch = watchLink(page, /Apex 50K/);
    await expect(watch).toContainText('+¥12,512.84');
    await expect(watch).toContainText('+¥11,261.53');
    await expect(watch).toContainText('¥347,932.84');
    await expect(topbarGroup(page)).toHaveAttribute('title', autoTitle);

    // Cash summary note with auto provider/date.
    await navigateHash(page, '#/cash');
    await waitForSettled(page);
    await expect(main.getByTestId('cash-summary-currency')).toHaveText(
      '显示货币 CNY · 1 USD = 6.7084 CNY（ExchangeRate-API · 2026-12-21） · 账本以 USD 记账',
    );

    // Cost $100 (10,000 USD cents) → preview +¥670.84; saved ledger stays 10000 USD cents.
    await navigateHash(page, '#/cash?new=cost');
    const costDlg = page.getByRole('dialog', { name: '记成本' });
    await expect(costDlg).toBeVisible();
    await costDlg.getByLabel('金额').fill('100');
    await expect(costDlg).toContainText('+¥670.84');
    expect(await costDlg.getByLabel('金额').inputValue()).toBe('100');
    await costDlg.getByLabel('发生日期').fill('2026-12-05');
    await dismissToasts(page);
    await costDlg.getByRole('button', { name: '保存成本' }).click();
    await expect(costDlg).toHaveCount(0);
    await waitForSettled(page, 250);
    await expect(main.locator('[data-metric="costs"]')).toContainText(/已支付成本\s*¥670\.84/);
    await expect(main.locator('[data-metric="costs"]')).not.toContainText('−');
    await expect(main.locator('[data-metric="cash-net"]')).toContainText('−¥670.84');
    await expect(main.getByTestId('cash-ledger-table').locator('thead')).toContainText('金额 (CNY)');
    await expect(
      main.getByTestId('cash-ledger-table').getByRole('row').filter({ hasText: '购买账号' }),
    ).toContainText('−¥670.84');
    const ledger = await mockCall<{ costs: Array<{ amountCents: number }> }>(page, 'list_cash_ledger');
    expect(ledger.costs).toHaveLength(1);
    expect(ledger.costs[0].amountCents).toBe(10000);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('auto FX fallback: primary failure -> jsDelivr success, then ECB · Frankfurter third fallback', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    await topbarGroup(page).getByRole('button', { name: 'CNY' }).click();
    const today = await localToday(page);

    // Phase 1: primary invalid, jsDelivr success. Phase 2: primary + jsDelivr invalid, Frankfurter success.
    let phase: 'jsdelivr' | 'frankfurter' = 'jsdelivr';
    const calls = await installFxRoutes(page, (key) => {
      if (key === 'primary') return { json: INVALID_PRIMARY };
      if (key === 'jsdelivr') return { json: phase === 'jsdelivr' ? JSDELIVR_OK : INVALID_JSDELIVR };
      return { json: FRANKFURTER_OK };
    });

    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    await page.getByRole('tab', { name: /显示货币与汇率/ }).click();
    const panelEl = page.getByTestId('currency-panel');
    await expect(page.getByTestId('fx-default-hint')).toBeVisible();

    await panelEl.getByRole('button', { name: '立即更新' }).click();
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: '汇率已更新为 1 USD = 6.7123 CNY（Currency API · jsDelivr · 2026-12-20）' }),
    ).toBeVisible();
    expect(calls).toEqual(['primary', 'jsdelivr']);
    expect(await currencyState(page)).toMatchObject({
      code: 'CNY',
      cnyRateX10000: 67123,
      rateMode: 'auto',
      rateSource: 'auto',
      rateProvider: 'Currency API · jsDelivr',
      rateDate: '2026-12-20',
      rateFetchedOn: today,
      rateError: null,
    });
    await expect(page.getByTestId('fx-mode-badge')).toHaveText('自动更新 · 每日一次');
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 6.7123 CNY');
    await expect(page.getByTestId('fx-source-label')).toContainText('来源：Currency API · jsDelivr · 2026-12-20');
    await expect(page.getByTestId('fx-rate-error')).toHaveCount(0);
    await expect(page.getByTestId('fx-default-hint')).toHaveCount(0);
    await expect(topbarGroup(page)).toHaveAttribute(
      'title',
      '1 USD = 6.7123 CNY（Currency API · jsDelivr · 2026-12-20）· 仅折算显示，账本与录入仍以 USD 记账',
    );

    // Phase 2: primary and jsDelivr both fail -> ECB · Frankfurter third fallback.
    phase = 'frankfurter';
    await dismissToasts(page);
    await panelEl.getByRole('button', { name: '立即更新' }).click();
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: '汇率已更新为 1 USD = 6.7 CNY（ECB · Frankfurter · 2026-12-19）' }),
    ).toBeVisible();
    expect(calls).toEqual(['primary', 'jsdelivr', 'primary', 'jsdelivr', 'frankfurter']);
    expect(await currencyState(page)).toMatchObject({
      code: 'CNY',
      cnyRateX10000: 67000,
      rateMode: 'auto',
      rateSource: 'auto',
      rateProvider: 'ECB · Frankfurter',
      rateDate: '2026-12-19',
      rateError: null,
    });
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 6.7 CNY');
    await expect(page.getByTestId('fx-source-label')).toContainText('来源：ECB · Frankfurter · 2026-12-19');
    await expect(page.getByTestId('fx-rate-error')).toHaveCount(0);
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥6,700.00');
    await expect(topbarGroup(page)).toHaveAttribute(
      'title',
      '1 USD = 6.7 CNY（ECB · Frankfurter · 2026-12-19）· 仅折算显示，账本与录入仍以 USD 记账',
    );

    await navigateHash(page, '#/');
    await waitForSettled(page);
    await expect(page.locator('main')).toContainText(
      '显示 CNY · 1 USD = 6.7 CNY · ECB · Frankfurter · 2026-12-19 · 账本以 USD 记账',
    );
    const hero = heroOf(page);
    // 1865.25 × 6.7 = 12497.175 → ¥12,497.18; 1678.72 × 6.7 = 11247.424 → ¥11,247.42.
    await expect(hero).toContainText('+¥12,497.18');
    await expect(hero).toContainText('+¥11,247.42');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('auto FX all-provider failure: keeps last/default rate with gentle error, records today + no auto retry, source/error notes', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    await topbarGroup(page).getByRole('button', { name: 'CNY' }).click();
    const today = await localToday(page);

    const calls = await installFxRoutes(page, (key) => ({
      json: key === 'primary' ? INVALID_PRIMARY : key === 'jsdelivr' ? INVALID_JSDELIVR : INVALID_FRANKFURTER,
    }));

    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    await page.getByRole('tab', { name: /显示货币与汇率/ }).click();
    const panelEl = page.getByTestId('currency-panel');
    await expect(page.getByTestId('fx-default-hint')).toBeVisible();

    await panelEl.getByRole('button', { name: '立即更新' }).click();
    const failureToast = page.getByRole('alert').filter({ hasText: '未能更新自动汇率' });
    await expect(failureToast).toBeVisible();
    await expect(failureToast).toContainText('自动汇率更新失败：返回数据缺少 USD/CNY 汇率');
    expect(calls).toEqual(['primary', 'jsdelivr', 'frankfurter']);

    // Keeps the default 7.2 rate, shows the gentle inline error instead of crashing/blanking.
    const errState = await currencyState(page);
    expect(errState).toMatchObject({
      code: 'CNY',
      cnyRateX10000: 72000,
      rateMode: 'auto',
      rateSource: 'default',
      rateProvider: null,
      rateDate: null,
      rateFetchedAt: null,
      rateFetchedOn: today,
      rateError: '自动汇率更新失败：返回数据缺少 USD/CNY 汇率',
    });
    await expect(page.getByTestId('fx-mode-badge')).toHaveText('自动更新 · 每日一次');
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 7.2 CNY');
    await expect(page.getByTestId('fx-source-label')).toContainText('来源：默认备用汇率');
    const errorBlock = page.getByTestId('fx-rate-error');
    await expect(errorBlock).toBeVisible();
    await expect(errorBlock).toContainText('自动汇率更新失败：返回数据缺少 USD/CNY 汇率');
    await expect(errorBlock).toContainText(
      '尚未成功获取，当前为默认备用汇率 7.2，可点击「立即更新」重试。',
    );
    await expect(page.getByTestId('fx-default-hint')).toHaveCount(0);
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,200.00');

    // Once-per-day attempt marker blocks non-forced auto retries (reason 'fresh', no extra call).
    const skip = await page.evaluate(async () => {
      const mod = (await import(/* @vite-ignore */ '/src/lib/currency.ts')) as {
        refreshDailyFxRate: (opts?: { force?: boolean }) => Promise<Record<string, unknown>>;
      };
      return mod.refreshDailyFxRate({ force: false });
    });
    expect(skip).toMatchObject({
      updated: false,
      skipped: true,
      reason: 'fresh',
      rateX10000: 72000,
      error: '自动汇率更新失败：返回数据缺少 USD/CNY 汇率',
    });
    expect(calls).toEqual(['primary', 'jsdelivr', 'frankfurter']);

    // Reload: error state persists from storage; no background fetch because today is recorded.
    await dismissToasts(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForApp(page);
    await waitForSettled(page);
    await page.getByRole('tab', { name: /显示货币与汇率/ }).click();
    expect(calls).toEqual(['primary', 'jsdelivr', 'frankfurter']);
    await expect(page.getByTestId('fx-rate-error')).toContainText('自动汇率更新失败：返回数据缺少 USD/CNY 汇率');
    await expect(page.getByTestId('fx-rate-error')).toContainText(
      '尚未成功获取，当前为默认备用汇率 7.2，可点击「立即更新」重试。',
    );
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 7.2 CNY');

    // Topbar + cash summary note carry the failure suffix (keeps USD-ledger reminder).
    const groupTitle = (await topbarGroup(page).getAttribute('title')) ?? '';
    expect(groupTitle).toContain('1 USD = 7.2 CNY（默认备用汇率）· 仅折算显示，账本与录入仍以 USD 记账');
    expect(groupTitle).toContain('自动更新失败');
    await navigateHash(page, '#/cash');
    await waitForSettled(page);
    await expect(page.locator('main').getByTestId('cash-summary-currency')).toHaveText(
      '显示货币 CNY · 1 USD = 7.2 CNY（默认备用汇率） · 自动更新失败，沿用当前汇率 · 账本以 USD 记账',
    );

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('manual override pauses auto updates; restore auto success and restore failure keeps value with auto warning', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    await topbarGroup(page).getByRole('button', { name: 'CNY' }).click();
    const today = await localToday(page);

    let mode: 'primaryOk' | 'allFail' = 'primaryOk';
    const calls = await installFxRoutes(page, (key) => {
      if (mode === 'primaryOk') {
        if (key === 'primary') return { json: PRIMARY_OK };
        return { json: key === 'jsdelivr' ? INVALID_JSDELIVR : INVALID_FRANKFURTER };
      }
      return { json: key === 'primary' ? INVALID_PRIMARY : key === 'jsdelivr' ? INVALID_JSDELIVR : INVALID_FRANKFURTER };
    });

    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    await page.getByRole('tab', { name: /显示货币与汇率/ }).click();
    const panelEl = page.getByTestId('currency-panel');
    // No auto fetch on mount/focus with VITE_FX_AUTO=0.
    await page.waitForTimeout(300);
    expect(calls).toEqual([]);

    /* ---------- Manual override 7.25 pauses auto updates ---------- */
    const rateInput = panelEl.getByLabel('参考汇率');
    await rateInput.fill('7.25');
    await dismissToasts(page);
    await panelEl.getByRole('button', { name: '应用汇率' }).click();
    await expect(page.getByText(/^已应用手动汇率 1 USD = 7\.25 CNY，已暂停每日自动更新$/).first()).toBeVisible();
    expect(calls).toEqual([]);
    expect(await currencyState(page)).toMatchObject({
      code: 'CNY',
      cnyRateX10000: 72500,
      rateMode: 'manual',
      rateSource: 'manual',
      rateProvider: null,
      rateDate: null,
      rateError: null,
    });
    await expect(page.getByTestId('fx-mode-badge')).toHaveText('手动汇率 · 已暂停自动更新');
    await expect(page.getByTestId('fx-source-label')).toContainText('来源：手动设置');
    await expect(page.getByTestId('fx-default-hint')).toHaveCount(0);
    await expect(page.getByTestId('fx-rate-error')).toHaveCount(0);
    await expect(panelEl.getByRole('button', { name: '恢复自动汇率' })).toBeVisible();
    await expect(panelEl.getByRole('button', { name: '立即更新' })).toHaveCount(0);
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,250.00');

    // Validation in manual mode keeps the applied rate and does not hit the network.
    for (const [value, message] of [
      ['0.1', '汇率需在 0.5 到 20 之间'],
      ['abc', '汇率最多保留 4 位小数'],
      ['', '请输入汇率'],
    ] as const) {
      await rateInput.fill(value);
      await dismissToasts(page);
      await panelEl.getByRole('button', { name: '应用汇率' }).click();
      await expect(panelEl.getByRole('alert').first()).toContainText(message);
      expect(await currencyState(page)).toMatchObject({ cnyRateX10000: 72500, rateMode: 'manual' });
    }
    expect(calls).toEqual([]);

    // Manual state persists across reload; still no network calls.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForApp(page);
    await waitForSettled(page);
    await page.getByRole('tab', { name: /显示货币与汇率/ }).click();
    await expect(page.getByTestId('fx-mode-badge')).toHaveText('手动汇率 · 已暂停自动更新');
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 7.25 CNY');
    await expect(panelEl.getByLabel('参考汇率')).toHaveValue('7.25');
    expect(calls).toEqual([]);

    /* ---------- Restore auto success (primary provider) ---------- */
    await dismissToasts(page);
    await panelEl.getByRole('button', { name: '恢复自动汇率' }).click();
    const restoreOk = page
      .getByRole('status')
      .filter({ hasText: '已恢复自动汇率 1 USD = 6.7084 CNY（ExchangeRate-API · 2026-12-21）' });
    await expect(restoreOk).toBeVisible();
    await expect(restoreOk).toContainText('每日自动更新已重新启用。');
    expect(calls).toEqual(['primary']);
    expect(await currencyState(page)).toMatchObject({
      code: 'CNY',
      cnyRateX10000: 67084,
      rateMode: 'auto',
      rateSource: 'auto',
      rateProvider: 'ExchangeRate-API',
      rateDate: '2026-12-21',
      rateFetchedOn: today,
      rateError: null,
    });
    await expect(page.getByTestId('fx-mode-badge')).toHaveText('自动更新 · 每日一次');
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 6.7084 CNY');
    await expect(page.getByTestId('fx-source-label')).toContainText('来源：ExchangeRate-API · 2026-12-21');
    await expect(page.getByTestId('fx-fetched-at')).toBeVisible();
    await expect(page.getByTestId('fx-rate-error')).toHaveCount(0);
    await expect(panelEl.getByRole('button', { name: '立即更新' })).toBeVisible();
    await expect(panelEl.getByRole('button', { name: '恢复自动汇率' })).toHaveCount(0);
    await expect(panelEl.getByLabel('参考汇率')).toHaveValue('6.7084');
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥6,708.40');

    /* ---------- Restore auto failure: keeps last value, switches auto with warning ---------- */
    await dismissToasts(page);
    await rateInput.fill('7.25');
    await panelEl.getByRole('button', { name: '应用汇率' }).click();
    await expect(page.getByTestId('fx-mode-badge')).toHaveText('手动汇率 · 已暂停自动更新');
    expect(calls).toEqual(['primary']); // manual apply did not fetch

    mode = 'allFail';
    await dismissToasts(page);
    await panelEl.getByRole('button', { name: '恢复自动汇率' }).click();
    const restoreFail = page.getByRole('alert').filter({ hasText: '未能恢复自动汇率' });
    await expect(restoreFail).toBeVisible();
    await expect(restoreFail).toContainText('自动汇率更新失败：返回数据缺少 USD/CNY 汇率');
    expect(calls).toEqual(['primary', 'primary', 'jsdelivr', 'frankfurter']);

    // Keeps manual value 7.25 but switches to auto mode with warning; rateSource stays manual until next success.
    expect(await currencyState(page)).toMatchObject({
      code: 'CNY',
      cnyRateX10000: 72500,
      rateMode: 'auto',
      rateSource: 'manual',
      rateProvider: null,
      rateDate: null,
      rateFetchedOn: today,
      rateError: '自动汇率更新失败：返回数据缺少 USD/CNY 汇率',
    });
    await expect(page.getByTestId('fx-mode-badge')).toHaveText('自动更新 · 每日一次');
    await expect(page.getByTestId('fx-current-rate')).toHaveText('1 USD = 7.25 CNY');
    await expect(page.getByTestId('fx-source-label')).toContainText('来源：手动设置');
    const restoreError = page.getByTestId('fx-rate-error');
    await expect(restoreError).toBeVisible();
    await expect(restoreError).toContainText('自动汇率更新失败：返回数据缺少 USD/CNY 汇率');
    await expect(restoreError).toContainText(
      '当前沿用上次汇率 1 USD = 7.25 CNY，可点击「立即更新」重试。',
    );
    await expect(panelEl.getByLabel('参考汇率')).toHaveValue('7.25');
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,250.00');
    await expect(panelEl.getByRole('button', { name: '立即更新' })).toBeVisible();
    await expect(panelEl.getByRole('button', { name: '恢复自动汇率' })).toHaveCount(0);
    const groupTitle = (await topbarGroup(page).getAttribute('title')) ?? '';
    expect(groupTitle).toContain('1 USD = 7.25 CNY（手动设置）· 仅折算显示，账本与录入仍以 USD 记账');
    expect(groupTitle).toContain('自动更新失败');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
