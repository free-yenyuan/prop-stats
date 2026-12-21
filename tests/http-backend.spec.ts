/**
 * Real-backend E2E specs (tagged @http, run only with PW_API_MODE=http).
 *
 *   PW_API_MODE=http npx playwright test --project=chrome-http
 *   (Windows cmd:  set PW_API_MODE=http&& npx playwright test --project=chrome-http)
 *
 * Playwright starts a fresh propstats-server (`--db :memory: --reset`) and a Vite dev
 * server with VITE_API_MODE=http on port 5174. All tests in this file run serially in a
 * single worker against that one DB, in this order, and clean up after themselves so the
 * next test starts from a known state:
 *   1. settings CRUD on an empty DB (create/edit/delete firm + plan)
 *   2. full import lifecycle against the real server (preview → commit → duplicate →
 *      rollback) + API totals check (net 186525) + cleanup
 *   3. empty → seed_demo → dashboard numbers 186525 / 167872 / 11 days / balance 5186525
 *      + display-currency CNY toggle (¥13,429.80 / ¥12,086.78 / ¥373,429.80) and back to USD,
 *      with API totals unchanged (USD cents)
 *   4. status switch Eval → Funded → Live → 已爆仓 → Funded, history recorded
 *   5. cost + refund + payout (pending → paid) + manual P&L + split effective change
 *      on a new account; UI numbers and API totals reconcile; cleanup.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dialog,
  dismissToasts,
  navigateHash,
  openApp,
  panel,
  selectByText,
  uploadSampleCsv,
  waitForApp,
  waitForSettled,
} from './helpers';

test.describe.configure({ mode: 'serial' });

const SAMPLES = path.resolve(process.cwd(), 'samples');
const sampleFiles = () => [
  { fileName: 'Performance.csv', content: readFileSync(path.join(SAMPLES, 'Performance.csv'), 'utf8') },
  { fileName: 'Cash History.csv', content: readFileSync(path.join(SAMPLES, 'Cash History.csv'), 'utf8') },
];

async function api<T = unknown>(request: APIRequestContext, command: string, args: unknown = {}): Promise<T> {
  const res = await request.post(`/api/${command}`, { data: args });
  const text = await res.text();
  if (!res.ok()) {
    throw new Error(`POST /api/${command} failed: ${res.status()} ${text}`);
  }
  return JSON.parse(text) as T;
}

async function waitForPreview(page: Page): Promise<void> {
  const workspace = page.getByTestId('import-workspace');
  await expect(workspace.getByText('文件明细 ·')).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(async () => workspace.locator('[aria-busy="true"]').count(), { timeout: 20_000 })
    .toBe(0);
}

async function switchStatus(page: Page, current: string, next: string): Promise<void> {
  const trigger = page.getByRole('button', { name: `切换账号状态，当前为 ${current}` }).first();
  await trigger.click();
  const menu = page.getByRole('menu', { name: '切换账号状态' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitemradio', { name: new RegExp(`^${next}`) }).click();
  await expect(page.getByRole('button', { name: `切换账号状态，当前为 ${next}` }).first()).toBeVisible();
  await expect(page.getByText(`状态已切换为 ${next}`).first()).toBeVisible();
}

test.describe('Real backend E2E @http', () => {
  test('1. settings CRUD on an empty database: firm + plan create/edit/delete', async ({
    page,
    request,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await waitForSettled(page);
    const main = page.locator('main');
    // Fresh :memory: DB -> onboarding empty state.
    await expect(main.getByRole('button', { name: /载入示例数据/ }).first()).toBeVisible();
    expect((await api<{ counts: { accounts: number } }>(request, 'get_bootstrap')).counts.accounts).toBe(0);

    /* ----- create firm ----- */
    await navigateHash(page, '#/settings?new=firm');
    let dlg = dialog(page, '新建机构');
    await expect(dlg).toBeVisible();
    await dlg.getByLabel('机构名称').fill('HTTP Firm');
    await dlg.getByLabel('默认分成比例').fill('80');
    await dlg.getByLabel('备注（可选）').fill('HTTP CRUD');
    await dlg.getByRole('button', { name: '创建机构' }).click();
    await expect(page.getByText('已创建机构').first()).toBeVisible();
    await expect(page.locator('[data-firm-row]').filter({ hasText: 'HTTP Firm' })).toContainText('默认分成 80%');

    /* ----- create plan (custom 85%) ----- */
    const planGroup = page.locator('[data-firm-plans]').filter({ hasText: 'HTTP Firm' });
    await planGroup.getByRole('button', { name: '新建类型' }).click();
    dlg = dialog(page, '新建账号类型');
    await expect(dlg).toBeVisible();
    await selectByText(dlg.getByLabel('所属机构'), 'HTTP Firm');
    await dlg.getByLabel('账号类型名称').fill('HTTP Plan');
    await dlg.getByLabel('分成比例（可选）').fill('85');
    await dismissToasts(page);
    await dlg.getByRole('button', { name: '创建账号类型' }).click();
    await expect(page.getByText('已创建账号类型').first()).toBeVisible();
    await expect(page.locator('[data-plan-row]').filter({ hasText: 'HTTP Plan' })).toContainText('自定义 85%');

    /* ----- edit firm: name + default split + notes ----- */
    await dismissToasts(page);
    await page.getByRole('button', { name: '编辑机构 HTTP Firm' }).click();
    dlg = dialog(page, '编辑机构');
    await expect(dlg).toBeVisible();
    await dlg.getByLabel('机构名称').fill('HTTP Firm Renamed');
    await dlg.getByLabel('默认分成比例').fill('82');
    await dismissToasts(page);
    await dlg.getByRole('button', { name: '保存修改' }).click();
    await expect(page.getByText('机构已更新').first()).toBeVisible();
    const firmRow = page.locator('[data-firm-row]').filter({ hasText: 'HTTP Firm Renamed' });
    await expect(firmRow).toContainText('默认分成 82%');
    await expect(firmRow).toContainText('HTTP CRUD');

    // Backend state matches.
    const boot = await api<{ firms: Array<{ name: string; defaultSplitBps: number }>; accountTypes: Array<{ name: string; splitBps: number | null }> }>(
      request,
      'get_bootstrap',
    );
    expect(boot.firms).toHaveLength(1);
    expect(boot.firms[0].name).toBe('HTTP Firm Renamed');
    expect(boot.firms[0].defaultSplitBps).toBe(8200);
    expect(boot.accountTypes[0]).toMatchObject({ name: 'HTTP Plan', splitBps: 8500 });

    /* ----- delete plan with confirmation ----- */
    await dismissToasts(page);
    await page.getByRole('button', { name: '删除账号类型 HTTP Plan' }).click();
    dlg = dialog(page, '删除账号类型「HTTP Plan」？');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: '删除账号类型' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(page.locator('[data-plan-row]')).toHaveCount(0);

    /* ----- delete firm with confirmation ----- */
    await dismissToasts(page);
    await page.getByRole('button', { name: '删除机构 HTTP Firm Renamed' }).click();
    dlg = dialog(page, '删除机构「HTTP Firm Renamed」？');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: '删除机构' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(page.locator('[data-firm-row]')).toHaveCount(0);
    await expect(page.locator('main')).toContainText('本地账本还没有数据');

    const after = await api<{ firms: unknown[]; counts: { accounts: number } }>(request, 'get_bootstrap');
    expect(after.firms).toHaveLength(0);
    expect(after.counts.accounts).toBe(0);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('2. import preview/commit/duplicate/rollback against the real server; API totals net 186525', async ({
    page,
    request,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await waitForSettled(page);

    // Firm for the external account resolution (create).
    await navigateHash(page, '#/settings?new=firm');
    const firmDlg = dialog(page, '新建机构');
    await expect(firmDlg).toBeVisible();
    await firmDlg.getByLabel('机构名称').fill('HTTP Import Firm');
    await firmDlg.getByLabel('默认分成比例').fill('90');
    await firmDlg.getByRole('button', { name: '创建机构' }).click();
    await expect(page.locator('[data-firm-row]').filter({ hasText: 'HTTP Import Firm' })).toBeVisible();
    await dismissToasts(page);

    await navigateHash(page, '#/import');
    await waitForSettled(page);
    const main = page.locator('main');
    await uploadSampleCsv(page);
    await waitForPreview(page);

    const workspace = main.getByTestId('import-workspace');
    const perfCard = main.getByTestId('preview-file-Performance.csv');
    const cashCard = main.getByTestId('preview-file-Cash History.csv');
    await expect(cashCard).toContainText('Cash History 资金流水');
    await expect(perfCard).toContainText('Performance 交易明细');
    await expect(cashCard).toContainText('行数 418');
    await expect(workspace).toContainText('暂不可提交');

    // Resolve PAAPEX2514430000043 -> create new account "HTTP Import 50K" (90% firm default, funded).
    const extPanel = page.getByTestId('external-account-PAAPEX2514430000043');
    const resolution = extPanel.getByRole('radiogroup', { name: 'PAAPEX2514430000043 的归属方式' });
    await resolution.getByRole('radio', { name: '新建账号' }).click();
    await extPanel.getByLabel('账号名称').fill('HTTP Import 50K');
    await selectByText(extPanel.getByLabel('所属机构'), 'HTTP Import Firm');
    await extPanel.getByLabel('账号规模').fill('50000');
    await waitForPreview(page);

    await expect(perfCard).toContainText('已自动绑定新建账号 · HTTP Import 50K');
    await expect(workspace).toContainText('可以提交导入');
    await expect(workspace).toContainText('564');
    await expect(workspace).toContainText('+$2,583.50');
    await expect(workspace).toContainText('−$718.25');
    await expect(workspace).toContainText('+$1,865.25');
    await expect(workspace).not.toContainText('4,448.75');

    // API-level preview totals for the same request (still uncommitted, stateless preview):
    const bootForPreview = await api<{ firms: Array<{ id: string; name: string }> }>(request, 'get_bootstrap');
    const importFirmId = bootForPreview.firms.find((f) => f.name === 'HTTP Import Firm')?.id;
    expect(importFirmId).toBeTruthy();
    const apiPreview = await api<{ totals: { netPnlCents: number; newRows: number; newCashEvents: number; newTrades: number }; canCommit: boolean }>(
      request,
      'preview_import',
      {
        files: sampleFiles(),
        resolutions: {
          PAAPEX2514430000043: {
            mode: 'create',
            firmId: importFirmId,
            name: 'API Preview 50K',
            sizeCents: 5000000,
          },
        },
      },
    );
    expect(apiPreview.canCommit).toBe(true);
    expect(apiPreview.totals.netPnlCents).toBe(186525);
    expect(apiPreview.totals.newCashEvents).toBe(418);
    expect(apiPreview.totals.newTrades).toBe(146);
    expect(apiPreview.totals.newRows).toBe(564);

    // Commit through the UI.
    const commitBtn = page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ });
    await dismissToasts(page);
    await commitBtn.click();
    const receipt = page.getByTestId('commit-receipt');
    await expect(receipt).toBeVisible({ timeout: 20_000 });
    await expect(receipt).toContainText('导入完成，已写入账本');
    await expect(receipt).toContainText('418');
    await expect(receipt).toContainText('146');
    await expect(receipt).toContainText('+$1,865.25');
    await expect(receipt).toContainText('HTTP Import 50K');

    // API truth after commit.
    const dash = await api<{
      summary: { preSplitPnlCents: number; afterSplitPnlCents: number; tradingDays: number; profitableDays: number; lossDays: number };
      accounts: Array<{ id: string; name: string; latestBalanceCents: number | null; latestBalanceDate: string | null }>;
    }>(request, 'get_dashboard', {});
    expect(dash.summary.preSplitPnlCents).toBe(186525);
    expect(dash.summary.afterSplitPnlCents).toBe(167872);
    expect(dash.summary.tradingDays).toBe(11);
    expect(dash.summary.profitableDays).toBe(7);
    expect(dash.summary.lossDays).toBe(4);
    const importedAccount = dash.accounts.find((a) => a.name === 'HTTP Import 50K');
    expect(importedAccount, 'created account should exist').toBeTruthy();
    expect(importedAccount?.latestBalanceCents).toBe(5186525);
    expect(importedAccount?.latestBalanceDate).toBe('2026-12-21');
    const detail = await api<{ dailyPnl: Array<{ date: string }>; trades: unknown[] }>(request, 'get_account_detail', {
      accountId: importedAccount?.id,
    });
    expect(detail.dailyPnl).toHaveLength(11);
    expect(detail.dailyPnl[0].date).toBe('2026-12-02');
    expect(detail.trades).toHaveLength(146);

    // Dashboard UI shows the same sample numbers.
    await navigateHash(page, '#/');
    await waitForSettled(page);
    const dashMain = page.locator('main');
    await expect(dashMain.getByTestId('cash-net')).toHaveText('$0.00');
    const hero = dashMain.locator('section[aria-label="对账单：现金与交易业绩"]');
    await expect(hero).toContainText('+$1,865.25');
    await expect(hero).toContainText('+$1,678.72');
    await expect(hero).toContainText(/11\s*交易日/);
    await expect(dashMain.getByTestId('cash-roi')).toHaveText('—');
    const watchRow = dashMain
      .locator('a[href^="#/accounts/"]')
      .filter({ hasText: /HTTP Import 50K/ })
      .first();
    await expect(watchRow).toContainText('$51,865.25');
    await expect(watchRow).toContainText('Funded');
    await expect(watchRow).toContainText('90%');

    /* ----- duplicate re-upload: neutral 无新增记录 (no blocker wording), commit disabled ----- */
    await navigateHash(page, '#/import');
    await waitForSettled(page);
    const continueBtn = page.getByRole('button', { name: '继续导入' });
    if (await continueBtn.isVisible().catch(() => false)) await continueBtn.click();
    const clearBtn = page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: '清空' });
    if (await clearBtn.isVisible().catch(() => false)) await clearBtn.click();
    await expect(page.getByTestId('import-workspace')).toContainText('0 个文件');

    await uploadSampleCsv(page);
    await waitForPreview(page);
    const workspace2 = page.getByTestId('import-workspace');
    const perfCard2 = main.getByTestId('preview-file-Performance.csv');
    const cashCard2 = main.getByTestId('preview-file-Cash History.csv');
    await expect(perfCard2).toContainText('已导入过');
    await expect(cashCard2).toContainText('已导入过');
    await expect(workspace2).toContainText('无新增记录');
    await expect(workspace2).toContainText('文件内容均已入账，不会重复记账');
    await expect(workspace2).not.toContainText('暂不可提交');
    await expect(workspace2).not.toContainText('还需处理');
    await expect(workspace2).not.toContainText('待处理');
    const commitBtn2 = page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ });
    await expect(commitBtn2).toBeDisabled();
    await expect(page.getByRole('list', { name: '阻止提交的原因' })).toHaveCount(0);
    await expect(perfCard2).toContainText('该文件没有新增行（重复 146 行），未参与本次核对与写入');
    await expect(cashCard2).toContainText('该文件没有新增行（重复 418 行），未参与本次核对与写入');
    const extPanel2 = page.getByTestId('external-account-PAAPEX2514430000043');
    await expect(extPanel2).toContainText('已关联');
    await expect(extPanel2).toContainText('HTTP Import 50K');
    const history = page.getByTestId('import-history-panel');
    await expect(history).toContainText('已导入 1 次');

    /* ----- rollback ----- */
    await history.getByRole('button', { name: '撤销本次导入' }).click();
    const confirm = dialog(page, '撤销本次导入？');
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: '确认撤销' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(history).toContainText('已撤销');
    await expect(history).toContainText('已导入 0 次');
    await expect(history.locator('article').first()).toHaveAttribute('data-status', 'rolled_back');

    // API: data is gone (account kept with no P&L), and the same files preview as importable again.
    const dashAfter = await api<{
      summary: { preSplitPnlCents: number; afterSplitPnlCents: number; tradingDays: number; cashNetCents: number };
      accounts: Array<{ id: string; name: string; latestBalanceCents: number | null }>;
      recentActivity: Array<{ kind: string; title: string; amountCents: number | null }>;
    }>(request, 'get_dashboard', {});
    expect(dashAfter.summary.preSplitPnlCents).toBe(0);
    expect(dashAfter.summary.afterSplitPnlCents).toBe(0);
    expect(dashAfter.summary.tradingDays).toBe(0);
    expect(dashAfter.summary.cashNetCents).toBe(0);
    const afterAcc = dashAfter.accounts.find((a) => a.name === 'HTTP Import 50K');
    expect(afterAcc?.latestBalanceCents ?? null).toBeNull();
    const rollbackActivity = dashAfter.recentActivity.find((a) => a.kind === 'import');
    expect(rollbackActivity?.title).toBe('已回滚导入');
    expect(rollbackActivity?.amountCents ?? null).toBeNull();

    const apiPreviewAgain = await api<{ totals: { netPnlCents: number; newRows: number; newTrades: number }; canCommit: boolean }>(
      request,
      'preview_import',
      { files: sampleFiles() },
    );
    expect(apiPreviewAgain.totals.netPnlCents).toBe(186525);
    expect(apiPreviewAgain.totals.newRows).toBe(564);
    expect(apiPreviewAgain.totals.newTrades).toBe(146);
    expect(apiPreviewAgain.canCommit).toBe(true);

    // Dashboard UI after rollback: zeroed totals and 已回滚导入 activity (amount shown as —).
    await navigateHash(page, '#/');
    await waitForSettled(page);
    const dashMain2 = page.locator('main');
    await expect(dashMain2.getByTestId('cash-net')).toHaveText('$0.00');
    const hero2 = dashMain2.locator('section[aria-label="对账单：现金与交易业绩"]');
    await expect(hero2).toContainText(/0\s*交易日/);
    await expect(hero2).not.toContainText('+$1,865.25');
    const activity = panel(page, '最近动态');
    await expect(activity).toContainText('已回滚导入');
    await expect(activity).not.toContainText('+$1,865.25');

    /* ----- cleanup via API so the next test starts from an empty DB ----- */
    const accountsNow = await api<Array<{ id: string; name: string }>>(request, 'list_accounts', {});
    const acc = accountsNow.find((a) => a.name === 'HTTP Import 50K');
    expect(acc).toBeTruthy();
    await api(request, 'delete_account', { accountId: acc?.id });
    const firmsNow = await api<Array<{ id: string; name: string }>>(request, 'get_bootstrap').then(
      (b) => (b as { firms: Array<{ id: string; name: string }> }).firms,
    );
    const firm = firmsNow.find((f) => f.name === 'HTTP Import Firm');
    expect(firm).toBeTruthy();
    await api(request, 'delete_firm', { id: firm?.id });
    const cleaned = await api<{ firms: unknown[]; counts: { accounts: number } }>(request, 'get_bootstrap');
    expect(cleaned.firms).toHaveLength(0);
    expect(cleaned.counts.accounts).toBe(0);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('3. empty -> seed_demo -> dashboard 186525 / 167872 / 11 days / balance 5186525', async ({
    page,
    request,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await waitForSettled(page);
    const main = page.locator('main');
    // Empty DB onboarding -> click 载入示例数据.
    const seedBtn = main.getByRole('button', { name: /载入示例数据/ }).first();
    await expect(seedBtn).toBeVisible();
    await expect(main.getByTestId('cash-net')).toHaveCount(0);
    await seedBtn.click();
    await expect(main.getByTestId('cash-net')).toBeVisible({ timeout: 20_000 });
    await waitForSettled(page);

    await expect(main.getByTestId('cash-net')).toHaveText('$0.00');
    await expect(main.getByTestId('cash-roi')).toHaveText('—');
    const hero = main.locator('section[aria-label="对账单：现金与交易业绩"]');
    await expect(hero).toContainText('+$1,865.25');
    await expect(hero).toContainText('+$1,678.72');
    await expect(hero).toContainText(/11\s*交易日/);
    await expect(hero).toContainText(/7\s*盈/);
    await expect(hero).toContainText(/4\s*亏/);
    const apexRow = main
      .locator('a[href^="#/accounts/"]')
      .filter({ hasText: /Apex 50K/ })
      .first();
    await expect(apexRow).toContainText('Apex Trader Funding');
    await expect(apexRow).toContainText('Funded');
    await expect(apexRow).toContainText('90%');
    await expect(apexRow).toContainText('+$1,865.25');
    await expect(apexRow).toContainText('+$1,678.72');
    await expect(apexRow).toContainText('$51,865.25');
    const activity = panel(page, '最近动态');
    await expect(activity).toContainText('Tradovate');
    await expect(activity).toContainText('Cash History.csv');

    // API: dashboard + account detail numbers from the real core.
    const dash = await api<{
      summary: { preSplitPnlCents: number; afterSplitPnlCents: number; tradingDays: number; cashNetCents: number; grossTradePnlCents: number; commissionCents: number; adjustmentCents: number };
      accounts: Array<{ id: string; name: string; status: string; currentSplitBps: number; latestBalanceCents: number | null; latestBalanceDate: string | null; tradeCount: number; winTradeCount: number }>;
    }>(request, 'get_dashboard', {});
    expect(dash.summary.preSplitPnlCents).toBe(186525);
    expect(dash.summary.afterSplitPnlCents).toBe(167872);
    expect(dash.summary.tradingDays).toBe(11);
    expect(dash.summary.cashNetCents).toBe(0);
    expect(dash.summary.grossTradePnlCents).toBe(258350);
    expect(dash.summary.commissionCents).toBe(-20770);
    expect(dash.summary.adjustmentCents).toBe(-51055);
    const apex = dash.accounts.find((a) => a.name === 'Apex 50K');
    expect(apex).toBeTruthy();
    expect(apex?.status).toBe('funded');
    expect(apex?.currentSplitBps).toBe(9000);
    expect(apex?.latestBalanceCents).toBe(5186525);
    expect(apex?.latestBalanceDate).toBe('2026-12-21');
    expect(apex?.tradeCount).toBe(146);
    expect(apex?.winTradeCount).toBeGreaterThan(0);
    const detail = await api<{
      dailyPnl: Array<{ date: string; preSplitCents: number; afterSplitCents: number; effectiveSplitBps: number | null; isEstimated: boolean }>;
      trades: unknown[];
      splitRates: Array<{ effectiveFrom: string; splitBps: number; source: string }>;
    }>(request, 'get_account_detail', { accountId: apex?.id });
    expect(detail.dailyPnl).toHaveLength(11);
    expect(detail.dailyPnl[0]).toMatchObject({ date: '2026-12-02', preSplitCents: 53302, afterSplitCents: 47972, effectiveSplitBps: 9000, isEstimated: false });
    expect(detail.dailyPnl.every((r) => !r.isEstimated)).toBe(true);
    expect(detail.trades).toHaveLength(146);
    expect(detail.splitRates[0]).toMatchObject({ effectiveFrom: '2026-12-01', splitBps: 9000, source: 'account_type' });

    // account detail UI shows the same numbers.
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    await main.getByRole('link', { name: 'Apex 50K' }).click();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await waitForSettled(page);
    const kpi = main.locator('section[aria-label="账号关键指标"]');
    await expect(kpi).toContainText(/已落袋净收益\s*\$0\.00/);
    await expect(kpi).toContainText(/\+?\$1,865\.25\s*→\s*\+\$1,678\.72/);
    await expect(kpi).toContainText(/11\s*个交易日（盈利 7 \/ 亏损 4）/);
    await expect(kpi).toContainText(/Tradovate 余额\s*\$51,865\.25/);
    // Phase 5 ROI replaces 回本; no costs yet -> — with caption.
    await expect(kpi.getByTestId('roi-value')).toHaveText('—');
    await expect(kpi).toContainText('暂无成本投入，无法计算 ROI');
    expect(await page.evaluate(() => document.body.textContent ?? '')).not.toContain('回本');

    // Display currency CNY toggle on real data: ¥13,429.80 / ¥12,086.78 / ¥373,429.80,
    // while the API keeps returning USD cents; switching back restores exact USD.
    const topCurrency = page.locator('header').first().getByRole('group', { name: '显示货币' });
    await expect(topCurrency).toBeVisible();
    await topCurrency.getByRole('button', { name: 'CNY' }).click();
    await expect(kpi).toContainText(/\+¥13,429\.80\s*→\s*\+¥12,086\.78/);
    await expect(kpi).toContainText(/Tradovate 余额\s*¥373,429\.80/);
    await expect(kpi).not.toContainText('$51,865.25');
    const dashCny = await api<{ summary: { preSplitPnlCents: number; afterSplitPnlCents: number; cashNetCents: number } }>(
      request,
      'get_dashboard',
      {},
    );
    expect(dashCny.summary.preSplitPnlCents).toBe(186525);
    expect(dashCny.summary.afterSplitPnlCents).toBe(167872);
    expect(dashCny.summary.cashNetCents).toBe(0);

    await navigateHash(page, '#/');
    await waitForSettled(page);
    await expect(main).toContainText('显示 CNY · 1 USD = 7.2 CNY · 默认备用汇率 · 账本以 USD 记账');
    const heroCny = main.locator('section[aria-label="对账单：现金与交易业绩"]');
    await expect(heroCny).toContainText('+¥13,429.80');
    await expect(heroCny).toContainText('+¥12,086.78');
    const apexCnyRow = main
      .locator('a[href^="#/accounts/"]')
      .filter({ hasText: /Apex 50K/ })
      .first();
    await expect(apexCnyRow).toContainText('+¥13,429.80');
    await expect(apexCnyRow).toContainText('¥373,429.80');
    // Cumulative axis zero tick follows CNY (¥0) while the ledger stays USD.
    const cnyCumulativeZero = main.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]');
    await expect(cnyCumulativeZero).toHaveCount(1);
    await expect(cnyCumulativeZero).toHaveText('¥0');

    await topCurrency.getByRole('button', { name: 'USD' }).click();
    await expect(heroCny).toContainText('+$1,865.25');
    await expect(heroCny).toContainText('+$1,678.72');
    const apexUsdRow = main
      .locator('a[href^="#/accounts/"]')
      .filter({ hasText: /Apex 50K/ })
      .first();
    await expect(apexUsdRow).toContainText('$51,865.25');
    await expect(main.locator('[data-testid="cumulative-axis-tick"][data-axis-zero="true"]')).toHaveText('$0');
    const dashUsd = await api<{ summary: { preSplitPnlCents: number; afterSplitPnlCents: number } }>(
      request,
      'get_dashboard',
      {},
    );
    expect(dashUsd.summary.preSplitPnlCents).toBe(186525);
    expect(dashUsd.summary.afterSplitPnlCents).toBe(167872);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('4. status switch Eval -> Funded -> Live -> 已爆仓 -> Funded persists with history', async ({
    page,
    request,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await waitForSettled(page);
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    const main = page.locator('main');
    await expect(main.getByRole('row', { name: /Apex 50K/ })).toContainText('Funded');
    await expect(main.getByRole('row', { name: /Apex 50K/ })).toContainText('90%');

    let current = 'Funded';
    for (const next of ['Eval', 'Funded', 'Live', '已爆仓', 'Funded'] as const) {
      await switchStatus(page, current, next);
      current = next;
      await expect(main.getByRole('row', { name: /Apex 50K/ })).toContainText(next);
    }

    // API: final status funded, history has initial + 5 changes with all statuses.
    const accounts = await api<Array<{ id: string; name: string; status: string }>>(request, 'list_accounts', {});
    const apex = accounts.find((a) => a.name === 'Apex 50K');
    expect(apex?.status).toBe('funded');
    const detail = await api<{ statusHistory: Array<{ status: string }> }>(request, 'get_account_detail', {
      accountId: apex?.id,
    });
    const statuses = detail.statusHistory.map((h) => h.status);
    expect(statuses).toHaveLength(6);
    for (const s of ['eval', 'funded', 'live', 'blown']) expect(statuses).toContain(s);

    // UI history tab shows every recorded switch.
    await main.getByRole('link', { name: 'Apex 50K' }).click();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await waitForSettled(page);
    await page.getByRole('tab', { name: /分成与状态/ }).click();
    const history = panel(page, '状态变更历史');
    await expect(history.locator('ol li')).toHaveCount(6);
    for (const label of ['Eval', 'Funded', 'Live', '已爆仓']) await expect(history).toContainText(label);
    await expect(history.locator('ol li').first()).toContainText('Funded');
    await expect(history.locator('ol li').first()).toContainText('当前状态');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('5. cost + refund + payout (pending->paid) + manual P&L + split effective change reconcile on the real server', async ({
    page,
    request,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await waitForSettled(page);

    // Create account "HTTP Ledger" under the seeded firm/plan (inherits 90% account_type).
    await navigateHash(page, '#/accounts?new=1');
    let dlg = dialog(page, '新建账号');
    await expect(dlg).toBeVisible();
    await selectByText(dlg.getByLabel('机构'), 'Apex Trader Funding');
    await selectByText(dlg.getByLabel('账号类型 / 计划（可选）'), 'Funded 50K');
    await dlg.getByLabel('账号名称').fill('HTTP Ledger');
    await dlg.getByLabel('账号规模').fill('50000');
    await dlg.getByLabel('开户日期').fill('2026-12-05');
    await expect(dlg).toContainText('90%');
    await dismissToasts(page);
    await dlg.getByRole('button', { name: '创建账号' }).click();
    await expect(page.getByRole('heading', { name: 'HTTP Ledger', level: 1 })).toBeVisible();
    await waitForSettled(page);
    const accountId = page.url().split('#/accounts/')[1];
    expect(accountId).toBeTruthy();
    const main = page.locator('main');
    const kpi = main.locator('section[aria-label="账号关键指标"]');
    await expect(main.getByRole('button', { name: '调整分成比例，当前 90%（账号类型）' })).toBeVisible();

    /* ----- cost 300 on 12/06 + refund 50 on 12/07 (net costs 250) ----- */
    const addCost = async (category: string | null, amount: string, date: string, note: string) => {
      await main.getByRole('button', { name: '记成本' }).first().click();
      const costDlg = dialog(page, '记成本');
      await expect(costDlg).toBeVisible();
      if (category) await selectByText(costDlg.getByLabel('成本类别'), category);
      await costDlg.getByLabel(category === '费用返还' ? '返还金额' : '成本金额').fill(amount);
      await costDlg.getByLabel('发生日期').fill(date);
      await costDlg.getByLabel('备注（可选）').fill(note);
      await dismissToasts(page);
      await costDlg.getByRole('button', { name: '记成本' }).click();
      await expect(costDlg).toHaveCount(0);
      await waitForSettled(page, 250);
    };
    await addCost(null, '300', '2026-12-06', '购买');
    await addCost('费用返还', '50', '2026-12-07', '返还');
    await expect(kpi).toContainText(/总成本\s*\$250\.00/);
    await expect(kpi).toContainText(/已落袋净收益\s*−\$250\.00/);

    /* ----- manual P&L: +1000 on 12/08 (90%), −500 on 12/10, −200 on 12/12 ----- */
    const addManual = async (date: string, amount: string, expectAfter: string) => {
      await main.getByRole('button', { name: '记收益' }).first().click();
      const pnlDlg = dialog(page, '记收益');
      await expect(pnlDlg).toBeVisible();
      await pnlDlg.getByLabel('收益日期（交易日）').fill(date);
      await pnlDlg.getByLabel('分成前盈亏金额').fill(amount);
      await expect(pnlDlg).toContainText(expectAfter);
      await dismissToasts(page);
      await pnlDlg.getByRole('button', { name: '记收益' }).click();
      await expect(pnlDlg).toHaveCount(0);
      await waitForSettled(page, 250);
    };
    await addManual('2026-12-08', '1000', '+$900.00');
    await addManual('2026-12-10', '-500', '−$450.00');

    // Split change effective 2026-12-09 -> 80% (overrides account_override): 12/08 stays at 90%, 12/10 becomes 80%.
    await dismissToasts(page);
    await main.getByRole('button', { name: /^调整分成比例，当前 90%/ }).click();
    const splitDlg = dialog(page, '调整分成比例');
    await expect(splitDlg).toBeVisible();
    await splitDlg.getByLabel('生效日期').fill('2026-12-09');
    await splitDlg.getByLabel('交易员分成比例').fill('80');
    await expect(splitDlg).toContainText('80%');
    await dismissToasts(page);
    await splitDlg.getByRole('button', { name: '保存分成' }).click();
    await expect(splitDlg).toHaveCount(0);
    await waitForSettled(page, 350);
    await expect(main.getByRole('button', { name: '调整分成比例，当前 80%（单账号自定义）' })).toBeVisible();
    // Now: 12/08 +900 (90%), 12/10 −400 (80%) → pre +500, after +500
    await expect(kpi).toContainText(/\+?\$500\.00\s*→\s*\+\$500\.00/);

    // Negative manual after the change: −200 on 12/12 at 80% -> −160.
    await addManual('2026-12-12', '-200', '−$160.00');
    // Totals: pre 1000−500−200 = +300; after 900−400−160 = +340; 3 days (profit 1 / loss 2).
    await expect(kpi).toContainText(/\+?\$300\.00\s*→\s*\+\$340\.00/);
    await expect(kpi).toContainText(/3\s*个交易日（盈利 1 \/ 亏损 2）/);
    await expect(kpi).toContainText(/分成后净收益（扣成本）\s*\+\$90\.00/);

    // Daily rows: 12/08 stays 90% (+900), 12/10 80% (−400), 12/12 80% (−160).
    const daily = panel(page, '每日收益明细');
    const row08 = daily.getByRole('row').filter({ hasText: '2026.12.08' });
    const row10 = daily.getByRole('row').filter({ hasText: '2026.12.10' });
    const row12 = daily.getByRole('row').filter({ hasText: '2026.12.12' });
    await expect(row08).toContainText('+$1,000.00');
    await expect(row08).toContainText('+$900.00');
    await expect(row08).toContainText('90%');
    await expect(row10).toContainText('−$500.00');
    await expect(row10).toContainText('−$400.00');
    await expect(row10).toContainText('80%');
    await expect(row12).toContainText('−$200.00');
    await expect(row12).toContainText('−$160.00');
    await expect(row12).toContainText('80%');

    /* ----- payout: pending 600 -> paid on 12/15 with actual net 500 ----- */
    await dismissToasts(page);
    await main.getByRole('button', { name: '记出金' }).first().click();
    let payoutDlg = dialog(page, '记出金');
    await expect(payoutDlg).toBeVisible();
    await payoutDlg.getByLabel('申请出金毛额').fill('600');
    await payoutDlg.getByLabel('申请日期').fill('2026-12-12');
    await expect(payoutDlg.getByRole('radio', { name: '待处理' })).toHaveAttribute('aria-checked', 'true');
    await dismissToasts(page);
    await payoutDlg.getByRole('button', { name: '记出金' }).click();
    await expect(payoutDlg).toHaveCount(0);
    await waitForSettled(page, 300);
    await expect(kpi).toContainText(/待处理出金\s*\$600\.00/);
    await expect(kpi).toContainText(/已落袋净收益\s*−\$250\.00/);

    await page.getByRole('tab', { name: /成本与出金/ }).click();
    const cashTab = page.getByRole('tabpanel', { name: '成本与出金' });
    await expect(cashTab).toBeVisible();
    await cashTab.getByRole('button', { name: /编辑出金：待处理 2026\.12\.12/ }).click();
    payoutDlg = dialog(page, '编辑出金记录');
    await expect(payoutDlg).toBeVisible();
    await payoutDlg.getByRole('radio', { name: '已到账' }).click();
    await payoutDlg.getByLabel('实际到账日期').fill('2026-12-15');
    // Phase 4: switching to 已到账 leaves 实际到账净额 blank and disables saving (no auto-fill).
    await expect(payoutDlg.getByLabel('实际到账净额')).toHaveValue('');
    await expect(payoutDlg.getByRole('button', { name: '保存修改' })).toBeDisabled();
    await expect(payoutDlg).toContainText('按估算填入 $480.00');
    await payoutDlg.getByLabel('实际到账净额').fill('500');
    // Expected at 80% (rate at paidOn 2026-12-15) = 480; actual 500 → +20 over, ratio 83.33%.
    await expect(payoutDlg).toContainText('$480.00');
    await expect(payoutDlg).toContainText('+$20.00');
    await expect(payoutDlg).toContainText('83.33%');
    await dismissToasts(page);
    await payoutDlg.getByRole('button', { name: '保存修改' }).click();
    await expect(payoutDlg).toHaveCount(0);
    await waitForSettled(page, 350);

    // Cash truth: paid net 500 − costs 250 = +250; pending 0; preSplitNet 300−250 = +50; afterSplitNet 340−250 = +90.
    await expect(kpi).toContainText(/已落袋净收益\s*\+\$250\.00/);
    await expect(kpi).toContainText(/待处理出金\s*\$0\.00/);
    await expect(kpi).toContainText(/到账出金（含在途）\s*\$500\.00/);
    await expect(kpi).toContainText(/已到账部分申请毛额\s*\$600\.00/);
    await expect(kpi).toContainText(/分成后净收益（扣成本）\s*\+\$90\.00/);
    await expect(kpi).toContainText(/总成本\s*\$250\.00/);
    // Phase 5 ROI on real data: cashNet 25000 / costs 25000 = +100.0% (no 回本 term).
    await expect(kpi.getByTestId('roi-value')).toHaveText('+100.0%');
    await expect(kpi.getByTestId('roi-value')).toHaveClass(/text-profit/);
    await expect(kpi).toContainText('净收益 +$250.00 ÷ 成本 $250.00');
    await expect(kpi).not.toContainText('回本');

    // API reconciliation for the new account (source of truth).
    const apiDetail = await api<{
      account: {
        name: string;
        currentSplitBps: number;
        currentSplitSource: string;
        summary: {
          preSplitPnlCents: number;
          afterSplitPnlCents: number;
          totalCostsCents: number;
          paidOutCents: number;
          paidOutGrossCents: number;
          pendingOutCents: number;
          cashNetCents: number;
          preSplitNetCents: number;
          afterSplitNetCents: number;
          tradingDays: number;
          profitableDays: number;
          lossDays: number;
        };
      };
      dailyPnl: Array<{ date: string; preSplitCents: number; afterSplitCents: number; effectiveSplitBps: number | null }>;
      splitRates: Array<{ effectiveFrom: string; splitBps: number; source: string }>;
      payouts: Array<{ status: string; grossCents: number; netCents: number | null; paidOn: string | null; expectedNetCents: number; expectedSplitBps: number; actualRatioBps: number | null }>;
      costs: Array<{ category: string; amountCents: number }>;
    }>(request, 'get_account_detail', { accountId });
    expect(apiDetail.account.name).toBe('HTTP Ledger');
    expect(apiDetail.account.currentSplitBps).toBe(8000);
    expect(apiDetail.account.currentSplitSource).toBe('account_override');
    expect(apiDetail.account.summary).toMatchObject({
      preSplitPnlCents: 30000,
      afterSplitPnlCents: 34000,
      totalCostsCents: 25000,
      paidOutCents: 50000,
      paidOutGrossCents: 60000,
      pendingOutCents: 0,
      cashNetCents: 25000,
      preSplitNetCents: 5000,
      afterSplitNetCents: 9000,
      tradingDays: 3,
      profitableDays: 1,
      lossDays: 2,
    });
    expect(apiDetail.dailyPnl).toEqual([
      expect.objectContaining({ date: '2026-12-08', preSplitCents: 100000, afterSplitCents: 90000, effectiveSplitBps: 9000 }),
      expect.objectContaining({ date: '2026-12-10', preSplitCents: -50000, afterSplitCents: -40000, effectiveSplitBps: 8000 }),
      expect.objectContaining({ date: '2026-12-12', preSplitCents: -20000, afterSplitCents: -16000, effectiveSplitBps: 8000 }),
    ]);
    expect(apiDetail.splitRates.map((r) => [r.effectiveFrom, r.splitBps, r.source])).toEqual([
      ['2026-12-05', 9000, 'account_type'],
      ['2026-12-09', 8000, 'account_override'],
    ]);
    expect(apiDetail.costs).toHaveLength(2);
    expect(apiDetail.payouts[0]).toMatchObject({
      status: 'paid',
      grossCents: 60000,
      netCents: 50000,
      paidOn: '2026-12-15',
      expectedNetCents: 48000,
      expectedSplitBps: 8000,
      actualRatioBps: 8333,
    });

    // Dashboard rolls the new account into the seeded totals:
    // pre 186525 + 30000 = 216525; after 167872 + 34000 = 201872; costs 25000; cashNet 25000.
    const dash = await api<{
      summary: { preSplitPnlCents: number; afterSplitPnlCents: number; totalCostsCents: number; paidOutCents: number; cashNetCents: number; pendingOutCents: number };
    }>(request, 'get_dashboard', {});
    expect(dash.summary.preSplitPnlCents).toBe(216525);
    expect(dash.summary.afterSplitPnlCents).toBe(201872);
    expect(dash.summary.totalCostsCents).toBe(25000);
    expect(dash.summary.paidOutCents).toBe(50000);
    expect(dash.summary.pendingOutCents).toBe(0);
    expect(dash.summary.cashNetCents).toBe(25000);

    await navigateHash(page, '#/');
    await waitForSettled(page);
    await expect(page.locator('main').getByTestId('cash-net')).toHaveText('+$250.00');
    await expect(page.locator('main').getByTestId('cash-roi')).toHaveText('+100.0%');
    await expect(page.locator('main')).toContainText('净收益 +$250.00 ÷ 成本 $250.00');

    // Cleanup: remove the test account (cascades costs/payouts/manual P&L).
    await api(request, 'delete_account', { accountId });
    const remaining = await api<Array<{ name: string }>>(request, 'list_accounts', {});
    expect(remaining.map((a) => a.name)).toEqual(['Apex 50K']);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
