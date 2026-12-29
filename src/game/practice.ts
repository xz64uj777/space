import type { MissionId, PracticeId } from "./types";

export type PracticeDef = {
  id: PracticeId;
  mission: MissionId;
  title: string;
  detail: string;
};

export const PRACTICE_STARTS: PracticeDef[] = [
  {
    id: "dock-final",
    mission: "dock",
    title: "Final dock",
    detail: "Start in orbit 300 m from Station Aurora.",
  },
  {
    id: "lunar-burn",
    mission: "lunar",
    title: "Moon landing burn",
    detail: "Start low over the Moon at the landing burn.",
  },
  {
    id: "eva-bag",
    mission: "eva",
    title: "Tool bag",
    detail: "Start outside, 30 m from the tool bag.",
  },
  {
    id: "eva-antenna",
    mission: "eva",
    title: "Antenna",
    detail: "Start outside, 30 m from the antenna.",
  },
  {
    id: "capture-grapple",
    mission: "capture",
    title: "Grapple the sat",
    detail: "Start near the derelict, ready to hold and grapple.",
  },
  {
    id: "repair-near",
    mission: "repair",
    title: "Near panel",
    detail: "Start outside, 40 m from the near panel.",
  },
  {
    id: "repair-far",
    mission: "repair",
    title: "Far panel",
    detail: "Start outside, 40 m from the far panel.",
  },
];

export function practiceStartsFor(mission: MissionId): PracticeDef[] {
  return PRACTICE_STARTS.filter((p) => p.mission === mission);
}

export function practiceDef(id: PracticeId | null | undefined): PracticeDef | undefined {
  return PRACTICE_STARTS.find((p) => p.id === id);
}

export function practiceLabel(id: PracticeId | null | undefined): string {
  return practiceDef(id)?.title ?? "Practice";
}
