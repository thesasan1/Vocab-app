import { expect, test } from '@playwright/test';
import { addEntry, signUp } from './helpers';

test('practice: modes unlock from the notebook, a quiz checks answers, and shows a score', async ({ page }) => {
  await signUp(page);
  const main = page.getByRole('main');
  await page.goto('/practice');
  await expect(main.getByTestId('mode-meaning_choice')).toContainText('Add 4 more to unlock');
  await expect(main.getByTestId('mode-correct_version').getByRole('button', { name: 'Start' })).toBeDisabled();

  await addEntry(page, 'He go home every day.', { correctSentence: 'He goes home every day.' }, 'Common Mistakes');
  await addEntry(page, 'She don’t like tea.', { correctSentence: 'She doesn’t like tea.' }, 'Common Mistakes');
  await page.goto('/practice');
  await expect(main.getByTestId('mode-correct_version')).toContainText('2 ready');
  await main.getByTestId('mode-correct_version').getByRole('button', { name: 'Start' }).click();

  const group = main.getByRole('group', { name: 'Which sentence is correct?' });
  await expect(main.getByText('Question 1 of 2')).toBeVisible();
  // First question: answer correctly
  const right = group.getByRole('button', { name: /goes home|doesn’t like/ });
  await right.click();
  await expect(main.getByText('Correct!')).toBeVisible();
  await main.getByRole('button', { name: 'Next' }).click();
  // Second question: answer wrongly
  await expect(main.getByText('Question 2 of 2')).toBeVisible();
  await group.getByRole('button', { name: /He go home|She don’t like/ }).click();
  await expect(main.getByText('Not quite. The answer is:')).toBeVisible();
  await main.getByRole('button', { name: 'See results' }).click();
  await expect(main.getByTestId('score')).toHaveText('1 of 2 correct');

  // Practice never touches the review schedule: nothing is due today
  await page.goto('/review');
  await expect(main.getByRole('heading', { name: 'All caught up' })).toBeVisible();
});

test('practice: write a sentence and get (mock) AI feedback', async ({ page }) => {
  await signUp(page);
  await addEntry(page, 'put off', { explanationEn: 'postpone' }, 'Phrasal Verbs');
  const main = page.getByRole('main');
  await page.goto('/practice');
  await main.getByTestId('mode-sentence').getByRole('button', { name: 'Start' }).click();
  const card = main.getByTestId('sentence-practice');
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('put off');

  await card.getByLabel('Your sentence').fill('We delayed the meeting.');
  await card.getByRole('button', { name: 'Check my sentence' }).click();
  const fb = card.getByTestId('feedback');
  await expect(fb).toContainText('Not quite');
  await expect(fb).toContainText('Suggested version');
  await expect(fb).toContainText('Mock AI');

  await card.getByRole('button', { name: 'Try again' }).click();
  await card.getByLabel('Your sentence').fill('We put off the meeting until Friday.');
  await card.getByRole('button', { name: 'Check my sentence' }).click();
  await expect(fb).toContainText('Correct and natural');
  await expect(fb).not.toContainText('Suggested version');
});
