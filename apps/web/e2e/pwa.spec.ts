import { expect, test } from '@playwright/test';

test('manifest is valid and installable', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ short_name: 'Vocab', start_url: '/dashboard', display: 'standalone' });
  const sizes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
  for (const icon of m.icons) expect((await request.get(icon.src)).headers()['content-type']).toBe('image/png');
  expect(sizes).toEqual(expect.arrayContaining(['192x192:maskable']));
});

test('every icon the app references is served', async ({ request, page }) => {
  await page.goto('/login');
  const hrefs = await page.locator('link[rel~="icon"], link[rel="apple-touch-icon"]').evaluateAll((els) => els.map((e) => (e as HTMLLinkElement).getAttribute('href')!));
  expect(hrefs).toEqual(expect.arrayContaining(['/icons/favicon-16.png', '/icons/favicon-32.png', '/icons/icon.svg', '/icons/apple-touch-icon.png']));
  for (const href of [...hrefs, '/favicon.ico', '/icons/badge-96.png', '/icons/icon-any.svg']) {
    const res = await request.get(href.split('?')[0]!);
    expect(res.status(), href).toBe(200);
  }
  // The in-app logo is the same mark, not a placeholder letter.
  await expect(page.locator('img[src="/icons/icon-any.svg"]').first()).toBeAttached();
});

test('the service worker serves the offline page and never caches API data', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'service worker assertions use Chromium');
  await page.goto('/login');
  const sw = await page.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    return r.active?.scriptURL ?? null;
  });
  expect(sw).toMatch(/\/sw\.js$/);
  // Reload so the page is controlled, then let the precache finish.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect.poll(() => page.evaluate(async () => !!(await caches.match('/offline')))).toBe(true);

  await context.setOffline(true);
  await page.goto('/notebook').catch(() => undefined);
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
  await context.setOffline(false);

  const cachedApi = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) for (const req of await (await caches.open(name)).keys()) urls.push(new URL(req.url).pathname);
    return urls.filter((u) => u.startsWith('/api/'));
  });
  expect(cachedApi).toEqual([]);
});
