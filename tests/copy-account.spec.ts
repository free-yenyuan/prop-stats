/**
 * 复制账号 (duplicate account) feature spec (mock profile).
 *  - From the accounts list: icon button "复制账号 Apex 50K" opens the duplicate sheet
 *    prefilled with firm/plan/size/notes, name "<source> 副本", status Eval, openedOn today,
 *    and NO custom split when the source is inherited (90% account_type).
 *  - Creating navigates to the new account detail: zero ledger/trades/imports/aliases,
 *    only the initial Eval status history entry and today's 90% account_type split row;
 *    the original account is unchanged.
 *  - From the detail header: 复制账号 on an account with a custom split (72.5% override)
 *    and notes carries the custom split and notes; Escape cancels and restores focus to
 *    the 复制账号 trigger; the created copy has the override from today with no ledger.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dialog,
  dismissToasts,
  navigateHash,
  openApp,
  panel,
  resetMockState,
  selectByText,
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

async function browserToday(page: Page): Promise<string> {
  return page.evaluate(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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

interface AccountDetailLite {
  account: {
    id: string;
    name: string;
    firmName: string;
    accountTypeName: string | null;
    sizeCents: number;
    status: string;
    openedOn: string;
    closedOn: string | null;
    notes: string;
    currentSplitBps: number;
    currentSplitSource: string;
    aliases: Array<{ externalId: string }>;
    latestBalanceCents: number | null;
    tradeCount: number;
    summary: {
      preSplitPnlCents: number;
      afterSplitPnlCents: number;
      totalCostsCents: number;
      paidOutCents: number;
      pendingOutCents: number;
      cashNetCents: number;
      tradingDays: number;
    };
  };
  splitRates: Array<{ effectiveFrom: string; splitBps: number; source: string }>;
  dailyPnl: unknown[];
  costs: unknown[];
  payouts: unknown[];
  manualPnl: unknown[];
  trades: unknown[];
  imports: unknown[];
  statusHistory: Array<{ status: string }>;
}

test.describe('复制账号 (mock)', () => {
  test('from list: inherits 90% (no custom override), Eval + today, zero ledger, original unchanged', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const today = await browserToday(page);

    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    const main = page.locator('main');
    const originalRow = main.getByRole('row', { name: /Apex 50K/ });
    await expect(originalRow).toContainText('Funded');
    await expect(originalRow).toContainText('90%');
    await expect(originalRow).toContainText('+$1,865.25');
    await expect(originalRow).toContainText('+$1,678.72');
    await expect(originalRow).toContainText('$51,865.25');
    const originalId = decodeURIComponent(
      ((await main.getByRole('link', { name: 'Apex 50K' }).getAttribute('href')) ?? '').split('#/accounts/')[1] ?? '',
    );
    expect(originalId).toBeTruthy();

    // Copy icon button on the list row.
    await main.getByRole('button', { name: '复制账号 Apex 50K' }).click();
    const dlg = dialog(page, '复制账号');
    await expect(dlg).toBeVisible();
    // Phase 4: the duplicate sheet copy is compressed into the sheet description (no separate callout).
    await expect(dlg).toContainText('仅复制「Apex 50K」的账号配置（机构、类型、规模、备注、分成规则）');
    await expect(dlg).toContainText('不复制盈亏、成本、出金、交易、导入记录与状态历史');
    const dlgText = await dlg.innerText();
    expect((dlgText.match(/仅复制「Apex 50K」/g) ?? []).length, 'no duplicated copy callout').toBe(1);
    await expect(dlg).not.toContainText('不会复制 Tradovate ID');

    // Prefilled configuration.
    await expect(dlg.getByLabel('账号名称')).toHaveValue('Apex 50K 副本');
    await expect(dlg.getByLabel('机构')).toHaveValue(/./);
    await expect(dlg.getByLabel('机构').locator('option:checked')).toContainText('Apex Trader Funding');
    await expect(dlg.getByLabel('账号类型 / 计划（可选）').locator('option:checked')).toContainText('Funded 50K');
    await expect(dlg.getByLabel('账号规模')).toHaveValue('50000.00');
    await expect(dlg.getByLabel('初始状态')).toHaveValue('eval');
    await expect(dlg.getByLabel('开户日期')).toHaveValue(today);
    // Inherited split -> custom split input left blank, single-line hint shows inherited 90%.
    await expect(dlg.getByLabel('自定义分成比例（可选）')).toHaveValue('');
    await expect(dlg).toContainText('留空继承账号类型「Funded 50K」：90%（账号类型）。');
    await expect(dlg).toContainText('账号类型「Funded 50K」');
    // No initial cost is prefilled.
    await expect(dlg.getByLabel('成本金额')).toHaveValue('');

    await dismissToasts(page);
    await dlg.getByRole('button', { name: '创建副本' }).click();
    await expect(page.getByText('账号已复制').first()).toBeVisible();
    await expect(dlg).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Apex 50K 副本', level: 1 })).toBeVisible();
    await waitForSettled(page);
    const copyId = page.url().split('#/accounts/')[1];
    expect(copyId).toBeTruthy();
    expect(copyId).not.toBe(originalId);

    // New detail header: Eval, inherited 90% (account_type), opened today, no Tradovate alias.
    await expect(main.getByRole('button', { name: '切换账号状态，当前为 Eval' }).first()).toBeVisible();
    await expect(main.getByRole('button', { name: '调整分成比例，当前 90%（账号类型）' })).toBeVisible();
    await expect(main.locator('header').first()).toContainText('Funded 50K');
    await expect(main.locator('header').first()).toContainText('$50,000.00');
    const headerText = await main.locator('header').first().innerText();
    expect(headerText).toContain(today.replace(/-/g, '.'));
    expect(headerText).not.toContain('PAAPEX2514430000043');

    // KPI strip (Phase 4 condensed layout): all zero, 0 trading days, no balance.
    const kpi = main.locator('section[aria-label="账号关键指标"]');
    await expect(kpi).toContainText(/已落袋净收益\s*\$0\.00/);
    await expect(kpi).toContainText(/到账出金（含在途）\s*\$0\.00/);
    await expect(kpi).toContainText(/总成本\s*\$0\.00/);
    await expect(kpi).toContainText(/0\s*个交易日（盈利 0 \/ 亏损 0）/);
    await expect(kpi).toContainText(/Tradovate 余额\s*—/);

    // Empty states on the copied account.
    await expect(main).toContainText('暂无收益记录');
    await page.getByRole('tab', { name: /交易记录/ }).click();
    await expect(page.getByRole('tabpanel', { name: '交易记录' })).not.toContainText('146');
    await page.getByRole('tab', { name: /导入记录/ }).click();
    const importTab = page.getByRole('tabpanel', { name: '导入记录' });
    await expect(importTab).toContainText('暂无导入记录');
    await expect(importTab).not.toContainText('已导入');
    await expect(importTab).not.toContainText('新增');

    // 分成与状态 tab: one split row (today, 90%, account_type) and one Eval history entry.
    await page.getByRole('tab', { name: /分成与状态/ }).click();
    const splitRows = panel(page, '分成比例历史').locator('tbody tr');
    await expect(splitRows).toHaveCount(1);
    await expect(splitRows.first()).toContainText(today.replace(/-/g, '.'));
    await expect(splitRows.first()).toContainText('90%');
    await expect(splitRows.first()).toContainText('账号类型');
    await expect(splitRows.first()).toContainText('当前');
    const statusHistory = panel(page, '状态变更历史').locator('ol li');
    await expect(statusHistory).toHaveCount(1);
    await expect(statusHistory.first()).toContainText('Eval');
    await expect(statusHistory.first()).toContainText('当前状态');

    // Mock API: the copy is configuration-only; no ledger, trades, imports, aliases or costs.
    const copy = await mockCall<AccountDetailLite>(page, 'get_account_detail', { accountId: copyId });
    expect(copy.account).toMatchObject({
      name: 'Apex 50K 副本',
      firmName: 'Apex Trader Funding',
      accountTypeName: 'Funded 50K',
      sizeCents: 5_000_000,
      status: 'eval',
      openedOn: today,
      closedOn: null,
      notes: '',
      currentSplitBps: 9000,
      currentSplitSource: 'account_type',
      latestBalanceCents: null,
      tradeCount: 0,
    });
    expect(copy.account.aliases).toEqual([]);
    expect(copy.account.summary).toMatchObject({
      preSplitPnlCents: 0,
      afterSplitPnlCents: 0,
      totalCostsCents: 0,
      paidOutCents: 0,
      pendingOutCents: 0,
      cashNetCents: 0,
      tradingDays: 0,
    });
    expect(copy.dailyPnl).toEqual([]);
    expect(copy.costs).toEqual([]);
    expect(copy.payouts).toEqual([]);
    expect(copy.manualPnl).toEqual([]);
    expect(copy.trades).toEqual([]);
    expect(copy.imports).toEqual([]);
    expect(copy.splitRates.map((r) => [r.effectiveFrom, r.splitBps, r.source])).toEqual([
      [today, 9000, 'account_type'],
    ]);
    expect(copy.statusHistory.map((h) => h.status)).toEqual(['eval']);

    // Original Apex 50K is untouched.
    const original = await mockCall<AccountDetailLite>(page, 'get_account_detail', { accountId: originalId });
    expect(original.account).toMatchObject({
      name: 'Apex 50K',
      status: 'funded',
      openedOn: '2026-12-01',
      currentSplitBps: 9000,
      currentSplitSource: 'account_type',
      latestBalanceCents: 5_186_525,
      tradeCount: 146,
    });
    expect(original.account.aliases.map((a) => a.externalId)).toEqual(['PAAPEX2514430000043']);
    expect(original.account.summary).toMatchObject({
      preSplitPnlCents: 186525,
      afterSplitPnlCents: 167872,
      tradingDays: 11,
    });
    expect(original.dailyPnl).toHaveLength(11);
    expect(original.trades).toHaveLength(146);
    expect(original.imports).toHaveLength(2);
    expect(original.statusHistory.map((h) => h.status)).toEqual(['funded']);
    expect(original.splitRates.map((r) => [r.effectiveFrom, r.splitBps, r.source])).toEqual([
      ['2026-12-01', 9000, 'account_type'],
    ]);

    // List now has both accounts: the copy (Eval, 90%, $0.00) and the original.
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    const copyRow = main.getByRole('row', { name: /Apex 50K 副本/ });
    await expect(copyRow).toContainText('Eval');
    await expect(copyRow).toContainText('90%');
    await expect(copyRow).toContainText('$0.00');
    await expect(main.getByRole('row', { name: /Apex 50K(?! 副本)/ })).toContainText('$51,865.25');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('from detail: custom split (72.5%) and notes carry over, Escape restores focus, original untouched', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const today = await browserToday(page);

    // Create a source account with a custom split (72.5%) and notes.
    await navigateHash(page, '#/accounts?new=1');
    const createDlg = dialog(page, '新建账号');
    await expect(createDlg).toBeVisible();
    await selectByText(createDlg.getByLabel('机构'), 'Apex Trader Funding');
    await selectByText(createDlg.getByLabel('账号类型 / 计划（可选）'), 'Funded 50K');
    await createDlg.getByLabel('账号名称').fill('Custom Src');
    await createDlg.getByLabel('账号规模').fill('75000');
    await selectByText(createDlg.getByLabel('初始状态'), 'Funded');
    await createDlg.getByLabel('开户日期').fill('2026-12-03');
    await createDlg.getByLabel('自定义分成比例（可选）').fill('72.5');
    await createDlg.getByLabel('备注（可选）').fill('保留备注');
    await dismissToasts(page);
    await createDlg.getByRole('button', { name: '创建账号' }).click();
    await expect(page.getByRole('heading', { name: 'Custom Src', level: 1 })).toBeVisible();
    await waitForSettled(page);
    const sourceId = page.url().split('#/accounts/')[1];
    expect(sourceId).toBeTruthy();
    const main = page.locator('main');
    await expect(main.getByRole('button', { name: '调整分成比例，当前 72.5%（单账号自定义）' })).toBeVisible();
    await dismissToasts(page);

    // Phase 4: the detail copy action lives in the header 更多 menu.
    const moreTrigger = main.getByRole('button', { name: '更多', exact: true }).first();
    await expect(main.getByRole('button', { name: '复制账号' })).toHaveCount(0);
    await moreTrigger.click();
    const moreMenu = page.getByRole('menu', { name: '更多账号操作' });
    await expect(moreMenu).toBeVisible();
    await moreMenu.getByRole('menuitem', { name: '复制账号' }).click();
    let dlg = dialog(page, '复制账号');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('仅复制「Custom Src」的账号配置（机构、类型、规模、备注、分成规则）');
    await expect(dlg).toContainText('不复制盈亏、成本、出金、交易、导入记录与状态历史');
    await expect(dlg.getByLabel('账号名称')).toHaveValue('Custom Src 副本');
    await expect(dlg.getByLabel('账号类型 / 计划（可选）').locator('option:checked')).toContainText('Funded 50K');
    await expect(dlg.getByLabel('账号规模')).toHaveValue('75000.00');
    await expect(dlg.getByLabel('初始状态')).toHaveValue('eval');
    await expect(dlg.getByLabel('开户日期')).toHaveValue(today);
    await expect(dlg.getByLabel('备注（可选）')).toHaveValue('保留备注');
    // Custom split carried over from the account_override source.
    await expect(dlg.getByLabel('自定义分成比例（可选）')).toHaveValue('72.5');
    await expect(dlg).toContainText('使用自定义 72.5%（单账号自定义），不继承默认。');
    await expect(dlg.getByLabel('成本金额')).toHaveValue('');

    // Escape cancels and restores focus to the 更多 trigger (MoreActionsMenu refocuses it before
    // opening the sheet, so closing the sheet returns focus there too — F-03 for the copy sheet).
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(moreTrigger).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Custom Src', level: 1 })).toBeVisible();

    // Reopen via 更多 → 复制账号 and create the copy.
    await moreTrigger.click();
    await page.getByRole('menu', { name: '更多账号操作' }).getByRole('menuitem', { name: '复制账号' }).click();
    dlg = dialog(page, '复制账号');
    await expect(dlg).toBeVisible();
    await dismissToasts(page);
    await dlg.getByRole('button', { name: '创建副本' }).click();
    await expect(page.getByText('账号已复制').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Custom Src 副本', level: 1 })).toBeVisible();
    await waitForSettled(page);
    const copyId = page.url().split('#/accounts/')[1];
    expect(copyId).toBeTruthy();
    expect(copyId).not.toBe(sourceId);

    await expect(main.getByRole('button', { name: '切换账号状态，当前为 Eval' }).first()).toBeVisible();
    await expect(main.getByRole('button', { name: '调整分成比例，当前 72.5%（单账号自定义）' })).toBeVisible();
    await expect(main.locator('header').first()).toContainText('保留备注');
    await expect(main.locator('header').first()).toContainText('$75,000.00');
    const kpi = main.locator('section[aria-label="账号关键指标"]');
    await expect(kpi).toContainText(/已落袋净收益\s*\$0\.00/);
    await expect(kpi).toContainText(/0\s*个交易日（盈利 0 \/ 亏损 0）/);

    const copy = await mockCall<AccountDetailLite>(page, 'get_account_detail', { accountId: copyId });
    expect(copy.account).toMatchObject({
      name: 'Custom Src 副本',
      firmName: 'Apex Trader Funding',
      accountTypeName: 'Funded 50K',
      sizeCents: 7_500_000,
      status: 'eval',
      openedOn: today,
      notes: '保留备注',
      currentSplitBps: 7250,
      currentSplitSource: 'account_override',
      latestBalanceCents: null,
      tradeCount: 0,
    });
    expect(copy.account.aliases).toEqual([]);
    expect(copy.account.summary).toMatchObject({
      preSplitPnlCents: 0,
      afterSplitPnlCents: 0,
      totalCostsCents: 0,
      paidOutCents: 0,
      cashNetCents: 0,
      tradingDays: 0,
    });
    expect(copy.dailyPnl).toEqual([]);
    expect(copy.costs).toEqual([]);
    expect(copy.payouts).toEqual([]);
    expect(copy.manualPnl).toEqual([]);
    expect(copy.trades).toEqual([]);
    expect(copy.imports).toEqual([]);
    expect(copy.splitRates.map((r) => [r.effectiveFrom, r.splitBps, r.source])).toEqual([
      [today, 7250, 'account_override'],
    ]);
    expect(copy.statusHistory.map((h) => h.status)).toEqual(['eval']);

    // Source account is unchanged (still Funded, opened 2026-12-03, override 72.5%).
    const source = await mockCall<AccountDetailLite>(page, 'get_account_detail', { accountId: sourceId });
    expect(source.account).toMatchObject({
      name: 'Custom Src',
      status: 'funded',
      openedOn: '2026-12-03',
      notes: '保留备注',
      currentSplitBps: 7250,
      currentSplitSource: 'account_override',
    });
    expect(source.splitRates.map((r) => [r.effectiveFrom, r.splitBps, r.source])).toEqual([
      ['2026-12-03', 7250, 'account_override'],
    ]);
    expect(source.statusHistory.map((h) => h.status)).toEqual(['funded']);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
