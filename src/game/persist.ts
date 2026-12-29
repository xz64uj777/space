import { createSim } from "./sim";
import type { MissionConfig, Sim, SimPhase } from "./types";

const KEY = "helios-flight";
const VERSION = 2;
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

const PHASES: SimPhase[] = [
  "hangar",
  "countdown",
  "ascent",
  "coast",
  "circularize",
  "orbit",
  "tli",
  "lunar",
  "return",
  "ended",
];

type FlightSave = {
  v: number;
  at: number;
  sim: Sim;
};

function canStore() {
  return typeof localStorage !== "undefined";
}

type NativeFlight = {
  stash: (json: string) => void;
  readFlight: () => string;
  clear: () => void;
};

function nativeBridge(): NativeFlight | null {
  const host = typeof window === "undefined" ? undefined : window;
  const bridge = (host as (Window & { HeliosBridge?: NativeFlight }) | undefined)?.HeliosBridge;
  if (!bridge || typeof bridge.stash !== "function" || typeof bridge.readFlight !== "function") return null;
  return bridge;
}

function savedAt(raw: string | null): number {
  if (!raw) return 0;
  try {
    const save = JSON.parse(raw) as FlightSave;
    return save && save.v === VERSION && typeof save.at === "number" ? save.at : 0;
  } catch {
    return 0;
  }
}

function readBest(): string | null {
  const local = canStore() ? localStorage.getItem(KEY) : null;
  let bridged: string | null = null;
  try {
    const raw = nativeBridge()?.readFlight();
    bridged = raw ? raw : null;
  } catch {
    bridged = null;
  }
  const best = savedAt(bridged) > savedAt(local) ? bridged : local;
  if (best && best !== local && canStore()) {
    try {
      localStorage.setItem(KEY, best);
    } catch {
      /* quota */
    }
  }
  return best;
}

export function clearFlight() {
  if (canStore()) {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* quota / private mode */
    }
  }
  try {
    nativeBridge()?.clear();
  } catch {
    /* bridge missing */
  }
}

export function saveFlight(sim: Sim) {
  if (!canStore()) return;
  if (sim.phase === "hangar") {
    clearFlight();
    return;
  }
  try {
    const slim: Sim = {
      ...sim,
      trail: sim.trail.length > 80 ? sim.trail.slice(-80) : sim.trail,
      flyers: sim.flyers.slice(0, 36),
      events: sim.events.slice(-24),
    };
    const payload: FlightSave = { v: VERSION, at: Date.now(), sim: slim };
    const json = JSON.stringify(payload);
    if (canStore()) localStorage.setItem(KEY, json);
    try {
      nativeBridge()?.stash(json);
    } catch {
      /* the page copy is enough when the bridge is missing */
    }
  } catch {
    /* ignore quota */
  }
}

export function loadFlight(): Sim | null {
  try {
    const raw = readBest();
    if (!raw) return null;
    const save = JSON.parse(raw) as FlightSave;
    if (!save || save.v !== VERSION || typeof save.at !== "number") return null;
    if (Date.now() - save.at > MAX_AGE_MS) {
      clearFlight();
      return null;
    }
    return hydrateSim(save.sim);
  } catch {
    clearFlight();
    return null;
  }
}

function hydrateSim(raw: Sim): Sim | null {
  if (!raw || typeof raw !== "object") return null;
  if (!PHASES.includes(raw.phase) || raw.phase === "hangar") return null;
  if (!raw.config || typeof raw.config !== "object") return null;
  if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return null;
  const cfg = raw.config as MissionConfig;
  const base = createSim(cfg);
  return {
    ...base,
    ...raw,
    config: { ...base.config, ...cfg, build: { ...base.config.build, ...cfg.build } },
    paused: true,
    timeScale: 1,
    shake: 0,
    boosterL: { ...base.boosterL, ...raw.boosterL },
    boosterR: { ...base.boosterR, ...raw.boosterR },
    core: { ...base.core, ...raw.core },
    upper: { ...base.upper, ...raw.upper },
    cam: {
      ...base.cam,
      ...raw.cam,
      savedZoom: { ...base.cam.savedZoom, ...(raw.cam?.savedZoom ?? {}) },
    },
    flyers: Array.isArray(raw.flyers) ? raw.flyers : [],
    trail: Array.isArray(raw.trail) ? raw.trail : [],
    events: Array.isArray(raw.events) ? raw.events : [],
    ended: raw.ended ?? null,
  };
}
