// Circuit geometry: a closed loop through the control points, sampled
// densely into a centreline with cumulative distance, tangent and curvature
// at every sample. Race logic, AI speed and off-track checks all read this.
// Smoothing is centripetal Catmull-Rom (alpha 0.5, parameterised by chord
// length): with unevenly spaced control points a uniform spline loops and
// cusps where a long straight meets a short corner segment.
import { mulberry32, between } from './random.js';

const SAMPLES_PER_SEGMENT = 24;

// One centripetal Catmull-Rom point between p1 and p2, given neighbours.
function splinePoint(p0, p1, p2, p3, t) {
  const chord = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const k0 = 0;
  const k1 = k0 + Math.pow(Math.max(chord(p0, p1), 1e-6), 0.5);
  const k2 = k1 + Math.pow(Math.max(chord(p1, p2), 1e-6), 0.5);
  const k3 = k2 + Math.pow(Math.max(chord(p2, p3), 1e-6), 0.5);
  const tt = k1 + t * (k2 - k1);
  const blend = (a, b, ta, tb) => {
    const f = (tt - ta) / Math.max(tb - ta, 1e-9);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  const m1 = blend(p0, p1, k0, k1);
  const m2 = blend(p1, p2, k1, k2);
  const m3 = blend(p2, p3, k2, k3);
  const n1 = blend(m1, m2, k0, k2);
  const n2 = blend(m2, m3, k1, k3);
  return blend(n1, n2, k1, k2);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export class Circuit {
  constructor(def) {
    this.def = def;
    this.halfWidth = def.halfWidth;
    const pts = def.points;
    const n = pts.length;

    // Dense centreline samples.
    const raw = [];
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      for (let k = 0; k < SAMPLES_PER_SEGMENT; k++) {
        raw.push(splinePoint(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
      }
    }
    this.samples = raw;

    // Cumulative distance along the loop.
    this.dist = [0];
    for (let i = 1; i < raw.length; i++) {
      this.dist.push(this.dist[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    }
    const closing = Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]);
    this.length = this.dist[raw.length - 1] + closing;

    // Unit tangent and curvature (1/radius) at every sample.
    this.tangent = [];
    this.curvature = [];
    for (let i = 0; i < raw.length; i++) {
      const prev = raw[(i - 1 + raw.length) % raw.length];
      const next = raw[(i + 1) % raw.length];
      const dx = next[0] - prev[0];
      const dy = next[1] - prev[1];
      const d = Math.hypot(dx, dy) || 1;
      this.tangent.push([dx / d, dy / d]);
      const after = raw[(i + 2) % raw.length];
      // Heading change from prev->next to next->after, divided by the step.
      const h1 = Math.atan2(next[1] - prev[1], next[0] - prev[0]);
      const h2 = Math.atan2(after[1] - next[1], after[0] - next[0]);
      const bend = Math.abs(wrapAngle(h2 - h1));
      const stepLen = Math.hypot(after[0] - next[0], after[1] - next[1]) || 1;
      this.curvature.push(bend / stepLen);
    }

    // Deterministic scenery: trees, tyre stacks, grandstands.
    this.scenery = this.placeScenery();
  }

  placeScenery() {
    const rng = mulberry32(this.def.seed);
    const trees = [];
    const tyres = [];
    const stands = [];
    for (let i = 0; i < 260; i++) {
      const x = between(rng, 80, 3520);
      const y = between(rng, 80, 2320);
      const near = this.closest(x, y);
      if (near.distance < this.halfWidth + 90) continue; // keep off the road
      trees.push({ x, y, r: between(rng, 14, 26), shade: rng() });
    }
    // Tyre stacks guard the outside of the sharpest corners.
    for (let i = 0; i < this.samples.length; i += 6) {
      if (this.curvature[i] > 0.0045) {
        const [x, y] = this.samples[i];
        const [tx, ty] = this.tangent[i];
        const side = rng() > 0.5 ? 1 : -1;
        const off = this.halfWidth + 26;
        tyres.push({ x: x + -ty * side * off, y: y + tx * side * off });
      }
    }
    // Grandstands along the main straight (first stretch, both sides).
    for (let d = 300; d < 1700; d += 340) {
      const p = this.at(d);
      stands.push({
        x: p.x - p.ty * (this.halfWidth + 95),
        y: p.y + p.tx * (this.halfWidth + 95),
        angle: Math.atan2(p.ty, p.tx),
      });
    }
    return { trees, tyres, stands };
  }

  // Centreline point + tangent at distance s along the loop (wraps).
  at(s) {
    const L = this.length;
    s = ((s % L) + L) % L;
    let lo = 0;
    let hi = this.dist.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.dist[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    const i = lo;
    const j = (lo + 1) % this.samples.length;
    const segLen = (this.dist[j] ?? L) - this.dist[i] || 1;
    const f = Math.min(1, Math.max(0, (s - this.dist[i]) / segLen));
    const a = this.samples[i];
    const b = this.samples[j];
    return {
      x: a[0] + (b[0] - a[0]) * f,
      y: a[1] + (b[1] - a[1]) * f,
      tx: this.tangent[i][0],
      ty: this.tangent[i][1],
      curv: this.curvature[i],
      index: i,
    };
  }

  // Nearest centreline sample to (x, y): distance along the loop, lateral
  // offset, distance. `hint` is the car's last sample index: the search
  // stays local to it, so a hairpin's other leg (close in space, far along
  // the track) never steals the car. A global search is the fallback for a
  // fresh spawn or a teleport.
  closest(x, y, hint) {
    const n = this.samples.length;
    let best = -1;
    let bestD = Infinity;
    const consider = (i) => {
      const dx = x - this.samples[i][0];
      const dy = y - this.samples[i][1];
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    };
    const report = (i) => {
      const p = this.samples[i];
      const t = this.tangent[i];
      const dx = x - p[0];
      const dy = y - p[1];
      const lat = dx * -t[1] + dy * t[0];
      return {
        s: this.dist[i],
        index: i,
        distance: Math.sqrt(bestD),
        lat,
        onTrack: Math.abs(lat) <= this.halfWidth,
      };
    };
    if (hint !== undefined && hint !== null) {
      for (let k = -40; k <= 40; k++) consider((hint + k + n) % n);
      if (bestD < (this.halfWidth + 160) * (this.halfWidth + 160)) return report(best);
    }
    best = 0;
    bestD = Infinity;
    for (let i = 0; i < n; i += 8) consider(i);
    for (let k = -8; k <= 8; k++) consider((best + k + n) % n);
    return report(best);
  }

  // Fastest safe speed (px/s) at distance s, looking at the curvature ahead.
  safeSpeed(s, lookAhead) {
    let worst = 0;
    for (let d = 0; d < lookAhead; d += 40) {
      worst = Math.max(worst, this.at(s + d).curv);
    }
    // v = sqrt(lateral accel / curvature); lateral accel ~950 px/s^2, and a
    // floor keeps hairpins drivable instead of a crawl.
    return Math.max(240, Math.sqrt(950 / Math.max(worst, 1e-5)));
  }

  // Validation numbers for the build log: loop length, tightest radius, and
  // how close two far-apart stretches of the loop ever get to each other.
  validate() {
    let minR = Infinity;
    for (const c of this.curvature) {
      if (c > 0.0005) minR = Math.min(minR, 1 / c);
    }
    let minGap = Infinity;
    for (let i = 0; i < this.samples.length; i += 12) {
      for (let j = i + 60; j < this.samples.length - 60; j += 12) {
        const d = Math.hypot(
          this.samples[i][0] - this.samples[j][0],
          this.samples[i][1] - this.samples[j][1],
        );
        if (d < minGap) minGap = d;
      }
    }
    return {
      length: Math.round(this.length),
      minRadius: Math.round(minR),
      minGap: Math.round(minGap),
    };
  }
}
