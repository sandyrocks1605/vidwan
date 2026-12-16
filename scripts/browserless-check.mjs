// Minimal Browserless check: connects Playwright to a managed remote browser
// and prints the title of a public page.
// Usage: BROWSERLESS_TOKEN=... npm run browserless:check
import { chromium } from "playwright-core";

const token = process.env.BROWSERLESS_TOKEN;
if (!token) {
  console.error("BROWSERLESS_TOKEN is not set. Add it to .env.local (see .env.example).");
  process.exit(1);
}

const endpoint =
  process.env.BROWSERLESS_ENDPOINT || "wss://production-sfo.browserless.io";
const browser = await chromium.connectOverCDP(
  `${endpoint}?token=${encodeURIComponent(token)}`,
);

try {
  // Use the default context: newContext() does not inherit launch settings.
  const context = browser.contexts()[0];
  const page = await context.newPage();
  await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
  console.log(`Connected to Browserless. Page title: ${await page.title()}`);
  await page.close();
} finally {
  await browser.close();
}
