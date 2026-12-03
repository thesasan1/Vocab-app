import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addEntry, makeDue, signUp } from './helpers';

// WCAG 2.1 A/AA checks with axe-core on every main screen, in both languages (D-038).
const PAGES = ['/dashboard', '/notebook', '/notebook/new', '/review', '/practice', '/analytics', '/notifications', '/settings', '/collections', '/inbox', '/assistant', '/privacy', '/terms', '/pricing'];

async function audit(page: import('@playwright/test').Page, where: string) {
  // Measure contrast on the settled page: entry animations fade content in, and a half-faded line reads as low contrast.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).map((a) => a.finished.catch(() => undefined)));
  });
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const found = r.violations.map((v) => `${where} ${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
  return found;
}

test('public pages have no WCAG A/AA violations', async ({ page }) => {
  const all: string[] = [];
  for (const p of ['/login', '/signup', '/forgot-password', '/privacy', '/terms', '/pricing']) {
    await page.goto(p);
    all.push(...(await audit(page, p)));
  }
  expect(all).toEqual([]);
});

for (const lang of ['en', 'fa'] as const) {
  test(`app screens have no WCAG A/AA violations (${lang})`, async ({ page }) => {
    test.setTimeout(120_000);
    const email = await signUp(page);
    await addEntry(page, 'look forward to', { meaningEn: 'to feel happy about something that will happen', meaningFa: 'مشتاقانه منتظر بودن' });
    await makeDue(email, 0);
    if (lang === 'fa') {
      await page.goto('/settings');
      await page.locator('main').getByRole('radio', { name: 'فارسی' }).click();
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    }
    const all: string[] = [];
    for (const p of PAGES) {
      await page.goto(p);
      await page.waitForLoadState('networkidle');
      all.push(...(await audit(page, `${lang} ${p}`)));
    }
    expect(all).toEqual([]);
  });
}

test('dark theme screens have no WCAG A/AA violations', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: 'dark' });
  const email = await signUp(page);
  await addEntry(page, 'look forward to', { meaningEn: 'to feel happy about something that will happen' });
  await makeDue(email, 0);
  const all: string[] = [];
  for (const p of ['/dashboard', '/notebook', '/review', '/analytics', '/settings']) {
    await page.goto(p);
    await page.waitForLoadState('networkidle');
    all.push(...(await audit(page, `dark ${p}`)));
  }
  expect(all).toEqual([]);
});
