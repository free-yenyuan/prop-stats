import process from 'node:process';
import { defineConfig } from '@playwright/test';

/**
 * PropStats Playwright config (owned by the qa-release track).
 *
 * Default profile — in-browser mock mode (no backend needed):
 *   npx playwright test --project=chrome-mock
 *   -> Playwright starts its own Vite dev server on http://127.0.0.1:5173
 *      with VITE_API_MODE unset and VITE_FX_AUTO=0 (no live FX network calls;
 *      the daily auto-rate tests stub the 3 provider URLs explicitly).
 *
 * Second profile — real HTTP backend (`server` binary on 127.0.0.1:8787):
 *   PW_API_MODE=http npx playwright test --project=chrome-http
 *   (on Windows cmd:  set PW_API_MODE=http&& npx playwright test --project=chrome-http)
 *   - runs Vite on its own port 5174 with VITE_API_MODE=http and --bypass-lock,
 *     so it never collides with (or reuses) a mock-mode dev server on 5173
 *   - starts the backend unless PW_SKIP_BACKEND=1 (already running)
 *   - backend command default: `cargo run -p propstats-server -- --port 8787
 *     --db :memory: --reset` (fresh in-memory DB per Playwright run)
 *   - tests tagged `@http` run only in this profile, in a single worker
 *     (serial) because they share that one server DB; all other specs are
 *     mock-only and never run here.
 *   - override backend command with PW_BACKEND_CMD (if you pass your own
 *     command, make sure it listens on PW_BACKEND_URL and starts with an empty
 *     DB, e.g. `--db :memory:`), backend URL with PW_BACKEND_URL, app URL with
 *     PW_BASE_URL.
 *
 * Uses the installed Google Chrome (`channel: 'chrome'`); browsers are never
 * downloaded.
 */

const API_MODE: 'mock' | 'http' = process.env.PW_API_MODE === 'http' ? 'http' : 'mock';
const IS_HTTP = API_MODE === 'http';

const DEFAULT_APP_PORT = IS_HTTP ? '5174' : '5173';
const BASE_URL = process.env.PW_BASE_URL ?? `http://127.0.0.1:${DEFAULT_APP_PORT}`;
const BACKEND_URL = process.env.PW_BACKEND_URL ?? 'http://127.0.0.1:8787';
const APP_PORT = new URL(BASE_URL).port || DEFAULT_APP_PORT;
const BACKEND_PORT = new URL(BACKEND_URL).port || '8787';

const BACKEND_CMD =
  process.env.PW_BACKEND_CMD ??
  `cargo run -p propstats-server -- --port ${BACKEND_PORT} --db :memory: --reset`;
const SKIP_BACKEND = process.env.PW_SKIP_BACKEND === '1';

const inheritedEnv: Record<string, string> = Object.fromEntries(
  Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
);

const frontendServer = {
  command: `npm run dev -- --host 127.0.0.1 --port ${APP_PORT} --strictPort${IS_HTTP ? ' --bypass-lock' : ''}`,
  url: BASE_URL,
  // Both profiles start their own dev server so the deterministic env below
  // (VITE_FX_AUTO=0) is always in effect and tests never depend on a server
  // started by another track.
  reuseExistingServer: false,
  timeout: 120_000,
  env: {
    ...inheritedEnv,
    // Explicitly empty in mock mode so a stray VITE_API_MODE=http in the
    // parent shell cannot switch the app away from the mock adapter.
    VITE_API_MODE: IS_HTTP ? 'http' : '',
    // Disable App.tsx's mount/hourly/focus auto FX refresh in tests so the
    // default 7.2 fallback is deterministic; FX E2E tests stub provider URLs
    // and trigger refreshes through the UI.
    VITE_FX_AUTO: '0',
  },
  stdout: 'ignore' as const,
  stderr: 'pipe' as const,
};

const backendServer = {
  command: BACKEND_CMD,
  url: `${BACKEND_URL}/healthz`,
  reuseExistingServer: true,
  timeout: 180_000,
  env: {
    ...inheritedEnv,
    PROPSTATS_DB: process.env.PROPSTATS_DB ?? ':memory:',
  },
  stdout: 'ignore' as const,
  stderr: 'pipe' as const,
};

export default defineConfig({
  testDir: 'tests',
  outputDir: 'test-results',
  // HTTP tests share one server DB and must run in a single worker, in order.
  fullyParallel: !IS_HTTP,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI && !IS_HTTP ? 1 : 0,
  workers: IS_HTTP ? 1 : process.env.CI ? 2 : 4,
  timeout: IS_HTTP ? 45_000 : 30_000,
  expect: {
    timeout: 7_000,
  },
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  use: {
    baseURL: BASE_URL,
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    locale: 'zh-CN',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: IS_HTTP
    ? [
        {
          // Real-backend E2E: only tests tagged @http (tests/http-backend.spec.ts).
          name: 'chrome-http',
          grep: /@http/,
        },
      ]
    : [
        {
          // Mock feature specs + smoke; excludes the @http real-backend suite.
          name: 'chrome-mock',
          grepInvert: /@http/,
        },
      ],
  webServer: IS_HTTP
    ? [...(SKIP_BACKEND ? [] : [backendServer]), { ...frontendServer, reuseExistingServer: false }]
    : frontendServer,
});
