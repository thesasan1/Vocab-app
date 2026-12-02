import { expect, test } from '@playwright/test';
import { signUp } from './helpers';

const TEXT = `Ross: We should put off the party.
Rachel: Someone has to break the ice with the new neighbours.
Joey: Let's just hang out here.`;

test('capture text, then approve, edit and approve the rest from the Learning Inbox', async ({ page }) => {
  await signUp(page);
  await page.goto('/inbox');
  const main = page.locator('main');
  await expect(main.getByRole('heading', { name: 'Your inbox is empty' })).toBeVisible();
  await main.getByLabel('Text to capture').fill(TEXT);
  await main.getByLabel('Where it’s from (optional)').fill('Friends S01E01');
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(main.getByText('Found 3 items.')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByTestId('inbox-item')).toHaveCount(3);
  // The mock marks "put off" as uncertain.
  await expect(main.getByTestId('inbox-item').filter({ hasText: 'put off' }).getByText('Check this')).toBeVisible();

  await main.getByRole('button', { name: 'Approve: put off' }).click();
  await expect(main.getByText('“put off” added to your notebook.')).toBeVisible();
  await expect(main.getByTestId('inbox-item')).toHaveCount(2);

  await main.getByRole('button', { name: 'Edit: break the ice' }).click();
  await main.getByLabel('Meaning (Persian)').fill('یخ را شکستن');
  await main.getByRole('button', { name: 'Save' }).click();
  await expect(main.getByText('یخ را شکستن')).toBeVisible();

  await main.getByRole('button', { name: /Approve all/ }).click();
  await expect(main.getByText('2 items added to your notebook.')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Your inbox is empty' })).toBeVisible();

  await page.goto('/notebook');
  for (const term of ['put off', 'break the ice', 'hang out']) await expect(page.locator('main').getByText(term, { exact: true }).first()).toBeVisible();

  // The same text again is recognised, not read twice.
  await page.goto('/inbox');
  await main.getByLabel('Text to capture').fill(TEXT);
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(main.getByText('You already captured this text.')).toBeVisible();
});
