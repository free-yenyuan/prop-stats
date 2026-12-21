/**
 * Accounts feature spec (mock profile).
 *  - list row: Apex 50K / Funded / 90% and status switching Eval -> Funded -> Live
 *    -> 已爆仓 -> 已关闭 -> Funded with recorded status history
 *  - create firm + plan (85%) in Settings, create account via #/accounts?new=1
 *    inheriting the plan split; add cost, manual P&L (positive and negative day),
 *    pending -> paid payout with actual net < gross; change split effective date
 *    and verify pre->post split scaling, negative-day scaling and split history.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dialog,
  dismissToasts,
  expectNoRenderError,
  navigateHash,
  openApp,
  panel,
  resetMockState,
  selectByText,
  waitForSettled,
} from './helpers';

const STATUS_SEQUENCE = ['Eval', 'Funded', 'Live', '已爆仓', '已关闭', 'Funded'] as const;

async function switchStatus(page: Page, current: string, next: string): Promise<void> {
  const trigger = page.getByRole('button', { name: `切换账号状态，当前为 ${current}` }).first();
  await trigger.click();
  const menu = page.getByRole('menu', { name: '切换账号状态' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitemradio', { name: new RegExp(`^${next}`) }).click();
  await expect(page.getByRole('button', { name: `切换账号状态，当前为 ${next}` }).first()).toBeVisible();
  await expect(page.getByText(`状态已切换为 ${next}`).first()).toBeVisible();
}

test.describe('Accounts (mock)', () => {
  test('list shows Apex 50K Funded 90%; status switching through all five states records history', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await waitForSettled(page);
    await page.locator('main').getByRole('button', { name: /载入示例数据/ }).first().click();
    await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);

    const main = page.locator('main');
    await expect(main.getByRole('heading', { name: '账号', level: 1 })).toBeVisible();

    // Row: Apex 50K, Funded badge, 90% split, pre→post, balance
    const trigger = main.getByRole('button', { name: '切换账号状态，当前为 Funded' }).first();
    await expect(trigger).toBeVisible();
    const row = main.getByRole('row', { name: /Apex 50K/ });
    await expect(row).toContainText('Apex Trader Funding');
    await expect(row).toContainText('Funded');
    await expect(row).toContainText('90%');
    await expect(row).toContainText('+$1,865.25');
    await expect(row).toContainText('+$1,678.72');
    await expect(row).toContainText('$51,865.25');
    await expect(row.getByRole('link', { name: 'Apex 50K' })).toBeVisible();

    // Summary tiles before switching: 1 active account
    const summary = main.locator('section[aria-label="账号汇总"]');
    await expect(summary).toContainText(/活跃账号\s*1\s*个/);
    await expect(summary).toContainText(/Funded 1/);

    // Switch through Eval -> Funded -> Live -> 已爆仓 -> 已关闭 -> back to Funded
    let current = 'Funded';
    for (const next of STATUS_SEQUENCE) {
      await switchStatus(page, current, next);
      current = next;
      await expect(main.getByRole('button', { name: `切换账号状态，当前为 ${next}` }).first()).toBeVisible();
      // After switching, the table row still shows the account with the new status label.
      await expect(main.getByRole('row', { name: /Apex 50K/ })).toContainText(next);
    }

    // 已爆仓 / 已关闭 are not active: after our round trip we are back to Funded (active=1).
    await expect(summary).toContainText(/活跃账号\s*1\s*个/);
    // Pause on 已关闭 briefly to verify active count = 0 is not needed; the history covers it.

    // Open account detail and verify recorded status history.
    await main.getByRole('link', { name: 'Apex 50K' }).click();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: '切换账号状态，当前为 Funded' }).first()).toBeVisible();

    await page.getByRole('tab', { name: /分成与状态/ }).click();
    const tab = page.getByRole('tabpanel', { name: '分成与状态' });
    await expect(tab).toBeVisible();
    const history = panel(page, '状态变更历史');
    const entries = history.locator('ol li');
    // initial Funded + 6 switches = 7 entries (newest first)
    await expect(entries).toHaveCount(7);
    for (const label of ['Eval', 'Funded', 'Live', '已爆仓', '已关闭']) {
      await expect(history).toContainText(label);
    }
    await expect(entries.first()).toContainText('Funded');
    await expect(entries.first()).toContainText('当前状态');

    // Split history shows the seeded 90% account_type row effective from opening date.
    const splitPanel = panel(page, '分成比例历史');
    await expect(splitPanel).toContainText('90%');
    await expect(splitPanel).toContainText('账号类型');
    await expect(splitPanel).toContainText('2026.12.01');

    await expectNoRenderError(page);
    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('create firm+plan via Settings, create account via ?new=1, cost/manual P&L/payout and split effective-dating', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);

    /* ---------- 1. Settings: firm (80%) + plan (85%) via #/settings?new=firm ---------- */
    await openApp(page, '#/settings?new=firm');
    const firmDialog = dialog(page, '新建机构');
    await expect(firmDialog).toBeVisible();
    // Quick-action param is cleared after opening the sheet.
    await expect.poll(() => page.evaluate(() => window.location.search)).toBe('');
    await firmDialog.getByLabel('机构名称').fill('QA Capital');
    await firmDialog.getByLabel('默认分成比例').fill('80');
    await firmDialog.getByRole('button', { name: '创建机构' }).click();
    await expect(page.getByText('已创建机构').first()).toBeVisible();
    await expect(firmDialog).toHaveCount(0);

    const firmRow = page.locator('[data-firm-row]').filter({ hasText: 'QA Capital' });
    await expect(firmRow).toContainText('默认分成 80%');

    // Create a plan with its own 85% split under QA Capital.
    const planGroup = page.locator('[data-firm-plans]').filter({ hasText: 'QA Capital' });
    await planGroup.getByRole('button', { name: '新建类型' }).click();
    const planDialog = dialog(page, '新建账号类型');
    await expect(planDialog).toBeVisible();
    await selectByText(planDialog.getByLabel('所属机构'), 'QA Capital');
    await planDialog.getByLabel('账号类型名称').fill('QA Eval 100K');
    await planDialog.getByLabel('分成比例（可选）').fill('85');
    await dismissToasts(page);
    await planDialog.getByRole('button', { name: '创建账号类型' }).click();
    await expect(page.getByText('已创建账号类型').first()).toBeVisible();
    await expect(planDialog).toHaveCount(0);
    await expect(page.locator('[data-plan-row]').filter({ hasText: 'QA Eval 100K' })).toContainText('自定义 85%');

    /* ---------- 2. Create account through #/accounts?new=1, inheriting plan split ---------- */
    await navigateHash(page, '#/accounts?new=1');
    const accDialog = dialog(page, '新建账号');
    await expect(accDialog).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.location.search)).toBe('');
    await selectByText(accDialog.getByLabel('机构'), 'QA Capital');
    await selectByText(accDialog.getByLabel('账号类型 / 计划（可选）'), 'QA Eval 100K');
    await accDialog.getByLabel('账号名称').fill('QA Alpha');
    await accDialog.getByLabel('账号规模').fill('100000');
    await accDialog.getByLabel('开户日期').fill('2026-12-05');
    // Leave custom split empty -> inherits plan split 85%.
    await expect(accDialog).toContainText('85%');
    await dismissToasts(page);
    await accDialog.getByRole('button', { name: '创建账号' }).click();
    await expect(page.getByText('账号已创建').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'QA Alpha', level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/#\/accounts\/acc_/);
    const accountId = page.url().split('#/accounts/')[1];
    expect(accountId).toBeTruthy();

    const main = page.locator('main');
    const kpi = main.locator('section[aria-label="账号关键指标"]');
    await waitForSettled(page);
    // Header: inherits 85% from account_type, status Eval
    await expect(
      main.getByRole('button', { name: '调整分成比例，当前 85%（账号类型）' }),
    ).toBeVisible();
    await expect(main.getByRole('button', { name: '切换账号状态，当前为 Eval' }).first()).toBeVisible();
    await expect(kpi).toContainText(/已落袋净收益\s*\$0\.00/);

    /* ---------- 3. Cost: purchase $500 on 2026-12-05 ---------- */
    await main.getByRole('button', { name: '记成本' }).first().click();
    const costDialog = dialog(page, '记成本');
    await expect(costDialog).toBeVisible();
    await costDialog.getByLabel('成本金额').fill('500');
    await costDialog.getByLabel('发生日期').fill('2026-12-05');
    await dismissToasts(page);
    await costDialog.getByRole('button', { name: '记成本' }).click();
    await expect(page.getByText('成本已记录').first()).toBeVisible();
    await expect(costDialog).toHaveCount(0);
    await expect(kpi).toContainText(/已落袋净收益\s*−\$500\.00/);
    await expect(kpi).toContainText(/总成本\s*\$500\.00/);

    /* ---------- 4. Manual P&L: +$2,000 on 12/08 and −$1,000 on 12/10 at 85% ---------- */
    await main.getByRole('button', { name: '记收益' }).first().click();
    let pnlDialog = dialog(page, '记收益');
    await expect(pnlDialog).toBeVisible();
    await pnlDialog.getByLabel('收益日期（交易日）').fill('2026-12-08');
    await pnlDialog.getByLabel('分成前盈亏金额').fill('2000');
    await expect(pnlDialog).toContainText('+$1,700.00');
    await dismissToasts(page);
    await pnlDialog.getByRole('button', { name: '记收益' }).click();
    await expect(page.getByText('手工收益已记录').first()).toBeVisible();
    await expect(pnlDialog).toHaveCount(0);
    await expect(kpi).toContainText(/\+?\$2,000\.00\s*→\s*\+\$1,700\.00/);

    await main.getByRole('button', { name: '记收益' }).first().click();
    pnlDialog = dialog(page, '记收益');
    await expect(pnlDialog).toBeVisible();
    await pnlDialog.getByLabel('收益日期（交易日）').fill('2026-12-10');
    await pnlDialog.getByLabel('分成前盈亏金额').fill('-1000');
    // Negative day scaled by the same rate: −1,000 × 85% = −850
    await expect(pnlDialog).toContainText('−$850.00');
    await expect(pnlDialog).toContainText('85%');
    await dismissToasts(page);
    await pnlDialog.getByRole('button', { name: '记收益' }).click();
    await expect(pnlDialog).toHaveCount(0);
    await waitForSettled(page, 300);

    // Totals: pre +1,000.00 → post +850.00; costs 500 → afterSplitNet +350.00; cash −500.00
    await expect(kpi).toContainText(/\+?\$1,000\.00\s*→\s*\+\$850\.00/);
    await expect(kpi).toContainText(/2\s*个交易日（盈利 1 \/ 亏损 1）/);
    await expect(kpi).toContainText(/分成后净收益（扣成本）\s*\+\$350\.00/);
    await expect(kpi).toContainText(/已落袋净收益\s*−\$500\.00/);

    // Daily P&L tab rows (YYYY.MM.DD) show both pre and after-split, including the negative day.
    const pnlTab = page.getByRole('tabpanel', { name: '收益明细' });
    await expect(pnlTab).toBeVisible();
    const dailyTable = panel(page, '每日收益明细');
    const rowDec08 = dailyTable.getByRole('row').filter({ hasText: '2026.12.08' });
    const rowDec10 = dailyTable.getByRole('row').filter({ hasText: '2026.12.10' });
    await expect(rowDec08).toContainText('+$2,000.00');
    await expect(rowDec08).toContainText('+$1,700.00');
    await expect(rowDec08).toContainText('85%');
    await expect(rowDec10).toContainText('−$1,000.00');
    await expect(rowDec10).toContainText('−$850.00');
    await expect(rowDec10).toContainText('85%');

    /* ---------- 5. Payout: pending $1,200 -> paid with actual net $900 (< gross) ---------- */
    await main.getByRole('button', { name: '记出金' }).first().click();
    let payoutDialog = dialog(page, '记出金');
    await expect(payoutDialog).toBeVisible();
    await payoutDialog.getByLabel('申请出金毛额').fill('1200');
    await payoutDialog.getByLabel('申请日期').fill('2026-12-16');
    // Default status = pending
    await expect(payoutDialog.getByRole('radio', { name: '待处理' })).toHaveAttribute('aria-checked', 'true');
    await dismissToasts(page);
    await payoutDialog.getByRole('button', { name: '记出金' }).click();
    await expect(page.getByText('出金已记录').first()).toBeVisible();
    await expect(payoutDialog).toHaveCount(0);
    await waitForSettled(page, 300);
    // Pending: counted in 待处理出金 only; 已落袋 unchanged (still −500).
    await expect(kpi).toContainText(/待处理出金\s*\$1,200\.00/);
    await expect(kpi).toContainText(/已落袋净收益\s*−\$500\.00/);

    // Edit the payout in 成本与出金 tab: mark paid, paidOn 2026-12-18, actual net 900.
    await page.getByRole('tab', { name: /成本与出金/ }).click();
    const cashTab = page.getByRole('tabpanel', { name: '成本与出金' });
    await expect(cashTab).toBeVisible();
    await expect(cashTab).toContainText('待处理');
    await cashTab.getByRole('button', { name: /编辑出金：待处理 2026\.12\.16/ }).click();
    payoutDialog = dialog(page, '编辑出金记录');
    await expect(payoutDialog).toBeVisible();
    // Phase 4: switching to 已到账 NEVER auto-fills the actual net; save stays disabled until valid.
    await payoutDialog.getByRole('radio', { name: '已到账' }).click();
    await expect(payoutDialog.getByLabel('实际到账净额')).toHaveValue('');
    await expect(payoutDialog.getByRole('button', { name: '保存修改' })).toBeDisabled();
    await expect(payoutDialog).toContainText('按估算填入 $1,020.00');
    await expect(payoutDialog).toContainText('到账估算（参考）');
    await expect(payoutDialog).toContainText('估算到账（按分成）');
    await expect(payoutDialog).toContainText('$1,020.00');
    await expect(payoutDialog).toContainText('待填写实际到账');
    // Comparison/ratio values only appear once a net value exists (the hint sentence mentions
    // "实际比例与差额" but no ratio/diff values are rendered yet).
    await expect(payoutDialog).toContainText('填写后才显示实际比例与差额');
    await expect(payoutDialog).not.toContainText('75%');
    await expect(payoutDialog).not.toContainText('与估算差额');
    await expect(payoutDialog).not.toContainText('−$120.00');

    await payoutDialog.getByLabel('实际到账日期').fill('2026-12-18');
    await payoutDialog.getByLabel('实际到账净额').fill('900');
    await expect(payoutDialog.getByRole('button', { name: '保存修改' })).toBeEnabled();
    // 85% estimate on gross 1,200 = 1,020 → actual 900 is −120 under; ratio 75%.
    await expect(payoutDialog).toContainText('实际到账');
    await expect(payoutDialog).toContainText('实际比例');
    await expect(payoutDialog).toContainText('75%');
    await expect(payoutDialog).toContainText('与估算差额');
    await expect(payoutDialog).toContainText('−$120.00');
    await expect(payoutDialog).toContainText('按估算填入 $1,020.00');
    await dismissToasts(page);
    await payoutDialog.getByRole('button', { name: '保存修改' }).click();
    await expect(page.getByText('出金记录已更新').first()).toBeVisible();
    await expect(payoutDialog).toHaveCount(0);
    await waitForSettled(page, 300);

    // Cash truth moves: paid net 900 − costs 500 = +400; pending back to 0.
    await expect(kpi).toContainText(/已落袋净收益\s*\+\$400\.00/);
    await expect(kpi).toContainText(/到账出金（含在途）\s*\$900\.00/);
    await expect(kpi).toContainText(/待处理出金\s*\$0\.00/);
    await expect(kpi).toContainText(/已到账部分申请毛额\s*\$1,200\.00/);
    // afterSplitNet = 850 − 500 = +350 (cost never scaled).
    await expect(kpi).toContainText(/分成后净收益（扣成本）\s*\+\$350\.00/);

    // Paid payout row in the tab shows paid badge, expected vs actual variance −$120.00.
    const payoutRow = cashTab.locator('article, li, tr').filter({ hasText: '已到账' }).filter({ hasText: '$1,200.00' }).first();
    await expect(payoutRow).toContainText('$900.00');
    await expect(payoutRow).toContainText('$1,020.00');
    await expect(payoutRow).toContainText('−$120.00');

    /* ---------- 6. Split change effective 2026-12-09 (80%) via the header split control ---------- */
    await main.getByRole('button', { name: /^调整分成比例，当前 85%/ }).click();
    const splitDialog = dialog(page, '调整分成比例');
    await expect(splitDialog).toBeVisible();
    await splitDialog.getByLabel('生效日期').fill('2026-12-09');
    await splitDialog.getByLabel('交易员分成比例').fill('80');
    await expect(splitDialog).toContainText('80%');
    await dismissToasts(page);
    await splitDialog.getByRole('button', { name: '保存分成' }).click();
    await expect(page.getByText('分成比例已设为 80%').first()).toBeVisible();
    await expect(splitDialog).toHaveCount(0);
    await waitForSettled(page, 350);

    // Header now shows 80% account_override.
    await expect(
      main.getByRole('button', { name: '调整分成比例，当前 80%（单账号自定义）' }),
    ).toBeVisible();
    await expect(kpi).toContainText(/\+?\$1,000\.00\s*→\s*\+\$900\.00/);

    // Daily rows: 12/08 stayed at 85% (+1,700.00); 12/10 now uses 80% (−800.00).
    await page.getByRole('tab', { name: /收益明细/ }).click();
    await expect(page.getByRole('tabpanel', { name: '收益明细' })).toBeVisible();
    const dailyTable2 = panel(page, '每日收益明细');
    const rowDec08b = dailyTable2.getByRole('row').filter({ hasText: '2026.12.08' });
    const rowDec10b = dailyTable2.getByRole('row').filter({ hasText: '2026.12.10' });
    await expect(rowDec08b).toContainText('+$1,700.00');
    await expect(rowDec08b).toContainText('85%');
    await expect(rowDec10b).toContainText('−$800.00');
    await expect(rowDec10b).toContainText('80%');

    // Add a post-change negative day: −$500 on 12/15 at 80% → −$400.00
    await main.getByRole('button', { name: '记收益' }).first().click();
    pnlDialog = dialog(page, '记收益');
    await expect(pnlDialog).toBeVisible();
    await pnlDialog.getByLabel('收益日期（交易日）').fill('2026-12-15');
    await pnlDialog.getByLabel('分成前盈亏金额').fill('-500');
    await expect(pnlDialog).toContainText('80%');
    await expect(pnlDialog).toContainText('−$400.00');
    await dismissToasts(page);
    await pnlDialog.getByRole('button', { name: '记收益' }).click();
    await expect(pnlDialog).toHaveCount(0);
    await waitForSettled(page, 300);

    // Final: pre +1,000 − 500 = +500; post 1,700 − 800 − 400 = +500; days 3 (profit 1 / loss 2).
    await expect(kpi).toContainText(/\+?\$500\.00\s*→\s*\+\$500\.00/);
    await expect(kpi).toContainText(/3\s*个交易日（盈利 1 \/ 亏损 2）/);
    await expect(kpi).toContainText(/分成后净收益（扣成本）\s*\$0\.00/);
    await expect(kpi).toContainText(/已落袋净收益\s*\+\$400\.00/);

    /* ---------- 7. Split & status tab: effective-dated history ---------- */
    await page.getByRole('tab', { name: /分成与状态/ }).click();
    const splitPanel = panel(page, '分成比例历史');
    const splitRows = splitPanel.locator('tbody tr');
    await expect(splitRows).toHaveCount(2);
    // Rows are newest first: 2026.12.09 80% account_override current; 2026.12.05 85% account_type history.
    await expect(splitRows.nth(0)).toContainText('2026.12.09');
    await expect(splitRows.nth(0)).toContainText('80%');
    await expect(splitRows.nth(0)).toContainText('单账号自定义');
    await expect(splitRows.nth(0)).toContainText('当前');
    await expect(splitRows.nth(1)).toContainText('2026.12.05');
    await expect(splitRows.nth(1)).toContainText('85%');
    await expect(splitRows.nth(1)).toContainText('账号类型');
    await expect(splitRows.nth(1)).toContainText('历史');

    await expectNoRenderError(page);
    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
