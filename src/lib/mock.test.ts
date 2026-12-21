import { beforeEach, describe, expect, it } from 'vitest';
import { mockDispatch, resetMockState } from './mock';
import type { AccountDetail, AccountSummary, DashboardResponse, ImportGroup, ImportPreviewResponse, SeedDemoResponse } from './types';

describe('mock API sample accounting', () => {
  beforeEach(() => resetMockState());

  it('seeds demo and matches the sample numbers', async () => {
    const seed = (await mockDispatch('seed_demo', {})) as SeedDemoResponse;
    expect(seed.seeded).toBe(true);
    const dash = (await mockDispatch('get_dashboard', {})) as DashboardResponse;
    expect(dash.summary.preSplitPnlCents).toBe(186525);
    expect(dash.summary.afterSplitPnlCents).toBe(167872);
    expect(dash.summary.grossTradePnlCents).toBe(258350);
    expect(dash.summary.commissionCents).toBe(-20770);
    expect(dash.summary.adjustmentCents).toBe(-51055);
    expect(dash.summary.tradingDays).toBe(11);
    expect(dash.summary.profitableDays).toBe(7);
    expect(dash.summary.lossDays).toBe(4);
    const accounts = (await mockDispatch('list_accounts', {})) as AccountSummary[];
    expect(accounts).toHaveLength(1);
    expect(accounts[0].latestBalanceCents).toBe(5186525);
    expect(accounts[0].tradeCount).toBe(146);
    expect(accounts[0].winTradeCount).toBe(106);
    const imported = (await mockDispatch('list_imports', {})) as ImportGroup[];
    expect(imported).toHaveLength(1);
    expect(imported[0].files.map((f) => f.newCount).sort((a, b) => a - b)).toEqual([146, 418]);
    const detail = (await mockDispatch('get_account_detail', { accountId: accounts[0].id })) as AccountDetail;
    // 145 trades match Trade Paired rows; the single $0.00 trade has no ledger row.
    expect(detail.trades.filter((t) => t.matchedLedger)).toHaveLength(145);
    const zeroTrade = detail.trades.find((t) => t.pnlCents === 0);
    expect(zeroTrade?.matchedLedger).toBe(false);
    expect(zeroTrade?.exitAt.startsWith('2026-12-04')).toBe(true);
  });

  it('fresh double-file preview and commit do not double count P&L', async () => {
    const firm = (await mockDispatch('save_firm', { name: 'Apex', defaultSplitBps: 9000 })) as { id: string };
    const perf = (await import('../../samples/Performance.csv?raw')).default;
    const cash = (await import('../../samples/Cash History.csv?raw')).default;
    const req = {
      files: [
        { fileName: 'Performance.csv', content: perf },
        { fileName: 'Cash History.csv', content: cash },
      ],
      resolutions: {
        PAAPEX2514430000043: { mode: 'create', firmId: firm.id, name: 'Apex 50K', sizeCents: 5000000 },
      },
    };
    const preview = (await mockDispatch('preview_import', req)) as ImportPreviewResponse;
    expect(preview.canCommit).toBe(true);
    expect(preview.totals.newCashEvents).toBe(418);
    expect(preview.totals.newTrades).toBe(146);
    expect(preview.totals.grossTradePnlCents).toBe(258350);
    expect(preview.totals.commissionCents).toBe(-20770);
    expect(preview.totals.adjustmentCents).toBe(-51055);
    expect(preview.totals.netPnlCents).toBe(186525);
    // Per-file summaries stay raw.
    expect(preview.files.find((f) => f.reportType === 'performance')?.summary.netPnlCents).toBe(258350);
    expect(preview.files.find((f) => f.reportType === 'cash_history')?.summary.netPnlCents).toBe(186525);
    // matching must be file-order independent (Performance listed first still matches 145 + 1 zero)
    const perfPreview = preview.files.find((f) => f.reportType === 'performance');
    expect(perfPreview?.summary.matchedTrades).toBe(145);
    expect(perfPreview?.summary.unmatchedTrades).toBe(1);
    expect(perfPreview?.summary.zeroPnlTrades).toBe(1);

    const commit = (await mockDispatch('commit_import', req)) as {
      groupId: string;
      netPnlCents: number;
      accountsCreated: unknown[];
    };
    expect(commit.netPnlCents).toBe(186525);
    expect(commit.accountsCreated).toHaveLength(1);
    const dash = (await mockDispatch('get_dashboard', {})) as DashboardResponse;
    expect(dash.summary.preSplitPnlCents).toBe(186525);
    expect(dash.summary.afterSplitPnlCents).toBe(167872);
    const importActivity = dash.recentActivity.find((a) => a.kind === 'import');
    expect(importActivity?.amountCents).toBe(186525);
    expect(importActivity?.title).toBe('导入 Tradovate 报表');

    // Rolled-back groups keep an activity entry but carry no P&L amount (backend parity).
    const rollback = (await mockDispatch('rollback_import', { groupId: commit.groupId })) as {
      removedCashEvents: number;
      removedTrades: number;
    };
    expect(rollback.removedCashEvents).toBe(418);
    expect(rollback.removedTrades).toBe(146);
    const afterRollback = (await mockDispatch('get_dashboard', {})) as DashboardResponse;
    const rolled = afterRollback.recentActivity.find((a) => a.kind === 'import');
    expect(rolled?.title).toBe('已回滚导入');
    expect(rolled?.amountCents).toBeNull();
    expect(afterRollback.summary.preSplitPnlCents).toBe(0);
    expect(afterRollback.summary.tradingDays).toBe(0);
  });

  it('re-importing the same samples adds nothing', async () => {
    await mockDispatch('seed_demo', {});
    const preview = (await mockDispatch('preview_import', {
      files: [
        { fileName: 'Performance.csv', content: (await import('../../samples/Performance.csv?raw')).default },
        { fileName: 'Cash History.csv', content: (await import('../../samples/Cash History.csv?raw')).default },
      ],
    })) as ImportPreviewResponse;
    expect(preview.files.every((f) => f.newCount === 0 && f.alreadyImported)).toBe(true);
    expect(preview.canCommit).toBe(false);
    expect(preview.blockingReasons.length).toBeGreaterThan(0);
  });

  it('manual pnl, payout, costs, split history and status switching update metrics', async () => {
    await mockDispatch('seed_demo', {});
    const accounts = (await mockDispatch('list_accounts', {})) as AccountSummary[];
    const acc = accounts[0];

    await mockDispatch('set_account_status', { accountId: acc.id, status: 'live' });
    await mockDispatch('save_cost', {
      accountId: acc.id,
      category: 'purchase',
      amountCents: 32000,
      incurredOn: '2026-12-01',
      note: '挑战费用',
    });
    const pending = await mockDispatch('save_payout', {
      accountId: acc.id,
      requestedOn: '2026-12-20',
      grossCents: 100000,
      status: 'pending',
    });
    expect((pending as { expectedNetCents: number }).expectedNetCents).toBe(90000);
    const paid = await mockDispatch('save_payout', {
      accountId: acc.id,
      requestedOn: '2026-12-10',
      paidOn: '2026-12-11',
      grossCents: 50000,
      netCents: 44500,
      status: 'paid',
    });
    expect((paid as { actualRatioBps: number }).actualRatioBps).toBe(8900);
    await mockDispatch('save_manual_pnl', { accountId: acc.id, tradeDate: '2026-12-22', amountCents: -10000, note: '手工' });
    await mockDispatch('set_account_split', { accountId: acc.id, effectiveFrom: '2026-12-22', splitBps: 8000 });

    const detail = (await mockDispatch('get_account_detail', { accountId: acc.id })) as AccountDetail;
    expect(detail.account.status).toBe('live');
    expect(detail.account.currentSplitBps).toBe(8000);
    expect(detail.account.summary.totalCostsCents).toBe(32000);
    expect(detail.account.summary.paidOutCents).toBe(44500);
    expect(detail.account.summary.pendingOutCents).toBe(100000);
    expect(detail.account.summary.cashNetCents).toBe(12500);
    // 12/22 manual -10000 at 80% => -8000 after split
    const dec22 = detail.dailyPnl.find((d) => d.date === '2026-12-22');
    expect(dec22?.preSplitCents).toBe(-10000);
    expect(dec22?.afterSplitCents).toBe(-8000);
    expect(dec22?.effectiveSplitBps).toBe(8000);
    // existing 12-21 day still uses 90%
    const dec21 = detail.dailyPnl.find((d) => d.date === '2026-12-21');
    expect(dec21?.effectiveSplitBps).toBe(9000);
    expect(detail.account.summary.afterSplitPnlCents).toBe(167872 - 8000);
  });
});
