import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { MAIL_OUTBOX } from './mail';

export const PASSWORD = 'correct horse battery staple';

export async function signUp(page: Page, name = 'Sara Ahmadi') {
  const email = `e2e-${randomUUID()}@example.com`;
  await page.goto('/signup');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  return email;
}

/**
 * Test-only time travel: moves every pending review of this user's entries so
 * it falls due `daysOverdue` days before today (UTC, matching the browser's
 * timezone in playwright.config). Production code has no such path; the API's
 * own integration tests cover real scheduling.
 */
export async function makeDue(email: string, daysOverdue = 0) {
  const { Client } = await import('pg');
  const client = new Client({ connectionString: process.env.E2E_DATABASE_URL ?? 'postgresql://vocab:vocab@localhost:5432/vocab' });
  await client.connect();
  try {
    const res = await client.query(
      `UPDATE "ReviewSchedule" s
          SET "dueOn" = (now() AT TIME ZONE 'utc')::date - $2::int,
              "targetOn" = (now() AT TIME ZONE 'utc')::date - $2::int
         FROM "User" u
        WHERE u.id = s."userId" AND u.email = $1`,
      [email, daysOverdue],
    );
    return res.rowCount ?? 0;
  } finally {
    await client.end();
  }
}

export async function addEntry(page: Page, term: string, fields: Record<string, string> = {}, category?: string) {
  await page.goto('/notebook/new');
  if (category) await page.getByText(category, { exact: true }).click();
  await page.locator('input[name=term]').fill(term);
  for (const [k, v] of Object.entries(fields)) await page.locator(`[name="data.${k}"]`).fill(v);
  await page.getByRole('button', { name: 'Save to notebook' }).click();
  await expect(page).toHaveURL(/created=1/);
}

/** Test-only: inserts an in-app notification for a user (the scheduler itself is covered by API integration tests). */
export async function addNotification(email: string, title: string, body: string, link = '/review') {
  const { Client } = await import('pg');
  const client = new Client({ connectionString: process.env.E2E_DATABASE_URL ?? 'postgresql://vocab:vocab@localhost:5432/vocab' });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO "Notification" (id, "userId", type, title, body, link, "dedupeKey")
       SELECT gen_random_uuid(), u.id, 'SYSTEM', $2, $3, $4, 'E2E:' || gen_random_uuid() FROM "User" u WHERE u.email = $1`,
      [email, title, body, link],
    );
  } finally {
    await client.end();
  }
}

/** The newest link to `path` in an email sent to `to` (console mode writes them to MAIL_OUTBOX). Polls briefly. */
export async function emailLink(to: string, path: string): Promise<{ url: string; subject: string }> {
  for (let i = 0; i < 50; i++) {
    if (existsSync(MAIL_OUTBOX)) {
      const mails = readFileSync(MAIL_OUTBOX, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { to: string; subject: string; text: string });
      const m = mails.reverse().find((x) => x.to === to.toLowerCase() && x.text.includes(path));
      const url = m?.text.split(/\s+/).find((w) => w.includes(path));
      if (m && url) return { url, subject: m.subject };
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No email to ${to} with ${path}`);
}
