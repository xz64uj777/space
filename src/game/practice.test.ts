import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import type { Actions, MissionId, PracticeId, Sim } from "./types.ts";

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

const { beginLaunch, beginPractice, createSim, snapshot, stepSim } = await import("./sim.ts");
const { DEFAULT_CONFIG, STEP } = await import("./config.ts");
const { loadoutForMission } = await import("./loadout.ts");
const { MISSIONS } = await import("./missions.ts");
const { PRACTICE_STARTS, practiceStartsFor } = await import("./practice.ts");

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

function practiceSim(mission: MissionId): Sim {
  return createSim(loadoutForMission(mission, DEFAULT_CONFIG));
}

function runAuto(sim: Sim, maxSeconds: number): Sim {
  const maxSteps = Math.ceil(maxSeconds / STEP);
  for (let i = 0; i < maxSteps && !sim.ended; i += 1) {
    stepSim(sim, STEP, NO_ACT);
  }
  return sim;
}

function suitGap(sim: Sim): number {
  return Math.hypot(sim.tgtOx - sim.evaOx, sim.tgtOy - sim.evaOy);
}

describe("practice starts", () => {
  it("lists starts only for missions that have them and uses valid missions", () => {
    const ids = new Set<string>();
    for (const p of PRACTICE_STARTS) {
      assert.equal(ids.has(p.id), false, `${p.id} should be unique`);
      ids.add(p.id);
      assert.equal(MISSIONS[p.mission].id, p.mission);
      assert.ok(practiceStartsFor(p.mission).includes(p));
    }
    assert.equal(practiceStartsFor("leo").length, 0);
    assert.equal(practiceStartsFor("home").length, 0);
    assert.ok(practiceStartsFor("dock").length > 0);
    assert.ok(practiceStartsFor("lunar").length > 0);
    assert.equal(practiceStartsFor("eva").length, 2);
    assert.ok(practiceStartsFor("capture").length > 0);
    assert.equal(practiceStartsFor("repair").length, 2);
  });

  it("ignores a practice start for the wrong mission or after launch", () => {
    const wrong = practiceSim("leo");
    beginPractice(wrong, "dock-final");
    assert.equal(wrong.phase, "hangar");
    assert.equal(wrong.practice, null);

    const flying = practiceSim("dock");
    beginLaunch(flying);
    beginPractice(flying, "dock-final");
    assert.equal(flying.practice, null);
    assert.equal(flying.phase, "countdown");
  });

  it("starts final dock 300 m from Aurora and auto docks", () => {
    const sim = practiceSim("dock");
    beginPractice(sim, "dock-final");
    const hud = snapshot(sim);
    assert.equal(sim.phase, "orbit");
    assert.equal(hud.practice, "dock-final");
    assert.equal(sim.docked, false);
    assert.equal(sim.landingGoal, 0);
    assert.ok(hud.dockDistance !== null && Math.abs(hud.dockDistance - 300) < 1, `range ${hud.dockDistance}`);
    assert.ok(hud.dockRelativeSpeed !== null && hud.dockRelativeSpeed < 2, `closing ${hud.dockRelativeSpeed}`);

    runAuto(sim, 600);
    assert.ok(sim.ended, "dock practice should end");
    assert.equal(sim.ended.success, true, sim.ended.detail);
    assert.equal(sim.docked, true);
  });

  it("starts the Moon landing burn over the surface and auto lands", () => {
    const sim = practiceSim("lunar");
    beginPractice(sim, "lunar-burn");
    const hud = snapshot(sim);
    assert.equal(sim.phase, "lunar");
    assert.equal(sim.body, "moon");
    assert.equal(hud.practice, "lunar-burn");
    assert.equal(sim.tugActivated, true);
    assert.equal(sim.moonLanded, false);
    assert.ok(sim.upper.prop > 0, "Tug should have landing propellant");
    assert.ok(hud.moonAlt > 25_000 && hud.moonAlt < 35_000, `Moon altitude ${hud.moonAlt}`);

    runAuto(sim, 1200);
    assert.ok(sim.ended, "lunar burn practice should end");
    assert.equal(sim.ended.success, true, sim.ended.detail);
    assert.equal(sim.moonLanded, true);
  });

  const spacewalks: { id: PracticeId; mission: MissionId; step: number; gap: number; phase: "out" }[] = [
    { id: "eva-bag", mission: "eva", step: 0, gap: 30, phase: "out" },
    { id: "eva-antenna", mission: "eva", step: 1, gap: 30, phase: "out" },
    { id: "capture-grapple", mission: "capture", step: 0, gap: 120, phase: "out" },
    { id: "repair-near", mission: "repair", step: 0, gap: 40, phase: "out" },
    { id: "repair-far", mission: "repair", step: 1, gap: 40, phase: "out" },
  ];

  for (const p of spacewalks) {
    it(`starts ${p.id} near its worksite and auto finishes`, () => {
      const sim = practiceSim(p.mission);
      beginPractice(sim, p.id);
      const hud = snapshot(sim);
      assert.equal(hud.practice, p.id);
      assert.equal(sim.phase, "orbit");
      assert.equal(sim.evaActive, true);
      assert.equal(sim.evaPhase, p.phase);
      assert.equal(hud.evaStep, p.step);
      assert.ok(Math.abs(suitGap(sim) - p.gap) < 1, `gap ${suitGap(sim)}`);
      assert.equal(sim.landingGoal, 0);

      runAuto(sim, 400);
      assert.ok(sim.ended, `${p.id} should end`);
      assert.equal(sim.ended.success, true, sim.ended.detail);
    });
  }
});
