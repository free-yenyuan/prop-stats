/**
 * Display currency USD ⇄ CNY spec (mock profile).
 *  - Default USD; topbar 显示货币 group (≥1024) with aria-pressed $ USD / ¥ CNY.
 *  - CNY at 7.2: $1,865.25 → ¥13,429.80; $1,678.72 → ¥12,086.78; balance $51,865.25 →
 *    ¥373,429.80 on dashboard, accounts, account detail and cash; cash summary currency
 *    note; ledger header 金额 (CNY); cost input stays "$ / USD" with CNY preview, and the
 *    saved ledger amount stays USD cents (60000).
 *  - Persistence in localStorage 'propstats.currency.v1' across reload; switching back to
 *    USD restores the exact USD formatting while the ledger stays untouched.
 *  - Settings 显示货币 panel: rate editor with live preview, apply 7.25 (¥13,523.06 /
 *    ¥12,170.72 / −¥4,350.00 for $600), validation, restore default 7.2, persistence.
 *  - Topbar switch: segmented group at ≥640 (1440 / 1024 / 768), compact single button <640
 *    (600), with no header overflow. (Phase 4: Oil UI moved the group breakpoint from lg to sm.)
 */
import { expect, test, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dismissToasts,
  navigateHash,
  openApp,
  panel,
  resetMockState,
  waitForApp,
  waitForSettled,
} from './helpers';

async function mockCall<T>(page: Page, command: string, args: unknown = {}): Promise<T> {
  return (await page.evaluate(
    async ({ cmd, a }) => {
      const mod = (await import(/* @vite-ignore */ '/src/lib/mock.ts')) as {
        mockDispatch: (command: string, args: unknown) => Promise<unknown>;
      };
      return mod.mockDispatch(cmd, a);
    },
    { cmd: command, a: args },
  )) as T;
}

const topbarGroup = (page: Page) =>
  page.locator('header').first().getByRole('group', { name: '显示货币' });

async function htmlCurrency(page: Page): Promise<string | undefined> {
  return page.evaluate(() => document.documentElement.dataset.displayCurrency);
}

async function currencyStorage(page: Page): Promise<{ code: string; cnyRateX10000: number } | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('propstats.currency.v1');
    return raw ? (JSON.parse(raw) as { code: string; cnyRateX10000: number }) : null;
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

test.describe('Display currency USD/CNY (mock)', () => {
  test('default USD -> CNY at 7.2 across pages; USD-backed cost input with CNY preview; persists; back to USD', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const main = page.locator('main');

    /* ---------- 1. Default USD ---------- */
    expect(await htmlCurrency(page)).toBe('USD');
    expect(await currencyStorage(page)).toBeNull();
    await expect(topbarGroup(page)).toBeVisible();
    await expect(topbarGroup(page).getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true');
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('button', { name: /切换显示货币，当前/ })).toBeHidden();
    const perf = main.locator('[aria-label="交易业绩"]');
    await expect(perf).toContainText('+$1,865.25');
    await expect(perf).toContainText('+$1,678.72');
    await expect(main.getByRole('row', { name: /Apex 50K/ })).toContainText('$51,865.25');

    /* ---------- 2. Switch to CNY at default 7.2 ---------- */
    await topbarGroup(page).getByRole('button', { name: 'CNY' }).click();
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'true');
    await expect(topbarGroup(page).getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'false');
    expect(await htmlCurrency(page)).toBe('CNY');
    expect(await currencyStorage(page)).toEqual({ code: 'CNY', cnyRateX10000: 72000 });
    await waitForSettled(page, 200);

    // Dashboard: meta note + expected CNY numbers.
    await expect(main).toContainText('显示 CNY · 1 USD = 7.2 CNY · 账本以 USD 记账');
    await expect(perf).toContainText('+¥13,429.80');
    await expect(perf).toContainText('+¥12,086.78');
    await expect(perf).not.toContainText('+$1,865.25');
    await expect(perf).not.toContainText('+$1,678.72');
    await expect(main.getByTestId('cash-net')).toHaveText('¥0.00');
    // Axis zero ticks follow the display currency (cumulative + daily charts).
    const cnyCumulativeZero = main.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]');
    await expect(cnyCumulativeZero).toHaveCount(1);
    await expect(cnyCumulativeZero).toHaveText('¥0');
    const cnyDailyZero = main.locator(
      '[data-testid="daily-pnl-chart"] [data-testid="daily-axis-tick"][data-axis-zero="true"]',
    );
    await expect(cnyDailyZero).toHaveCount(1);
    await expect(cnyDailyZero).toHaveText('¥0');
    const watchRow = main.getByRole('row', { name: /Apex 50K/ });
    await expect(watchRow).toContainText('+¥13,429.80');
    await expect(watchRow).toContainText('+¥12,086.78');
    await expect(watchRow).toContainText('¥373,429.80');
    // Daily table row 12/21 (recent 8 days): 201.38 → 1,449.94 CNY; 181.24 → 1,304.93 CNY.
    const recentRow = panel(page, '每日盈亏').locator('table').getByRole('row').filter({ hasText: '12/21' });
    await expect(recentRow).toContainText('+¥1,449.94');
    await expect(recentRow).toContainText('+¥1,304.93');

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
    await expect(note).toHaveText('显示货币 CNY · 1 USD = 7.2 CNY · 账本以 USD 记账');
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
    expect(await currencyStorage(page)).toEqual({ code: 'CNY', cnyRateX10000: 72000 });
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('main').getByTestId('cash-summary-currency')).toHaveText(
      '显示货币 CNY · 1 USD = 7.2 CNY · 账本以 USD 记账',
    );
    await expect(page.locator('main').locator('[data-metric="costs"]')).toContainText(/已支付成本\s*¥4,320\.00/);

    /* ---------- 8. Switch back to USD: exact USD formatting, ledger still USD cents ---------- */
    await topbarGroup(page).getByRole('button', { name: 'USD' }).click();
    await expect(topbarGroup(page).getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true');
    expect(await htmlCurrency(page)).toBe('USD');
    expect(await currencyStorage(page)).toEqual({ code: 'USD', cnyRateX10000: 72000 });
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
    const perfUsd = dashMain.locator('[aria-label="交易业绩"]');
    await expect(perfUsd).toContainText('+$1,865.25');
    await expect(perfUsd).toContainText('+$1,678.72');
    await expect(perfUsd).not.toContainText('¥13,429.80');
    await expect(dashMain.getByTestId('cash-net')).toHaveText('−$600.00');
    // The $600 cost was recorded without an account (机构级成本): global cash truth −$600.00,
    // while the Apex 50K watchlist row keeps its own $0.00 已落袋 and $51,865.25 balance.
    const apexUsd = dashMain.getByRole('row', { name: /Apex 50K/ });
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

  test('settings 显示货币 panel: rate 7.25 preview/apply/validation/restore, persistence, topbar switch at 1440/1024/768', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);

    // Switch to CNY at 7.2, then open Settings.
    await topbarGroup(page).getByRole('button', { name: 'CNY' }).click();
    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    const panelEl = page.getByTestId('currency-panel');
    await expect(panelEl).toBeVisible();
    await expect(panelEl).toContainText('显示货币');
    // Phase 4 (Oil UI): deduped copy — one explanation line + one note; old repeated bullets removed.
    await expect(panelEl).toContainText('账本与录入始终以 USD 记账');
    await expect(panelEl).toContainText('CNY 金额 = USD 金额 × 参考汇率，逐项四舍五入到分');
    await expect(panelEl).not.toContainText('顶部栏可随时切换 USD / CNY');
    await expect(panelEl).not.toContainText('录入、编辑、导入与保存的数据保持 USD 分值不变');
    await expect(panelEl).toContainText('按 Enter 可应用；汇率仅保存在本机并用于展示折算，不会写入账本。');
    await expect(panelEl.getByRole('radio', { name: /CNY/ })).toHaveAttribute('aria-checked', 'true');
    await expect(panelEl.getByRole('radio', { name: /USD/ })).toHaveAttribute('aria-checked', 'false');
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

    /* ---------- Rate input 7.25: live preview before apply, storage untouched ---------- */
    const rateInput = panelEl.getByLabel('参考汇率');
    await expect(rateInput).toHaveValue('7.2');
    await rateInput.fill('7.25');
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,250.00');
    await expect(panelEl).toContainText('输入 7.25 待应用');
    await expect(panelEl).toContainText('按输入中的汇率 7.25 预览');
    await expect(panelEl).toContainText('点击「应用汇率」后生效');
    expect((await currencyStorage(page))?.cnyRateX10000).toBe(72000);

    await dismissToasts(page);
    await panelEl.getByRole('button', { name: '应用汇率' }).click();
    await expect(page.getByText('汇率已应用').first()).toBeVisible();
    expect(await currencyStorage(page)).toEqual({ code: 'CNY', cnyRateX10000: 72500 });
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,250.00');
    await expect(panelEl).toContainText('按已应用汇率 7.25 折算');
    await expect(panelEl).not.toContainText('待应用');
    // Restore-default button is enabled once the rate differs from 7.2.
    await expect(panelEl.getByRole('button', { name: '恢复默认 7.2' })).toBeEnabled();

    // Dashboard at 7.25: ¥13,523.06 / ¥12,170.72 / balance ¥376,023.06.
    await dismissToasts(page);
    await navigateHash(page, '#/');
    await waitForSettled(page);
    const main = page.locator('main');
    await expect(main).toContainText('显示 CNY · 1 USD = 7.25 CNY · 账本以 USD 记账');
    const perf = main.locator('[aria-label="交易业绩"]');
    await expect(perf).toContainText('+¥13,523.06');
    await expect(perf).toContainText('+¥12,170.72');
    await expect(perf).not.toContainText('¥13,429.80');
    const watchRow = main.getByRole('row', { name: /Apex 50K/ });
    await expect(watchRow).toContainText('¥376,023.06');
    await expect(watchRow).toContainText('+¥13,523.06');
    await expect(watchRow).toContainText('+¥12,170.72');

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
      '显示货币 CNY · 1 USD = 7.25 CNY · 账本以 USD 记账',
    );

    /* ---------- Validation: invalid inputs never change the applied rate ---------- */
    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    const panelAgain = page.getByTestId('currency-panel');
    const rateInput2 = panelAgain.getByLabel('参考汇率');
    const tryApply = async (value: string, expectedError: string) => {
      await rateInput2.fill(value);
      await dismissToasts(page);
      await panelAgain.getByRole('button', { name: '应用汇率' }).click();
      await expect(panelAgain.getByRole('alert').first()).toContainText(expectedError);
      expect((await currencyStorage(page))?.cnyRateX10000).toBe(72500);
    };
    await tryApply('0.1', '汇率需在 0.5 到 20 之间');
    await tryApply('abc', '汇率最多保留 4 位小数');
    await tryApply('', '请输入汇率');

    /* ---------- Restore default 7.2 ---------- */
    await dismissToasts(page);
    await panelAgain.getByRole('button', { name: '恢复默认 7.2' }).click();
    await expect(page.getByText('已恢复默认汇率').first()).toBeVisible();
    expect(await currencyStorage(page)).toEqual({ code: 'CNY', cnyRateX10000: 72000 });
    await expect(rateInput2).toHaveValue('7.2');
    await expect(page.getByTestId('cny-rate-preview')).toHaveText('¥7,200.00');
    await expect(panelAgain.getByRole('button', { name: '恢复默认 7.2' })).toBeDisabled();

    // Persisted (code + rate) across a full reload; dashboard back to 7.2 numbers.
    await dismissToasts(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForApp(page);
    await waitForSettled(page);
    expect(await currencyStorage(page)).toEqual({ code: 'CNY', cnyRateX10000: 72000 });
    expect(await htmlCurrency(page)).toBe('CNY');
    await expect(panelAgain.getByLabel('参考汇率')).toHaveValue('7.2');
    await navigateHash(page, '#/');
    await waitForSettled(page);
    const perf2 = page.locator('main').locator('[aria-label="交易业绩"]');
    await expect(perf2).toContainText('+¥13,429.80');
    await expect(perf2).toContainText('+¥12,086.78');

    /* ---------- Topbar switch at 1440 / 1024 / 768 without overflow ---------- */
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

    // 1440: group visible, compact hidden.
    await expect(topbarGroup(page)).toBeVisible();
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /切换显示货币，当前/ })).toBeHidden();
    await noHeaderOverflow();

    // 1024: group still visible (≥1024), compact hidden.
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(350);
    await expect(topbarGroup(page)).toBeVisible();
    await expect(page.getByRole('button', { name: /切换显示货币，当前/ })).toBeHidden();
    await noHeaderOverflow();

    // 768 (≥640): the segmented group is still visible (Phase 4: breakpoint moved from lg to sm),
    // the compact toggle is hidden, and the topbar fits without overflow.
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(400);
    await expect(topbarGroup(page)).toBeVisible();
    await expect(page.getByRole('button', { name: /切换显示货币，当前/ })).toBeHidden();
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'true');
    await expect(topbarGroup(page).getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'false');
    await noHeaderOverflow();
    await expect(perf2).toContainText('+¥13,429.80');
    // Toggle CNY -> USD directly from the 768 group and back.
    await topbarGroup(page).getByRole('button', { name: 'USD' }).click();
    await expect(topbarGroup(page).getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true');
    expect(await htmlCurrency(page)).toBe('USD');
    await expect(perf2).toContainText('+$1,865.25');
    await expect(perf2).toContainText('+$1,678.72');
    await noHeaderOverflow();
    await topbarGroup(page).getByRole('button', { name: 'CNY' }).click();
    await expect(topbarGroup(page).getByRole('button', { name: 'CNY' })).toHaveAttribute('aria-pressed', 'true');
    expect(await htmlCurrency(page)).toBe('CNY');
    await expect(perf2).toContainText('+¥13,429.80');
    await noHeaderOverflow();

    // 600 (<640): group hidden, compact single toggle visible with aria-label reflecting the state.
    await page.setViewportSize({ width: 600, height: 900 });
    await page.waitForTimeout(400);
    await expect(topbarGroup(page)).toBeHidden();
    const compact = page.getByRole('button', { name: '切换显示货币，当前 CNY' });
    await expect(compact).toBeVisible();
    await noHeaderOverflow();
    // Compact toggles CNY -> USD -> CNY and updates formatting live.
    await compact.click();
    const compactUsd = page.getByRole('button', { name: '切换显示货币，当前 USD' });
    await expect(compactUsd).toBeVisible();
    expect(await htmlCurrency(page)).toBe('USD');
    expect((await currencyStorage(page))?.code).toBe('USD');
    await expect(perf2).toContainText('+$1,865.25');
    await expect(perf2).toContainText('+$1,678.72');
    await noHeaderOverflow();
    await compactUsd.click();
    await expect(page.getByRole('button', { name: '切换显示货币，当前 CNY' })).toBeVisible();
    expect(await htmlCurrency(page)).toBe('CNY');
    expect((await currencyStorage(page))?.code).toBe('CNY');
    await expect(perf2).toContainText('+¥13,429.80');
    await noHeaderOverflow();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
