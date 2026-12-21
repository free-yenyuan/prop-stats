/**
 * PropStats QA shared helpers (owned by the qa-release track).
 *
 * Conventions:
 *  - Default test run is mock mode (VITE_API_MODE unset, adapter = src/lib/mock.ts).
 *  - Mock state lives in the page (in-memory + localStorage `propstats.mock.v1`);
 *    `resetMockState()` clears it through `window.__propstatsMock.reset()` and reloads.
 *  - File uploads always target `input[type=file]` (never hidden input names).
 *  - Hash routes are navigated through `location.hash` / `page.goto('/#/...')`.
 */
import path from 'node:path';
import process from 'node:process';
import {
  expect,
  type ConsoleMessage,
  type Locator,
  type Page,
  type Response,
  type TestInfo,
} from '@playwright/test';

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

export const SAMPLES_DIR = path.resolve(process.cwd(), 'samples');
export const SAMPLE_PERFORMANCE = path.join(SAMPLES_DIR, 'Performance.csv');
export const SAMPLE_CASH_HISTORY = path.join(SAMPLES_DIR, 'Cash History.csv');

/** Canonical smoke routes (hash router) with the shell section label they must show. */
export const ROUTES = [
  { hash: '#/', path: '/', name: 'dashboard', section: '总览' },
  { hash: '#/accounts', path: '/accounts', name: 'accounts', section: '账号' },
  { hash: '#/cash', path: '/cash', name: 'cash', section: '资金流水' },
  { hash: '#/import', path: '/import', name: 'import', section: '导入记录' },
  { hash: '#/settings', path: '/settings', name: 'settings', section: '设置' },
] as const;

/** Sample numbers from docs/SPEC.md §3 — single source of truth for feature specs. */
export const EXPECTED = {
  preSplitPnlCents: 186525,
  afterSplitPnlCents: 167872,
  latestBalanceCents: 5186525,
  tradingDays: 11,
  profitableDays: 7,
  lossDays: 4,
  cashEvents: 418,
  trades: 146,
  grossTradePnlCents: 258350,
} as const;

export function isHttpMode(): boolean {
  return process.env.PW_API_MODE === 'http';
}

/* ------------------------------------------------------------------ */
/* Diagnostics (console errors / page errors / failed requests)        */
/* ------------------------------------------------------------------ */

export interface Diagnostics {
  pageErrors: string[];
  consoleErrors: string[];
  failedRequests: string[];
  /** Known-non-fatal console noise (currently only the missing /favicon.ico), still reported. */
  benignConsole: string[];
  /** Attach collected diagnostics to the Playwright report as annotations + JSON. */
  attach: (testInfo: TestInfo) => Promise<void>;
  /** Throw if any page error or non-benign console error was collected. */
  assertClean: () => void;
  dispose: () => void;
}

/** Noise we never want to fail on (kept intentionally small). */
const IGNORED_CONSOLE: RegExp[] = [
  // React DevTools / HMR hints in dev mode are not errors, but filter defensively.
  /Download the React DevTools/i,
  /\[vite\] connect/i,
];

export function attachDiagnostics(page: Page): Diagnostics {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];
  const benignConsole: string[] = [];

  const onPageError = (error: Error) => {
    pageErrors.push(`${error.name}: ${error.message}`);
  };
  const onConsole = (msg: ConsoleMessage) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (IGNORED_CONSOLE.some((re) => re.test(text))) return;
    const loc = msg.location();
    const entry = loc.url ? `${text} (${loc.url}:${loc.lineNumber})` : text;
    // Chromium logs a generic 404 console error for the missing /favicon.ico.
    // index.html currently ships no favicon; report it as benign noise instead
    // of failing every page, and flag it to the owner as an app polish item.
    if (/\/favicon\.ico(\?|$)/.test(loc.url ?? '')) {
      benignConsole.push(entry);
      return;
    }
    consoleErrors.push(entry);
  };
  const onResponse = (res: Response) => {
    if (res.status() < 400) return;
    const url = res.url();
    if (/\/favicon\.ico(\?|$)/.test(url)) return;
    failedRequests.push(`${res.status()} ${res.request().method()} ${url}`);
  };

  page.on('pageerror', onPageError);
  page.on('console', onConsole);
  page.on('response', onResponse);

  const dispose = () => {
    page.off('pageerror', onPageError);
    page.off('console', onConsole);
    page.off('response', onResponse);
  };

  return {
    pageErrors,
    consoleErrors,
    failedRequests,
    benignConsole,
    dispose,
    async attach(testInfo: TestInfo) {
      const payload = {
        url: page.url(),
        pageErrors,
        consoleErrors,
        failedRequests,
        benignConsole: Array.from(new Set(benignConsole)),
      };
      if (pageErrors.length > 0) {
        testInfo.annotations.push({ type: 'pageerror', description: pageErrors.join(' | ') });
      }
      if (consoleErrors.length > 0) {
        testInfo.annotations.push({ type: 'console-error', description: consoleErrors.join(' | ') });
      }
      if (failedRequests.length > 0) {
        testInfo.annotations.push({ type: 'failed-request', description: failedRequests.join(' | ') });
      }
      if (benignConsole.length > 0) {
        testInfo.annotations.push({
          type: 'benign-console',
          description: 'Missing /favicon.ico (404) — reported, non-fatal (app shell polish)',
        });
      }
      await testInfo.attach('diagnostics.json', {
        body: JSON.stringify(payload, null, 2),
        contentType: 'application/json',
      });
    },
    assertClean() {
      const problems: string[] = [];
      if (pageErrors.length > 0) problems.push(`Page errors:\n  - ${pageErrors.join('\n  - ')}`);
      if (consoleErrors.length > 0) problems.push(`Console errors:\n  - ${consoleErrors.join('\n  - ')}`);
      if (problems.length > 0) {
        throw new Error(`Browser reported errors at ${page.url()}\n${problems.join('\n')}`);
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* App readiness                                                       */
/* ------------------------------------------------------------------ */

/**
 * Wait until the PropStats shell is mounted and painted: #root populated,
 * top bar + <main> visible, main has at least one child, fonts loaded and two
 * animation frames elapsed.
 */
export async function waitForApp(page: Page): Promise<void> {
  await page.locator('#root').waitFor({ state: 'attached' });
  await page.locator('header').first().waitFor({ state: 'visible' });
  await page.locator('main').first().waitFor({ state: 'visible' });
  await page.waitForFunction(() => {
    const root = document.getElementById('root');
    const main = document.querySelector('main');
    return !!root && root.childElementCount > 0 && !!main && main.childElementCount > 0;
  });
  await page.evaluate(async () => {
    try {
      await document.fonts?.ready;
    } catch {
      /* ignore */
    }
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  });
}

/**
 * Wait for data loading to finish: no visible skeleton shimmer or aria-busy
 * regions inside <main>, then a short settle for 140–220ms transitions.
 * Never throws when charts/tables keep a permanent decorative skeleton.
 */
export async function waitForSettled(page: Page, settleMs = 260): Promise<void> {
  await waitForApp(page);
  await page
    .waitForFunction(() => {
      const main = document.querySelector('main');
      if (!main) return true;
      const busy = main.querySelector('[aria-busy="true"], [data-loading="true"]');
      if (busy) return false;
      const shimmers = Array.from(main.querySelectorAll('.skeleton-shimmer')).filter(
        (el) => (el as HTMLElement).offsetParent !== null,
      );
      return shimmers.length === 0;
    })
    .catch(() => undefined);
  if (settleMs > 0) await page.waitForTimeout(settleMs);
}

/* ------------------------------------------------------------------ */
/* Navigation + mock state                                             */
/* ------------------------------------------------------------------ */

/** Open the app at a hash route (full document load) and wait for the shell. */
export async function openApp(page: Page, hash = '#/'): Promise<void> {
  const normalized = normalizeHash(hash);
  await page.goto(`/${normalized}`, { waitUntil: 'domcontentloaded' });
  await waitForApp(page);
}

/** SPA hash navigation without a full reload (updates location.hash). */
export async function navigateHash(page: Page, hash: string): Promise<void> {
  const normalized = normalizeHash(hash);
  await page.evaluate((h) => {
    window.location.hash = h;
  }, normalized);
  await waitForApp(page);
}

export function normalizeHash(hash: string): string {
  const trimmed = hash.trim();
  if (trimmed.startsWith('#')) return trimmed.startsWith('#/') ? trimmed : `#/${trimmed.slice(1)}`;
  return trimmed.startsWith('/') ? `#${trimmed}` : `#/${trimmed}`;
}

export async function currentHash(page: Page): Promise<string> {
  return page.evaluate(() => window.location.hash);
}

/**
 * Reset in-browser mock state: open `#/`, call `window.__propstatsMock.reset()`,
 * then reload so React re-reads the empty state. No-op in HTTP mode.
 */
export async function resetMockState(page: Page): Promise<'hook' | 'module' | 'skipped'> {
  if (isHttpMode()) {
    await openApp(page, '#/');
    return 'skipped';
  }
  await openApp(page, '#/');
  const method = await page.evaluate(async () => {
    const w = window as unknown as { __propstatsMock?: { reset?: () => void } };
    // Belt and braces: the mock adapter persists to this key.
    try {
      localStorage.removeItem('propstats.mock.v1');
    } catch {
      /* ignore */
    }
    if (w.__propstatsMock && typeof w.__propstatsMock.reset === 'function') {
      w.__propstatsMock.reset();
      return 'hook';
    }
    // Placeholder pages may not import the api/mock module yet. In dev/mock
    // mode the Vite-served mock module is importable and exposes the same reset.
    try {
      const mod = (await import(/* @vite-ignore */ '/src/lib/mock.ts')) as {
        resetMockState?: () => void;
      };
      if (typeof mod.resetMockState === 'function') {
        mod.resetMockState();
        return 'module';
      }
    } catch {
      /* fall through */
    }
    return null;
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForApp(page);
  if (!method) {
    throw new Error(
      'Could not reset mock state: window.__propstatsMock.reset() is missing and the dev mock module ' +
        'could not be imported. Is the app running in mock mode (VITE_API_MODE unset)?',
    );
  }
  return method;
}

/** Dump of mock accounts (id + name); empty in HTTP mode unless the DOM links are used. */
export async function getMockAccounts(page: Page): Promise<Array<{ id: string; name: string }>> {
  return page.evaluate(async () => {
    const w = window as unknown as {
      __propstatsMock?: { dump?: () => { accounts?: Array<{ id: string; name: string }> } };
    };
    try {
      const dump = w.__propstatsMock?.dump?.();
      if (dump && Array.isArray(dump.accounts) && dump.accounts.length > 0) {
        return dump.accounts.map((a) => ({ id: a.id, name: a.name }));
      }
    } catch {
      /* fall through */
    }
    try {
      const mock = (await import(/* @vite-ignore */ '/src/lib/mock.ts')) as {
        mockDispatch?: (command: string, args: unknown) => Promise<unknown>;
      };
      const list = (await mock.mockDispatch?.('list_accounts', {})) as
        | Array<{ id: string; name: string }>
        | undefined;
      return (list ?? []).map((a) => ({ id: a.id, name: a.name }));
    } catch {
      return [];
    }
  });
}

/**
 * Seed the built-in demo data. Prefers the real UI flow (onboarding button
 * "载入示例数据"); if the onboarding is still a placeholder, falls back to the
 * Vite-served mock module (`mockDispatch('seed_demo', {})`) in mock mode.
 * Returns how the data was seeded.
 */
export async function seedDemo(page: Page): Promise<'ui' | 'mock' | 'already'> {
  await waitForApp(page);
  const seedButton = page.getByRole('button', { name: /载入示例数据/ }).first();
  if (await seedButton.isVisible().catch(() => false)) {
    const before = (await getMockAccounts(page)).length;
    await seedButton.click();
    // Accept a confirm dialog if the page added one.
    const confirm = page
      .getByRole('dialog')
      .getByRole('button', { name: /确认|载入|确定/ })
      .first();
    await confirm
      .waitFor({ state: 'visible', timeout: 800 })
      .then(() => confirm.click())
      .catch(() => undefined);
    // Onboarding button disappearing is the primary signal; data check is the fallback.
    await page
      .waitForFunction(
        () =>
          !Array.from(document.querySelectorAll('button')).some(
            (b) =>
              /载入示例数据/.test(b.textContent ?? '') && (b as HTMLElement).offsetParent !== null,
          ),
        undefined,
        { timeout: 10_000 },
      )
      .catch(() => undefined);
    await waitForSettled(page, 300);
    const after = await getMockAccounts(page);
    const seedStillVisible = await page
      .getByRole('button', { name: /载入示例数据/ })
      .first()
      .isVisible()
      .catch(() => false);
    if (after.length > 0 || !seedStillVisible) return before > 0 && after.length === 0 ? 'already' : 'ui';
  }

  if (isHttpMode()) {
    throw new Error('No visible "载入示例数据" button; mock fallback is disabled in http mode');
  }

  const result = await page.evaluate(async () => {
    try {
      const mock = (await import(/* @vite-ignore */ '/src/lib/mock.ts')) as {
        mockDispatch: (command: string, args: unknown) => Promise<{ seeded?: boolean }>;
      };
      const res = await mock.mockDispatch('seed_demo', {});
      return { ok: true, seeded: res?.seeded !== false };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
  if (!result.ok) throw new Error(`seed_demo failed via mock fallback: ${result.error}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForApp(page);
  return result.seeded ? 'mock' : 'already';
}

/* ------------------------------------------------------------------ */
/* Sample CSV upload                                                   */
/* ------------------------------------------------------------------ */

/**
 * Upload sample CSVs through the import page's `input[type=file]`.
 * Single or `multiple` input -> all files on the first input.
 * Several single-file inputs -> one file per input in DOM order.
 * Does not rely on hidden input names or the visible dropzone's labeling.
 */
export async function uploadSampleCsv(
  page: Page,
  fileNames: string[] = ['Performance.csv', 'Cash History.csv'],
): Promise<void> {
  const absPaths = fileNames.map((name) =>
    path.isAbsolute(name) ? name : path.join(SAMPLES_DIR, name),
  );
  const inputs = page.locator('input[type=file]');
  await inputs.first().waitFor({ state: 'attached', timeout: 10_000 });
  const count = await inputs.count();
  const firstIsMultiple = await inputs
    .first()
    .evaluate((el) => (el as HTMLInputElement).multiple);
  if (count === 1 || firstIsMultiple) {
    await inputs.first().setInputFiles(absPaths);
    return;
  }
  for (let i = 0; i < Math.min(absPaths.length, count); i += 1) {
    await inputs.nth(i).setInputFiles(absPaths[i]);
  }
}

/* ------------------------------------------------------------------ */
/* Assertions                                                          */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Form / panel helpers                                                */
/* ------------------------------------------------------------------ */

/** A Panel (`<section>` with an `<h2>` title) by its visible title. */
export function panel(page: Page, title: string | RegExp): Locator {
  return page
    .locator('section')
    .filter({ has: page.locator('h2', { hasText: title }) })
    .first();
}

/** A Sheet / Modal (`role=dialog`) by its accessible title (or the last open dialog). */
export function dialog(page: Page, name?: string | RegExp): Locator {
  return name ? page.getByRole('dialog', { name }).last() : page.getByRole('dialog').last();
}

/**
 * Select an option in a native `<select>` by a substring of its visible label.
 * Returns the option value.
 */
export async function selectByText(select: Locator, text: string): Promise<string> {
  const value = await select.evaluate((el, needle) => {
    const options = Array.from((el as HTMLSelectElement).options);
    const match = options.find((o) => (o.textContent ?? '').includes(needle) && !o.disabled);
    return match ? match.value : null;
  }, text);
  if (value === null) {
    const labels = await select.evaluate((el) =>
      Array.from((el as HTMLSelectElement).options).map((o) => o.textContent?.trim()),
    );
    throw new Error(`selectByText: no option containing "${text}". Options: ${labels.join(' | ')}`);
  }
  await select.selectOption(value);
  return value;
}

/** Fill a label-addressed control inside a scope (defaults to the page). */
export async function fillField(
  scope: Page | Locator,
  label: string | RegExp,
  value: string,
): Promise<void> {
  const control = scope.getByLabel(label, { exact: typeof label === 'string' }).first();
  await control.fill(value);
}

/**
 * Call the dev mock dispatcher directly from the page (mock profile only; dev server
 * resolves `/src/lib/mock.ts`). Handy for arranging data before a UI assertion.
 */
export async function mockCall<T = unknown>(page: Page, command: string, args: unknown = {}): Promise<T> {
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

/**
 * Open the account-detail 「更多」 overflow menu (MoreActionsMenu) and return the
 * menu locator (role=menu, name 更多账号操作). Items: 复制账号 / 调整分成 / 编辑资料 / 删除账号.
 */
export async function openMoreMenu(page: Page): Promise<Locator> {
  const trigger = page.locator('main').getByRole('button', { name: '更多', exact: true }).first();
  await trigger.click();
  const menu = page.getByRole('menu', { name: '更多账号操作' });
  await expect(menu).toBeVisible();
  return menu;
}

/** Click an item in the account-detail 「更多」 menu by its visible label. */
export async function clickMoreAction(page: Page, label: string): Promise<void> {
  const menu = await openMoreMenu(page);
  await menu.getByRole('menuitem', { name: label }).click();
}

/**
 * Close all visible toasts. (Phase 4: toasts moved top-center below the top bar, so they
 * no longer overlap sheet footers; tests still dismiss them before sheet submits for
 * deterministic screenshots/assertions.)
 */
export async function dismissToasts(page: Page): Promise<void> {
  const closeButtons = page.getByRole('button', { name: '关闭通知' });
  for (let i = 0; i < 8; i += 1) {
    if ((await closeButtons.count()) === 0) return;
    await closeButtons.first().click({ timeout: 800 }).catch(() => undefined);
  }
}

/** Assert the shell's top bar shows the given section label. */
export async function expectSection(page: Page, section: string): Promise<void> {
  await expect(page.locator('header').first()).toContainText(section);
}

/** Assert the ErrorBoundary did not catch a render error on this page. */
export async function expectNoRenderError(page: Page): Promise<void> {
  await expect(page.getByText('页面渲染出现异常')).toHaveCount(0);
  await expect(page.locator('main [role="alert"]', { hasText: '页面渲染出现异常' })).toHaveCount(0);
}
