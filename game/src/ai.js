// AI drivers: follow the racing line, brake for the corner ahead (never
// for the corner they are already in), hold a personal offset so the field
// spreads across the road, and rubber-band gently so the pack stays close
// for a whole race.
import { TUNE } from './config.js';

// Per-driver personality: a lateral offset from the racing line, plus a
// small skill spread so no two AI cars drive the same line.
export function makeDriver(index, rng) {
  const offsets = [-26, -13, 0, 13, 26];
  return {
    offset: offsets[index % offsets.length] + (rng() * 8 - 4),
    skill: 0.985 + rng() * 0.03,
    wobble: rng() * Math.PI * 2,
  };
}

// Target speed at the car's position: the corner ahead sets it, so braking
// happens before the turn-in, not in the middle of the corner.
function targetSpeed(car, circuit) {
  const ahead = car.s + Math.max(120, car.speed * 0.55);
  return circuit.safeSpeed(ahead, 260) * 0.98;
}

export function aiControls(car, driver, circuit, cars, playerProgress, dt, time) {
  // Aim at a point ahead on the racing line, with the driver's offset. In
  // a tight corner the offset shrinks to the centreline: a wide line
  // through a hairpin grinds the wall and costs more than it ever gains.
  const look = car.s + Math.max(90, car.speed * 0.35);
  const p = circuit.at(look);
  const off = driver.offset * Math.max(0, 1 - p.curv * 120);
  const tx = p.x - p.ty * off;
  const ty = p.y + p.tx * off;
  const dx = tx - car.x;
  const dy = ty - car.y;
  const want = Math.atan2(dy, dx);
  let dh = want - car.heading;
  while (dh > Math.PI) dh -= 2 * Math.PI;
  while (dh < -Math.PI) dh += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, dh * 2.2));

  // Lift or brake for the corner ahead; never brake once committed.
  const wantSpeed = targetSpeed(car, circuit) * driver.skill;

  // Rubber-band: a car far behind the player gains a little, a car far
  // ahead loses a little — the field stays close without feeling scripted.
  const gap = playerProgress - car.progress;
  const rubber = 1 + Math.max(-TUNE.rubberBand, Math.min(TUNE.rubberBand, gap * TUNE.rubberGain));
  const cap = wantSpeed * rubber;

  // Don't run into the car ahead: lift only when actually closing on a
  // slower car at speed, and drift wide instead of rear-ending it. (No
  // lifting in the standing-start scrum: everyone is slow and bumper to
  // bumper there.)
  let blocked = false;
  for (const other of cars) {
    if (other === car || other.finished) continue;
    const ds = other.progress - car.progress;
    if (ds > 0 && ds < 70 && other.speed < car.speed * 0.92 && car.speed > 150) {
      const ox = other.x - car.x;
      const oy = other.y - car.y;
      const fwd = ox * Math.cos(car.heading) + oy * Math.sin(car.heading);
      if (fwd > 0 && Math.hypot(ox, oy) < 58) {
        blocked = true;
        break;
      }
    }
  }

  const throttle = car.speed < cap && !blocked ? 1 : 0;
  const brake = car.speed > cap * 1.04 || (blocked && car.speed > 220);

  // A little human wobble on the straights so the field never looks parked.
  const wob = Math.sin(time * 0.7 + driver.wobble) * 0.06;
  return {
    steer: Math.max(-1, Math.min(1, steer + wob)),
    throttle,
    brake,
    handbrake: false,
  };
}
