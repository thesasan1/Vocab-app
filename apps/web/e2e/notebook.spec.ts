import { expect, test } from '@playwright/test';
import { signUp } from './helpers';

test('add, find, edit and delete an entry', async ({ page }) => {
  await signUp(page);
  await page.goto('/notebook');
  await expect(page.getByRole('heading', { name: 'Your notebook is empty' })).toBeVisible();

  // Quick Add (expressions is the default category)
  await page.getByRole('main').getByRole('link', { name: 'Add your first entry' }).click();
  await expect(page).toHaveURL(/\/notebook\/new$/);
  await page.getByRole('button', { name: 'Save to notebook' }).click();
  await expect(page.getByLabel('Expression', { exact: true })).toHaveAttribute('aria-invalid', 'true');

  await page.getByLabel('Expression', { exact: true }).fill('a piece of cake');
  await page.getByLabel('Meaning (Persian)').fill('خیلی آسان');
  await page.getByLabel('Example sentence').fill('The exam was a piece of cake.');
  await page.getByRole('button', { name: 'More details' }).click();
  await page.getByLabel('Register').selectOption('informal');
  await page.getByLabel('Tags', { exact: true }).fill('Exams, daily');
  await page.getByRole('button', { name: 'Save to notebook' }).click();

  // Details page
  await expect(page).toHaveURL(/\/notebook\/[0-9a-f-]{36}\?created=1$/);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('a piece of cake');
  await expect(main.getByText('خیلی آسان')).toHaveAttribute('dir', 'rtl');
  await expect(main.getByText('Informal')).toBeVisible();
  await expect(main.getByText('Due tomorrow')).toBeVisible();
  await expect(main.getByText('Added to notebook')).toBeVisible();
  await expect(main.getByRole('link', { name: '#exams' })).toBeVisible();

  // Duplicate detection links to the existing entry
  await page.goto('/notebook/new');
  await page.getByLabel('Expression', { exact: true }).fill('A  Piece of Cake');
  await page.getByRole('button', { name: 'Save to notebook' }).click();
  await expect(main.getByRole('alert')).toContainText('already in your notebook');
  await main.getByRole('link', { name: 'Open the existing entry' }).click();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('a piece of cake');

  // Save and add another (phrasal verb)
  await page.goto('/notebook/new');
  await page.getByText('Phrasal Verbs').click();
  await page.getByLabel('Phrasal verb', { exact: true }).fill('put off');
  await page.getByLabel('Explanation (English)').fill('postpone');
  await page.getByRole('button', { name: 'Save and add another' }).click();
  await expect(main.getByRole('status')).toContainText('Saved “put off”');
  await expect(page.getByLabel('Phrasal verb', { exact: true })).toHaveValue('');

  // List, search, filters
  await page.goto('/notebook');
  const list = main.getByRole('list', { name: 'Entries' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await main.getByLabel('Search notebook').fill('postpone');
  await expect(page).toHaveURL(/q=postpone/);
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('put off');
  await main.getByLabel('Search notebook').fill('');
  await main.getByRole('button', { name: /#exams/ }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('a piece of cake');
  await main.getByRole('tab', { name: 'Archive' }).click();
  await expect(main.getByRole('heading', { name: 'No matches' })).toBeVisible();
  await main.getByRole('button', { name: 'Clear filters' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(2);

  // Edit
  await list.getByRole('link', { name: /a piece of cake/ }).click();
  await main.getByRole('link', { name: 'Edit' }).click();
  await expect(page.getByLabel('Register')).toHaveValue('informal');
  await page.getByLabel('Meaning (English)').fill('very easy');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(main.getByText('very easy').first()).toBeVisible();
  // The edit history shows what changed (D-053)
  await expect(main.getByText('Edited: Meaning (English)')).toBeVisible();
  await main.getByText('Show changes').click();
  await expect(main.locator('ins', { hasText: 'very easy' })).toBeVisible();

  // Delete
  await main.getByRole('button', { name: 'Delete entry' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/notebook$/);
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).not.toContainText('a piece of cake');
});

test('an unknown entry shows a not-found state', async ({ page }) => {
  await signUp(page);
  await page.goto('/notebook/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('heading', { name: 'Entry not found' })).toBeVisible();
});

test('notebook filters fit on a phone without cutting off their labels', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone layout only');
  await signUp(page);
  await page.goto('/notebook');
  // The filters render once the notebook query settles; wait for them instead of racing.
  await expect(page.locator('main select')).toHaveCount(3);
  const clipped = await page.locator('main select').evaluateAll((els) =>
    els.map((el) => {
      const s = el as HTMLSelectElement;
      const probe = document.createElement('span');
      probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${getComputedStyle(s).font}`;
      probe.textContent = s.options[s.selectedIndex]?.text ?? '';
      document.body.appendChild(probe);
      // text + padding + the native arrow (~24px) must fit in the box
      const fits = probe.offsetWidth + 24 + 24 <= s.clientWidth;
      probe.remove();
      return fits;
    }),
  );
  expect(clipped).toEqual([true, true, true]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
