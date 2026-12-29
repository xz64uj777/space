import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import type { Actions } from "./types.ts";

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

const {
  abortToHangar,
  beginLaunch,
  beginSpacewalk,
  createSim,
  snapshot,
  stepSim,
  tryStage,
} = await import("./sim.ts");
const { DEFAULT_CONFIG, STEP } = await import("./config.ts");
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

describe("createSim", () => {
  it("builds the default single-core rocket on the pad in the hangar", () => {
    const sim = createSim(DEFAULT_CONFIG);
    assert.equal(sim.phase, "hangar");
    assert.equal(sim.ended, null);
    assert.equal(sim.t, -6);
    assert.equal(sim.hangarOpen, true);
    assert.equal(sim.auto, true);
    assert.equal(sim.autopilotUsed, true);
    assert.equal(sim.heavy, false);
    assert.equal(sim.boosterL.attached, false);
    assert.equal(sim.boosterR.attached, false);
    assert.equal(sim.core.attached, true);
    assert.equal(sim.upper.attached, true);
    assert.equal(sim.landingGoal, 1);
    assert.equal(sim.targetApo, 250_000);
    assert.equal(sim.targetPeri, 250_000);
    assert.equal(sim.fairingJettisoned, false, "relay needs a fairing");
    assert.equal(sim.payloadMass, 7_800);
    assert.notEqual(sim.config, DEFAULT_CONFIG, "config is copied");
    assert.notEqual(sim.config.build, DEFAULT_CONFIG.build, "build is copied");
  });

  it("a manual config starts with autopilot off and unused", () => {
    const sim = createSim({ ...DEFAULT_CONFIG, guidance: "manual" });
    assert.equal(sim.auto, false);
    assert.equal(sim.autopilotUsed, false);
  });

  it("builds the heavy dock stack with three cores to recover", () => {
    const sim = createSim(loadoutForMission("dock", DEFAULT_CONFIG));
    assert.equal(sim.heavy, true);
    assert.equal(sim.boosterL.attached, true);
    assert.equal(sim.boosterR.attached, true);
    assert.equal(sim.core.throttleLimit, 0.82, "heavy core throttles down");
    assert.equal(sim.landingGoal, 3);
    assert.equal(sim.targetApo, 400_000);
    assert.equal(sim.targetPeri, 400_000);
    assert.equal(sim.fairingJettisoned, true, "crew capsule has no fairing");
    assert.equal(sim.payloadMass, 12_400);
  });
});

describe("launch and abort transitions", () => {
  it("beginLaunch starts the countdown once and abortToHangar resets to a new hangar sim", () => {
    const sim = createSim(DEFAULT_CONFIG);
    beginLaunch(sim);
    assert.equal(sim.phase, "countdown");
    assert.equal(sim.hangarOpen, false);
    assert.equal(sim.paused, false);
    assert.equal(sim.timeScale, 1);
    assert.equal(sim.objective, "Ignition sequence");
    assert.ok(sim.events.some((e) => e.label === "COUNTDOWN"));

    sim.t = 12;
    sim.paused = true;
    beginLaunch(sim);
    assert.equal(sim.phase, "countdown");
    assert.equal(sim.t, 12, "a second beginLaunch is a no-op outside the hangar");

    const reset = abortToHangar(sim, DEFAULT_CONFIG);
    assert.notEqual(reset, sim);
    assert.equal(reset.phase, "hangar");
    assert.equal(reset.hangarOpen, true);
    assert.equal(reset.t, -6);
    assert.equal(sim.phase, "countdown", "abortToHangar leaves the old sim alone");
  });

  it("beginSpacewalk puts a spacewalk mission in a 400 km orbit with the suit out", () => {
    const sim = createSim(loadoutForMission("eva", DEFAULT_CONFIG));
    beginSpacewalk(sim);
    const hud = snapshot(sim);
    assert.equal(sim.phase, "orbit");
    assert.equal(sim.body, "earth");
    assert.equal(sim.t, 0);
    assert.equal(sim.landingGoal, 0);
    assert.equal(sim.enginesLit, false);
    assert.ok(hud.alt > 380_000 && hud.alt < 420_000, `spacewalk altitude ${hud.alt}`);
    assert.ok(hud.inOrbit, "spacewalk starts in orbit");
    assert.ok(sim.evaActive, "suit is outside");
  });

  it("beginSpacewalk ignores a non-spacewalk mission", () => {
    const sim = createSim(DEFAULT_CONFIG);
    beginSpacewalk(sim);
    assert.equal(sim.phase, "hangar");
    assert.equal(sim.evaActive, false);
  });
});

describe("staging", () => {
  it("ignores staging input in the hangar and countdown", () => {
    const sim = createSim(DEFAULT_CONFIG);
    tryStage(sim);
    assert.equal(sim.core.attached, true);
    beginLaunch(sim);
    sim.t = 1;
    tryStage(sim);
    assert.equal(sim.core.attached, true);
    assert.equal(sim.flyers.length, 0);
  });

  it("a single-core rocket separates core, fairing and payload in order", () => {
    const sim = createSim(DEFAULT_CONFIG);
    sim.phase = "ascent";
    sim.t = 10;

    tryStage(sim);
    assert.equal(sim.core.attached, false);
    assert.equal(sim.upper.attached, true);
    assert.equal(sim.fairingJettisoned, false);
    assert.deepEqual(sim.flyers.map((f) => f.role), ["core"]);
    assert.ok(sim.events.some((e) => e.label === "MECO · STAGE SEP"));

    tryStage(sim);
    assert.equal(sim.fairingJettisoned, false, "stage lock blocks a rapid second press");

    sim.t = sim.stageLockUntil + 0.1;
    tryStage(sim);
    assert.equal(sim.fairingJettisoned, true);
    assert.equal(sim.payloadDeployed, false);

    sim.t = sim.stageLockUntil + 0.1;
    tryStage(sim);
    assert.equal(sim.payloadDeployed, false, "payload deploys only in orbit");

    sim.t = sim.stageLockUntil + 0.1;
    sim.phase = "orbit";
    tryStage(sim);
    assert.equal(sim.payloadDeployed, true);
    assert.ok(sim.events.some((e) => e.label === "PAYLOAD DEPLOY"));
  });

  it("a heavy rocket drops both boosters before the core", () => {
    const sim = createSim(loadoutForMission("dock", DEFAULT_CONFIG));
    sim.phase = "ascent";
    sim.t = 10;

    tryStage(sim);
    assert.equal(sim.boosterL.attached, false);
    assert.equal(sim.boosterR.attached, false);
    assert.equal(sim.core.attached, true);
    assert.deepEqual(
      sim.flyers.map((f) => f.role).sort(),
      ["boosterL", "boosterR"],
    );
    assert.ok(sim.events.some((e) => e.label === "BOOSTER SEP"));

    sim.t = sim.stageLockUntil + 0.1;
    tryStage(sim);
    assert.equal(sim.core.attached, false);
    assert.deepEqual(
      sim.flyers.map((f) => f.role).sort(),
      ["boosterL", "boosterR", "core"],
    );
  });
});

describe("stepping the simulation", () => {
  it("counts down and lifts off under autopilot in a short deterministic run", () => {
    const sim = createSim(DEFAULT_CONFIG);
    beginLaunch(sim);
    for (let i = 0; i < 900; i += 1) stepSim(sim, STEP, NO_ACT);
    const hud = snapshot(sim);

    assert.equal(sim.phase, "ascent");
    assert.ok(sim.t > 1 && sim.t < 2, `MET after 7.5 s should be ~1.5 s, got ${sim.t}`);
    assert.equal(sim.enginesLit, true);
    assert.ok(sim.throttle > 0.95, `autopilot throttle ${sim.throttle}`);
    assert.ok(hud.alt > 0, "rocket has left the pad");
    assert.ok(sim.peakAlt > 0);
    for (const label of ["COUNTDOWN", "IGNITION", "LIFTOFF"]) {
      assert.ok(sim.events.some((e) => e.label === label), `missing event ${label}`);
    }
  });

  it("pause freezes the clock and warp cycles the time scale", () => {
    const sim = createSim(DEFAULT_CONFIG);
    beginLaunch(sim);
    const pausedAt = sim.t;
    stepSim(sim, STEP, { ...NO_ACT, pause: true });
    assert.equal(sim.paused, true);
    stepSim(sim, STEP, NO_ACT);
    assert.equal(sim.t, pausedAt, "paused sim does not advance");
    stepSim(sim, STEP, { ...NO_ACT, pause: true });
    assert.equal(sim.paused, false);

    const warped = createSim(DEFAULT_CONFIG);
    beginLaunch(warped);
    warped.phase = "orbit";
    warped.t = 100;
    warped.timeScale = 1;
    stepSim(warped, STEP, { ...NO_ACT, warp: true });
    assert.equal(warped.timeScale, 2, "warp advances one step in the orbit cycle");
  });
});
