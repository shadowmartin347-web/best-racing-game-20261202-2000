// Boot + fixed-step loop. ?shot=<name>&seed=<n> renders one frozen scene for
// the screenshots; otherwise the menu, countdown, race and results run live.
// Everything is static files: no network request, no storage beyond a best lap.
import { SCREEN, DT, CIRCUITS, MACHINES, BEST_LAP_KEY } from './config.js';
import { Race, MODE_MENU, MODE_RACE, MODE_RESULTS } from './game.js';
import { Controls } from './input.js';
import { SoundBank } from './audio.js';
import { render } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / SCREEN.width, window.innerHeight / SCREEN.height);
  canvas.width = SCREEN.width;
  canvas.height = SCREEN.height;
  canvas.style.width = `${Math.floor(SCREEN.width * scale)}px`;
  canvas.style.height = `${Math.floor(SCREEN.height * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

const params = new URLSearchParams(window.location.search);
const audio = new SoundBank();
const input = new Controls(canvas);
let game = new Race(0, 0, 7);

function announce(text) {
  if (status) status.textContent = text;
}

// ---- screenshot mode: one frozen scene, no input, no clock ----
const shotName = params.get('shot');
if (shotName) {
  const seed = Number(params.get('seed') || 7);
  const track = Number(params.get('track') || 0);
  const car = Number(params.get('car') || 0);
  game = stageShot(shotName, track, car, seed);
  render(ctx, game, input);
  announce(`Emberline Grand Prix screenshot: ${shotName}`);
} else {
  // ---- live game ----
  let acc = 0;
  let last = performance.now();
  let bestEver = null;
  try {
    bestEver = JSON.parse(localStorage.getItem(BEST_LAP_KEY) || 'null');
  } catch {
    /* no storage */
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    // Menu keys.
    if (game.mode === MODE_MENU) {
      if (input.was('Enter') || (input.inRect(440, 580, 400, 44) && input.click())) {
        audio.ensure();
        game = new Race(game.menuTrack, game.menuCar, 7);
        game.startRace();
        announce('Race started. Three laps of ' + game.trackDef.name);
      }
      if (input.was('ArrowLeft')) game.menuTrack = (game.menuTrack + CIRCUITS.length - 1) % CIRCUITS.length;
      if (input.was('ArrowRight')) game.menuTrack = (game.menuTrack + 1) % CIRCUITS.length;
      if (input.was('1')) game.menuCar = 0;
      if (input.was('2')) game.menuCar = 1;
      if (input.was('3')) game.menuCar = 2;
      render(ctx, game, input);
      requestAnimationFrame(frame);
      return;
    }
    // Global keys.
    if (input.was('p') || input.was('P') || input.was('Escape')) {
      if (game.mode === MODE_RACE) game.paused = !game.paused;
    }
    if (input.was('m') || input.was('M')) {
      audio.ensure();
      if (game.mode === MODE_RESULTS) {
        game = new Race(game.menuTrack, game.menuCar, 7); // back to the menu
      } else {
        audio.muted = !audio.muted;
      }
    }
    if (input.was('r') || input.was('R')) {
      const t = game.menuTrack;
      const c = game.menuCar;
      game = new Race(t, c, 7);
      game.startRace();
    }
    if (game.mode === MODE_RESULTS && (input.was('Enter') || input.was(' '))) {
      const t = game.menuTrack;
      const c = game.menuCar;
      game = new Race(t, c, 7);
      game.startRace();
    }
    // Fixed-step simulation.
    while (acc >= DT) {
      game.update(input, audio);
      acc -= DT;
    }
    render(ctx, game, input);
    if (game.mode === MODE_RESULTS && game.bestEver && game.bestEver !== bestEver) {
      bestEver = game.bestEver;
      try {
        localStorage.setItem(BEST_LAP_KEY, JSON.stringify(bestEver));
      } catch {
        /* no storage */
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
