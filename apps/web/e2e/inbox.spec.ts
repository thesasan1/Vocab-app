import { expect, test } from '@playwright/test';
import { signUp } from './helpers';

const TEXT = `Ross: We should put off the party.
Rachel: Someone has to break the ice with the new neighbours.
Joey: Let's just hang out here.`;

test('capture text, then approve, edit and approve the rest from the Learning Inbox', async ({ page }) => {
  await signUp(page);
  await page.goto('/inbox');
  const main = page.locator('main');
  await expect(main.getByRole('heading', { name: 'Your inbox is empty' })).toBeVisible();
  await main.getByLabel('Text to capture').fill(TEXT);
  await main.getByLabel('Where it’s from (optional)').fill('Friends S01E01');
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(main.getByText('Found 3 items.')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByTestId('inbox-item')).toHaveCount(3);
  // The mock marks "put off" as uncertain.
  await expect(main.getByTestId('inbox-item').filter({ hasText: 'put off' }).getByText('Check this')).toBeVisible();

  await main.getByRole('button', { name: 'Approve: put off' }).click();
  await expect(main.getByText('“put off” added to your notebook.')).toBeVisible();
  await expect(main.getByTestId('inbox-item')).toHaveCount(2);

  await main.getByRole('button', { name: 'Edit: break the ice' }).click();
  await main.getByLabel('Meaning (Persian)').fill('یخ را شکستن');
  await main.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(main.getByText('یخ را شکستن')).toBeVisible();

  await main.getByRole('button', { name: /Approve all/ }).click();
  await expect(main.getByText('2 items added to your notebook.')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Your inbox is empty' })).toBeVisible();

  await page.goto('/notebook');
  for (const term of ['put off', 'break the ice', 'hang out']) await expect(page.locator('main').getByText(term, { exact: true }).first()).toBeVisible();

  // The same text again is recognised, not read twice.
  await page.goto('/inbox');
  await main.getByLabel('Text to capture').fill(TEXT);
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(main.getByText('You already captured this text.')).toBeVisible();
});

test('automation levels, regenerate, and Quick Add drafts (D-052)', async ({ page }) => {
  await signUp(page);
  const main = page.locator('main');

  // Smart: confident items are grouped and approved in one tap.
  await page.goto('/settings#automation');
  const section = page.getByTestId('automation');
  await section.getByLabel('Smart').check();
  await section.getByLabel('Required confidence').selectOption({ label: '80%' });
  await section.getByRole('button', { name: 'Save automation' }).click();
  await expect(section.getByRole('status')).toHaveText('Saved.');

  await page.goto('/inbox');
  await main.getByLabel('Text to capture').fill(TEXT);
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(main.getByRole('heading', { name: 'Confident (2)' })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('heading', { name: 'Needs a look (1)' })).toBeVisible();
  await main.getByRole('button', { name: 'Regenerate: put off' }).click();
  await expect(main.getByText('New AI details for “put off”.')).toBeVisible();
  await main.getByRole('button', { name: /Approve confident/ }).click();
  await expect(main.getByText('2 items added to your notebook.')).toBeVisible();
  await main.getByRole('button', { name: 'Saved' }).click();
  await expect(main.getByTestId('inbox-item')).toHaveCount(2);

  // Highly automated: a confident item is saved without a tap.
  await page.goto('/settings#automation');
  await section.getByLabel('Highly automated').check();
  await section.getByRole('button', { name: 'Save automation' }).click();
  await expect(section.getByRole('status')).toHaveText('Saved.');
  await page.goto('/inbox');
  await main.getByLabel('Text to capture').fill('Okay, let’s call it a day.');
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(main.getByText('Found 1 item. 1 saved to your notebook automatically.')).toBeVisible({ timeout: 15_000 });

  // Quick Add: save just the term for later.
  await page.goto('/notebook/new');
  await main.getByLabel('Expression', { exact: true }).fill('on the fence');
  await main.getByRole('button', { name: 'Save to inbox for later' }).click();
  await expect(main.getByText('“on the fence” is waiting in your Learning Inbox.')).toBeVisible();
  await page.goto('/inbox');
  await expect(main.getByTestId('inbox-item').filter({ hasText: 'on the fence' }).getByText('Quick Add draft')).toBeVisible();
});

test('suggests collections for a capture and files the items only when asked (D-056)', async ({ page }) => {
  await signUp(page);
  const main = page.locator('main');
  await page.goto('/inbox');
  // A new series: the suggestion offers to create the whole chain
  await main.getByLabel('Text to capture').fill(TEXT);
  await main.getByLabel('Where it’s from (optional)').fill('Friends S01E03');
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(main.getByText('Found 3 items.')).toBeVisible({ timeout: 15_000 });
  const card = main.getByTestId('collection-suggestion');
  await expect(card.getByRole('heading', { name: 'Suggested collections' })).toBeVisible();
  const createBox = card.getByRole('checkbox', { name: /Create Friends › Season 1 › Episode 3/ });
  await expect(createBox).toBeChecked();
  await card.getByRole('button', { name: 'Add to these collections' }).click();
  await expect(main.getByText('Filed 3 items.')).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(main.getByTestId('inbox-item').first().getByText('Friends › Season 1 › Episode 3')).toBeVisible();

  // The next episode: the show and season exist, so only "Episode 4" is new
  await main.getByLabel('Text to capture').fill("Joey: Let's hang out at the coffee house.");
  await main.getByLabel('Where it’s from (optional)').fill('Friends S01E04');
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(card.getByRole('checkbox', { name: 'Friends › Season 1', exact: true })).toBeChecked();
  await expect(card.getByRole('checkbox', { name: /Create Friends › Season 1 › Episode 4/ })).not.toBeChecked();
});

test('imports a subtitle file into the Learning Inbox (D-057)', async ({ page }) => {
  await signUp(page);
  await page.goto('/inbox');
  const main = page.locator('main');
  await main.getByLabel('Or import a file').setInputFiles({
    name: 'Friends.S01E05.srt',
    mimeType: 'application/x-subrip',
    buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\n<i>We should put off the party.</i>\n\n2\n00:00:03,000 --> 00:00:04,000\nLet’s just hang out.\n'),
  });
  await expect(main.getByText('Importing “Friends.S01E05.srt”. The text box is ignored.')).toBeVisible();
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(main.getByText('Found 2 items.')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByTestId('inbox-item')).toHaveCount(2);
  await expect(main.getByTestId('inbox-item').first().getByText('From Friends S01E05')).toBeVisible();
  await expect(main.getByTestId('inbox-item').first().getByText('We should put off the party.')).toBeVisible();

  await main.getByLabel('Or import a file').setInputFiles({ name: 'slides.key', mimeType: 'application/octet-stream', buffer: Buffer.from('keynote') });
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(main.getByText('This kind of file can’t be imported yet. Use TXT, SRT, VTT, CSV, PDF, DOCX or XLSX.')).toBeVisible();
});

/** A one-page PDF with a text layer, built by hand so the test needs no fixture file. */
function onePagePdf(lines: string[]): Buffer {
  const stream = `BT /F1 12 Tf 72 720 Td 16 TL ${lines.map((l) => `(${l}) Tj T*`).join(' ')} ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

test('imports a PDF into the Learning Inbox (D-058)', async ({ page }) => {
  await signUp(page);
  await page.goto('/inbox');
  const main = page.locator('main');
  await main.getByLabel('Or import a file').setInputFiles({ name: 'Lesson 7.pdf', mimeType: 'application/pdf', buffer: onePagePdf(['We should put off the meeting.', 'Someone has to break the ice.']) });
  await main.getByRole('button', { name: 'Find items' }).click();
  await expect(main.getByText('Found 2 items.')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByTestId('inbox-item').first().getByText('From Lesson 7')).toBeVisible();
  await expect(main.getByTestId('inbox-item').first().getByText('We should put off the meeting.')).toBeVisible();
});
