import { saveFlight } from "./persist";
import type { Sim } from "./types";

export type HostBack = "paused" | "closed" | "exit";

/** Phone is leaving. Freeze the flight and write it before the page is paused. */
export function hostPause(sim: Sim) {
  if (sim.phase !== "hangar" && !sim.ended) sim.paused = true;
  if (sim.phase !== "hangar") saveFlight(sim);
}

/**
 * Android back. Pauses a flight, closes an open sheet, and only asks the
 * activity to exit from the bare hangar. Never toggles and never aborts.
 */
export function hostBack(sim: Sim): HostBack {
  if (typeof window !== "undefined") {
    const detail = { handled: false };
    window.dispatchEvent(new CustomEvent("helios-host-back", { detail }));
    if (detail.handled) return "closed";
  }
  if (sim.phase === "hangar") {
    if (sim.hangarOpen) {
      sim.hangarOpen = false;
      return "closed";
    }
    return "exit";
  }
  if (!sim.ended) sim.paused = true;
  saveFlight(sim);
  return "paused";
}
