import { expect, test } from '@playwright/test';
import { addEntry, signUp } from './helpers';

test('the assistant adds an entry only after confirmation, and searches the notebook (D-059)', async ({ page }) => {
  await signUp(page);
  await page.goto('/assistant');
  const main = page.locator('main');
  await expect(main.getByRole('heading', { level: 1, name: 'AI Assistant' })).toBeVisible();

  await main.getByRole('button', { name: 'Add “it’s not my cup of tea” to my vocabulary' }).click();
  const action = main.getByTestId('assistant-action');
  await expect(action.getByText('Waiting for you')).toBeVisible({ timeout: 15_000 });
  await expect(action.getByText('it’s not my cup of tea (expressions)')).toBeVisible();
  await action.getByRole('button', { name: 'Confirm' }).click();
  await expect(action.getByText('Done')).toBeVisible();
  await expect(main.getByText('Mock AI')).toBeVisible();

  await main.getByLabel('Message the assistant').fill('find "cup of tea"');
  await main.getByLabel('Message the assistant').press('Enter');
  await expect(main.getByRole('log').getByRole('link', { name: 'it’s not my cup of tea' })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('log').getByText('1 item')).toBeVisible();

  // The chat is kept and listed.
  await page.reload();
  await expect(main.getByRole('log').getByRole('link', { name: 'it’s not my cup of tea' })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Recent chats' }).getByRole('button').first()).toBeVisible();

  await action.getByRole('link', { name: 'Open entry' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'it’s not my cup of tea' })).toBeVisible();
});

test('the assistant opens on any page and knows the entry you are looking at (D-059)', async ({ page }) => {
  await signUp(page);
  await addEntry(page, 'call it a day');
  await page.getByRole('heading', { level: 1, name: 'call it a day' }).waitFor();
  await page.getByTestId('assistant-launcher').click();
  const dialog = page.getByRole('dialog', { name: 'Learning assistant' });
  await expect(dialog.getByText('Using this page')).toBeVisible();
  await dialog.getByLabel('Message the assistant').fill('what does this mean?');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.getByText('[Mock] "call it a day" is used in everyday speech.')).toBeVisible({ timeout: 15_000 });

  await dialog.getByLabel('Message the assistant').fill('start a review');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await dialog.getByRole('link', { name: 'Start review' }).click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(page.getByTestId('assistant-launcher')).toHaveCount(0);
});

test('the assistant answers in Persian with Persian numbers (D-059)', async ({ page, context }) => {
  await signUp(page);
  await context.addCookies([{ name: 'vocab_locale', value: 'fa', url: 'http://localhost:3100' }]);
  await page.goto('/assistant');
  const main = page.locator('main');
  await main.getByRole('button', { name: 'پیشرفت من چطور است؟' }).click();
  await expect(main.getByText('[Mock] وضعیت شما این است.')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('log').getByText('در دفترچه')).toBeVisible();
  await expect(main.getByRole('log').getByText('۰').first()).toBeVisible();
});
