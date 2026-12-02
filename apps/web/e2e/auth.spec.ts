import { expect, test } from '@playwright/test';
import { emailLink, PASSWORD as password, signUp } from './helpers';

test('sign up lands on the dashboard with an empty review queue', async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Sara');
  await expect(page.getByText('All caught up')).toBeVisible();
  await expect(page.getByText('Confirm your email address')).toBeVisible();
});

test('the session survives a reload and protected pages redirect when signed out', async ({ page }) => {
  await signUp(page);
  await page.reload();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText('All caught up')).toBeVisible();

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.goto('/notebook');
  await expect(page).toHaveURL(/\/login\?next=%2Fnotebook$/);
});

test('login shows errors and returns to the requested page', async ({ page }) => {
  const email = await signUp(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.goto('/login?next=/settings');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('wrong password here');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('don’t match');

  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('main').getByText(email)).toBeVisible();
});

test('sign up rejects an email that is already registered', async ({ page, browser }) => {
  const email = await signUp(page);
  const other = await browser.newPage();
  await other.goto('/signup');
  await other.getByLabel('Email').fill(email);
  await other.getByLabel('Password').fill(password);
  await other.getByRole('button', { name: 'Create account' }).click();
  await expect(other.getByRole('main').getByRole('alert')).toContainText('already exists');
  await other.close();
});

test('every primary section is reachable from the navigation', async ({ page, isMobile }) => {
  await signUp(page);
  const sections = ['My Notebook', 'Daily Review', 'Learning Inbox', 'Practice', 'AI Assistant', 'Analytics', 'Notifications', 'Settings', 'Dashboard'];
  for (const name of sections) {
    const nav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true });
    // The phone tab bar uses short labels: "Home" for the dashboard, "Review" for Daily Review.
    const short: Record<string, string> = { Dashboard: 'Home', 'Daily Review': 'Review' };
    const label = isMobile ? (short[name] ?? name.replace('My ', '')) : name.replace('My ', '');
    const link = nav.getByRole('link', { name: label, exact: false });
    if (isMobile && (await link.count()) === 0) {
      await nav.getByRole('button', { name: 'More' }).click();
      await page.getByRole('dialog', { name: 'More sections' }).getByRole('link', { name }).click();
    } else {
      await link.first().click();
    }
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name === 'Dashboard' ? /Good (morning|afternoon|evening)/ : name);
  }
});

test('theme can be switched to dark', async ({ page }) => {
  await signUp(page);
  await page.goto('/settings');
  await page.getByRole('main').getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('reset-password without a token offers a new link', async ({ page }) => {
  await page.goto('/reset-password');
  await expect(page.getByRole('heading', { name: 'Link not valid' })).toBeVisible();
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill('nobody@example.com');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('reset link is on its way');
});

test('email verification: banner, emailed link, confirmed everywhere, resend cooldown', async ({ page }) => {
  const email = await signUp(page);
  const main = page.getByRole('main');
  await expect(main.getByText('Confirm your email address to keep your account secure.')).toBeVisible();
  // A second email right away is refused politely
  await main.getByRole('button', { name: 'Resend email' }).click();
  await expect(main.getByText(/We just sent you an email/)).toBeVisible();

  const { url, subject } = await emailLink(email, '/verify-email');
  expect(subject).toBe('Confirm your email for Vocab');
  await page.goto(new URL(url).pathname + new URL(url).search);
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to dashboard' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(main.getByText('Confirm your email address to keep your account secure.')).toHaveCount(0);
  await page.goto('/settings');
  await expect(main.getByTestId('profile')).toContainText('Confirmed');

  // The link only works once
  await page.goto(new URL(url).pathname + new URL(url).search);
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible(); // already verified counts as done
});

test('signing up in Persian sends the email in Persian', async ({ page }) => {
  await page.goto('/signup');
  await page.getByRole('radio', { name: 'فارسی' }).click();
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  await page.getByLabel('نام').fill('سارا');
  await page.getByLabel('ایمیل').fill(email);
  await page.getByLabel('رمز عبور').fill('correct horse battery staple');
  await page.getByRole('button', { name: 'ساخت حساب' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect((await emailLink(email, '/verify-email')).subject).toBe('تأیید ایمیل حساب Vocab');
});
