import { expect, test } from '@playwright/test';
import { signUp } from './helpers';

test('AI suggestions fill only empty fields, after review, and nothing is saved until the entry is', async ({ page }) => {
  await signUp(page);
  await page.goto('/notebook/new');
  const main = page.getByRole('main');
  const ai = main.getByTestId('ai-assist');

  // Needs a term first
  await ai.getByRole('button', { name: 'Suggest with AI' }).click();
  await expect(ai.getByRole('alert')).toContainText('Type the term first');

  await page.getByLabel('Expression', { exact: true }).fill('a piece of cake');
  await page.getByLabel('Meaning (Persian)').fill('خیلی آسان');
  await ai.getByRole('button', { name: 'Suggest with AI' }).click();

  const preview = ai.getByRole('region', { name: 'AI suggestions' });
  await expect(preview).toBeVisible();
  await expect(preview.getByText('Mock AI (development)')).toBeVisible();
  // What the learner wrote is never offered for replacement; pronunciation is never generated
  await expect(preview.getByText('Meaning (Persian)')).toHaveCount(0);
  await expect(preview.getByText('Pronunciation')).toHaveCount(0);
  await expect(preview.getByRole('checkbox', { name: /Meaning \(English\)/ })).toBeChecked();
  await preview.getByRole('checkbox', { name: /When to use it/ }).uncheck();
  await preview.getByRole('button', { name: 'Use selected' }).click();

  await expect(ai.getByRole('status')).toContainText('filled by AI');
  await expect(page.getByLabel('Meaning (Persian)')).toHaveValue('خیلی آسان');
  await expect(page.getByLabel('Meaning (English)')).toHaveValue(/\[Mock\] meaningEn/);
  await expect(page.getByLabel('Meaning (English)')).toHaveAttribute('data-ai', 'true');
  await expect(page.getByLabel('When to use it')).toHaveValue('');
  await expect(page.getByLabel('Register')).toHaveValue('neutral');

  // Editing a field clears its AI marker
  await page.getByLabel('Meaning (English)').fill('very easy');
  await expect(page.getByLabel('Meaning (English)')).not.toHaveAttribute('data-ai', 'true');

  // Asking again only offers what is still empty
  await ai.getByRole('button', { name: 'Suggest with AI' }).click();
  await expect(preview.getByRole('checkbox', { name: /When to use it/ })).toBeChecked();
  await expect(preview.getByRole('checkbox', { name: /Meaning \(English\)/ })).toHaveCount(0);
  await preview.getByRole('button', { name: 'Dismiss' }).click();
  await expect(preview).toHaveCount(0);

  await page.getByRole('button', { name: 'Save to notebook' }).click();
  await expect(page).toHaveURL(/created=1/);
  await expect(main.getByText('very easy')).toBeVisible();
  await expect(main.getByText('خیلی آسان')).toBeVisible();

  // Provenance (D-053): accepted AI fields are marked, edited ones say so, the learner's own are not
  const field = (name: string) => main.locator('dt', { hasText: name });
  await expect(field('Meaning (English)').getByText('AI, edited')).toBeVisible();
  await expect(field('Register').getByText('AI', { exact: true })).toBeVisible();
  await expect(field('Meaning (Persian)').getByText(/AI/)).toHaveCount(0);
});

test('the assistant works in Persian too', async ({ page, context }) => {
  await signUp(page);
  await context.addCookies([{ name: 'vocab_locale', value: 'fa', url: 'http://localhost:3100' }]);
  await page.goto('/notebook/new');
  const ai = page.getByRole('main').getByTestId('ai-assist');
  await page.locator('input[name=term]').fill('put off');
  await ai.getByRole('button', { name: 'پیشنهاد با هوش مصنوعی' }).click();
  await expect(ai.getByRole('region', { name: 'پیشنهادهای هوش مصنوعی' })).toBeVisible();
  await expect(ai.getByText('هوش مصنوعی آزمایشی (توسعه)')).toBeVisible();
});
