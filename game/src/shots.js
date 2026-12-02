// Deterministic screenshot scenes. Each shot plays the real race forward
// from a fresh grid with the same autopilot that drives the AI (the player
// car is driven by it too), then freezes the frame — so every screenshot
// is a moment a real race actually produces, and the same seed always
// yields the same pixels. No composites, no hand-placed cars. Seeking
// advances the simulation in fixed 0.25 s chunks until a predicate holds,
// so the freeze point is deterministic too.
import { DT, TOTAL_LAPS } from './config.js';
import { Race, MODE_RACE, MODE_RESULTS } from './game.js';
import { aiControls } from './ai.js';

// The player's autopilot: the same line-following, corner-braking driver
// as the AI, with a racing offset of its own so it fights for position. It
// pulls the handbrake to rotate the car into a tight hairpin, the way a
// player does.
function autopilot(game) {
  const p = game.player;
  const inp = aiControls(
    p,
    { offset: -8, skill: 1.0, wobble: 0.4 },
    game.circuit,
    game.cars,
    p.progress,
    DT,
    game.time,
  );
  const ahead = game.circuit.at(p.s + Math.max(80, p.speed * 0.3));
  if (ahead.curv > 0.004 && p.speed > 300 && p.onTrack) inp.handbrake = true;
  return inp;
}

// Drive the race forward for `seconds` of simulated time, player on autopilot.
function simulate(game, seconds, audio) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    if (game.mode === MODE_RESULTS) return false;
    const inp = game.mode === MODE_RACE ? autopilot(game) : { steer: 0, throttle: 0, brake: false, handbrake: false };
    game.update({ drive: () => inp }, audio);
  }
  return true;
}

// Advance in 0.25 s chunks until `pred(game)` holds or `maxSeconds` elapse.
function seek(game, pred, maxSeconds, audio) {
  const chunks = Math.round(maxSeconds / 0.25);
  for (let i = 0; i < chunks; i++) {
    if (pred(game)) return true;
    if (game.mode === MODE_RESULTS) return pred(game);
    simulate(game, 0.25, audio);
  }
  return pred(game);
}

const silent = { count() {}, lap() {}, thud() {}, fanfare() {}, update() {} };

// Stage one named scene on a fresh race and freeze it for the renderer.
// `track` / `car` pick the menu selection; every scene uses Crescent Bay +
// Comet S (the default) unless the shot says otherwise.
export function stageShot(name, trackIndex, carIndex, seed) {
  const game = new Race(trackIndex, carIndex, seed);
  game.shotMode = true;
  game.startRace();
  // Countdown first (2.9 s of lights), then race.
  simulate(game, 3.0, silent);
  const L = game.circuit.length;
  if (name === 'cover') {
    // Final lap, out of the last corner and charging at the chequered
    // line: track, cars, LAP 3/3, a big speed number and the finish line
    // ahead, all in one frame. (The line is at s = 0; the straight after
    // it belongs to the next lap, so the approach is the shot.)
    seek(
      game,
      (g) => g.player.lap === TOTAL_LAPS && g.player.bestS > L - 500 && g.player.bestS < L - 60 && g.player.speed > 330,
      120,
      silent,
    );
    game.time = 1.25; // frozen animation clock: flags, smoke and trees still
    return game;
  }
  if (name === 'hairpin') {
    // Lap 2, deep in the west hairpin: player drifting, rivals tight
    // behind, smoke and skid marks on the road. The freeze must catch the
    // slide itself (drift flag, or its smoke still in the air — the plume
    // now lives 1.8 s, so the window is generous), not just the corner.
    const smoking = (g) => g.particles.some((pt) => pt.kind === 'smoke');
    const found = seek(
      game,
      (g) => {
        const p = g.player;
        return (
          p.lap === 2 &&
          g.circuit.at(p.s).curv > 0.0045 &&
          p.speed > 150 &&
          p.speed < 420 &&
          (p.drift > 0.3 || smoking(g))
        );
      },
      60,
      silent,
    );
    if (!found) {
      seek(
        game,
        (g) => {
          const p = g.player;
          return p.lap === 2 && g.circuit.at(p.s).curv > 0.0045 && p.speed > 150 && p.speed < 420;
        },
        120,
        silent,
      );
    }
    game.time = 1.25;
    return game;
  }
  if (name === 'curves') {
    // Lap 2 S-curves: the field spread through the esses at speed, the
    // minimap showing the whole circuit shape.
    const found = seek(
      game,
      (g) => {
        const p = g.player;
        const c = g.circuit.at(p.s).curv;
        return p.lap === 2 && c > 0.001 && c < 0.004 && p.speed > 420;
      },
      120,
      silent,
    );
    if (!found) {
      // Fallback: mid-lap-2, wherever the race has got to — still a real
      // mid-race frame, never a staged one.
      seek(game, (g) => g.player.lap === 2 && g.player.bestS > L / 2, 120, silent);
    }
    game.time = 1.25;
    return game;
  }
  if (name === 'finish') {
    // The whole race, to the chequered flag: results screen over the final
    // frame, positions and best laps decided by the finish line.
    let guard = 0;
    while (game.mode !== MODE_RESULTS && guard < 400) {
      simulate(game, 5, silent);
      guard++;
    }
    game.time = 1.25;
    return game;
  }
  // Unknown name: the cover scene.
  seek(game, (g) => g.player.lap === TOTAL_LAPS && g.player.bestS > L - 400 && g.player.bestS < L - 80, 120, silent);
  game.time = 1.25;
  return game;
}

export const SHOT_NAMES = ['cover', 'hairpin', 'curves', 'finish'];
