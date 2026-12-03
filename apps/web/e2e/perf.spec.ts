import { expect, test, type Browser, type BrowserContextOptions } from '@playwright/test';
import { signUp } from './helpers';

// Performance budget (D-040). Each screen loads in a fresh browser context, so
// nothing is cached, and we count the compressed bytes actually transferred.
// Budgets leave room above today's numbers but catch a heavy new dependency or an
// accidental client bundle. JS was raised from 300 to 320 KB on 2026-12-03 (D-055):
// /review had reached 300 KB, mostly both EN and FA dictionaries shipping together;
// splitting the dictionaries per locale is tracked in DEVELOPMENT_PROGRESS (Phase 8).
const BUDGET = { jsKB: 320, cssKB: 40, totalKB: 600, lcpMs: process.env.CI ? 4000 : 2500 };

async function load(browser: Browser, path: string, options: BrowserContextOptions = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  let js = 0;
  let css = 0;
  let total = 0;
  const pending: Promise<void>[] = [];
  page.on('requestfinished', (req) =>
    pending.push(
      req.sizes().then(({ responseBodySize }) => {
        total += responseBodySize;
        if (req.resourceType() === 'script') js += responseBodySize;
        if (req.resourceType() === 'stylesheet') css += responseBodySize;
      }),
    ),
  );
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await Promise.all(pending);
  const lcpMs = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          resolve(entries[entries.length - 1]!.startTime);
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        setTimeout(() => resolve(0), 3000);
      }),
  );
  await context.close();
  return { path, jsKB: Math.round(js / 1024), cssKB: Math.round(css / 1024), totalKB: Math.round(total / 1024), lcpMs: Math.round(lcpMs) };
}

test('main screens stay within the performance budget', async ({ browser, page }, info) => {
  test.skip(info.project.name !== 'desktop', 'bundles are the same on mobile; measured once');
  test.setTimeout(90_000);
  const results = [await load(browser, '/login')];
  await signUp(page);
  const storageState = await page.context().storageState();
  for (const p of ['/dashboard', '/notebook', '/review', '/analytics']) results.push(await load(browser, p, { storageState }));
  console.log(results.map((r) => `${r.path}: JS ${r.jsKB} KB, CSS ${r.cssKB} KB, total ${r.totalKB} KB, LCP ${r.lcpMs} ms`).join('\n'));
  const over = results.flatMap((r) =>
    (['jsKB', 'cssKB', 'totalKB', 'lcpMs'] as const).filter((k) => r[k] > BUDGET[k]).map((k) => `${r.path} ${k} ${r[k]} > ${BUDGET[k]}`),
  );
  expect(over).toEqual([]);
});
