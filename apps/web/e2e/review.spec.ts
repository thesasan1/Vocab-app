import { expect, test } from '@playwright/test';
import { addEntry, makeDue, signUp } from './helpers';

test('nothing due shows the caught-up state', async ({ page }) => {
  await signUp(page);
  await page.goto('/review');
  await expect(page.getByRole('heading', { name: 'All caught up' })).toBeVisible();
});

test('a full review session: reveal, rate, pause, resume, summary', async ({ page }) => {
  const email = await signUp(page);
  await addEntry(page, 'a piece of cake', { meaningFa: 'خیلی آسان', meaningEn: 'very easy' });
  await addEntry(page, 'put off', { explanationEn: 'postpone' }, 'Phrasal Verbs');
  await addEntry(page, 'I am boring in this class.', { correctSentence: 'I am bored in this class.' }, 'Common Mistakes');
  expect(await makeDue(email, 2)).toBe(3);

  // Dashboard reflects the queue
  await page.goto('/dashboard');
  await expect(page.getByText('3 overdue')).toBeVisible();

  await page.goto('/review');
  const main = page.getByRole('main');
  await expect(main.getByText('items due')).toBeVisible();
  await main.getByRole('button', { name: 'Start review' }).click();

  // Card 1: answer hidden until revealed
  await expect(main.getByText('0 of 3 done')).toBeVisible();
  await expect(main.getByRole('group', { name: 'Rate your recall' })).toHaveCount(0);
  const firstTerm = await main.getByRole('heading', { level: 1 }).textContent();
  await main.getByRole('button', { name: /Show answer/ }).click();
  await main.getByRole('button', { name: /^Remembered/ }).click();
  await expect(main.getByText('1 of 3 done')).toBeVisible();
  await expect(main.getByRole('heading', { level: 1 })).not.toHaveText(firstTerm ?? '');

  // Card 2 via keyboard: Space reveals, 2 = Difficult
  await page.keyboard.press('Space');
  await expect(main.getByRole('group', { name: 'Rate your recall' })).toBeVisible();
  await page.keyboard.press('2');
  await expect(main.getByText('2 of 3 done')).toBeVisible();

  // Pause, leave, come back and resume
  await main.getByRole('button', { name: 'Pause' }).click();
  await expect(main.getByRole('heading', { name: 'Review paused' })).toBeVisible();
  await page.goto('/dashboard');
  await page.goto('/review');
  await main.getByRole('button', { name: /Start review|Resume/ }).click();
  await expect(main.getByText('2 of 3 done')).toBeVisible();

  // Card 3: Forgotten
  const lastTerm = (await main.getByRole('heading', { level: 1 }).textContent()) ?? '';
  await main.getByRole('button', { name: /Show answer/ }).click();
  await main.getByRole('button', { name: /^Forgotten/ }).click();

  await expect(main.getByRole('heading', { name: 'Session complete' })).toBeVisible();
  const summary = main.locator('dl');
  await expect(summary).toContainText('Remembered');
  await expect(summary.locator('dd')).toHaveText(['1', '1', '1']);

  // Coming back the same day: nothing left to review
  await page.goto('/review');
  await expect(main.getByRole('heading', { name: 'All caught up' })).toBeVisible();

  // The entry timeline recorded the outcome
  await page.goto(`/notebook?q=${encodeURIComponent(lastTerm)}`);
  await main.getByRole('list', { name: 'Entries' }).getByRole('link').first().click();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(lastTerm);
  await expect(main.getByText('Reviewed: Forgotten')).toBeVisible();
});
