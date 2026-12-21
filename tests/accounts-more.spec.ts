/**
 * Phase 4 accounts detail spec (mock profile).
 *  - Header primary buttons 记成本 / 记出金 / 记收益 + 「更多」 menu (role=menu 更多账号操作;
 *    menuitems 复制账号 / 调整分成 / 编辑资料 / 删除账号) with keyboard: focus enters on the
 *    first item, Arrow/Home/End move, Escape closes and restores focus to the trigger,
 *    Tab closes without orphaning focus; items open the matching sheet/dialog.
 *  - Quick params ?new=cost|payout|pnl|split still open the matching sheet and clear the param.
 *  - PnlTab source tags are lightweight dot + text (no bordered pills); empty 手工收益记录 panel
 *    is not rendered; TradesTab marks only 未匹配 / 零盈亏 rows (matched rows stay blank) while
 *    the summary still shows 已匹配 145 · 未匹配 1.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dialog,
  dismissToasts,
  mockCall,
  navigateHash,
  openApp,
  panel,
  resetMockState,
  waitForSettled,
} from './helpers';

async function seedAndOpenApex(page: Page): Promise<string> {
  await openApp(page, '#/');
  await resetMockState(page);
  await waitForSettled(page);
  await page.locator('main').getByRole('button', { name: /载入示例数据/ }).first().click();
  await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
  await waitForSettled(page);
  await dismissToasts(page);
  await navigateHash(page, '#/accounts');
  await waitForSettled(page);
  await page.locator('main').getByRole('link', { name: 'Apex 50K' }).click();
  await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
  await waitForSettled(page);
  const lists = await mockCall<Array<{ id: string; name: string }>>(page, 'list_accounts');
  return lists.find((a) => a.name === 'Apex 50K')!.id;
}

async function focusedText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return (el?.innerText ?? el?.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim();
  });
}

test.describe('Accounts Phase 4 — 更多 menu, quick params, condensed detail (mock)', () => {
  test('更多 menu: items, Arrow/Home/End/Escape/Tab keyboard, focus restore, item actions, quick params', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    const accountId = await seedAndOpenApex(page);
    const main = page.locator('main');

    // Header primary buttons + 更多 trigger (copy / split / edit / delete live in the menu now).
    await expect(main.getByRole('button', { name: '记成本' })).toBeVisible();
    await expect(main.getByRole('button', { name: '记出金' })).toBeVisible();
    await expect(main.getByRole('button', { name: '记收益' })).toBeVisible();
    const moreTrigger = main.getByRole('button', { name: '更多', exact: true });
    await expect(moreTrigger).toBeVisible();
    await expect(moreTrigger).toHaveAttribute('aria-haspopup', 'menu');
    await expect(moreTrigger).toHaveAttribute('aria-expanded', 'false');
    // Old header buttons are gone from the main content.
    for (const label of ['复制账号', '调整分成', '编辑资料', '删除账号']) {
      await expect(main.getByRole('button', { name: label, exact: true })).toHaveCount(0);
    }

    // Keyboard open with Enter: focus enters the menu on the first item (复制账号).
    await moreTrigger.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: '更多账号操作' });
    await expect(menu).toBeVisible();
    await expect(moreTrigger).toHaveAttribute('aria-expanded', 'true');
    const items = menu.getByRole('menuitem');
    await expect(items).toHaveCount(4);
    expect(await items.allInnerTexts()).toEqual(['复制账号', '调整分成', '编辑资料', '删除账号']);
    await expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="menu"]')))
      .toBe(true);
    expect(await focusedText(page)).toBe('复制账号');

    // ArrowDown / ArrowUp (with wrap) / Home / End move focus between items.
    await page.keyboard.press('ArrowDown');
    expect(await focusedText(page)).toBe('调整分成');
    await page.keyboard.press('ArrowDown');
    expect(await focusedText(page)).toBe('编辑资料');
    await page.keyboard.press('End');
    expect(await focusedText(page)).toBe('删除账号');
    await page.keyboard.press('ArrowDown');
    expect(await focusedText(page), 'ArrowDown wraps to first').toBe('复制账号');
    await page.keyboard.press('ArrowUp');
    expect(await focusedText(page), 'ArrowUp wraps to last').toBe('删除账号');
    await page.keyboard.press('Home');
    expect(await focusedText(page)).toBe('复制账号');

    // Escape closes and restores focus to the 更多 trigger.
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(moreTrigger).toBeFocused();
    await expect(moreTrigger).toHaveAttribute('aria-expanded', 'false');

    // ArrowDown on the focused trigger opens the menu (first item focused); Tab closes it cleanly.
    await page.keyboard.press('ArrowDown');
    await expect(menu).toBeVisible();
    expect(await focusedText(page)).toBe('复制账号');
    await page.keyboard.press('Tab');
    await expect(menu).toHaveCount(0);
    await expect(moreTrigger).toBeFocused();

    // Space on the trigger opens the menu as well; Escape closes and restores focus.
    await page.keyboard.press(' ');
    await expect(menu).toBeVisible();
    expect(await focusedText(page)).toBe('复制账号');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(moreTrigger).toBeFocused();

    // Trigger key handler: ArrowDown while open cycles items; Escape while open closes.
    await page.keyboard.press('ArrowDown');
    await expect(menu).toBeVisible();
    await page.keyboard.press('ArrowDown');
    expect(await focusedText(page)).toBe('调整分成');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(moreTrigger).toBeFocused();

    // Item actions: 编辑资料 opens the edit sheet; Escape restores focus to 更多.
    await moreTrigger.click();
    await expect(menu).toBeVisible();
    await page.waitForTimeout(100);
    await expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="menu"]')))
      .toBe(true);
    await menu.getByRole('menuitem', { name: '编辑资料' }).click();
    const editDlg = dialog(page, '编辑账号资料');
    await expect(editDlg).toBeVisible();
    await expect(editDlg.getByLabel('账号名称')).toHaveValue('Apex 50K');
    await page.keyboard.press('Escape');
    await expect(editDlg).toHaveCount(0);
    await expect(moreTrigger).toBeFocused();

    // 调整分成 opens the split sheet; close button restores focus to 更多.
    await moreTrigger.click();
    await page.getByRole('menu', { name: '更多账号操作' }).getByRole('menuitem', { name: '调整分成' }).click();
    const splitDlg = dialog(page, '调整分成比例');
    await expect(splitDlg).toBeVisible();
    await splitDlg.getByRole('button', { name: '关闭面板' }).click();
    await expect(splitDlg).toHaveCount(0);
    await expect(moreTrigger).toBeFocused();

    /* ---------- Quick params still open the matching sheet directly ---------- */
    const cases: Array<{ param: string; dialog: string; label: RegExp }> = [
      { param: 'cost', dialog: '记成本', label: /成本金额|成本类别/ },
      { param: 'payout', dialog: '记出金', label: /申请出金毛额/ },
      { param: 'pnl', dialog: '记收益', label: /分成前盈亏金额/ },
      { param: 'split', dialog: '调整分成比例', label: /交易员分成比例/ },
    ];
    for (const c of cases) {
      await navigateHash(page, `#/accounts/${accountId}?new=${c.param}`);
      const dlg = dialog(page, c.dialog);
      await expect(dlg, `?new=${c.param} should open ${c.dialog}`).toBeVisible();
      await expect(dlg.getByLabel(c.label).first()).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => window.location.hash))
        .toBe(`#/accounts/${accountId}`);
      await page.keyboard.press('Escape');
      await expect(dlg).toHaveCount(0);
    }

    // 更多 → 删除账号 opens the destructive ConfirmDialog (cancel leaves the account intact).
    await moreTrigger.click();
    await page.getByRole('menu', { name: '更多账号操作' }).getByRole('menuitem', { name: '删除账号' }).click();
    const confirm = dialog(page, '删除账号');
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: '取消' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await expect(moreTrigger).toBeFocused();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('condensed detail: lightweight source tags, no empty 手工收益记录 panel, TradesTab marks only exception rows', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedAndOpenApex(page);
    const main = page.locator('main');

    /* ---------- 收益明细: lightweight source tags + no empty manual P&L panel ---------- */
    const daily = panel(page, '每日收益明细');
    await expect(daily).toBeVisible();
    // Source tags: dot + text, no bordered pill (no border class on the tag element).
    const firstRow = daily.getByRole('row').filter({ hasText: '2026.12.21' });
    await expect(firstRow).toContainText('流水');
    const sourceCell = firstRow.locator('td').last();
    const tag = sourceCell.locator('span.inline-flex').first();
    await expect(tag).toBeVisible();
    const tagClasses = (await tag.getAttribute('class')) ?? '';
    expect(tagClasses, 'source tag should not be a bordered pill').not.toMatch(/\bborder\b/);
    expect(tagClasses).not.toContain('rounded');
    // Dot indicator present (h-1.5 w-1.5 rounded-full).
    await expect(sourceCell.locator('span.rounded-full').first()).toBeVisible();
    // With zero manual P&L entries the 手工收益记录 panel is not rendered at all.
    await expect(main.getByRole('heading', { name: '手工收益记录' })).toHaveCount(0);
    await expect(main).not.toContainText('暂无手工收益记录');

    /* ---------- 交易记录: matched rows blank, only 未匹配 / 零盈亏 rows marked ---------- */
    await page.getByRole('tab', { name: /交易记录/ }).click();
    const tradesTab = page.getByRole('tabpanel', { name: '交易记录' });
    await expect(tradesTab).toBeVisible();
    await waitForSettled(page, 200);
    // Summary stats keep 已匹配 / 未匹配 counts.
    await expect(tradesTab).toContainText('已匹配 145 · 未匹配 1');
    // First page shows 50 rows; load the rest so the single unmatched exception row is in view.
    const moreBtn = tradesTab.getByRole('button', { name: /再显示 \d+ 笔/ });
    if (await moreBtn.isVisible().catch(() => false)) {
      await moreBtn.click();
      await expect(tradesTab).toContainText('合计 · 显示 146 / 146 笔');
    }
    const tbody = tradesTab.locator('table tbody');
    const rows = tbody.locator('tr');
    const rowCount = await rows.count();
    expect(rowCount, 'trades table should show all 146 rows after expanding').toBe(146);
    // Only one row carries 未匹配 (the zero-P&L trade without a Trade Paired event).
    await expect(tbody.getByText('未匹配', { exact: true })).toHaveCount(1);
    await expect(tbody.getByText('零盈亏', { exact: true })).toHaveCount(0);
    // Matched rows are not repeated-pill'd: no 已匹配 badge inside the tbody.
    await expect(tbody.getByText('已匹配', { exact: true })).toHaveCount(0);
    // Every row except the single unmatched one has an empty 流水匹配 cell.
    const nonEmptyLastCells = await rows.evaluateAll((trs) =>
      trs.filter((tr) => {
        const cells = tr.querySelectorAll('td');
        return (cells[cells.length - 1]?.textContent ?? '').trim() !== '';
      }).length,
    );
    expect(nonEmptyLastCells, 'only the exception row has a visible marker').toBe(1);
    // That unmatched row is the zero-P&L trade (shows 未匹配 + $0.00).
    const unmatchedRow = tbody.locator('tr').filter({ hasText: '未匹配' });
    await expect(unmatchedRow).toHaveCount(1);
    await expect(unmatchedRow).toContainText('未匹配');
    await expect(unmatchedRow).toContainText('$0.00');
    // Footer keeps the matched/unmatched tally.
    await expect(tradesTab.locator('tfoot')).toContainText('已匹配 145 · 未匹配 1');
    await expect(tradesTab.locator('tfoot')).toContainText('胜率 72.6%');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
