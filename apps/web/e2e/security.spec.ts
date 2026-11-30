import { expect, test } from '@playwright/test';
import { addEntry, signUp } from './helpers';

test('pages work under the Content-Security-Policy with no violations', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/Content.Security.Policy|Refused to (load|execute|connect|apply)/i.test(m.text())) violations.push(m.text());
  });
  const res = await page.goto('/login');
  expect(res?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  await signUp(page);
  await addEntry(page, 'a piece of cake', { meaningEn: 'very easy' });
  for (const path of ['/dashboard', '/notebook', '/review', '/practice', '/analytics', '/settings']) {
    await page.goto(path);
    await expect(page.getByRole('main')).toBeVisible();
  }
  expect(violations).toEqual([]);
});

test('API responses carry a request id, and errors include it', async ({ request }) => {
  const res = await request.get('/api/v1/vocabulary');
  expect(res.status()).toBe(401);
  const id = res.headers()['x-request-id'];
  expect(id).toBeTruthy();
  expect((await res.json()).error.requestId).toBe(id);
});

test('readiness endpoint for uptime monitors checks the web app and the API together', async ({ request }) => {
  const res = await request.get('/readyz');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok' });
  expect((await request.get('/healthz')).status()).toBe(200);
});
