import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve as resolvePath, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// App-level check for the built Android web bundle. It loads the real
// android/app/src/main/assets/www files in Chromium, uses the hangar and
// mission sheet like a player, lets the autopilot fly three missions, and
// checks the end card reports success with every recoverable stage back.
const ROOT = resolvePath(fileURLToPath(new URL("..", import.meta.url)));
const WEB_ROOT = join(ROOT, "android", "app", "src", "main", "assets", "www");
const RESULTS_DIR = join(ROOT, "test-results");
const CASE_TIMEOUT_MS = Number(process.env.ANDROID_BUNDLE_E2E_TIMEOUT_MS ?? 8 * 60 * 1000);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
};

const CASES = [
  {
    name: "default",
    select: null,
    mission: "leo",
    recovery: "asds",
    expectedTitle: "Orbit confirmed",
    expectedLandings: 1,
  },
  {
    name: "dock-landing",
    select: { missionTile: "Dock Aurora", recoveryTile: "Drone ship" },
    mission: "dock",
    recovery: "asds",
    expectedTitle: "Docked",
    expectedLandings: 3,
  },
  {
    name: "pad-landing",
    select: { missionTile: "Dock Aurora", recoveryTile: "Return to pad" },
    mission: "dock",
    recovery: "rtls",
    expectedTitle: "Docked",
    expectedLandings: 3,
  },
];

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
      const file = resolvePath(WEB_ROOT, `.${decodeURIComponent(pathname)}`);
      if (!file.startsWith(WEB_ROOT + sep)) {
        res.writeHead(403);
        res.end("forbidden");
        return;
      }
      const data = await readFile(file);
      res.writeHead(200, {
        "content-type": MIME[extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  return { server, url: `http://127.0.0.1:${port}/` };
}

/**
 * Run the app loop faster than real time for the test. The game already uses
 * fixed 120 Hz physics steps; this only feeds its requestAnimationFrame loop
 * 100 ms frames from a message queue, so the flight logic and UI are the same
 * as in a real browser but three missions finish in a few minutes.
 */
async function accelerateClock(page) {
  await page.evaluate(() => {
    if (window.__e2eClock) return;
    const nativeRaf = window.requestAnimationFrame.bind(window);
    const nativeCancel = window.cancelAnimationFrame.bind(window);
    const state = { on: true, queue: [], fake: performance.now(), frames: 0 };
    const channel = new MessageChannel();
    let scheduled = false;
    const schedule = () => {
      if (scheduled || !state.on) return;
      scheduled = true;
      channel.port2.postMessage(0);
    };
    channel.port1.onmessage = () => {
      scheduled = false;
      if (!state.on) return;
      while (state.queue.length) {
        const item = state.queue.shift();
        if (item.cancelled) continue;
        state.fake += 100;
        item.cb(state.fake);
        break;
      }
      if (state.queue.length) {
        state.frames += 1;
        // Let timers, input, and paint run now and then.
        if (state.frames % 50 === 0) setTimeout(schedule, 0);
        else schedule();
      }
    };
    window.requestAnimationFrame = (cb) => {
      if (!state.on) return nativeRaf(cb);
      const item = { cb, cancelled: false };
      state.queue.push(item);
      schedule();
      return item;
    };
    window.cancelAnimationFrame = (id) => {
      if (id && typeof id === "object" && "cancelled" in id) {
        id.cancelled = true;
        return;
      }
      nativeCancel(id);
    };
    window.__e2eClock = state;
  });
}

async function waitForHangar(page) {
  await page.waitForFunction(
    () => {
      const h = window.__helio?.();
      return typeof window.__helio === "function" && h?.phase === "hangar";
    },
    null,
    { timeout: 20000, polling: 100 },
  );
}

async function selectConfig(page, testCase) {
  if (testCase.select) {
    await page.getByRole("button", { name: /^Mission$/ }).click();
    await page
      .getByRole("button", {
        name: new RegExp(`^${escapeRegExp(testCase.select.missionTile)}`),
      })
      .click();
    await page
      .getByRole("button", {
        name: new RegExp(`^${escapeRegExp(testCase.select.recoveryTile)}`),
      })
      .click();
  }
  await page.waitForFunction(
    (expected) => {
      const h = window.__helio?.();
      return (
        h?.phase === "hangar" &&
        h.mission === expected.mission &&
        h.recovery === expected.recovery &&
        h.landingGoal === expected.landings &&
        h.guidance === "auto"
      );
    },
    {
      mission: testCase.mission,
      recovery: testCase.recovery,
      landings: testCase.expectedLandings,
    },
    { timeout: 10000, polling: 100 },
  );
}

async function runCase(browser, baseUrl, testCase) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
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
  const started = Date.now();
  try {
    await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
    await waitForHangar(page);
    await selectConfig(page, testCase);
    await page.getByRole("button", { name: /^Launch$/ }).click();
    await accelerateClock(page);
    await page.waitForFunction(() => window.__helio?.()?.phase !== "hangar", null, {
      timeout: 10000,
      polling: 100,
    });
    await page.waitForFunction(() => Boolean(window.__helio?.()?.ended), null, {
      timeout: CASE_TIMEOUT_MS,
      polling: 500,
    });
    await page.waitForFunction(
      (title) => document.querySelector("h2")?.textContent?.trim() === title,
      testCase.expectedTitle,
      { timeout: 20000, polling: 200 },
    );

    const hud = await page.evaluate(() => {
      const h = window.__helio();
      return {
        met: h.met,
        mission: h.mission,
        recovery: h.recovery,
        ended: h.ended,
      };
    });
    // Read DOM text with textContent so the check also works on a machine
    // with no system fonts installed (as in a bare test container).
    const card = await page.evaluate(() => {
      const leaves = [...document.querySelectorAll("body *")].filter((el) => {
        return el.childElementCount === 0 && (el.textContent ?? "").trim();
      });
      const texts = leaves.map((el) => (el.textContent ?? "").trim());
      const recoveredLabel = leaves.find((el) => (el.textContent ?? "").trim() === "Recovered");
      return {
        heading: document.querySelector("h2")?.textContent?.trim() ?? "",
        hasMissionLabel: texts.includes("Mission"),
        hasFailureLabel: texts.includes("Failure"),
        recoveredStat: (recoveredLabel?.parentElement?.textContent ?? "").replace(/\s+/g, ""),
      };
    });
    const recovered = `${testCase.expectedLandings}/${testCase.expectedLandings}`;

    assert.ok(hud.ended, "mission should end");
    assert.equal(
      hud.ended.success,
      true,
      `end state should be success: ${hud.ended.title} — ${hud.ended.detail}`,
    );
    assert.equal(hud.ended.orbit, true, "mission should confirm orbit");
    assert.equal(hud.mission, testCase.mission, "mission should match the selection");
    assert.equal(hud.recovery, testCase.recovery, "recovery mode should match the selection");
    assert.equal(
      hud.ended.landings,
      testCase.expectedLandings,
      `ended.landings should be ${testCase.expectedLandings}`,
    );
    assert.equal(
      hud.ended.landingGoal,
      testCase.expectedLandings,
      `ended.landingGoal should be ${testCase.expectedLandings}`,
    );
    assert.equal(
      card.heading,
      testCase.expectedTitle,
      `end card should show success title "${testCase.expectedTitle}" (got: "${card.heading}")`,
    );
    assert.equal(card.hasMissionLabel, true, "end card should show the Mission success label");
    assert.equal(card.hasFailureLabel, false, "end card should not show the Failure label");
    assert.equal(
      card.recoveredStat,
      `Recovered${recovered}`,
      `end card should show Recovered ${recovered} (got: "${card.recoveredStat || "missing"}")`,
    );
    assert.equal(pageErrors.length, 0, `uncaught page errors: ${pageErrors.join(" | ")}`);

    mkdirSync(RESULTS_DIR, { recursive: true });
    await page.screenshot({ path: join(RESULTS_DIR, `${testCase.name}.png`) });
    return {
      name: testCase.name,
      title: hud.ended.title,
      detail: hud.ended.detail,
      recovered,
      met: Math.round(hud.met),
      seconds: Math.round((Date.now() - started) / 1000),
    };
  } catch (error) {
    mkdirSync(RESULTS_DIR, { recursive: true });
    if (!page.isClosed()) {
      await page
        .screenshot({ path: join(RESULTS_DIR, `${testCase.name}-failure.png`) })
        .catch(() => {});
    }
    const detail = await page
      .evaluate(() =>
        [...document.querySelectorAll("body *")]
          .filter((el) => el.childElementCount === 0)
          .map((el) => (el.textContent ?? "").trim())
          .filter(Boolean)
          .slice(0, 80)
          .join(" | "),
      )
      .catch(() => "");
    throw new Error(`${testCase.name}: ${error.message}\nPage text: ${detail}`);
  } finally {
    await context.close().catch(() => {});
  }
}

async function main() {
  if (!existsSync(join(WEB_ROOT, "index.html"))) {
    throw new Error(
      `Missing built Android bundle at ${WEB_ROOT}. Build the standalone bundle before this test.`,
    );
  }
  mkdirSync(RESULTS_DIR, { recursive: true });
  const { server, url } = await startServer();
  let browser = null;
  let failed = 0;
  try {
    browser = await chromium.launch({
      headless: true,
      args: [
        "--mute-audio",
        "--autoplay-policy=no-user-gesture-required",
        "--disable-dev-shm-usage",
      ],
    });
    for (const testCase of CASES) {
      try {
        const result = await runCase(browser, url, testCase);
        console.log(
          `PASS ${result.name}: ${result.title} — RECOVERED ${result.recovered} (MET ${result.met} s, ${result.seconds} s wall)`,
        );
      } catch (error) {
        failed += 1;
        console.error(`FAIL ${error.message}`);
      }
    }
  } finally {
    await browser?.close().catch(() => {});
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  if (failed > 0) {
    console.error(`${failed}/${CASES.length} Android bundle browser checks failed`);
    process.exitCode = 1;
    return;
  }
  console.log(`All ${CASES.length} Android bundle browser checks passed`);
}

await main();
