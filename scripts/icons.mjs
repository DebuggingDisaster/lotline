// Erzeugt die PNG-Symbole aus den SVG-Vorlagen in public/ (einmalig, Ergebnis wird eingecheckt).
// Aufruf: node scripts/icons.mjs
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const jobs = [
  ['public/icon.svg', 'public/icon-192.png', 192, false],
  ['public/icon.svg', 'public/icon-512.png', 512, false],
  ['public/icon-maskable.svg', 'public/icon-maskable-512.png', 512, false],
  // Apple: ohne Transparenz, iOS rundet selbst ab.
  ['public/icon-maskable.svg', 'public/apple-touch-icon.png', 180, true],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [src, out, size] of jobs) {
  const svg = await readFile(src, 'utf8');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: out, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log(out);
}
await browser.close();
