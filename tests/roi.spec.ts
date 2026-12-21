/**
 * Phase 5 ROI spec (mock profile).
 *  - Cash ROI replaces all 「回本」 wording: static src scan + rendered routes contain no 回本;
 *    dashboard header subtitle / command palette refer to 现金 ROI.
 *  - Dashboard hero ROI (data-testid="cash-roi"):
 *      no costs -> 「—」 + 暂无成本投入，无法计算 ROI (neutral)
 *      costs = paid ($720) -> 0.0% (neutral)
 *      cost $500 / paid $2,000 -> +300.0% (emerald) + firm strip ROI (+300.0% / —)
 *      cost $500 / paid $300 -> −40.0% (coral)
 *  - Account detail KPI (data-testid="roi-value"):
 *      no cost — / cost $100 -> −100.0% / paid $100 more -> 0.0% /
 *      +$300 cost + $500 paid -> +50.0% / +$400 cost -> −25.0% /
 *      +$200 cost + $1,539 paid more -> +113.9% (unclamped) with matching colors and captions.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dismissToasts,
  mockCall,
  navigateHash,
  openApp,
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

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walkSourceFiles(full));
    else if (/\.(ts|tsx|css|html)$/.test(entry)) out.push(full);
  }
  return out;
}

async function addCost(page: Page, accountId: string, amountCents: number, note = '测试成本') {
  await mockCall(page, 'save_cost', {
    accountId,
    category: 'reset',
    amountCents,
    incurredOn: '2026-12-05',
    note,
  });
}

async function addPaidPayout(
  page: Page,
  accountId: string,
  netCents: number,
  grossCents = netCents,
  note = '测试出金',
) {
  await mockCall(page, 'save_payout', {
    accountId,
    requestedOn: '2026-12-14',
    status: 'paid',
    paidOn: '2026-12-18',
    grossCents,
    netCents,
    note,
  });
}

async function reloadDashboard(page: Page): Promise<void> {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
  await waitForSettled(page);
}

async function reloadDetail(page: Page): Promise<void> {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
  await waitForSettled(page);
}

const roiEl = (page: Page) => page.locator('main').getByTestId('cash-roi');
const detailRoi = (page: Page) => page.locator('main').getByTestId('roi-value');

test.describe('Cash ROI replaces 回本 (mock)', () => {
  test('no 回本 term in src or rendered routes; header subtitle and palette mention 现金 ROI', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    // Static source scan: the word 回本 is gone from src.
    const root = process.cwd();
    const offenders = walkSourceFiles(path.join(root, 'src'))
      .filter((file) => readFileSync(file, 'utf8').includes('回本'))
      .map((file) => path.relative(root, file));
    expect(offenders, `src files still containing 回本: ${offenders.join(', ')}`).toEqual([]);

    await seedDemo(page);
    const accId = (await mockCall<Array<{ id: string }>>(page, 'list_accounts'))[0].id;
    const routes = ['#/', '#/accounts', `#/accounts/${accId}`, '#/cash', '#/import', '#/settings'];
    for (const hash of routes) {
      await navigateHash(page, hash);
      await waitForSettled(page);
      const text = await page.evaluate(() => document.body.textContent ?? '');
      expect(text, `route ${hash} must not render 回本`).not.toContain('回本');
    }

    // AppShell dashboard subtitle now mentions 现金 ROI.
    await navigateHash(page, '#/');
    await waitForSettled(page);
    await expect(page.locator('header').first()).toContainText('现金 ROI');

    // Command palette 总览 description mentions 现金 ROI.
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await expect(palette).toBeVisible();
    await palette.getByRole('combobox', { name: '搜索导航与快捷操作' }).fill('总览');
    await expect(palette).toContainText('查看已落袋净收益、现金 ROI、分成前后对比与每日盈亏');
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('dashboard hero ROI: — without costs, 0.0% when paid = costs, colors and captions', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const accId = (await mockCall<Array<{ id: string }>>(page, 'list_accounts'))[0].id;

    /* ---------- No costs: undefined ROI ---------- */
    await expect(page.locator('main').getByTestId('cash-net')).toHaveText('$0.00');
    await expect(roiEl(page)).toHaveText('—');
    await expect(roiEl(page)).toHaveClass(/text-ink-2/);
    await expect(page.locator('main')).toContainText('暂无成本投入，无法计算 ROI');

    /* ---------- Costs = paid ($720): 0.00% → 0.0% neutral ---------- */
    await addCost(page, accId, 72000, '测试成本 720');
    await addPaidPayout(page, accId, 72000, 72000, '出金 720');
    await reloadDashboard(page);
    await expect(page.locator('main').getByTestId('cash-net')).toHaveText('$0.00');
    await expect(roiEl(page)).toHaveText('0.0%');
    await expect(roiEl(page)).toHaveClass(/text-ink-2/);
    await expect(roiEl(page)).not.toHaveClass(/text-profit|text-loss/);
    await expect(page.locator('main')).toContainText('净收益 $0.00 ÷ 成本 $720.00');
    await expect(page.locator('main')).not.toContainText('暂无成本投入，无法计算 ROI');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('dashboard ROI: +300.0% emerald cost $500 / paid $2,000 + firm strip ROI; −40.0% coral', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const accId = (await mockCall<Array<{ id: string }>>(page, 'list_accounts'))[0].id;

    /* ---------- cost $500, paid $2,000 -> net +$1,500 -> +300.0% ---------- */
    await addCost(page, accId, 50000, '成本 500');
    await addPaidPayout(page, accId, 200000, 200000, '出金 2000');
    await reloadDashboard(page);
    const main = page.locator('main');
    await expect(main.getByTestId('cash-net')).toHaveText('+$1,500.00');
    await expect(roiEl(page)).toHaveText('+300.0%');
    await expect(roiEl(page)).toHaveClass(/text-profit/);
    await expect(main).toContainText('净收益 +$1,500.00 ÷ 成本 $500.00');

    /* ---------- multi-firm compact strip carries ROI per firm ---------- */
    await mockCall(page, 'save_firm', { name: 'Second Firm', defaultSplitBps: 8000, notes: '' });
    await reloadDashboard(page);
    await expect(main.getByText('机构摘要 · 2 家')).toBeVisible();
    const apexFirm = main.locator('[aria-label^="Apex Trader Funding，"]');
    await expect(apexFirm).toHaveAttribute('aria-label', /ROI \+300\.0%/);
    await expect(apexFirm).toContainText(/ROI\s*\+300\.0%/);
    await expect(apexFirm).toContainText('+$1,500.00');
    await expect(apexFirm.locator('.font-mono.text-profit', { hasText: '+300.0%' })).toBeVisible();
    const secondFirm = main.locator('[aria-label^="Second Firm，"]');
    await expect(secondFirm).toHaveAttribute('aria-label', /ROI —/);
    await expect(secondFirm).toContainText(/ROI\s*—/);
    await expect(secondFirm).toContainText('$0.00');
    // Single-firm layout is replaced by the compact strip (no old 机构表现 heading).
    await expect(main.getByRole('heading', { name: '机构表现' })).toHaveCount(0);

    /* ---------- negative ROI: cost $500, paid $300 -> −$200 -> −40.0% coral ---------- */
    await seedDemo(page);
    const accId2 = (await mockCall<Array<{ id: string }>>(page, 'list_accounts'))[0].id;
    await addCost(page, accId2, 50000, '成本 500');
    await addPaidPayout(page, accId2, 30000, 30000, '出金 300');
    await reloadDashboard(page);
    await expect(page.locator('main').getByTestId('cash-net')).toHaveText('−$200.00');
    await expect(roiEl(page)).toHaveText('−40.0%');
    await expect(roiEl(page)).toHaveClass(/text-loss/);
    await expect(page.locator('main')).toContainText('净收益 −$200.00 ÷ 成本 $500.00');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('account detail KPI ROI: — / −100.0% / 0.0% / +50.0% / −25.0% / +113.9% unclamped with colors and captions', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const accId = (await mockCall<Array<{ id: string }>>(page, 'list_accounts'))[0].id;

    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    await page.locator('main').getByRole('link', { name: 'Apex 50K' }).click();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await waitForSettled(page);
    const kpi = page.locator('main').locator('section[aria-label="账号关键指标"]');

    /* ---------- 0. no costs -> — ---------- */
    await expect(detailRoi(page)).toHaveText('—');
    await expect(detailRoi(page)).toHaveClass(/text-ink-3/);
    await expect(detailRoi(page)).toHaveAttribute('aria-label', 'ROI —（暂无成本投入）');
    await expect(kpi).toContainText('暂无成本投入，无法计算 ROI');
    expect(await page.evaluate(() => document.body.textContent ?? '')).not.toContain('回本');

    /* ---------- 1. cost $100, paid 0 -> net −$100 -> −100.0% ---------- */
    await addCost(page, accId, 10000, '成本 100');
    await reloadDetail(page);
    await expect(detailRoi(page)).toHaveText('−100.0%');
    await expect(detailRoi(page)).toHaveClass(/text-loss/);
    await expect(detailRoi(page)).toHaveAttribute('aria-label', 'ROI −100.0%');
    await expect(kpi).toContainText('净收益 −$100.00 ÷ 成本 $100.00');

    /* ---------- 2. add paid $100 -> net $0 -> 0.0% (neutral, no sign) ---------- */
    await addPaidPayout(page, accId, 10000, 10000, '出金 100');
    await reloadDetail(page);
    await expect(detailRoi(page)).toHaveText('0.0%');
    await expect(detailRoi(page)).toHaveClass(/text-ink\b/);
    await expect(detailRoi(page)).not.toHaveClass(/text-profit|text-loss|text-ink-3/);
    await expect(detailRoi(page)).toHaveAttribute('aria-label', 'ROI 0.0%');
    await expect(kpi).toContainText('净收益 $0.00 ÷ 成本 $100.00');

    /* ---------- 3. add cost $300 + paid $500 -> costs $400 / paid $600 -> +50.0% ---------- */
    await addCost(page, accId, 30000, '成本 300');
    await addPaidPayout(page, accId, 50000, 50000, '出金 500');
    await reloadDetail(page);
    await expect(detailRoi(page)).toHaveText('+50.0%');
    await expect(detailRoi(page)).toHaveClass(/text-profit/);
    await expect(kpi).toContainText('净收益 +$200.00 ÷ 成本 $400.00');

    /* ---------- 4. add cost $400 -> costs $800 / paid $600 -> net −$200 -> −25.0% ---------- */
    await addCost(page, accId, 40000, '成本 400');
    await reloadDetail(page);
    await expect(detailRoi(page)).toHaveText('−25.0%');
    await expect(detailRoi(page)).toHaveClass(/text-loss/);
    await expect(kpi).toContainText('净收益 −$200.00 ÷ 成本 $800.00');

    /* ---------- 5. add cost $200 + paid $1,539 -> costs $1,000 / paid $2,139 -> +113.9% (unclamped) ---------- */
    await addCost(page, accId, 20000, '成本 200');
    await addPaidPayout(page, accId, 153900, 153900, '出金 1539');
    await reloadDetail(page);
    await expect(detailRoi(page)).toHaveText('+113.9%');
    await expect(detailRoi(page)).toHaveClass(/text-profit/);
    await expect(detailRoi(page)).toHaveAttribute('aria-label', 'ROI +113.9%');
    await expect(kpi).toContainText('净收益 +$1,139.00 ÷ 成本 $1,000.00');
    await expect(kpi).toContainText('到账出金 $2,139.00');
    await expect(kpi).toContainText('− 总成本 $1,000.00');
    expect(await page.evaluate(() => document.body.textContent ?? '')).not.toContain('回本');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
