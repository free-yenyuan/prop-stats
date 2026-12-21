/**
 * PropStats smoke spec — must stay green at every phase.
 *
 * Verified now (against the shell + whatever pages are implemented):
 *  - app boots with brand PropStats and the shell (sidebar/top bar/main) rendered
 *  - hash routes #/, #/accounts, #/cash, #/import, #/settings render a page
 *    heading or placeholder inside <main> without crashing the ErrorBoundary
 *  - unknown hash routes redirect to #/
 *  - no uncaught page errors or console errors (collected and attached to the report)
 *
 * Feature coverage lives in the dedicated specs (dashboard, accounts, settings-cash,
 * import, shell, http-backend); see docs/QA.md for the acceptance matrix.
 */
import { expect, test } from '@playwright/test';
import {
  attachDiagnostics,
  currentHash,
  expectNoRenderError,
  expectSection,
  navigateHash,
  openApp,
  resetMockState,
  ROUTES,
  waitForApp,
  waitForSettled,
} from './helpers';

test.describe('PropStats smoke', () => {
  test('app loads with brand PropStats, shell mounted, no browser errors', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page); // fresh mock state -> onboarding empty state
    await waitForApp(page);

    await expect(page).toHaveTitle(/PropStats/);
    // Brand wordmark lives in the sidebar (visible at the 1440x900 default viewport).
    await expect(page.locator('body')).toContainText('PropStats');
    await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible();
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('#root')).not.toBeEmpty();
    await expectNoRenderError(page);

    await diag.attach(testInfo);
    if (diag.failedRequests.length > 0) {
      testInfo.annotations.push({
        type: 'note',
        description: `Failed requests (reported, not fatal in smoke): ${diag.failedRequests.join(' | ')}`,
      });
    }
    diag.assertClean();
    diag.dispose();
  });

  for (const route of ROUTES) {
    test(`route ${route.hash} renders ${route.section} without crashing`, async ({ page }, testInfo) => {
      const diag = attachDiagnostics(page);
      await openApp(page, route.hash);
      await waitForSettled(page);

      // Hash route kept.
      await expect.poll(() => currentHash(page)).toBe(route.hash);
      // Top bar context label for the route.
      await expectSection(page, route.section);
      // Main region is visible and non-empty; no ErrorBoundary fallback.
      const main = page.locator('main');
      await expect(main).toBeVisible();
      await expect(main).not.toBeEmpty();
      await expectNoRenderError(page);

      // Either a real page heading (PageHeader h1) or the Phase-1 placeholder.
      const headingCount = await main.locator('h1').count();
      const placeholderCount = await main.locator('[data-placeholder]').count();
      const text = (await main.innerText()).trim();
      expect(
        headingCount > 0 || placeholderCount > 0 || text.length > 0,
        `main should show an h1, a data-placeholder, or readable content on ${route.hash}`,
      ).toBe(true);
      // Record which state the page is in so the report is honest about placeholders.
      testInfo.annotations.push({
        type: 'page-state',
        description:
          placeholderCount > 0
            ? 'placeholder'
            : headingCount > 0
              ? `heading: ${(await main.locator('h1').first().innerText()).trim()}`
              : 'content-without-h1',
      });

      await diag.attach(testInfo);
      diag.assertClean();
      diag.dispose();
    });
  }

  test('unknown hash route redirects to #/', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/this-route-does-not-exist');
    await expect.poll(() => currentHash(page)).toBe('#/');
    await expectSection(page, '总览');
    await expectNoRenderError(page);
    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });

  test('hash navigation between routes works without reload errors', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    for (const route of ROUTES) {
      await navigateHash(page, route.hash);
      await expect.poll(() => currentHash(page)).toBe(route.hash);
      await expectSection(page, route.section);
      await expectNoRenderError(page);
    }
    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
