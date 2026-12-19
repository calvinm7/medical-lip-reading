/* UI verification screenshots at iPhone size, one per theme and
   locale. The capture path itself is covered by scripts/e2e.mjs.
   Usage: node scripts/screenshot.mjs <outDir>
   Requires a server on :3000. */

import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const outDir = process.argv[2] ?? "shots";
mkdirSync(outDir, { recursive: true });

const base = "http://localhost:3000";
const vp = { width: 390, height: 844 };

const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});

async function shot(name, opts = {}, actions = null) {
  const ctx = await browser.newContext({
    viewport: vp,
    deviceScaleFactor: 2,
    colorScheme: opts.dark ? "dark" : "light",
    locale: opts.locale ?? "en-US",
    permissions: ["camera"],
  });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") console.log(`[console.error] ${m.text()}`);
  });
  page.on("pageerror", (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(base, { waitUntil: "networkidle" });
  if (actions) await actions(page);
  await page.screenshot({ path: `${outDir}/${name}.png` });
  console.log(`saved ${name}.png`);
  await ctx.close();
}

await shot("home-light", {});
await shot("home-dark", { dark: true });
await shot("home-es", { locale: "es-MX" });
await shot("menu-open", {}, async (page) => {
  await page.getByRole("button", { name: "About" }).click();
  await page.waitForTimeout(300);
});
await shot("camera-started", {}, async (page) => {
  await page.getByRole("button", { name: /Start camera/i }).click();
  await page.waitForTimeout(4000);
});

await browser.close();
