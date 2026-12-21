/**
 * Dashboard layout spec — Phase 5 Trading Desk Cockpit (mock profile).
 *  - With cash flow activity: unified hero shows paid/costs/cash equation, ROI, cost-net
 *    P&L lines and the default cumulative series is 现金累计; chart + Tape sit side by side
 *    at 1440 and 1024 (equal card bottoms, 8-row Tape viewport), stacked at 768; accounts +
 *    activity sit side by side at 1440/1024 and stack at 768; no horizontal overflow; headings
 *    and subtitles are not clipped at 1024/768; CNY hero numbers stay single-line.
 *  - Single firm: no firm strip. Multi-firm: compact 机构摘要 strip shows ROI per firm,
 *    neutral marker, unified 分成前 → 分成后 grammar.
 *  - Recent activity is capped at 4 items with 全部 → #/cash and 资金流水 link.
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

async function addDemoActivity(page: Page): Promise<void> {
  const accId = (await mockCall<Array<{ id: string }>>(page, 'list_accounts'))[0].id;
  await mockCall(page, 'save_cost', {
    accountId: accId,
    category: 'reset',
    amountCents: 12500,
    incurredOn: '2026-12-05',
    note: '重置费用',
  });
  await mockCall(page, 'save_cost', {
    accountId: accId,
    category: 'data',
    amountCents: 4900,
    incurredOn: '2026-12-08',
    note: '数据费',
  });
  await mockCall(page, 'save_payout', {
    accountId: accId,
    requestedOn: '2026-12-14',
    status: 'paid',
    paidOn: '2026-12-18',
    grossCents: 100000,
    netCents: 90000,
    note: '首次出金',
  });
  await mockCall(page, 'save_payout', {
    accountId: accId,
    requestedOn: '2026-12-20',
    status: 'pending',
    grossCents: 50000,
    note: '第二次出金申请',
  });
}

const boxOf = async (loc: ReturnType<Page['locator']>) => (await loc.boundingBox())!;

async function docFits(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  );
}

async function clippedHeaderCount(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const section of Array.from(document.querySelectorAll('main section'))) {
      const header = section.querySelector(':scope > div');
      if (!header) continue;
      for (const el of Array.from(header.querySelectorAll<HTMLElement>('h2, p'))) {
        if (el.scrollWidth > el.clientWidth + 1) {
          out.push(`${el.tagName}:${(el.textContent ?? '').trim().slice(0, 30)} (${el.scrollWidth}>${el.clientWidth})`);
        }
      }
    }
    return out;
  });
}

test.describe('Dashboard cockpit layout — cash flows, responsive, multi-firm, activity cap (mock)', () => {
  test('cash flow hero + default cash curve; chart/Tape and accounts/activity row layout at 1440/1024, stacked at 768; CNY hero single-line', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    await addDemoActivity(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
    await waitForSettled(page);
    const main = page.locator('main');

    /* ---------- Hero with cash flows ---------- */
    const hero = main.locator('section[aria-label="对账单：现金与交易业绩"]');
    await expect(hero.getByTestId('cash-net')).toHaveText('+$726.00');
    await expect(hero.getByTestId('cash-roi')).toHaveText('+417.2%');
    await expect(hero.getByTestId('cash-roi')).toHaveClass(/text-profit/);
    await expect(hero).toContainText('净流入');
    await expect(hero).toContainText('实际到账 $900.00');
    await expect(hero).toContainText('已支付成本 $174.00');
    await expect(hero).toContainText('已落袋 +$726.00');
    // Cash cells: paid (green when >0), costs (neutral), pending (warning when >0).
    const cashCells = hero.locator('.grid.grid-cols-3 > div');
    await expect(cashCells.nth(0)).toContainText('实际到账出金');
    await expect(cashCells.nth(0)).toContainText('+$900.00');
    await expect(cashCells.nth(1)).toContainText('已支付成本');
    await expect(cashCells.nth(1)).toContainText('$174.00');
    await expect(cashCells.nth(2)).toContainText('在途出金');
    await expect(cashCells.nth(2)).toContainText('$500.00');
    // Costs > 0: the cost-net P&L lines now render.
    await expect(hero).toContainText('分成前净收益（扣成本）');
    await expect(hero).toContainText('+$1,691.25');
    await expect(hero).toContainText('分成后净收益（扣成本）');
    await expect(hero).toContainText('+$1,504.72');
    await expect(hero).toContainText('+$1,865.25');
    await expect(hero).toContainText('+$1,678.72');

    /* ---------- Cumulative chart defaults to 现金累计 when cash flow activity exists ---------- */
    const chart = panel(page, '累计走势');
    await expect(chart.getByRole('radio', { name: /现金累计/ })).toHaveAttribute('aria-checked', 'true');
    await expect(chart.getByTestId('chart-series-label')).toHaveText('期末累计 · 现金累计');
    await expect(chart.getByTestId('chart-final-value')).toHaveText('+$726.00');
    await expect(chart.locator('[data-testid="cumulative-chart"]')).toHaveAttribute(
      'aria-label',
      /期末累计 \+\$726\.00/,
    );
    await expect(chart.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]')).toHaveText('$0');

    const tape = panel(page, '每日盈亏 Tape');
    const accounts = panel(page, '账号与机构');
    const activity = panel(page, '最近动态');
    await expect(accounts).toContainText('Apex 50K');
    await expect(activity).toBeVisible();

    /* ---------- 1440: side-by-side rows, equal card bottoms ---------- */
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(350);
    const chart1440 = await boxOf(chart);
    const tape1440 = await boxOf(tape);
    expect(tape1440.x, 'Tape sits to the right of the chart at 1440').toBeGreaterThan(
      chart1440.x + chart1440.width - 1,
    );
    expect(Math.abs(tape1440.y - chart1440.y), 'chart and Tape share the top row').toBeLessThan(12);
    expect(chart1440.width).toBeGreaterThan(tape1440.width);
    expect(
      Math.abs(chart1440.y + chart1440.height - (tape1440.y + tape1440.height)),
      'chart and Tape cards are bottom-aligned (两卡齐平)',
    ).toBeLessThanOrEqual(2);

    const accounts1440 = await boxOf(accounts);
    const activity1440 = await boxOf(activity);
    expect(activity1440.x).toBeGreaterThan(accounts1440.x + accounts1440.width - 1);
    expect(Math.abs(activity1440.y - accounts1440.y)).toBeLessThan(12);
    expect(
      Math.abs(accounts1440.y + accounts1440.height - (activity1440.y + activity1440.height)),
      'accounts and activity cards are bottom-aligned',
    ).toBeLessThanOrEqual(2);
    expect(await docFits(page)).toBe(true);
    const height1440 = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(height1440, `1440 page height ${height1440}`).toBeGreaterThan(1250);
    expect(height1440, `1440 page height ${height1440}`).toBeLessThan(1800);

    /* ---------- 1024: still two-column rows, headers not clipped ---------- */
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(400);
    const chart1024 = await boxOf(chart);
    const tape1024 = await boxOf(tape);
    expect(tape1024.x, 'Tape still sits to the right of the chart at 1024').toBeGreaterThan(
      chart1024.x + chart1024.width - 1,
    );
    expect(Math.abs(tape1024.y - chart1024.y)).toBeLessThan(12);
    expect(
      Math.abs(chart1024.y + chart1024.height - (tape1024.y + tape1024.height)),
      'chart and Tape stay bottom-aligned at 1024',
    ).toBeLessThanOrEqual(2);
    const accounts1024 = await boxOf(accounts);
    const activity1024 = await boxOf(activity);
    expect(activity1024.x).toBeGreaterThan(accounts1024.x + accounts1024.width - 1);
    expect(Math.abs(activity1024.y - accounts1024.y)).toBeLessThan(12);
    expect(await docFits(page)).toBe(true);
    expect(await clippedHeaderCount(page), 'no clipped panel headings/subtitles at 1024').toEqual([]);
    const height1024 = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(height1024, `1024 page height ${height1024}`).toBeGreaterThan(1350);
    expect(height1024, `1024 page height ${height1024}`).toBeLessThan(2100);

    /* ---------- 768: single-column stack, no overflow, headers not clipped ---------- */
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(450);
    const chart768 = await boxOf(chart);
    const tape768 = await boxOf(tape);
    expect(tape768.y, 'Tape stacks below the chart at 768').toBeGreaterThanOrEqual(
      chart768.y + chart768.height - 2,
    );
    expect(Math.abs(tape768.x - chart768.x), 'stacked panels align on the left at 768').toBeLessThan(8);
    expect(chart768.width).toBeGreaterThan(600);
    const accounts768 = await boxOf(accounts);
    const activity768 = await boxOf(activity);
    expect(activity768.y, 'activity stacks below accounts at 768').toBeGreaterThanOrEqual(
      accounts768.y + accounts768.height - 2,
    );
    expect(Math.abs(activity768.x - accounts768.x)).toBeLessThan(8);
    expect(await docFits(page)).toBe(true);
    expect(await clippedHeaderCount(page), 'no clipped panel headings/subtitles at 768').toEqual([]);
    const height768 = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(height768, `768 page height ${height768}`).toBeGreaterThan(2200);
    expect(height768, `768 page height ${height768}`).toBeLessThan(3200);

    /* ---------- CNY hero: number/ROI stay single-line (no orphan wrap) at 768 & 1024 ---------- */
    const topbarGroup = page.locator('header').first().getByRole('group', { name: '显示货币' });
    await topbarGroup.getByRole('button', { name: 'CNY' }).click();
    await expect(hero.getByTestId('cash-net')).toHaveText('+¥5,227.20');
    const singleLine = async (sel: ReturnType<Page['locator']>) =>
      sel.evaluate((el) => {
        const cs = getComputedStyle(el);
        const fs = parseFloat(cs.fontSize);
        const rect = el.getBoundingClientRect();
        return { height: rect.height, fontSize: fs, text: (el.textContent ?? '').trim(), fits: el.scrollWidth <= el.clientWidth + 1 };
      });
    for (const width of [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : width === 1024 ? 768 : 1024 });
      await page.waitForTimeout(350);
      const net = await singleLine(hero.getByTestId('cash-net'));
      expect(net.fits, `CNY hero net fits at ${width}`).toBe(true);
      expect(net.height, `CNY hero net single-line at ${width}: ${JSON.stringify(net)}`).toBeLessThan(
        net.fontSize * 1.5,
      );
      const roi = await singleLine(hero.getByTestId('cash-roi'));
      expect(roi.fits, `CNY hero ROI fits at ${width}`).toBe(true);
      expect(roi.height, `CNY hero ROI single-line at ${width}: ${JSON.stringify(roi)}`).toBeLessThan(
        roi.fontSize * 1.5,
      );
      expect(await docFits(page)).toBe(true);
    }

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('single vs multi-firm strip (ROI, neutral marker, 分成前 → 分成后) and 最近动态 cap 4 + 全部 → #/cash', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const accId = (await mockCall<Array<{ id: string }>>(page, 'list_accounts'))[0].id;
    // Add 4 activities → 5 total with the seeded import (expect cap to 4).
    await mockCall(page, 'save_cost', {
      accountId: accId,
      category: 'reset',
      amountCents: 12500,
      incurredOn: '2026-12-05',
      note: '重置费用',
    });
    await mockCall(page, 'save_cost', {
      accountId: accId,
      category: 'data',
      amountCents: 4900,
      incurredOn: '2026-12-08',
      note: '数据费',
    });
    await mockCall(page, 'save_manual_pnl', {
      accountId: accId,
      tradeDate: '2026-12-20',
      amountCents: 12345,
      note: '手工收益',
    });
    await mockCall(page, 'save_payout', {
      accountId: accId,
      requestedOn: '2026-12-20',
      status: 'pending',
      grossCents: 50000,
      note: '出金申请',
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
    await waitForSettled(page);
    const main = page.locator('main');

    /* ---------- Single firm: no firm strip _______ */
    await expect(main.getByText(/机构摘要/)).toHaveCount(0);

    /* ---------- 最近动态 capped at 4 with 全部 → #/cash ---------- */
    const activity = panel(page, '最近动态');
    await expect(activity).toContainText('最新 4 条 · 不随区间变化');
    await expect(activity.locator('time')).toHaveCount(4);
    await expect(activity).toContainText('共 5 条记录');
    const allLink = activity.getByRole('link', { name: '全部' });
    await expect(allLink).toHaveAttribute('href', '#/cash');
    const dashData = await mockCall<{ recentActivity: Array<{ date: string; title: string; detail: string }> }>(
      page,
      'get_dashboard',
      {},
    );
    expect(dashData.recentActivity).toHaveLength(5);
    // Oldest (2026-12-05 重置费用) is dropped; newest 4 remain.
    await expect(activity).not.toContainText('重置费用');
    await expect(activity).toContainText('导入 Tradovate 报表');
    await expect(activity).toContainText('数据 / 平台费');
    await expect(activity).toContainText('手工收益');
    await expect(activity).toContainText('登记出金申请');
    await allLink.click();
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#/cash');
    await expect(page.getByRole('heading', { name: '资金流水', level: 1 })).toBeVisible();
    await navigateHash(page, '#/');
    await waitForSettled(page);

    /* ---------- Multi-firm: compact 机构摘要 strip with ROI, neutral dot, unified labels ---------- */
    await mockCall(page, 'save_firm', { name: 'Second Firm', defaultSplitBps: 8000, notes: '' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(main.getByTestId('cash-net')).toBeVisible();
    await waitForSettled(page);
    await expect(main.getByText('机构摘要 · 2 家')).toBeVisible();
    await expect(main.getByRole('heading', { name: '机构表现' })).toHaveCount(0);
    const apexFirm = main.locator('[role="group"][aria-label^="Apex Trader Funding，"]');
    const secondFirm = main.locator('[role="group"][aria-label^="Second Firm，"]');
    await expect(apexFirm).toBeVisible();
    await expect(secondFirm).toBeVisible();
    // ROI per firm: Apex has costs $174 and no paid payout yet -> net −$174 -> −100.0%;
    // Second Firm has no costs -> —.
    await expect(apexFirm).toHaveAttribute('aria-label', /ROI −100\.0%/);
    await expect(apexFirm).toContainText('−100.0%');
    await expect(secondFirm).toHaveAttribute('aria-label', /ROI —/);
    await expect(secondFirm).toContainText('—');
    // Labels unified as 分成前 → 分成后 (one per firm) and no bare 前/后 labels.
    await expect(apexFirm.locator('dt', { hasText: /^分成前 → 分成后$/ })).toHaveCount(1);
    await expect(secondFirm.locator('dt', { hasText: /^分成前 → 分成后$/ })).toHaveCount(1);
    // Neutral marker (bg-ink-3, no inline accent color).
    const dotInfo = await apexFirm.evaluate((root) => {
      const dot = root.querySelector<HTMLElement>('span[aria-hidden="true"]');
      return dot ? { cls: dot.className, style: dot.getAttribute('style') } : null;
    });
    expect(dotInfo, 'firm strip dot exists').toBeTruthy();
    expect(dotInfo!.cls).toContain('bg-ink-3');
    expect(dotInfo!.style ?? '').not.toContain('background');
    await expect(apexFirm).toContainText('+$1,988.70');
    await expect(apexFirm).toContainText('+$1,789.83');
    // Activity panel stays capped and accounts list remains visible below the strip.
    const activityMulti = panel(page, '最近动态');
    await expect(activityMulti.locator('time')).toHaveCount(4);
    await expect(panel(page, '账号与机构')).toContainText('Apex 50K');
    await expect(await docFits(page)).toBe(true);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
