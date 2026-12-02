import { expect, test, type Page } from '@playwright/test';
import { addEntry, makeDue, signUp } from './helpers';

async function createCollection(page: Page, name: string, opts: { icon?: string; parent?: string } = {}) {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill(name);
  if (opts.icon) await dialog.getByLabel('Icon').fill(opts.icon);
  if (opts.parent) await dialog.getByLabel('Inside').selectOption({ label: opts.parent });
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toBeHidden();
}

test('nested collections, one word in two collections, contexts, and safe delete', async ({ page }) => {
  await signUp(page);
  await page.goto('/collections');
  await expect(page.getByRole('heading', { name: 'No collections yet' })).toBeVisible();
  await page.getByRole('button', { name: 'New collection' }).first().click();
  await createCollection(page, 'Friends', { icon: '📺' });
  // The empty state (with its own "New collection" button) leaves once the list reloads.
  await expect(page.getByRole('heading', { name: 'No collections yet' })).toBeHidden();
  await page.getByRole('button', { name: 'New collection' }).click();
  await createCollection(page, 'Season 1', { parent: 'Friends' });
  await page.getByRole('button', { name: 'New collection' }).click();
  await createCollection(page, 'Daily English');

  const tree = page.getByTestId('collection-tree');
  await expect(tree.getByRole('link', { name: /Season 1/ })).toBeHidden();
  await tree.getByRole('button', { name: 'Expand Friends' }).click();
  await tree.getByRole('link', { name: /Season 1/ }).click();
  await expect(page.getByRole('navigation', { name: 'Collection path' })).toContainText('Friends');
  await expect(page.getByRole('heading', { level: 1, name: 'Season 1' })).toBeVisible();

  // A new word saved from here lands in this collection.
  await page.getByRole('link', { name: 'New word here' }).click();
  await expect(page.getByText('Saving into the collection “Season 1”.')).toBeVisible();
  await page.locator('input[name=term]').fill('get along with');
  await page.getByRole('button', { name: 'Save to notebook' }).click();
  await expect(page).toHaveURL(/created=1/);
  const cols = page.getByTestId('entry-collections');
  await expect(cols.getByRole('link', { name: 'Friends › Season 1' })).toBeVisible();

  // Add it to a second collection: still one word.
  await cols.getByRole('button', { name: 'Choose collections' }).click();
  await page.getByRole('dialog').getByLabel('Daily English').check();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(cols.getByRole('link', { name: 'Daily English' })).toBeVisible();

  // A context with where it was seen.
  await page.getByRole('button', { name: 'Add context' }).click();
  const ctx = page.getByRole('dialog');
  await ctx.getByLabel('Sentence').fill('We get along with them.');
  await ctx.getByLabel('Source').fill('Friends');
  await ctx.getByLabel('Season').fill('1');
  await ctx.getByLabel('Episode').fill('2');
  await ctx.getByLabel('Time (mm:ss)').fill('99');
  await ctx.getByRole('button', { name: 'Save' }).click();
  await expect(ctx.getByText('Use minutes:seconds, like 12:34.')).toBeVisible();
  await ctx.getByLabel('Time (mm:ss)').fill('12:34');
  await ctx.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('occurrences')).toContainText('S1 · E2 · 12:34');

  // Bulk add from the notebook into Daily English.
  await addEntry(page, 'hang out');
  await page.goto('/collections');
  await page.getByTestId('collection-tree').getByRole('link', { name: /Daily English/ }).click();
  await page.getByRole('button', { name: 'Add words' }).click();
  const add = page.getByRole('dialog');
  await expect(add.getByTestId('add-words-list').getByText('Already here')).toBeVisible();
  await add.getByRole('checkbox', { name: 'hang out' }).check();
  await add.getByRole('button', { name: 'Add 1' }).click();
  await expect(page.getByTestId('collection-entries').getByText('hang out')).toBeVisible();
  await page.getByRole('button', { name: 'Remove hang out from this collection' }).click();
  await expect(page.getByTestId('collection-entries').getByText('hang out')).toBeHidden();

  // Deleting Friends keeps the word.
  await page.goto('/collections');
  await page.getByTestId('collection-tree').getByRole('link', { name: /Friends/ }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/collections$/);
  await page.goto('/notebook');
  await expect(page.getByText('get along with')).toBeVisible();
});

test('collections read naturally in Persian', async ({ page }) => {
  await signUp(page);
  await page.goto('/settings');
  await page.locator('main').getByRole('radio', { name: 'فارسی' }).click();
  await page.goto('/collections');
  await expect(page.getByRole('heading', { name: 'هنوز کالکشنی ندارید' })).toBeVisible();
});

test('review and practise one collection; the review counts everywhere', async ({ page }) => {
  const email = await signUp(page);
  await page.goto('/collections');
  await page.getByRole('button', { name: 'New collection' }).first().click();
  await createCollection(page, 'Work');
  await page.getByTestId('collection-tree').getByRole('link', { name: /Work/ }).click();
  await page.getByRole('link', { name: 'New word here' }).click();
  await page.locator('input[name=term]').fill('touch base');
  await page.getByRole('button', { name: 'Save to notebook' }).click();
  await expect(page).toHaveURL(/created=1/);
  await addEntry(page, 'cut corners');
  await makeDue(email, 1);

  await page.goto('/collections');
  await page.getByTestId('collection-tree').getByRole('link', { name: /Work/ }).click();
  await page.getByRole('link', { name: /Review · 1 due/ }).click();
  const main = page.locator('main');
  await expect(main.getByTestId('scope-bar').getByRole('link', { name: 'Work' })).toBeVisible();
  await expect(main.getByText('1', { exact: true }).first()).toBeVisible();
  await main.getByRole('button', { name: 'Start review' }).click();
  await expect(main.getByRole('heading', { name: 'touch base' })).toBeVisible();
  await main.getByRole('button', { name: /Show answer/ }).click();
  await main.getByRole('button', { name: /^Remembered/ }).click();
  await expect(main.getByRole('heading', { name: 'Session complete' })).toBeVisible();

  // The full queue now holds only the other word.
  await main.getByTestId('scope-bar').getByRole('link', { name: 'Show everything' }).click();
  await expect(page).toHaveURL(/\/review$/);
  await main.getByRole('button', { name: 'Start review' }).click();
  await expect(main.getByRole('heading', { name: 'cut corners' })).toBeVisible();

  // Focus filters narrow the queue.
  await page.goto('/review?focus=difficult');
  await expect(main.getByRole('link', { name: 'Difficult' })).toHaveAttribute('aria-current', 'page');

  await page.goto('/collections');
  await page.getByTestId('collection-tree').getByRole('link', { name: /Work/ }).click();
  await main.getByRole('link', { name: 'Practice' }).click();
  await expect(main.getByTestId('scope-bar').getByRole('link', { name: 'Work' })).toBeVisible();
});
