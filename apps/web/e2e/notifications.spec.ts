import { expect, test } from '@playwright/test';
import { addEntry, addNotification, makeDue, signUp } from './helpers';

test('in-app notifications: badge, open to read, dismiss', async ({ page, isMobile }) => {
  const email = await signUp(page);
  await page.goto('/notifications');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'No notifications' })).toBeVisible();

  await addNotification(email, 'Time for your daily review', '2 items are waiting. A few minutes is enough.');
  await page.goto('/dashboard');
  if (isMobile) await expect(page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('button', { name: 'More' }).locator('span span')).toBeVisible();
  else await expect(page.getByLabel('1 unread')).toBeVisible();

  await page.goto('/notifications');
  const list = main.getByRole('list', { name: 'Notifications' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Unread');
  await list.getByRole('button', { name: /Time for your daily review/ }).click();
  await expect(page).toHaveURL(/\/review$/);

  await page.goto('/notifications');
  await expect(list).not.toContainText('Unread');
  await expect(main.getByRole('button', { name: 'Mark all as read' })).toHaveCount(0);
  await list.getByRole('button', { name: 'Dismiss' }).click();
  await expect(main.getByRole('heading', { name: 'No notifications' })).toBeVisible();
});

test('dashboard: today’s words, latest notifications and the reminder schedule', async ({ page }) => {
  const email = await signUp(page);
  const main = page.getByRole('main');
  await page.goto('/dashboard');
  await expect(main.getByTestId('dashboard-inbox')).toContainText('No new notifications');
  await expect(main.getByTestId('reminder-schedule')).toContainText('Daily reminder at 8:00 PM');
  await expect(main.getByTestId('today-reviews')).toHaveCount(0);

  await addEntry(page, 'a piece of cake', { meaningEn: 'very easy' });
  await addEntry(page, 'by and large', { meaningEn: 'generally' });
  await makeDue(email, 1);
  await addNotification(email, 'Welcome to Vocab', 'Your first words are ready to review.', '/review');
  await page.goto('/dashboard');
  const today = main.getByTestId('today-reviews');
  await expect(today).toContainText('a piece of cake');
  await expect(today).toContainText('by and large');
  await expect(today).not.toContainText('very easy'); // answers stay hidden

  const inbox = main.getByTestId('dashboard-inbox');
  await inbox.getByRole('button', { name: /Welcome to Vocab/ }).click();
  await expect(page).toHaveURL(/\/review$/);

  await page.goto('/dashboard');
  await main.getByTestId('reminder-schedule').getByRole('link', { name: 'Change' }).click();
  await expect(page).toHaveURL(/\/settings#reminders$/);
});
