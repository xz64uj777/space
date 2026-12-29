export type VehicleId = "helios-light" | "helios1" | "helios-heavy" | "custom";
export type PayloadId = "relay" | "halo" | "probe" | "tug";
export type Recovery = "expend" | "rtls" | "asds";
export type Destination = "leo250" | "leo400" | "gto" | "luna";
export type Guidance = "auto" | "manual";
export type FollowId = "stack" | "boosterL" | "boosterR" | "core" | "earth";
export type MissionId = "leo" | "deploy" | "dock" | "gto" | "lunar" | "home" | "eva" | "capture" | "repair";
export type PracticeId =
  | "dock-final"
  | "lunar-burn"
  | "eva-bag"
  | "eva-antenna"
  | "capture-grapple"
  | "repair-near"
  | "repair-far";
export type ScenarioId = "nominal" | "engine-out" | "prop-leak" | "rcs-degraded";
export type ContractId = "engine-out-orbit" | "leaky-relay" | "degraded-dock" | "manual-orbit" | "heavy-gto";
export type TankSize = "small" | "std" | "heavy";

export type BuildSpec = {
  cores: 1 | 3;
  tank: TankSize;
  engines: 5 | 9 | 13;
};

export type MissionConfig = {
  mission: MissionId;
  vehicle: VehicleId;
  payload: PayloadId;
  recovery: Recovery;
  destination: Destination;
  guidance: Guidance;
  scenario: ScenarioId;
  contractId: ContractId | null;
  build: BuildSpec;
};

export type SimPhase =
  | "hangar"
  | "countdown"
  | "ascent"
  | "coast"
  | "circularize"
  | "orbit"
  | "tli"
  | "lunar"
  | "return"
  | "ended";

export type FlyerPhase =
  | "boostback"
  | "coast"
  | "entry"
  | "landing"
  | "done"
  | "free";

export type Stage = {
  name: string;
  dry: number;
  prop: number;
  propMax: number;
  engines: number;
  ispSL: number;
  ispVac: number;
  thrustSL: number;
  thrustVac: number;
  attached: boolean;
  reserve: number;
  throttleLimit: number;
};

export type Flyer = {
  id: string;
  role: "boosterL" | "boosterR" | "core" | "payload" | "fairing" | "debris";
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  omega: number;
  dry: number;
  prop: number;
  propMax: number;
  engines: number;
  ispSL: number;
  ispVac: number;
  thrustSL: number;
  thrustVac: number;
  throttle: number;
  cd: number;
  area: number;
  alive: boolean;
  landed: boolean;
  exploded: boolean;
  soot: number;
  heatFlux: number;
  heatLoad: number;
  phase: FlyerPhase;
  legs: number;
  fins: number;
  targetX: number;
  targetY: number;
  width: number;
  height: number;
  age: number;
  predictT: number;
  predAngleErr: number;
};

export type TrailPoint = { x: number; y: number; a: number };

export type Camera = {
  x: number;
  y: number;
  vis: number;
  roll: number;
  zoomMul: number;
  zoomVis: number;
  offsetX: number;
  offsetY: number;
  /** Last zoom for each Cam preset so cycling does not get stuck at Earth scale. */
  savedZoom: Partial<Record<FollowId, number>>;
};

export type EndState = {
  success: boolean;
  title: string;
  detail: string;
  orbit: boolean;
  landings: number;
  landingGoal: number;
};

export type Sim = {
  config: MissionConfig;
  /** Set when the flight started from a practice start. */
  practice: PracticeId | null;
  phase: SimPhase;
  ended: EndState | null;
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  omega: number;
  throttle: number;
  heavy: boolean;
  boosterL: Stage;
  boosterR: Stage;
  core: Stage;
  upper: Stage;
  fairingMass: number;
  fairingJettisoned: boolean;
  payloadMass: number;
  payloadKind: PayloadId;
  payloadDeployed: boolean;
  events: { t: number; label: string }[];
  lastEvent: string;
  eventFlash: number;
  gee: number;
  heatFlux: number;
  heatLoad: number;
  q: number;
  maxQ: number;
  maxQCalled: boolean;
  trail: TrailPoint[];
  trailAcc: number;
  flyers: Flyer[];
  cam: Camera;
  follow: FollowId;
  shake: number;
  timeScale: number;
  paused: boolean;
  auto: boolean;
  /** True once autopilot has been used during this flight; manual medals require a fully hand-flown mission. */
  autopilotUsed: boolean;
  circStarted: boolean;
  strongback: number;
  enginesLit: boolean;
  /** MET when upper should light after stage sep; 0 = idle. */
  upperIgniteAt: number;
  clamps: boolean;
  peakAlt: number;
  peakSpeed: number;
  landings: number;
  landingGoal: number;
  targetApo: number;
  targetPeri: number;
  gto: boolean;
  rng: number;
  hangarOpen: boolean;
  deployTimer: number;
  coastWarpArmed: boolean;
  throttleHold: boolean;
  /** MET until which stage/sep input is ignored (sticky Space lock). */
  stageLockUntil: number;
  /** Plain-language autopilot status for HUD. */
  apStatus: string;
  lastAlt: number;
  atmo: "pad" | "leave" | "vac" | "enter";
  body: "earth" | "moon";
  moonLanded: boolean;
  /** MET of lunar touchdown; 0 until first touchdown. */
  moonTouchdownAt: number;
  /** True once the payload Lunar Tug has taken over from the launch upper stage. */
  tugActivated: boolean;
  /** True once the trans-lunar injection burn has started. */
  tliBurning: boolean;
  /** True after the one-time lunar arrival corridor correction is complete. */
  lunarApproachDone: boolean;
  /** True after the final geostationary-transfer injection reaches target apo. */
  gtoComplete: boolean;
  /** True after lunar liftoff on the Moon-and-home mission. */
  homebound: boolean;
  docked: boolean;
  stationX: number;
  stationY: number;
  objective: string;
  /** True once the selected emergency scenario has begun affecting the flight. */
  scenarioTriggered: boolean;
  /** Suit is outside the spacecraft. */
  evaActive: boolean;
  /** Worksite or tool has been placed for this spacewalk. */
  evaSpawned: boolean;
  evaX: number;
  evaY: number;
  evaVx: number;
  evaVy: number;
  evaHeading: number;
  evaOmega: number;
  /** Suit jet propellant, 1 = full. */
  evaRcs: number;
  /** Suit oxygen, 1 = full. */
  evaO2: number;
  /** Suit jet command shown on the throttle bar during a spacewalk. */
  evaJet: number;
  evaPhase: "out" | "return";
  /** Seconds spent on the repair panel. */
  evaHold: number;
  evaTargetX: number;
  evaTargetY: number;
  evaTargetVx: number;
  evaTargetVy: number;
  /** Suit position relative to the ship, meters. World position is derived from this. */
  evaOx: number;
  evaOy: number;
  evaRvx: number;
  evaRvy: number;
  /** Current worksite relative to the ship. */
  tgtOx: number;
  tgtOy: number;
  tgtRvx: number;
  tgtRvy: number;
  /** 0 = first stop, 1 = second stop, then the return to the hatch. */
  evaStep: number;
  /** True once the player pinches or zooms during the walk. */
  evaCamFree: boolean;
  /** Ship zoom saved at egress so the walk's auto-frame cannot stick. */
  evaShipZoom: number;
  evaTaut: boolean;
};

export type FuelBar = { name: string; frac: number; active: boolean };

export type HudSnapshot = {
  met: number;
  phase: SimPhase;
  event: string;
  eventFlash: number;
  alt: number;
  speed: number;
  mach: number;
  gee: number;
  heat: number;
  downrange: number;
  apoAlt: number;
  periAlt: number;
  throttle: number;
  timeScale: number;
  paused: boolean;
  fuel: FuelBar[];
  q: number;
  inOrbit: boolean;
  guidance: Guidance;
  autopilotUsed: boolean;
  camera: FollowId;
  hangarOpen: boolean;
  ended: EndState | null;
  enginesLit: boolean;
  vehicle: VehicleId;
  payload: PayloadId;
  recovery: Recovery;
  destination: Destination;
  landings: number;
  landingGoal: number;
  /** Cores this flight took out of the yard. 1 for a single stick, 3 for Heavy. */
  cores: number;
  heading: number;
  speedForProbe: number;
  pitchDeg: number;
  zoomMul: number;
  viewM: number;
  fuelName: string;
  fuelFrac: number;
  mission: MissionId;
  practice: PracticeId | null;
  objective: string;
  body: "earth" | "moon";
  apStatus: string;
  peakAlt: number;
  peakSpeed: number;
  maxQ: number;
  missionProgress: number;
  /** Velocity along the local radial axis. Positive = climbing. */
  verticalSpeed: number;
  /** Velocity along the local prograde tangent. */
  horizontalSpeed: number;
  /** Pitch angle of the velocity vector, same convention as pitchDeg. */
  progradePitchDeg: number;
  /** Docking-only range to Station Aurora, meters. */
  dockDistance: number | null;
  /** Docking-only closing speed magnitude, m/s. */
  dockRelativeSpeed: number | null;
  scenario: ScenarioId;
  scenarioActive: boolean;
  contractId: ContractId | null;
  clamps: boolean;
  coreAttached: boolean;
  boostersAttached: boolean;
  fairingOn: boolean;
  payloadDeployed: boolean;
  moonAscent: boolean;
  /** True once the active Moon mission has touched down. */
  moonLanded: boolean;
  /** Height above the lunar surface, meters. */
  moonAlt: number;
  /** Spacewalk stop index: 0 = first stop, 1 = second stop. */
  evaStep: number;
  /** Spacewalk leg: outbound to a worksite or back to the hatch. */
  evaPhase: "out" | "return";
  /** Seconds held at the current spacewalk worksite. */
  evaHold: number;
};

export type Actions = {
  pitch: number;
  throttleDelta: number;
  throttleMax: boolean;
  throttleCut: boolean;
  throttleAbs: number | null;
  stage: boolean;
  camera: boolean;
  warp: boolean;
  pause: boolean;
  abort: boolean;
  zoom: number;
  zoomHold: number;
  cameraSlot: number | null;
  autoToggle: boolean;
};
