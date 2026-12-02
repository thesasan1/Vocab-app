import { expect, test } from '@playwright/test';
import { PASSWORD, signUp } from './helpers';

test('profile and learning preferences are saved', async ({ page }) => {
  await signUp(page, 'Sara');
  await page.goto('/settings');
  const main = page.getByRole('main');

  const profile = main.getByTestId('profile');
  await profile.getByLabel('Name').fill('Sara Ahmadi');
  await profile.getByRole('button', { name: 'Save name' }).click();
  await expect(profile.getByRole('status')).toHaveText('Saved.');

  const prefs = main.getByTestId('preferences');
  await prefs.getByLabel('Daily review goal').fill('0');
  await prefs.getByRole('button', { name: 'Save preferences' }).click();
  await expect(prefs.getByLabel('Daily review goal')).toHaveAttribute('aria-invalid', 'true');
  await prefs.getByLabel('Daily review goal').fill('25');
  await prefs.getByLabel('Default category for Quick Add').selectOption('phrasal_verbs');
  await prefs.getByLabel('Time zone').selectOption('Asia/Tehran');
  await prefs.getByRole('button', { name: 'Save preferences' }).click();
  await expect(prefs.getByRole('status')).toHaveText('Saved.');

  // Persisted: reload shows the saved values, the greeting uses the new name, and Quick Add starts on the default category
  await page.reload();
  await expect(prefs.getByLabel('Daily review goal')).toHaveValue('25');
  await expect(prefs.getByLabel('Time zone')).toHaveValue('Asia/Tehran');
  await page.goto('/dashboard');
  await expect(main.getByRole('heading', { level: 1 })).toContainText('Sara');
  await page.goto('/notebook/new');
  await expect(page.getByLabel('Phrasal verb', { exact: true })).toBeVisible();
});

test('changing the password signs out other devices; devices can be signed out', async ({ page, browser }) => {
  const email = await signUp(page);

  // A second device
  const ctx = await browser.newContext({ timezoneId: 'UTC' });
  const other = await ctx.newPage();
  await other.goto('/login');
  await other.getByLabel('Email').fill(email);
  await other.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other).toHaveURL(/\/dashboard$/);

  await page.goto('/settings');
  const devices = page.getByRole('main').getByTestId('devices');
  await expect(devices.getByRole('listitem')).toHaveCount(2);
  await expect(devices.getByText('This device')).toBeVisible();

  // Sign the other device out from here
  await devices.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(devices.getByRole('listitem')).toHaveCount(1);
  await expect(devices.getByText('No other devices are signed in.')).toBeVisible();
  await other.goto('/notebook');
  await expect(other).toHaveURL(/\/login/);

  // Password change: wrong current password, then success
  const pw = page.getByRole('main').getByTestId('password');
  await pw.getByLabel('Current password').fill('not my password');
  await pw.getByLabel('New password').fill('a brand new passphrase');
  await pw.getByLabel('Confirm password').fill('a brand new passphrase');
  await pw.getByRole('button', { name: 'Change password' }).click();
  await expect(pw.getByText('That password isn’t right.')).toBeVisible();
  await pw.getByLabel('Current password').fill(PASSWORD);
  await pw.getByLabel('New password').fill('a brand new passphrase');
  await pw.getByLabel('Confirm password').fill('a brand new passphrase');
  await pw.getByRole('button', { name: 'Change password' }).click();
  await expect(pw.getByText('Password changed.')).toBeVisible();

  // The old password no longer works on another device; the new one does
  await other.goto('/login');
  await other.getByLabel('Email').fill(email);
  await other.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other.getByRole('main').getByRole('alert')).toContainText('don’t match');
  await other.getByLabel('Password', { exact: true }).fill('a brand new passphrase');
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other).toHaveURL(/\/dashboard$/);
  await ctx.close();
});

test('deleting the account requires the password and DELETE, then it is gone', async ({ page }) => {
  const email = await signUp(page);
  await page.goto('/settings');
  const danger = page.getByRole('main').getByTestId('delete-account');
  await danger.getByRole('button', { name: 'Delete my account' }).click();
  await danger.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await danger.getByLabel('Type DELETE to confirm').fill('delete');
  await danger.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(danger.getByText('Type DELETE in capital letters.')).toBeVisible();
  await danger.getByLabel('Password', { exact: true }).fill('wrong password');
  await danger.getByLabel('Type DELETE to confirm').fill('DELETE');
  await danger.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(danger.getByText('That password isn’t right.')).toBeVisible();
  await danger.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await danger.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page).toHaveURL(/\/signup\?deleted=1$/);
  await expect(page.getByRole('main').getByRole('status')).toContainText('deleted');

  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('don’t match');
});

test('reminder preferences are saved and quiet hours need both times', async ({ page }) => {
  await signUp(page);
  await page.goto('/settings');
  const r = page.getByRole('main').getByTestId('reminders');
  await r.getByLabel('Reminder time').fill('19:30');
  await r.getByLabel('Quiet hours start').fill('23:00');
  await r.getByRole('button', { name: 'Save reminders' }).click();
  await expect(r.getByText('Set both times, or leave both empty.')).toBeVisible();
  await r.getByLabel('Quiet hours end').fill('07:00');
  await r.getByRole('button', { name: 'Save reminders' }).click();
  await expect(r.getByRole('status')).toHaveText('Saved.');
  await page.reload();
  await expect(r.getByLabel('Reminder time')).toHaveValue('19:30');
  await expect(r.getByLabel('Quiet hours end')).toHaveValue('07:00');
  // No VAPID keys in the test environment: the push control explains instead of offering a broken switch
  await expect(r.getByTestId('push')).toContainText('aren’t set up on this server');
});

test('reminder days and per-type notification channels are saved', async ({ page }) => {
  await signUp(page);
  await page.goto('/settings');
  const main = page.getByRole('main');
  const r = main.getByTestId('reminders');
  const days = r.getByTestId('reminder-days');
  await expect(days.getByRole('checkbox')).toHaveCount(7);
  await days.getByRole('checkbox', { name: 'Sat' }).uncheck();
  await r.getByRole('button', { name: 'Save reminders' }).click();
  await expect(r.getByRole('status')).toHaveText('Saved.');

  const n = main.getByTestId('notifications');
  await expect(n.getByRole('checkbox', { name: 'Daily review: In app' })).toBeChecked();
  await expect(n.getByRole('checkbox', { name: 'Nothing due: In app' })).not.toBeChecked();
  // Email needs a confirmed address first
  await expect(n.getByRole('checkbox', { name: 'Streak: Email' })).toBeDisabled();
  await expect(n.getByText('Confirm your email address')).toBeVisible();
  await n.getByRole('checkbox', { name: 'Nothing due: In app' }).check();
  await n.getByRole('checkbox', { name: 'Streak: Push' }).uncheck();
  await n.getByRole('button', { name: 'Save notifications' }).click();
  await expect(n.getByRole('status')).toHaveText('Saved.');

  await page.reload();
  await expect(days.getByRole('checkbox', { name: 'Sat' })).not.toBeChecked();
  await expect(days.getByRole('checkbox', { name: 'Mon' })).toBeChecked();
  await expect(n.getByRole('checkbox', { name: 'Nothing due: In app' })).toBeChecked();
  await expect(n.getByRole('checkbox', { name: 'Streak: Push' })).not.toBeChecked();
});

test('notification settings read naturally in Persian, with the week starting on Saturday', async ({ page }) => {
  await signUp(page);
  await page.goto('/settings');
  const main = page.getByRole('main');
  await main.getByRole('radio', { name: 'فارسی' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const days = main.getByTestId('reminder-days').getByRole('checkbox');
  await expect(days.first()).toHaveAccessibleName('شنبه');
  await expect(main.getByTestId('notifications').getByRole('checkbox', { name: 'مرور روزانه: درون برنامه' })).toBeChecked();
});

test('section links jump through the long settings page', async ({ page }) => {
  await signUp(page);
  await page.goto('/settings');
  const nav = page.getByRole('navigation', { name: 'Settings sections' });
  await expect(nav.getByRole('link', { name: 'Profile' })).toHaveAttribute('aria-current', 'true');
  await nav.getByRole('link', { name: 'Devices' }).click();
  await expect(page).toHaveURL(/#devices$/);
  await expect(page.getByTestId('devices')).toBeInViewport();
  await expect(nav.getByRole('link', { name: 'Devices' })).toHaveAttribute('aria-current', 'true');
  // The reminder toggle is still a plain checkbox for assistive tech.
  await expect(page.getByTestId('reminders').getByRole('checkbox', { name: 'Daily review reminder' })).toBeChecked();
});
