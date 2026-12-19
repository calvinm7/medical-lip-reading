/* Renders the app icon at the sizes iOS and the manifest need.
   The mark: transcript lines on the accent green, i.e. the words
   the app gives the patient. */

import { chromium } from "playwright";

const svg = (s) => `<!doctype html><meta charset="utf-8">
<body style="margin:0">
<svg width="${s}" height="${s}" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" fill="#0b935d"/>
  <rect x="128" y="168" width="256" height="42" rx="21" fill="#ffffff"/>
  <rect x="128" y="248" width="182" height="42" rx="21" fill="#ffffff" opacity="0.92"/>
  <rect x="128" y="328" width="118" height="42" rx="21" fill="#ffffff" opacity="0.8"/>
</svg></body>`;

const browser = await chromium.launch();
for (const [size, path] of [
  [512, "public/icon-512.png"],
  [192, "public/icon-192.png"],
  [180, "public/apple-touch-icon.png"],
]) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
  });
  await page.setContent(svg(size));
  await page.screenshot({ path });
  console.log(`wrote ${path}`);
  await page.close();
}
await browser.close();
