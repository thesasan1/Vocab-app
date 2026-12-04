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
  // One scroll only: the panel itself never scrolls; the conversation does when it is long.
  expect(await dialog.evaluate((d) => d.scrollTop === 0 && d.scrollHeight <= d.clientHeight + 1)).toBe(true);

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

test('a quiz in the chat, insights, and an entry change confirmed with old and new values (D-060)', async ({ page }) => {
  test.setTimeout(60_000);
  await signUp(page);
  for (const [term, meaningEn] of <[string, string][]>[['break the ice', 'start a conversation'], ['call it a day', 'stop working'], ['hit the sack', 'go to bed'], ['under the weather', 'a little ill']]) {
    await addEntry(page, term, { meaningEn });
  }
  // On the last entry's page: change its meaning through the assistant.
  await page.getByTestId('assistant-launcher').click();
  const dialog = page.getByRole('dialog', { name: 'Learning assistant' });
  await dialog.getByLabel('Message the assistant').fill('set the meaning of this to "feeling slightly sick"');
  await dialog.getByRole('button', { name: 'Send' }).click();
  const action = dialog.getByTestId('assistant-action');
  await expect(action.getByText('under the weather · meaningEn: “a little ill” → “feeling slightly sick”')).toBeVisible({ timeout: 15_000 });
  await action.getByRole('button', { name: 'Confirm' }).click();
  await expect(action.getByText('Done')).toBeVisible();

  await page.goto('/assistant');
  const main = page.locator('main');
  await main.getByLabel('Message the assistant').fill('analyze my recent mistakes');
  await main.getByLabel('Message the assistant').press('Enter');
  await expect(main.getByText('No reviews in this period yet.')).toBeVisible({ timeout: 15_000 });

  await main.getByLabel('Message the assistant').fill('give me a quiz');
  await main.getByLabel('Message the assistant').press('Enter');
  const quiz = main.getByTestId('assistant-quiz');
  await expect(quiz.getByText('Question 1 of 4')).toBeVisible({ timeout: 15_000 });
  for (let i = 1; i <= 4; i++) {
    await quiz.getByRole('group', { name: `Question ${i} of 4` }).getByRole('button').first().click();
  }
  await expect(quiz.getByText(/of 4 correct\. Quizzes don’t change your review schedule\./)).toBeVisible();
});

test('the assistant shows Markdown, keeps the input free, and switches theme or opens pages (D-061)', async ({ page }) => {
  await signUp(page);
  await page.goto('/assistant');
  const main = page.locator('main');
  const input = main.getByLabel('Message the assistant');

  await input.fill('markdown demo');
  await input.press('Enter');
  // The message shows at once and the input is cleared and still usable while the reply comes.
  await expect(main.getByRole('log').getByText('markdown demo')).toBeVisible();
  await expect(input).toHaveValue('');
  await expect(input).toBeEnabled();
  const log = main.getByRole('log');
  await expect(log.locator('strong', { hasText: 'put off' })).toBeVisible({ timeout: 15_000 });
  await expect(log.getByRole('heading', { name: 'Tips' })).toBeVisible();
  await expect(log.locator('code', { hasText: 'put sth off' })).toBeVisible();
  await expect(log.getByText('**')).toHaveCount(0);

  await input.fill('switch to dark theme');
  await input.press('Enter');
  await expect(main.getByTestId('assistant-app').getByText('Theme: Dark')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('html')).toHaveClass(/dark/);
  await main.getByTestId('assistant-app').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);

  await input.fill('open the page to add a new word');
  await input.press('Enter');
  await expect(page).toHaveURL(/\/notebook\/new$/, { timeout: 15_000 });
});
