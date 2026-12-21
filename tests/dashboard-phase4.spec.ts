/**
 * Phase 4 dashboard spec (mock profile).
 *  - Single firm: 机构表现 panel hidden, account watchlist spans the full content row.
 *    Multi-firm (2 firms): 机构表现 panel shown and the watchlist shares the row.
 *  - 最近动态 capped at 4 items with header link 全部 → #/cash.
 *  - Trading performance panel is side-by-side at lg (1024) and stacked at 768.
 *  - Old duplicate payback footnote removed.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dismissToasts,
  mockCall,
  navigateHash,
  openApp,
  panel,
  resetMockState,
  waitForSettled,
} from './helpers';

async function seedDemo(page: Page): Promise<void> {
  await openApp(page, '#/');
  await resetMockState(page);
  await waitForSettled(page);
  await page.locator('main').getByRole('button', { name: /载入示例数据/ }).first().click();
  await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
  await waitForSettled(page);
  await dismissToasts(page);
}

test.describe('Dashboard Phase 4 — single-firm layout, activity cap, side-by-side trading panel (mock)', () => {
  test('single firm hides 机构表现 and watchlist spans full row; 最近动态 capped at 4 with 全部 link; side-by-side at 1024, stacked at 768', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const main = page.locator('main');
    const accId = (await mockCall<Array<{ id: string }>>(page, 'list_accounts'))[0].id;

    // Add 4 more activities (2 costs, 1 manual P&L, 1 pending payout) → 5 total (1 import + 4).
    await mockCall(page, 'save_cost', { accountId: accId, category: 'reset', amountCents: 12500, incurredOn: '2026-12-05', note: '重置费用' });
    await mockCall(page, 'save_cost', { accountId: accId, category: 'data', amountCents: 4900, incurredOn: '2026-12-08', note: '数据费' });
    await mockCall(page, 'save_manual_pnl', { accountId: accId, tradeDate: '2026-12-20', amountCents: 12345, note: '手工收益' });
    await mockCall(page, 'save_payout', { accountId: accId, requestedOn: '2026-12-20', status: 'pending', grossCents: 50000, note: '出金申请' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSettled(page);

    /* ---------- Single firm: no 机构表现, watchlist full-width ---------- */
    await expect(main.getByRole('heading', { name: '机构表现' })).toHaveCount(0);
    const watchlist = panel(page, '账号观察');
    await expect(watchlist).toBeVisible();
    const mainBox = (await main.boundingBox())!;
    const watchBox = (await watchlist.boundingBox())!;
    expect(watchBox.width, 'single-firm watchlist spans the full content row').toBeGreaterThan(
      mainBox.width * 0.9,
    );
    // Old duplicate payback footnote is gone (payback card shows the equation instead).
    await expect(main).not.toContainText('成本不参与分成；回本只看实际到账净额与已支付总成本');

    /* ---------- 最近动态 capped at 4 with header link 全部 → #/cash ---------- */
    const activity = panel(page, '最近动态');
    await expect(activity).toContainText('最新 4 条记录');
    await expect(activity.locator('time')).toHaveCount(4);
    const allLink = activity.getByRole('link', { name: '全部' });
    await expect(allLink).toBeVisible();
    await expect(allLink).toHaveAttribute('href', '#/cash');
    // 5 activities exist in the dashboard data, only the newest 4 are rendered: the oldest
    // (the 2026-12-05 重置费用 cost) is dropped by the cap, the other 4 are visible.
    const dashData = await mockCall<{ recentActivity: Array<{ date: string; title: string; detail: string }> }>(
      page,
      'get_dashboard',
      {},
    );
    expect(dashData.recentActivity).toHaveLength(5);
    await expect(activity).not.toContainText('重置费用');
    await expect(activity).toContainText('导入 Tradovate 报表');
    await expect(activity).toContainText('数据 / 平台费');
    await expect(activity).toContainText('手工收益');
    await allLink.click();
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#/cash');
    await expect(page.getByRole('heading', { name: '资金流水', level: 1 })).toBeVisible();
    await navigateHash(page, '#/');
    await waitForSettled(page);

    /* ---------- Trading performance: side-by-side at 1024 (lg), stacked at 768 ---------- */
    const perf = main.locator('[aria-label="交易业绩"]');
    const measure = async () => {
      const pre = (await perf.getByText('分成前交易净盈亏', { exact: true }).first().boundingBox())!;
      const mix = (await perf.getByText('盈亏构成', { exact: true }).first().boundingBox())!;
      return { pre, mix };
    };
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(350);
    const at1024 = await measure();
    expect(at1024.mix.x, '盈亏构成 sits to the right of the pre/post block at 1024').toBeGreaterThan(
      at1024.pre.x + 150,
    );
    expect(Math.abs(at1024.mix.y - at1024.pre.y), 'both columns share the same top row at 1024').toBeLessThan(80);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);

    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(400);
    const at768 = await measure();
    expect(at768.mix.y, '盈亏构成 stacks below the pre/post block at 768').toBeGreaterThan(at768.pre.y + 120);
    expect(Math.abs(at768.mix.x - at768.pre.x), 'stacked layout aligns on the left at 768').toBeLessThan(24);

    /* ---------- Multi-firm: 机构表现 appears and the watchlist shares the row ---------- */
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);
    await mockCall(page, 'save_firm', { name: 'Second Firm', defaultSplitBps: 8000, notes: '' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSettled(page);
    const firmsPanel = main.locator('section').filter({ has: page.locator('h2', { hasText: '机构表现' }) }).first();
    await expect(firmsPanel).toBeVisible();
    await expect(firmsPanel).toContainText('Second Firm');
    const watchBoxMulti = (await panel(page, '账号观察').boundingBox())!;
    const mainBoxMulti = (await main.boundingBox())!;
    expect(watchBoxMulti.width, 'multi-firm watchlist no longer spans the full row').toBeLessThan(
      mainBoxMulti.width * 0.82,
    );
    expect(watchBoxMulti.width).toBeLessThan(watchBox.width);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
