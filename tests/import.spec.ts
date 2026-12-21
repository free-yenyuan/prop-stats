/**
 * Tradovate import workspace spec (mock profile).
 *  1. Firm via Settings -> upload BOTH samples through the real input[type=file] on
 *     #/import -> preview resolves "create" for PAAPEX2514430000043 -> totals show
 *     net +$1,865.25 (no double count) -> commit -> receipt -> dashboard numbers ->
 *     re-upload same files is blocked as duplicates -> rollback -> history 已撤销 and
 *     dashboard empty -> same files are importable again.
 *  2. Performance-only upload: needsAccount blocks commit until a target account is
 *     assigned; then commits 146 trades and shows estimated days on the dashboard.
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
  uploadSampleCsv,
  waitForApp,
  waitForSettled,
} from './helpers';

async function createFirmViaSettings(page: Page, name: string, split: string): Promise<void> {
  await openApp(page, '#/settings?new=firm');
  const dlg = dialog(page, '新建机构');
  await expect(dlg).toBeVisible();
  await dlg.getByLabel('机构名称').fill(name);
  await dlg.getByLabel('默认分成比例').fill(split);
  await dlg.getByRole('button', { name: '创建机构' }).click();
  await expect(page.locator('[data-firm-row]').filter({ hasText: name })).toBeVisible();
}

async function waitForPreview(page: Page): Promise<void> {
  const workspace = page.getByTestId('import-workspace');
  await expect(workspace.getByText('文件明细 ·')).toBeVisible({ timeout: 15_000 });
  // Preview refresh finished (no aria-busy on the preview container).
  await expect
    .poll(async () => workspace.locator('[aria-busy="true"]').count(), { timeout: 15_000 })
    .toBe(0);
}

test.describe('Import (mock)', () => {
  test('both samples: preview create account, net +$1,865.25, commit receipt, duplicates blocked, rollback, re-importable', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await waitForSettled(page);

    // Create a firm so the Cash History external account can be resolved as "create".
    await createFirmViaSettings(page, 'Import Firm', '90');
    await dismissToasts(page);

    /* ---------- 1. Upload both sample CSVs through the real file input ---------- */
    await navigateHash(page, '#/import');
    await waitForSettled(page);
    const main = page.locator('main');
    await expect(main.getByRole('heading', { name: '导入 Tradovate', level: 1 })).toBeVisible();
    await expect(main.getByRole('heading', { name: '还没有导入记录' })).toBeVisible();

    await uploadSampleCsv(page); // Performance.csv + Cash History.csv via input[type=file]
    await waitForPreview(page);

    const workspace = main.getByTestId('import-workspace');
    // Files detected by header, not by name:
    const perfCard = main.getByTestId('preview-file-Performance.csv');
    const cashCard = main.getByTestId('preview-file-Cash History.csv');
    await expect(perfCard).toContainText('Performance 交易明细');
    await expect(cashCard).toContainText('Cash History 资金流水');
    await expect(cashCard).toContainText('余额链连续');
    // Before resolving the external account, importable rows are 0 (nothing is bound yet).
    await expect(cashCard).toContainText('行数 418');
    await expect(cashCard).toContainText(/期末余额\s*\$51,865\.25/);

    // Before resolving the external account: commit blocked.
    await expect(workspace).toContainText('暂不可提交');
    const commitBtn = page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ });
    await expect(commitBtn).toBeDisabled();
    await expect(page.getByRole('list', { name: '阻止提交的原因' })).toBeVisible();

    // External account PAAPEX2514430000043 -> 新建账号
    const extPanel = page.getByTestId('external-account-PAAPEX2514430000043');
    await expect(extPanel).toContainText('PAAPEX2514430000043');
    await expect(extPanel).toContainText('未归属');
    const resolution = extPanel.getByRole('radiogroup', { name: 'PAAPEX2514430000043 的归属方式' });
    await resolution.getByRole('radio', { name: '新建账号' }).click();
    await extPanel.getByLabel('账号名称').fill('Import 50K');
    await selectByText(extPanel.getByLabel('所属机构'), 'Import Firm');
    await extPanel.getByLabel('账号规模').fill('50000');
    // 初始状态 defaults to Funded; opened date left empty -> earliest trade date in file.
    await expect(extPanel.getByLabel('初始状态')).toHaveValue('funded');

    // Preview refreshes; Performance auto-binds to the account being created.
    await waitForPreview(page);
    await expect(perfCard).toContainText('已自动绑定新建账号 · Import 50K');
    await expect(perfCard).not.toContainText('待指定账号');
    // Performance 146 trades: 145 matched to Cash History Trade Paired rows, 1 unmatched (zero-P&L trade).
    await expect(perfCard).toContainText('已匹配 145');
    await expect(perfCard).toContainText('未匹配 1');
    // Cash History file summary: +2,583.50 gross, −207.70 commission, −510.55 adjustment, net +1,865.25.
    await expect(cashCard).toContainText('+$2,583.50');
    await expect(cashCard).toContainText('−$207.70');
    await expect(cashCard).toContainText('−$510.55');
    await expect(cashCard).toContainText('+$1,865.25');
    await expect(perfCard).toContainText('+$2,583.50');

    // Totals: net +$1,865.25 only (Cash History authoritative, Performance trade detail not counted twice).
    await expect(workspace).toContainText('可以提交导入');
    await expect(workspace).toContainText('新增记录');
    await expect(workspace).toContainText('564'); // 418 cash events + 146 trades
    await expect(workspace).toContainText('资金流水 418 · 交易 146');
    await expect(workspace).toContainText('+$2,583.50');
    await expect(workspace).toContainText('−$718.25');
    await expect(workspace).toContainText('净影响');
    await expect(workspace).toContainText('+$1,865.25');
    await expect(workspace).not.toContainText('4,448.75');
    await expect(workspace).not.toContainText('+$4,448.75');
    await expect(commitBtn).toBeEnabled();

    /* ---------- 2. Commit -> receipt; workspace clears (no lingering pending/duplicate preview) ---------- */
    await dismissToasts(page);
    await commitBtn.click();
    const receipt = page.getByTestId('commit-receipt');
    await expect(receipt).toBeVisible({ timeout: 15_000 });
    await expect(receipt).toContainText('导入完成，已写入账本');
    await expect(receipt).toContainText('新增资金流水');
    await expect(receipt).toContainText('418');
    await expect(receipt).toContainText('新增交易明细');
    await expect(receipt).toContainText('146');
    await expect(receipt).toContainText('+$1,865.25');
    await expect(receipt).toContainText('Import 50K');
    await expect(receipt.getByRole('link', { name: /查看账号/ })).toBeVisible();

    // Phase 4: commit clears files / preview / drafts. The receipt is the focus and the
    // workspace is a clean dropzone — no 暂不可提交 / 待处理 / 还需处理 / duplicate cards below it.
    const cleanWorkspace = page.getByTestId('import-workspace');
    await expect(cleanWorkspace).toContainText('0 个文件');
    await expect(cleanWorkspace.getByRole('button', { name: /选择或拖入 Tradovate CSV 文件/ })).toBeVisible();
    await expect(main.getByTestId('preview-file-Performance.csv')).toHaveCount(0);
    await expect(main.getByTestId('preview-file-Cash History.csv')).toHaveCount(0);
    await expect(main).not.toContainText('暂不可提交');
    await expect(main).not.toContainText('还需处理');
    await expect(main).not.toContainText('待处理');
    await expect(main).not.toContainText('已导入过');
    await expect(main).not.toContainText('已匹配流水');

    /* ---------- 3. 继续导入 returns to a clean dropzone (receipt dismissed) ---------- */
    await page.getByRole('button', { name: '继续导入' }).click();
    await expect(receipt).toHaveCount(0);
    await expect(cleanWorkspace).toContainText('0 个文件');
    await expect(cleanWorkspace.getByRole('button', { name: /选择或拖入 Tradovate CSV 文件/ })).toBeVisible();
    await expect(page.getByTestId('external-account-PAAPEX2514430000043')).toHaveCount(0);

    /* ---------- 4. Re-upload the same files -> duplicate-only neutral state (无新增记录) ---------- */
    await uploadSampleCsv(page);
    await waitForPreview(page);
    const workspace2 = page.getByTestId('import-workspace');
    const perfCard2 = main.getByTestId('preview-file-Performance.csv');
    const cashCard2 = main.getByTestId('preview-file-Cash History.csv');
    await expect(perfCard2).toContainText('已导入过');
    await expect(cashCard2).toContainText('已导入过');
    await expect(cashCard2).toContainText('余额链连续');
    // Phase 4: duplicate-only preview is neutral — 无新增记录 + "文件内容均已入账，不会重复记账",
    // no 暂不可提交 / 待处理 / 还需处理 / blocking-reason list.
    await expect(workspace2).toContainText('无新增记录');
    await expect(workspace2).toContainText('文件内容均已入账，不会重复记账');
    await expect(workspace2).not.toContainText('暂不可提交');
    await expect(workspace2).not.toContainText('待处理');
    await expect(workspace2).not.toContainText('还需处理');
    await expect(workspace2).not.toContainText('阻止提交的原因');
    await expect(page.getByRole('list', { name: '阻止提交的原因' })).toHaveCount(0);
    // F-06 fix: zero-new files show an explicit 新增行汇总 no-new-rows state instead of
    // a zeroed reconciliation grid (no "已匹配流水 0").
    const perfZero = main.getByTestId('preview-file-zero-new-Performance.csv');
    const cashZero = main.getByTestId('preview-file-zero-new-Cash History.csv');
    await expect(perfZero).toBeVisible();
    await expect(perfZero).toContainText('新增行汇总');
    await expect(perfZero).toContainText('该文件没有新增行');
    await expect(perfZero).toContainText('未参与本次核对与写入');
    await expect(perfZero).toContainText('原文件已导入过，如需重新导入，请先撤销原导入');
    await expect(perfZero).not.toContainText('已匹配流水');
    await expect(perfCard2).not.toContainText('已匹配流水');
    await expect(cashZero).toBeVisible();
    await expect(cashZero).toContainText('新增行汇总');
    await expect(cashZero).toContainText('该文件没有新增行');
    await expect(cashZero).toContainText('源文件期末余额');
    await expect(cashZero).toContainText('$51,865.25');
    await expect(workspace2).toContainText('新增记录');
    await expect(workspace2).toContainText('重复跳过');
    const commitBtn2 = page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ });
    await expect(commitBtn2).toBeDisabled();
    // External account is now linked (alias) to Import 50K.
    const extPanel2 = page.getByTestId('external-account-PAAPEX2514430000043');
    await expect(extPanel2).toContainText('已关联');
    await expect(extPanel2).toContainText('Import 50K');
    // History still has exactly one committed group.
    const history = page.getByTestId('import-history-panel');
    await expect(history).toContainText('已导入 1 次');
    await expect(history.locator('article')).toHaveCount(1);

    /* ---------- 5. Rollback -> 已撤销 + dashboard empty ---------- */
    await history.getByRole('button', { name: '撤销本次导入' }).click();
    const confirm = dialog(page, '撤销本次导入？');
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('撤销后同一批文件可以重新导入');
    await confirm.getByRole('button', { name: '确认撤销' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(history).toContainText('已撤销');
    await expect(history).toContainText('已导入 0 次');
    await expect(history.locator('article').first()).toHaveAttribute('data-status', 'rolled_back');

    await navigateHash(page, '#/');
    await waitForSettled(page);
    const dashMain = page.locator('main');
    // Account is kept by rollback (no data), so the dashboard shows zeroed totals.
    await expect(dashMain.getByTestId('cash-net')).toHaveText('$0.00');
    const hero2 = dashMain.locator('section[aria-label="对账单：现金与交易业绩"]');
    await expect(hero2).toContainText(/0\s*交易日/);
    await expect(hero2).not.toContainText('+$1,865.25');
    await expect(hero2).not.toContainText('+$1,678.72');
    const watchRow2 = dashMain
      .locator('a[href^="#/accounts/"]')
      .filter({ hasText: /Import 50K/ })
      .first();
    await expect(watchRow2).not.toContainText('$51,865.25');
    const activity2 = panel(page, '最近动态');
    // F-05 fix: mock now mirrors the backend — rolled-back import is "已回滚导入" with
    // amountCents null (rendered as —), never a positive +$1,865.25 impact.
    await expect(activity2).toContainText('已回滚导入');
    await expect(activity2).not.toContainText('+$1,865.25');
    await expect(activity2).not.toContainText('撤销了一次导入');

    /* ---------- 6. Dashboard shows the sample numbers after commit (re-checked via fresh import) ---------- */
    // (The committed sample numbers were verified on the dashboard below via a fresh mock run
    // in dashboard.spec / http-backend; here we verify the same files are importable again.)
    await navigateHash(page, '#/import');
    await waitForSettled(page);
    await uploadSampleCsv(page);
    await waitForPreview(page);
    const workspace3 = page.getByTestId('import-workspace');
    const perfCard3 = main.getByTestId('preview-file-Performance.csv');
    const cashCard3 = main.getByTestId('preview-file-Cash History.csv');
    await expect(perfCard3).not.toContainText('已导入过');
    await expect(cashCard3).not.toContainText('已导入过');
    // Alias to Import 50K still exists, so Cash History maps to it and Performance auto-binds.
    await expect(perfCard3).toContainText('已自动绑定 · Import 50K');
    await expect(workspace3).toContainText('可以提交导入');
    await expect(workspace3).toContainText('+$1,865.25');
    await expect(
      page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ }),
    ).toBeEnabled();

    // Commit again and verify the dashboard numbers (Import 50K, 186525 / 167872, balance, activity).
    await dismissToasts(page);
    await page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ }).click();
    await expect(receipt).toBeVisible({ timeout: 15_000 });
    await expect(receipt).toContainText('+$1,865.25');
    await navigateHash(page, '#/');
    await waitForSettled(page);
    const dashAfter = page.locator('main');
    await expect(dashAfter.getByTestId('cash-net')).toHaveText('$0.00');
    const heroAfter = dashAfter.locator('section[aria-label="对账单：现金与交易业绩"]');
    await expect(heroAfter).toContainText('+$1,865.25');
    await expect(heroAfter).toContainText('+$1,678.72');
    await expect(heroAfter).toContainText(/11\s*交易日/);
    const watchRow = dashAfter
      .locator('a[href^="#/accounts/"]')
      .filter({ hasText: /Import 50K/ })
      .first();
    await expect(watchRow).toContainText('Funded');
    await expect(watchRow).toContainText('90%');
    await expect(watchRow).toContainText('$51,865.25');
    const activity = panel(page, '最近动态');
    await expect(activity).toContainText('导入 Tradovate 报表');
    await expect(activity).toContainText('+$1,865.25');
    await expect(activity).toContainText('Cash History.csv');
    await expect(activity).toContainText('Performance.csv');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('Performance-only upload: needsAccount blocks commit, manual assignment commits 146 estimated trades', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await waitForSettled(page);
    await createFirmViaSettings(page, 'Perf Firm', '90');
    await dismissToasts(page);

    await navigateHash(page, '#/import');
    await waitForSettled(page);
    const main = page.locator('main');

    /* ---------- 1. No accounts yet: Performance-only needs an account, cannot assign ---------- */
    await uploadSampleCsv(page, ['Performance.csv']);
    await waitForPreview(page);
    let perfCard = main.getByTestId('preview-file-Performance.csv');
    await expect(perfCard).toContainText('待指定账号');
    await expect(perfCard).toContainText('未指定账号：无法确定该 Performance 文件的交易归属');
    await expect(perfCard).toContainText('146');
    // Performance-only summary: gross trade P&L +$2,583.50, 146 trades, 1 zero-P&L trade.
    const workspace = page.getByTestId('import-workspace');
    await expect(workspace).toContainText('+$2,583.50');
    await expect(workspace).toContainText('暂不可提交');
    const commitBtn = page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ });
    await expect(commitBtn).toBeDisabled();
    await expect(page.getByRole('list', { name: '阻止提交的原因' })).toBeVisible();
    // No accounts exist, so the target-account select has no assignable options.
    const targetSelect = perfCard.getByLabel('目标账号');
    const optionCount = await targetSelect.locator('option').count();
    expect(optionCount).toBeLessThanOrEqual(1); // only placeholder / empty option

    /* ---------- 2. Create an account, return and assign the Performance file to it ---------- */
    await navigateHash(page, '#/accounts?new=1');
    const accDlg = dialog(page, '新建账号');
    await expect(accDlg).toBeVisible();
    await selectByText(accDlg.getByLabel('机构'), 'Perf Firm');
    await accDlg.getByLabel('账号名称').fill('Perf Account');
    await accDlg.getByLabel('账号规模').fill('50000');
    await accDlg.getByLabel('开户日期').fill('2026-12-01');
    await dismissToasts(page);
    await accDlg.getByRole('button', { name: '创建账号' }).click();
    await expect(page.getByRole('heading', { name: 'Perf Account', level: 1 })).toBeVisible();
    await expect(
      page.getByRole('button', { name: '调整分成比例，当前 90%（公司默认）' }),
    ).toBeVisible();

    await navigateHash(page, '#/import');
    await waitForSettled(page);
    await uploadSampleCsv(page, ['Performance.csv']);
    await waitForPreview(page);
    perfCard = main.getByTestId('preview-file-Performance.csv');
    await expect(perfCard).toContainText('待指定账号');
    await expect(commitBtn).toBeDisabled();

    await selectByText(perfCard.getByLabel('目标账号'), 'Perf Account');
    await waitForPreview(page);
    await expect(perfCard).toContainText('已手动指定 · Perf Account');
    await expect(perfCard).not.toContainText('待指定账号');
    await expect(workspace).toContainText('可以提交导入');
    await expect(workspace).toContainText('+$2,583.50');
    await expect(workspace).toContainText('资金流水 0 · 交易 146');
    await expect(commitBtn).toBeEnabled();

    // Commit: 146 trades, 0 cash events, net impact +$2,583.50.
    await dismissToasts(page);
    await commitBtn.click();
    const receipt = page.getByTestId('commit-receipt');
    await expect(receipt).toBeVisible({ timeout: 15_000 });
    await expect(receipt).toContainText('导入完成，已写入账本');
    await expect(receipt).toContainText('146');
    await expect(receipt).toContainText('+$2,583.50');
    await expect(receipt).toContainText('Performance.csv');
    await expect(receipt).toContainText('本次导入未创建新账号');
    // Phase 4: commit clears the workspace; no lingering "pending" preview under the receipt.
    const cleanWs = page.getByTestId('import-workspace');
    await expect(cleanWs).toContainText('0 个文件');
    await expect(main).not.toContainText('暂不可提交');
    await expect(main).not.toContainText('待指定账号');
    await expect(main).not.toContainText('还需处理');

    // Dashboard: estimated Performance-only days, flagged with 含估算日.
    await navigateHash(page, '#/');
    await waitForSettled(page);
    const dashMain = page.locator('main');
    await expect(dashMain.getByTestId('cash-net')).toHaveText('$0.00');
    const hero = dashMain.locator('section[aria-label="对账单：现金与交易业绩"]');
    await expect(hero).toContainText('含估算日');
    await expect(hero).toContainText('+$2,583.50');
    await expect(hero).toContainText(/11\s*交易日/);
    const watchRow = dashMain
      .locator('a[href^="#/accounts/"]')
      .filter({ hasText: /Perf Account/ })
      .first();
    await expect(watchRow).toContainText('+$2,583.50');

    // Phase 5 Tape: estimated rows carry a visible 估算 marker; the header hints at
    // additional estimated days hidden beyond the default 8-row viewport.
    const tape = panel(page, '每日盈亏 Tape');
    const tapeRows = tape.getByTestId('tape-row');
    await expect(tapeRows).toHaveCount(8);
    await expect(tape.locator('[data-testid="tape-row"][data-estimated="true"]')).toHaveCount(8);
    await expect(tape.getByTestId('tape-estimated-marker')).toHaveCount(8);
    await expect(tapeRows.first()).toContainText('估算');
    const estimatedHint = tape.getByTestId('tape-estimated-hint');
    await expect(estimatedHint).toBeVisible();
    await expect(estimatedHint).toContainText('含估算日');
    await expect(estimatedHint).toContainText('展开查看');
    await tape.getByRole('button', { name: /展开全部 11 天/ }).click();
    await expect(tape.getByTestId('tape-row')).toHaveCount(11);
    await expect(tape.locator('[data-testid="tape-row"][data-estimated="true"]')).toHaveCount(11);
    await expect(tape.getByTestId('tape-estimated-marker')).toHaveCount(11);
    await expect(estimatedHint).toContainText('滚动查看');
    await expect(tape.getByRole('button', { name: /只看最近 8 天/ })).toBeVisible();

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
