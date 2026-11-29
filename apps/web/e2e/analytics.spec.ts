import { expect, test } from '@playwright/test';
import { addEntry, makeDue, signUp } from './helpers';

test('analytics: empty state, then streak, recall and hardest items after reviewing', async ({ page }) => {
  const email = await signUp(page);
  const main = page.getByRole('main');
  await page.goto('/analytics');
  await expect(main.getByRole('heading', { name: 'Your stats start with your first review' })).toBeVisible();
  await page.goto('/dashboard');
  await expect(main.getByTestId('streak-card')).toHaveCount(0);

  await addEntry(page, 'a piece of cake', { meaningEn: 'very easy' });
  await addEntry(page, 'by and large', { meaningEn: 'generally' });
  await makeDue(email, 1);

  await page.goto('/review');
  await main.getByRole('button', { name: 'Start review' }).click();
  await main.getByRole('button', { name: /Show answer/ }).click();
  await main.getByRole('button', { name: /^Remembered/ }).click();
  await expect(main.getByText('1 of 2 done')).toBeVisible();
  const second = (await main.getByRole('heading', { level: 1 }).textContent()) ?? '';
  await main.getByRole('button', { name: /Show answer/ }).click();
  await main.getByRole('button', { name: /^Forgotten/ }).click();
  await expect(main.getByRole('heading', { name: 'Session complete' })).toBeVisible();

  await page.goto('/analytics');
  await expect(main.getByTestId('streak')).toContainText('1 day');
  await expect(main.getByTestId('reviews30')).toContainText('2');
  await expect(main.getByTestId('retention')).toContainText('50%');
  await expect(main.getByTestId('by-category')).toContainText('Expressions & Collocations');
  await expect(main.getByTestId('hardest')).toContainText(second);
  await expect(main.getByRole('img', { name: /2 in total/ })).toBeVisible();

  await page.goto('/dashboard');
  await expect(main.getByTestId('streak-card')).toContainText('1 day');
});
