// Car physics, shared by the player and the AI: one arcade model, tuned so
// corners reward braking early and the handbrake trades grip for rotation.
// Per-car state: position, heading, velocity, plus race bookkeeping that
// lives in game.js.
import { TUNE, KMH, TOP_SPEED_BASE } from './config.js';

// Place a car on the grid at distance s along the loop, `lateral` px off
// the centreline. `number` is its race number.
export function spawnCar(circuit, machine, s, lateral, number) {
  const p = circuit.at(s);
  return {
    machine,
    number,
    x: p.x - p.ty * lateral,
    y: p.y + p.tx * lateral,
    heading: Math.atan2(p.ty, p.tx),
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    throttle: 0,
    brake: false,
    handbrake: false,
    s,
    lat: lateral,
    onTrack: true,
    index: p.index,
    drift: 0,
    scrape: 0,
    offTrackT: 0,
    lap: 1,
    sector: 0,
    bestS: s,
    progress: 0,
    lapStart: 0,
    lastLap: null,
    bestLap: null,
    lapTimes: [],
    finished: false,
    finishTime: null,
    wrongWay: false,
    smokeT: 0,
    sparkT: 0,
    // Linear drag rate calibrated so full throttle settles at the car's top
    // speed: rate = engine * accel / topSpeedPx. Grass multiplies it ~3x.
    dragRate: (TUNE.engine * machine.accel) / (TOP_SPEED_BASE * machine.top),
    topSpeedPx: TOP_SPEED_BASE * machine.top,
  };
}

// One fixed step. controls: {steer -1..1, throttle 0..1, brake bool, handbrake bool}
export function advanceCar(car, controls, circuit, dt) {
  const m = car.machine;
  const topSpeed = TOP_SPEED_BASE * m.top;
  const spd = Math.hypot(car.vx, car.vy);

  // Steering: full lock at a crawl, gentle at speed; the handbrake sharpens
  // rotation. A parked car barely turns at all.
  const steerRange = TUNE.steerSlow + (TUNE.steerFast - TUNE.steerSlow) * Math.min(1, spd / topSpeed);
  const rate = steerRange * m.steer * (controls.handbrake ? 1.35 : 1);
  car.heading += controls.steer * rate * dt * (spd > 8 ? 1 : 0.25);

  // Engine and brake act along the heading.
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const forward = car.vx * fx + car.vy * fy;
  if (controls.throttle > 0 && forward < topSpeed) {
    const power = TUNE.engine * m.accel * controls.throttle * (car.onTrack ? 1 : TUNE.offTrackPower);
    car.vx += fx * power * dt;
    car.vy += fy * power * dt;
  }
  if (controls.brake) {
    if (forward > 20) {
      car.vx -= fx * TUNE.brake * dt;
      car.vy -= fy * TUNE.brake * dt;
    } else {
      // Near standstill, brake becomes reverse.
      car.vx -= fx * TUNE.reverse * dt;
      car.vy -= fy * TUNE.reverse * dt;
    }
  }

  // Drag: linear decay, calibrated per car so full throttle settles at its
  // top speed; the grass drags ~3x harder, which is why runoff costs time.
  const drag = car.onTrack ? car.dragRate : car.dragRate * 3.2;
  const keep = Math.max(0, 1 - drag * dt);
  car.vx *= keep;
  car.vy *= keep;

  // Grip: kill lateral velocity. The handbrake (or the grass) lets the tail
  // slide instead.
  const latX = -fy;
  const latY = fx;
  const latV = car.vx * latX + car.vy * latY;
  const gripBase = controls.handbrake ? TUNE.slideKeep : car.onTrack ? TUNE.gripKeep : TUNE.grassKeep;
  const decay = Math.min(0.95, (1 - Math.pow(gripBase, dt * 60)) * m.grip);
  const keptLatV = latV * (1 - decay);
  const fwdV = car.vx * fx + car.vy * fy;
  car.vx = fx * fwdV + latX * keptLatV;
  car.vy = fy * fwdV + latY * keptLatV;
  car.drift = Math.abs(keptLatV) > 100 && spd > 200 ? 1 : Math.max(0, car.drift - dt * 3);

  // Integrate.
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Track edge: clamp inside the asphalt, scrape speed away, throw sparks.
  const near = circuit.closest(car.x, car.y, car.index);
  car.s = near.s;
  car.lat = near.lat;
  car.onTrack = near.onTrack;
  car.index = near.index;
  const edge = circuit.halfWidth - 13;
  if (Math.abs(near.lat) > edge) {
    const over = Math.abs(near.lat) - edge;
    const side = Math.sign(near.lat);
    const p = circuit.at(near.s);
    const nx = -p.ty * side;
    const ny = p.tx * side;
    car.x -= nx * over;
    car.y -= ny * over;
    // Kill the outward velocity and scrub speed: a scrape, not a stop.
    const outV = car.vx * nx + car.vy * ny;
    if (outV > 0) {
      car.vx -= nx * outV * 1.4;
      car.vy -= ny * outV * 1.4;
    }
    car.vx *= TUNE.wallKeep;
    car.vy *= TUNE.wallKeep;
    car.speed = Math.hypot(car.vx, car.vy);
    car.scrape = 1;
    car.sparkT = 0.12;
    car.offTrackT = 0;
  } else {
    car.scrape = Math.max(0, car.scrape - dt * 4);
    car.offTrackT = car.onTrack ? 0 : car.offTrackT + dt;
  }
  return car;
}

// Simple circle bump between two cars: push apart, trade a little speed.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const minGap = 30;
  if (d >= minGap || d < 0.01) return;
  const nx = dx / d;
  const ny = dy / d;
  const push = (minGap - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const av = a.vx * nx + a.vy * ny;
  const bv = b.vx * nx + b.vy * ny;
  const swap = (av - bv) * 0.4;
  a.vx -= nx * swap;
  a.vy -= ny * swap;
  b.vx += nx * swap;
  b.vy += ny * swap;
  a.scrape = Math.max(a.scrape, 0.4);
  b.scrape = Math.max(b.scrape, 0.4);
}

export function speedKmh(car) {
  return Math.round(car.speed * KMH);
}
