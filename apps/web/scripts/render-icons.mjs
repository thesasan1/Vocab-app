/**
 * Renders the PNG app icons from the SVG sources in public/icons with headless Chromium,
 * so gradients, shadows and strokes match what browsers draw.
 * Run from apps/web:  node scripts/render-icons.mjs   (needs `npx playwright install chromium`)
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, '..', 'public', 'icons');
const jobs = [
  ['icon.svg', 'favicon-16.png', 16],
  ['icon.svg', 'favicon-32.png', 32],
  ['icon.svg', 'favicon-48.png', 48],
  ['apple.svg', 'apple-touch-icon.png', 180],
  ['icon-any.svg', 'icon-192.png', 192],
  ['icon-any.svg', 'icon-512.png', 512],
  ['maskable.svg', 'maskable-192.png', 192],
  ['maskable.svg', 'maskable-512.png', 512],
  ['badge.svg', 'badge-96.png', 96],
];

const browser = await chromium.launch();
for (const [src, out, size] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const data = Buffer.from(readFileSync(join(dir, src))).toString('base64');
  await page.setContent(`<body style="margin:0;background:transparent"><img style="display:block;width:${size}px;height:${size}px" src="data:image/svg+xml;base64,${data}"></body>`);
  await page.locator('img').evaluate((img) => img.decode());
  await page.screenshot({ path: join(dir, out), omitBackground: true });
  await page.close();
  console.log(`${out} ${size}x${size}`);
}
await browser.close();

// favicon.ico (16/32/48) for browsers that ask for /favicon.ico; needs ImageMagick if present.
try {
  execFileSync('magick', [join(dir, 'favicon-16.png'), join(dir, 'favicon-32.png'), join(dir, 'favicon-48.png'), join(import.meta.dirname, '..', 'src', 'app', 'favicon.ico')]);
  console.log('src/app/favicon.ico');
} catch {
  console.log('ImageMagick not found: favicon.ico not rebuilt');
}
