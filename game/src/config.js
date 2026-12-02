// Sunset Hook — configuration: one place for every number the race is tuned from.
// Physics numbers are the lab-verified R48/R65/R93 set (see win-playbook): they are not
// guesses, they are the values the autopilot measured 11.106 s / 0 collisions with.
export const VIEW = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const TOTAL_LAPS = 3;

// --- Car physics (R48, verified in Node 21/21 in the R48 lab) ---
export const CAR = {
  accel: 800, // px/s^2 of forward thrust
  brake: 1200, // px/s^2 of braking
  maxSpeed: 400, // px/s on the straight
  drag: 0.8, // exponential drag coefficient
  steer: 3.2, // rad/s at full speed
  drift: 0.85, // lateral-grip loss while drifting
  gripRecover: 6, // grip restored per second
  radius: 12, // collision circle
  reverseMax: 140, // R63 reverse gear
  steerMin: 0.25, // R63 steering floor while throttle is down
};

// --- Track: 10-waypoint hook circuit + chicane (R63), 14 checkpoints ---
export const TRACK = {
  halfWidth: 60, // corridor half-width; kerbs sit on the edge
  checkpoints: 14,
  // Clockwise from the main straight. The hook bites at the top-left (W6-W7),
  // the S-chicane cuts through the middle (W7-W8-W9).
  // Flowing hook circuit: no single corner turns more than ~56 degrees, so
  // the spline's local radius stays above ~56 px everywhere — the R65 arc
  // limit for a 90-degree corner with a 12 px car. (An earlier S-chicane
  // layout pinched to R=33 at two apexes; the car needs 0.91 rad/s there and
  // only has 0.80, so it ground the wall forever. The shape keeps a sweeper
  // S down the left side instead of a sharp chicane.)
  waypoints: [
    { x: 350, y: 590 },
    { x: 1010, y: 590 },
    { x: 1150, y: 470 },
    { x: 1140, y: 220 },
    { x: 990, y: 110 },
    { x: 700, y: 95 },
    { x: 450, y: 110 },
    { x: 280, y: 200 },
    { x: 240, y: 380 },
    { x: 260, y: 470 },
  ],
};

// --- Rubber-band (R62): only maxSpeed, gap in seconds, pace-match 0.90 ---
export const RUBBER = {
  gainPerSecond: 0.03, // +3% maxSpeed per second behind
  lossPerSecond: 0.06, // -6% per second ahead
  clampUp: 0.12,
  clampDown: -0.24,
  smooth: 4, // exponential smoothing per second
  paceMatch: 0.9, // AI ahead by >3.5 s matches 90% of the player
  paceGap: 3.5,
  floor: 0.3, // never slower than 30% of base
};

// --- Autopilot (R65 + R93): racing line, lookahead, DRAG-M10 braking ---
export const PILOT = {
  lookaheadBase: 55, // Ld = 55 + 0.12 * speed
  lookaheadSpeed: 0.12,
  safety: 0.9, // vTarget multiplier
  gasAngle: 1.4, // gas while |heading error| < 1.4 rad
  steerDead: 0.06,
  brakeAngle: 1.0,
  brakeSpeed: 0.5, // brake while turning hard above 50% speed
  chordPx: 128, // R annotation chord (kPx=128)
};

// --- Boost pads: two strips that pay back a good line ---
export const BOOST_PADS = [
  { x: 700, y: 590, w: 90, h: 44, angle: 0 }, // main straight
  { x: 820, y: 100, w: 90, h: 44, angle: 0 }, // top straight
];
export const BOOST = { accelMult: 1.9, seconds: 1.0, cooldown: 2.0 };

// --- The field: four drivers, four silhouettes, four colours ---
export const DRIVERS = [
  { name: 'COMET', number: 7, color: '#E23B3B', dark: '#8F1D1D', sprite: 'car-comet.png', player: true },
  { name: 'TIDE', number: 3, color: '#1FA8A0', dark: '#0E5A55', sprite: 'car-tide.png', player: false },
  { name: 'EMBER', number: 9, color: '#F5A623', dark: '#9A6405', sprite: 'car-ember.png', player: false },
  { name: 'VIOLET', number: 5, color: '#7C5CFF', dark: '#4630A8', sprite: 'car-violet.png', player: false },
];

// --- Presentation ---
export const HUD = {
  minimapScale: 1 / 6,
  minimapX: 1042,
  minimapY: 576,
  minimapW: 214,
  minimapH: 120,
};
export const TITLE = 'SUNSET HOOK';
export const SUBTITLE = '3 Laps, 4 Cars, 14 Checkpoints, 1 Flag — Outrun the Pack Before the Last Lap';
export const BEST_KEY = 'sunset-hook-best-ms';
