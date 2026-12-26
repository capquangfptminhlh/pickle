import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "node:http";
import { chromium } from "playwright";

test("PWA bootstrap tolerates a blocked service-worker registration", async () => {
  const source = await readFile(new URL("../assets/pwa.js", import.meta.url), "utf8");
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  try {
    await page.setContent('<nav class="top-actions"></nav>');
    await page.evaluate(() => {
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: {
          addEventListener() {},
          controller: null,
          register: async () => undefined,
        },
      });
    });
    await page.addScriptTag({ content: source });
    await page.waitForTimeout(50);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("first install does not reload the page; a later controller change does", async () => {
  const root = new URL("../", import.meta.url);
  const sources = { "/assets/pwa.js": await readFile(new URL("assets/pwa.js", root), "utf8") };
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    res.setHeader("Cache-Control", "no-store");
    if (path === "/") { res.setHeader("Content-Type", "text/html"); return res.end('<!doctype html><nav class="top-actions"></nav><script src="/assets/pwa.js"></script>'); }
    if (path === "/service-worker.js") {
      res.setHeader("Content-Type", "application/javascript");
      return res.end('addEventListener("install",()=>skipWaiting());addEventListener("activate",e=>e.waitUntil(clients.claim()));');
    }
    if (sources[path]) { res.setHeader("Content-Type", "application/javascript"); return res.end(sources[path]); }
    res.writeHead(404).end();
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    let loads = 0;
    page.on("load", () => loads++);
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.waitForTimeout(800);
    assert.equal(loads, 1, "first install must not reload");
    // An update of an already-controlled page still reloads.
    const reloaded = page.waitForEvent("load");
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event("controllerchange")));
    await reloaded;
    assert.equal(loads, 2);
  } finally {
    await browser.close();
    await new Promise((done) => server.close(done));
  }
});
