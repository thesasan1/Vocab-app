import { expect, test } from '@playwright/test';
import { signUp } from './helpers';

test('sign-up links to the terms and privacy policy, readable signed out', async ({ page }) => {
  await page.goto('/signup');
  const agree = page.getByTestId('legal-agree');
  await expect(agree).toContainText('By creating an account, you agree to the Terms of use and the Privacy policy.');
  await agree.getByRole('link', { name: 'Terms of use' }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeVisible();
  await expect(page.getByTestId('legal-draft')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'AI suggestions' })).toBeVisible();

  await page.getByRole('main').getByRole('link', { name: 'Privacy policy' }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible();
  await expect(page.getByText('Last updated: November 30, 2026')).toBeVisible();
  await expect(page.getByText(/OpenRouter/)).toBeVisible();

  // Persian, right to left, with a Solar Hijri date in Persian digits.
  await page.getByRole('radio', { name: 'فارسی' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1, name: 'سیاست حریم خصوصی' })).toBeVisible();
  await expect(page.getByText(/آخرین به‌روزرسانی: .*۱۴۰۵/)).toBeVisible();
});

test('settings links to both documents', async ({ page }) => {
  await signUp(page);
  await page.goto('/settings');
  const about = page.getByTestId('legal');
  await expect(about.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy');
  await about.getByRole('link', { name: 'Terms of use' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeVisible();
});
