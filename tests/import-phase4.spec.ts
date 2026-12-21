/**
 * Phase 4 import workspace spec (mock profile).
 *  - Rules live in a collapsed disclosure (data-testid="import-rules", aria-expanded).
 *  - In-page 新建机构 (机构名称 / 默认分成比例 / 备注 → 创建机构) opens from the import
 *    workspace without leaving #/import; files + preview are kept, the new firm is
 *    auto-selected in the "新建账号" resolution, preview re-runs, and the commit completes
 *    (new account inherits the new firm's 88% default split).
 *  - After commit the workspace is clean (0 files, no preview, no 暂不可提交 / 还需处理 /
 *    待处理 / 已导入过); 继续导入 dismisses the receipt and returns to a clean dropzone.
 *  - Duplicate-only re-upload shows the neutral 无新增记录 state (not 待办 language).
 *  - A real blocker (unknown cash type) still blocks with 暂不可提交 / 还需处理 1 项 until mapped.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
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
  uploadSampleCsv,
  waitForSettled,
} from './helpers';

async function waitForPreview(page: Page): Promise<void> {
  const workspace = page.getByTestId('import-workspace');
  await expect(workspace.getByText('文件明细 ·')).toBeVisible({ timeout: 15_000 });
  await expect
    .poll(async () => workspace.locator('[aria-busy="true"]').count(), { timeout: 15_000 })
    .toBe(0);
}

const SAMPLES = path.resolve(process.cwd(), 'samples');

test.describe('Import Phase 4 — in-page firm, clean post-commit, neutral duplicates, real blockers (mock)', () => {
  test('in-page 新建机构 keeps files/preview, auto-selects firm, commit clears workspace, 继续导入 resets, duplicates neutral, rules disclosure', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await waitForSettled(page);
    const main = page.locator('main');

    await navigateHash(page, '#/import');
    await waitForSettled(page);
    await expect(main.getByRole('heading', { name: '导入 Tradovate', level: 1 })).toBeVisible();

    /* ---------- Rules disclosure: collapsed by default, toggles aria-expanded ---------- */
    const rules = main.getByTestId('import-rules');
    await expect(rules).toBeVisible();
    const rulesToggle = rules.getByRole('button', { name: /导入规则/ });
    await expect(rulesToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(rules.getByRole('heading', { name: '接受两种 CSV 报表' })).toHaveCount(0);
    await expect(rules).toContainText('展开');
    await rulesToggle.click();
    await expect(rulesToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(rules.getByRole('heading', { name: '接受两种 CSV 报表' })).toBeVisible();
    await expect(rules.getByRole('heading', { name: 'Cash History 是权威账本' })).toBeVisible();
    await expect(rules.getByRole('heading', { name: '提交前核对归属与映射' })).toBeVisible();
    await expect(rules).toContainText('收起');
    await rulesToggle.click();
    await expect(rulesToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(rules.getByRole('heading', { name: '接受两种 CSV 报表' })).toHaveCount(0);

    // Fresh mock DB: no firms yet -> no-firms callout visible; upload both samples first.
    await expect(main.getByTestId('no-firms-callout')).toBeVisible();
    await uploadSampleCsv(page);
    await waitForPreview(page);
    const workspace = main.getByTestId('import-workspace');
    const perfCard = main.getByTestId('preview-file-Performance.csv');
    const cashCard = main.getByTestId('preview-file-Cash History.csv');
    await expect(perfCard).toContainText('Performance 交易明细');
    await expect(cashCard).toContainText('Cash History 资金流水');
    await expect(workspace).toContainText('暂不可提交');

    /* ---------- Select 新建账号 on the external account -> in-page 新建机构 ---------- */
    const ext = main.getByTestId('external-account-PAAPEX2514430000043');
    await ext.getByRole('radio', { name: '新建账号' }).click();
    await ext.getByLabel('账号名称').fill('Atlas 50K');
    await ext.getByLabel('账号规模').fill('50000');
    // No firms yet: 所属机构 is disabled with 暂无机构, and the inline 新建机构 button opens the sheet.
    const firmSelect = ext.getByLabel('所属机构');
    await expect(firmSelect).toBeDisabled();
    await expect(ext).toContainText('新建账号前需要先有机构。可在本页直接创建，已选文件、预览与归属不会丢失');

    const hashBefore = await page.evaluate(() => window.location.hash);
    await ext.getByRole('button', { name: '新建机构' }).click();
    const firmDlg = dialog(page, '新建机构');
    await expect(firmDlg).toBeVisible();
    await firmDlg.getByLabel('机构名称').fill('Atlas Funding');
    await firmDlg.getByLabel('默认分成比例').fill('88');
    await firmDlg.getByLabel('备注（可选）').fill('导入页内创建');
    await dismissToasts(page);
    await firmDlg.getByRole('button', { name: '创建机构' }).click();
    await expect(page.getByText('机构已创建').first()).toBeVisible();
    await expect(page.getByText('已自动选为「新建账号」的所属机构：Atlas Funding').first()).toBeVisible();
    await expect(firmDlg).toHaveCount(0);
    expect(await page.evaluate(() => window.location.hash), 'stayed on #/import').toBe(hashBefore);

    // Files + preview kept; new firm auto-selected in the create resolution; preview re-runs.
    await expect(workspace).toContainText('2 个文件');
    await expect(perfCard).toBeVisible();
    await expect(cashCard).toBeVisible();
    await waitForPreview(page);
    await expect(firmSelect).toBeEnabled();
    await expect(firmSelect.locator('option:checked')).toContainText('Atlas Funding');
    await expect(ext).not.toContainText('新建账号前需要先有机构');
    await expect(perfCard).toContainText('已自动绑定新建账号 · Atlas 50K');
    await expect(workspace).toContainText('可以提交导入');
    await expect(workspace).toContainText('+$1,865.25');
    const commitBtn = page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ });
    await expect(commitBtn).toBeEnabled();

    /* ---------- Commit: receipt is the focus, workspace cleared, no pending wording ---------- */
    await dismissToasts(page);
    await commitBtn.click();
    const receipt = page.getByTestId('commit-receipt');
    await expect(receipt).toBeVisible({ timeout: 15_000 });
    await expect(receipt).toContainText('导入完成，已写入账本');
    await expect(receipt).toContainText('418');
    await expect(receipt).toContainText('146');
    await expect(receipt).toContainText('+$1,865.25');
    await expect(receipt).toContainText('Atlas 50K');
    await expect(page.getByText('导入完成').first()).toBeVisible();
    const cleanWs = main.getByTestId('import-workspace');
    await expect(cleanWs).toContainText('0 个文件');
    await expect(cleanWs.getByRole('button', { name: /选择或拖入 Tradovate CSV 文件/ })).toBeVisible();
    await expect(main.getByTestId('preview-file-Performance.csv')).toHaveCount(0);
    await expect(main.getByTestId('preview-file-Cash History.csv')).toHaveCount(0);
    await expect(main.getByTestId('external-account-PAAPEX2514430000043')).toHaveCount(0);
    await expect(main).not.toContainText('暂不可提交');
    await expect(main).not.toContainText('还需处理');
    await expect(main).not.toContainText('待处理');
    await expect(main).not.toContainText('已导入过');
    const history = page.getByTestId('import-history-panel');
    await expect(history).toContainText('已导入 1 次');
    await expect(history).toContainText('Atlas 50K');

    // API: account created under Atlas Funding, inheriting the 88% firm default; 88% applied to sample P&L.
    const accounts = await mockCall<Array<{ id: string; name: string; currentSplitBps: number; currentSplitSource: string; firmName: string; status: string; sizeCents: number }>>(
      page,
      'list_accounts',
    );
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({
      name: 'Atlas 50K',
      firmName: 'Atlas Funding',
      status: 'funded',
      sizeCents: 5_000_000,
      currentSplitBps: 8800,
      currentSplitSource: 'firm_default',
    });
    const detail = await mockCall<{
      account: { summary: { preSplitPnlCents: number; afterSplitPnlCents: number; tradingDays: number } };
      splitRates: Array<{ effectiveFrom: string; splitBps: number; source: string }>;
      dailyPnl: Array<{ date: string; afterSplitCents: number }>;
    }>(page, 'get_account_detail', { accountId: accounts[0].id });
    expect(detail.account.summary.preSplitPnlCents).toBe(186525);
    expect(detail.account.summary.tradingDays).toBe(11);
    // After-split uses the new firm's 88% default (not the sample 90% value 167872).
    expect(detail.account.summary.afterSplitPnlCents).toBeLessThan(167872);
    expect(detail.account.summary.afterSplitPnlCents).toBeGreaterThan(160000);
    expect(detail.dailyPnl).toHaveLength(11);
    expect(detail.splitRates[0]).toMatchObject({ effectiveFrom: '2026-12-01', splitBps: 8800, source: 'firm_default' });

    /* ---------- 继续导入 dismisses the receipt and resets to a clean dropzone ---------- */
    await page.getByRole('button', { name: '继续导入' }).click();
    await expect(receipt).toHaveCount(0);
    await expect(cleanWs).toContainText('0 个文件');
    await expect(cleanWs.getByRole('button', { name: /选择或拖入 Tradovate CSV 文件/ })).toBeVisible();
    await expect(main.getByTestId('preview-file-Performance.csv')).toHaveCount(0);

    /* ---------- Duplicate-only re-upload: neutral 无新增记录, no 待办 wording ---------- */
    await uploadSampleCsv(page);
    await waitForPreview(page);
    const ws2 = main.getByTestId('import-workspace');
    const perfCard2 = main.getByTestId('preview-file-Performance.csv');
    const cashCard2 = main.getByTestId('preview-file-Cash History.csv');
    await expect(perfCard2).toContainText('已导入过');
    await expect(cashCard2).toContainText('已导入过');
    await expect(ws2).toContainText('无新增记录');
    await expect(ws2).toContainText('文件内容均已入账，不会重复记账');
    await expect(ws2).not.toContainText('暂不可提交');
    await expect(ws2).not.toContainText('待处理');
    await expect(ws2).not.toContainText('还需处理');
    await expect(page.getByRole('list', { name: '阻止提交的原因' })).toHaveCount(0);
    const commitDisabled = page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ });
    await expect(commitDisabled).toBeDisabled();
    await expect(main.getByTestId('preview-file-zero-new-Performance.csv')).toBeVisible();
    await expect(main.getByTestId('preview-file-zero-new-Cash History.csv')).toBeVisible();
    const ext2 = main.getByTestId('external-account-PAAPEX2514430000043');
    await expect(ext2).toContainText('已关联');
    await expect(ext2).toContainText('Atlas 50K');
    await expect(history).toContainText('已导入 1 次');

    /* ---------- Dashboard reflects the imported account ---------- */
    await navigateHash(page, '#/');
    await waitForSettled(page);
    const dash = page.locator('main');
    const watchRow = dash
      .locator('a[href^="#/accounts/"]')
      .filter({ hasText: /Atlas 50K/ })
      .first();
    await expect(watchRow).toContainText('Atlas Funding');
    await expect(watchRow).toContainText('88%');
    await expect(watchRow).toContainText('+$1,865.25');
    await expect(watchRow).toContainText('$51,865.25');
    await expect(dash.locator('section[aria-label="对账单：现金与交易业绩"]')).toContainText('+$1,865.25');

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('real blocker still blocks: unknown Cash Change Type shows 暂不可提交 / 还需处理 N 项 until mapped', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await waitForSettled(page);
    const main = page.locator('main');

    // Seed demo so the Cash History account maps to the existing alias (Apex 50K).
    await main.getByRole('button', { name: /载入示例数据/ }).first().click();
    await expect(main.getByTestId('cash-net')).toBeVisible();
    await waitForSettled(page);
    await dismissToasts(page);

    // Build a copy of Cash History.csv with one NEW row whose Cash Change Type is unknown
    // ("Promo Fee", +12.34 continuing the balance chain) so the only blocker is the mapping.
    const sample = readFileSync(path.join(SAMPLES, 'Cash History.csv'), 'utf8');
    expect(sample).toContain('Trade Paired');
    const promoRow =
      'PAAPEX2514430000043,999900000001,12/21/2026 10:15:00,2026-12-21,12.34,"51,877.59", Promo Fee,USD,';
    const modified = `${sample.replace(/\s+$/, '')}\n${promoRow}\n`;
    const tmpPath = path.join(process.cwd(), 'test-results', '_phase4-promo-cash-history.csv');
    const { mkdirSync, writeFileSync } = await import('node:fs');
    mkdirSync(path.dirname(tmpPath), { recursive: true });
    writeFileSync(tmpPath, modified, 'utf8');

    await navigateHash(page, '#/import');
    await waitForSettled(page);
    // Upload modified Cash History only (coverage alias exists, no Performance needed).
    await page.locator('input[type=file]').first().setInputFiles(tmpPath);
    await waitForPreview(page);
    const workspace = main.getByTestId('import-workspace');
    // Real blocker wording stays: 暂不可提交 · N 项待处理 / 还需处理 N 项 + blocking list.
    await expect(workspace).toContainText('暂不可提交 · 2 项待处理');
    await expect(workspace).toContainText('还需处理 2 项才能提交');
    const blockers = page.getByRole('list', { name: '阻止提交的原因' });
    await expect(blockers).toBeVisible();
    await expect(blockers).toContainText('请为未识别的资金类型「Promo Fee」指定归类');
    await expect(blockers).toContainText('没有可导入的新记录');
    const commitBtn = page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ });
    await expect(commitBtn).toBeDisabled();
    await expect(workspace).not.toContainText('无新增记录');
    await expect(workspace).not.toContainText('文件内容均已入账，不会重复记账');

    // Unknown type panel lists "Promo Fee" and requires a mapping.
    const unknown = page.getByTestId('unknown-cash-types-panel');
    await expect(unknown).toBeVisible();
    await expect(unknown).toContainText('Promo Fee');
    await expect(unknown).toContainText('1 项待映射');
    const mappingSelect = unknown.getByLabel('「Promo Fee」的归类');
    await expect(mappingSelect).toBeVisible();
    await expect(mappingSelect).toHaveValue('');

    // Map to another-fee → preview re-runs and the blocker clears.
    await selectByText(mappingSelect, '其他费用（计入盈亏）');
    await waitForPreview(page);
    await expect(unknown).toContainText('已全部映射');
    await expect(workspace).toContainText('可以提交导入');
    await expect(workspace).not.toContainText('暂不可提交');
    await expect(workspace).not.toContainText('还需处理');
    await expect(page.getByRole('list', { name: '阻止提交的原因' })).toHaveCount(0);
    await expect(commitBtn).toBeEnabled();

    const boot = await mockCall<{ counts: { accounts: number } }>(page, 'get_bootstrap');
    expect(boot.counts.accounts).toBe(1);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
