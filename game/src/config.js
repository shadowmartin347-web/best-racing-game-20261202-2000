// Emberline Grand Prix — all tuning in one file.
// The canvas is a fixed 1280x720 logical frame; the renderer scales it to
// fit the window, so nothing here depends on screen size. Distances are
// world pixels on a 3600x2400 circuit map; the speedo reads 0.32 km/h per
// px/s of car speed, so a 780 px/s top speed shows as ~250 km/h.

export const SCREEN = { width: 1280, height: 720 };
export const DT = 1 / 60; // fixed simulation step: 60 updates per second
export const KMH = 0.32; // speed readout scale, km/h per px/s
export const TOTAL_LAPS = 3;
export const FIELD_SIZE = 6; // six cars on the grid
export const SECTORS_PER_LAP = 8; // checkpoints per lap (anti-cut)
export const TOP_SPEED_BASE = 780; // px/s at top factor 1.0

// ---- the three machines: told apart by shape and by how they drive ----
export const MACHINES = [
  {
    id: 'comet', name: 'Comet S', maker: 'Emberline Works',
    color: '#2f7fe0', dark: '#174a8f', accent: '#ffd23e',
    accel: 1.0, top: 1.0, grip: 1.0, steer: 1.0,
    length: 46, width: 22, wing: 'low',
    blurb: 'Balanced all-rounder. Forgiving in the hairpin, honest everywhere.',
  },
  {
    id: 'falcon', name: 'Falcon GT', maker: 'Halcyon Motors',
    color: '#e0402f', dark: '#8f1d12', accent: '#f5f0e6',
    accel: 0.96, top: 1.10, grip: 0.98, steer: 0.98,
    length: 50, width: 21, wing: 'high',
    blurb: 'Long-tail speed machine. Fastest on the straight, lazier to turn.',
  },
  {
    id: 'dart', name: 'Dart RS', maker: 'Kestrel Racing',
    color: '#f2b705', dark: '#8a6500', accent: '#1d2733',
    accel: 1.06, top: 0.96, grip: 1.07, steer: 1.08,
    length: 42, width: 23, wing: 'duck',
    blurb: 'Short, grippy dart. Darts into gaps, brakes latest, tops out early.',
  },
];

// ---- the three circuits: closed loops of control points ----
// Crescent Bay and Harbour Lights are built from true arc points on their
// closing corners (evenly spaced, ~59 px apart) so the loop closes smoothly.
export const CIRCUITS = [
  {
    id: 'crescent', name: 'Crescent Bay', place: 'Coastal circuit',
    halfWidth: 46, seed: 11,
    points: [
      [600, 1900], [1400, 1900], [2300, 1880], [2950, 1800],
      [3300, 1620], [3400, 1350], [3250, 1100],
      [2950, 1000], [2720, 1120], [2480, 1000], [2150, 1120],
      [1800, 950], [1400, 820], [1000, 780],
      [620, 850], [420, 1050], [380, 1400],
      [395, 1620], [400, 1750], [411, 1807], [444, 1856], [493, 1889], [550, 1900],
    ],
    blurb: 'Long main straight, a diving Turn 1, S-curves and a west hairpin.',
  },
  {
    id: 'pinecrest', name: 'Pinecrest Hills', place: 'Mountain circuit',
    halfWidth: 44, seed: 23,
    points: [
      [600, 1500], [1500, 1500], [2300, 1450], [2900, 1300],
      [3200, 1000], [3000, 700], [2600, 600], [2300, 850],
      [1900, 650], [1500, 800], [1200, 550], [800, 600],
      [500, 900], [450, 1200],
    ],
    blurb: 'Switchback hairpins in the pines. Braking wins here, not top speed.',
  },
  {
    id: 'harbour', name: 'Harbour Lights', place: 'Street circuit',
    halfWidth: 42, seed: 37,
    points: [
      [800, 1700], [1600, 1700], [2600, 1680], [3100, 1500],
      [3150, 900], [2800, 700], [2200, 750], [1900, 1000],
      [1500, 800], [900, 820], [600, 1000], [520, 1350],
      [540, 1550], [551, 1607], [584, 1656], [633, 1689], [690, 1700],
    ],
    blurb: 'Walls close in on every side. One mistake is a wall, not a runoff.',
  },
];

// ---- physics tuning (base values; each car multiplies by its factors) ----
export const TUNE = {
  engine: 540, // px/s^2 at full throttle
  brake: 980, // px/s^2
  reverse: 320, // px/s^2, only from near standstill
  offTrackPower: 0.55, // throttle factor on the grass
  gripKeep: 0.80, // lateral velocity kept per step on asphalt (lower = grippier)
  slideKeep: 0.965, // handbrake: the tail steps out, smoke + skid marks
  grassKeep: 0.90, // lateral velocity kept on the grass
  steerSlow: 2.7, // rad/s at crawl
  steerFast: 0.95, // rad/s at top speed
  wallKeep: 0.86, // speed kept after scraping the edge
  rubberBand: 0.10, // AI top-speed swing that keeps the field close
  rubberGain: 0.00008, // ...per px of gap to the player
};

// ---- look ----
export const COLOURS = {
  grassA: '#4d8a3f', grassB: '#45803a',
  sand: '#c9b078', asphalt: '#3a3d44', edgeLine: '#e8e8e8',
  kerbRed: '#d43d2a', kerbWhite: '#f2ede2',
  wall: '#c8ccd2', tyre: '#22242a',
  grandstand: '#8f97a3', standRoof: '#2f6fb2',
  tree: '#2c6b2f', treeDark: '#1f4d24', water: '#2e7fa8',
  panel: 'rgba(12,16,22,0.78)', panelEdge: 'rgba(255,255,255,0.16)',
  text: '#f4f6f8', muted: '#aab4c0', gold: '#ffd23e',
  smoke: 'rgba(220,220,220,0.55)', spark: '#ffd76a',
};

export const TYPEFACE = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_LAP_KEY = 'emberline-gp.best';
