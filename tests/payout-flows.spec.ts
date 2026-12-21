/**
 * Phase 4 payout flows spec (mock profile).
 *  - No auto-fill: switching a payout to 已到账 (new payout AND pending → paid) leaves
 *    实际到账（净额） blank and disables save until a valid net is entered; comparison,
 *    ratio and diff only render once a net value exists. Verified on BOTH the cash page
 *    sheet and the account-detail sheet.
 *  - 按估算填入 $X explicitly fills the estimate (then the user can override it).
 *  - 标记到账 flow from a pending row (cash table + account-detail 成本与出金 tab) opens
 *    paid with a blank net; saving with a custom actual net ($880 on $1,000 gross) shows
 *    toast 已标记到账 and updates ledger/summary/KPIs.
 *  - Paid edits keep the saved net; leaving 已到账 and re-entering clears it again.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dialog,
  dismissToasts,
  mockCall,
  navigateHash,
  openApp,
  resetMockState,
  selectByText,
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

interface PayoutLite {
  status: string;
  grossCents: number;
  netCents: number | null;
  paidOn: string | null;
  requestedOn: string;
  expectedNetCents: number;
  actualRatioBps: number | null;
}

test.describe('Payout flows — no auto-fill, estimate button, 标记到账 (mock)', () => {
  test('cash page: new paid payout starts blank + disabled save; 按估算填入 explicit; custom net $880 on $1,000 saves', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const main = page.locator('main');

    // Pre-create a pending $1,000 payout so the ledger has a pending row alongside.
    await navigateHash(page, '#/cash?new=payout');
    let dlg = dialog(page, '记出金');
    await expect(dlg).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.location.search)).toBe('');
    await selectByText(dlg.getByLabel('出金账号'), 'Apex 50K');
    await dlg.getByLabel('申请日期').fill('2026-12-18');
    await dlg.getByLabel('申请金额').fill('1000');
    await dismissToasts(page);
    await dlg.getByRole('button', { name: '保存出金' }).click();
    await expect(page.getByText('已记录出金').first()).toBeVisible();
    await expect(dlg).toHaveCount(0);
    await waitForSettled(page, 250);
    const metric = (name: string) => main.locator(`[data-metric="${name}"]`);
    await expect(metric('pending-out')).toContainText(/在途出金\s*\$1,000\.00/);
    await expect(metric('cash-net')).toContainText('$0.00');
    await expect(main.getByTestId('cash-ledger-table').locator('tr[data-row-status="pending"]')).toHaveCount(1);
    await expect(main.getByRole('button', { name: '标记到账 Apex 50K $1,000.00' })).toBeVisible();

    // New payout → 已到账: actual net is blank, save disabled, no comparison until a net exists.
    await navigateHash(page, '#/cash?new=payout');
    dlg = dialog(page, '记出金');
    await expect(dlg).toBeVisible();
    await selectByText(dlg.getByLabel('出金账号'), 'Apex 50K');
    await dlg.getByLabel('申请日期').fill('2026-12-19');
    await dlg.getByLabel('申请金额').fill('1000');
    await expect(dlg.getByLabel('申请金额')).toHaveValue('1000');
    await dlg.getByRole('radio', { name: '已到账' }).click();

    const netInput = dlg.getByLabel('实际到账（净额）');
    const saveBtn = dlg.getByRole('button', { name: '保存出金' });
    await expect(netInput).toHaveValue('');
    await expect(saveBtn).toBeDisabled();
    await expect(dlg).toContainText('按估算填入 $900.00'); // 1,000 × 90%
    await expect(dlg).not.toContainText('实际比例');
    await expect(dlg).not.toContainText('实际到账与估算差异');
    // Saving while disabled is impossible; filling the net too high keeps it disabled.
    await netInput.fill('1200');
    await expect(dlg).toContainText('实际到账金额不能高于申请金额');
    await expect(saveBtn).toBeDisabled();
    await expect(dlg).not.toContainText('实际比例');
    await expect(dlg).not.toContainText('实际到账与估算差异');

    // 按估算填入 explicitly fills 900.00 and enables saving; comparison shows "一致".
    await netInput.fill('');
    await expect(saveBtn).toBeDisabled();
    await dlg.getByRole('button', { name: /按估算填入 \$900\.00/ }).click();
    await expect(netInput).toHaveValue('900.00');
    await expect(saveBtn).toBeEnabled();
    await expect(dlg).toContainText('实际比例');
    await expect(dlg).toContainText('90%');
    // Exact estimate: comparison row appears with the "consistent" state (no variance warning).
    await expect(dlg).toContainText('实际到账与估算差异');
    await expect(dlg).toContainText('与按当前分成估算一致');

    // Override with the bank's actual net $880 → 88% / −$20.00 below estimate.
    await netInput.fill('880');
    await expect(saveBtn).toBeEnabled();
    await expect(dlg).toContainText('实际比例');
    await expect(dlg).toContainText('88%');
    await expect(dlg).toContainText('实际到账与估算差异');
    await expect(dlg).toContainText('−$20.00');
    await dismissToasts(page);
    await saveBtn.click();
    await expect(page.getByText('已记录出金').first()).toBeVisible();
    await expect(dlg).toHaveCount(0);
    await waitForSettled(page, 300);

    // Ledger + summary: paid row actual +$880.00 (88%, −$20.00), the $1,000 pending still open.
    const table = main.getByTestId('cash-ledger-table');
    const paidRow = table.locator('tr[data-row-status="paid"]');
    await expect(paidRow).toContainText('已到账');
    await expect(paidRow).toContainText(/申请\s*\$1,000\.00/);
    await expect(paidRow).toContainText(/预计\s*\$900\.00/);
    await expect(paidRow).toContainText(/实际\s*\+\$880\.00/);
    await expect(paidRow).toContainText(/比例\s*88%/);
    await expect(paidRow).toContainText('−$20.00');
    await expect(paidRow).not.toContainText('与预计一致');
    await expect(table.locator('tr[data-row-status="pending"]')).toHaveCount(1);
    await expect(metric('paid-out')).toContainText(/实际到账出金\s*\$880\.00/);
    await expect(metric('pending-out')).toContainText(/在途出金\s*\$1,000\.00/);
    await expect(metric('costs')).toContainText(/已支付成本\s*\$0\.00/);
    await expect(metric('cash-net')).toContainText('+$880.00');

    const ledger1 = await mockCall<{ payouts: PayoutLite[] }>(page, 'list_cash_ledger');
    const paidViaNew = ledger1.payouts.find((p) => p.requestedOn === '2026-12-19');
    expect(paidViaNew).toMatchObject({
      status: 'paid',
      grossCents: 100000,
      netCents: 88000,
      requestedOn: '2026-12-19',
      expectedNetCents: 90000,
      actualRatioBps: 8800,
    });

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('cash page: 标记到账 on pending row opens paid with blank net; $880 on $1,000 saves with toast 已标记到账', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const main = page.locator('main');
    const accId = (await mockCall<Array<{ id: string }>>(page, 'list_accounts'))[0].id;
    await mockCall(page, 'save_payout', {
      accountId: accId,
      requestedOn: '2026-12-18',
      status: 'pending',
      grossCents: 100000,
      note: '待处理出金',
    });
    await navigateHash(page, '#/cash');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSettled(page);
    const metric = (name: string) => main.locator(`[data-metric="${name}"]`);
    await expect(metric('pending-out')).toContainText(/在途出金\s*\$1,000\.00/);

    // Open the mark-paid sheet from the pending row's 标记到账 button.
    await main.getByRole('button', { name: '标记到账 Apex 50K $1,000.00' }).click();
    const dlg = dialog(page, '编辑出金');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('将这笔待处理出金标记为已到账');
    await expect(dlg.getByRole('radio', { name: '已到账' })).toHaveAttribute('aria-checked', 'true');
    const netInput = dlg.getByLabel('实际到账（净额）');
    const saveBtn = dlg.getByRole('button', { name: '保存修改' });
    await expect(netInput).toHaveValue('');
    await expect(saveBtn).toBeDisabled();
    await expect(dlg).toContainText('按估算填入 $900.00');
    await expect(dlg).not.toContainText('实际到账与估算差异');
    await expect(dlg).not.toContainText('实际比例');

    // Escape closes without writing and restores focus to the 标记到账 row trigger.
    const markBtn = main.getByRole('button', { name: '标记到账 Apex 50K $1,000.00' });
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(markBtn).toBeFocused();
    await markBtn.click();
    await expect(dlg).toBeVisible();
    await expect(netInput).toHaveValue('');
    await expect(saveBtn).toBeDisabled();

    // Fill the bank's actual net $880 (subtle: gross 1,000, estimate 900) and save.
    await netInput.fill('880');
    await expect(saveBtn).toBeEnabled();
    await expect(dlg).toContainText('实际比例');
    await expect(dlg).toContainText('88%');
    await expect(dlg).toContainText('实际到账与估算差异');
    await expect(dlg).toContainText('−$20.00');
    await dismissToasts(page);
    await saveBtn.click();
    await expect(page.getByText('已标记到账').first()).toBeVisible();
    await expect(dlg).toHaveCount(0);
    await waitForSettled(page, 300);

    // Ledger: pending row gone; paid row shows 申请 $1,000.00 / 预计 $900.00 / 实际 +$880.00 / 比例 88% / −$20.00.
    const table = main.getByTestId('cash-ledger-table');
    await expect(table.locator('tr[data-row-status="pending"]')).toHaveCount(0);
    const paidRow = table.locator('tr[data-row-status="paid"]');
    await expect(paidRow).toHaveCount(1);
    await expect(paidRow).toContainText(/申请\s*\$1,000\.00/);
    await expect(paidRow).toContainText(/预计\s*\$900\.00/);
    await expect(paidRow).toContainText(/实际\s*\+\$880\.00/);
    await expect(paidRow).toContainText(/比例\s*88%/);
    await expect(paidRow).toContainText('−$20.00');
    await expect(paidRow).toContainText('实际到账与预计到账存在差异');
    await expect(metric('paid-out')).toContainText(/实际到账出金\s*\$880\.00/);
    await expect(metric('pending-out')).toContainText(/在途出金\s*\$0\.00/);
    await expect(metric('costs')).toContainText(/已支付成本\s*\$0\.00/);
    await expect(metric('cash-net')).toContainText('+$880.00');

    // API (mock) truth: paid on the mark-paid date with net 88000, not the 90000 estimate.
    const ledger = await mockCall<{ payouts: PayoutLite[] }>(page, 'list_cash_ledger');
    expect(ledger.payouts).toHaveLength(1);
    expect(ledger.payouts[0]).toMatchObject({
      status: 'paid',
      grossCents: 100000,
      netCents: 88000,
      requestedOn: '2026-12-18',
      expectedNetCents: 90000,
      actualRatioBps: 8800,
    });
    expect(ledger.payouts[0].paidOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const dash = await mockCall<{ summary: { cashNetCents: number; paidOutCents: number; totalCostsCents: number } }>(
      page,
      'get_dashboard',
      {},
    );
    expect(dash.summary).toMatchObject({ cashNetCents: 88000, paidOutCents: 88000, totalCostsCents: 0 });

    // Paid edit keeps the saved net; leaving 已到账 and re-entering clears it and disables save.
    await table.getByRole('button', { name: '编辑出金记录' }).click();
    const editDlg = dialog(page, '编辑出金');
    await expect(editDlg).toBeVisible();
    await expect(editDlg.getByLabel('实际到账（净额）')).toHaveValue('880.00');
    await expect(editDlg.getByRole('button', { name: '保存修改' })).toBeEnabled();
    await editDlg.getByRole('radio', { name: '待处理' }).click();
    await expect(editDlg.getByRole('button', { name: '保存修改' })).toBeEnabled();
    await editDlg.getByRole('radio', { name: '已到账' }).click();
    await expect(editDlg.getByLabel('实际到账（净额）')).toHaveValue('');
    await expect(editDlg.getByRole('button', { name: '保存修改' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(editDlg).toHaveCount(0);
    // Closing the cash-page payout sheet restores focus to its 编辑出金记录 trigger.
    await expect(table.getByRole('button', { name: '编辑出金记录' })).toBeFocused();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('account detail: new paid starts blank + disabled; 按估算填入; pending → 标记到账 ($880) toast + KPI update; paid edit keeps net', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const main = page.locator('main');
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    await main.getByRole('link', { name: 'Apex 50K' }).click();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await waitForSettled(page);
    const kpi = main.locator('section[aria-label="账号关键指标"]');

    /* ----- 1. New paid payout in the account sheet: net blank + save disabled ----- */
    await main.getByRole('button', { name: '记出金' }).first().click();
    let dlg = dialog(page, '记出金');
    await expect(dlg).toBeVisible();
    await dlg.getByLabel('申请出金毛额').fill('500');
    await dlg.getByLabel('申请日期').fill('2026-12-17');
    await dlg.getByRole('radio', { name: '已到账' }).click();
    const newNet = dlg.getByLabel('实际到账净额');
    const submitNew = dlg.getByRole('button', { name: '记出金' });
    await expect(newNet).toHaveValue('');
    await expect(submitNew).toBeDisabled();
    await expect(dlg).toContainText('待填写实际到账');
    await expect(dlg).toContainText('按估算填入 $450.00'); // 500 × 90%
    // Values only appear once a net exists (the hint sentence mentions "实际比例与差额" generically).
    await expect(dlg).toContainText('填写后才显示实际比例与差额');
    await expect(dlg).not.toContainText('与估算差额');
    await expect(dlg).not.toContainText('80%');
    await expect(dlg).not.toContainText('−$50.00');
    // 按估算填入 $450.00 explicitly fills the net and enables save; override to $400.
    await dlg.getByRole('button', { name: /按估算填入 \$450\.00/ }).click();
    await expect(newNet).toHaveValue('450.00');
    await expect(submitNew).toBeEnabled();
    await expect(dlg).toContainText('与估算一致（按 90%）');
    await newNet.fill('400');
    await expect(submitNew).toBeEnabled();
    await expect(dlg).toContainText('实际比例');
    await expect(dlg).toContainText('80%');
    await expect(dlg).toContainText('与估算差额');
    await expect(dlg).toContainText('−$50.00');
    await dismissToasts(page);
    await submitNew.click();
    await expect(page.getByText('出金已记录').first()).toBeVisible();
    await expect(dlg).toHaveCount(0);
    await waitForSettled(page, 300);
    await expect(kpi).toContainText(/已落袋净收益\s*\+\$400\.00/);
    await expect(kpi).toContainText(/到账出金（含在途）\s*\$400\.00/);

    /* ----- 2. Pending payout $1,000 recorded via the sheet ----- */
    await dismissToasts(page);
    await main.getByRole('button', { name: '记出金' }).first().click();
    dlg = dialog(page, '记出金');
    await expect(dlg).toBeVisible();
    await dlg.getByLabel('申请出金毛额').fill('1000');
    await dlg.getByLabel('申请日期').fill('2026-12-18');
    await expect(dlg.getByRole('radio', { name: '待处理' })).toHaveAttribute('aria-checked', 'true');
    await dismissToasts(page);
    await dlg.getByRole('button', { name: '记出金' }).click();
    await expect(dlg).toHaveCount(0);
    await waitForSettled(page, 300);
    await expect(kpi).toContainText(/待处理出金\s*\$1,000\.00/);
    await expect(kpi).toContainText(/已落袋净收益\s*\+\$400\.00/);

    /* ----- 3. 成本与出金 tab: 标记到账 → 已到账 with blank net; save $880 ----- */
    await page.getByRole('tab', { name: /成本与出金/ }).click();
    const cashTab = page.getByRole('tabpanel', { name: '成本与出金' });
    await expect(cashTab).toBeVisible();
    const markBtn = cashTab.getByRole('button', {
      name: '标记到账：Apex 50K · 申请毛额 $1,000.00 · 2026.12.18',
    });
    await expect(markBtn).toBeVisible();
    await expect(cashTab).toContainText('待到账 · 到账后按银行实际净额「标记到账」');
    await markBtn.click();
    dlg = dialog(page, '标记到账');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('归属账号：Apex 50K · 申请毛额 $1,000.00');
    await expect(dlg.getByRole('radio', { name: '已到账' })).toHaveAttribute('aria-checked', 'true');
    const markNet = dlg.getByLabel('实际到账净额');
    const markSubmit = dlg.getByRole('button', { name: '标记到账' });
    await expect(markNet).toHaveValue('');
    await expect(markSubmit).toBeDisabled();
    await expect(dlg).toContainText('按估算填入 $900.00');
    await expect(dlg).toContainText('待填写实际到账');
    await expect(dlg).toContainText('按银行实际到账填写净额后可保存');
    await expect(dlg).toContainText('填写后才显示实际比例与差额');
    await expect(dlg).not.toContainText('与估算差额');
    await expect(dlg).not.toContainText('88%');
    await expect(dlg).not.toContainText('−$20.00');
    // Actual net $880 on $1,000 (estimate $900) → 88%, −$20.00 below estimate.
    await markNet.fill('880');
    await dlg.getByLabel('实际到账日期').fill('2026-12-20');
    await expect(markSubmit).toBeEnabled();
    await expect(dlg).toContainText('实际比例');
    await expect(dlg).toContainText('88%');
    await expect(dlg).toContainText('与估算差额');
    await expect(dlg).toContainText('−$20.00');
    await expect(dlg).toContainText('实际到账与估算（90% · $900.00）相差 −$20.00，将按实际净额计入已落袋');
    await dismissToasts(page);
    await markSubmit.click();
    await expect(page.getByText('已标记到账').first()).toBeVisible();
    await expect(dlg).toHaveCount(0);
    await waitForSettled(page, 350);

    // KPI: paid 400 + 880 = 1,280; pending 0; gross requested 500 + 1,000 = 1,500; costs 0.
    await expect(kpi).toContainText(/已落袋净收益\s*\+\$1,280\.00/);
    await expect(kpi).toContainText(/到账出金（含在途）\s*\$1,280\.00/);
    await expect(kpi).toContainText(/待处理出金\s*\$0\.00/);
    await expect(kpi).toContainText(/已到账部分申请毛额\s*\$1,500\.00/);
    // Tab: paid $1,000 row now shows 实际到账 $880.00, 预计到账 $900.00, variance −$20.00; no pending 标记到账 button.
    await expect(cashTab.getByRole('button', { name: /^标记到账：/ })).toHaveCount(0);
    const markedRow = cashTab.locator('li').filter({ hasText: '毛额 $1,000.00' }).first();
    await expect(markedRow).toContainText('已到账');
    await expect(markedRow).toContainText('2026.12.20');
    await expect(markedRow).toContainText('实际到账 $880.00');
    await expect(markedRow).toContainText('预计到账 $900.00');
    await expect(markedRow).toContainText('−$20.00');
    await expect(markedRow).not.toContainText('标记到账');

    // API truth for the account.
    const detail = await mockCall<{ payouts: PayoutLite[]; account: { summary: { cashNetCents: number; paidOutCents: number; pendingOutCents: number } } }>(
      page,
      'get_account_detail',
      { accountId: (await mockCall<Array<{ id: string }>>(page, 'list_accounts'))[0].id },
    );
    expect(detail.account.summary).toMatchObject({ cashNetCents: 128000, paidOutCents: 128000, pendingOutCents: 0 });
    const p1000 = detail.payouts.find((p) => p.grossCents === 100000);
    expect(p1000).toMatchObject({
      status: 'paid',
      grossCents: 100000,
      netCents: 88000,
      requestedOn: '2026-12-18',
      paidOn: '2026-12-20',
      expectedNetCents: 90000,
      actualRatioBps: 8800,
    });

    // 4. Editing a paid payout keeps its saved net; re-entering 已到账 clears it.
    await cashTab
      .getByRole('button', { name: '编辑出金：已到账 2026.12.18' })
      .click();
    const editDlg = dialog(page, '编辑出金记录');
    await expect(editDlg).toBeVisible();
    await expect(editDlg.getByLabel('实际到账净额')).toHaveValue('880.00');
    await expect(editDlg.getByRole('button', { name: '保存修改' })).toBeEnabled();
    await editDlg.getByRole('radio', { name: '待处理' }).click();
    await editDlg.getByRole('radio', { name: '已到账' }).click();
    await expect(editDlg.getByLabel('实际到账净额')).toHaveValue('');
    await expect(editDlg.getByRole('button', { name: '保存修改' })).toBeDisabled();
    const editTrigger = cashTab.getByRole('button', { name: '编辑出金：已到账 2026.12.18' });
    await page.keyboard.press('Escape');
    await expect(editDlg).toHaveCount(0);
    await expect(editTrigger).toBeFocused();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
