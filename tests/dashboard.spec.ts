/**
 * Dashboard feature spec (mock profile).
 * Covers: onboarding empty state, seed demo via real UI, sample totals, chart
 * series switching, date-filter presets, recent activity import impact.
 */
import { expect, test } from '@playwright/test';
import {
  attachDiagnostics,
  openApp,
  panel,
  resetMockState,
  waitForSettled,
} from './helpers';

test.describe('Dashboard (mock)', () => {
  test('onboarding empty -> 载入示例数据 -> totals, chart series, date presets, recent activity', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await waitForSettled(page);
    const main = page.locator('main');

    /* ---------- 1. Onboarding empty state (no fake data) ---------- */
    await expect(page.getByRole('heading', { name: '收益总览' })).toBeVisible();
    const seedBtn = main.getByRole('button', { name: /载入示例数据/ }).first();
    await expect(seedBtn).toBeVisible();
    await expect(main).toContainText('已落袋净收益 = 实际到账出金 − 已支付成本');
    await expect(main.getByRole('link', { name: /新建机构/ }).first()).toBeVisible();
    // No dashboard data view before seeding.
    await expect(main.getByTestId('cash-net')).toHaveCount(0);

    /* ---------- 2. Seed demo through the real UI flow ---------- */
    await seedBtn.click();
    await expect(main.getByTestId('cash-net')).toBeVisible();
    await waitForSettled(page);

    // 已落袋净收益 $0.00 (no payouts/costs yet)
    await expect(main.getByTestId('cash-net')).toHaveText('$0.00');

    // 交易业绩: 分成前 $1,865.25 → 分成后 $1,678.72, 11 trading days, 7 profit / 4 loss
    const perf = main.locator('[aria-label="交易业绩"]');
    await expect(perf).toContainText('分成前交易净盈亏');
    await expect(perf).toContainText('+$1,865.25');
    await expect(perf).toContainText('分成后交易净收益');
    await expect(perf).toContainText('+$1,678.72');
    await expect(perf).toContainText(/交易天数\s*11\s*天/);
    await expect(perf).toContainText(/盈利天数\s*7\s*天/);
    await expect(perf).toContainText(/亏损天数\s*4\s*天/);
    // Breakdown adds up: 2,583.50 − 207.70 − 510.55 = 1,865.25
    await expect(perf).toContainText('+$2,583.50');
    await expect(perf).toContainText('−$207.70');
    await expect(perf).toContainText('−$510.55');

    // Account watchlist: Apex 50K / Funded / 90% / pre → post / balance $51,865.25
    const apexRow = main.getByRole('row', { name: /Apex 50K/ });
    await expect(apexRow).toContainText('Funded');
    await expect(apexRow).toContainText('90%');
    await expect(apexRow).toContainText('+$1,865.25');
    await expect(apexRow).toContainText('+$1,678.72');
    await expect(apexRow).toContainText('$51,865.25');

    // Cash truth should not double-count performance: 已落袋 stays $0.00.
    const cashPanel = main.locator('[aria-label="现金真相与回本进度"]');
    await expect(cashPanel).toContainText('已落袋净收益');

    /* ---------- 3. Cumulative chart series switch ---------- */
    const chart = main.locator('section').filter({ hasText: '累计走势' }).first();
    const seriesRadio = (name: RegExp) => main.getByRole('radio', { name });
    // Default: 交易累计 · 分成后 (post) shows +$1,678.72 as 期末累计
    await expect(seriesRadio(/交易累计 · 分成后/)).toHaveAttribute('aria-checked', 'true');
    await expect(chart).toContainText('期末累计 · 交易累计 · 分成后');
    await expect(chart).toContainText('+$1,678.72');

    await seriesRadio(/交易累计 · 分成前/).click();
    await expect(seriesRadio(/交易累计 · 分成前/)).toHaveAttribute('aria-checked', 'true');
    await expect(chart).toContainText('期末累计 · 交易累计 · 分成前');
    await expect(chart.locator('[aria-label^="累计走势图"]')).toHaveAttribute(
      'aria-label',
      /期末累计 \+\$1,865\.25/,
    );

    await seriesRadio(/现金累计/).click();
    await expect(seriesRadio(/现金累计/)).toHaveAttribute('aria-checked', 'true');
    await expect(chart).toContainText('期末累计 · 现金累计');
    await expect(chart.locator('[aria-label^="累计走势图"]')).toHaveAttribute(
      'aria-label',
      /期末累计 \$0\.00/,
    );

    // Back to post-split.
    await seriesRadio(/交易累计 · 分成后/).click();
    await expect(chart).toContainText('+$1,678.72');

    // Cumulative chart: zero tick is "$0" in USD mode (data-axis-zero marker).
    const cumulativeZero = main.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]');
    await expect(cumulativeZero).toHaveCount(1);
    await expect(cumulativeZero).toHaveText('$0');

    // Daily P&L chart: y-axis ticks, zero baseline, max-profit/max-loss day callouts.
    const dailyChart = main.getByTestId('daily-pnl-chart');
    const dailyTicks = dailyChart.getByTestId('daily-axis-tick');
    expect(await dailyTicks.count()).toBeGreaterThanOrEqual(3);
    await expect(dailyChart.locator('[data-testid="daily-axis-tick"][data-axis-zero="true"]')).toHaveText('$0');
    await expect(dailyTicks.filter({ hasText: '−$500' })).toHaveCount(1);
    await expect(dailyTicks.filter({ hasText: '$1K' })).toHaveCount(1);
    const extremes = main.getByTestId('daily-extremes');
    await expect(extremes).toContainText('最大盈利日');
    await expect(extremes).toContainText('12/03');
    await expect(extremes).toContainText('+$537.80');
    await expect(extremes).toContainText('最大亏损日');
    await expect(extremes).toContainText('12/11');
    await expect(extremes).toContainText('−$490.27');

    // Bars expose pre/post values for keyboard users.
    const bars = main.getByRole('group', { name: /每日盈亏柱状图/ }).getByRole('button');
    await expect(bars).toHaveCount(11);
    await expect(bars.first()).toHaveAttribute('aria-label', /2026年12月2日，分成前 \+\$533\.02，分成后 \+\$479\.72/);

    /* ---------- 4. Date-filter presets change the range label & numbers ---------- */
    const filter = page.locator('section[aria-label="日期筛选"]');
    await expect(filter).toContainText('全部时间');
    await filter.getByRole('radio', { name: '本月' }).click();
    await waitForSettled(page, 200);
    const rangeText = async () => (await filter.innerText()).replace(/\s+/g, ' ');
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    await expect(filter).toContainText(`${y}.${m}.01 – ${y}.${m}.${d}`);

    await filter.getByRole('radio', { name: '今年' }).click();
    await waitForSettled(page, 200);
    await expect(filter).toContainText(`${y}.01.01 – ${y}.${m}.${d}`);

    await filter.getByRole('radio', { name: '近30天' }).click();
    await waitForSettled(page, 200);
    const label30 = await rangeText();
    expect(label30).toMatch(/\d{4}\.\d{2}\.\d{2} – \d{4}\.\d{2}\.\d{2}/);
    await expect(filter).not.toContainText(`${y}.01.01 – ${y}.${m}.${d}`);

    await filter.getByRole('radio', { name: '全部' }).click();
    await waitForSettled(page, 200);
    await expect(filter).toContainText('全部时间');
    await expect(perf).toContainText('+$1,865.25');

    // Custom range 2026-12-02..2026-12-04: 3 days, pre 1,588.72, post 1,429.85
    await filter.getByRole('radio', { name: '自定义' }).click();
    await filter.getByLabel('自定义开始日期').fill('2026-12-02');
    await filter.getByLabel('自定义结束日期').fill('2026-12-04');
    await waitForSettled(page, 250);
    await expect(filter).toContainText('2026.12.02 – 2026.12.04');
    await expect(perf).toContainText('+$1,588.72');
    await expect(perf).toContainText('+$1,429.85');
    await expect(perf).toContainText(/交易天数\s*3\s*天/);

    // Invalid custom range surfaces an alert and keeps the last valid range.
    await filter.getByLabel('自定义开始日期').fill('2026-12-10');
    await filter.getByLabel('自定义结束日期').fill('2026-12-04');
    await expect(filter.getByRole('alert')).toContainText('开始日期不能晚于结束日期');
    await filter.getByRole('radio', { name: '全部' }).click();
    await waitForSettled(page, 250);

    /* ---------- 5. Recent activity: import impact is +$1,865.25, not 4,448.75 ---------- */
    const activity = panel(page, '最近动态');
    await expect(activity).toContainText('导入 Tradovate 报表');
    await expect(activity).toContainText('+$1,865.25');
    await expect(activity).toContainText('Performance.csv');
    await expect(activity).toContainText('Cash History.csv');
    await expect(activity).not.toContainText('+$4,448.75');
    await expect(activity).not.toContainText('4,448.75');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('unknown account detail id shows a graceful not-found state with back link', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await openApp(page, '#/accounts/does-not-exist');
    await waitForSettled(page);
    const main = page.locator('main');
    await expect(main).toContainText(/账号不存在|未找到/);
    await expect(main.getByRole('link', { name: /返回账号列表|账号/ }).first()).toBeVisible();
    await expect(page.getByText('页面渲染出现异常')).toHaveCount(0);
    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
