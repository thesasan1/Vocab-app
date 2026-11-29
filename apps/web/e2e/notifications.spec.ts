import { expect, test } from '@playwright/test';
import { addNotification, signUp } from './helpers';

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
