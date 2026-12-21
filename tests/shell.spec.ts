/**
 * Shell / keyboard accessibility spec (mock profile).
 *  - Ctrl+K command palette: open, search, arrow keys, Enter navigates, Escape closes,
 *    focus returns to the trigger button.
 *  - Quick add menu (记一笔) and palette quick actions open 记成本 / 记出金 sheets via
 *    #/cash?new=cost|payout and clear the query param; other quick-action params too.
 *  - Sheet focus trap, Escape close, focus restoration (Settings and AccountDetail sheets).
 *  - ConfirmDialog / StatusMenu Escape + keyboard navigation (F-02/F-03 fixed in Phase 3).
 *  - Keyboard Tab traversal shows a visible focus-visible indicator on every stop.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  clickMoreAction,
  dialog,
  navigateHash,
  openApp,
  resetMockState,
  waitForApp,
  waitForSettled,
} from './helpers';

async function seedViaUi(page: Page): Promise<void> {
  await openApp(page, '#/');
  await resetMockState(page);
  await waitForSettled(page);
  await page.locator('main').getByRole('button', { name: /载入示例数据/ }).first().click();
  await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
  await waitForSettled(page, 200);
}

async function openApexDetail(page: Page): Promise<void> {
  await navigateHash(page, '#/accounts');
  await waitForSettled(page);
  await page.locator('main').getByRole('link', { name: 'Apex 50K' }).click();
  await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
  await waitForSettled(page);
}

async function focusInfo(page: Page): Promise<{ insideDialog: boolean; tag: string; label: string }> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return { insideDialog: false, tag: 'none', label: '' };
    return {
      insideDialog: !!el.closest('[role="dialog"]'),
      tag: el.tagName.toLowerCase(),
      label: (
        el.getAttribute('aria-label') ||
        el.innerText ||
        el.getAttribute('placeholder') ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40),
    };
  });
}

test.describe('Shell & keyboard (mock)', () => {
  test('Ctrl+K opens palette: search, ArrowDown/Enter navigates, Escape closes and restores focus', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedViaUi(page);

    // Open via the top-bar trigger button (so focus restoration has a trigger target).
    const trigger = page.getByRole('button', { name: '打开命令面板 (Ctrl+K)' });
    await trigger.click();
    let palette = page.getByRole('dialog', { name: '命令面板' });
    await expect(palette).toBeVisible();
    const input = palette.getByRole('combobox', { name: '搜索导航与快捷操作' });
    await expect(input).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);
    await expect(trigger).toBeFocused();

    // Open with Ctrl+K: the palette has no route fragments, a single Esc hint and no terminal footer.
    await page.keyboard.press('Control+k');
    palette = page.getByRole('dialog', { name: '命令面板' });
    await expect(palette).toBeVisible();
    await expect(input).toBeFocused();
    const paletteText = (await palette.innerText()).replace(/\s+/g, ' ');
    expect(paletteText).not.toMatch(/#\/|\$ USD|#\/accounts|#\/cash/);
    expect(paletteText).not.toContain('PROPSTATS TERMINAL');
    const escHints = paletteText.match(/Esc/g) ?? [];
    expect(escHints.length, 'exactly one Esc hint (no header ESC chip + footer duplicate)').toBe(1);
    expect(paletteText).toContain('Esc 关闭');
    expect(paletteText).toContain('↑↓ 选择');
    expect(paletteText).toContain('↵ 执行');

    // search 设置 -> Enter navigates to #/settings.
    await input.fill('设置');
    const options = palette.getByRole('listbox', { name: '命令列表' }).getByRole('option');
    await expect(options.first()).toContainText('设置');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(palette).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#/settings');
    await expect(page.getByRole('heading', { name: '设置', level: 1 })).toBeVisible();

    // Reopen: search 账号 -> Enter navigates to #/accounts.
    await page.keyboard.press('Control+k');
    palette = page.getByRole('dialog', { name: '命令面板' });
    await expect(palette).toBeVisible();
    await input.fill('账号');
    await expect(options.first()).toContainText('账号');
    await page.keyboard.press('Enter');
    await expect(palette).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#/accounts');
    await expect(page.getByRole('heading', { name: '账号', level: 1 })).toBeVisible();

    // Arrow keys move the active option; a query without matches shows the empty message.
    await page.keyboard.press('Control+k');
    palette = page.getByRole('dialog', { name: '命令面板' });
    await expect(palette).toBeVisible();
    await expect(input).toBeFocused();
    await expect(options.first()).toContainText('记成本'); // first quick action is active by default
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(options.first()).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('ArrowUp');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    await input.fill('zzzz-no-such-command');
    await expect(palette).toContainText('未找到匹配的命令');
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);
    // Still on #/accounts, nothing executed.
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#/accounts');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('quick add menu and palette quick actions open 记成本 / 记出金 sheets and clear the param', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedViaUi(page);

    // Top bar 记一笔 menu -> 记成本 -> /cash?new=cost opens 记成本 sheet.
    await page.getByRole('button', { name: '记一笔' }).click();
    const menu = page.getByRole('menu', { name: '快捷记录菜单' });
    await expect(menu).toBeVisible();
    await menu.getByRole('menuitem', { name: /记成本/ }).click();
    let dlg = dialog(page, '记成本');
    await expect(dlg).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#/cash');
    await expect(page.getByRole('heading', { name: '资金流水', level: 1 })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);

    // 记一笔 -> 记出金 -> /cash?new=payout opens 记出金 sheet.
    await page.getByRole('button', { name: '记一笔' }).click();
    await menu.getByRole('menuitem', { name: /记出金/ }).click();
    dlg = dialog(page, '记出金');
    await expect(dlg).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#/cash');
    await expect(dlg.getByLabel('出金账号')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);

    // Palette quick action: Ctrl+K -> 记出金 -> Enter executes and opens the payout sheet.
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await expect(palette).toBeVisible();
    const input = palette.getByRole('combobox', { name: '搜索导航与快捷操作' });
    await input.fill('记出金');
    await expect(palette.getByRole('option').first()).toContainText('记出金');
    await expect(input).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(palette).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#/cash');
    dlg = dialog(page, '记出金');
    await expect(dlg).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.location.search)).toBe('');
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);

    // Quick link #/settings?new=firm opens 新建机构 and clears the param.
    await navigateHash(page, '#/settings?new=firm');
    const firmDlg = dialog(page, '新建机构');
    await expect(firmDlg).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.location.search)).toBe('');
    await page.keyboard.press('Escape');
    await expect(firmDlg).toHaveCount(0);

    // Account detail quick action: #/accounts/:id?new=pnl opens 记收益 directly.
    await openApexDetail(page);
    const accountId = page.url().split('#/accounts/')[1];
    await navigateHash(page, `#/accounts/${accountId}?new=pnl`);
    const pnlDlg = dialog(page, '记收益');
    await expect(pnlDlg).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.location.search)).toBe('');
    await page.keyboard.press('Escape');
    await expect(pnlDlg).toHaveCount(0);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('Sheet focus trap holds Tab/Shift+Tab inside the dialog and Escape closes it', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedViaUi(page);
    await openApexDetail(page);

    const costTrigger = page.locator('main').getByRole('button', { name: '记成本' }).first();
    await costTrigger.click();
    const dlg = dialog(page, '记成本');
    await expect(dlg).toBeVisible();
    await page.waitForTimeout(120);

    expect((await focusInfo(page)).insideDialog).toBe(true);

    // Tab forward 30 times and Shift+Tab backward 10 times: focus never escapes the sheet.
    for (let i = 0; i < 30; i += 1) {
      await page.keyboard.press('Tab');
      const info = await focusInfo(page);
      expect(info.insideDialog, `Tab #${i + 1} escaped the sheet to ${info.tag} "${info.label}"`).toBe(true);
    }
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press('Shift+Tab');
      const info = await focusInfo(page);
      expect(info.insideDialog, `Shift+Tab #${i + 1} escaped the sheet to ${info.tag} "${info.label}"`).toBe(true);
    }

    // Escape closes the sheet; the page stays intact.
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('Settings sheet restores focus to its trigger after Escape', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/settings');
    const trigger = page.locator('main').getByRole('button', { name: '新建机构' }).first();
    await trigger.click();
    const dlg = dialog(page, '新建机构');
    await expect(dlg).toBeVisible();
    await page.waitForTimeout(100);
    // Focus starts inside the dialog.
    expect((await focusInfo(page)).insideDialog).toBe(true);
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      expect((await focusInfo(page)).insideDialog).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('AccountDetail sheets restore focus to their trigger after Escape and the close button', async ({
    page,
  }, testInfo) => {
    // F-03 fix: AccountDetailPage keeps its sheets mounted and restores focus to the opener.
    const diag = attachDiagnostics(page);
    await seedViaUi(page);
    await openApexDetail(page);

    const costTrigger = page.locator('main').getByRole('button', { name: '记成本' }).first();
    await costTrigger.click();
    const costDlg = dialog(page, '记成本');
    await expect(costDlg).toBeVisible();
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    await expect(costDlg).toHaveCount(0);
    await expect(costTrigger).toBeFocused();

    // Close-button path on the 调整分成 sheet (opened from the header 更多 menu).
    const moreTrigger = page.locator('main').getByRole('button', { name: '更多', exact: true }).first();
    await clickMoreAction(page, '调整分成');
    const splitDlg = dialog(page, '调整分成比例');
    await expect(splitDlg).toBeVisible();
    await page.waitForTimeout(120);
    await splitDlg.getByRole('button', { name: '关闭面板' }).click();
    await expect(splitDlg).toHaveCount(0);
    await expect(moreTrigger).toBeFocused();

    // 记收益 sheet via Escape.
    const pnlTrigger = page.locator('main').getByRole('button', { name: '记收益' }).first();
    await pnlTrigger.click();
    const pnlDlg = dialog(page, '记收益');
    await expect(pnlDlg).toBeVisible();
    await page.waitForTimeout(120);
    await page.keyboard.press('Escape');
    await expect(pnlDlg).toHaveCount(0);
    await expect(pnlTrigger).toBeFocused();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('ConfirmDialog closes on Escape without deleting and restores focus', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedViaUi(page);
    await openApexDetail(page);

    // Destructive ConfirmDialog (header 更多 → 删除账号): Escape cancels (nothing deleted)
    // and restores focus to the 更多 trigger (MoreActionsMenu refocuses its trigger first).
    const moreTrigger = page.locator('main').getByRole('button', { name: '更多', exact: true }).first();
    await clickMoreAction(page, '删除账号');
    const confirm = dialog(page, '删除账号');
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('永久删除账号');
    await expect(confirm).toContainText('确定要删除账号');
    await expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')))
      .toBe(true);
    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);
    await expect(moreTrigger).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('StatusMenu moves keyboard focus into the menu so Arrow/Escape/Tab work', async ({
    page,
  }, testInfo) => {
    // F-02 fix: focus enters the menu on the active option; arrows move, Escape closes and
    // restores focus, Tab closes the menu instead of leaving it open behind the focus.
    const diag = attachDiagnostics(page);
    await seedViaUi(page);
    await openApexDetail(page);

    const statusTrigger = page.getByRole('button', { name: '切换账号状态，当前为 Funded' }).first();
    await statusTrigger.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: '切换账号状态' });
    await expect(menu).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="menu"]')))
      .toBe(true);
    const focusedOption = page.locator('[role="menu"] [role="menuitemradio"]:focus');
    await expect(focusedOption).toContainText('Funded');
    await page.keyboard.press('ArrowDown');
    await expect(focusedOption).toContainText('Live');
    await page.keyboard.press('ArrowUp');
    await expect(focusedOption).toContainText('Funded');

    // Escape closes without changing the status and restores focus to the trigger.
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(statusTrigger).toBeFocused();
    await expect(statusTrigger).toHaveAttribute('aria-label', '切换账号状态，当前为 Funded');

    // Mouse open + Tab closes the menu (does not leave it open behind the moving focus).
    await statusTrigger.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole('button', { name: '切换账号状态，当前为 Funded' }).first()).toBeVisible();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('keyboard Tab traversal shows a visible focus indicator on every stop', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedViaUi(page);
    // Reload so the sequential focus navigation starting point is the top of the document.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForApp(page);
    await waitForSettled(page, 200);

    type Stop = { label: string; tag: string; outline: string; ok: boolean };
    const stops: Stop[] = [];
    for (let i = 0; i < 30; i += 1) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el);
        const outlineOk =
          cs.outlineStyle !== 'none' &&
          cs.outlineStyle !== 'hidden' &&
          parseFloat(cs.outlineWidth) >= 1.5 &&
          !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.outlineColor);
        let ringOk = cs.boxShadow !== 'none' && cs.boxShadow.length > 0;
        // Inputs inside a Field shell use a focus-within ring/outline on a wrapper.
        let p: HTMLElement | null = el.parentElement;
        for (let depth = 0; depth < 3 && p && !ringOk; depth += 1) {
          const pcs = getComputedStyle(p);
          if (pcs.boxShadow !== 'none' && pcs.boxShadow.length > 0) ringOk = true;
          if (
            pcs.outlineStyle !== 'none' &&
            pcs.outlineStyle !== 'hidden' &&
            parseFloat(pcs.outlineWidth) >= 1.5
          ) {
            ringOk = true;
          }
          p = p.parentElement;
        }
        return {
          label: (
            el.getAttribute('aria-label') ||
            el.innerText ||
            el.getAttribute('placeholder') ||
            el.tagName
          )
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 48),
          tag: el.tagName.toLowerCase(),
          outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
          ok: Boolean(outlineOk || ringOk),
        };
      });
      if (info) stops.push(info);
    }

    expect(stops.length, 'Tab should visit at least 10 interactive stops').toBeGreaterThanOrEqual(10);
    const missing = stops.filter((s) => !s.ok);
    expect(
      missing,
      `Elements without a visible focus indicator: ${missing.map((s) => `${s.tag} "${s.label}" [${s.outline}]`).join(' | ')}`,
    ).toEqual([]);
    // Sidebar brand + nav + top bar controls are reachable; the palette trigger shows the amber 2px outline.
    const paletteStop = stops.find((s) => s.label.includes('打开命令面板'));
    expect(paletteStop, 'Ctrl+K trigger should be in the Tab order').toBeTruthy();
    expect(paletteStop?.outline).toMatch(/solid 2px/);
    expect(stops.some((s) => s.label.includes('PropStats 首页'))).toBe(true);
    expect(stops.some((s) => s.label === '总览' || s.label.includes('总览'))).toBe(true);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
