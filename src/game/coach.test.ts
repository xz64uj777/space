import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { HudSnapshot } from "./types.ts";

const { coachActive, hasCoachGuide, nextLesson } = await import("./coach.ts");

function makeHud(overrides: Partial<HudSnapshot> = {}): HudSnapshot {
  return {
    met: 500,
    phase: "orbit",
    event: "",
    eventFlash: 0,
    alt: 400_000,
    speed: 7_600,
    mach: 0,
    gee: 0,
    heat: 0,
    downrange: 0,
    apoAlt: 400_000,
    periAlt: 400_000,
    throttle: 0,
    timeScale: 1,
    paused: false,
    fuel: [],
    q: 0,
    inOrbit: true,
    guidance: "auto",
    autopilotUsed: true,
    camera: "stack",
    hangarOpen: false,
    ended: null,
    enginesLit: false,
    vehicle: "helios1",
    payload: "relay",
    recovery: "asds",
    destination: "leo400",
    landings: 0,
    landingGoal: 1,
    cores: 1,
    heading: 0,
    speedForProbe: 0,
    pitchDeg: 0,
    zoomMul: 1,
    viewM: 0,
    fuelName: "",
    fuelFrac: 0.5,
    mission: "leo",
    practice: null,
    objective: "",
    body: "earth",
    apStatus: "",
    peakAlt: 400_000,
    peakSpeed: 7_600,
    maxQ: 0,
    missionProgress: 0.72,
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

describe("hard-mission coach activation", () => {
  it("keeps helper cards in Auto for hard missions after the first-orbit coach retires", () => {
    const done = { coach: "auto" as const, coachDone: true, difficulty: "pilot" as const };
    assert.equal(coachActive(done, 4), false, "easy missions stay quiet after coach is done");
    for (const mission of ["dock", "lunar", "home", "eva", "capture", "repair"] as const) {
      assert.equal(hasCoachGuide(mission), true, `${mission} has a guide`);
      assert.equal(coachActive(done, 4, mission), true, `${mission} keeps its guide in Auto`);
    }
    for (const mission of ["leo", "deploy", "gto"] as const) {
      assert.equal(hasCoachGuide(mission), false, `${mission} has no fixed guide`);
    }
  });

  it("still respects Off, On and Simulation difficulty", () => {
    assert.equal(
      coachActive({ coach: "off", coachDone: false, difficulty: "pilot" }, 0, "dock"),
      false,
    );
    assert.equal(
      coachActive({ coach: "on", coachDone: true, difficulty: "sim" }, 4, "leo"),
      true,
    );
    assert.equal(
      coachActive({ coach: "auto", coachDone: false, difficulty: "sim" }, 0, "lunar"),
      false,
    );
    assert.equal(coachActive({ coach: "auto", coachDone: false, difficulty: "pilot" }, 0), true);
    assert.equal(coachActive({ coach: "auto", coachDone: false, difficulty: "pilot" }, 1), false);
  });
});

describe("docking helper cards", () => {
  it("walks through closing, matching speed and final approach", () => {
    const far = nextLesson(makeHud({ mission: "dock", dockDistance: 50_000 }));
    assert.equal(far.id, "dock-1-close");
    assert.deepEqual([far.n, far.of, far.guide], [1, 3, true]);

    const middle = nextLesson(makeHud({ mission: "dock", dockDistance: 8_000 }));
    assert.equal(middle.id, "dock-2-match");
    assert.deepEqual([middle.n, middle.of, middle.guide], [2, 3, true]);

    const final = nextLesson(makeHud({ mission: "dock", dockDistance: 400 }));
    assert.equal(final.id, "dock-3-final");
    assert.deepEqual([final.n, final.of, final.guide], [3, 3, true]);
    assert.match(final.body, /150 m/);
    assert.match(final.body, /18 m\/s/);
  });

  it("uses manual wording when autopilot is off", () => {
    const manual = nextLesson(
      makeHud({ mission: "dock", guidance: "manual", dockDistance: 8_000 }),
    );
    assert.equal(manual.id, "dock-2-match");
    assert.match(manual.body, /Δv/);
    assert.doesNotMatch(manual.body, /Auto is killing/);
  });
});

describe("Moon helper cards", () => {
  it("covers parking orbit, lunar coast, aiming and the landing burn", () => {
    const steps = [
      nextLesson(makeHud({ mission: "lunar", phase: "orbit" })),
      nextLesson(makeHud({ mission: "lunar", phase: "tli", body: "moon" })),
      nextLesson(makeHud({ mission: "lunar", phase: "lunar", body: "moon", moonAlt: 500_000 })),
      nextLesson(makeHud({ mission: "lunar", phase: "lunar", body: "moon", moonAlt: 50_000 })),
    ];
    assert.deepEqual(
      steps.map((l) => [l.id, l.n, l.of]),
      [
        ["lunar-1-parking", 1, 4],
        ["lunar-2-coast", 2, 4],
        ["lunar-3-aim", 3, 4],
        ["lunar-4-land", 4, 4],
      ],
    );
    assert.ok(steps.every((l) => l.guide));
    assert.match(steps[3].body, /22 m\/s/);
  });

  it("shows touchdown if the player keeps flying after landing", () => {
    const landed = nextLesson(
      makeHud({ mission: "lunar", phase: "lunar", body: "moon", moonLanded: true }),
    );
    assert.equal(landed.id, "lunar-4-touchdown");
    assert.deepEqual([landed.n, landed.of], [4, 4]);
  });

  it("covers landing, lift off, Earthbound and entry on Moon and home", () => {
    const landing = nextLesson(
      makeHud({ mission: "home", phase: "lunar", body: "moon", moonAlt: 50_000 }),
    );
    const liftoff = nextLesson(
      makeHud({
        mission: "home",
        phase: "lunar",
        body: "moon",
        moonLanded: true,
        moonAscent: true,
      }),
    );
    const earthbound = nextLesson(
      makeHud({ mission: "home", phase: "lunar", body: "moon", moonLanded: true }),
    );
    const entry = nextLesson(makeHud({ mission: "home", phase: "return" }));
    assert.deepEqual(
      [landing, liftoff, earthbound, entry].map((l) => [l.id, l.n, l.of]),
      [
        ["home-4-land", 4, 7],
        ["home-5-liftoff", 5, 7],
        ["home-6-earthbound", 6, 7],
        ["home-7-earth-entry", 7, 7],
      ],
    );
    assert.ok(entry.body.includes("22 m/s"));
  });
});

describe("spacewalk helper cards", () => {
  it("follows the tool bag, antenna and hatch on Suit checkout", () => {
    const bag = nextLesson(makeHud({ mission: "eva", evaStep: 0, evaPhase: "out" }));
    const antenna = nextLesson(makeHud({ mission: "eva", evaStep: 1, evaPhase: "out" }));
    const hatch = nextLesson(makeHud({ mission: "eva", evaStep: 1, evaPhase: "return" }));
    assert.deepEqual(
      [bag, antenna, hatch].map((l) => [l.id, l.n, l.of]),
      [
        ["eva-1-bag", 1, 3],
        ["eva-2-antenna", 2, 3],
        ["eva-3-hatch", 3, 3],
      ],
    );
    assert.ok([bag, antenna, hatch].every((l) => l.guide));
  });

  it("follows chase, hold and hatch on Grab the sat", () => {
    const chase = nextLesson(makeHud({ mission: "capture", evaPhase: "out", evaHold: 0 }));
    const hold = nextLesson(makeHud({ mission: "capture", evaPhase: "out", evaHold: 1.2 }));
    const hatch = nextLesson(makeHud({ mission: "capture", evaPhase: "return" }));
    assert.deepEqual(
      [chase, hold, hatch].map((l) => [l.id, l.n, l.of]),
      [
        ["capture-1-chase", 1, 3],
        ["capture-2-grapple", 2, 3],
        ["capture-3-hatch", 3, 3],
      ],
    );
  });

  it("follows near panel, far panel and hatch on Truss repair", () => {
    const near = nextLesson(makeHud({ mission: "repair", evaStep: 0, evaPhase: "out" }));
    const far = nextLesson(makeHud({ mission: "repair", evaStep: 1, evaPhase: "out" }));
    const hatch = nextLesson(makeHud({ mission: "repair", evaStep: 1, evaPhase: "return" }));
    assert.deepEqual(
      [near, far, hatch].map((l) => [l.id, l.n, l.of]),
      [
        ["repair-1-near", 1, 3],
        ["repair-2-far", 2, 3],
        ["repair-3-hatch", 3, 3],
      ],
    );
  });

  it("uses manual suit instructions when autopilot is off", () => {
    const near = nextLesson(
      makeHud({ mission: "repair", guidance: "manual", evaStep: 0, evaPhase: "out" }),
    );
    assert.match(near.body, /pitch/i);
    assert.match(near.body, /throttle/i);
    assert.doesNotMatch(near.body, /Auto flies/);
  });
});

describe("hangar briefings", () => {
  it("gives each hard mission a short step plan before launch", () => {
    const expected = {
      dock: 3,
      lunar: 4,
      home: 7,
      eva: 3,
      capture: 3,
      repair: 3,
    } as const;
    for (const [mission, of] of Object.entries(expected)) {
      const brief = nextLesson(
        makeHud({
          mission: mission as keyof typeof expected,
          phase: "hangar",
          inOrbit: false,
          hangarOpen: true,
        }),
      );
      assert.equal(brief.id, `${mission}-brief`);
      assert.equal(brief.n, 1);
      assert.equal(brief.of, of);
      assert.equal(brief.guide, true);
    }
  });
});
