/**
 * Dashboard core spec — Phase 5 Trading Desk Cockpit (mock profile).
 *  - Onboarding empty state preserved (交易台总览 header, seed/create/import actions, no fake data).
 *  - Seed demo via real UI → unified hero (cash truth + ROI + cash cells + P&L ladder),
 *    cumulative chart series switch, Daily P&L Tape (8-row viewport, expand scroll, extremes,
 *    zero-axis bars, aria breakdown), date presets + custom validation, recent activity.
 *  - Unknown account detail id keeps the graceful not-found state.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dismissToasts,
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

test.describe('Dashboard — Trading Desk Cockpit (mock)', () => {
  test('onboarding -> seed -> hero/ladder, cumulative series, Daily P&L Tape expand, date presets/custom, activity', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await waitForSettled(page);
    const main = page.locator('main');

    /* ---------- 1. Onboarding empty state (no fake data) ---------- */
    await expect(page.getByRole('heading', { name: '交易台总览' })).toBeVisible();
    await expect(main.locator('header').first()).toContainText('TRADING DESK · OVERVIEW');
    const seedBtn = main.getByRole('button', { name: /载入示例数据/ }).first();
    await expect(seedBtn).toBeVisible();
    await expect(main).toContainText('已落袋净收益 = 实际到账出金 − 已支付成本');
    await expect(main.getByRole('link', { name: /新建机构/ }).first()).toBeVisible();
    await expect(main.getByTestId('cash-net')).toHaveCount(0);
    await expect(main).not.toContainText('回本');

    /* ---------- 2. Seed demo through the real UI flow ---------- */
    await seedBtn.click();
    await expect(main.getByTestId('cash-net')).toBeVisible();
    await waitForSettled(page);
    await dismissToasts(page);

    // Header: title + meta line; inline marketing subtitle removed.
    await expect(page.getByRole('heading', { name: '交易台总览' })).toBeVisible();
    await expect(main.locator('header').first()).toContainText('金额单位 USD');
    await expect(main.locator('header').first()).toContainText('账号与动态不随区间变化');
    await expect(main.locator('header').first()).not.toContainText('从交易表现到实际落袋');

    /* ---------- 3. Unified hero: cash truth + ROI + cells + P&L ladder ---------- */
    const hero = main.locator('section[aria-label="对账单：现金与交易业绩"]');
    await expect(hero).toBeVisible();
    await expect(hero.getByTestId('cash-net')).toHaveText('$0.00');
    await expect(hero.getByTestId('cash-roi')).toHaveText('—');
    await expect(hero).toContainText('暂无成本投入，无法计算 ROI');
    await expect(hero).toContainText('持平');
    await expect(hero).toContainText('CASH TRUTH · 已落袋现金');
    await expect(hero).toContainText('实际到账 $0.00');
    await expect(hero).toContainText('已支付成本 $0.00');
    await expect(hero).toContainText('已落袋 $0.00');
    await expect(hero).toContainText('实际到账出金');
    await expect(hero).toContainText('在途出金');
    await expect(hero).toContainText('待处理 · 未计现金');
    // Trading ladder adds up: 2,583.50 − 207.70 − 510.55 = 1,865.25 → 1,678.72 after 90% split.
    await expect(hero).toContainText('平仓盈亏');
    await expect(hero).toContainText('+$2,583.50');
    await expect(hero).toContainText('佣金');
    await expect(hero).toContainText('−$207.70');
    await expect(hero).toContainText('其他调整');
    await expect(hero).toContainText('−$510.55');
    await expect(hero).toContainText('手工收益');
    await expect(hero).toContainText('$0.00');
    await expect(hero).toContainText('分成前交易净盈亏');
    await expect(hero).toContainText('+$1,865.25');
    await expect(hero).toContainText('分成影响');
    await expect(hero).toContainText('−$186.53');
    await expect(hero).toContainText('分成后交易净收益');
    await expect(hero).toContainText('+$1,678.72');
    // Costs = 0: the duplicate "净收益（扣成本）" lines are hidden.
    await expect(hero).not.toContainText('分成前净收益（扣成本）');
    await expect(hero).not.toContainText('分成后净收益（扣成本）');
    // Trading day stats (11 days, 7 wins / 4 losses) with accessible summary.
    const dayStats = hero.locator('[aria-label="交易天数 11，盈利天数 7，亏损天数 4"]');
    await expect(dayStats).toBeVisible();
    await expect(dayStats).toContainText(/11\s*交易日/);
    await expect(dayStats).toContainText(/7\s*盈/);
    await expect(dayStats).toContainText(/4\s*亏/);
    await expect(hero.getByRole('button', { name: '查看现金 ROI 与口径说明' })).toBeVisible();

    /* ---------- 4. Accounts & firms panel (single firm: no firm strip) ---------- */
    const accountsPanel = panel(page, '账号与机构');
    await expect(accountsPanel).toBeVisible();
    await expect(accountsPanel).not.toContainText('机构摘要');
    await expect(accountsPanel).toContainText('按分成后净收益排序 · 历史累计不随区间变化');
    const apexLink = accountsPanel.locator('a[href^="#/accounts/"]').filter({ hasText: /Apex 50K/ }).first();
    await expect(apexLink).toContainText('Funded');
    await expect(apexLink).toContainText('90%');
    await expect(apexLink).toContainText('Apex Trader Funding');
    await expect(apexLink).toContainText('Funded 50K');
    await expect(apexLink).toContainText('$0.00');
    await expect(apexLink).toContainText('+$1,865.25');
    await expect(apexLink).toContainText('+$1,678.72');
    await expect(apexLink).toContainText('$51,865.25');
    await expect(accountsPanel).toContainText('共 1 个账号');
    await expect(accountsPanel.getByRole('link', { name: '全部账号' })).toHaveAttribute('href', '#/accounts');

    /* ---------- 5. Cumulative chart: series switch, zero tick ---------- */
    const chart = panel(page, '累计走势');
    const seriesRadio = (name: RegExp) => chart.getByRole('radio', { name });
    // Series switch legend dots: 现金累计 amber, 分成前 blue, 分成后 teal; main value stays neutral ink.
    const legendDots = await chart
      .locator('[role="radio"] span[aria-hidden="true"]')
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
    expect(legendDots).toEqual(['rgb(230, 180, 92)', 'rgb(127, 180, 255)', 'rgb(143, 211, 208)']);
    await expect(chart.getByTestId('chart-final-value')).toHaveClass(/text-ink/);
    await expect(chart.getByTestId('chart-final-value')).not.toHaveClass(/text-profit|text-loss/);
    // Seed-only (no cash flow activity yet) defaults to post-split trading P&L.
    await expect(seriesRadio(/交易累计 · 分成后/)).toHaveAttribute('aria-checked', 'true');
    await expect(chart.getByTestId('chart-series-label')).toHaveText('期末累计 · 交易累计 · 分成后');
    await expect(chart.getByTestId('chart-final-value')).toHaveText('+$1,678.72');
    const chartCanvas = chart.getByTestId('cumulative-chart');
    await expect(chartCanvas).toHaveAttribute('data-chart-state', 'continuous');
    await expect(chartCanvas).toHaveAttribute('aria-label', /期末累计 \+\$1,678\.72/);
    await expect(chart).toContainText('连续日历轴 · 按当前区间累计');
    await expect(chart).toContainText('20 个自然日');
    // Weekend gaps are < 10 days: no folding and no fold controls on the seed range.
    await expect(chart.getByTestId('chart-fold-controls')).toHaveCount(0);
    await expect(chart.getByTestId('chart-fold-band')).toHaveCount(0);
    // No duplicated 区间变动 block in the visible chart panel.
    expect((await chart.innerText()).replace(/\s+/g, ' ')).not.toContain('区间变动');

    await seriesRadio(/交易累计 · 分成前/).click();
    await expect(seriesRadio(/交易累计 · 分成前/)).toHaveAttribute('aria-checked', 'true');
    await expect(chart.getByTestId('chart-series-label')).toHaveText('期末累计 · 交易累计 · 分成前');
    await expect(chart.getByTestId('chart-final-value')).toHaveText('+$1,865.25');
    await expect(chartCanvas).toHaveAttribute('aria-label', /期末累计 \+\$1,865\.25/);

    // All-flat cash series on seed: compact holding state (no zero-line chart, ticks or fold controls).
    await seriesRadio(/现金累计/).click();
    await expect(seriesRadio(/现金累计/)).toHaveAttribute('aria-checked', 'true');
    await expect(chart.getByTestId('chart-series-label')).toHaveText('期末累计 · 现金累计');
    await expect(chart.getByTestId('chart-final-value')).toHaveText('$0.00');
    await expect(chartCanvas).toHaveAttribute('data-chart-state', 'flat');
    await expect(chartCanvas).toHaveAttribute('aria-label', /期末累计 \$0\.00/);
    await expect(chartCanvas).toContainText('所选区间该口径无变动');
    await expect(chartCanvas).toContainText('「现金累计」全区间累计均保持不变。');
    await expect(chart).toContainText('虚线：零值基准');
    await expect(chart.getByTestId('cumulative-x-tick')).toHaveCount(0);
    await expect(chart.getByTestId('chart-fold-controls')).toHaveCount(0);

    // Back to post-split; zero tick is "$0" in USD mode.
    await seriesRadio(/交易累计 · 分成后/).click();
    await expect(chart.getByTestId('chart-final-value')).toHaveText('+$1,678.72');
    await expect(chartCanvas).toHaveAttribute('data-chart-state', 'continuous');
    const cumulativeZero = chart.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]');
    await expect(cumulativeZero).toHaveCount(1);
    await expect(cumulativeZero).toHaveText('$0');

    /* ---------- 6. Daily P&L Tape: default 8 rows, expand to 11 inside fixed viewport ---------- */
    const tape = panel(page, '每日盈亏 Tape');
    await expect(tape).toBeVisible();
    await expect(tape).toContainText('按交易日倒序');
    expect(await tape.innerText()).not.toContain('发散条以零轴为中心');
    await expect(tape).toContainText('共 11 个交易日');
    await expect(tape).toContainText('盈利 7');
    await expect(tape).toContainText('亏损 4');
    await expect(tape).toContainText('最大盈利日');
    await expect(tape).toContainText('12/03');
    await expect(tape).toContainText('+$537.80');
    await expect(tape).toContainText('最大亏损日');
    await expect(tape).toContainText('12/11');
    await expect(tape).toContainText('−$490.27');

    const tapeRows = tape.getByTestId('tape-row');
    const expandBtn = tape.getByRole('button', { name: '展开全部 11 天' });
    const tapeList = tape.getByTestId('tape-list');
    const tapeViewport = tape.getByTestId('tape-viewport');
    await expect(tapeRows).toHaveCount(8);
    await expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(expandBtn).toHaveAttribute('aria-controls', (await tapeList.getAttribute('id')) ?? '');
    const viewportBox = (await tapeViewport.boundingBox())!;
    expect(Math.abs(viewportBox.height - 336), 'fixed 8-row viewport (8 × 42px)').toBeLessThanOrEqual(2);

    // Newest-first row with zero-axis divergence bar, visible source marker and full aria/title breakdown.
    const firstRow = tapeRows.first();
    const firstLabel =
      '2026年12月21日（流水）：平仓 +$204.50，佣金 −$3.12，其他调整 $0.00，手工 $0.00，分成前 +$201.38，分成后 +$181.24';
    await expect(firstRow).toHaveAttribute('aria-label', firstLabel);
    await expect(firstRow).toHaveAttribute('title', firstLabel);
    await expect(firstRow).toContainText('12/21');
    await expect(firstRow).toContainText('流水');
    await expect(firstRow).toContainText('前 +$201.38');
    await expect(firstRow).toContainText('后 +$181.24');
    await expect(firstRow.locator('span[class*="bg-profit"]')).toHaveCount(1);
    const negativeRow = tapeRows.filter({ hasText: '12/17' });
    await expect(negativeRow).toContainText('前 −$13.98');
    await expect(negativeRow).toContainText('后 −$12.58');
    await expect(negativeRow.locator('span[class*="bg-loss"]')).toHaveCount(1);

    // Expand: all 11 rows render inside the same fixed viewport and scroll; footer stays outside.
    await expandBtn.click();
    await expect(tapeRows).toHaveCount(11);
    const collapseBtn = tape.getByRole('button', { name: '只看最近 8 天' });
    await expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(tape.getByTestId('tape-scroll-hint')).toHaveText('滚动查看全部 11 天');
    const listMetrics = await tapeList.evaluate((el) => ({
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
      overflowY: getComputedStyle(el).overflowY,
    }));
    expect(listMetrics.overflowY).toBe('auto');
    expect(Math.abs(listMetrics.clientHeight - 336), 'viewport height stays 8 rows when expanded').toBeLessThanOrEqual(2);
    expect(listMetrics.scrollHeight, 'expanded list has 11 scrollable rows').toBeGreaterThan(listMetrics.clientHeight);
    const rowHeights = await tapeRows.evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().height)),
    );
    expect(rowHeights).toHaveLength(11);
    expect(rowHeights.every((h) => Math.abs(h - 42) <= 1), `rows keep 42px height: ${rowHeights.join(',')}`).toBe(true);
    await expect(tape.getByTestId('tape-scroll-rail')).toBeVisible();
    // Footer is outside the scrolling viewport so it never covers a row.
    const footerBox = (await tape.getByTestId('tape-footer').boundingBox())!;
    const viewportBox2 = (await tapeViewport.boundingBox())!;
    expect(footerBox.y).toBeGreaterThanOrEqual(viewportBox2.y + viewportBox2.height - 1);
    // Scroll to bottom: last row (12/02) is fully visible inside the viewport.
    await tapeList.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect.poll(() => tapeList.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const lastRowBox = (await tapeRows.last().boundingBox())!;
    expect(lastRowBox.y).toBeGreaterThanOrEqual(viewportBox2.y - 1);
    expect(lastRowBox.y + lastRowBox.height).toBeLessThanOrEqual(viewportBox2.y + viewportBox2.height + 1);
    await expect(tapeRows.last()).toContainText('12/02');

    // Collapse back to the most recent 8 rows.
    await collapseBtn.click();
    await expect(tape.getByTestId('tape-row')).toHaveCount(8);
    await expect(tape.getByRole('button', { name: '展开全部 11 天' })).toHaveAttribute('aria-expanded', 'false');

    /* ---------- 7. Date presets + custom range + validation ---------- */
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
    await expect(hero.getByTestId('chart-final-value')).toHaveCount(0);
    await expect(hero).toContainText('+$1,678.72');

    // Custom range 2026-12-02..2026-12-04: 3 days, pre +$1,588.72, post +$1,429.85.
    await filter.getByRole('radio', { name: '自定义' }).click();
    await filter.getByLabel('自定义开始日期').fill('2026-12-02');
    await filter.getByLabel('自定义结束日期').fill('2026-12-04');
    await waitForSettled(page, 250);
    await expect(filter).toContainText('2026.12.02 – 2026.12.04');
    await expect(hero).toContainText('+$1,588.72');
    await expect(hero).toContainText('+$1,429.85');
    const restrictedStats = hero.locator('[aria-label="交易天数 3，盈利天数 3，亏损天数 0"]');
    await expect(restrictedStats).toBeVisible();
    await expect(restrictedStats).toContainText(/3\s*交易日/);
    await expect(panel(page, '每日盈亏 Tape').getByTestId('tape-row')).toHaveCount(3);
    // Accounts and activity do not change with the date range.
    await expect(panel(page, '账号与机构')).toContainText('Apex 50K');
    await expect(panel(page, '最近动态')).toContainText('导入 Tradovate 报表');

    // Invalid custom range surfaces an alert and keeps the last valid range.
    await filter.getByLabel('自定义开始日期').fill('2026-12-10');
    await expect(filter.getByRole('alert')).toContainText('开始日期不能晚于结束日期');
    await expect(filter).toContainText('2026.12.02 – 2026.12.04');
    await expect(hero).toContainText('+$1,588.72');
    await filter.getByRole('radio', { name: '全部' }).click();
    await waitForSettled(page, 250);
    await expect(filter).toContainText('全部时间');
    await expect(hero).toContainText('+$1,678.72');

    /* ---------- 8. Recent activity: import impact is +$1,865.25, not 4,448.75 ---------- */
    const activity = panel(page, '最近动态');
    await expect(activity).toContainText('最新 4 条 · 不随区间变化');
    await expect(activity).toContainText('导入 Tradovate 报表');
    await expect(activity).toContainText('+$1,865.25');
    await expect(activity).toContainText('Performance.csv');
    await expect(activity).toContainText('Cash History.csv');
    await expect(activity).not.toContainText('+$4,448.75');
    await expect(activity).not.toContainText('4,448.75');
    await expect(activity.getByRole('link', { name: '全部' })).toHaveAttribute('href', '#/cash');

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
