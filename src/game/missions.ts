import type { Destination, MissionId, PayloadId, Recovery, VehicleId } from "./types";

export type MissionDef = {
  id: MissionId;
  name: string;
  blurb: string;
  destination: Destination;
  payload: PayloadId;
  vehicle: VehicleId;
  recovery: Recovery;
  steps: string[];
};

export const MISSION_ORDER: MissionId[] = ["leo", "deploy", "dock", "gto", "lunar", "home"];

export function nextMissionId(current: MissionId): MissionId | null {
  const i = MISSION_ORDER.indexOf(current);
  if (i < 0 || i >= MISSION_ORDER.length - 1) return null;
  return MISSION_ORDER[i + 1];
}

/** Side-branch follow-up. The main campaign order is unchanged. */
export function nextSpacewalk(current: MissionId): MissionId | null {
  if (current === "eva") return "capture";
  if (current === "capture") return "repair";
  return null;
}

export function isSpacewalkMission(id: MissionId): boolean {
  return id === "eva" || id === "capture" || id === "repair";
}

export const MISSIONS: Record<MissionId, MissionDef> = {
  leo: {
    id: "leo",
    name: "Orbit insert",
    blurb: "Reach a stable circular low Earth orbit.",
    destination: "leo250",
    payload: "relay",
    vehicle: "helios1",
    recovery: "asds",
    steps: ["Leave atmosphere", "Circularize", "Hold peri above 160 km"],
  },
  deploy: {
    id: "deploy",
    name: "Deploy relay",
    blurb: "Insert to 400 km and release Meridian Relay.",
    destination: "leo400",
    payload: "relay",
    vehicle: "helios1",
    recovery: "asds",
    steps: ["Reach 400 km class orbit", "Deploy the satellite"],
  },
  dock: {
    id: "dock",
    name: "Dock Aurora",
    blurb: "Match Halo Crew with Station Aurora in 400 km.",
    destination: "leo400",
    payload: "halo",
    vehicle: "helios-heavy",
    recovery: "asds",
    steps: ["Reach station orbit", "Close to <150 m", "Match speed and dock"],
  },
  gto: {
    id: "gto",
    name: "GTO inject",
    blurb: "Throw Farin Probe onto a geostationary transfer.",
    destination: "gto",
    payload: "probe",
    vehicle: "helios-heavy",
    recovery: "expend",
    steps: ["Build a parking orbit", "Raise apo near 36 000 km", "Keep peri above 160 km"],
  },
  lunar: {
    id: "lunar",
    name: "Land the Moon",
    blurb: "Trans-lunar injection, capture, and a soft landing.",
    destination: "luna",
    payload: "tug",
    vehicle: "helios-heavy",
    recovery: "expend",
    steps: ["Earth parking orbit", "Raise apo to the Moon", "Soft-land on the surface"],
  },
  home: {
    id: "home",
    name: "Moon and home",
    blurb: "Land, lift off, and bring the stack back to Earth.",
    destination: "luna",
    payload: "tug",
    vehicle: "helios-heavy",
    recovery: "expend",
    steps: ["Land on the Moon", "Ascent from the surface", "Survive Earth entry and land"],
  },
  eva: {
    id: "eva",
    name: "Suit checkout",
    blurb: "Bag, antenna check, then back through the hatch.",
    destination: "leo400",
    payload: "halo",
    vehicle: "helios1",
    recovery: "asds",
    steps: ["Reach orbit and egress", "Stow the tool bag", "Hold at the antenna", "Return before the tether runs out"],
  },
  capture: {
    id: "capture",
    name: "Grab the sat",
    blurb: "Match a drifting satellite, hold still to grapple, then bring it home.",
    destination: "leo400",
    payload: "halo",
    vehicle: "helios1",
    recovery: "asds",
    steps: ["Reach orbit", "Match the derelict and hold", "Haul it back inside the tether"],
  },
  repair: {
    id: "repair",
    name: "Truss repair",
    blurb: "Bolt two truss panels, then ingress. The tether is short.",
    destination: "leo400",
    payload: "halo",
    vehicle: "helios1",
    recovery: "asds",
    steps: ["Hold on the near panel", "Hold on the far panel", "Return to the hatch"],
  },
};
