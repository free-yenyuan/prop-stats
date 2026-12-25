/**
 * Phase 6 — cumulative chart idle-run folding (mock profile).
 *  - User scenario: 83 days (2026.10.01–12.22), first 77 days idle at $0, last 6 days
 *    active to +$2,978.04. Default folds the 77-day run; fold band/label/footer/subtitle/
 *    aria/fold controls appear; active segment width dominates; pointer hover and keyboard
 *    (Home/End/Arrow) reach day 0 + active days and show the folded-run tooltip; toggling
 *    完整时间轴 restores all 83 equal daily spacings; switching series/range resets to folded.
 *  - Flat state (all-zero cash series): compact message, no axes/ticks/fold controls.
 *  - Short gaps (seed weekend gaps; explicit 9-day leading gap) stay continuous / unfoldable;
 *    10 idle days cross the fold threshold.
 *  - Responsive 1440/1024/768 (USD + CNY): no horizontal overflow, no clipped/overlapping
 *    x-axis ticks or fold labels, toggle remains stable; multi-segment (3 bands) labels
 *    do not overlap.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dismissToasts,
  mockCall,
  openApp,
  panel,
  resetMockState,
  waitForSettled,
} from './helpers';

const FOLD_ENTRIES = [
  { date: '2026-12-17', amountCents: 40000 },
  { date: '2026-12-18', amountCents: 45000 },
  { date: '2026-12-19', amountCents: 50000 },
  { date: '2026-12-20', amountCents: 52000 },
  { date: '2026-12-21', amountCents: 55804 },
  { date: '2026-12-22', amountCents: 55000 },
];

const MULTI_ENTRIES = [
  { date: '2026-10-15', amountCents: 10000 },
  { date: '2026-11-20', amountCents: 25000 },
];

async function seedDemo(page: Page): Promise<void> {
  await openApp(page, '#/');
  await resetMockState(page);
  await waitForSettled(page);
  await page.locator('main').getByRole('button', { name: /载入示例数据/ }).first().click();
  await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
  await waitForSettled(page);
  await dismissToasts(page);
}

async function setCustomRange(page: Page, from: string, to: string): Promise<void> {
  const filter = page.locator('section[aria-label="日期筛选"]');
  await filter.getByRole('radio', { name: '自定义' }).click();
  await filter.getByLabel('自定义开始日期').fill(from);
  await filter.getByLabel('自定义结束日期').fill(to);
  await waitForSettled(page, 300);
}

async function seedManualScenario(page: Page, entries: typeof FOLD_ENTRIES): Promise<void> {
  await openApp(page, '#/');
  await resetMockState(page);
  await waitForSettled(page);
  const firm = await mockCall<{ id: string }>(page, 'save_firm', {
    name: 'Fold Scenario Capital',
    defaultSplitBps: 10000,
    notes: '',
  });
  const account = await mockCall<{ id: string }>(page, 'create_account', {
    firmId: firm.id,
    name: 'Fold Scenario 50K',
    sizeCents: 5_000_000,
    status: 'funded',
    openedOn: '2026-10-01',
    notes: '',
  });
  for (const entry of entries) {
    await mockCall(page, 'save_manual_pnl', {
      accountId: account.id,
      tradeDate: entry.date,
      amountCents: entry.amountCents,
      note: 'fold scenario',
    });
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
  await waitForSettled(page);
}

const chartPanel = (page: Page) => panel(page, '累计走势');
const chartOf = (page: Page) => chartPanel(page).getByTestId('cumulative-chart');
const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();

async function linePathXs(chart: Locator): Promise<number[]> {
  return chart.locator('svg path[fill="none"]:not([data-testid="chart-compare-line"])').first().evaluate((el) => {
    const d = el.getAttribute('d') ?? '';
    const xs: number[] = [];
    for (const m of d.matchAll(/([MLC])([^MLCZ]+)/g)) {
      const cmd = m[1];
      const nums = Array.from(m[2].matchAll(/-?[\d.]+/g)).map((n) => Number(n[0]));
      if (cmd === 'M' || cmd === 'L') {
        for (let i = 0; i + 1 < nums.length; i += 2) xs.push(nums[i]);
      } else if (cmd === 'C') {
        for (let i = 4; i + 1 < nums.length; i += 6) xs.push(nums[i]);
      }
    }
    return xs;
  });
}

async function xTickBoxes(chart: Locator): Promise<Array<{ date: string; left: number; right: number; top: number; bottom: number }>> {
  return chart.getByTestId('cumulative-x-tick').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        date: el.getAttribute('data-x-date') ?? '',
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
      };
    }),
  );
}

async function expectTicksClean(page: Page, chart: Locator): Promise<void> {
  const boxes = await xTickBoxes(chart);
  expect(boxes.length, 'x-axis ticks rendered').toBeGreaterThanOrEqual(2);
  const chartBox = (await chart.boundingBox())!;
  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    expect(b.left, `tick ${b.date} left inside chart`).toBeGreaterThanOrEqual(chartBox.x - 1);
    expect(b.right, `tick ${b.date} right inside chart`).toBeLessThanOrEqual(chartBox.x + chartBox.width + 1);
    expect(b.bottom, `tick ${b.date} bottom inside chart`).toBeLessThanOrEqual(chartBox.y + chartBox.height + 1);
    if (i > 0) {
      expect(b.left, `tick ${b.date} does not overlap previous tick`).toBeGreaterThanOrEqual(boxes[i - 1].right - 0.5);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
}

async function expectFoldedGeometryClean(page: Page): Promise<void> {
  const chart = chartOf(page);
  const chartBox = (await chart.boundingBox())!;
  const panelBox = (await chartPanel(page).boundingBox())!;
  const bands = chart.getByTestId('chart-fold-band');
  const count = await bands.count();
  expect(count).toBeGreaterThanOrEqual(1);
  for (let i = 0; i < count; i += 1) {
    const bandBox = (await bands.nth(i).boundingBox())!;
    expect(bandBox.x).toBeGreaterThanOrEqual(chartBox.x - 1);
    expect(bandBox.x + bandBox.width).toBeLessThanOrEqual(chartBox.x + chartBox.width + 1);
    expect(bandBox.width).toBeGreaterThan(4);
  }
  const labels = chart.getByTestId('chart-fold-label');
  const labelBoxes = [];
  for (let i = 0; i < (await labels.count()); i += 1) {
    const box = (await labels.nth(i).boundingBox())!;
    expect(box.x, `fold label ${i} left not clipped`).toBeGreaterThanOrEqual(chartBox.x - 1);
    expect(box.x + box.width, `fold label ${i} right not clipped`).toBeLessThanOrEqual(chartBox.x + chartBox.width + 1);
    expect(box.x, `fold label ${i} inside panel`).toBeGreaterThanOrEqual(panelBox.x - 1);
    expect(box.x + box.width, `fold label ${i} inside panel right`).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);
    labelBoxes.push(box);
  }
  labelBoxes.sort((a, b) => a.x - b.x);
  for (let i = 1; i < labelBoxes.length; i += 1) {
    expect(labelBoxes[i].x, `fold labels ${i - 1}/${i} must not overlap`).toBeGreaterThanOrEqual(
      labelBoxes[i - 1].x + labelBoxes[i - 1].width - 0.5,
    );
  }
  const controls = chartPanel(page).getByTestId('chart-fold-controls');
  if (await controls.count()) {
    const controlsBox = (await controls.boundingBox())!;
    expect(controlsBox.x).toBeGreaterThanOrEqual(panelBox.x - 1);
    expect(controlsBox.x + controlsBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);
  }
  await expectTicksClean(page, chart);
}

test.describe('Cumulative chart idle-run folding (Phase 6, mock)', () => {
  test('83-day scenario: default folds 77 idle days, active segment dominates, hover/keyboard tooltips, full timeline, series/range reset', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedManualScenario(page, FOLD_ENTRIES);
    await setCustomRange(page, '2026-10-01', '2026-12-22');

    const chart = chartOf(page);
    const panelEl = chartPanel(page);
    await expect(panelEl).toContainText('非等距时间轴 · 按当前区间累计');
    await expect(panelEl).not.toContainText('连续日历轴 · 按当前区间累计');
    await expect(panelEl.getByTestId('chart-final-value')).toHaveText('+$2,978.04');
    await expect(panelEl).toContainText('累计为正');
    await expect(panelEl).toContainText('83 个自然日 · 已折叠 77 天无变动');
    await expect(panelEl).toContainText('区间高点 +$2,978.04');
    await expect(panelEl).toContainText('区间低点 $0.00');

    // Default folded state: band, label, aria, controls, break boundaries.
    await expect(chart).toHaveAttribute('data-chart-state', 'folded');
    const bands = chart.getByTestId('chart-fold-band');
    await expect(bands).toHaveCount(1);
    await expect(bands.first()).toHaveAttribute('data-fold-start', '2026-10-01');
    await expect(bands.first()).toHaveAttribute('data-fold-end', '2026-12-16');
    await expect(bands.first()).toHaveAttribute('data-fold-days', '77');
    await expect(chart.getByTestId('chart-fold-label')).toHaveText('≈ 77 天无变动');
    const aria = (await chart.getAttribute('aria-label')) ?? '';
    expect(aria).toContain('共 83 个自然日');
    expect(aria).toContain('已折叠 77 天无变动（1 段）');
    expect(aria).toContain('横轴为压缩后的时间轴');
    expect(normalize(aria)).not.toContain('完整时间轴未折叠');
    expect(await chart.locator('svg line[stroke-dasharray="2 4"]').count()).toBeGreaterThanOrEqual(1);

    const controls = panelEl.getByTestId('chart-fold-controls');
    await expect(controls).toBeVisible();
    await expect(controls).toHaveAttribute('aria-label', '时间轴折叠');
    const foldBtn = panelEl.getByTestId('chart-fold-toggle');
    const fullBtn = panelEl.getByTestId('chart-full-timeline-toggle');
    await expect(foldBtn).toContainText('折叠无变动');
    await expect(foldBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(fullBtn).toContainText('完整时间轴');
    await expect(fullBtn).toHaveAttribute('aria-pressed', 'false');

    // Fold band width vs active-segment width: 77 leading days occupy 2.5 units,
    // last 6 days occupy 5 units; active dominates despite only 6/83 calendar days.
    const xs = await linePathXs(chart);
    expect(xs).toHaveLength(83);
    const foldEndX = xs[76];
    const firstX = xs[0];
    const lastX = xs[82];
    const foldWidth = foldEndX - firstX;
    const activeSpan = lastX - foldEndX;
    expect(foldWidth, 'folded band is a small share of the axis').toBeGreaterThan(0);
    expect(foldWidth / (lastX - firstX)).toBeGreaterThan(0.18);
    expect(foldWidth / (lastX - firstX)).toBeLessThan(0.4);
    expect(activeSpan / (lastX - firstX), 'active segment dominates the axis').toBeGreaterThan(0.5);
    expect(activeSpan / foldWidth).toBeGreaterThan(1.6);
    expect((xs[77] - xs[76]) / Math.max(0.001, xs[76] - xs[75])).toBeGreaterThan(10);

    // Fold-safe x ticks: first/last included, no tick strictly inside the folded run, no overlap.
    await expectFoldedGeometryClean(page);
    const tickDates = (await xTickBoxes(chart)).map((t) => t.date);
    expect(tickDates[0]).toBe('2026-10-01');
    expect(tickDates[tickDates.length - 1]).toBe('2026-12-22');
    expect(tickDates.some((d) => d > '2026-10-01' && d < '2026-12-16')).toBe(false);

    // Pointer hover over the folded band shows the folded-run tooltip.
    await chart.scrollIntoViewIfNeeded();
    const bandBox = (await bands.first().boundingBox())!;
    await page.mouse.move(bandBox.x + bandBox.width / 2, bandBox.y + bandBox.height / 2);
    const tooltip = chart.getByRole('tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip.getByTestId('chart-tooltip-fold')).toContainText('折叠段 10/01–12/16');
    await expect(tooltip.getByTestId('chart-tooltip-fold')).toContainText('≈ 77 天无变动');
    await expect(tooltip).toContainText('$0.00');
    await expect(tooltip).toContainText('无变动');

    // Pointer hover over the active tail shows an active-day tooltip without the fold note.
    const chartBox = (await chart.boundingBox())!;
    await page.mouse.move(chartBox.x + chartBox.width - 30, chartBox.y + chartBox.height / 2);
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('2026年12月22日');
    await expect(tooltip).toContainText('+$2,978.04');
    await expect(tooltip.getByTestId('chart-tooltip-fold')).toHaveCount(0);
    await page.mouse.move(0, 0);

    // Keyboard: focus starts on the last day; Home reaches day 0 in the fold (tooltip),
    // ArrowRight moves to day 2, End jumps to the active last day, ArrowLeft to 12/21.
    await chart.focus();
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('2026年12月22日');
    await expect(tooltip).toContainText('+$2,978.04');
    await page.keyboard.press('Home');
    await expect(tooltip).toContainText('2026年10月1日');
    await expect(tooltip).toContainText('$0.00');
    await expect(tooltip.getByTestId('chart-tooltip-fold')).toContainText('折叠段 10/01–12/16');
    await expect(tooltip.getByTestId('chart-tooltip-fold')).toContainText('≈ 77 天无变动');
    expect(await chart.locator('p.sr-only').innerText()).toContain(
      '位于折叠段 2026.10.01 至 2026.12.16，共 77 天无变动',
    );
    await page.keyboard.press('ArrowRight');
    await expect(tooltip).toContainText('2026年10月2日');
    await expect(tooltip.getByTestId('chart-tooltip-fold')).toBeVisible();
    await page.keyboard.press('End');
    await expect(tooltip).toContainText('2026年12月22日');
    await expect(tooltip).toContainText('+$2,978.04');
    await expect(tooltip.getByTestId('chart-tooltip-fold')).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await expect(tooltip).toContainText('2026年12月21日');
    await expect(tooltip).toContainText('+$2,428.04');
    await expect(tooltip).toContainText('+$558.04');
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);

    /* ---------- Full timeline toggle: all 83 days equally spaced ---------- */
    await fullBtn.click();
    await expect(chart).toHaveAttribute('data-chart-state', 'full');
    await expect(chart.getByTestId('chart-fold-band')).toHaveCount(0);
    await expect(chart.getByTestId('chart-fold-label')).toHaveCount(0);
    await expect(fullBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(foldBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(panelEl).toContainText('连续日历轴 · 按当前区间累计');
    await expect(panelEl).toContainText('83 个自然日 · 未折叠');
    const fullAria = (await chart.getAttribute('aria-label')) ?? '';
    expect(fullAria).toContain('完整时间轴未折叠');
    const fullXs = await linePathXs(chart);
    expect(fullXs).toHaveLength(83);
    const gaps = fullXs.slice(1).map((x, i) => x - fullXs[i]);
    const minGap = Math.min(...gaps);
    const maxGap = Math.max(...gaps);
    expect(maxGap - minGap, `full timeline x spacing equal (${minGap}..${maxGap})`).toBeLessThan(0.06);
    await expectTicksClean(page, chart);

    // Toggle back to folded.
    await foldBtn.click();
    await expect(chart).toHaveAttribute('data-chart-state', 'folded');
    await expect(chart.getByTestId('chart-fold-band')).toHaveCount(1);
    await expect(foldBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(fullBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(panelEl).toContainText('非等距时间轴 · 按当前区间累计');
    await expect(panelEl).toContainText('83 个自然日 · 已折叠 77 天无变动');

    /* ---------- Switching series resets to default folded ---------- */
    await fullBtn.click();
    await expect(chart).toHaveAttribute('data-chart-state', 'full');
    await panelEl.getByRole('radio', { name: /交易累计 · 分成前/ }).click();
    await expect(chart).toHaveAttribute('data-chart-state', 'folded');
    await expect(foldBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(fullBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(panelEl).toContainText('非等距时间轴 · 按当前区间累计');
    await expect(panelEl.getByTestId('chart-fold-band')).toHaveAttribute('data-fold-days', '77');

    // Back to post (still folded, reset), then full, then change range -> resets to folded.
    await panelEl.getByRole('radio', { name: /交易累计 · 分成后/ }).click();
    await expect(chart).toHaveAttribute('data-chart-state', 'folded');
    await fullBtn.click();
    await expect(chart).toHaveAttribute('data-chart-state', 'full');
    const filter = page.locator('section[aria-label="日期筛选"]');
    await filter.getByLabel('自定义开始日期').fill('2026-10-02');
    await waitForSettled(page, 300);
    await expect(chart).toHaveAttribute('data-chart-state', 'folded');
    await expect(panelEl).toContainText('82 个自然日 · 已折叠 76 天无变动');
    await expect(chart.getByTestId('chart-fold-band')).toHaveAttribute('data-fold-start', '2026-10-02');
    await expect(chart.getByTestId('chart-fold-band')).toHaveAttribute('data-fold-days', '76');
    await expect(chart.getByTestId('chart-fold-label')).toHaveText('≈ 76 天无变动');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('flat cash series shows compact holding state; seed weekend gaps stay continuous with no fold controls', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const chart = chartOf(page);
    const panelEl = chartPanel(page);

    // Existing seed data: 20 calendar days, max idle gap is weekend-sized (<10) -> continuous.
    await expect(chart).toHaveAttribute('data-chart-state', 'continuous');
    await expect(panelEl).toContainText('连续日历轴 · 按当前区间累计');
    await expect(panelEl).toContainText('20 个自然日');
    expect(normalize(await panelEl.innerText())).not.toContain('已折叠');
    expect(normalize(await panelEl.innerText())).not.toContain('未折叠');
    await expect(panelEl.getByTestId('chart-fold-controls')).toHaveCount(0);
    await expect(chart.getByTestId('chart-fold-band')).toHaveCount(0);
    await expect(chart).toHaveAttribute('aria-label', /共 20 个自然日/);
    expect(await chart.getAttribute('aria-label')).not.toContain('横轴为压缩后的时间轴');
    await expect(chart.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]')).toHaveText('$0');
    await expectTicksClean(page, chart);

    // Flat all-zero cash series on seed: compact state, no zero-line chart/ticks.
    await panelEl.getByRole('radio', { name: /现金累计/ }).click();
    await expect(chart).toHaveAttribute('data-chart-state', 'flat');
    await expect(chart).toContainText('所选区间该口径无变动');
    await expect(chart).toContainText('「现金累计」全区间累计均保持不变。');
    await expect(panelEl.getByTestId('chart-final-value')).toHaveText('$0.00');
    await expect(panelEl).toContainText('累计持平');
    await expect(panelEl).toContainText('虚线：零值基准');
    await expect(chart.locator('[data-testid="cumulative-axis-tick"]')).toHaveCount(0);
    await expect(chart.getByTestId('cumulative-x-tick')).toHaveCount(0);
    await expect(panelEl.getByTestId('chart-fold-controls')).toHaveCount(0);
    await expect(panelEl).not.toContainText('区间高点');
    const flatAria = (await chart.getAttribute('aria-label')) ?? '';
    expect(flatAria).toContain('期末累计 $0.00');
    expect(flatAria).toContain('所选区间该口径无变动');
    await expect(panelEl).toContainText('连续日历轴 · 按当前区间累计');

    // Back to post-split: continuous chart returns with $0 axis tick and still no fold controls.
    await panelEl.getByRole('radio', { name: /交易累计 · 分成后/ }).click();
    await expect(chart).toHaveAttribute('data-chart-state', 'continuous');
    await expect(chart.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]')).toHaveText('$0');
    await expect(panelEl.getByTestId('chart-fold-controls')).toHaveCount(0);
    await expect(chart).not.toContainText('所选区间该口径无变动');
    expect(await page.evaluate(() => document.body.textContent ?? '')).not.toContain('回本');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('short 9-day gap stays continuous; 10 idle days crosses the fold threshold', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedManualScenario(page, FOLD_ENTRIES);
    // Dec 8..Dec 22 = 15 days: 9 leading idle days (Dec 8–16) + 6 active days.
    await setCustomRange(page, '2026-12-08', '2026-12-22');
    const chart = chartOf(page);
    const panelEl = chartPanel(page);

    await expect(chart).toHaveAttribute('data-chart-state', 'continuous');
    await expect(panelEl).toContainText('连续日历轴 · 按当前区间累计');
    await expect(panelEl).toContainText('15 个自然日');
    expect(normalize(await panelEl.innerText())).not.toContain('未折叠');
    await expect(panelEl.getByTestId('chart-fold-controls')).toHaveCount(0);
    await expect(chart.getByTestId('chart-fold-band')).toHaveCount(0);
    const xs15 = await linePathXs(chart);
    expect(xs15).toHaveLength(15);
    const gaps15 = xs15.slice(1).map((x, i) => x - xs15[i]);
    expect(Math.max(...gaps15) - Math.min(...gaps15)).toBeLessThan(0.06);

    // Extend one day earlier -> 10 leading idle days crosses threshold and folds.
    const filter = page.locator('section[aria-label="日期筛选"]');
    await filter.getByLabel('自定义开始日期').fill('2026-12-07');
    await waitForSettled(page, 300);
    await expect(chart).toHaveAttribute('data-chart-state', 'folded');
    await expect(panelEl).toContainText('非等距时间轴 · 按当前区间累计');
    await expect(panelEl).toContainText('16 个自然日 · 已折叠 10 天无变动');
    await expect(chart.getByTestId('chart-fold-band')).toHaveCount(1);
    await expect(chart.getByTestId('chart-fold-band')).toHaveAttribute('data-fold-start', '2026-12-07');
    await expect(chart.getByTestId('chart-fold-band')).toHaveAttribute('data-fold-end', '2026-12-16');
    await expect(chart.getByTestId('chart-fold-band')).toHaveAttribute('data-fold-days', '10');
    await expect(chart.getByTestId('chart-fold-label')).toHaveText('≈ 10 天无变动');
    await expect(panelEl.getByTestId('chart-fold-controls')).toBeVisible();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('responsive 1440/1024/768 + CNY: no overflow, ticks/labels not clipped or overlapping, toggle stays stable', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedManualScenario(page, FOLD_ENTRIES);
    await setCustomRange(page, '2026-10-01', '2026-12-22');
    const chart = chartOf(page);
    const panelEl = chartPanel(page);
    const foldBtn = panelEl.getByTestId('chart-fold-toggle');
    const fullBtn = panelEl.getByTestId('chart-full-timeline-toggle');
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
    ];

    // USD folded viewport sweep.
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(350);
      await expect(chart).toHaveAttribute('data-chart-state', 'folded');
      await expect(panelEl).toContainText('非等距时间轴 · 按当前区间累计');
      await expect(panelEl).toContainText('83 个自然日 · 已折叠 77 天无变动');
      await expect(chart.getByTestId('chart-fold-label')).toHaveText('≈ 77 天无变动');
      await expect(chart.getByTestId('chart-fold-label')).toBeVisible();
      await expect(panelEl.getByTestId('chart-fold-controls')).toBeVisible();
      await expectFoldedGeometryClean(page);
      await expect(panelEl).not.toContainText('区间变动');
    }

    // Switch to CNY at 1440, then sweep viewports + toggle both ways.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(250);
    const topCurrency = page.locator('header').first().getByRole('group', { name: '显示货币' });
    await topCurrency.getByRole('button', { name: 'CNY' }).click();
    await waitForSettled(page, 200);

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(350);
      await expect(chart).toHaveAttribute('data-chart-state', 'folded');
      await expect(panelEl).toContainText('非等距时间轴 · 按当前区间累计');
      await expect(panelEl).toContainText('83 个自然日 · 已折叠 77 天无变动');
      await expect(panelEl.getByTestId('chart-final-value')).toHaveText('+¥21,441.89');
      await expect(chart.getByTestId('chart-fold-label')).toHaveText('≈ 77 天无变动');
      await expect(chart.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]')).toHaveText('¥0');
      await expectFoldedGeometryClean(page);

      // Toggle full timeline in CNY: labels/bands gone, continuous subtitle, no overflow.
      await fullBtn.click();
      await expect(chart).toHaveAttribute('data-chart-state', 'full');
      await expect(chart.getByTestId('chart-fold-band')).toHaveCount(0);
      await expect(chart.getByTestId('chart-fold-label')).toHaveCount(0);
      await expect(panelEl).toContainText('连续日历轴 · 按当前区间累计');
      await expect(panelEl).toContainText('83 个自然日 · 未折叠');
      await expect(panelEl.getByTestId('chart-final-value')).toHaveText('+¥21,441.89');
      await expect(chart.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]')).toHaveText('¥0');
      await expectTicksClean(page, chart);

      // Toggle back to folded.
      await foldBtn.click();
      await expect(chart).toHaveAttribute('data-chart-state', 'folded');
      await expect(chart.getByTestId('chart-fold-band')).toHaveCount(1);
      await expect(chart.getByTestId('chart-fold-label')).toHaveText('≈ 77 天无变动');
      await expect(panelEl).toContainText('83 个自然日 · 已折叠 77 天无变动');
      await expectFoldedGeometryClean(page);
    }

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('multi-segment idle gaps: 3 fold bands with non-overlapping labels', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedManualScenario(page, MULTI_ENTRIES);
    await setCustomRange(page, '2026-10-01', '2026-12-22');
    const chart = chartOf(page);
    const panelEl = chartPanel(page);

    await expect(chart).toHaveAttribute('data-chart-state', 'folded');
    await expect(panelEl.getByTestId('chart-final-value')).toHaveText('+$350.00');
    await expect(panelEl).toContainText('83 个自然日 · 已折叠 81 天无变动');
    const aria = (await chart.getAttribute('aria-label')) ?? '';
    expect(aria).toContain('已折叠 81 天无变动（3 段）');
    const bands = chart.getByTestId('chart-fold-band');
    await expect(bands).toHaveCount(3);
    const bandData = await bands.evaluateAll((els) =>
      els.map((el) => ({
        start: el.getAttribute('data-fold-start'),
        end: el.getAttribute('data-fold-end'),
        days: el.getAttribute('data-fold-days'),
      })),
    );
    expect(bandData).toEqual([
      { start: '2026-10-01', end: '2026-10-14', days: '14' },
      { start: '2026-10-16', end: '2026-11-19', days: '35' },
      { start: '2026-11-21', end: '2026-12-22', days: '32' },
    ]);
    const labelTexts = (await chart.getByTestId('chart-fold-label').allTextContents()).map((t) => normalize(t));
    expect(labelTexts).toEqual(['≈ 14 天无变动', '≈ 35 天无变动', '≈ 32 天无变动']);
    // 4 fold boundaries (leading end, middle start/end, trailing start).
    expect(await chart.locator('svg line[stroke-dasharray="2 4"]').count()).toBe(4);

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(350);
      await expect(chart).toHaveAttribute('data-chart-state', 'folded');
      await expect(chart.getByTestId('chart-fold-band')).toHaveCount(3);
      await expect(chart.getByTestId('chart-fold-label')).toHaveCount(3);
      await expectFoldedGeometryClean(page);
      await expect(panelEl.getByTestId('chart-fold-controls')).toBeVisible();
    }

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
