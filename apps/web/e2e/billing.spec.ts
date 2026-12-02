import { expect, test } from '@playwright/test';
import { signUp } from './helpers';

test('pricing shows Free and Pro, with a currency switch', async ({ page }) => {
  await page.goto('/pricing');
  await expect(page.getByRole('heading', { name: 'Simple, honest pricing' })).toBeVisible();
  const region = page.getByRole('radiogroup', { name: 'Pay in' });
  // Local requests have no country, so the default is US dollars.
  await expect(region.getByRole('radio', { name: 'US dollars' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('pro-price')).toHaveText('$39.99');
  await page.getByRole('radiogroup', { name: 'Billing period' }).getByRole('radio', { name: /1 month/ }).click();
  await expect(page.getByTestId('pro-price')).toHaveText('$4.99');
  await region.getByRole('radio', { name: 'Toman (Iran)' }).click();
  await expect(page.getByTestId('pro-price')).toHaveText('99,000 toman');
  await expect(page.getByRole('link', { name: 'Start free trial' }).first()).toHaveAttribute('href', '/signup');
});

test('a new account is on a Pro trial, shown in settings', async ({ page }) => {
  await signUp(page);
  await page.goto('/settings');
  const plan = page.getByTestId('plan');
  await expect(plan.getByText('Pro trial', { exact: true })).toBeVisible();
  await expect(plan.getByTestId('plan-status')).toContainText('14 days of your free Pro trial left');
  await expect(plan.getByText('0 · unlimited')).toBeVisible();
  await plan.getByRole('link', { name: 'See plans' }).click();
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByRole('button', { name: 'Upgrade to Pro' })).toBeDisabled();
  await expect(page.getByText('Online payment opens soon.')).toBeVisible();
});
