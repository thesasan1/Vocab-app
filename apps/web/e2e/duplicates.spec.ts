import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addEntry, signUp } from './helpers';

test('typing a term shows saved entries that are the same, another form, or similar (D-054)', async ({ page }) => {
  await signUp(page);
  await addEntry(page, 'break the ice', { meaningFa: 'یخ را شکستن' });

  await page.goto('/notebook/new');
  const main = page.getByRole('main');
  const term = page.getByLabel('Expression', { exact: true });

  await term.fill('Broke the ice');
  const hint = main.getByTestId('duplicate-hint');
  await expect(hint).toContainText('Already in your notebook');
  await expect(hint).toContainText('another form');
  await expect(hint.getByRole('link', { name: 'break the ice' })).toBeVisible();

  await term.fill('break the ice tonight');
  await expect(hint).toContainText('Similar entries in your notebook');
  await hint.getByRole('button', { name: 'Ask AI if it’s the same' }).click();
  await expect(hint).toContainText('AI: same item');
  const axe = await new AxeBuilder({ page }).include('[data-testid="duplicate-hint"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Unrelated terms clear the hint; saving is never blocked by it
  await term.fill('on the same page');
  await expect(hint).toHaveCount(0);
  await term.fill('break the ice tonight');
  await expect(hint).toBeVisible();
  await page.getByRole('button', { name: 'Save to notebook' }).click();
  await expect(page).toHaveURL(/created=1/);
});
