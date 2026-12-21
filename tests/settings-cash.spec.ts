/**
 * Settings + Cash ledger spec (mock profile).
 *  - firm (70%) + plan (75%) + accounts: one inheriting plan split, one custom 60%,
 *    one inheriting firm default 70% (created from the accounts page button)
 *  - cash page: cost, refund, firm-level cost, pending payout and paid payout with
 *    actual net < gross; verify ledger table, summary strip and dashboard cash truth
 *  - edit firm default 70% -> 65% and sync defaults effective 2026-12-09: the
 *    firm-default account is updated, the custom account is skipped, the plan
 *    account is unchanged; split history rows show effective dates and sources.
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

async function createCost(
  page: Page,
  opts: { category?: string; account?: string; amount: string; date: string; note?: string },
): Promise<void> {
  await navigateHash(page, '#/cash?new=cost');
  const dlg = dialog(page, '记成本');
  await expect(dlg).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe('');
  if (opts.category) await selectByText(dlg.getByLabel('成本类型'), opts.category);
  if (opts.account) await selectByText(dlg.getByLabel('归属账号（可选）'), opts.account);
  await dlg.getByLabel('金额').fill(opts.amount);
  await dlg.getByLabel('发生日期').fill(opts.date);
  if (opts.note) await dlg.getByLabel('备注（可选）').fill(opts.note);
  await dismissToasts(page);
  await dlg.getByRole('button', { name: '保存成本' }).click();
  await expect(dlg).toHaveCount(0);
  await waitForSettled(page, 250);
}

test.describe('Settings + Cash (mock)', () => {
  test('firm/plan splits, cash ledger costs/refunds/payouts, cash net, sync defaults effective date & split history', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await waitForSettled(page);

    /* ---------- 1. Firm (70%) + plan (75%) ---------- */
    await openApp(page, '#/settings?new=firm');
    let dlg = dialog(page, '新建机构');
    await expect(dlg).toBeVisible();
    await dlg.getByLabel('机构名称').fill('Sync Firm');
    await dlg.getByLabel('默认分成比例').fill('70');
    await dlg.getByLabel('备注（可选）').fill('同步测试机构');
    await dlg.getByRole('button', { name: '创建机构' }).click();
    await expect(page.getByText('已创建机构').first()).toBeVisible();
    await expect(page.locator('[data-firm-row]').filter({ hasText: 'Sync Firm' })).toContainText('默认分成 70%');

    const planGroup = page.locator('[data-firm-plans]').filter({ hasText: 'Sync Firm' });
    await planGroup.getByRole('button', { name: '新建类型' }).click();
    dlg = dialog(page, '新建账号类型');
    await expect(dlg).toBeVisible();
    await selectByText(dlg.getByLabel('所属机构'), 'Sync Firm');
    await dlg.getByLabel('账号类型名称').fill('Sync Plan');
    await dlg.getByLabel('分成比例（可选）').fill('75');
    await dismissToasts(page);
    await dlg.getByRole('button', { name: '创建账号类型' }).click();
    await expect(page.getByText('已创建账号类型').first()).toBeVisible();
    await expect(page.locator('[data-plan-row]').filter({ hasText: 'Sync Plan' })).toContainText('自定义 75%');

    /* ---------- 2. Three accounts: inherit plan 75% / custom 60% / inherit firm 70% ---------- */
    const createAccount = async (opts: {
      name: string;
      plan?: string;
      customSplit?: string;
      viaQuery?: boolean;
    }) => {
      if (opts.viaQuery) {
        await navigateHash(page, '#/accounts?new=1');
      } else {
        await navigateHash(page, '#/accounts');
        await page.locator('main').getByRole('button', { name: '新建账号' }).first().click();
      }
      const accDlg = dialog(page, '新建账号');
      await expect(accDlg).toBeVisible();
      await selectByText(accDlg.getByLabel('机构'), 'Sync Firm');
      if (opts.plan) await selectByText(accDlg.getByLabel('账号类型 / 计划（可选）'), opts.plan);
      await accDlg.getByLabel('账号名称').fill(opts.name);
      await accDlg.getByLabel('账号规模').fill('50000');
      await accDlg.getByLabel('开户日期').fill('2026-12-01');
      if (opts.customSplit) await accDlg.getByLabel('自定义分成比例（可选）').fill(opts.customSplit);
      await dismissToasts(page);
      await accDlg.getByRole('button', { name: '创建账号' }).click();
      await expect(page.getByRole('heading', { name: opts.name, level: 1 })).toBeVisible();
      await waitForSettled(page, 150);
    };

    // A: inherits plan split 75% (source account_type)
    await createAccount({ name: 'Sync Inherit', plan: 'Sync Plan', viaQuery: true });
    await expect(page.getByRole('button', { name: '调整分成比例，当前 75%（账号类型）' })).toBeVisible();

    // B: custom 60% (source account_override)
    await createAccount({ name: 'Sync Custom', plan: 'Sync Plan', customSplit: '60' });
    await expect(page.getByRole('button', { name: '调整分成比例，当前 60%（单账号自定义）' })).toBeVisible();

    // C: inherits firm default 70% (no plan, source firm_default) — via the header button
    await createAccount({ name: 'Sync FirmDefault' });
    await expect(page.getByRole('button', { name: '调整分成比例，当前 70%（公司默认）' })).toBeVisible();

    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    const main = page.locator('main');
    const inheritRow = main.getByRole('row', { name: /Sync Inherit/ });
    const customRow = main.getByRole('row', { name: /Sync Custom/ });
    const firmRow = main.getByRole('row', { name: /Sync FirmDefault/ });
    await expect(inheritRow).toContainText('75%');
    await expect(customRow).toContainText('60%');
    await expect(firmRow).toContainText('70%');

    /* ---------- 3. Cash ledger: cost 600, refund 100, firm-level 50, pending 1000, paid 560 ---------- */
    await navigateHash(page, '#/cash');
    await waitForSettled(page);
    await expect(main.getByRole('heading', { name: '资金流水', level: 1 })).toBeVisible();
    await expect(main.getByRole('heading', { name: '还没有资金记录' })).toBeVisible();

    await createCost(page, {
      category: '购买账号',
      account: 'Sync Inherit',
      amount: '600',
      date: '2026-12-02',
      note: '报名费',
    });
    await expect(page.getByText('已记录成本').first()).toBeVisible();

    await createCost(page, {
      category: '费用返还',
      account: 'Sync Inherit',
      amount: '100',
      date: '2026-12-03',
      note: '活动返还',
    });
    await expect(page.getByText('已记录费用返还').first()).toBeVisible();

    // Firm-level cost (no account): counts in firm/global totals, not in any single account.
    await createCost(page, {
      category: '数据 / 平台费',
      amount: '50',
      date: '2026-12-04',
      note: '机构数据费',
    });

    const metric = (name: string) => main.locator(`[data-metric="${name}"]`);
    // Phase 4 (Oil UI): summary costs/paid-out/pending are positive neutral; only 已落袋净收益 is signed/colored.
    await expect(metric('costs')).toContainText(/已支付成本\s*\$550\.00/);
    await expect(metric('costs')).not.toContainText('−');
    await expect(metric('costs')).toContainText('共 3 笔');
    await expect(metric('cash-net')).toContainText('−$550.00');

    // Pending payout 1,000 (requested 2026-12-10)
    await navigateHash(page, '#/cash?new=payout');
    dlg = dialog(page, '记出金');
    await expect(dlg).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.location.search)).toBe('');
    await selectByText(dlg.getByLabel('出金账号'), 'Sync Inherit');
    await dlg.getByLabel('申请日期').fill('2026-12-10');
    await dlg.getByLabel('申请金额').fill('1000');
    await expect(dlg.getByRole('radio', { name: '待处理' })).toHaveAttribute('aria-checked', 'true');
    await dismissToasts(page);
    await dlg.getByRole('button', { name: '保存出金' }).click();
    await expect(page.getByText('已记录出金').first()).toBeVisible();
    await expect(dlg).toHaveCount(0);
    await waitForSettled(page, 250);

    await expect(metric('costs')).toContainText(/已支付成本\s*\$550\.00/);
    await expect(metric('costs')).not.toContainText('−');
    await expect(metric('pending-out')).toContainText(/在途出金\s*\$1,000\.00/);
    await expect(metric('paid-out')).toContainText(/实际到账出金\s*\$0\.00/);
    await expect(metric('cash-net')).toContainText('−$550.00');

    // Paid payout: gross 800, paid 2026-12-12, actual net 560 (70% < expected 75% = 600).
    // Phase 4: entering 已到账 leaves the net blank and disables save; fill it manually.
    await navigateHash(page, '#/cash?new=payout');
    dlg = dialog(page, '记出金');
    await expect(dlg).toBeVisible();
    await selectByText(dlg.getByLabel('出金账号'), 'Sync Inherit');
    await dlg.getByLabel('申请日期').fill('2026-12-05');
    await dlg.getByLabel('申请金额').fill('800');
    await dlg.getByRole('radio', { name: '已到账' }).click();
    await expect(dlg.getByLabel('实际到账（净额）')).toHaveValue('');
    await expect(dlg.getByRole('button', { name: '保存出金' })).toBeDisabled();
    await expect(dlg).toContainText('按估算填入 $600.00');
    await expect(dlg).not.toContainText('实际比例');
    await dlg.getByLabel('到账日期').fill('2026-12-12');
    await dlg.getByLabel('实际到账（净额）').fill('560');
    // Estimate at 75% = 600, actual 560 → diff −40, actual ratio 70%
    await expect(dlg.getByRole('button', { name: '保存出金' })).toBeEnabled();
    await expect(dlg).toContainText('预计到账 · 按当前分成估算');
    await expect(dlg).toContainText('$600.00');
    await expect(dlg).toContainText('−$40.00');
    await expect(dlg).toContainText('实际比例 70%');
    await dismissToasts(page);
    await dlg.getByRole('button', { name: '保存出金' }).click();
    await expect(dlg).toHaveCount(0);
    await waitForSettled(page, 300);

    // Cash truth: paid net 560 − costs 550 = +10; pending 1,000 separately.
    await expect(metric('costs')).toContainText(/已支付成本\s*\$550\.00/);
    await expect(metric('costs')).not.toContainText('−');
    await expect(metric('paid-out')).toContainText(/实际到账出金\s*\$560\.00/);
    await expect(metric('paid-out')).not.toContainText('+$');
    await expect(metric('paid-out')).toContainText('申请金额 $800.00');
    await expect(metric('pending-out')).toContainText(/在途出金\s*\$1,000\.00/);
    await expect(metric('cash-net')).toContainText('+$10.00');

    // Ledger table rows (desktop layout at 1440): costs, refund, firm-level cost, payout rows.
    const table = main.getByTestId('cash-ledger-table');
    await expect(table.locator('tbody tr')).toHaveCount(5);
    const costRow = table.getByRole('row').filter({ hasText: '购买账号' });
    await expect(costRow).toContainText('Sync Inherit');
    await expect(costRow).toContainText('−$600.00');
    await expect(costRow).toContainText('报名费');

    const refundRow = table.getByRole('row').filter({ hasText: '费用返还' });
    await expect(refundRow).toContainText('+$100.00');
    await expect(refundRow).toContainText('冲减总成本');

    const firmCostRow = table.getByRole('row').filter({ hasText: '数据 / 平台费' });
    await expect(firmCostRow).toContainText('机构级');
    await expect(firmCostRow).toContainText('−$50.00');

    const paidRow = table.getByRole('row').filter({ hasText: '已到账' });
    await expect(paidRow).toContainText('Sync Inherit');
    await expect(paidRow).toContainText('$800.00');
    await expect(paidRow).toContainText('$600.00');
    await expect(paidRow).toContainText('$560.00');
    await expect(paidRow).toContainText('−$40.00');
    await expect(paidRow).toContainText('比例 70%');
    await expect(paidRow).toContainText('实际到账与预计到账存在差异');

    const pendingRow = table.getByRole('row').filter({ hasText: '待处理' });
    await expect(pendingRow).toContainText('$1,000.00');
    await expect(pendingRow).toContainText('计入在途出金');

    // Filters: 出金 tab shows only the two payouts (filtered summary keeps positive neutral figures);
    // 成本 tab shows the three costs.
    await main.getByRole('radio', { name: /^出金/ }).click();
    await expect(table.locator('tbody tr')).toHaveCount(2);
    await expect(main).toContainText('已到账 $560.00');
    await expect(main).toContainText('在途 $1,000.00');
    await expect(main).not.toContainText('已到账 +$560.00');
    await main.getByRole('radio', { name: /^成本/ }).click();
    await expect(table.locator('tbody tr')).toHaveCount(3);
    await main.getByRole('radio', { name: /^全部/ }).click();
    await expect(table.locator('tbody tr')).toHaveCount(5);

    // Dashboard cash truth reflects the same numbers (+$10.00), cash truth = paid − costs.
    await navigateHash(page, '#/');
    await waitForSettled(page);
    await expect(main.getByTestId('cash-net')).toHaveText('+$10.00');

    /* ---------- 4. Edit firm default 70% -> 65%; existing accounts unchanged until explicit sync ---------- */
    await navigateHash(page, '#/settings');
    await waitForSettled(page);
    await page.getByRole('button', { name: '编辑机构 Sync Firm' }).click();
    dlg = dialog(page, '编辑机构');
    await expect(dlg).toBeVisible();
    await dlg.getByLabel('默认分成比例').fill('65');
    await dismissToasts(page);
    await dlg.getByRole('button', { name: '保存修改' }).click();
    await expect(page.getByText('机构已更新').first()).toBeVisible();
    await expect(page.locator('[data-firm-row]').filter({ hasText: 'Sync Firm' })).toContainText('默认分成 65%');
    // Plan still overrides with 75% (not affected by firm default edits).
    await expect(page.locator('[data-plan-row]').filter({ hasText: 'Sync Plan' })).toContainText('自定义 75%');

    // Explicit sync with effective date 2026-12-09.
    await dismissToasts(page);
    await page.getByRole('button', { name: '选择机构与生效日期' }).click();
    dlg = dialog(page, '同步默认分成到现有账号');
    await expect(dlg).toBeVisible();
    await selectByText(dlg.getByLabel('选择机构'), 'Sync Firm');
    await dlg.getByLabel('生效日期').fill('2026-12-09');

    // Preview: 3 accounts · 1 will be updated · 1 custom skipped
    await expect(dlg).toContainText('共 3 个账号');
    await expect(dlg).toContainText('1 个将写入新比例');
    await expect(dlg).toContainText('1 个自定义跳过');
    const previewList = dlg.locator('ul li');
    const previewFirmRow = previewList.filter({ hasText: 'Sync FirmDefault' });
    await expect(previewFirmRow).toContainText('70%');
    await expect(previewFirmRow).toContainText('65%');
    const previewCustomRow = previewList.filter({ hasText: 'Sync Custom' });
    await expect(previewCustomRow).toContainText('不受影响');
    const previewInheritRow = previewList.filter({ hasText: 'Sync Inherit' });
    await expect(previewInheritRow).toContainText('已一致');

    await dismissToasts(page);
    await dlg.getByRole('button', { name: '确认同步' }).click();
    await expect(page.getByText('已更新 1 个账号').first()).toBeVisible();
    await expect(dlg).toHaveCount(0);

    // Accounts list: FirmDefault 70% -> 65%; Custom stays 60%; Inherit stays 75%.
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    await expect(main.getByRole('row', { name: /Sync FirmDefault/ })).toContainText('65%');
    await expect(main.getByRole('row', { name: /Sync Custom/ })).toContainText('60%');
    await expect(main.getByRole('row', { name: /Sync Inherit/ })).toContainText('75%');

    // Split history tab for the synced (non-custom) account: two rows, newest first.
    await main.getByRole('link', { name: 'Sync FirmDefault' }).click();
    await expect(page.getByRole('heading', { name: 'Sync FirmDefault', level: 1 })).toBeVisible();
    await waitForSettled(page);
    await expect(page.getByRole('button', { name: '调整分成比例，当前 65%（公司默认）' })).toBeVisible();
    await page.getByRole('tab', { name: /分成与状态/ }).click();
    let splitPanel = panel(page, '分成比例历史');
    let rows = splitPanel.locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('2026.12.09');
    await expect(rows.nth(0)).toContainText('65%');
    await expect(rows.nth(0)).toContainText('公司默认');
    await expect(rows.nth(0)).toContainText('当前');
    await expect(rows.nth(1)).toContainText('2026.12.01');
    await expect(rows.nth(1)).toContainText('70%');
    await expect(rows.nth(1)).toContainText('历史');

    // Split history tab for the custom account: single account_override row, untouched by sync.
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    await main.getByRole('link', { name: 'Sync Custom' }).click();
    await expect(page.getByRole('heading', { name: 'Sync Custom', level: 1 })).toBeVisible();
    await waitForSettled(page);
    await expect(page.getByRole('button', { name: '调整分成比例，当前 60%（单账号自定义）' })).toBeVisible();
    await page.getByRole('tab', { name: /分成与状态/ }).click();
    splitPanel = panel(page, '分成比例历史');
    rows = splitPanel.locator('tbody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.nth(0)).toContainText('60%');
    await expect(rows.nth(0)).toContainText('单账号自定义');

    // Split history tab for the plan account: single account_type row 75% (unchanged).
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    await main.getByRole('link', { name: 'Sync Inherit' }).click();
    await expect(page.getByRole('heading', { name: 'Sync Inherit', level: 1 })).toBeVisible();
    await waitForSettled(page);
    await page.getByRole('tab', { name: /分成与状态/ }).click();
    splitPanel = panel(page, '分成比例历史');
    rows = splitPanel.locator('tbody tr');
    await expect(rows).toHaveCount(1);
    await expect(rows.nth(0)).toContainText('75%');
    await expect(rows.nth(0)).toContainText('账号类型');

    // Sync Inherit detail: the firm-level cost is NOT in its own cost total (only 600−100=500);
    // own paid net 560 − own costs 500 = +$60.00 cash net.
    const kpiCustom = page.locator('main section[aria-label="账号关键指标"]');
    await expect(kpiCustom).toContainText(/总成本\s*\$500\.00/);
    await expect(kpiCustom).toContainText(/已落袋净收益\s*\+\$60\.00/);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
