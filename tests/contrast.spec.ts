/**
 * Phase 4 contrast / readability check (mock profile).
 *  - --ink-3 token is #909CAC and reaches ≥ 6:1 on surface-1 / surface-2 (AA for 11px text).
 *  - Rendered .micro-label and small text-ink-3 samples in the UI meet ≥ 4.5:1 against their
 *    composited background.
 *  - Input placeholders are solid ink-3 (no opacity dimming) and meet ≥ 4.5:1.
 *  - --ink-4 (#4D5765) is not used as readable text anywhere on the page (decorative only).
 */
import { expect, test, type Page } from '@playwright/test';
import {
  attachDiagnostics,
  dialog,
  dismissToasts,
  navigateHash,
  openApp,
  resetMockState,
  waitForSettled,
} from './helpers';

type RGB = { r: number; g: number; b: number; a: number };

function parseColor(value: string): RGB | null {
  const v = value.trim().toLowerCase();
  if (v.startsWith('#')) {
    const hex = v.slice(1);
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    if (!/^[0-9a-f]{6}$/.test(full)) return null;
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
      a: 1,
    };
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(v);
  if (!m) return null;
  const parts = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length >= 4 ? parts[3] : 1 };
}

function composite(fg: RGB, bg: RGB): RGB {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function luminance(c: RGB): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

function contrastRatio(fg: RGB, bg: RGB): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

interface Sample {
  label: string;
  color: string;
  bg: string;
  fontSize: number;
  fontWeight: string;
  text: string;
}

/** Collect rendered text samples with their composited background colour. */
async function collectSamples(page: Page, selector: string, limit = 6): Promise<Sample[]> {
  return page.evaluate(
    ({ sel, max }) => {
      const parse = (v: string) => {
        const m = /^rgba?\(([^)]+)\)$/.exec(v.trim());
        if (!m) return null;
        const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
        return { r: p[0], g: p[1], b: p[2], a: p.length >= 4 ? p[3] : 1 };
      };
      const effectiveBg = (el: Element): string => {
        const layers: Array<{ r: number; g: number; b: number; a: number }> = [];
        let node: Element | null = el;
        while (node) {
          const cs = getComputedStyle(node);
          const bg = parse(cs.backgroundColor);
          if (bg && bg.a > 0) {
            layers.push(bg);
            if (bg.a >= 0.999) break;
          }
          node = node.parentElement;
        }
        let base = { r: 9, g: 11, b: 14, a: 1 }; // canvas fallback
        if (layers.length > 0 && layers[layers.length - 1].a >= 0.999) {
          base = layers.pop()!;
        }
        for (let i = layers.length - 1; i >= 0; i -= 1) {
          const fg = layers[i];
          base = {
            r: fg.r * fg.a + base.r * (1 - fg.a),
            g: fg.g * fg.a + base.g * (1 - fg.a),
            b: fg.b * fg.a + base.b * (1 - fg.a),
            a: 1,
          };
        }
        return `rgb(${Math.round(base.r)}, ${Math.round(base.g)}, ${Math.round(base.b)})`;
      };
      const out: Array<{
        label: string;
        color: string;
        bg: string;
        fontSize: number;
        fontWeight: string;
        text: string;
      }> = [];
      for (const el of Array.from(document.querySelectorAll(sel))) {
        const he = el as HTMLElement;
        const rect = he.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const cs = getComputedStyle(he);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        const text = (he.innerText ?? '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        out.push({
          label: sel,
          color: cs.color,
          bg: effectiveBg(he),
          fontSize: parseFloat(cs.fontSize),
          fontWeight: cs.fontWeight,
          text: text.slice(0, 40),
        });
        if (out.length >= max) break;
      }
      return out;
    },
    { sel: selector, max: limit },
  );
}

test.describe('Contrast & readability (mock)', () => {
  test('ink-3 token, micro-labels, small muted text and placeholders meet contrast targets; ink-4 not used for readable text', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    await openApp(page, '#/');
    await resetMockState(page);
    await waitForSettled(page);
    await page.locator('main').getByRole('button', { name: /载入示例数据/ }).first().click();
    await expect(page.locator('main').getByTestId('cash-net')).toBeVisible();
    await waitForSettled(page);
    await dismissToasts(page);

    /* ---------- 1. Tokens ---------- */
    const tokens = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      return {
        ink3: cs.getPropertyValue('--ink-3').trim().toLowerCase(),
        ink4: cs.getPropertyValue('--ink-4').trim().toLowerCase(),
        surface1: cs.getPropertyValue('--surface-1').trim().toLowerCase(),
        surface2: cs.getPropertyValue('--surface-2').trim().toLowerCase(),
      };
    });
    expect(tokens.ink3, '--ink-3 is the lightened #909CAC').toBe('#909cac');
    expect(tokens.ink4).toBe('#4d5765');
    expect(tokens.surface1).toBe('#0f141a');
    expect(tokens.surface2).toBe('#141b23');

    const ink3 = parseColor(tokens.ink3)!;
    const s1 = parseColor(tokens.surface1)!;
    const s2 = parseColor(tokens.surface2)!;
    const ratioS1 = contrastRatio(ink3, s1);
    const ratioS2 = contrastRatio(ink3, s2);
    expect(ratioS1, `ink-3 on surface-1 = ${ratioS1.toFixed(2)}:1`).toBeGreaterThanOrEqual(6.0);
    expect(ratioS2, `ink-3 on surface-2 = ${ratioS2.toFixed(2)}:1`).toBeGreaterThanOrEqual(6.0);
    expect(ratioS2, 'ink-3 on surface-2 ≈ 6.22:1 as documented').toBeGreaterThanOrEqual(6.1);
    expect(contrastRatio(parseColor(tokens.ink3)!, parseColor('#0f141a')!)).toBeGreaterThan(contrastRatio(
      parseColor('#6f7b8a')!, // old ink-3 from Phase 3 for comparison
      parseColor('#141b23')!,
    ));

    /* ---------- 2. Rendered .micro-label samples (all panels, not just the first) ---------- */
    const micros = await collectSamples(page, 'main .micro-label', 12);
    expect(micros.length, 'micro labels should be present on the dashboard').toBeGreaterThanOrEqual(6);
    for (const s of micros) {
      const fg = parseColor(s.color);
      const bg = parseColor(s.bg);
      expect(fg && bg, `parse colors for ${s.text}`).toBeTruthy();
      const ratio = contrastRatio(fg!, bg!);
      expect(ratio, `micro-label "${s.text}" (${s.color} on ${s.bg}) = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
    // Our KPI/panel micro labels use ink-3 on surface-1/surface-2 → ≥ 6:1.
    const microsOnPanel = micros.filter((m) => m.color === 'rgb(144, 156, 172)');
    expect(microsOnPanel.length).toBeGreaterThanOrEqual(4);
    for (const s of microsOnPanel) {
      const ratio = contrastRatio(parseColor(s.color)!, parseColor(s.bg)!);
      expect(ratio, `ink-3 micro-label "${s.text}" = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(6.0);
    }

    /* ---------- 3. Small text-ink-3 samples on account detail (dense data page) ---------- */
    await navigateHash(page, '#/accounts');
    await waitForSettled(page);
    await page.locator('main').getByRole('link', { name: 'Apex 50K' }).click();
    await expect(page.getByRole('heading', { name: 'Apex 50K', level: 1 })).toBeVisible();
    await waitForSettled(page);
    const smallMuted = await page.evaluate(() => {
      const parse = (v: string) => {
        const m = /^rgba?\(([^)]+)\)$/.exec(v.trim());
        if (!m) return null;
        const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
        return { r: p[0], g: p[1], b: p[2], a: p.length >= 4 ? p[3] : 1 };
      };
      const effBg = (el: Element): string => {
        const layers: Array<{ r: number; g: number; b: number; a: number }> = [];
        let node: Element | null = el;
        while (node) {
          const bg = parse(getComputedStyle(node).backgroundColor);
          if (bg && bg.a > 0) {
            layers.push(bg);
            if (bg.a >= 0.999) break;
          }
          node = node.parentElement;
        }
        let base = { r: 9, g: 11, b: 14, a: 1 };
        if (layers.length > 0 && layers[layers.length - 1].a >= 0.999) base = layers.pop()!;
        for (let i = layers.length - 1; i >= 0; i -= 1) {
          const fg = layers[i];
          base = { r: fg.r * fg.a + base.r * (1 - fg.a), g: fg.g * fg.a + base.g * (1 - fg.a), b: fg.b * fg.a + base.b * (1 - fg.a), a: 1 };
        }
        return `rgb(${Math.round(base.r)}, ${Math.round(base.g)}, ${Math.round(base.b)})`;
      };
      const out: Array<{ color: string; bg: string; size: number; text: string }> = [];
      for (const el of Array.from(document.querySelectorAll('main *'))) {
        const he = el as HTMLElement;
        const rect = he.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const cs = getComputedStyle(he);
        if (cs.color !== 'rgb(144, 156, 172)') continue;
        if (parseFloat(cs.fontSize) > 12.5 || parseFloat(cs.fontSize) < 10) continue;
        const ownText = Array.from(he.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent ?? '')
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!ownText) continue;
        out.push({ color: cs.color, bg: effBg(he), size: parseFloat(cs.fontSize), text: ownText.slice(0, 36) });
        if (out.length >= 12) break;
      }
      return out;
    });
    expect(smallMuted.length, 'small ink-3 text samples on the detail page').toBeGreaterThanOrEqual(5);
    for (const s of smallMuted) {
      const ratio = contrastRatio(parseColor(s.color)!, parseColor(s.bg)!);
      expect(ratio, `small ink-3 "${s.text}" (${s.size}px, ${s.color} on ${s.bg}) = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }

    /* ---------- 4. ink-4 (#4D5765) must not be used as readable text ---------- */
    const ink4Text = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of Array.from(document.querySelectorAll('body *'))) {
        const he = el as HTMLElement;
        const rect = he.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const cs = getComputedStyle(he);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        if (cs.color !== 'rgb(77, 87, 101)') continue;
        const ownText = Array.from(he.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent ?? '')
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!ownText) continue;
        out.push(`${he.tagName.toLowerCase()} "${ownText.slice(0, 30)}"`);
      }
      return out;
    });
    expect(ink4Text, `--ink-4 (#4D5765) is decorative-only; readable text using it: ${ink4Text.join(' | ')}`).toEqual([]);

    /* ---------- 5. Input placeholders are solid ink-3 and meet ≥ 4.5:1 ---------- */
    await navigateHash(page, '#/accounts?new=1');
    const dlg = dialog(page, '新建账号');
    await expect(dlg).toBeVisible();
    const placeholder = await dlg.evaluate((root) => {
      const parse = (v: string) => {
        const m = /^rgba?\(([^)]+)\)$/.exec(v.trim());
        if (!m) return null;
        const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
        return { r: p[0], g: p[1], b: p[2], a: p.length >= 4 ? p[3] : 1 };
      };
      const input = root.querySelector<HTMLInputElement>('input[placeholder="例如：Apex 50K #2"]');
      if (!input) return null;
      const ph = getComputedStyle(input, '::placeholder');
      // The input sits inside a Field shell with bg-surface-2; walk ancestors for an opaque bg.
      let node: Element | null = input;
      let bg = 'rgb(20, 27, 35)';
      while (node) {
        const c = parse(getComputedStyle(node).backgroundColor);
        if (c && c.a >= 0.999) {
          bg = `rgb(${c.r}, ${c.g}, ${c.b})`;
          break;
        }
        node = node.parentElement;
      }
      return {
        placeholderColor: ph.color,
        placeholderOpacity: ph.opacity,
        inputValue: input.value,
        bg,
        expected: getComputedStyle(document.documentElement).getPropertyValue('--ink-3').trim().toLowerCase(),
      };
    });
    expect(placeholder, 'new account sheet input placeholder').toBeTruthy();
    const phColor = parseColor(placeholder!.placeholderColor);
    expect(phColor, `placeholder color ${placeholder!.placeholderColor}`).toBeTruthy();
    // Solid ink-3: full alpha (no 70% opacity dimming) and equals --ink-3 #909CAC.
    expect(phColor!.a, 'placeholder is solid (alpha 1)').toBe(1);
    expect(Math.round(phColor!.r)).toBe(144);
    expect(Math.round(phColor!.g)).toBe(156);
    expect(Math.round(phColor!.b)).toBe(172);
    expect(placeholder!.placeholderOpacity).toBe('1');
    const phRatio = contrastRatio(phColor!, parseColor(placeholder!.bg)!);
    expect(phRatio, `placeholder ${placeholder!.placeholderColor} on ${placeholder!.bg} = ${phRatio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);

    await diag.attach(testInfo);
    diag.assertClean();
    diag.dispose();
  });
});
