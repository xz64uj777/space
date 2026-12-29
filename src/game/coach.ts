import type { Difficulty } from "./settings";
import type { HudSnapshot, MissionId } from "./types";

export type CoachMode = "off" | "auto" | "on";

export type CoachLesson = {
  id: string;
  n: number;
  of: number;
  title: string;
  body: string;
  cue: "none" | "throttle" | "pitch" | "stage" | "auto";
  /** True for fixed step-by-step mission guides, so the card shows Step n/of. */
  guide?: boolean;
};

const GUIDE_MISSIONS: ReadonlySet<MissionId> = new Set<MissionId>([
  "dock",
  "lunar",
  "home",
  "eva",
  "capture",
  "repair",
]);

export function hasCoachGuide(mission: MissionId): boolean {
  return GUIDE_MISSIONS.has(mission);
}

export function coachActive(
  opts: { coach: CoachMode; coachDone: boolean; difficulty: Difficulty },
  successfulFlights: number,
  mission?: MissionId,
): boolean {
  if (opts.coach === "off") return false;
  if (opts.coach === "on") return true;
  if (opts.difficulty === "sim") return false;
  // Hard missions keep their helper cards in Auto, even after the first-orbit
  // coach has been retired for this pilot.
  if (mission && hasCoachGuide(mission)) return true;
  if (opts.coachDone) return false;
  if (successfulFlights > 0) return false;
  return true;
}

function guideBrief(hud: HudSnapshot): CoachLesson | null {
  const auto = hud.guidance === "auto";
  const fly = auto ? " Auto can fly it." : "";
  switch (hud.mission) {
    case "dock":
      return {
        id: "dock-brief",
        n: 1,
        of: 3,
        title: "Dock Aurora",
        body: `Three steps: close the gap, slow down, then dock.${fly}`,
        cue: auto ? "auto" : "none",
        guide: true,
      };
    case "lunar":
      return {
        id: "lunar-brief",
        n: 1,
        of: 4,
        title: "Land the Moon",
        body: `Four steps: parking orbit, coast to the Moon, brake, then land softly.${fly}`,
        cue: auto ? "auto" : "none",
        guide: true,
      };
    case "home":
      return {
        id: "home-brief",
        n: 1,
        of: 7,
        title: "Moon and home",
        body: `Seven steps: reach the Moon, land, lift off, then return to Earth.${fly}`,
        cue: auto ? "auto" : "none",
        guide: true,
      };
    case "eva":
      return {
        id: "eva-brief",
        n: 1,
        of: 3,
        title: "Suit checkout",
        body: `Three stops: stow the tool bag, hold at the antenna, then fly back inside.${fly}`,
        cue: auto ? "auto" : "none",
        guide: true,
      };
    case "capture":
      return {
        id: "capture-brief",
        n: 1,
        of: 3,
        title: "Grab the sat",
        body: `Three steps: chase the derelict, hold to grapple, then fly back inside.${fly}`,
        cue: auto ? "auto" : "none",
        guide: true,
      };
    case "repair":
      return {
        id: "repair-brief",
        n: 1,
        of: 3,
        title: "Truss repair",
        body: `Three steps: bolt the near panel, bolt the far panel, then get back inside.${fly}`,
        cue: auto ? "auto" : "none",
        guide: true,
      };
    default:
      return null;
  }
}

function dockLesson(hud: HudSnapshot): CoachLesson {
  const auto = hud.guidance === "auto";
  const range = hud.dockDistance ?? Number.POSITIVE_INFINITY;
  if (range > 20_000) {
    return {
      id: "dock-1-close",
      n: 1,
      of: 3,
      title: "Close the gap",
      body: auto
        ? "Auto fires the capsule jets toward Aurora. Watch the range count down in the callout."
        : "Point at Aurora and burn to close the gap. Slow down early — the station moves fast too.",
      cue: auto ? "auto" : "throttle",
      guide: true,
    };
  }
  if (range > 1_200) {
    return {
      id: "dock-2-match",
      n: 2,
      of: 3,
      title: "Match its speed",
      body: auto
        ? "Aurora is close. Auto is killing the speed difference. Watch the Δv number fall."
        : "Aurora is close. Slow your drift until the Δv number is low. That number is your speed compared with Aurora.",
      cue: auto ? "auto" : "none",
      guide: true,
    };
  }
  return {
    id: "dock-3-final",
    n: 3,
    of: 3,
    title: "Final approach",
    body: auto
      ? "Auto keeps the last meters slow. Under 150 m and below 18 m/s makes the dock."
      : "Keep the closing speed a crawl. Under 150 m and below 18 m/s makes the dock.",
    cue: auto ? "auto" : "none",
    guide: true,
  };
}

function evaLesson(hud: HudSnapshot): CoachLesson {
  const auto = hud.guidance === "auto";
  const returning = hud.evaPhase === "return";
  if (hud.mission === "eva") {
    if (returning) {
      return {
        id: "eva-3-hatch",
        n: 3,
        of: 3,
        title: "Back inside",
        body: auto
          ? "Suit jets fly you to the hatch. Get within 7 m and slow down to step inside."
          : "Turn toward the hatch and fly back. Get within 7 m and slow down to step inside. The tether turns amber near its limit.",
        cue: auto ? "auto" : "throttle",
        guide: true,
      };
    }
    if (hud.evaStep >= 1) {
      return {
        id: "eva-2-antenna",
        n: 2,
        of: 3,
        title: "Hold at the antenna",
        body: auto
          ? "Auto flies to the antenna and holds you there for 3 seconds."
          : "Aim at the antenna with pitch. Use small jet bursts to stop, then hold still for 3 seconds.",
        cue: auto ? "auto" : "throttle",
        guide: true,
      };
    }
    return {
      id: "eva-1-bag",
      n: 1,
      of: 3,
      title: "Stow the tool bag",
      body: auto
        ? "Suit jets fly the first stop: the tool bag. Oxygen is your fuel gauge; pinch to zoom if you want."
        : "Pitch aims the suit. Throttle fires the forward jet. Fly to the tool bag and slow down inside 8 m.",
      cue: auto ? "auto" : "throttle",
      guide: true,
    };
  }
  if (hud.mission === "capture") {
    if (returning) {
      return {
        id: "capture-3-hatch",
        n: 3,
        of: 3,
        title: "Haul it home",
        body: auto
          ? "The derelict is tied to you. Auto flies back to the hatch; stay inside the long tether."
          : "The derelict is tied to you. Fly back to the hatch and slow down inside 7 m. Watch the long tether and your oxygen.",
        cue: auto ? "auto" : "throttle",
        guide: true,
      };
    }
    if (hud.evaHold > 0) {
      return {
        id: "capture-2-grapple",
        n: 2,
        of: 3,
        title: "Hold to grapple",
        body: auto
          ? "Auto is holding the suit on the derelict for a few seconds. Keep the tether in mind."
          : "Stay within 18 m and below 1.5 m/s. Hold steady for about 3 seconds; the callout counts down.",
        cue: auto ? "auto" : "throttle",
        guide: true,
      };
    }
    return {
      id: "capture-1-chase",
      n: 1,
      of: 3,
      title: "Chase the derelict",
      body: auto
        ? "Suit jets chase the dead satellite about 1.5 km away. Let them fly; oxygen is your gauge."
        : "The dead satellite drifts about 1.5 km away. Aim with pitch, fire jets with throttle, then match its drift.",
      cue: auto ? "auto" : "throttle",
      guide: true,
    };
  }
  // repair
  if (returning) {
    return {
      id: "repair-3-hatch",
      n: 3,
      of: 3,
      title: "Get back inside",
      body: auto
        ? "Both panels are done. Auto flies you back to the hatch; the tether is short."
        : "Both panels are done. Fly back to the hatch and slow down to step inside. The tether is only 560 m.",
      cue: auto ? "auto" : "throttle",
      guide: true,
    };
  }
  if (hud.evaStep >= 1) {
    return {
      id: "repair-2-far",
      n: 2,
      of: 3,
      title: "Bolt the far panel",
      body: auto
        ? "Auto crosses to the far panel and holds you there for 4 seconds."
        : "Fly to the far panel, stop your drift, and hold still for 4 seconds. The tether is short.",
      cue: auto ? "auto" : "throttle",
      guide: true,
    };
  }
  return {
    id: "repair-1-near",
    n: 1,
    of: 3,
    title: "Bolt the near panel",
    body: auto
      ? "Auto flies to the near panel and holds you there for 4 seconds."
      : "The near panel is about 210 m from the hatch. Aim with pitch, fire jets with throttle, then hold still for 4 seconds.",
    cue: auto ? "auto" : "throttle",
    guide: true,
  };
}

const LUNAR_BURN_ALT = 135_000;

function moonLesson(hud: HudSnapshot): CoachLesson {
  const auto = hud.guidance === "auto";
  const home = hud.mission === "home";
  const of = home ? 7 : 4;
  const id = (step: string) => `${home ? "home" : "lunar"}-${step}`;
  if (hud.phase === "orbit") {
    return {
      id: id("1-parking"),
      n: 1,
      of,
      title: "Reach parking orbit",
      body: auto
        ? `Climb to a stable low Earth orbit. Auto waits for the Moon to line up, then lights the Lunar Tug${home ? " for the trip out" : ""}.`
        : "Hold a stable low Earth orbit. When the Moon lines up, burn east to raise your high point toward it.",
      cue: auto ? "auto" : "none",
      guide: true,
    };
  }
  if (hud.phase === "tli") {
    return {
      id: id("2-coast"),
      n: 2,
      of,
      title: "Coast to the Moon",
      body: auto
        ? "Engines off. Auto warps the long coast and the Moon's pull takes over as the distance falls."
        : "Engines off. Let the transfer coast carry you. The Moon's pull takes over as the range closes.",
      cue: "none",
      guide: true,
    };
  }
  if (hud.phase === "lunar") {
    if (hud.moonLanded) {
      if (!home) {
        return {
          id: id("4-touchdown"),
          n: 4,
          of: 4,
          title: "Touchdown",
          body: "You are on the Moon. Keep flying to look around, or return to the hangar.",
          cue: "none",
          guide: true,
        };
      }
      if (hud.moonAscent) {
        return {
          id: id("5-liftoff"),
          n: 5,
          of,
          title: "Lift off",
          body: auto
            ? "Auto lights the Lunar Tug three seconds after touchdown and lifts off. Hold on."
            : "Tap Lift off. Climb away from the Moon, then turn toward Earth.",
          cue: auto ? "auto" : "none",
          guide: true,
        };
      }
      return {
        id: id("6-earthbound"),
        n: 6,
        of,
        title: "Aim for Earth",
        body: auto
          ? "Auto steers the Tug toward Earth. Once the burn is done, the long coast home begins."
          : "Burn away from the Moon toward Earth. Once your path is set, coast home and save fuel for entry.",
        cue: auto ? "auto" : "none",
        guide: true,
      };
    }
    if (hud.moonAlt > LUNAR_BURN_ALT) {
      return {
        id: id("3-aim"),
        n: 3,
        of,
        title: "Aim at the Moon",
        body: auto
          ? "The Moon has you. Auto aims the Tug and saves fuel for a late landing burn. Let the speed fall away."
          : "Point at the Moon and burn off sideways drift. Save fuel for the landing burn.",
        cue: auto ? "auto" : "none",
        guide: true,
      };
    }
    return {
      id: id("4-land"),
      n: 4,
      of,
      title: "Land softly",
      body: auto
        ? "Auto brakes and lowers you to the surface. Touch down softly, under 22 m/s."
        : "Slow your sideways speed, then ease down. Keep your speed under 22 m/s at touchdown.",
      cue: auto ? "auto" : "throttle",
      guide: true,
    };
  }
  return {
    id: id("7-earth-entry"),
    n: 7,
    of: 7,
    title: "Earth entry",
    body: auto
      ? "Auto lets the air brake you and saves fuel for the last meters. Land under 22 m/s."
      : "Let the air brake you. Heat will spike — that's normal. Save fuel for the last meters and land under 22 m/s.",
    cue: auto ? "auto" : "none",
    guide: true,
  };
}

/** Context-sensitive first-orbit tutor and fixed step guides for hard missions. */
export function nextLesson(hud: HudSnapshot): CoachLesson {
  const auto = hud.guidance === "auto";
  const of = 8;

  if (hud.phase === "hangar") {
    const brief = guideBrief(hud);
    if (brief) return brief;
    return {
      id: "brief",
      n: 1,
      of,
      title: "First orbit",
      body: auto
        ? "Autopilot can fly this. Watch throttle, pitch, and Stage so you can take over later."
        : "Throttle on the right. Pitch arrows on the left. Stage at the bottom. Follow the cards.",
      cue: auto ? "auto" : "none",
    };
  }

  if (hud.phase === "countdown" || hud.clamps) {
    return {
      id: "hold",
      n: 2,
      of,
      title: "Hold 100%",
      body: "Keep throttle at MAX. The stack lights at T−0. Do not Stage yet — clamps are still on.",
      cue: "throttle",
    };
  }

  if (hud.phase === "ascent") {
    if (hud.alt < 2500 && hud.pitchDeg > 78) {
      return {
        id: "lift",
        n: 3,
        of,
        title: "Clear the tower",
        body: auto
          ? "Stay vertical for a few seconds, then the stack will start the gravity turn."
          : "Stay near vertical. In a few seconds, tap → to start pitching east.",
        cue: auto ? "auto" : "pitch",
      };
    }
    if (hud.q > 32_000) {
      return {
        id: "maxq",
        n: 4,
        of,
        title: "Max-Q",
        body: "Thickest air load. Hold attitude — don't yank pitch through this band.",
        cue: "none",
      };
    }
    if (hud.boostersAttached && hud.fuelFrac < 0.2) {
      return {
        id: "boost",
        n: 5,
        of,
        title: "Booster sep",
        body: auto
          ? "Side cores are almost dry. Auto will Stage them. That's the punch you feel."
          : "Boosters are almost dry. Tap STAGE now.",
        cue: auto ? "auto" : "stage",
      };
    }
    if (hud.coreAttached && !hud.boostersAttached && hud.fuelFrac < 0.18) {
      return {
        id: "core",
        n: 5,
        of,
        title: "Stage the core",
        body: auto
          ? "Main core is empty. Auto stages to the upper. MECO, then the vacuum engine lights."
          : "Core is empty. Tap STAGE to light the upper.",
        cue: auto ? "auto" : "stage",
      };
    }
    if (hud.fairingOn && hud.alt > 80_000) {
      return {
        id: "fairing",
        n: 6,
        of,
        title: "Fairing",
        body: auto
          ? "Air is thin. Fairing drops around 100 km so you stop hauling dead mass."
          : "Above ~100 km, tap STAGE to drop the fairing.",
        cue: auto ? "auto" : "stage",
      };
    }
    if (hud.pitchDeg > 55) {
      return {
        id: "turn",
        n: 3,
        of,
        title: "Gravity turn",
        body: auto
          ? "Nose comes down to build eastward speed. Cyan path should start to arc."
          : "Tap → to lower the nose. Aim for about 45° by 20 km. Cyan path shows where you're going.",
        cue: auto ? "auto" : "pitch",
      };
    }
    return {
      id: "ascent",
      n: 4,
      of,
      title: "Climb and go east",
      body: "Watch apoapsis on the path. You want it above 200 km before you coast.",
      cue: "none",
    };
  }

  if (hud.phase === "coast") {
    return {
      id: "coast",
      n: 6,
      of,
      title: "Coast to apo",
      body: "Engines off. Ride to the high point (APO). Don't burn until you're near it — that's cheaper.",
      cue: "none",
    };
  }

  if (hud.phase === "circularize") {
    return {
      id: "circ",
      n: 7,
      of,
      title: "Circularize",
      body: auto
        ? "Burn near apo, nose almost level, until peri stays above 160 km."
        : "Near apo, throttle up, nose 0–10°. Burn until peri is above 160 km. Then cut.",
      cue: auto ? "auto" : "throttle",
    };
  }

  if (
    hud.mission === "dock" &&
    (hud.phase === "orbit" || (hud.inOrbit && hud.dockDistance !== null))
  ) {
    return dockLesson(hud);
  }

  if (
    (hud.mission === "eva" || hud.mission === "capture" || hud.mission === "repair") &&
    (hud.phase === "orbit" || hud.inOrbit)
  ) {
    return evaLesson(hud);
  }

  if (hud.mission === "lunar" || hud.mission === "home") {
    if (
      hud.phase === "orbit" ||
      hud.phase === "tli" ||
      hud.phase === "lunar" ||
      hud.phase === "return"
    ) {
      return moonLesson(hud);
    }
  }

  if (hud.inOrbit || hud.phase === "orbit") {
    if (hud.mission === "deploy" && !hud.payloadDeployed) {
      return {
        id: "deploy",
        n: 8,
        of,
        title: "Deploy",
        body: "You're in orbit. Tap STAGE to release the payload when the window is called.",
        cue: "stage",
      };
    }
    return {
      id: "orbit",
      n: 8,
      of,
      title: "You're in orbit",
      body: "Peri is high enough that you won't fall back. Closed cyan path = you stay up.",
      cue: "none",
    };
  }

  return {
    id: "follow",
    n: 1,
    of: 1,
    title: "Fly the objective",
    body: hud.objective || "Follow the callouts and watch apo / peri.",
    cue: "none",
  };
}
