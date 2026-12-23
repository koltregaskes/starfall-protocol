// Headless boot test: serve the built game, load it in Chrome, fail on any console error.
// Run after `npm run build`: npm run test:boot
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4173, strictPort: false } });
const base = server.resolvedUrls.local[0];
// CI renders 3D in software, where one frame can take seconds: waits are generous on purpose.
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

const routes = [
  { name: "front page", path: "", text: "Ghost Signal" },
  // Reached the way a player gets there, by pressing the front page's Deploy button.
  { name: "first mission", path: "", text: "Stabilize insertion", deploy: true },
];

try {
  for (const route of routes) {
    const page = await browser.newPage();
    const errors = [];
    // Count WebGL draw calls so a stalled render loop or blank view cannot pass.
    await page.addInitScript(() => {
      window.__draws = 0;
      const gl = WebGL2RenderingContext.prototype;
      for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
        const draw = gl[name];
        gl[name] = function (...args) {
          window.__draws += 1;
          return draw.apply(this, args);
        };
      }
    });
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(`console: ${message.text()} ${message.location().url}`);
    });
    page.on("pageerror", (error) => errors.push(`uncaught: ${error.message}`));
    page.on("requestfailed", (request) => errors.push(`request failed: ${request.url()}`));
    page.on("response", (response) => {
      if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`);
    });

    await page.goto(base + route.path, { waitUntil: "networkidle", timeout: 90_000 });
    if (route.deploy) await page.getByRole("button", { name: /deploy/i }).first().click({ timeout: 120_000 });
    // The front page overlay must be gone, not just have the mission running behind it.
    if (route.deploy) await page.locator(".js-deploy").waitFor({ state: "hidden", timeout: 120_000 });
    await page.getByText(route.text).first().waitFor({ timeout: 120_000 });
    // Models and lighting are parsed after the download; give late errors time to surface.
    await page.waitForTimeout(5_000);

    const before = await page.evaluate(() => window.__draws);
    await page.waitForFunction((count) => window.__draws > count, before, { timeout: 120_000 });

    assert.deepEqual(errors, [], `${route.name} logged errors`);
    console.log(`ok - ${route.name} booted with no errors`);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
