/**
 * Regression checks for the Phase 2 findings fixed in Phase 3 (mock profile):
 *  - F-01: toast is top-center below the top bar and never covers Sheet footer buttons (768).
 *  - F-04: accounts table fits at 1024 (all columns visible, no scroll), card fallback at 768;
 *          daily P&L table fits at 1024, card fallback at 768 with readable totals.
 *  - F-07: KPI sub-line "− 总成本 $…" stays on one line.
 *  - F-08: account-detail breadcrumb subtitle (ID) hidden below lg, visible at 1024+.
 *  - F-09: top-bar 记一笔 is tonal; one amber primary (记出金) on the cash page.
 * F-02/F-03 live in tests/shell.spec.ts; F-05/F-06 in tests/import.spec.ts.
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

async function seedDemo(page: Page): Promise<void> {
  await openApp(page, '#/');
  await resetMockState(page);
  await waitForSettled(page);
  await page.locator('main').getByRole('button', { name: /载入示例数据/ }).first().click();
  await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
  await waitForSettled(page);
  await dismissToasts(page);
}

async function docFitsViewport(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  );
}

test.describe('Phase 3 regression fixes (mock)', () => {
  test('F-01 at 768: toast is top-center below the top bar and never intercepts the Sheet footer', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 768, height: 1024 });
    await seedDemo(page);
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);

    // Trigger a toast via a status switch (cards fallback at 768 -> status trigger in card).
    const statusTrigger = page.getByRole('button', { name: '切换账号状态，当前为 Funded' }).first();
    await statusTrigger.click();
    await page.getByRole('menu', { name: '切换账号状态' }).getByRole('menuitemradio', { name: /^Live/ }).click();
    await expect(page.getByRole('button', { name: '切换账号状态，当前为 Live' }).first()).toBeVisible();

    const toast = page.locator('[aria-label="系统通知"] [role="status"]').filter({ hasText: '状态已切换为 Live' }).first();
    await expect(toast).toBeVisible();
    const toastContainer = page.locator('[aria-label="系统通知"]');
    const toastStyle = await toastContainer.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { position: cs.position, zIndex: cs.zIndex, top: cs.top };
    });
    expect(toastStyle).toEqual({ position: 'fixed', zIndex: '100', top: '68px' });

    const topbarBox = (await page.locator('header').first().boundingBox())!;
    const toastBox = (await toast.boundingBox())!;
    // Below the h-14 (56px) top bar, horizontally centered in the page.
    expect(toastBox.y).toBeGreaterThanOrEqual(topbarBox.y + topbarBox.height);
    expect(Math.abs(toastBox.x + toastBox.width / 2 - 768 / 2)).toBeLessThanOrEqual(4);

    // While the toast is still visible, open the 新建账号 sheet and check its footer button.
    await page.locator('main').getByRole('button', { name: '新建账号' }).first().click();
    const dlg = dialog(page, '新建账号');
    await expect(dlg).toBeVisible();
    await expect(toast).toBeVisible();
    const footerBtn = dlg.getByRole('button', { name: '创建账号' });
    const btnBox = (await footerBtn.boundingBox())!;
    const toastNow = (await toast.boundingBox())!;
    const overlaps =
      toastNow.x < btnBox.x + btnBox.width &&
      toastNow.x + toastNow.width > btnBox.x &&
      toastNow.y < btnBox.y + btnBox.height &&
      toastNow.y + toastNow.height > btnBox.y;
    expect(overlaps, 'toast must not overlap the sheet footer button').toBe(false);
    expect(toastNow.y + toastNow.height).toBeLessThanOrEqual(btnBox.y);

    // The footer button is actually clickable while the toast is visible (validation fires).
    await footerBtn.click();
    await expect(dlg.getByRole('alert').first()).toContainText('请填写账号名称');
    await expect(dlg).toBeVisible();
    // Even with validation errors, no toast overlaps the footer.
    const afterBox = (await footerBtn.boundingBox())!;
    expect(toastNow.y + toastNow.height).toBeLessThanOrEqual(afterBox.y);

    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('F-04 at 1024: accounts table and daily P&L table fit with every column visible (no clipped cells)', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1024, height: 768 });
    await seedDemo(page);
    const main = page.locator('main');

    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    const table = main.locator('table').first();
    await expect(table).toBeVisible();
    const tableFit = await table.evaluate((el) => {
      const wrap = el.parentElement as HTMLElement;
      return {
        tableW: el.scrollWidth,
        wrapW: wrap.clientWidth,
        fits: el.scrollWidth <= wrap.clientWidth + 1,
        right: Math.round(el.getBoundingClientRect().right),
      };
    });
    expect(tableFit.fits, `accounts table ${tableFit.tableW}px must fit ${tableFit.wrapW}px`).toBe(true);
    expect(tableFit.right).toBeLessThanOrEqual(1024 + 1);

    // Every header cell lies inside the viewport and has non-zero width.
    const headers = await table.evaluate((el) =>
      Array.from(el.querySelectorAll('thead th')).map((th) => {
        const r = th.getBoundingClientRect();
        return {
          text: (th.textContent ?? '').replace(/\s+/g, ' ').trim(),
          left: Math.round(r.left),
          right: Math.round(r.right),
          width: Math.round(r.width),
        };
      }),
    );
    // At 1024 the compact table shows the 7 core columns (规模/直接成本 columns are folded away on narrower desktops).
    expect(headers.length).toBeGreaterThanOrEqual(7);
    for (const h of headers) {
      expect(h.width, `header "${h.text}" should be visible`).toBeGreaterThan(0);
      expect(h.left, `header "${h.text}" left`).toBeGreaterThanOrEqual(0);
      expect(h.right, `header "${h.text}" right`).toBeLessThanOrEqual(1024 + 1);
    }
    const headerText = headers.map((h) => h.text).join(' | ');
    for (const label of [
      '账号 / 机构',
      '状态',
      '分成',
      '已落袋净收益',
      '分成前 → 分成后',
      'Tradovate 余额',
      '操作',
    ]) {
      expect(headerText).toContain(label);
    }
    const row = main.getByRole('row', { name: /Apex 50K/ });
    await expect(row).toContainText('+$1,865.25');
    await expect(row).toContainText('+$1,678.72');
    await expect(row).toContainText('$51,865.25');
    await expect(main.getByRole('button', { name: '复制账号 Apex 50K' })).toBeVisible();
    expect(await docFitsViewport(page)).toBe(true);

    /* ----- Daily P&L table at 1024 ----- */
    await main.getByRole('link', { name: 'Apex 50K' }).click();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await waitForSettled(page);
    const daily = panel(page, '每日收益明细');
    const dailyTable = daily.locator('table');
    await expect(dailyTable).toBeVisible();
    const dailyFit = await dailyTable.evaluate((el) => {
      const wrap = el.parentElement as HTMLElement;
      return {
        fits: el.scrollWidth <= wrap.clientWidth + 1,
        tableW: el.scrollWidth,
        wrapW: wrap.clientWidth,
        right: Math.round(el.getBoundingClientRect().right),
      };
    });
    expect(dailyFit.fits, `daily table ${dailyFit.tableW}px must fit ${dailyFit.wrapW}px`).toBe(true);
    expect(dailyFit.right).toBeLessThanOrEqual(1024 + 1);
    const dailyHeaders = await dailyTable.evaluate((el) =>
      Array.from(el.querySelectorAll('thead th')).map((th) => {
        const r = th.getBoundingClientRect();
        return { text: (th.textContent ?? '').replace(/\s+/g, ' ').trim(), right: Math.round(r.right), width: Math.round(r.width) };
      }),
    );
    for (const h of dailyHeaders) {
      expect(h.width, `daily header "${h.text}" visible`).toBeGreaterThan(0);
      expect(h.right, `daily header "${h.text}" right edge`).toBeLessThanOrEqual(1024 + 1);
    }
    const dailyHeaderText = dailyHeaders.map((h) => h.text).join(' | ');
    for (const label of ['日期', '分成前', '分成比例', '分成后', '平仓盈亏', '佣金', '调整', '手工', '来源']) {
      expect(dailyHeaderText).toContain(label);
    }
    // No clipped cell: every td right edge is inside the viewport.
    const clippedCells = await dailyTable.evaluate((el) => {
      const vw = window.innerWidth;
      return Array.from(el.querySelectorAll('tbody td'))
        .map((td) => td.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.right > vw + 1 || r.left < -1)).length;
    });
    expect(clippedCells, 'no daily table cell may lie outside the viewport at 1024').toBe(0);
    const rowDec02 = dailyTable.getByRole('row').filter({ hasText: '2026.12.02' });
    await expect(rowDec02).toContainText('+$533.02');
    await expect(rowDec02).toContainText('+$479.72');
    await expect(rowDec02).toContainText('−$14.48');
    const totalRow = dailyTable.getByRole('row').filter({ hasText: '合计' });
    await expect(totalRow).toContainText('+$1,865.25');
    await expect(totalRow).toContainText('+$1,678.72');
    await expect(totalRow).toContainText('−$510.55');
    await expect(totalRow).toContainText('逐日加总');
    expect(await docFitsViewport(page)).toBe(true);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('F-04 at 768: accounts list and daily P&L use stacked cards with all metrics readable', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 768, height: 1024 });
    await seedDemo(page);
    const main = page.locator('main');

    /* ----- Accounts cards ----- */
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    await expect(main.locator('table')).toHaveCount(0);
    const list = main.getByRole('list', { name: '账号列表' });
    await expect(list).toBeVisible();
    const card = list.locator('li').filter({ hasText: 'Apex 50K' });
    await expect(card).toContainText('Apex Trader Funding');
    await expect(card).toContainText('Funded 50K');
    await expect(card).toContainText('$50,000.00');
    await expect(card).toContainText('Funded');
    await expect(card).toContainText('已落袋净收益');
    await expect(card).toContainText('分成前 → 分成后');
    await expect(card).toContainText('+$1,865.25');
    await expect(card).toContainText('+$1,678.72');
    await expect(card).toContainText('90%');
    await expect(card).toContainText('Tradovate 余额 / 最近动态');
    await expect(card).toContainText('$51,865.25');
    await expect(card.getByRole('button', { name: '复制账号 Apex 50K' })).toBeVisible();
    // No cell/card content extends past the viewport.
    const cardClipped = await list.evaluate((el) => {
      const vw = window.innerWidth;
      return Array.from(el.querySelectorAll('*'))
        .map((n) => n.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.right > vw + 1 || r.left < -1)).length;
    });
    expect(cardClipped, 'no accounts card content may overflow the 768 viewport').toBe(0);
    expect(await docFitsViewport(page)).toBe(true);

    /* ----- Daily P&L cards on account detail ----- */
    await card.getByRole('link', { name: 'Apex 50K' }).click();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await waitForSettled(page);
    const daily = panel(page, '每日收益明细');
    await expect(daily).toBeVisible();
    // The cards fallback replaces the table at < 1024.
    await expect(daily.locator('table')).toHaveCount(0);
    await expect
      .poll(async () => daily.locator('ul > li').count(), { timeout: 5000 })
      .toBe(11);
    const firstCard = daily.locator('ul > li').filter({ hasText: '2026.12.02' });
    await expect(firstCard).toContainText('+$479.72');
    await expect(firstCard).toContainText('分成后');
    await expect(firstCard).toContainText('分成前 +$533.02');
    await expect(firstCard).toContainText('90%');
    await expect(firstCard).toContainText('+$547.50');
    await expect(firstCard).toContainText('−$14.48');
    await expect(firstCard).toContainText('$0.00');
    const totals = daily.locator('div.border-t').filter({ hasText: '合计 · 11 天' }).last();
    await expect(totals).toContainText('分成前 +$1,865.25');
    await expect(totals).toContainText('+$1,678.72');
    await expect(totals).toContainText('平仓盈亏合计');
    await expect(totals).toContainText('+$2,583.50');
    await expect(totals).toContainText('佣金合计');
    await expect(totals).toContainText('−$207.70');
    await expect(totals).toContainText('调整合计');
    await expect(totals).toContainText('−$510.55');
    const dailyClipped = await daily.evaluate((el) => {
      const vw = window.innerWidth;
      return Array.from(el.querySelectorAll('*'))
        .map((n) => n.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.right > vw + 1 || r.left < -1)).length;
    });
    expect(dailyClipped, 'no daily P&L card content may overflow the 768 viewport').toBe(0);
    expect(await docFitsViewport(page)).toBe(true);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('F-07/F-08/F-09: KPI sub-line grouped, breadcrumb subtitle responsive, one amber primary', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await seedDemo(page);
    const main = page.locator('main');

    // Add demo costs (125 + 49 = 174) so the KPI shows 总成本 $174.00.
    const accounts = await mockCall<Array<{ id: string }>>(page, 'list_accounts');
    const accId = accounts[0].id;
    await mockCall(page, 'save_cost', { accountId: accId, category: 'reset', amountCents: 12500, incurredOn: '2026-12-05', note: '重置费用' });
    await mockCall(page, 'save_cost', { accountId: accId, category: 'data', amountCents: 4900, incurredOn: '2026-12-08', note: '数据费' });
    await mockCall(page, 'save_payout', {
      accountId: accId,
      requestedOn: '2026-12-14',
      status: 'paid',
      paidOn: '2026-12-18',
      grossCents: 100000,
      netCents: 90000,
      note: '首次出金',
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSettled(page);

    /* ----- F-09: top-bar 记一笔 is tonal; the cash page has one amber primary ----- */
    const topAdd = page.locator('header').first().getByRole('button', { name: '记一笔' });
    const topAddIsPrimary = await topAdd.evaluate((el) => el.classList.contains('bg-accent'));
    const topAddIsTonal = await topAdd.evaluate((el) => el.classList.contains('bg-accent-soft'));
    expect(topAddIsPrimary, 'top-bar 记一笔 must not be the amber primary').toBe(false);
    expect(topAddIsTonal, 'top-bar 记一笔 uses the tonal variant').toBe(true);

    await navigateHash(page, '#/cash');
    await waitForSettled(page);
    const payBtn = main.getByRole('button', { name: '记出金' }).first();
    await expect(payBtn).toBeVisible();
    expect(await payBtn.evaluate((el) => el.classList.contains('bg-accent'))).toBe(true);
    const primaryCount = await main
      .locator('button.bg-accent, a.bg-accent')
      .evaluateAll((els) => els.filter((el) => (el as HTMLElement).offsetParent !== null).length);
    expect(primaryCount, 'exactly one amber primary action in the cash page content').toBe(1);
    // 记成本 is secondary (not amber primary).
    const costBtn = main.getByRole('button', { name: '记成本' }).first();
    expect(await costBtn.evaluate((el) => el.classList.contains('bg-accent'))).toBe(false);

    /* ----- F-07 + F-08 at 1440 ----- */
    await main.getByTestId('cash-ledger-table').waitFor({ state: 'visible' }).catch(() => undefined);
    await navigateHash(page, '#/');
    await waitForSettled(page);
    await main.locator('a[href^="#/accounts/"]').filter({ hasText: /Apex 50K/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await waitForSettled(page);

    // F-07 (Phase 4 condensed KPI): the "− 总成本 $174.00" line is grouped on one line inside
    // the 分成后净收益（扣成本） card (now a div.whitespace-nowrap).
    const kpi = main.locator('section[aria-label="账号关键指标"]');
    await expect(kpi).toContainText(/分成后净收益（扣成本）\s*\+?\$1,504\.72/);
    await expect(kpi).toContainText('到账出金 $900.00');
    await expect(kpi).toContainText('− 总成本 $174.00');
    await expect(kpi).toContainText(/=\s*已落袋\s*\+\$726\.00/);
    // Phase 5: ROI replaces the old payback progress block (726 / 174 = +417.2%).
    await expect(kpi.getByTestId('roi-value')).toHaveText('+417.2%');
    await expect(kpi.getByTestId('roi-value')).toHaveClass(/text-profit/);
    await expect(kpi).toContainText('净收益 +$726.00 ÷ 成本 $174.00');
    await expect(kpi).not.toContainText('回本');
    await expect(kpi).toContainText('到账出金（含在途）');
    await expect(kpi).toContainText('分成前 → 分成后交易净收益');
    await expect(kpi).toContainText('交易天数');
    await expect(kpi).toContainText('Tradovate 余额');
    const costLines = await kpi.evaluate((root) => {
      const matches = Array.from(root.querySelectorAll<HTMLElement>('.whitespace-nowrap')).filter(
        (el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim() === '− 总成本 $174.00',
      );
      return matches.map((el) => ({
        height: Math.round(el.getBoundingClientRect().height),
        rects: el.getClientRects().length,
        parentText: (el.parentElement?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      }));
    });
    expect(costLines.length).toBeGreaterThanOrEqual(1);
    for (const line of costLines) {
      expect(line.height, 'cost line should render on a single line').toBeLessThanOrEqual(24);
      expect(line.rects, 'cost line must not wrap').toBe(1);
    }
    // The 分成后净收益 card sub-text keeps "分成后交易净收益 …" and "− 总成本 $174.00" as two deliberate lines.
    const afterCardLine = costLines.find((l) => l.parentText.includes('分成后交易净收益'));
    expect(afterCardLine, 'the 分成后净收益 KPI must contain the grouped cost line').toBeTruthy();
    expect(afterCardLine?.parentText).toMatch(
      /分成后交易净收益\s*\+\$1,678\.72\s*−\s*总成本\s*\$174\.00/,
    );

    // F-08 at 1440: breadcrumb subtitle (ID · …) is visible at lg+.
    const crumb = page.locator('header').first().locator('nav[aria-label="当前位置"]');
    await expect(crumb).toContainText('账号详情');
    await expect(crumb).toContainText('ID · acc_');
    expect((await crumb.innerText()).replace(/\s+/g, ' ')).toMatch(/账号详情\s*ID · acc_/);

    // F-08 at 1024: subtitle still visible (lg breakpoint = 1024).
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(350);
    await expect(crumb).toContainText('ID · acc_');

    // F-08 at 768: subtitle hidden — title-only breadcrumb, no truncated ID fragment.
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(400);
    const crumb768 = (await crumb.innerText()).replace(/\s+/g, ' ').trim();
    expect(crumb768).toContain('账号详情');
    expect(crumb768).not.toContain('ID ·');
    expect(crumb768).not.toContain('acc_');
    expect(crumb768).toBe('账号 账号详情');
    expect(await docFitsViewport(page)).toBe(true);

    // Phase 4 condensed KPI: the detail tabs are visible within the first 768×1024 screen (no scroll).
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    const tabBox = await page.getByRole('tab', { name: /收益明细/ }).boundingBox();
    expect(tabBox, 'detail tabs should be rendered').toBeTruthy();
    expect(tabBox!.y).toBeGreaterThan(0);
    expect(tabBox!.y + tabBox!.height, 'detail tabs must sit inside the first 768×1024 screen').toBeLessThanOrEqual(1024);
    const kpiBox = await kpi.boundingBox();
    expect(kpiBox!.y + kpiBox!.height).toBeLessThanOrEqual(tabBox!.y + tabBox!.height);
    // No page-level horizontal overflow at 768 after the KPI condensing.
    expect(await docFitsViewport(page)).toBe(true);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
