// Race state: menu -> countdown -> racing -> results. Owns the cars, the lap
// and sector bookkeeping (a lap only counts when every sector was passed in
// order — no cutting the infield), positions, times and the finish.
import { MACHINES, CIRCUITS, TOTAL_LAPS, FIELD_SIZE, DT, SECTORS_PER_LAP } from './config.js';
import { Circuit } from './track.js';
import { spawnCar, advanceCar, collideCars } from './physics.js';
import { makeDriver, aiControls } from './ai.js';
import { mulberry32 } from './random.js';

export const MODE_MENU = 'menu';
export const MODE_COUNTDOWN = 'countdown';
export const MODE_RACE = 'race';
export const MODE_RESULTS = 'results';

export class Race {
  constructor(trackIndex, carIndex, seed) {
    this.rng = mulberry32(seed);
    this.trackDef = CIRCUITS[trackIndex];
    this.circuit = new Circuit(this.trackDef);
    this.carDef = MACHINES[carIndex];
    this.seed = seed;
    this.mode = MODE_MENU;
    this.time = 0; // animation clock (frozen in shot mode)
    this.raceTime = 0; // clock since GO
    this.countT = 0; // countdown progress
    this.countStage = 0; // 0..3 lights, 4 = GO
    this.paused = false;
    this.shotMode = false;
    this.toasts = [];
    this.particles = []; // smoke + sparks, {x, y, vx, vy, life, max, kind}
    this.skids = []; // skid marks, {x, y, a, life}
    this.camX = 0;
    this.camY = 0;
    this.camZoom = 1;
    this.results = null;
    this.bestEver = null;
    this.menuTrack = trackIndex;
    this.menuCar = carIndex;
    this.buildGrid();
  }

  buildGrid() {
    const t = this.circuit;
    this.cars = [];
    // Grid: two-wide staggered rows behind the line. The player starts at
    // the back (P6), so the opening lap is a fight through the field.
    const defs = [...this.pickRivals(), this.carDef];
    for (let i = 0; i < FIELD_SIZE; i++) {
      const row = Math.floor(i / 2);
      const side = i % 2;
      const s = t.length - 60 - row * 72;
      const lat = side === 0 ? -20 : 20;
      const car = spawnCar(t, defs[i], s, lat, i + 1);
      car.isPlayer = i === FIELD_SIZE - 1;
      this.cars.push(car);
    }
    this.player = this.cars[this.cars.length - 1];
    this.drivers = this.cars.map((c, i) => (c.isPlayer ? null : makeDriver(i, this.rng)));
    // Camera starts on the player.
    this.camX = this.player.x;
    this.camY = this.player.y;
  }

  pickRivals() {
    const pool = MACHINES.filter((c) => c.id !== this.carDef.id);
    const rivals = [];
    const order = [0, 1, 0, 1, 0]; // alternate the two other machines
    for (let i = 0; i < FIELD_SIZE - 1; i++) rivals.push(pool[order[i] % pool.length]);
    return rivals;
  }

  get playerCar() {
    return this.player;
  }

  startRace() {
    this.mode = MODE_COUNTDOWN;
    this.countT = 0;
    this.countStage = 0;
    this.raceTime = 0;
    this.toasts = [];
    this.results = null;
    for (const c of this.cars) {
      c.lap = 1;
      c.sector = 0;
      c.bestS = c.s;
      c.progress = 0;
      c.lapStart = 0;
      c.lastLap = null;
      c.bestLap = null;
      c.lapTimes = [];
      c.finished = false;
      c.finishTime = null;
      c.vx = 0;
      c.vy = 0;
      c.speed = 0;
    }
  }

  // ---- one fixed step; called from the fixed-step loop in main.js ----
  update(input, audio) {
    if (this.paused || this.mode === MODE_MENU) return;
    this.time += DT;
    if (this.mode === MODE_COUNTDOWN) {
      this.countT += DT;
      const stage = Math.min(3, Math.floor(this.countT / 0.85));
      if (stage !== this.countStage) {
        this.countStage = stage;
        audio.count(false);
      }
      if (this.countT >= 3 * 0.85 + 0.35) {
        this.mode = MODE_RACE;
        this.countStage = 4;
        audio.count(true);
        this.toast('GO!', 1.2);
      }
      return;
    }
    if (this.mode !== MODE_RACE) return;
    this.raceTime += DT;

    // Player.
    const p = this.player;
    const pIn = { steer: 0, throttle: 0, brake: false, handbrake: false };
    const drive = input.drive();
    pIn.steer = drive.steer;
    pIn.throttle = drive.throttle;
    pIn.brake = drive.brake;
    pIn.handbrake = drive.handbrake;
    advanceCar(p, pIn, this.circuit, DT);

    // AI.
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (c.isPlayer || c.finished) continue;
      const inp = aiControls(c, this.drivers[i], this.circuit, this.cars, p.progress, DT, this.time);
      advanceCar(c, inp, this.circuit, DT);
    }

    // Car-car bumps.
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) collideCars(this.cars[i], this.cars[j]);
    }

    // Lap / sector bookkeeping for every car.
    for (const c of this.cars) this.bookkeep(c, audio);

    // Particles + skid marks age.
    this.ageFx(DT);

    // Camera: follow the player with a little lookahead, zoom out with speed.
    const look = 0.35;
    const tx = p.x + p.vx * look;
    const ty = p.y + p.vy * look;
    this.camX += (tx - this.camX) * 0.08;
    this.camY += (ty - this.camY) * 0.08;
    const targetZoom = 1 - Math.min(0.14, (p.speed / p.topSpeedPx) * 0.14);
    this.camZoom += (targetZoom - this.camZoom) * 0.05;

    // Engine + skid audio.
    audio.update(p.speed / p.topSpeedPx, p.drift > 0.3, true);
    if (p.scrape > 0.5 && p.sparkT > 0) {
      audio.thud();
      p.sparkT = 0;
    }

    // Drift smoke + skid marks from the player and any sliding AI.
    for (const c of this.cars) {
      if (c.drift > 0.3) this.spawnSmoke(c);
      if (c.drift > 0.5 && this.skids.length < 400) {
        this.skids.push({ x: c.x, y: c.y, a: c.heading, life: 6 });
      }
    }

    // Race over when the player finishes: freeze the field into results.
    if (p.finished && !this.results) this.finishRace();
  }

  bookkeep(c, audio) {
    if (c.finished) return; // a finished car's progress is locked at the line
    const t = this.circuit;
    const L = t.length;
    // Progress along the lap: bestS only ever moves forward, wrapping at the
    // line. ds is the forward step since last frame (wrap-corrected).
    let ds = c.s - c.bestS;
    if (ds < -L / 2) ds += L; // wrapped past the line forward
    else if (ds > L / 2) ds -= L; // reversing back over the line
    c.bestS = (c.bestS + Math.max(0, ds)) % L;
    c.wrongWay = ds < -2;
    c.progress = (c.lap - 1) * L + c.bestS;
    // Sectors advance one at a time, in order. Cutting the infield jumps
    // bestS ahead but cannot skip a sector — the lap simply never counts
    // until the car drives the whole loop properly.
    const sectorLen = L / SECTORS_PER_LAP;
    const newSector = Math.floor(c.bestS / sectorLen);
    if (newSector === c.sector + 1) {
      c.sector = newSector;
    } else if (c.sector === SECTORS_PER_LAP - 1 && newSector === 0 && c.bestS < 80) {
      this.crossLine(c, audio);
    }
  }

  crossLine(c, audio) {
    const now = this.raceTime;
    const lapTime = now - c.lapStart;
    c.lapTimes.push(lapTime);
    c.lastLap = lapTime;
    if (c.bestLap === null || lapTime < c.bestLap) c.bestLap = lapTime;
    c.lapStart = now;
    c.sector = 0;
    c.bestS = 0;
    if (c.lap >= TOTAL_LAPS) {
      c.finished = true;
      c.finishTime = now;
      c.progress = TOTAL_LAPS * this.circuit.length; // locked: no car still racing can pass it
      if (c.isPlayer) audio.fanfare();
    } else {
      c.lap += 1;
      if (c.isPlayer) {
        audio.lap();
        this.toast(c.lap === TOTAL_LAPS ? 'FINAL LAP' : `LAP ${c.lap}/${TOTAL_LAPS}`, 1.6);
      }
    }
  }

  positions() {
    const order = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    return order;
  }

  playerPosition() {
    return this.positions().indexOf(this.player) + 1;
  }

  finishRace() {
    const order = this.positions();
    this.results = order.map((c, i) => ({
      pos: i + 1,
      number: c.number,
      name: c.isPlayer ? 'YOU' : `${c.machine.name} #${c.number}`,
      color: c.machine.color,
      total: c.finished ? c.finishTime : null,
      gap: null,
      bestLap: c.bestLap,
      isPlayer: c.isPlayer,
    }));
    // Gaps: for cars still racing, gap = distance behind the winner at the
    // winner's finish, converted with the winner's mean race speed.
    const winner = order[0];
    const winSpeed = winner.finishTime ? (TOTAL_LAPS * this.circuit.length) / winner.finishTime : 400;
    for (const r of this.results) {
      if (r.total === null) {
        const car = this.cars.find((c) => c.number === r.number);
        const dist = winner.progress - car.progress;
        r.gap = Math.max(0, dist / winSpeed);
      }
    }
    this.mode = MODE_RESULTS;
    if (this.player.bestLap && (!this.bestEver || this.player.bestLap < this.bestEver)) {
      this.bestEver = this.player.bestLap;
    }
  }

  toast(text, dur) {
    this.toasts.push({ text, t: 0, dur });
  }

  spawnSmoke(c) {
    if (this.particles.length > 220) return;
    const back = c.heading + Math.PI;
    // Two puffs per step, living 1.8 s: a slide leaves a visible plume for
    // well over a second after the tail stops sliding.
    for (let i = 0; i < 2; i++) {
      this.particles.push({
        x: c.x + Math.cos(back) * 20 + (this.rng() - 0.5) * 8,
        y: c.y + Math.sin(back) * 20 + (this.rng() - 0.5) * 8,
        vx: (this.rng() - 0.5) * 30,
        vy: (this.rng() - 0.5) * 30 - 12,
        life: 1.8,
        max: 1.8,
        kind: 'smoke',
      });
    }
    if (c.scrape > 0.4 && this.particles.length < 220) {
      this.particles.push({
        x: c.x,
        y: c.y,
        vx: (this.rng() - 0.5) * 260,
        vy: (this.rng() - 0.5) * 260,
        life: 0.35,
        max: 0.35,
        kind: 'spark',
      });
    }
  }

  ageFx(dt) {
    for (const pt of this.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const s of this.skids) s.life -= dt * 0.35;
    this.skids = this.skids.filter((s) => s.life > 0);
    for (const t of this.toasts) t.t += dt;
    this.toasts = this.toasts.filter((t) => t.t < t.dur);
  }

  static fmtTime(sec) {
    if (sec === null || sec === undefined || !isFinite(sec)) return '--:--.---';
    const m = Math.floor(sec / 60);
    const s = sec - m * 60;
    return `${m}:${s.toFixed(3).padStart(6, '0')}`;
  }
}
