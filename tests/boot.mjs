// Headless boot test: serve the built game, load it in Chrome, fail on any console error.
// Run after `npm run build`: npm run test:boot
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4173, strictPort: false } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

const routes = [
  { name: "front page", path: "", text: "Ghost Signal" },
  { name: "first mission", path: "?review=1&autostart=1", text: "Stabilize insertion" },
];

try {
  for (const route of routes) {
    const page = await browser.newPage();
    const errors = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(`console: ${message.text()} ${message.location().url}`);
    });
    page.on("pageerror", (error) => errors.push(`uncaught: ${error.message}`));
    page.on("requestfailed", (request) => errors.push(`request failed: ${request.url()}`));
    page.on("response", (response) => {
      if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`);
    });

    await page.goto(base + route.path, { waitUntil: "networkidle", timeout: 90_000 });
    await page.getByText(route.text).first().waitFor({ timeout: 30_000 });
    // Models and lighting are parsed after the download; give late errors time to surface.
    await page.waitForTimeout(5_000);

    assert.deepEqual(errors, [], `${route.name} logged errors`);
    assert.ok(await page.locator("canvas").count(), `${route.name} has no canvas`);
    console.log(`ok - ${route.name} booted with no errors`);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
