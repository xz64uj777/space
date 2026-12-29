import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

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

const { MISSION_ORDER, MISSIONS, nextMissionId, nextSpacewalk, isSpacewalkMission } = await import(
  "./missions.ts"
);
const { CONTRACTS, CONTRACT_ORDER, SCENARIOS, scenarioAllowed } = await import(
  "./challenges.ts"
);
const {
  DEFAULT_CONFIG,
  DESTINATIONS,
  MISSION_PAY,
  PAYLOADS,
  RECOVERY,
  VEHICLES,
  landingGoal,
  reserveFor,
  specOf,
  stackPrice,
} = await import("./config.ts");

describe("missions and campaign order", () => {
  it("every mission definition matches its key and has a valid stack", () => {
    assert.equal(Object.keys(MISSIONS).length, 9, "six campaign missions plus three spacewalks");
    assert.equal(MISSION_ORDER.length, 6, "six campaign missions in order");
    for (const id of MISSION_ORDER) {
      assert.ok(id in MISSIONS, `ordered mission ${id} exists`);
    }
    for (const [id, mission] of Object.entries(MISSIONS)) {
      assert.equal(mission.id, id);
      assert.ok(mission.name.length > 0);
      assert.ok(mission.blurb.length > 0);
      assert.ok(mission.steps.length > 0, `${id} has flight steps`);
      assert.ok(mission.destination in DESTINATIONS, `${id} destination`);
      assert.ok(mission.payload in PAYLOADS, `${id} payload`);
      assert.ok(mission.vehicle in VEHICLES, `${id} vehicle`);
      assert.ok(mission.recovery in RECOVERY, `${id} recovery`);
    }
    for (const id of ["eva", "capture", "repair"] as const) {
      assert.ok(id in MISSIONS, `spacewalk ${id} exists`);
    }
  });

  it("nextMissionId walks the main campaign and stops at the end", () => {
    assert.equal(nextMissionId("leo"), "deploy");
    assert.equal(nextMissionId("deploy"), "dock");
    assert.equal(nextMissionId("dock"), "gto");
    assert.equal(nextMissionId("gto"), "lunar");
    assert.equal(nextMissionId("lunar"), "home");
    assert.equal(nextMissionId("home"), null);
    assert.equal(nextMissionId("eva"), null, "spacewalk is not part of the main order");
  });

  it("spacewalks form their own eva -> capture -> repair chain", () => {
    assert.equal(nextSpacewalk("eva"), "capture");
    assert.equal(nextSpacewalk("capture"), "repair");
    assert.equal(nextSpacewalk("repair"), null);
    assert.equal(nextSpacewalk("leo"), null);
    for (const id of ["eva", "capture", "repair"] as const) {
      assert.equal(isSpacewalkMission(id), true);
    }
    for (const id of ["leo", "deploy", "dock", "gto", "lunar", "home"] as const) {
      assert.equal(isSpacewalkMission(id), false);
    }
  });
});

describe("emergency scenarios and contracts", () => {
  it("scenarioAllowed enables only missions where the failure makes sense", () => {
    const missions = ["leo", "deploy", "dock", "gto", "lunar", "home"] as const;
    for (const mission of missions) {
      assert.equal(scenarioAllowed("nominal", mission), true, `nominal ${mission}`);
    }
    assert.equal(scenarioAllowed("rcs-degraded", "dock"), true);
    assert.equal(scenarioAllowed("rcs-degraded", "leo"), false);
    for (const mission of ["leo", "deploy"] as const) {
      assert.equal(scenarioAllowed("prop-leak", mission), true, `prop-leak ${mission}`);
    }
    assert.equal(scenarioAllowed("prop-leak", "dock"), false);
    for (const mission of ["leo", "deploy", "gto"] as const) {
      assert.equal(scenarioAllowed("engine-out", mission), true, `engine-out ${mission}`);
    }
    assert.equal(scenarioAllowed("engine-out", "lunar"), false);
  });

  it("every contract has a valid scenario, mission, reward and id", () => {
    assert.deepEqual([...CONTRACT_ORDER].sort(), Object.keys(CONTRACTS).sort());
    for (const [id, contract] of Object.entries(CONTRACTS)) {
      assert.equal(contract.id, id);
      assert.ok(contract.name.length > 0);
      assert.ok(contract.blurb.length > 0);
      assert.ok(contract.rewardXp > 0, `${id} reward`);
      assert.ok(contract.mission in MISSIONS, `${id} mission`);
      assert.ok(contract.scenario in SCENARIOS, `${id} scenario`);
      assert.equal(
        scenarioAllowed(contract.scenario, contract.mission),
        true,
        `${id} scenario is legal on its mission`,
      );
    }
    assert.equal(CONTRACTS["manual-orbit"].manualRequired, true);
    assert.notEqual(CONTRACTS["heavy-gto"].manualRequired, true);
  });
});

describe("vehicle configuration and pricing", () => {
  it("specOf returns company hardware or the custom build", () => {
    for (const vehicle of Object.values(VEHICLES)) {
      assert.ok(vehicle.cores === 1 || vehicle.cores === 3);
      assert.ok(vehicle.tank === "small" || vehicle.tank === "std" || vehicle.tank === "heavy");
      assert.ok(vehicle.engines === 5 || vehicle.engines === 9 || vehicle.engines === 13);
    }
    for (const [id, vehicle] of Object.entries(VEHICLES)) {
      const cfg = { ...DEFAULT_CONFIG, vehicle: id as (typeof DEFAULT_CONFIG)["vehicle"] };
      assert.deepEqual(specOf(cfg), {
        cores: vehicle.cores,
        tank: vehicle.tank,
        engines: vehicle.engines,
      });
    }
    const custom = {
      ...DEFAULT_CONFIG,
      vehicle: "custom" as const,
      build: { cores: 3 as const, tank: "heavy" as const, engines: 13 as const },
    };
    assert.deepEqual(specOf(custom), custom.build);
  });

  it("company vehicles are free and custom stacks price by parts", () => {
    assert.equal(stackPrice(DEFAULT_CONFIG), 0);
    assert.equal(
      stackPrice({ ...DEFAULT_CONFIG, vehicle: "helios-heavy" }),
      0,
      "heavy is company hardware",
    );
    const custom = (build: { cores: 1 | 3; tank: "small" | "std" | "heavy"; engines: 5 | 9 | 13 }) => ({
      ...DEFAULT_CONFIG,
      vehicle: "custom" as const,
      build,
    });
    assert.equal(stackPrice(custom({ cores: 1, tank: "small", engines: 5 })), 520_000);
    assert.equal(stackPrice(custom({ cores: 1, tank: "std", engines: 9 })), 960_000);
    assert.equal(
      stackPrice(custom({ cores: 1, tank: "heavy", engines: 13 })),
      520_000 + 460_000 + 640_000,
    );
    assert.equal(
      stackPrice(custom({ cores: 3, tank: "heavy", engines: 13 })),
      1_450_000 + 460_000 + 640_000,
    );
  });

  it("recovery reserves and landing goals follow the vehicle and mode", () => {
    assert.equal(reserveFor("expend", true), 0.012);
    assert.equal(reserveFor("expend", false), 0.012);
    assert.equal(reserveFor("rtls", true), 0.22);
    assert.equal(reserveFor("rtls", false), 0.26);
    assert.equal(reserveFor("asds", true), 0.2);
    assert.equal(reserveFor("asds", false), 0.16);

    assert.equal(landingGoal({ ...DEFAULT_CONFIG, recovery: "expend" }), 0);
    assert.equal(landingGoal(DEFAULT_CONFIG), 1);
    const heavy = { ...DEFAULT_CONFIG, vehicle: "helios-heavy" as const };
    assert.equal(landingGoal({ ...heavy, recovery: "asds" }), 3);
    assert.equal(landingGoal({ ...heavy, recovery: "rtls" }), 3);
    const customOne = {
      ...DEFAULT_CONFIG,
      vehicle: "custom" as const,
      recovery: "rtls" as const,
      build: { cores: 1 as const, tank: "std" as const, engines: 9 as const },
    };
    assert.equal(landingGoal(customOne), 1);
  });

  it("every mission pays a positive base reward", () => {
    for (const id of Object.keys(MISSIONS)) {
      assert.ok((MISSION_PAY as Record<string, number>)[id] > 0, `${id} payout`);
    }
  });
});
