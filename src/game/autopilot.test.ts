import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import type { Actions, MissionConfig, Sim } from "./types.ts";

// The game modules use extensionless imports for Vite. Node's type stripping
// needs real file names, so resolve "./name" to "./name.ts" in this test only.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !/\.[cm]?[jt]sx?$/.test(specifier) &&
      context.parentURL?.startsWith("file:")
    ) {
      const url = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(url))) {
        return { url: url.href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const { beginLaunch, createSim, snapshot, stepSim } = await import("./sim.ts");
const { DEFAULT_CONFIG, R, STEP } = await import("./config.ts");
const { loadoutForMission } = await import("./loadout.ts");

const NO_ACT: Actions = {
  pitch: 0,
  throttleDelta: 0,
  throttleMax: false,
  throttleCut: false,
  throttleAbs: null,
  stage: false,
  camera: false,
  warp: false,
  pause: false,
  abort: false,
  zoom: 0,
  zoomHold: 0,
  cameraSlot: null,
  autoToggle: false,
};

const FRAME = 1 / 60;
const REAL_SECONDS_LIMIT = 30 * 60;
const SIM_SECONDS_LIMIT = 4 * 3600;
const RECOVERABLE = ["boosterL", "boosterR", "core"] as const;

/** Run the same fixed-step loop as LaunchGame.tick, at 60 frames per second. */
function flyMission(cfg: MissionConfig): Sim {
  const sim = createSim(cfg);
  sim.hangarOpen = false;
  beginLaunch(sim);
  let acc = 0;
  for (let real = 0; real < REAL_SECONDS_LIMIT && sim.t < SIM_SECONDS_LIMIT; real += FRAME) {
    const scale = sim.paused ? 0 : Math.max(1, sim.timeScale);
    acc += FRAME * scale;
    if (acc > 0.18) acc = 0.18;
    let steps = 0;
    while (acc >= STEP && steps < 22) {
      stepSim(sim, STEP, NO_ACT);
      acc -= STEP;
      steps++;
    }
    if (sim.ended) {
      if (!sim.ended.success) break;
      const pending = sim.flyers.some(
        (f) => (f.role === "core" || f.role === "boosterL" || f.role === "boosterR") && f.alive && !f.landed,
      );
      if (!pending) break;
    }
  }
  return sim;
}

/** Check that a recoverable vehicle landed softly and stays on the surface. */
function assertLanded(sim: Sim, role: (typeof RECOVERABLE)[number]) {
  const f = sim.flyers.find((x) => x.role === role);
  assert.ok(f, `${role} flyer should exist`);
  assert.equal(f.exploded, false, `${role} should not explode`);
  assert.equal(f.landed, true, `${role} should land`);
  assert.equal(f.phase, "done", `${role} should finish`);
  const alt = Math.hypot(f.x, f.y) - R;
  assert.ok(alt > -20 && alt < 20, `${role} should rest at the surface, altitude ${Math.round(alt)} m`);
}

describe("autopilot default mission", () => {
  it("reaches orbit and lands the core on the drone ship", () => {
    const sim = flyMission(DEFAULT_CONFIG);
    const hud = snapshot(sim);
    const core = sim.flyers.find((f) => f.role === "core");

    assert.ok(sim.ended, `mission did not end (phase ${sim.phase} at T+${sim.t.toFixed(0)} s)`);
    assert.equal(sim.ended.success, true, sim.ended.detail);
    assert.equal(sim.ended.orbit, true, "mission should end with a confirmed orbit");
    assert.equal(hud.inOrbit, true, "upper stage should be in orbit");
    assert.ok(hud.apoAlt > 160_000, `orbit apo altitude is ${Math.round(hud.apoAlt)} m`);
    assert.ok(hud.periAlt > 160_000, `orbit peri altitude is ${Math.round(hud.periAlt)} m`);

    assert.ok(core, "core flyer should exist");
    assert.equal(core.exploded, false, "core should not explode");
    assert.equal(core.landed, true, "core should land on the drone ship");
    assert.equal(core.phase, "done");
    assert.equal(sim.landings, sim.landingGoal, "every recoverable stage should land");
    assert.ok(
      !sim.events.some((e) => /LOST/i.test(e.label)),
      "no stage should be reported lost",
    );
  });
});

/** Check the dock mission ends in orbit and docks with all three cores landed. */
function assertDockMission(sim: Sim) {
  const hud = snapshot(sim);

  assert.ok(sim.ended, `mission did not end (phase ${sim.phase} at T+${sim.t.toFixed(0)} s)`);
  assert.equal(sim.ended.success, true, sim.ended.detail);
  assert.equal(sim.ended.orbit, true, "mission should end with a confirmed orbit");
  assert.equal(hud.inOrbit, true, "upper stage should be in orbit");
  assert.ok(hud.apoAlt > 160_000, `orbit apo altitude is ${Math.round(hud.apoAlt)} m`);
  assert.ok(hud.periAlt > 160_000, `orbit peri altitude is ${Math.round(hud.periAlt)} m`);
  assert.equal(sim.docked, true, "mission should finish with a dock");

  for (const role of RECOVERABLE) assertLanded(sim, role);
  assert.equal(sim.landings, 3, "all three heavy cores should land");
  assert.equal(sim.landingGoal, 3);

  const labels = sim.events.map((e) => e.label);
  assert.ok(labels.includes("BOOSTER L LANDING"), "left booster landing event");
  assert.ok(labels.includes("BOOSTER R LANDING"), "right booster landing event");
  assert.ok(labels.includes("CORE LANDING"), "core landing event");
  assert.ok(
    !sim.events.some((e) => /LOST/i.test(e.label)),
    "no stage should be reported lost",
  );
}

describe("autopilot heavy recovery", () => {
  it("lands both side boosters and the core on the dock mission", () => {
    assertDockMission(flyMission(loadoutForMission("dock", DEFAULT_CONFIG)));
  });

  it("lands both side boosters and the core with return-to-pad recovery", () => {
    const cfg: MissionConfig = {
      ...loadoutForMission("dock", DEFAULT_CONFIG),
      recovery: "rtls",
    };
    assertDockMission(flyMission(cfg));
  });
});
