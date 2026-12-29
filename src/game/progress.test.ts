import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import type { HudSnapshot } from "./types.ts";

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
  CORE_PRICE,
  buyCore,
  calculateScore,
  contractSatisfied,
  exportProfileJson,
  flightPayout,
  formatMoney,
  importProfileJson,
  loadProfile,
  medalFor,
  nextCareerMission,
  pilotLevel,
  recordFlight,
  resetProfile,
  spendCredits,
  unlockedMissions,
} = await import("./progress.ts");
const { MISSIONS } = await import("./missions.ts");

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, String(value));
  }
}

function installStorage(): MemoryStorage {
  const storage = new MemoryStorage();
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
  return storage;
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
});

function makeHud(overrides: Partial<HudSnapshot> = {}): HudSnapshot {
  return {
    met: 500,
    phase: "ended",
    event: "",
    eventFlash: 0,
    alt: 0,
    speed: 0,
    mach: 0,
    gee: 0,
    heat: 0,
    downrange: 0,
    apoAlt: 250_000,
    periAlt: 250_000,
    throttle: 0,
    timeScale: 1,
    paused: false,
    fuel: [],
    q: 0,
    inOrbit: true,
    guidance: "manual",
    autopilotUsed: false,
    camera: "stack",
    hangarOpen: false,
    ended: {
      success: true,
      title: "Orbit confirmed",
      detail: "",
      orbit: true,
      landings: 1,
      landingGoal: 1,
    },
    enginesLit: false,
    vehicle: "helios1",
    payload: "relay",
    recovery: "asds",
    destination: "leo250",
    landings: 1,
    landingGoal: 1,
    cores: 1,
    heading: 0,
    speedForProbe: 0,
    pitchDeg: 0,
    zoomMul: 1,
    viewM: 0,
    fuelName: "",
    fuelFrac: 0.35,
    mission: "leo",
    practice: null,
    objective: "",
    body: "earth",
    apStatus: "",
    peakAlt: 250_000,
    peakSpeed: 7800,
    maxQ: 0,
    missionProgress: 1,
    verticalSpeed: 0,
    horizontalSpeed: 0,
    progradePitchDeg: 0,
    dockDistance: null,
    dockRelativeSpeed: null,
    scenario: "nominal",
    scenarioActive: false,
    contractId: null,
    clamps: false,
    coreAttached: false,
    boostersAttached: false,
    fairingOn: false,
    payloadDeployed: false,
    moonAscent: false,
    moonLanded: false,
    moonAlt: 0,
    evaStep: 0,
    evaPhase: "out",
    evaHold: 0,
    ...overrides,
  };
}

function makeContractHud(): HudSnapshot {
  const mission = MISSIONS.gto;
  return makeHud({
    mission: "gto",
    vehicle: mission.vehicle,
    payload: mission.payload,
    recovery: mission.recovery,
    destination: mission.destination,
    apoAlt: 35_786_000,
    periAlt: 240_000,
    contractId: "heavy-gto",
    scenario: "engine-out",
    scenarioActive: true,
  });
}

describe("pilot progression helpers", () => {
  it("pilotLevel starts at level 1 and follows the 700 XP curve", () => {
    assert.deepEqual(pilotLevel(0), { level: 1, current: 0, next: 700, frac: 0 });
    assert.deepEqual(pilotLevel(700), { level: 2, current: 0, next: 2100, frac: 0 });
    const mid = pilotLevel(1000);
    assert.equal(mid.level, 2);
    assert.equal(mid.current, 300);
    assert.equal(mid.next, 2100);
    assert.ok(Math.abs(mid.frac - 300 / 2100) < 1e-12);
    assert.deepEqual(pilotLevel(-500), { level: 1, current: 0, next: 700, frac: 0 });
    assert.equal(pilotLevel(1000.9).current, 300, "fractional XP floors");
  });

  it("medalFor maps scores to the announced thresholds", () => {
    assert.equal(medalFor(0), "none");
    assert.equal(medalFor(499), "none");
    assert.equal(medalFor(500), "bronze");
    assert.equal(medalFor(649), "bronze");
    assert.equal(medalFor(650), "silver");
    assert.equal(medalFor(799), "silver");
    assert.equal(medalFor(800), "gold");
    assert.equal(medalFor(919), "gold");
    assert.equal(medalFor(920), "platinum");
    assert.equal(medalFor(1000), "platinum");
  });

  it("formatMoney shortens thousands and millions", () => {
    assert.equal(formatMoney(0), "$0");
    assert.equal(formatMoney(999), "$999");
    assert.equal(formatMoney(1000), "$1k");
    assert.equal(formatMoney(2_500_000), "$2.50M");
    assert.equal(formatMoney(12_000_000), "$12.0M");
    assert.equal(formatMoney(-500), "$0", "negative money clamps to zero");
  });

  it("unlockedMissions and nextCareerMission advance with completed missions", () => {
    const base = resetProfile();
    assert.deepEqual([...unlockedMissions(base)], ["leo"]);
    assert.equal(nextCareerMission(base), "leo");

    const afterLeo = { ...base, completed: ["leo" as const] };
    assert.deepEqual([...unlockedMissions(afterLeo)].sort(), ["deploy", "leo"]);
    assert.equal(nextCareerMission(afterLeo), "deploy");

    const afterDeploy = { ...base, completed: ["leo" as const, "deploy" as const] };
    assert.deepEqual(
      [...unlockedMissions(afterDeploy)].sort(),
      ["deploy", "dock", "eva", "gto", "leo"],
    );
    assert.equal(nextCareerMission(afterDeploy), "dock");

    const afterGto = {
      ...base,
      completed: ["leo" as const, "deploy" as const, "dock" as const, "gto" as const],
    };
    assert.ok(unlockedMissions(afterGto).has("lunar"));
    assert.equal(nextCareerMission(afterGto), "lunar");

    const afterLunar = {
      ...afterGto,
      completed: [...afterGto.completed, "lunar" as const],
    };
    assert.ok(unlockedMissions(afterLunar).has("home"));
    assert.equal(nextCareerMission(afterLunar), "home");

    const allCampaign = ["leo", "deploy", "dock", "gto", "lunar", "home"] as const;
    assert.equal(nextCareerMission({ ...base, completed: [...allCampaign] }), null);

    const evaDone = { ...base, completed: ["leo" as const, "deploy" as const, "eva" as const] };
    const unlocked = unlockedMissions(evaDone);
    assert.ok(unlocked.has("capture"));
    assert.ok(unlocked.has("repair"));
  });

  it("flightPayout scales by difficulty and pays a small failure consolation", () => {
    const hud = makeHud();
    assert.equal(flightPayout(hud, "pilot"), 1_880_000);
    assert.equal(flightPayout(hud, "casual"), 1_598_000);
    assert.equal(flightPayout(hud, "sim"), 2_162_000);
    const failed = { ...hud, ended: { ...hud.ended!, success: false } };
    assert.equal(flightPayout({ ...failed, missionProgress: 0.1 }, "pilot"), 0);
    assert.equal(flightPayout({ ...failed, missionProgress: 0.2 }, "pilot"), 0);
    assert.equal(flightPayout({ ...failed, missionProgress: 0.5 }, "pilot"), 75_000);
    assert.equal(
      flightPayout({ ...hud, recovery: "expend", landingGoal: 0, landings: 0 }, "pilot"),
      1_400_000,
      "no recovery payout for an expendable launch",
    );
  });
});

describe("scoring", () => {
  it("a perfect manual flight reaches the 1000-point cap", () => {
    const score = calculateScore(makeHud(), "pilot", 0, false);
    assert.deepEqual(score, {
      score: 1000,
      medal: "platinum",
      xp: 1000,
      base: 560,
      accuracy: 180,
      efficiency: 100,
      recovery: 80,
      manualBonus: 80,
      difficultyMultiplier: 1,
      scenarioBonus: 0,
      contractBonus: 0,
      contractRewardXp: 0,
      contractComplete: false,
      personalBest: true,
      credits: 1_880_000,
    });
  });

  it("difficulty changes XP, not the score, and a manual run earns the manual bonus", () => {
    const manual = makeHud();
    const auto = makeHud({ autopilotUsed: true });
    const manualSim = calculateScore(manual, "sim", 0, false);
    const autoPilot = calculateScore(auto, "pilot", 0, false);
    assert.equal(manualSim.difficultyMultiplier, 1.2);
    assert.equal(manualSim.score, 1000);
    assert.equal(manualSim.xp, 1200);
    assert.equal(autoPilot.manualBonus, 0);
    assert.equal(autoPilot.score, 920);
    assert.equal(autoPilot.medal, "platinum");
    const casual = calculateScore(manual, "casual", 0, false);
    assert.equal(casual.difficultyMultiplier, 0.85);
    assert.equal(casual.xp, 850);
    assert.equal(calculateScore(manual, "pilot", 1000, false).personalBest, false);
  });

  it("a failed flight scores only from progress and pays no medal", () => {
    const failed = makeHud({
      ended: { success: false, title: "Failure", detail: "", orbit: false, landings: 0, landingGoal: 1 },
      missionProgress: 0.5,
      landings: 0,
      apoAlt: 50_000,
      periAlt: -100_000,
    });
    const score = calculateScore(failed, "pilot", 0, false);
    assert.equal(score.score, 130);
    assert.equal(score.medal, "none");
    assert.equal(score.base, 130);
    assert.equal(score.accuracy, 0);
    assert.equal(score.efficiency, 0);
    assert.equal(score.recovery, 0);
    assert.equal(score.manualBonus, 0);
    assert.equal(score.xp, 26);
    assert.equal(score.credits, 75_000);
    assert.equal(score.personalBest, false);

    const barelyStarted = calculateScore({ ...failed, missionProgress: 0.05 }, "pilot", 0, false);
    assert.equal(barelyStarted.xp, 0);
    assert.equal(barelyStarted.credits, 0);
  });

  it("contracts require the canonical stack, scenario and manual guidance", () => {
    const hud = makeContractHud();
    assert.equal(contractSatisfied(hud), true);
    assert.equal(contractSatisfied({ ...hud, vehicle: "custom" }), false);
    assert.equal(contractSatisfied({ ...hud, payload: "relay" }), false);
    assert.equal(contractSatisfied({ ...hud, recovery: "asds" }), false);
    assert.equal(contractSatisfied({ ...hud, destination: "leo400" }), false);
    assert.equal(contractSatisfied({ ...hud, scenario: "prop-leak" }), false);
    assert.equal(contractSatisfied({ ...hud, mission: "leo" }), false);
    assert.equal(
      contractSatisfied({
        ...hud,
        ended: { ...hud.ended!, success: false },
      }),
      false,
    );

    const manualMission = MISSIONS.leo;
    const manual = makeHud({
      mission: "leo",
      vehicle: manualMission.vehicle,
      payload: manualMission.payload,
      recovery: manualMission.recovery,
      destination: manualMission.destination,
      contractId: "manual-orbit",
      scenario: "nominal",
      scenarioActive: false,
    });
    assert.equal(contractSatisfied({ ...manual, autopilotUsed: false }), true);
    assert.equal(contractSatisfied({ ...manual, autopilotUsed: true }), false);
  });

  it("contract rewards pay once and add the contract bonus to the score", () => {
    const hud = makeContractHud();
    const first = calculateScore(hud, "pilot", 0, false);
    assert.equal(first.contractComplete, true);
    assert.equal(first.contractBonus, 60);
    assert.equal(first.contractRewardXp, 520);
    assert.equal(first.scenarioBonus, 45);
    assert.equal(first.score, 1000);

    const again = calculateScore(hud, "pilot", 0, true);
    assert.equal(again.contractComplete, true);
    assert.equal(again.contractBonus, 60);
    assert.equal(again.contractRewardXp, 0, "already-completed contract pays no XP twice");
  });
});

describe("recording flights and saves", () => {
  it("a successful career flight updates totals, XP, credits, best, history and badges", () => {
    installStorage();
    const result = recordFlight(resetProfile(), makeHud(), "pilot", "career", [
      { met: 12.34, alt: 567.8, speed: 123.45, q: 67.89, fuel: 0.98765, verticalSpeed: 12.34 },
    ]);
    const { profile, score, newAchievements } = result;

    assert.equal(score.score, 1000);
    assert.equal(profile.totalFlights, 1);
    assert.equal(profile.successfulFlights, 1);
    assert.equal(profile.xp, 1000);
    assert.equal(profile.credits, 1_880_000);
    assert.deepEqual(profile.completed, ["leo"]);
    assert.equal(profile.cores, 3, "recovered core stays in the yard");
    assert.equal(profile.history.length, 1);
    assert.equal(profile.history[0].mission, "leo");
    assert.equal(profile.history[0].success, true);
    assert.equal(profile.history[0].guidance, "manual");
    assert.equal(profile.history[0].score, 1000);
    assert.equal(profile.history[0].telemetry.length, 1);
    assert.equal(profile.history[0].telemetry[0].met, 12);
    assert.equal(profile.history[0].telemetry[0].fuel, 0.9877);
    assert.equal(profile.best.leo?.score, 1000);
    assert.equal(profile.best.leo?.medal, "platinum");

    const ids = new Set(profile.achievements);
    for (const id of [
      "first-orbit",
      "hand-flown",
      "fleet-saved",
      "fuel-margin",
      "gold-standard",
      "platinum-flight",
    ]) {
      assert.ok(ids.has(id), `missing achievement ${id}`);
    }
    assert.deepEqual(
      newAchievements.map((a) => a.id).sort(),
      [...ids].sort(),
      "new achievements match the first flight's earned set",
    );
    assert.deepEqual(loadProfile(), profile, "recordFlight saves the profile");
  });

  it("a failed career flight keeps failure stats and spends the lost core", () => {
    installStorage();
    const failed = makeHud({
      ended: { success: false, title: "Failure", detail: "", orbit: false, landings: 0, landingGoal: 1 },
      missionProgress: 0.5,
      landings: 0,
      met: 30,
      apoAlt: 20_000,
      periAlt: -100_000,
    });
    const { profile, score, newAchievements } = recordFlight(
      resetProfile(),
      failed,
      "pilot",
      "career",
    );
    assert.equal(score.medal, "none");
    assert.equal(profile.totalFlights, 1);
    assert.equal(profile.successfulFlights, 0);
    assert.deepEqual(profile.completed, []);
    assert.equal(profile.best.leo, undefined);
    assert.equal(profile.cores, 2, "an unrecovered core leaves the yard");
    assert.equal(profile.history[0].success, false);
    assert.deepEqual(newAchievements, []);
    assert.equal(profile.xp, 26);
    assert.equal(profile.credits, 75_000);
  });

  it("a sandbox flight records progress but does not spend cores", () => {
    installStorage();
    const failed = makeHud({
      ended: { success: false, title: "Failure", detail: "", orbit: false, landings: 0, landingGoal: 1 },
      missionProgress: 0.5,
      landings: 0,
      met: 30,
    });
    const { profile } = recordFlight(resetProfile(), failed, "pilot", "sandbox");
    assert.equal(profile.cores, 3);
    assert.deepEqual(profile.completed, []);
  });

  it("contract completion is recorded once and pays its XP once", () => {
    installStorage();
    const hud = makeContractHud();
    const first = recordFlight(resetProfile(), hud, "pilot", "career");
    assert.deepEqual(first.profile.contractsCompleted, ["heavy-gto"]);
    assert.equal(first.score.contractRewardXp, 520);
    assert.ok(first.profile.achievements.includes("contractor"));
    assert.ok(first.profile.completed.includes("gto"));

    const second = recordFlight(first.profile, hud, "pilot", "career");
    assert.deepEqual(second.profile.contractsCompleted, ["heavy-gto"]);
    assert.equal(second.score.contractRewardXp, 0);
    assert.equal(second.score.contractComplete, true);
    assert.equal(second.profile.totalFlights, 2);
    assert.equal(second.profile.successfulFlights, 2);
  });

  it("export and import round-trip a profile and sanitize bad fields", () => {
    installStorage();
    const flown = recordFlight(resetProfile(), makeHud(), "pilot", "career").profile;
    const restored = importProfileJson(exportProfileJson(flown));
    assert.deepEqual(restored, flown);
    assert.equal(JSON.parse(exportProfileJson(flown)).kind, "helios-heavy-pilot");
    assert.equal(JSON.parse(exportProfileJson(flown)).version, 3);

    const dirty = importProfileJson(
      JSON.stringify({
        kind: "helios-heavy-pilot",
        version: 3,
        profile: {
          xp: -50,
          credits: 123.9,
          completed: ["leo", "bogus", "leo"],
          achievements: ["first-orbit", "not-a-real-badge", 42],
          contractsCompleted: ["heavy-gto", "bogus"],
          cores: -2,
          totalFlights: 2,
          successfulFlights: 5,
          history: [
            { mission: "bogus" },
            {
              mission: "leo",
              success: true,
              score: 9999,
              medal: "bogus",
              difficulty: "bogus",
              guidance: "bogus",
              telemetry: [{ met: -5, fuel: 5 }],
            },
          ],
        },
      }),
    );
    assert.equal(dirty.xp, 0);
    assert.equal(dirty.credits, 123);
    assert.deepEqual(dirty.completed, ["leo"]);
    assert.deepEqual(dirty.achievements, ["first-orbit"]);
    assert.deepEqual(dirty.contractsCompleted, ["heavy-gto"]);
    assert.equal(dirty.cores, 0);
    assert.equal(dirty.totalFlights, 2);
    assert.equal(dirty.successfulFlights, 2, "successful flights cannot exceed total flights");
    assert.equal(dirty.history.length, 1, "invalid mission rows are dropped");
    assert.equal(dirty.history[0].score, 1000, "score clamps to 1000");
    assert.equal(dirty.history[0].medal, "none", "invalid medal falls back to none");
    assert.equal(dirty.history[0].difficulty, "pilot");
    assert.equal(dirty.history[0].guidance, "auto");
    assert.equal(dirty.history[0].telemetry[0].met, 0);
    assert.equal(dirty.history[0].telemetry[0].fuel, 1);
  });

  it("importProfileJson rejects files from other apps and empty payloads", () => {
    installStorage();
    assert.throws(() => importProfileJson("null"), /not a Helios pilot record/);
    assert.throws(() => importProfileJson("{not-json"), SyntaxError);
    assert.throws(
      () => importProfileJson(JSON.stringify({ kind: "other-app", profile: { xp: 1 } })),
      /different app/,
    );
    assert.throws(() => importProfileJson(JSON.stringify({ foo: 1 })), /expected progress fields/);
    assert.throws(
      () => importProfileJson(JSON.stringify({ kind: "helios-heavy-pilot", profile: null })),
      /Pilot data is missing/,
    );
  });

  it("buyCore and spendCredits keep credits within bounds and persist", () => {
    installStorage();
    const base = resetProfile();
    assert.equal(buyCore({ ...base, credits: CORE_PRICE - 1 }).credits, CORE_PRICE - 1);
    const bought = buyCore({ ...base, credits: CORE_PRICE + 100, cores: 1 });
    assert.equal(bought.credits, 100);
    assert.equal(bought.cores, 2);
    assert.equal(loadProfile().cores, 2, "buyCore saves the profile");

    const spent = spendCredits({ ...base, credits: 2000 }, 1000.6);
    assert.equal(spent.credits, 999, "spend rounds to the nearest credit");
    assert.equal(spendCredits({ ...base, credits: 100 }, 500).credits, 0);
    assert.equal(spendCredits({ ...base, credits: 100 }, -50).credits, 100);
    assert.equal(loadProfile().credits, 100);
  });
});

