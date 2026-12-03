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
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

  // Unrelated terms clear the hint; saving is never blocked by it
  await term.fill('on the same page');
  await expect(hint).toHaveCount(0);
  await term.fill('break the ice tonight');
  await expect(hint).toBeVisible();
  await page.getByRole('button', { name: 'Save to notebook' }).click();
  await expect(page).toHaveURL(/created=1/);
});

test('add my example to the existing entry, then merge a duplicate into it (D-055)', async ({ page }) => {
  await signUp(page);
  await addEntry(page, 'break the ice', { meaningFa: 'یخ را شکستن' });
  const targetUrl = new URL(page.url()).pathname;
  await addEntry(page, 'broke the ice', { meaningFa: 'یخ را شکست', example: 'He broke the ice at dinner.' });
  const sourceUrl = new URL(page.url()).pathname;

  // A third one: instead of saving, add its example to the existing entry
  await page.goto('/notebook/new');
  await page.getByLabel('Expression', { exact: true }).fill('breaking the ice');
  await page.locator('[name="data.example"]').fill('Breaking the ice is hard.');
  const hint = page.getByRole('main').getByTestId('duplicate-hint');
  await hint.getByRole('button', { name: 'Add my example there' }).first().click();
  await expect(page.getByRole('main').getByText('Example added to the existing entry.')).toBeVisible();
  await expect(page.getByRole('main').getByText('Breaking the ice is hard.')).toBeVisible();

  // Merge "broke the ice" into this entry from "Possible duplicates"
  const main = page.getByRole('main');
  await page.goto(targetUrl);
  await expect(main.getByRole('heading', { name: 'Possible duplicates' })).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('section[aria-labelledby="dupes-title"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  await main.getByRole('button', { name: 'Merge into this entry: broke the ice' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Merge into this entry' }).click();
  await expect(main.getByRole('status').filter({ hasText: 'Merged “broke the ice” into this entry' })).toBeVisible();
  await expect(main.getByText('He broke the ice at dinner.').first()).toBeVisible(); // its example filled the empty field
  await expect(main.locator('#timeline-title + div').getByText('Merged “broke the ice” into this entry')).toBeVisible();
  await page.goto(sourceUrl);
  await expect(main.getByRole('heading', { name: 'Entry not found' })).toBeVisible();
});
