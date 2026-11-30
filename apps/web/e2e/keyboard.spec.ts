import { expect, test, type Page } from '@playwright/test';
import { addEntry, PASSWORD, signUp } from './helpers';
import { randomUUID } from 'node:crypto';

// Keyboard-only use (D-040): tab order, visible focus, skip link, dialogs and the mobile sheet.

/** Puts the keyboard focus at the very start of the document, as on a fresh page load. */
async function focusStart(page: Page) {
  await page.evaluate(() => {
    document.body.setAttribute('tabindex', '-1');
    document.body.focus();
    document.body.removeAttribute('tabindex');
  });
}

test('sign up with the keyboard only, in a logical tab order', async ({ page }) => {
  await page.goto('/signup');
  // The name field is focused on load; Tab then walks the form in reading order.
  await expect(page.getByLabel('Name')).toBeFocused();
  const order: string[] = ['name'];
  for (let i = 0; i < 10 && order.length < 4; i++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate(() => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement) return el.name;
      return el instanceof HTMLButtonElement && el.type === 'submit' ? 'submit' : '';
    });
    if (id && !order.includes(id)) order.push(id);
  }
  expect(order).toEqual(['name', 'email', 'password', 'submit']);

  await page.goto('/signup');
  await expect(page.getByLabel('Name')).toBeFocused();
  await page.keyboard.type('Sara Ahmadi');
  await page.keyboard.press('Tab');
  await page.keyboard.type(`e2e-${randomUUID()}@example.com`);
  await page.keyboard.press('Tab');
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('every focus stop in the app shows a visible focus indicator', async ({ page }) => {
  await signUp(page);
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');
  await focusStart(page);
  const missing: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
      const ring = cs.boxShadow !== 'none';
      const label = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`;
      return { label, visible: outline || ring };
    });
    if (!info || seen.has(info.label)) continue;
    seen.add(info.label);
    if (!info.visible) missing.push(info.label);
  }
  expect(seen.size).toBeGreaterThan(5);
  expect(missing).toEqual([]);
});

test('skip link moves focus to the main content', async ({ page }) => {
  await signUp(page);
  await page.goto('/notebook');
  await page.waitForLoadState('networkidle');
  await focusStart(page);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main')).toBeFocused();
});

test('delete dialog works by keyboard and gives focus back', async ({ page }) => {
  await signUp(page);
  await addEntry(page, 'keyboard only', { meaningEn: 'without a mouse' });
  await page.goto('/notebook');
  await page.locator('main').getByRole('link', { name: /keyboard only/ }).first().click();
  const del = page.locator('main').getByRole('button', { name: 'Delete entry' });
  await del.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect.poll(() => dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(del).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/notebook(\?|$)/);
});

test('mobile "More" sheet keeps focus inside and returns it on Escape', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone layout only');
  await signUp(page);
  await page.goto('/dashboard');
  const more = page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'More' });
  await more.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('Tab');
    expect(await sheet.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await sheet.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(more).toBeFocused();
});
