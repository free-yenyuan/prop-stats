#!/usr/bin/env node
/**
 * PropStats QA screenshot harness (qa-release track).
 *
 * Usage (dev server MUST already be running in mock mode, default port 5173):
 *   npm run dev -- --host 127.0.0.1
 *   node scripts/qa/screenshots.mjs
 *
 * Route captures (every width 1440x900 / 1024x768 / 768x1024), seeded demo data:
 *   screenshots/<width>/dashboard.png       (#/)
 *   screenshots/<width>/accounts.png        (#/accounts)
 *   screenshots/<width>/account-detail.png  (#/accounts/:id)
 *   screenshots/<width>/cash.png            (#/cash)
 *   screenshots/<width>/import.png          (#/import)
 *   screenshots/<width>/settings.png        (#/settings)
 *
 * Extra UI states (mock mode, every width):
 *   cash-sheet-cost.png, cash-sheet-payout.png, cash-sheet-payout-paid.png,
 *   account-detail-split.png, account-detail-cash.png, account-detail-more.png,
 *   copy-account-sheet.png, command-palette.png, accounts-status-menu.png,
 *   settings-sync-sheet.png, settings-currency.png (auto FX 6.7084), dashboard-cny.png,
 *   import-preview.png, import-receipt.png, import-duplicates.png
 *   + 1440 FX states: settings-fx-manual.png, dashboard-cny-manual.png, settings-fx-error.png
 *   + 1440/import-rules-expanded.png, 1440/import-new-firm-sheet.png,
 *   + 1440 ROI states: dashboard-roi-none.png, dashboard-multi-firm-roi.png (+300.0%)
 *   + Phase 6 folding states (1440/1024/768): dashboard-fold-idle.png (83d folded 77),
 *     dashboard-fold-idle-cny.png, dashboard-fold-idle-full.png (完整时间轴),
 *     dashboard-fold-flat.png (全持平 compact state), dashboard-fold-multi.png (3 bands)
 *   + 768/toast-sheet.png (F-01: top-center toast while the 新建账号 sheet is open)
 * Notes: accounts.png at 768 shows the card fallback; account-detail.png at 768 shows the
 * daily P&L card fallback; settings-currency.png & dashboard-cny.png are captured in CNY
 * with a route-stubbed auto FX fetch (1 USD = 6.7084 CNY); import-new-firm-sheet.png is
 * captured from a fresh mock state through the real in-page 新建机构 flow; import-duplicates.png
 * shows the neutral 无新增记录 state. Start the dev server with VITE_FX_AUTO=0 for the
 * deterministic default-then-fetch flow.
 *
 * After seeding the demo through the real UI (click 载入示例数据) and extracting the
 * account id, the script adds a cost + paid payout + pending payout through the dev mock
 * module (mockDispatch) so populated cash/dashboard states are captured. Import preview
 * shots use a fresh mock state + firm "Helios Capital" and the real file input.
 *
 * Output: screenshots/report.json with per-capture metrics (h1 / placeholder / error
 * boundary / layout overflow offenders / text length), console errors, page errors.
 *
 * Env:
 *   QA_BASE_URL  default http://127.0.0.1:5173
 *   QA_API_MODE  mock (default) | http   (http: base route captures only, UI seeding required)
 *   QA_OUT_DIR   default ./screenshots
 *
 * Uses the installed Google Chrome (`channel: 'chrome'`), headless.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';

const BASE_URL = (process.env.QA_BASE_URL ?? 'http://127.0.0.1:5173').replace(/\/+$/, '');
const API_MODE =
  process.env.QA_API_MODE === 'http' || process.env.PW_API_MODE === 'http' ? 'http' : 'mock';
const IS_HTTP = API_MODE === 'http';
const OUT_DIR = path.resolve(process.cwd(), process.env.QA_OUT_DIR ?? 'screenshots');
const SAMPLES_DIR = path.resolve(process.cwd(), 'samples');
const SAMPLE_FILES = [path.join(SAMPLES_DIR, 'Performance.csv'), path.join(SAMPLES_DIR, 'Cash History.csv')];

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
];

const BASE_ROUTES = [
  { path: '/', name: 'dashboard', label: '总览' },
  { path: '/accounts', name: 'accounts', label: '账号' },
  { path: '/cash', name: 'cash', label: '资金流水' },
  { path: '/import', name: 'import', label: '导入记录' },
  { path: '/settings', name: 'settings', label: '设置' },
];

/** @param {string} msg */
function log(msg) {
  process.stdout.write(`[qa:screenshots] ${msg}\n`);
}

/** @param {import('playwright').Page} page */
async function waitForApp(page) {
  await page.locator('#root').waitFor({ state: 'attached' });
  await page.locator('header').first().waitFor({ state: 'visible' });
  await page.locator('main').first().waitFor({ state: 'visible' });
  await page.waitForFunction(() => {
    const root = document.getElementById('root');
    const main = document.querySelector('main');
    return !!root && root.childElementCount > 0 && !!main && !!main.firstElementChild;
  });
  await page.evaluate(async () => {
    try {
      await document.fonts?.ready;
    } catch {
      /* ignore */
    }
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))),
    );
  });
}

/** @param {import('playwright').Page} page */
async function waitForSettled(page, settleMs = 320) {
  await waitForApp(page);
  await page
    .waitForFunction(() => {
      const main = document.querySelector('main');
      if (!main) return true;
      if (main.querySelector('[aria-busy="true"], [data-loading="true"]')) return false;
      return (
        Array.from(main.querySelectorAll('.skeleton-shimmer')).filter(
          (el) => /** @type {HTMLElement} */ (el).offsetParent !== null,
        ).length === 0
      );
    })
    .catch(() => undefined);
  if (settleMs > 0) await page.waitForTimeout(settleMs);
}

/** @param {import('playwright').Page} page */
async function getAccounts(page) {
  return page.evaluate(async () => {
    const w = /** @type {any} */ (window);
    try {
      const dump = w.__propstatsMock?.dump?.();
      if (dump && Array.isArray(dump.accounts) && dump.accounts.length > 0) {
        return dump.accounts.map((a) => ({ id: a.id, name: a.name }));
      }
    } catch {
      /* fall through */
    }
    try {
      const mock = await import('/src/lib/mock.ts');
      const list = await mock.mockDispatch('list_accounts', {});
      return (list ?? []).map((a) => ({ id: a.id, name: a.name }));
    } catch {
      return [];
    }
  });
}

/** Close any visible toasts so they never cover sheet footers in captures. */
async function dismissToasts(page) {
  const close = page.getByRole('button', { name: '关闭通知' });
  for (let i = 0; i < 8; i += 1) {
    if ((await close.count()) === 0) return;
    await close.first().click({ timeout: 600 }).catch(() => undefined);
    await page.waitForTimeout(60);
  }
}

/** Select an option in a native `<select>` by a substring of its visible label. */
async function selectByText(page, label, text) {
  const select = page.getByLabel(label).first();
  const value = await select.evaluate((el, needle) => {
    const options = Array.from(/** @type {HTMLSelectElement} */ (el).options);
    const match = options.find((o) => (o.textContent ?? '').includes(needle) && !o.disabled);
    return match ? match.value : null;
  }, text);
  if (value === null) throw new Error(`selectByText: no option containing "${text}" in ${label}`);
  await select.selectOption(value);
}

/** @param {import('playwright').Page} page */
async function resetMock(page) {
  await page.goto(`${BASE_URL}/#/`, { waitUntil: 'domcontentloaded' });
  await waitForApp(page);
  const reset = await page.evaluate(() => {
    const w = /** @type {any} */ (window);
    if (w.__propstatsMock && typeof w.__propstatsMock.reset === 'function') {
      w.__propstatsMock.reset();
      return true;
    }
    try {
      localStorage.removeItem('propstats.mock.v1');
      return true;
    } catch {
      return false;
    }
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForApp(page);
  return reset;
}

/**
 * Seed the built-in demo through the real UI flow (onboarding button 载入示例数据),
 * falling back to the Vite-served mock module in mock mode only.
 * @param {import('playwright').Page} page
 */
async function seedDemo(page) {
  await page.goto(`${BASE_URL}/#/`, { waitUntil: 'domcontentloaded' });
  await waitForApp(page);
  await resetMock(page);

  const seedBtn = page.getByRole('button', { name: /载入示例数据/ }).first();
  if (await seedBtn.isVisible().catch(() => false)) {
    await seedBtn.click();
    await page.getByTestId('cash-net').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => undefined);
    await waitForSettled(page);
    const accounts = await getAccounts(page);
    if (accounts.length > 0) return { via: 'ui', accounts };
    log('clicked 载入示例数据 but no accounts were found yet — trying mock fallback');
  }

  if (IS_HTTP) {
    throw new Error('No visible 载入示例数据 button in onboarding; UI seeding is required in http mode.');
  }
  const res = await page.evaluate(async () => {
    try {
      const mock = await import('/src/lib/mock.ts');
      const result = await mock.mockDispatch('seed_demo', {});
      return { ok: true, seeded: result?.seeded !== false };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
  if (!res.ok) throw new Error(`mock seed_demo failed: ${res.error}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForApp(page);
  const accounts = await getAccounts(page);
  if (accounts.length === 0) throw new Error('seed_demo completed but no accounts exist');
  return { via: 'mock', accounts, seeded: res.seeded };
}

/**
 * Add realistic ledger activity to the seeded demo account through the dev mock module,
 * so cash/dashboard/account-detail captures show populated states. Mock mode only.
 * @param {import('playwright').Page} page
 * @param {string} accountId
 */
async function addDemoLedgerActivity(page, accountId) {
  const res = await page.evaluate(async (accId) => {
    try {
      const mock = await import('/src/lib/mock.ts');
      await mock.mockDispatch('save_cost', {
        accountId: accId,
        category: 'reset',
        amountCents: 12500,
        incurredOn: '2026-12-05',
        note: '重置费用',
      });
      await mock.mockDispatch('save_cost', {
        accountId: accId,
        category: 'data',
        amountCents: 4900,
        incurredOn: '2026-12-08',
        note: '12 月数据费',
      });
      await mock.mockDispatch('save_payout', {
        accountId: accId,
        requestedOn: '2026-12-14',
        status: 'paid',
        paidOn: '2026-12-18',
        grossCents: 100000,
        netCents: 90000,
        note: '首次出金',
      });
      await mock.mockDispatch('save_payout', {
        accountId: accId,
        requestedOn: '2026-12-20',
        status: 'pending',
        grossCents: 50000,
        note: '第二次出金申请',
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }, accountId);
  if (!res.ok) {
    log(`WARNING could not add demo ledger activity: ${res.error}`);
    return false;
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForApp(page);
  return true;
}

/** Layout metrics + non-scroller overflow detection (clipped content). */
async function collectMetrics(page) {
  return page.evaluate(() => {
    const main = document.querySelector('main');
    const header = document.querySelector('header');
    const h1 = main?.querySelector('h1');
    const text = (main?.innerText ?? '').trim();
    const vw = window.innerWidth;
    const offenders = [];

    const isClippedByAncestor = (el) => {
      let p = el.parentElement;
      while (p && p !== document.body && p !== document.documentElement) {
        const r = p.getBoundingClientRect();
        const cs = getComputedStyle(p);
        const clipsX =
          cs.overflowX === 'hidden' ||
          cs.overflowX === 'clip' ||
          cs.overflowX === 'auto' ||
          cs.overflowX === 'scroll';
        if (clipsX && r.left >= -1 && r.right <= vw + 1) return true;
        p = p.parentElement;
      }
      return false;
    };

    const candidates = document.querySelectorAll(
      'main *, header *, aside *, [role="dialog"] *, [role="menu"] *',
    );
    for (const el of candidates) {
      if (!(el instanceof HTMLElement)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right <= vw + 1 && r.left >= -1) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') continue;
      if (cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clipPath === 'inset(50%)') continue;
      if (el.classList.contains('sr-only')) continue;
      if (isClippedByAncestor(el)) continue;
      const cls = typeof el.className === 'string' ? el.className.split(/\s+/).slice(0, 2).join('.') : '';
      offenders.push(
        `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}> left=${Math.round(r.left)} right=${Math.round(r.right)} vw=${vw} text="${(el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 28)}"`,
      );
      if (offenders.length >= 8) break;
    }

    const dialog = document.querySelector('[role="dialog"]');
    return {
      hash: window.location.hash,
      documentTitle: document.title,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      overflowOffenders: offenders,
      dialogOpen: !!dialog,
      mainTextLength: text.length,
      h1: h1 ? (h1.textContent ?? '').trim() : '',
      placeholder: (main?.querySelector('[data-placeholder]')?.textContent ?? '').trim() || null,
      errorBoundary: (main?.innerText ?? '').includes('页面渲染出现异常'),
      headerText: (header?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 120),
    };
  });
}

async function main() {
  try {
    const res = await fetch(BASE_URL, { method: 'GET' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (err) {
    throw new Error(
      `Dev server is not reachable at ${BASE_URL} (${err instanceof Error ? err.message : err}).\n` +
        'Start it first:  npm run dev -- --host 127.0.0.1',
    );
  }

  await mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  /** @type {string} */
  let phase = 'init';
  const consoleErrors = [];
  const benignConsole = [];
  const pageErrors = [];
  page.on('pageerror', (err) => {
    pageErrors.push({ phase, message: `${err.name}: ${err.message}` });
  });
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/Download the React DevTools/i.test(text)) return;
    const loc = msg.location();
    const entry = { phase, message: loc.url ? `${text} (${loc.url}:${loc.lineNumber})` : text };
    // Chromium logs a generic 404 for the missing /favicon.ico (app shell has no
    // icon yet). Report it as benign noise instead of failing the capture run.
    if (/\/favicon\.ico(\?|$)/.test(loc.url ?? '')) {
      benignConsole.push(entry);
      return;
    }
    consoleErrors.push(entry);
  });

  const captures = [];
  const failed = [];
  const skipped = [];
  let currentViewport = VIEWPORTS[0];

  /**
   * @param {string} name
   * @param {{ fullPage?: boolean }} [opts]
   */
  async function snap(name, opts = {}) {
    phase = `${currentViewport.width} ${name}`;
    try {
      await waitForSettled(page, 300);
      if (!opts.keepToasts) await dismissToasts(page);
      // Return to the top so full-page captures don't paint sticky bars mid-page.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(160);
      const metrics = await collectMetrics(page);
      const dir = path.join(OUT_DIR, String(currentViewport.width));
      await mkdir(dir, { recursive: true });
      const file = path.join(dir, `${name}.png`);
      await page.screenshot({ path: file, fullPage: opts.fullPage !== false });
      const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
      captures.push({
        width: currentViewport.width,
        height: currentViewport.height,
        name,
        file: rel,
        ...metrics,
      });
      const stateLabel = metrics.errorBoundary
        ? 'ERROR-BOUNDARY'
        : metrics.placeholder
          ? `placeholder(${metrics.placeholder})`
          : metrics.dialogOpen
            ? 'dialog'
            : metrics.h1
              ? `h1(${metrics.h1})`
              : 'content';
      const flags = [];
      if (metrics.overflowX) flags.push('OVERFLOW-X');
      if (metrics.overflowOffenders.length > 0) flags.push(`CLIPPED:${metrics.overflowOffenders.length}`);
      log(
        `${String(currentViewport.width).padEnd(4)} ${name.padEnd(22)} -> ${rel}  [${stateLabel}${flags.length ? ', ' + flags.join(', ') : ''}]`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failed.push({ width: currentViewport.width, name, error: message });
      log(`FAILED ${currentViewport.width} ${name}: ${message}`);
    }
  }

  /** @param {string} hash */
  async function go(hash) {
    await page.goto(`${BASE_URL}/#${hash}`, { waitUntil: 'domcontentloaded' });
    await waitForApp(page);
  }

  async function closeDialogWithEscape() {
    if ((await page.getByRole('dialog').count()) > 0) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }
    if ((await page.getByRole('dialog').count()) > 0) {
      const closeBtn = page.getByRole('dialog').getByRole('button', { name: /关闭/ }).first();
      if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click().catch(() => undefined);
      await page.waitForTimeout(250);
    }
  }

  let seedInfo;
  let accountId = null;
  try {
    phase = 'seed';
    seedInfo = await seedDemo(page);
    log(`seeded via ${seedInfo.via} (${seedInfo.accounts.length} account${seedInfo.accounts.length === 1 ? '' : 's'})`);
    accountId = seedInfo.accounts[0]?.id ?? null;
    if (!accountId) {
      const href = await page
        .locator('a[href*="#/accounts/"]')
        .first()
        .getAttribute('href', { timeout: 1500 })
        .catch(() => null);
      if (href) accountId = decodeURIComponent((href.split('#/accounts/')[1] ?? '').split(/[?#]/)[0]);
    }
  } catch (err) {
    await browser.close();
    throw err;
  }

  /* ------------------------------------------------------------------ */
  /* Phase A: seeded routes (demo + extra mock ledger activity)          */
  /* ------------------------------------------------------------------ */
  if (!IS_HTTP && accountId) {
    phase = 'seed-activity';
    const added = await addDemoLedgerActivity(page, accountId);
    if (added) log('added demo cost/payout activity via mockDispatch for populated captures');
  }

  const routes = [];
  for (const r of BASE_ROUTES) {
    routes.push(r);
    if (r.name === 'accounts') {
      if (accountId) {
        routes.push({ path: `/accounts/${encodeURIComponent(accountId)}`, name: 'account-detail', label: '账号详情' });
      } else {
        skipped.push('account-detail: no account id found');
        log('WARNING: no account id found — skipping /accounts/:id screenshots');
      }
    }
  }

  for (const viewport of VIEWPORTS) {
    currentViewport = viewport;
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    // Reset to dashboard so route transitions happen inside the SPA.
    await go('/');
    for (const route of routes) {
      await go(route.path);
      await snap(route.name);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Phase B: key sheets / overlays / tabs (every width)                 */
  /* ------------------------------------------------------------------ */
  if (!IS_HTTP && accountId) {
    for (const viewport of VIEWPORTS) {
      currentViewport = viewport;
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      // 记成本 sheet via quick action (#/cash?new=cost)
      await go('/cash?new=cost');
      await page.getByRole('dialog', { name: '记成本' }).waitFor({ state: 'visible', timeout: 8000 }).catch(() => undefined);
      if (await page.getByRole('dialog', { name: '记成本' }).isVisible().catch(() => false)) {
        await snap('cash-sheet-cost', { fullPage: false });
      } else {
        skipped.push(`${viewport.width} cash-sheet-cost: sheet did not open`);
      }
      await closeDialogWithEscape();

      // 记出金 sheet via quick action (#/cash?new=payout)
      await go('/cash?new=payout');
      await page.getByRole('dialog', { name: '记出金' }).waitFor({ state: 'visible', timeout: 8000 }).catch(() => undefined);
      if (await page.getByRole('dialog', { name: '记出金' }).isVisible().catch(() => false)) {
        await snap('cash-sheet-payout', { fullPage: false });
      } else {
        skipped.push(`${viewport.width} cash-sheet-payout: sheet did not open`);
      }
      await closeDialogWithEscape();

      // 记出金 → 已到账: net blank, save disabled, 按估算填入 offered (Phase 4 no-auto-fill).
      await go('/cash?new=payout');
      {
        const dlg = page.getByRole('dialog', { name: '记出金' });
        await dlg.waitFor({ state: 'visible', timeout: 8000 }).catch(() => undefined);
        if (await dlg.isVisible().catch(() => false)) {
          try {
            await selectByText(dlg, '出金账号', 'Apex 50K');
            await dlg.getByLabel('申请日期').fill('2026-12-21');
            await dlg.getByLabel('申请金额').fill('1000');
            await dlg.getByRole('radio', { name: '已到账' }).click();
            await page.waitForTimeout(250);
            await snap('cash-sheet-payout-paid', { fullPage: false });
          } catch (err) {
            skipped.push(`${viewport.width} cash-sheet-payout-paid: ${err instanceof Error ? err.message : String(err)}`);
          }
          await closeDialogWithEscape();
        } else {
          skipped.push(`${viewport.width} cash-sheet-payout-paid: sheet did not open`);
        }
      }

      // Account detail → 分成与状态 tab
      await go(`/accounts/${encodeURIComponent(accountId)}`);
      const splitTab = page.getByRole('tab', { name: /分成与状态/ });
      if (await splitTab.isVisible().catch(() => false)) {
        await splitTab.click();
        await snap('account-detail-split');
      } else {
        skipped.push(`${viewport.width} account-detail-split: tab not found`);
      }

      // Account detail → 成本与出金 tab (populated by extra activity)
      const cashTab = page.getByRole('tab', { name: /成本与出金/ });
      if (await cashTab.isVisible().catch(() => false)) {
        await cashTab.click();
        await snap('account-detail-cash');
      }

      // Account detail header → 更多 overflow menu (复制账号 / 调整分成 / 编辑资料 / 删除账号)
      await go(`/accounts/${encodeURIComponent(accountId)}`);
      const moreBtn = page.locator('main').getByRole('button', { name: '更多', exact: true }).first();
      if (await moreBtn.isVisible().catch(() => false)) {
        await moreBtn.click();
        await page.getByRole('menu', { name: '更多账号操作' }).waitFor({ state: 'visible', timeout: 4000 }).catch(() => undefined);
        await page.waitForTimeout(220);
        await snap('account-detail-more', { fullPage: false });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(180);
      } else {
        skipped.push(`${viewport.width} account-detail-more: 更多 button not found`);
      }

      // 复制账号 sheet (from the list row icon button; also in the card fallback at 768)
      await go('/accounts');
      const dupBtn = page.locator('main button[aria-label^="复制账号"]').first();
      if (await dupBtn.isVisible().catch(() => false)) {
        await dupBtn.click();
        await page
          .getByRole('dialog', { name: '复制账号' })
          .waitFor({ state: 'visible', timeout: 5000 })
          .catch(() => undefined);
        if (await page.getByRole('dialog', { name: '复制账号' }).isVisible().catch(() => false)) {
          await snap('copy-account-sheet', { fullPage: false });
        } else {
          skipped.push(`${viewport.width} copy-account-sheet: sheet did not open`);
        }
        await closeDialogWithEscape();
      } else {
        skipped.push(`${viewport.width} copy-account-sheet: copy button not found`);
      }

      // Command palette (Ctrl+K)
      await go('/');
      await page.keyboard.press('Control+k');
      await page.getByRole('dialog', { name: '命令面板' }).waitFor({ state: 'visible', timeout: 5000 }).catch(() => undefined);
      if (await page.getByRole('dialog', { name: '命令面板' }).isVisible().catch(() => false)) {
        await page.waitForTimeout(180);
        await snap('command-palette', { fullPage: false });
      } else {
        skipped.push(`${viewport.width} command-palette: palette did not open`);
      }
      await closeDialogWithEscape();

      // Accounts → status menu popover
      await go('/accounts');
      const statusBtn = page.locator('main button[aria-label^="切换账号状态"]').first();
      if (await statusBtn.isVisible().catch(() => false)) {
        await statusBtn.click();
        await page.getByRole('menu', { name: '切换账号状态' }).waitFor({ state: 'visible', timeout: 4000 }).catch(() => undefined);
        await page.waitForTimeout(220);
        await snap('accounts-status-menu', { fullPage: false });
        // Close by toggling the trigger (keyboard focus stays on the trigger: BUG-02),
        // never by clicking a random spot that could land on a status option.
        await statusBtn.click().catch(() => undefined);
        await page.waitForTimeout(200);
        if ((await page.getByRole('menu', { name: '切换账号状态' }).count()) > 0) {
          await page.keyboard.press('Escape').catch(() => undefined);
          await page.waitForTimeout(200);
        }
      }

      // Settings → sync-defaults split sheet
      await go('/settings');
      const syncBtn = page.getByRole('button', { name: '选择机构与生效日期' });
      if (await syncBtn.isVisible().catch(() => false)) {
        await syncBtn.click();
        await page.getByRole('dialog', { name: '同步默认分成到现有账号' }).waitFor({ state: 'visible', timeout: 5000 }).catch(() => undefined);
        if (await page.getByRole('dialog', { name: '同步默认分成到现有账号' }).isVisible().catch(() => false)) {
          await snap('settings-sync-sheet', { fullPage: false });
        } else {
          skipped.push(`${viewport.width} settings-sync-sheet: sheet did not open`);
        }
        await closeDialogWithEscape();
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Phase D: display currency CNY + auto FX (settings panel + dashboard) */
  /* ------------------------------------------------------------------ */
  if (!IS_HTTP) {
    try {
      const FX_PRIMARY = /^https:\/\/open\.er-api\.com\/v6\/latest\/USD$/;
      const FX_JSDELIVR =
        /^https:\/\/cdn\.jsdelivr\.net\/npm\/@fawazahmed0\/currency-api@latest\/v1\/currencies\/usd\.json$/;
      const FX_FRANKFURTER = /^https:\/\/api\.frankfurter\.app\/latest\?from=USD&to=CNY$/;
      let fxMode = 'primary';
      const fxJson = (body) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
      const PRIMARY_OK = { result: 'success', base_code: 'USD', time_last_update_utc: 'Mon, 21 Dec 2026 09:00:00 +0000', rates: { CNY: 6.708389 } };
      const INVALID = { result: 'error', base_code: 'USD', rates: {} };
      const handler = (okBody) => async (route) => {
        await route.fulfill(fxJson(fxMode === 'fail' ? INVALID : okBody));
      };
      await page.route(FX_PRIMARY, handler(PRIMARY_OK));
      await page.route(FX_JSDELIVR, handler({ date: '2026-12-20', usd: { cny: 6.71234 } }));
      await page.route(FX_FRANKFURTER, handler({ base: 'USD', date: '2026-12-19', rates: { CNY: 6.7 } }));

      for (const viewport of VIEWPORTS) {
        currentViewport = viewport;
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await go('/settings');
        const currencyPanel = page.getByTestId('currency-panel');
        await currencyPanel.waitFor({ state: 'visible', timeout: 8000 });
        // Switch to CNY through the settings panel, then fetch the auto rate (6.7084).
        await currencyPanel.getByRole('radio', { name: /CNY/ }).click();
        await currencyPanel.getByRole('button', { name: '立即更新' }).click();
        await page.getByTestId('fx-current-rate').filter({ hasText: '1 USD = 6.7084 CNY' }).waitFor({ state: 'visible', timeout: 10_000 });
        await page.waitForTimeout(350);
        await snap('settings-currency', { fullPage: true });

        await go('/');
        await snap('dashboard-cny', { fullPage: true });

        // Restore USD for the next viewport / phase.
        await go('/settings');
        await page.getByTestId('currency-panel').getByRole('radio', { name: /USD/ }).click();
        await page.waitForTimeout(200);
      }

      // Extra 1440 FX states: manual override + auto-refresh failure warning.
      currentViewport = VIEWPORTS[0];
      await page.setViewportSize({ width: 1440, height: 900 });
      await go('/settings');
      let panel = page.getByTestId('currency-panel');
      await panel.getByRole('radio', { name: /CNY/ }).click();
      await panel.getByLabel('参考汇率').fill('7.25');
      await panel.getByRole('button', { name: '应用汇率' }).click();
      await page.getByTestId('fx-mode-badge').filter({ hasText: '手动汇率 · 已暂停自动更新' }).waitFor({ state: 'visible', timeout: 8000 });
      await page.waitForTimeout(250);
      await snap('settings-fx-manual', { fullPage: true });
      await go('/');
      await snap('dashboard-cny-manual', { fullPage: true });

      await go('/settings');
      panel = page.getByTestId('currency-panel');
      fxMode = 'fail';
      await panel.getByRole('button', { name: '恢复自动汇率' }).click();
      await page.getByTestId('fx-rate-error').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => undefined);
      await page.waitForTimeout(350);
      await snap('settings-fx-error', { fullPage: true });
      fxMode = 'primary';
      await page.unroute(FX_PRIMARY);
      await page.unroute(FX_JSDELIVR);
      await page.unroute(FX_FRANKFURTER);
      await page.getByTestId('currency-panel').getByRole('radio', { name: /USD/ }).click().catch(() => undefined);
      await page.evaluate(() => localStorage.removeItem('propstats.currency.v1'));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failed.push({ width: 0, name: 'currency-states', error: message });
      log(`FAILED currency states: ${message}`);
    }

    /* F-01 visual state at 768: toast at top-center while the 新建账号 sheet is open. */
    try {
      currentViewport = VIEWPORTS[2];
      await page.setViewportSize({ width: 768, height: 1024 });
      // Ensure USD + default rate for this capture; the toast/sheet layout is currency-neutral.
      await go('/accounts');
      const statusBtn = page.locator('main button[aria-label^="切换账号状态"]').first();
      await statusBtn.click();
      await page
        .getByRole('menu', { name: '切换账号状态' })
        .getByRole('menuitemradio', { name: /^Live/ })
        .click();
      await page
        .getByRole('button', { name: '切换账号状态，当前为 Live' })
        .first()
        .waitFor({ state: 'visible', timeout: 5000 })
        .catch(() => undefined);
      await page.locator('main').getByRole('button', { name: '新建账号' }).first().click();
      await page.getByRole('dialog', { name: '新建账号' }).waitFor({ state: 'visible', timeout: 5000 });
      await page.waitForTimeout(250);
      await snap('toast-sheet', { fullPage: false, keepToasts: true });
      await closeDialogWithEscape();
      await dismissToasts(page);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failed.push({ width: 768, name: 'toast-sheet', error: message });
      log(`FAILED toast-sheet: ${message}`);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Phase C: import preview / in-page firm / receipt / duplicates       */
  /* ------------------------------------------------------------------ */
  if (!IS_HTTP) {
    try {
      phase = 'import-preview-setup';
      currentViewport = VIEWPORTS[0];
      await page.setViewportSize({ width: VIEWPORTS[0].width, height: VIEWPORTS[0].height });
      await resetMock(page);

      // Fresh import workspace (no firms yet): rules disclosure collapsed, expands on click.
      await go('/import');
      const rules = page.getByTestId('import-rules');
      await rules.waitFor({ state: 'visible', timeout: 8000 });
      const rulesToggle = rules.getByRole('button').first();
      await rulesToggle.click();
      await page.waitForTimeout(200);
      await snap('import-rules-expanded', { fullPage: true });
      await rulesToggle.click();
      await page.waitForTimeout(180);

      const fileInput = page.locator('input[type=file]').first();
      await fileInput.setInputFiles(SAMPLE_FILES);
      await page.getByTestId('import-workspace').getByText('文件明细 ·').waitFor({ state: 'visible', timeout: 15_000 });
      const ext = page.getByTestId('external-account-PAAPEX2514430000043');
      await ext.getByRole('radio', { name: '新建账号' }).click();
      await ext.getByLabel('账号名称').fill('Helios 50K');
      await ext.getByLabel('账号规模').fill('50000');
      // No firms yet → in-page 新建机构 opens FirmSheet without leaving #/import.
      const newFirmBtn = ext.getByRole('button', { name: '新建机构' });
      await newFirmBtn.waitFor({ state: 'visible', timeout: 8000 });
      await newFirmBtn.click();
      const firmDlg = page.getByRole('dialog', { name: '新建机构' });
      await firmDlg.waitFor({ state: 'visible', timeout: 8000 });
      await firmDlg.getByLabel('机构名称').fill('Helios Capital');
      await firmDlg.getByLabel('默认分成比例').fill('90');
      await firmDlg.getByLabel('备注（可选）').fill('导入页内创建');
      await page.waitForTimeout(200);
      await snap('import-new-firm-sheet', { fullPage: false });
      await firmDlg.getByRole('button', { name: '创建机构' }).click();
      await firmDlg.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => undefined);
      // Wait until the preview is committable and no refresh is in flight.
      const workspace = page.getByTestId('import-workspace');
      await workspace.getByText('可以提交导入').first().waitFor({ state: 'visible', timeout: 15_000 });
      await page.waitForFunction(() => {
        const w = document.querySelector('[data-testid="import-workspace"]');
        return !!w && !w.querySelector('[aria-busy="true"]');
      });

      for (const viewport of VIEWPORTS) {
        currentViewport = viewport;
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await snap('import-preview', { fullPage: true });
      }

      // Commit → receipt (workspace cleared; no pending wording)
      currentViewport = VIEWPORTS[0];
      await page.setViewportSize({ width: VIEWPORTS[0].width, height: VIEWPORTS[0].height });
      await page.getByRole('group', { name: '提交导入' }).getByRole('button', { name: /确认导入/ }).click();
      await page.getByTestId('commit-receipt').waitFor({ state: 'visible', timeout: 15_000 });
      await page.waitForTimeout(400);
      for (const viewport of VIEWPORTS) {
        currentViewport = viewport;
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.waitForTimeout(250);
        await snap('import-receipt', { fullPage: true });
      }

      // Duplicate re-upload state: neutral 无新增记录 (Phase 4)
      currentViewport = VIEWPORTS[0];
      await page.setViewportSize({ width: VIEWPORTS[0].width, height: VIEWPORTS[0].height });
      const continueBtn = page.getByRole('button', { name: '继续导入' });
      if (await continueBtn.isVisible().catch(() => false)) await continueBtn.click();
      await page.waitForTimeout(300);
      await page.locator('input[type=file]').first().setInputFiles(SAMPLE_FILES);
      await workspace.getByText('无新增记录').first().waitFor({ state: 'visible', timeout: 15_000 });
      await page.waitForFunction(() => {
        const w = document.querySelector('[data-testid="import-workspace"]');
        return !!w && !w.querySelector('[aria-busy="true"]') && Array.from(w.querySelectorAll('span,div,button')).some((el) => el.textContent?.trim() === '已导入过');
      });
      for (const viewport of VIEWPORTS) {
        currentViewport = viewport;
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.waitForTimeout(250);
        await snap('import-duplicates', { fullPage: true });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failed.push({ width: 0, name: 'import-states', error: message });
      log(`FAILED import preview/receipt/duplicates states: ${message}`);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Phase E: ROI states (fresh demo — no costs, then +300% / 2 firms)   */
  /* ------------------------------------------------------------------ */
  if (!IS_HTTP) {
    try {
      phase = 'roi-states-setup';
      currentViewport = VIEWPORTS[0];
      await page.setViewportSize({ width: VIEWPORTS[0].width, height: VIEWPORTS[0].height });
      await resetMock(page);
      await go('/');
      const seedBtn = page.getByRole('button', { name: /载入示例数据/ }).first();
      await seedBtn.waitFor({ state: 'visible', timeout: 8000 });
      await seedBtn.click();
      await page.getByTestId('cash-net').waitFor({ state: 'visible', timeout: 10_000 });
      await waitForSettled(page);
      // ROI — (no costs) and hidden cost-net lines.
      await snap('dashboard-roi-none', { fullPage: true });

      // Cost $500 + paid $2,000 -> net +$1,500 -> ROI +300.0%, plus a second firm strip (ROI —).
      const accounts = await getAccounts(page);
      const accId = accounts[0]?.id;
      if (!accId) throw new Error('ROI state: no account id');
      await page.evaluate(async (id) => {
        const mock = await import('/src/lib/mock.ts');
        await mock.mockDispatch('save_cost', {
          accountId: id,
          category: 'reset',
          amountCents: 50000,
          incurredOn: '2026-12-05',
          note: '重置费用',
        });
        await mock.mockDispatch('save_payout', {
          accountId: id,
          requestedOn: '2026-12-14',
          status: 'paid',
          paidOn: '2026-12-18',
          grossCents: 200000,
          netCents: 200000,
          note: '首次出金',
        });
        await mock.mockDispatch('save_firm', { name: 'Second Firm', defaultSplitBps: 8000, notes: '' });
      }, accId);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForApp(page);
      await page.getByTestId('cash-net').waitFor({ state: 'visible', timeout: 10_000 });
      await waitForSettled(page);
      await snap('dashboard-multi-firm-roi', { fullPage: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failed.push({ width: 0, name: 'roi-states', error: message });
      log(`FAILED ROI states: ${message}`);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Phase F: cumulative chart idle-run folding (long-gap scenarios)     */
  /* ------------------------------------------------------------------ */
  if (!IS_HTTP) {
    try {
      phase = 'fold-states-setup';
      const longIdleEntries = [
        { date: '2026-12-17', amountCents: 40000 },
        { date: '2026-12-18', amountCents: 45000 },
        { date: '2026-12-19', amountCents: 50000 },
        { date: '2026-12-20', amountCents: 52000 },
        { date: '2026-12-21', amountCents: 55804 },
        { date: '2026-12-22', amountCents: 55000 },
      ];
      const multiIdleEntries = [
        { date: '2026-10-15', amountCents: 10000 },
        { date: '2026-11-20', amountCents: 25000 },
      ];
      const setFoldRange = async (from, to) => {
        const filter = page.locator('section[aria-label="日期筛选"]');
        await filter.getByRole('radio', { name: '自定义' }).click();
        await filter.getByLabel('自定义开始日期').fill(from);
        await filter.getByLabel('自定义结束日期').fill(to);
        await waitForSettled(page, 350);
      };
      const setupManualScenario = async (label, entries, from, to) => {
        await resetMock(page);
        await page.evaluate(
          async ({ scenarioLabel, rows }) => {
            const mock = await import('/src/lib/mock.ts');
            const firm = await mock.mockDispatch('save_firm', {
              name: `${scenarioLabel} Firm`,
              defaultSplitBps: 10000,
              notes: '',
            });
            const acc = await mock.mockDispatch('create_account', {
              firmId: firm.id,
              name: `${scenarioLabel} 50K`,
              sizeCents: 5000000,
              status: 'funded',
              openedOn: '2026-10-01',
              notes: '',
            });
            for (const row of rows) {
              await mock.mockDispatch('save_manual_pnl', {
                accountId: acc.id,
                tradeDate: row.date,
                amountCents: row.amountCents,
                note: 'fold scenario',
              });
            }
          },
          { scenarioLabel: label, rows: entries },
        );
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForApp(page);
        await page.getByTestId('cash-net').waitFor({ state: 'visible', timeout: 10_000 });
        await waitForSettled(page);
        await setFoldRange(from, to);
      };
      const chartPanel = () =>
        page.locator('section').filter({ has: page.locator('h2', { hasText: '累计走势' }) }).first();
      const topCurrency = page.locator('header').first().getByRole('group', { name: '显示货币' });

      await setupManualScenario('Fold', longIdleEntries, '2026-10-01', '2026-12-22');
      for (const viewport of VIEWPORTS) {
        currentViewport = viewport;
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.waitForTimeout(350);
        await snap('dashboard-fold-idle', { fullPage: true });
        await topCurrency.getByRole('button', { name: 'CNY' }).click();
        await waitForSettled(page, 250);
        await snap('dashboard-fold-idle-cny', { fullPage: true });
        await topCurrency.getByRole('button', { name: 'USD' }).click();
        await waitForSettled(page, 200);
        await chartPanel().getByTestId('chart-full-timeline-toggle').click();
        await page.waitForTimeout(250);
        await snap('dashboard-fold-idle-full', { fullPage: true });
        await chartPanel().getByTestId('chart-fold-toggle').click();
        await page.waitForTimeout(250);
      }

      // All-flat cash series in the 83-day scenario.
      await chartPanel().getByRole('radio', { name: /现金累计/ }).click();
      await page.waitForTimeout(250);
      for (const viewport of VIEWPORTS) {
        currentViewport = viewport;
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.waitForTimeout(300);
        await snap('dashboard-fold-flat', { fullPage: true });
      }

      // Multi-segment idle gaps (leading 14d, middle 35d, trailing 32d) → 3 bands.
      await setupManualScenario('MultiFold', multiIdleEntries, '2026-10-01', '2026-12-22');
      for (const viewport of VIEWPORTS) {
        currentViewport = viewport;
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.waitForTimeout(350);
        await snap('dashboard-fold-multi', { fullPage: true });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failed.push({ width: 0, name: 'fold-states', error: message });
      log(`FAILED fold states: ${message}`);
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    apiMode: API_MODE,
    seededVia: seedInfo.via,
    accountId,
    viewports: VIEWPORTS,
    routes: routes.map((r) => r.path),
    captures,
    consoleErrors,
    benignConsole,
    pageErrors,
    failedCaptures: failed,
    skipped,
  };
  const reportPath = path.join(OUT_DIR, 'report.json');
  await writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8');
  await browser.close();

  const overflow = captures.filter((c) => c.overflowX).map((c) => `${c.width} ${c.name}`);
  const clipped = captures.filter((c) => c.overflowOffenders.length > 0);
  const boundary = captures.filter((c) => c.errorBoundary).map((c) => `${c.width} ${c.name}`);
  const placeholders = captures.filter((c) => c.placeholder).length;

  log(`captured ${captures.length} screenshot(s), ${placeholders} placeholders, ${skipped.length} skipped`);
  log(`report: ${path.relative(process.cwd(), reportPath).replace(/\\/g, '/')}`);
  if (overflow.length > 0) log(`WARNING horizontal overflow: ${overflow.join(', ')}`);
  for (const c of clipped) {
    log(`WARNING clipped/overflowing elements in ${c.width} ${c.name}: ${c.overflowOffenders.slice(0, 3).join(' | ')}`);
  }
  if (boundary.length > 0) log(`ERROR render error boundary hit: ${boundary.join(', ')}`);
  if (failed.length > 0) log(`ERROR failed captures: ${failed.map((s) => `${s.width} ${s.name}`).join(', ')}`);
  if (pageErrors.length > 0) log(`ERROR page errors: ${pageErrors.map((e) => `[${e.phase}] ${e.message}`).join(' | ')}`);
  if (benignConsole.length > 0) {
    log('NOTE missing /favicon.ico (404) logged by Chrome — app shell polish item, non-fatal');
  }
  if (consoleErrors.length > 0) {
    log(`ERROR console errors: ${consoleErrors.map((e) => `[${e.phase}] ${e.message}`).join(' | ')}`);
  }

  if (failed.length > 0 || boundary.length > 0 || pageErrors.length > 0 || consoleErrors.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  process.stderr.write(`[qa:screenshots] ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exitCode = 1;
});
