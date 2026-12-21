/**
 * Phase 4 settings layout spec (mock profile).
 *  - 同步默认分成 / 计算口径 two-column grid uses items-start (top-aligned, not stretched).
 *  - 本地账本 shows a single summary line (counts of firms / account types / accounts active /
 *    costs / payouts / import batches) instead of the old 7 statistic tiles, plus the
 *    打开总览 shortcut; summary updates after new ledger records.
 *  - Empty state: the local-ledger card's 载入示例数据 button is secondary; the top empty
 *    ledger panel has exactly one primary action (载入示例数据) and a secondary 新建机构.
 *  - Seeded settings page has exactly one amber primary action in main (新建机构).
 */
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

test.describe('Settings Phase 4 — layout, local ledger summary, empty state (mock)', () => {
  test('seeded settings: items-start grid, single summary line, 打开总览, one amber primary, summary updates', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    const main = page.locator('main');

    /* ---------- 同步默认分成 + 计算口径: items-start, top aligned ---------- */
    const grid = main.locator('div.grid', { hasText: '同步默认分成到现有账号' }).filter({ hasText: '计算口径' }).first();
    await expect(grid).toBeVisible();
    expect((await grid.getAttribute('class')) ?? '').toContain('items-start');
    const syncHead = grid.getByRole('heading', { name: /同步默认分成到现有账号/ }).first();
    const rulesHead = grid.getByRole('heading', { name: /计算口径/ }).first();
    const syncBox = (await syncHead.boundingBox())!;
    const rulesBox = (await rulesHead.boundingBox())!;
    expect(Math.abs(syncBox.y - rulesBox.y), 'both panels start at the same top y').toBeLessThan(12);
    expect(rulesBox.x, '计算口径 sits in the right column at 1440').toBeGreaterThan(syncBox.x + 200);
    // The rule column is taller than the sync column; items-start keeps the sync panel from stretching.
    const panels = grid.locator(':scope > section, :scope > div').filter({ hasText: '同步默认分成到现有账号' });
    expect(await panels.count()).toBeGreaterThanOrEqual(1);

    /* ---------- 本地账本: one summary line (no 7 tiles) + 打开总览 ---------- */
    const ledgerPanel = main
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: '本地账本', exact: true }) })
      .first();
    await expect(ledgerPanel).toBeVisible();
    const summary = main.getByTestId('local-ledger-summary');
    await expect(summary).toHaveCount(1);
    await expect(summary).toHaveText(
      '1 个机构 · 1 个账号类型 · 1 个账号（活跃 1） · 0 条成本 · 0 条出金 · 1 个导入批次',
    );
    await expect(summary).toHaveJSProperty('tagName', 'P');
    // Old 7-tile metric grid is gone: the summary panel has no dl/table/list grid.
    await expect(ledgerPanel.locator('dl, table, ul')).toHaveCount(0);
    const openOverview = ledgerPanel.getByRole('button', { name: '打开总览' });
    await expect(openOverview).toBeVisible();

    /* ---------- One amber primary action on the seeded settings page ---------- */
    const ambers = main.locator('button.bg-accent, a.bg-accent');
    await expect(ambers).toHaveCount(1);
    await expect(ambers.first()).toHaveText(/新建机构/);

    /* ---------- Summary updates after new ledger records ---------- */
    const accounts = await mockCall<Array<{ id: string }>>(page, 'list_accounts');
    await mockCall(page, 'save_cost', {
      accountId: accounts[0].id,
      category: 'data',
      amountCents: 4900,
      incurredOn: '2026-12-08',
      note: '数据费',
    });
    await mockCall(page, 'save_payout', {
      accountId: accounts[0].id,
      requestedOn: '2026-12-20',
      status: 'pending',
      grossCents: 50000,
      note: '出金申请',
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSettled(page);
    await expect(page.getByTestId('local-ledger-summary')).toHaveText(
      '1 个机构 · 1 个账号类型 · 1 个账号（活跃 1） · 1 条成本 · 1 条出金 · 1 个导入批次',
    );

    // 打开总览 navigates back to the dashboard.
    await page.locator('main').getByRole('button', { name: '打开总览' }).click();
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#/');
    await expect(page.getByRole('heading', { name: '交易台总览', level: 1 })).toBeVisible();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('empty settings: local-ledger seed button is secondary; top empty panel has one primary amber', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await waitForSettled(page);
    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    const main = page.locator('main');

    // Top empty-ledger panel: secondary 新建机构, primary 载入示例数据, outline 导入 Tradovate.
    const emptyPanel = main.locator('section').filter({ hasText: '本地账本还没有数据' }).first();
    await expect(emptyPanel).toBeVisible();
    const newFirmBtn = emptyPanel.getByRole('button', { name: '新建机构' });
    const seedTop = emptyPanel.getByRole('button', { name: /载入示例数据/ });
    const importLink = emptyPanel.getByRole('button', { name: /导入 Tradovate/ });
    await expect(newFirmBtn).toBeVisible();
    await expect(seedTop).toBeVisible();
    await expect(importLink).toBeVisible();
    // Exactly one amber button in main — the top 载入示例数据 (primary); local card copy is secondary.
    const ambers = main.locator('button.bg-accent, a.bg-accent');
    await expect(ambers).toHaveCount(1);
    await expect(ambers.first()).toContainText('载入示例数据');

    const ledgerPanel = main
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: '本地账本', exact: true }) })
      .first();
    await expect(ledgerPanel.getByTestId('local-ledger-summary')).toHaveText(
      '0 个机构 · 0 个账号类型 · 0 个账号（活跃 0） · 0 条成本 · 0 条出金 · 0 个导入批次',
    );
    // Empty state: no 打开总览 shortcut; the second 载入示例数据 CTA is secondary (not amber).
    await expect(ledgerPanel.getByRole('button', { name: '打开总览' })).toHaveCount(0);
    const seedCard = ledgerPanel.getByRole('button', { name: /载入示例数据/ });
    await expect(seedCard).toBeVisible();
    expect(await seedCard.evaluate((el) => el.classList.contains('bg-accent'))).toBe(false);
    // Sync defaults command is disabled until a firm exists; helper text shown.
    await expect(main.getByRole('button', { name: '选择机构与生效日期' })).toBeDisabled();
    await expect(main).toContainText('先创建机构后可用');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
