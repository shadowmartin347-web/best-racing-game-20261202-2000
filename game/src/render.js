// All drawing: the world (grass, asphalt, kerbs, finish line, trees,
// stands), the cars, the effects, and the HUD and menus. The interface
// stays off the road: every panel lives in a corner, the track fills the
// frame.
import { SCREEN, COLOURS, TYPEFACE, MACHINES, CIRCUITS, TOTAL_LAPS } from './config.js';
import { speedKmh } from './physics.js';
import { Race } from './game.js';
import { Circuit } from './track.js';

const TAU = Math.PI * 2;

// Menu backdrops cache one Circuit per track definition.
const menuCircuits = new Map();
function menuCircuit(def) {
  if (!menuCircuits.has(def.id)) menuCircuits.set(def.id, new Circuit(def));
  return menuCircuits.get(def.id);
}

function roundedBox(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---- one car: a silhouette per machine, told apart at a glance ----
function drawMachine(ctx, car) {
  const m = car.machine;
  const L = m.length;
  const W = m.width;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  roundedBox(ctx, -L / 2 + 3, -W / 2 + 3, L, W, 7);
  ctx.fill();
  // Body.
  ctx.fillStyle = m.color;
  roundedBox(ctx, -L / 2, -W / 2, L, W, 7);
  ctx.fill();
  ctx.strokeStyle = m.dark;
  ctx.lineWidth = 2;
  roundedBox(ctx, -L / 2, -W / 2, L, W, 7);
  ctx.stroke();
  // Nose + rear wing, shaped per machine so silhouettes differ.
  ctx.fillStyle = m.dark;
  if (m.wing === 'high') {
    ctx.fillRect(-L / 2 - 4, -W / 2 - 2, 6, W + 4); // tall rear wing
    ctx.fillRect(L / 2 - 8, -W / 2 + 3, 8, W - 6);
  } else if (m.wing === 'duck') {
    ctx.beginPath();
    ctx.moveTo(-L / 2, -W / 2);
    ctx.lineTo(-L / 2 - 5, -W / 2 + 4);
    ctx.lineTo(-L / 2 - 5, W / 2 - 4);
    ctx.lineTo(-L / 2, W / 2);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillRect(-L / 2 - 2, -W / 2 + 2, 5, W - 4);
  }
  // Windshield + roof.
  ctx.fillStyle = 'rgba(20,28,38,0.85)';
  roundedBox(ctx, L * 0.05, -W / 2 + 4, L * 0.22, W - 8, 4);
  ctx.fill();
  ctx.fillStyle = m.accent;
  roundedBox(ctx, -L * 0.28, -W / 2 + 5, L * 0.2, W - 10, 3);
  ctx.fill();
  // Headlights + race number.
  ctx.fillStyle = '#fff8c8';
  ctx.fillRect(L / 2 - 3, -W / 2 + 3, 3, 4);
  ctx.fillRect(L / 2 - 3, W / 2 - 7, 3, 4);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 11px ${TYPEFACE}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), 0, 0.5);
  ctx.restore();
  // Brake light glow when braking hard.
  if (car.brake) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.heading);
    ctx.fillStyle = 'rgba(255,40,20,0.85)';
    ctx.fillRect(-L / 2 - 5, -W / 2 + 2, 4, 5);
    ctx.fillRect(-L / 2 - 5, W / 2 - 7, 4, 5);
    ctx.restore();
  }
}

// ---- the world, seen through the chase camera ----
function drawWorld(ctx, game) {
  const circuit = game.circuit;
  ctx.save();
  // Camera: centre the player, scale by zoom.
  ctx.translate(SCREEN.width / 2, SCREEN.height / 2);
  ctx.scale(game.camZoom, game.camZoom);
  ctx.translate(-game.camX, -game.camY);
  // Grass: a base that covers everywhere the camera can ever see (the
  // world is 3600x2400, the camera roams ~700 px past its edges), then
  // mow stripes.
  ctx.fillStyle = COLOURS.grassA;
  ctx.fillRect(-1200, -1200, 6000, 4800);
  const stripe = 240;
  for (let y = -stripe; y < 2400 + stripe; y += stripe) {
    ctx.fillStyle = Math.floor(y / stripe) % 2 === 0 ? COLOURS.grassA : COLOURS.grassB;
    ctx.fillRect(-1200, y, 6000, stripe);
  }
  // Water: a bay along the east edge of Crescent Bay, a lake for the others.
  ctx.fillStyle = COLOURS.water;
  if (game.trackDef.id === 'crescent') {
    ctx.beginPath();
    ctx.ellipse(3520, 1200, 260, 900, 0.2, 0, TAU);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(1750, 300, 420, 170, 0, 0, TAU);
    ctx.fill();
  }
  // Sand runoff outside the sharpest corners.
  ctx.fillStyle = COLOURS.sand;
  for (const t of circuit.scenery.tyres) {
    ctx.beginPath();
    ctx.arc(t.x, t.y, 30, 0, TAU);
    ctx.fill();
  }
  drawAsphalt(ctx, circuit);
  // Trees.
  for (const tr of circuit.scenery.trees) {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(tr.x + 4, tr.y + 5, tr.r, tr.r * 0.75, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = tr.shade > 0.5 ? COLOURS.tree : COLOURS.treeDark;
    ctx.beginPath();
    ctx.arc(tr.x, tr.y, tr.r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath();
    ctx.arc(tr.x - tr.r * 0.3, tr.y - tr.r * 0.3, tr.r * 0.45, 0, TAU);
    ctx.fill();
  }
  // Tyre stacks.
  for (const t of circuit.scenery.tyres) {
    ctx.fillStyle = COLOURS.tyre;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 13, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#4a4d55';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 8, 0, TAU);
    ctx.stroke();
  }
  // Grandstands along the main straight.
  for (const s of circuit.scenery.stands) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.fillStyle = COLOURS.grandstand;
    ctx.fillRect(-130, -34, 260, 68);
    ctx.fillStyle = COLOURS.standRoof;
    ctx.fillRect(-140, -44, 280, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    for (let i = -110; i < 120; i += 18) ctx.fillRect(i, -26, 10, 52);
    ctx.restore();
  }
  // Skid marks (fading dark arcs where cars slid).
  for (const s of game.skids) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.a);
    ctx.strokeStyle = `rgba(15,15,18,${0.35 * Math.min(1, s.life / 3)})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-14, -8);
    ctx.lineTo(14, -8);
    ctx.moveTo(-14, 8);
    ctx.lineTo(14, 8);
    ctx.stroke();
    ctx.restore();
  }
  // Cars, sorted so the leader draws last (on top).
  const order = [...game.cars].sort((a, b) => a.progress - b.progress);
  for (const c of order) drawMachine(ctx, c);
  // Particles: smoke puffs and collision sparks.
  for (const p of game.particles) {
    const a = Math.max(0, p.life / p.max);
    if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(225,225,225,${0.5 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6 + (1 - a) * 16, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = COLOURS.spark;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
  }
  ctx.restore();
}

// Asphalt ribbon with white edges, red/white kerbs on corners, and the
// checkered finish line across the start/finish straight.
function drawAsphalt(ctx, circuit) {
  const pts = circuit.samples;
  const n = pts.length;
  const edgePath = (offset) => {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const j = i % n;
      const [x, y] = pts[j];
      const [tx, ty] = circuit.tangent[j];
      const px = x - ty * offset;
      const py = y + tx * offset;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };
  // Asphalt.
  edgePath(0);
  ctx.fillStyle = COLOURS.asphalt;
  ctx.fill();
  // Edge lines.
  ctx.strokeStyle = COLOURS.edgeLine;
  ctx.lineWidth = 3;
  edgePath(circuit.halfWidth - 4);
  ctx.stroke();
  edgePath(-circuit.halfWidth + 4);
  ctx.stroke();
  // Kerbs on the corners: alternating red/white blocks along the edge.
  for (let i = 0; i < n; i += 4) {
    if (circuit.curvature[i] < 0.0035) continue;
    const [x, y] = pts[i];
    const [tx, ty] = circuit.tangent[i];
    const side = circuit.curvature[i] > 0 ? 1 : -1;
    const block = Math.floor(i / 4) % 2 === 0 ? COLOURS.kerbRed : COLOURS.kerbWhite;
    ctx.fillStyle = block;
    const ox = -ty * side * (circuit.halfWidth - 2);
    const oy = tx * side * (circuit.halfWidth - 2);
    ctx.save();
    ctx.translate(x + ox, y + oy);
    ctx.rotate(Math.atan2(ty, tx));
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }
  // Finish line: checkers across the road at s = 0.
  const p0 = circuit.at(0);
  ctx.save();
  ctx.translate(p0.x, p0.y);
  ctx.rotate(Math.atan2(p0.ty, p0.tx));
  const hw = circuit.halfWidth;
  const cell = 9;
  for (let cx = -hw; cx < hw; cx += cell) {
    for (let cy = -cell; cy < cell; cy += cell) {
      const odd = (Math.floor(cx / cell) + Math.floor(cy / cell)) % 2 === 0;
      ctx.fillStyle = odd ? '#111111' : '#f5f5f5';
      ctx.fillRect(cx, cy, cell, cell);
    }
  }
  ctx.restore();
  // Start gantry over the line.
  ctx.save();
  ctx.translate(p0.x, p0.y);
  ctx.rotate(Math.atan2(p0.ty, p0.tx));
  ctx.fillStyle = '#20242c';
  ctx.fillRect(-6, -hw - 26, 12, 26);
  ctx.fillRect(-6, hw, 12, 26);
  ctx.fillStyle = '#ffd23e';
  ctx.fillRect(-8, -hw - 26, 16, 12);
  ctx.fillStyle = '#20242c';
  ctx.font = `bold 10px ${TYPEFACE}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EMBERLINE', 0, -hw - 20);
  ctx.restore();
}

// ---- HUD: four corners, never over the road ----
function hudPanel(ctx, x, y, w, h) {
  ctx.fillStyle = COLOURS.panel;
  roundedBox(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = COLOURS.panelEdge;
  ctx.lineWidth = 1;
  roundedBox(ctx, x, y, w, h, 10);
  ctx.stroke();
}

function drawHUD(ctx, game) {
  const p = game.player;
  const pos = game.playerPosition();
  ctx.textBaseline = 'alphabetic';
  // Top-left: lap counter + position.
  hudPanel(ctx, 16, 14, 210, 86);
  ctx.fillStyle = COLOURS.text;
  ctx.textAlign = 'left';
  ctx.font = `bold 30px ${TYPEFACE}`;
  ctx.fillText(`LAP ${Math.min(p.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 30, 48);
  ctx.font = `bold 16px ${TYPEFACE}`;
  ctx.fillStyle = pos === 1 ? COLOURS.gold : COLOURS.text;
  ctx.fillText(`P${pos} / ${game.cars.length}`, 30, 76);
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `13px ${TYPEFACE}`;
  ctx.fillText(game.trackDef.name.toUpperCase(), 30, 92);
  // Top-centre: race clock + last/best lap.
  hudPanel(ctx, 540, 14, 200, 86);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLOURS.text;
  ctx.font = `bold 24px ${TYPEFACE}`;
  ctx.fillText(Race.fmtTime(game.raceTime), 640, 44);
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `13px ${TYPEFACE}`;
  ctx.fillText(`LAST ${Race.fmtTime(p.lastLap)}`, 640, 68);
  ctx.fillText(`BEST ${Race.fmtTime(p.bestLap)}`, 640, 88);
  // Top-right: minimap + finish-line marker.
  drawMinimap(ctx, game, 1010, 14, 254, 150);
  // Bottom-right: speed, big and unmissable.
  hudPanel(ctx, 1064, 600, 200, 104);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLOURS.text;
  ctx.font = `bold 56px ${TYPEFACE}`;
  ctx.fillText(String(speedKmh(p)), 1248, 664);
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `bold 14px ${TYPEFACE}`;
  ctx.fillText('km/h', 1248, 690);
  // Speed bar under the number.
  const frac = Math.min(1, p.speed / p.topSpeedPx);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(1080, 612, 168, 6);
  ctx.fillStyle = frac > 0.85 ? '#ff5a3c' : COLOURS.gold;
  ctx.fillRect(1080, 612, 168 * frac, 6);
  // Bottom-left: sector dots + toasts.
  hudPanel(ctx, 16, 640, 300, 64);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `13px ${TYPEFACE}`;
  ctx.fillText('SECTORS', 30, 664);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i <= p.sector ? COLOURS.gold : 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.arc(96 + i * 24, 659, 6, 0, TAU);
    ctx.fill();
  }
  if (p.wrongWay) {
    ctx.fillStyle = '#ff5a3c';
    ctx.font = `bold 18px ${TYPEFACE}`;
    ctx.fillText('WRONG WAY!', 30, 694);
  }
  // Toasts centre-top.
  ctx.textAlign = 'center';
  game.toasts.forEach((t, i) => {
    const a = Math.min(1, (t.dur - t.t) / 0.4);
    ctx.fillStyle = `rgba(255,210,62,${a})`;
    ctx.font = `bold 34px ${TYPEFACE}`;
    ctx.fillText(t.text, 640, 170 + i * 44);
  });
  // Countdown lights — only while the lights are actually running.
  if (game.mode === 'countdown') drawLights(ctx, game);
}

function drawLights(ctx, game) {
  const cx = 640;
  const cy = 250;
  ctx.fillStyle = COLOURS.panel;
  roundedBox(ctx, cx - 120, cy - 34, 240, 68, 12);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const lit = game.countStage > i;
    const go = game.countStage === 4;
    ctx.fillStyle = go ? '#37d67a' : lit ? '#ff2e1f' : 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(cx - 70 + i * 70, cy, 24, 0, TAU);
    ctx.fill();
    if (lit || go) {
      ctx.fillStyle = go ? 'rgba(55,214,122,0.35)' : 'rgba(255,46,31,0.35)';
      ctx.beginPath();
      ctx.arc(cx - 70 + i * 70, cy, 30, 0, TAU);
      ctx.fill();
    }
  }
  if (game.countStage === 4) {
    ctx.fillStyle = '#37d67a';
    ctx.font = `bold 40px ${TYPEFACE}`;
    ctx.textAlign = 'center';
    ctx.fillText('GO!', cx, cy + 84);
  }
}

function drawMinimap(ctx, game, x, y, w, h) {
  hudPanel(ctx, x, y, w, h);
  const circuit = game.circuit;
  const pad = 14;
  const sx = (w - pad * 2) / 3600;
  const sy = (h - pad * 2) / 2400;
  const s = Math.min(sx, sy);
  const ox = x + pad + ((w - pad * 2) - 3600 * s) / 2;
  const oy = y + pad + ((h - pad * 2) - 2400 * s) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ox + circuit.samples[0][0] * s, oy + circuit.samples[0][1] * s);
  for (const [px, py] of circuit.samples) ctx.lineTo(ox + px * s, oy + py * s);
  ctx.closePath();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#3a3d44';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Finish line tick.
  const f = circuit.at(0);
  ctx.strokeStyle = COLOURS.gold;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ox + f.x * s - 6, oy + f.y * s);
  ctx.lineTo(ox + f.x * s + 6, oy + f.y * s);
  ctx.stroke();
  // Cars.
  for (const c of game.cars) {
    ctx.fillStyle = c.isPlayer ? '#ffffff' : c.machine.color;
    ctx.beginPath();
    ctx.arc(ox + c.x * s, oy + c.y * s, c.isPlayer ? 5 : 3.5, 0, TAU);
    ctx.fill();
    if (c.isPlayer) {
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `11px ${TYPEFACE}`;
  ctx.textAlign = 'left';
  ctx.fillText(game.trackDef.name.toUpperCase(), x + 10, y + h - 8);
}

// ---- menu ----
function drawStatBar(ctx, x, y, w, label, v) {
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `10px ${TYPEFACE}`;
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(x + 52, y - 8, w - 52, 6);
  ctx.fillStyle = COLOURS.gold;
  ctx.fillRect(x + 52, y - 8, (w - 52) * Math.min(1, v / 1.15), 6);
}

function drawMenu(ctx, game, input) {
  ctx.fillStyle = 'rgba(8,12,18,0.82)';
  ctx.fillRect(0, 0, SCREEN.width, SCREEN.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLOURS.gold;
  ctx.font = `bold 58px ${TYPEFACE}`;
  ctx.fillText('EMBERLINE', 640, 96);
  ctx.fillStyle = COLOURS.text;
  ctx.font = `bold 58px ${TYPEFACE}`;
  ctx.fillText('GRAND PRIX', 640, 158);
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `18px ${TYPEFACE}`;
  ctx.fillText('Six cars. Three laps. One finish line that decides everything.', 640, 192);
  // Track cards with a mini map each.
  ctx.textAlign = 'left';
  ctx.fillStyle = COLOURS.text;
  ctx.font = `bold 16px ${TYPEFACE}`;
  ctx.fillText('1 · CHOOSE A TRACK', 90, 232);
  CIRCUITS.forEach((t, i) => {
    const x = 90 + i * 380;
    const y = 244;
    const w = 360;
    const h = 150;
    const sel = game.menuTrack === i;
    ctx.fillStyle = sel ? 'rgba(255,210,62,0.16)' : COLOURS.panel;
    roundedBox(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = sel ? COLOURS.gold : COLOURS.panelEdge;
    ctx.lineWidth = sel ? 3 : 1;
    roundedBox(ctx, x, y, w, h, 12);
    ctx.stroke();
    // Mini track map.
    ctx.save();
    ctx.beginPath();
    const tr = menuCircuit(t);
    const s = Math.min(150 / 3600, 90 / 2400);
    ctx.translate(x + 20, y + 14);
    ctx.moveTo(tr.samples[0][0] * s, tr.samples[0][1] * s);
    for (const [px, py] of tr.samples) ctx.lineTo(px * s, py * s);
    ctx.closePath();
    ctx.strokeStyle = sel ? COLOURS.gold : '#cfd6de';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = COLOURS.text;
    ctx.font = `bold 19px ${TYPEFACE}`;
    ctx.fillText(t.name, x + 190, y + 44);
    ctx.fillStyle = COLOURS.muted;
    ctx.font = `13px ${TYPEFACE}`;
    ctx.fillText(t.place, x + 190, y + 68);
    ctx.fillText(t.blurb, x + 190, y + 92, 160);
    if (input && input.inRect(x, y, w, h) && input.click()) game.menuTrack = i;
  });
  // Car cards.
  ctx.fillStyle = COLOURS.text;
  ctx.font = `bold 16px ${TYPEFACE}`;
  ctx.fillText('2 · CHOOSE YOUR CAR', 90, 428);
  MACHINES.forEach((c, i) => {
    const x = 90 + i * 380;
    const y = 440;
    const w = 360;
    const h = 118;
    const sel = game.menuCar === i;
    ctx.fillStyle = sel ? 'rgba(255,210,62,0.16)' : COLOURS.panel;
    roundedBox(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = sel ? COLOURS.gold : COLOURS.panelEdge;
    ctx.lineWidth = sel ? 3 : 1;
    roundedBox(ctx, x, y, w, h, 12);
    ctx.stroke();
    // Car silhouette.
    ctx.save();
    ctx.translate(x + 62, y + 59);
    ctx.rotate(-0.12);
    ctx.fillStyle = c.color;
    roundedBox(ctx, -46, -12, 92, 24, 8);
    ctx.fill();
    ctx.fillStyle = c.dark;
    ctx.fillRect(-50, -14, 6, 28);
    ctx.fillStyle = 'rgba(20,28,38,0.85)';
    roundedBox(ctx, 2, -8, 22, 16, 4);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = COLOURS.text;
    ctx.font = `bold 19px ${TYPEFACE}`;
    ctx.fillText(c.name, x + 130, y + 40);
    ctx.fillStyle = COLOURS.muted;
    ctx.font = `13px ${TYPEFACE}`;
    ctx.fillText(c.maker, x + 130, y + 62);
    drawStatBar(ctx, x + 130, y + 76, 200, 'ACCEL', c.accel);
    drawStatBar(ctx, x + 130, y + 92, 200, 'TOP', c.top);
    drawStatBar(ctx, x + 130, y + 108, 200, 'GRIP', c.grip);
    if (input && input.inRect(x, y, w, h) && input.click()) game.menuCar = i;
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = COLOURS.gold;
  ctx.font = `bold 22px ${TYPEFACE}`;
  ctx.fillText('PRESS ENTER OR CLICK RACE TO START', 640, 612);
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `15px ${TYPEFACE}`;
  ctx.fillText('Drive: WASD or arrows · Handbrake: Space · Pause: P · Restart: R · Mute: M', 640, 644);
  ctx.fillText('Brake early for the corners. The grass is slow. The wall is slower.', 640, 670);
}

// ---- results ----
function drawResults(ctx, game) {
  ctx.fillStyle = 'rgba(8,12,18,0.72)';
  ctx.fillRect(0, 0, SCREEN.width, SCREEN.height);
  hudPanel(ctx, 340, 60, 600, 600);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLOURS.gold;
  ctx.font = `bold 40px ${TYPEFACE}`;
  ctx.fillText('RACE COMPLETE', 640, 128);
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `16px ${TYPEFACE}`;
  ctx.fillText(`${game.trackDef.name} · ${TOTAL_LAPS} laps · ${game.cars.length} cars`, 640, 158);
  const rows = game.results || [];
  rows.forEach((r, i) => {
    const y = 196 + i * 62;
    ctx.textAlign = 'left';
    if (r.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,62,0.16)';
      roundedBox(ctx, 360, y - 26, 560, 52, 8);
      ctx.fill();
    }
    ctx.fillStyle = i === 0 ? COLOURS.gold : COLOURS.text;
    ctx.font = `bold 24px ${TYPEFACE}`;
    ctx.fillText(`P${r.pos}`, 378, y + 8);
    ctx.fillStyle = r.color;
    ctx.fillRect(436, y - 12, 26, 26);
    ctx.fillStyle = COLOURS.text;
    ctx.font = `bold 20px ${TYPEFACE}`;
    ctx.fillText(r.name, 478, y + 8);
    ctx.textAlign = 'right';
    ctx.font = `17px ${TYPEFACE}`;
    ctx.fillStyle = COLOURS.muted;
    const time = r.total !== null ? Race.fmtTime(r.total) : `+${r.gap.toFixed(3)}s`;
    ctx.fillText(time, 900, y + 6);
    ctx.fillStyle = COLOURS.muted;
    ctx.font = `13px ${TYPEFACE}`;
    ctx.fillText(`BEST ${Race.fmtTime(r.bestLap)}`, 900, y + 26);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = COLOURS.text;
  ctx.font = `bold 20px ${TYPEFACE}`;
  ctx.fillText(`Your best lap: ${Race.fmtTime(game.player.bestLap)}`, 640, 596);
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `15px ${TYPEFACE}`;
  ctx.fillText('ENTER — race again · M — back to menu', 640, 626);
}

export function render(ctx, game, input) {
  ctx.clearRect(0, 0, SCREEN.width, SCREEN.height);
  if (game.mode === 'menu') {
    // Menu backdrop: the track from above, cars parked on the grid.
    drawWorld(ctx, game);
    drawMenu(ctx, game, input);
    return;
  }
  drawWorld(ctx, game);
  if (game.mode === 'results') {
    drawHUD(ctx, game);
    drawResults(ctx, game);
    return;
  }
  drawHUD(ctx, game);
  if (game.paused) {
    ctx.fillStyle = 'rgba(8,12,18,0.6)';
    ctx.fillRect(0, 0, SCREEN.width, SCREEN.height);
    ctx.fillStyle = COLOURS.text;
    ctx.font = `bold 44px ${TYPEFACE}`;
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', 640, 350);
    ctx.fillStyle = COLOURS.muted;
    ctx.font = `16px ${TYPEFACE}`;
    ctx.fillText('P — resume · R — restart · M — menu', 640, 386);
  }
}
