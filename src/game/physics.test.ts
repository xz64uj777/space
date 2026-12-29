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

const {
  wrapAngle,
  lerpAngle,
  clamp,
  altitude,
  density,
  soundSpeed,
  orbitElements,
  surfacePoint,
  downrange,
  heatFlux,
  localG,
  expLerp,
  hash,
} = await import("./physics.ts");
const { GM, R } = await import("./config.ts");

function close(actual: number, expected: number, tolerance: number, label: string) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected} ± ${tolerance}, got ${actual}`,
  );
}

describe("physics: angles and altitude", () => {
  it("wrapAngle folds angles into [-π, π) and maps non-finite input to zero", () => {
    close(wrapAngle(0), 0, 1e-12, "zero");
    close(wrapAngle(2 * Math.PI + 0.5), 0.5, 1e-12, "full turn plus half");
    close(wrapAngle(-2 * Math.PI - 0.5), -0.5, 1e-12, "negative full turn minus half");
    close(wrapAngle(Math.PI - 0.1), Math.PI - 0.1, 1e-12, "just below π");
    close(wrapAngle(Math.PI + 0.1), -Math.PI + 0.1, 1e-12, "just above π");
    assert.equal(wrapAngle(Number.NaN), 0);
    assert.equal(wrapAngle(Number.POSITIVE_INFINITY), 0);
  });

  it("lerpAngle turns along the short arc, not the long one", () => {
    close(lerpAngle(0, 2 * Math.PI - 0.2, 0.5), -0.1, 1e-12, "short arc across zero");
    close(lerpAngle(1, 1 + 2 * Math.PI, 0.5), 1, 1e-12, "equivalent angles");
    close(lerpAngle(-2, 2, 0.25), -2 + 0.25 * (4 - 2 * Math.PI), 1e-12, "long arc wraps the short way");
  });

  it("clamp and lerp helpers keep values inside their range", () => {
    assert.equal(clamp(5, 0, 10), 5);
    assert.equal(clamp(-5, 0, 10), 0);
    assert.equal(clamp(15, 0, 10), 10);
    close(expLerp(0, 10, 1, 0), 0, 1e-12, "zero dt does not move");
    close(expLerp(0, 10, 1, 1), 10 * (1 - Math.exp(-1)), 1e-12, "one time constant");
    close(expLerp(0, 10, 1, 100), 10, 1e-9, "converges to target");
    assert.ok(expLerp(0, 10, 1, 0.5) > 0 && expLerp(0, 10, 1, 0.5) < 10);
  });

  it("altitude is distance above the Earth radius at every bearing", () => {
    close(altitude(R, 0), 0, 1e-6, "equator surface");
    close(altitude(0, R + 100_000), 100_000, 1e-6, "north surface plus 100 km");
    close(altitude(R + 400_000, 0), 400_000, 1e-6, "400 km orbit");
  });

  it("surfacePoint and downrange invert each other near the pad", () => {
    const pad = surfacePoint(0);
    close(pad.x, 0, 1e-6, "pad x");
    close(pad.y, R, 1e-6, "pad y");
    close(downrange(pad.x, pad.y), 0, 1e-6, "pad downrange");
    for (const d of [-120_000, 0, 80_000, 350_000]) {
      const point = surfacePoint(d);
      close(downrange(point.x, point.y), d, 0.05, `downrange roundtrip ${d}`);
    }
  });
});

describe("physics: atmosphere", () => {
  it("density falls with altitude and is zero above the atmosphere", () => {
    assert.equal(density(-100), 1.225);
    assert.equal(density(140_001), 0);
    assert.ok(density(0) > density(10_000));
    assert.ok(density(10_000) > density(25_000));
    assert.ok(density(25_000) > density(50_000));
    assert.ok(density(50_000) > density(80_000));
    assert.ok(density(80_000) > density(120_000));
    assert.ok(density(120_000) > 0);
  });

  it("soundSpeed follows the three atmospheric bands", () => {
    close(soundSpeed(0), 340, 1e-9, "sea level");
    close(soundSpeed(10_999), 340 - (10_999 / 11_000) * 45, 1e-9, "top of first band");
    assert.equal(soundSpeed(11_000), 295);
    assert.equal(soundSpeed(15_000), 295);
    assert.equal(soundSpeed(20_000), 320);
    assert.equal(soundSpeed(30_000), 320);
    assert.equal(soundSpeed(60_000), 300);
  });

  it("heatFlux needs air and speed, and scales with density and speed", () => {
    assert.equal(heatFlux(0, 5000), 0);
    assert.equal(heatFlux(-1, 5000), 0);
    assert.equal(heatFlux(1.225, 79.9), 0);
    assert.ok(heatFlux(1.225, 80) > 0);
    const base = heatFlux(1, 1000);
    close(heatFlux(4, 1000), base * 2, base * 1e-9, "four times density, twice flux");
    close(heatFlux(1, 2000), base * 8, base * 1e-9, "twice speed, eight times flux");
  });
});

describe("physics: orbital elements", () => {
  it("a circular orbit has zero eccentricity and constant altitude", () => {
    const orbitR = R + 250_000;
    const speed = Math.sqrt(GM / orbitR);
    const el = orbitElements(orbitR, 0, 0, speed);
    assert.equal(el.hyperbolic, false);
    close(el.e, 0, 1e-9, "eccentricity");
    close(el.a, orbitR, 1e-3, "semi-major axis");
    close(el.apoAlt, 250_000, 0.01, "apo altitude");
    close(el.periAlt, 250_000, 0.01, "peri altitude");
    assert.ok(el.energy < 0);
  });

  it("a faster tangential burn raises apoapsis above the current periapsis", () => {
    const r = R + 200_000;
    const speed = 1.1 * Math.sqrt(GM / r);
    const el = orbitElements(r, 0, 0, speed);
    assert.equal(el.hyperbolic, false);
    assert.ok(el.energy < 0);
    assert.ok(el.e > 0 && el.e < 1);
    close(el.periAlt, 200_000, 1, "burn point stays periapsis");
    assert.ok(el.apoAlt > el.periAlt);
    close(el.a, (el.apo + el.peri) / 2, 1e-3, "semi-major axis is the mean radius");
  });

  it("escape speed and above produce a hyperbolic orbit with no apoapsis", () => {
    const r = R + 200_000;
    const escape = Math.sqrt((2 * GM) / r);
    const el = orbitElements(r, 0, 0, 1.5 * escape);
    assert.equal(el.hyperbolic, true);
    assert.ok(el.energy > 0);
    assert.equal(el.a, Number.POSITIVE_INFINITY);
    assert.equal(el.apo, Number.POSITIVE_INFINITY);
    assert.equal(el.apoAlt, Number.POSITIVE_INFINITY);
    assert.ok(Number.isFinite(el.periAlt));
  });

  it("gravity is strongest at the surface and weaker above it", () => {
    close(localG(R, 0), GM / (R * R), 1e-12, "surface gravity");
    assert.ok(localG(R, 0) > 9.8 && localG(R, 0) < 9.85);
    assert.ok(localG(R + 400_000, 0) < localG(R, 0));
    assert.ok(localG(0, R + 400_000) > 0);
  });

  it("hash is deterministic and stays in [0, 1)", () => {
    for (const n of [-5, 0, 0.5, 42, 1234.5678]) {
      const value = hash(n);
      assert.equal(hash(n), value);
      assert.ok(value >= 0 && value < 1, `hash(${n}) = ${value}`);
    }
    assert.notEqual(hash(1), hash(2));
  });
});
