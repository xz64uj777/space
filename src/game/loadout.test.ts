import { afterEach, describe, it } from "node:test";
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

const { sanitizeLoadout, loadLoadout, saveLoadout, loadoutForMission } = await import(
  "./loadout.ts"
);
const { loadFlight, saveFlight } = await import("./persist.ts");
const { DEFAULT_CONFIG, STEP } = await import("./config.ts");
const { beginLaunch, createSim, stepSim } = await import("./sim.ts");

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

const FLIGHT_KEY = "helios-flight";

describe("loadout sanitizing", () => {
  it("falls back to the default loadout for missing or malformed data", () => {
    assert.deepEqual(sanitizeLoadout(null), DEFAULT_CONFIG);
    assert.deepEqual(sanitizeLoadout(undefined), DEFAULT_CONFIG);
    assert.deepEqual(sanitizeLoadout("leo"), DEFAULT_CONFIG);
    assert.deepEqual(sanitizeLoadout([]), DEFAULT_CONFIG);
    assert.deepEqual(
      sanitizeLoadout({
        mission: "not-a-mission",
        vehicle: "not-a-vehicle",
        payload: "not-a-payload",
        recovery: "not-a-recovery",
        destination: "not-a-destination",
        guidance: "sideways",
        scenario: "meteor",
        contractId: "not-a-contract",
        build: { cores: 99, tank: "gigantic", engines: 2 },
      }),
      DEFAULT_CONFIG,
    );
  });

  it("keeps a valid mission and fills in that mission's standard stack", () => {
    const dock = sanitizeLoadout({ mission: "dock" });
    assert.equal(dock.mission, "dock");
    assert.equal(dock.vehicle, "helios-heavy");
    assert.equal(dock.payload, "halo");
    assert.equal(dock.recovery, "asds");
    assert.equal(dock.destination, "leo400");
    assert.equal(dock.guidance, "auto");
    assert.equal(dock.scenario, "nominal");
    assert.equal(dock.contractId, null);
    assert.deepEqual(dock.build, DEFAULT_CONFIG.build);
  });

  it("drops scenarios that are not allowed on the selected mission", () => {
    assert.equal(
      sanitizeLoadout({ mission: "dock", scenario: "engine-out" }).scenario,
      "nominal",
    );
    assert.equal(
      sanitizeLoadout({ mission: "leo", scenario: "prop-leak" }).scenario,
      "prop-leak",
    );
  });

  it("accepts only valid build options and clamps bad values", () => {
    assert.deepEqual(
      sanitizeLoadout({ build: { cores: 3, tank: "heavy", engines: 13 } }).build,
      { cores: 3, tank: "heavy", engines: 13 },
    );
    assert.deepEqual(
      sanitizeLoadout({ build: { cores: 2, tank: "medium", engines: 7 } }).build,
      { cores: 1, tank: "std", engines: 9 },
    );
  });
});

describe("contract loadouts", () => {
  it("restores the contract's canonical stack, scenario and guidance", () => {
    const manual = sanitizeLoadout({
      mission: "dock",
      vehicle: "custom",
      payload: "tug",
      recovery: "expend",
      destination: "luna",
      guidance: "auto",
      scenario: "prop-leak",
      contractId: "manual-orbit",
      build: { cores: 3, tank: "heavy", engines: 13 },
    });
    assert.deepEqual(manual, {
      mission: "leo",
      vehicle: "helios1",
      payload: "relay",
      recovery: "asds",
      destination: "leo250",
      guidance: "manual",
      scenario: "nominal",
      contractId: "manual-orbit",
      build: { cores: 3, tank: "heavy", engines: 13 },
    });

    const auto = sanitizeLoadout({
      mission: "leo",
      contractId: "heavy-gto",
      guidance: "auto",
      build: { cores: 1, tank: "small", engines: 5 },
    });
    assert.equal(auto.mission, "gto");
    assert.equal(auto.vehicle, "helios-heavy");
    assert.equal(auto.payload, "probe");
    assert.equal(auto.recovery, "expend");
    assert.equal(auto.destination, "gto");
    assert.equal(auto.guidance, "auto");
    assert.equal(auto.scenario, "engine-out");
    assert.equal(auto.contractId, "heavy-gto");
    assert.deepEqual(auto.build, { cores: 1, tank: "small", engines: 5 });
  });

  it("drops an unknown contract id instead of trusting it", () => {
    const cfg = sanitizeLoadout({
      mission: "leo",
      scenario: "prop-leak",
      contractId: "nope",
      guidance: "manual",
    });
    assert.equal(cfg.contractId, null);
    assert.equal(cfg.mission, "leo");
    assert.equal(cfg.scenario, "prop-leak");
    assert.equal(cfg.guidance, "manual");
  });

  it("loadoutForMission switches stacks while keeping guidance and build", () => {
    const current = sanitizeLoadout({
      mission: "leo",
      guidance: "manual",
      contractId: "manual-orbit",
      build: { cores: 3, tank: "heavy", engines: 13 },
    });
    const next = loadoutForMission("deploy", current);
    assert.equal(next.mission, "deploy");
    assert.equal(next.vehicle, "helios1");
    assert.equal(next.payload, "relay");
    assert.equal(next.recovery, "asds");
    assert.equal(next.destination, "leo400");
    assert.equal(next.guidance, "manual");
    assert.equal(next.scenario, "nominal");
    assert.equal(next.contractId, null);
    assert.deepEqual(next.build, { cores: 3, tank: "heavy", engines: 13 });
  });
});

describe("loadout persistence", () => {
  it("round-trips a saved loadout through localStorage", () => {
    installStorage();
    const cfg = sanitizeLoadout({
      mission: "gto",
      scenario: "engine-out",
      guidance: "manual",
      build: { cores: 3, tank: "std", engines: 9 },
    });
    saveLoadout(cfg);
    assert.deepEqual(loadLoadout(), cfg);
  });

  it("recovers from corrupt or invalid stored loadouts", () => {
    const storage = installStorage();
    storage.setItem("helios-loadout-v1", "{not-json");
    assert.deepEqual(loadLoadout(), DEFAULT_CONFIG);
    storage.setItem("helios-loadout-v1", JSON.stringify({ mission: "dock", scenario: "engine-out" }));
    const loaded = loadLoadout();
    assert.equal(loaded.mission, "dock");
    assert.equal(loaded.scenario, "nominal");
    assert.equal(loaded.vehicle, "helios-heavy");
  });
});

describe("flight persistence", () => {
  const NO_ACT = {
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

  it("clears the saved flight when the sim is in the hangar", () => {
    installStorage();
    const sim = createSim(DEFAULT_CONFIG);
    beginLaunch(sim);
    saveFlight(sim);
    assert.notEqual(loadFlight(), null);

    saveFlight(createSim(DEFAULT_CONFIG));
    assert.equal(loadFlight(), null);
  });

  it("round-trips an active flight as paused and trims long history", () => {
    installStorage();
    const sim = createSim(DEFAULT_CONFIG);
    beginLaunch(sim);
    for (let i = 0; i < 90; i += 1) stepSim(sim, STEP, NO_ACT);
    sim.trail = Array.from({ length: 100 }, (_, i) => ({ x: i, y: -i, a: 0.5 }));
    sim.events = Array.from({ length: 40 }, (_, i) => ({ t: i, label: `event-${i}` }));
    sim.throttle = 0.73;
    saveFlight(sim);

    const loaded = loadFlight();
    assert.ok(loaded, "saved flight should load");
    assert.notEqual(loaded, sim);
    assert.equal(loaded.phase, sim.phase);
    assert.equal(loaded.paused, true, "restored flight waits for the player");
    assert.equal(loaded.timeScale, 1);
    assert.deepEqual(loaded.config, sim.config);
    assert.equal(loaded.throttle, 0.73);
    assert.equal(loaded.trail.length, 80);
    assert.deepEqual(loaded.trail[0], sim.trail[20]);
    assert.equal(loaded.events.length, 24);
    assert.equal(loaded.events.at(-1)?.label, "event-39");
    assert.equal(loaded.core.prop, sim.core.prop);
  });

  it("rejects stale, wrong-version, corrupt and incomplete saves", () => {
    const storage = installStorage();
    const sim = createSim(DEFAULT_CONFIG);
    beginLaunch(sim);
    saveFlight(sim);
    const original = storage.getItem(FLIGHT_KEY);
    assert.ok(original);

    const stale = JSON.parse(original) as { at: number; sim: { t: number } };
    stale.at = Date.now() - 13 * 60 * 60 * 1000;
    storage.setItem(FLIGHT_KEY, JSON.stringify(stale));
    assert.equal(loadFlight(), null, "stale flight");
    assert.equal(storage.getItem(FLIGHT_KEY), null, "stale save is cleared");

    const wrongVersion = JSON.parse(original) as { v: number };
    wrongVersion.v = 1;
    storage.setItem(FLIGHT_KEY, JSON.stringify(wrongVersion));
    assert.equal(loadFlight(), null, "wrong save version");

    storage.setItem(FLIGHT_KEY, "{not-json");
    assert.equal(loadFlight(), null, "corrupt json");
    assert.equal(storage.getItem(FLIGHT_KEY), null, "corrupt save is cleared");

    const badPhase = JSON.parse(original) as { sim: { phase: string } };
    badPhase.sim.phase = "warp-drive";
    storage.setItem(FLIGHT_KEY, JSON.stringify(badPhase));
    assert.equal(loadFlight(), null, "unknown phase");
  });
});
