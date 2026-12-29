import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { mergeAppEnv, projectRoot, readAppEnv } from "./with-app-env.mjs";

// Browser smoke for the normal web build (the Vercel preset in .vercel/output).
// The Android bundle test covers the standalone build; this covers the app
// people open in a browser: SSR HTML, PWA manifest, and the canvas game booting
// to the hangar at desktop and mobile sizes.
const ROOT = projectRoot();
const VITE_BIN = join(ROOT, "node_modules/vite/bin/vite.js");
const BASE_URL = "http://127.0.0.1:8081/";
const RESULTS_DIR = join(ROOT, "test-results");
const START_TIMEOUT_MS = 60_000;

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];

function startPreview() {
  if (!existsSync(VITE_BIN)) {
    throw new Error(`Missing Vite at ${VITE_BIN}. Run npm ci first.`);
  }
  const env = mergeAppEnv(readAppEnv(ROOT), process.env);
  const child = spawn(process.execPath, [VITE_BIN, "preview"], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk;
  });
  child.stderr.on("data", (chunk) => {
    output += chunk;
  });
  return { child, output: () => output };
}

function stopPreview(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === "win32") child.kill("SIGTERM");
    else process.kill(-child.pid, "SIGTERM");
  } catch {
    // Already gone.
  }
}

async function waitForPreview(child, output) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`vite preview exited early:\n${output()}`);
    }
    try {
      const response = await fetch(BASE_URL);
      if (response.ok) return response;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`vite preview did not start within ${START_TIMEOUT_MS}ms:\n${output()}`);
}

async function checkServedPages() {
  const home = await fetch(BASE_URL);
  assert.equal(home.status, 200, "home page should return 200");
  assert.match(home.headers.get("content-type") ?? "", /text\/html/);
  const html = await home.text();
  assert.match(html, /Helios Heavy/, "home page should carry the app title");
  assert.match(
    html,
    /\/__grok\/manifest\.webmanifest/,
    "home page should link the PWA manifest",
  );

  const manifestResponse = await fetch(`${BASE_URL}__grok/manifest.webmanifest`);
  assert.equal(manifestResponse.status, 200, "manifest should return 200");
  const manifest = await manifestResponse.json();
  assert.equal(typeof manifest.name, "string", "manifest should have a name");

  const devOnly = await fetch(`${BASE_URL}__app-env`);
  assert.equal(devOnly.status, 404, "the dev-only /__app-env route must not ship");
}

async function runViewport(browser, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1") return route.continue();
    // The page only needs its local bundle. Do not wait on font hosts in CI.
    return route.abort();
  });
  try {
    const response = await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    assert.equal(response?.status(), 200, "page navigation should return 200");
    await page.waitForFunction(
      () => typeof window.__helio === "function" && window.__helio()?.phase === "hangar",
      null,
      { timeout: 30000, polling: 100 },
    );
    assert.equal(await page.locator("canvas").count(), 1, "game canvas should exist");
    assert.match(await page.title(), /Helios Heavy/, "document title should name the app");
    assert.equal(
      await page.locator('link[rel="manifest"]').getAttribute("href"),
      "/__grok/manifest.webmanifest",
      "document should link the PWA manifest",
    );
    assert.equal(pageErrors.length, 0, `uncaught page errors: ${pageErrors.join(" | ")}`);

    mkdirSync(RESULTS_DIR, { recursive: true });
    await page.screenshot({ path: join(RESULTS_DIR, `web-smoke-${viewport.name}.png`) });
  } catch (error) {
    mkdirSync(RESULTS_DIR, { recursive: true });
    if (!page.isClosed()) {
      await page
        .screenshot({ path: join(RESULTS_DIR, `web-smoke-${viewport.name}-failure.png`) })
        .catch(() => {});
    }
    throw new Error(`${viewport.name}: ${error.message}`);
  } finally {
    await context.close().catch(() => {});
  }
}

async function main() {
  const { child, output } = startPreview();
  let browser = null;
  try {
    await waitForPreview(child, output);
    await checkServedPages();

    browser = await chromium.launch({
      headless: true,
      args: [
        "--mute-audio",
        "--autoplay-policy=no-user-gesture-required",
        "--disable-dev-shm-usage",
      ],
    });
    for (const viewport of VIEWPORTS) {
      await runViewport(browser, viewport);
      console.log(`PASS web-smoke ${viewport.name} ${viewport.width}x${viewport.height}`);
    }
    console.log("All web smoke checks passed");
  } finally {
    await browser?.close().catch(() => {});
    stopPreview(child);
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
