import { expect, test } from '@playwright/test';
import { PASSWORD } from './helpers';
import { randomUUID } from 'node:crypto';

test('switching to Persian flips direction, translates, and follows the account to a new device', async ({ page, browser }) => {
  await page.goto('/login');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await page.getByRole('radio', { name: 'فارسی' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
  await expect(page.getByRole('heading', { name: 'خوش برگشتید' })).toBeVisible();

  // Server renders Persian from the first byte after a reload (cookie).
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: 'خوش برگشتید' })).toBeVisible();

  // Sign up in Persian
  const email = `e2e-${randomUUID()}@example.com`;
  await page.goto('/signup');
  await page.getByLabel('ایمیل').fill('not-an-email');
  await page.getByRole('button', { name: 'ساخت حساب' }).click();
  await expect(page.getByText('یک ایمیل معتبر وارد کنید.')).toBeVisible();
  await page.getByLabel('نام').fill('سارا');
  await page.getByLabel('ایمیل').fill(email);
  await page.getByLabel('رمز عبور').fill(PASSWORD);
  await page.getByRole('button', { name: 'ساخت حساب' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1 })).toContainText('سارا');
  await expect(main.getByText('همه‌چیز مرور شده')).toBeVisible();

  // An English entry inside the Persian UI keeps its own direction
  await page.goto('/notebook/new');
  await page.locator('input[name=term]').fill('a piece of cake');
  await page.locator('[name="data.meaningFa"]').fill('خیلی آسان');
  await page.getByRole('button', { name: 'ذخیره در دفترچه' }).click();
  await expect(page).toHaveURL(/created=1/);
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('a piece of cake');
  await expect(main.getByRole('heading', { level: 1 })).toHaveAttribute('dir', 'ltr');
  await expect(main.getByText('سررسید فردا')).toBeVisible();
  await expect(main.getByText('به دفترچه اضافه شد')).toBeVisible();

  // Settings save the choice to the account (switch away and back to trigger a save)
  await page.goto('/settings');
  await main.getByRole('radio', { name: 'English' }).click();
  await expect(main.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await main.getByRole('radio', { name: 'فارسی' }).click();
  await expect(main.getByRole('heading', { name: 'تنظیمات' })).toBeVisible();

  // A fresh device with no language cookie follows the account after sign-in
  const ctx = await browser.newContext({ timezoneId: 'UTC' });
  const other = await ctx.newPage();
  await other.goto('/login');
  await expect(other.locator('html')).toHaveAttribute('lang', 'en');
  await other.getByLabel('Email').fill(email);
  await other.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(other.getByRole('main').getByText('همه‌چیز مرور شده')).toBeVisible();
  await ctx.close();
});
