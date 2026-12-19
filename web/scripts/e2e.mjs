/* End-to-end check of the real capture path against demo mode:
   Chromium plays the synthetic clip as its camera, BlazeFace
   finds the face, the hold button collects mouth crops, and the
   gzipped upload comes back through /api/decode. Nothing is
   stubbed inside the browser. Fails on any console error.

   Usage: node scripts/e2e.mjs [--out dir] [--clip file.y4m]
                               [--viewport WxH]
   Needs a server on :3000 (`npm run dev` or `npm start`).
   The default viewport is a phone, which is the bedside case;
   pass --viewport 1280x800 to run the same path on a laptop. */

import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i > -1 && args[i + 1] ? args[i + 1] : fallback;
};

const base = opt("--base", "http://localhost:3000");
const outDir = opt("--out", ".e2e");
const clip = opt("--clip", ".fixtures/talking-head.y4m");
const [vw, vh] = opt("--viewport", "390x844").split("x").map(Number);
const viewport = { width: vw, height: vh };
/* Long enough to clear MIN_FRAMES in the engine even when a
   headless or CI browser captures at a fraction of 25fps, and
   still under the engine's 8s cap. */
const HOLD_MS = 6000;
const SERVER_TIMEOUT_MS = 90_000;
const DECODE_TIMEOUT_MS = 30_000;
const HYDRATE_TIMEOUT_MS = 30_000;
/* One attempt at starting the camera: long enough for the 12MB
   detector fetch on a cold cache, short enough to retry twice. */
const RETRY_MS = 8_000;
/* Long enough for the colour transitions to land, so a shot taken
   right after a tap does not show the previous state. */
const SETTLE_MS = 400;

/* The first two entries of the English demo script, after phrase
   bank cleanup. Kept in step with lib/demo.ts by hand: an E2E
   that computed its own expectation would prove nothing. */
const FIRST_READING = "I'm thirsty";
const SECOND_ALTERNATE = "It hurts here";

let failures = 0;
function check(ok, what) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures += 1;
}

async function waitForServer() {
  const deadline = Date.now() + SERVER_TIMEOUT_MS;
  for (;;) {
    try {
      const res = await fetch(base);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    if (Date.now() > deadline) throw new Error(`no server at ${base}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

/* The markup is server rendered, so a click can land before React
   has attached its handlers and be swallowed. Retry until the
   button gives way. Repeat presses are harmless: the engine
   ignores a start while one is already in flight. */
async function startCamera(page) {
  const start = page.getByRole("button", { name: /Start camera/i });
  const deadline = Date.now() + HYDRATE_TIMEOUT_MS;
  for (;;) {
    if (await start.isHidden()) return;
    /* Disabled while a start is already in flight, which the
       retry treats the same as a swallowed click. */
    await start.click({ timeout: RETRY_MS }).catch(() => {});
    try {
      await start.waitFor({ state: "hidden", timeout: RETRY_MS });
      return;
    } catch {
      if (Date.now() > deadline) throw new Error("camera never started");
    }
  }
}

/* Presses and holds the button the way a thumb does, so pointer
   capture and the engine's collection window both behave as they
   would on a phone. */
async function hold(page, ms) {
  const button = page.getByRole("button", { name: /Hold to read/i });
  const box = await button.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  return async () => {
    await page.mouse.up();
  };
}

mkdirSync(outDir, { recursive: true });
await waitForServer();

const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    `--use-file-for-fake-video-capture=${clip}`,
  ],
});
const ctx = await browser.newContext({
  viewport,
  deviceScaleFactor: 2,
  locale: "en-US",
  permissions: ["camera"],
});
const page = await ctx.newPage();

const consoleErrors = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

await page.goto(base, { waitUntil: "domcontentloaded" });

/* The badge is rendered from the server's answer about its own
   decoder, so its arrival also means React has hydrated. */
const demoBadge = page.getByRole("button", { name: "Demo", exact: true });
await demoBadge.waitFor({ timeout: 20_000 });
check(true, "server reports demo mode and the app says so");

await startCamera(page);
const status = page.locator('[aria-live="polite"]').first();
await status.filter({ hasText: "Ready" }).waitFor({ timeout: 60_000 });
check(true, "BlazeFace found the face in the fake camera clip");

const release = await hold(page, HOLD_MS);
await page.screenshot({ path: `${outDir}/viewfinder.png` });
await release();

const hero = page.locator("main p.text-\\[32px\\]");
await hero.waitFor({ timeout: DECODE_TIMEOUT_MS });
check(
  (await hero.textContent()) === FIRST_READING,
  `first utterance decodes to "${FIRST_READING}"`,
);
check(
  (await page.getByText("Not sure. Confirm with the patient.").count()) === 0,
  "a confident reading carries no uncertainty notice",
);

const release2 = await hold(page, HOLD_MS);
await release2();
const uncertain = page.getByText("Not sure. Confirm with the patient.");
await uncertain.waitFor({ timeout: DECODE_TIMEOUT_MS });
check(true, "second utterance comes back flagged uncertain");

const alternate = page.getByRole("button", { name: SECOND_ALTERNATE });
check((await alternate.count()) === 1, `alternate "${SECOND_ALTERNATE}" offered`);
await page.screenshot({ path: `${outDir}/transcript.png` });

await alternate.click();
check(
  (await hero.textContent()) === SECOND_ALTERNATE,
  "tapping an alternate promotes it to the reading",
);

const boardTab = page.getByRole("tab", { name: "Board" });
await boardTab.click();
await page.getByRole("button", { name: /Yes/ }).first().waitFor();
await page.waitForTimeout(SETTLE_MS);
check(
  (await boardTab.getAttribute("aria-selected")) === "true",
  "patient board opens with no keys configured",
);
await page.screenshot({ path: `${outDir}/board.png` });

/* The worst failure this app has is scripted text read as a real
   decode, so the label must not rest on the status call that
   normally precedes it. Reload with that call answering "not
   demo" and read again: the decode itself carries the flag, so
   the badge lands in the same render as the words it describes. */
await page.route("**/api/decode", (route) =>
  route.request().method() === "GET"
    ? route.fulfill({ json: { demo: false } })
    : route.continue(),
);
await page.reload({ waitUntil: "domcontentloaded" });
await startCamera(page);
await status.filter({ hasText: "Ready" }).waitFor({ timeout: 60_000 });
const release3 = await hold(page, HOLD_MS);
await release3();
await hero.waitFor({ timeout: DECODE_TIMEOUT_MS });
check(
  await page.getByRole("button", { name: "Demo", exact: true }).isVisible(),
  "a scripted reading brings its own label when the status call denies demo mode",
);

check(
  consoleErrors.length === 0,
  `no console errors${consoleErrors.length ? `: ${consoleErrors.join(" | ")}` : ""}`,
);

await browser.close();
console.log(failures === 0 ? `\nall checks passed, shots in ${outDir}` : `\n${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
