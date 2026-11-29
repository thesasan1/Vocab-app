import { expect, test, type Page } from '@playwright/test';
import { addEntry, makeDue, signUp } from './helpers';

async function reviewAllRemembered(page: Page) {
  const main = page.getByRole('main');
  await page.goto('/review');
  await main.getByRole('button', { name: 'Start review' }).click();
  await main.getByRole('button', { name: /Show answer/ }).click();
  await main.getByRole('button', { name: /^Remembered/ }).click();
  await expect(main.getByRole('heading', { name: 'Session complete' })).toBeVisible();
}

test('five remembered stages lead to a mastery check, then the Archive', async ({ page }) => {
  test.slow();
  const email = await signUp(page);
  await addEntry(page, 'figure out', { meaningFa: 'فهمیدن، پی بردن', explanationEn: 'to understand or solve' }, 'Phrasal Verbs');
  const main = page.getByRole('main');

  for (let stage = 1; stage <= 5; stage++) {
    expect(await makeDue(email)).toBe(1);
    await reviewAllRemembered(page);
  }

  // The summary and the dashboard point to the mastery check
  await expect(main.getByText('Finished their cycle: confirm mastery')).toBeVisible();
  await page.goto('/dashboard');
  await expect(main.getByText('Ready for a mastery check')).toBeVisible();
  await main.getByRole('link', { name: 'figure out' }).click();

  // Entry page: the check enforces every criterion and a real sentence
  await expect(main.getByRole('heading', { name: 'Ready for your mastery check' })).toBeVisible();
  await main.getByRole('button', { name: 'Confirm mastery and archive' }).click();
  await expect(main.getByText('Confirm each point honestly')).toBeVisible();
  await expect(main.getByText('Write a sentence that uses it.')).toBeVisible();

  await main.getByLabel(/Recall the meaning/).check();
  await main.getByLabel(/Explain how it’s built/).check();
  await main.getByLabel(/Use it naturally/).check();
  await main.getByLabel('Write a new sentence of your own using it').fill('figure out');
  await main.getByRole('button', { name: 'Confirm mastery and archive' }).click();
  await expect(main.getByText('Use at least three words.')).toBeVisible();

  await main.getByLabel('Write a new sentence of your own using it').fill('I finally figured out why the build was failing.');
  await main.getByRole('button', { name: 'Confirm mastery and archive' }).click();
  await expect(main.getByText('Mastery confirmed. It’s in your Archive now.')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Ready for your mastery check' })).toHaveCount(0);
  await expect(main.getByText('Archived', { exact: true })).toBeVisible();
  await expect(main.getByText('Archive check')).toBeVisible();
  await expect(main.getByText('Mastery confirmed', { exact: true })).toBeVisible();

  // It now lives in the Archive tab, and the dashboard prompt is gone
  await page.goto('/notebook?collection=archive');
  await expect(main.getByRole('list', { name: 'Entries' })).toContainText('figure out');
  await page.goto('/dashboard');
  await expect(main.getByText('All caught up')).toBeVisible();
  await expect(main.getByText('Ready for a mastery check')).toHaveCount(0);
});
