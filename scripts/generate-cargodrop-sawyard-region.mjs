/**
 * «Каргодроп: площадка распиловки», региональная карта: 1000×700 м вокруг остова. Клетка сцены — 10 м.
 *
 * Здесь игроки решают, как подобраться к остову. Поэтому на рисунке только местность: зона обстрела, тени, мины и круг
 * патруля в картинку не входят: в сцене это регионы для ГМа (их собирает `generate-cargodrop-sawyard.mjs`). Видно то, что видно глазами: гряды,
 * старые сбросы, овраг, дорогу, посты, следы патрульной машины.
 *
 * В единицах рисунка 1 = 10 м: `createArt` считает «метрами» десятки метров, поэтому план делится на `UNIT`.
 *
 * Usage:  npm run generate:cargodrop-sawyard-region
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { openChrome } from './lib/chrome-bake.mjs';
import { createHulk } from './lib/hulk-art.mjs';
import {
  M, PALETTE, circle, createArt, distToPoly, g, line, linePath, makeRng, path as svgPath, place, pointInPoly, polyPath, rect, shade,
} from './lib/map-art.mjs';
import {
  CRATER, ENGINE, HULK, OLD_HULK, RH, RIDGE_NW, RIDGE_S, RP, RW, SPONSON, WRECK_NE, WRECK_W,
} from './lib/sawyard-plan.mjs';
import { createWasteland, smoothLine } from './lib/wasteland-art.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'assets', 'scenes', 'cargodrop-sawyard');
const UNIT = 10;
const ART_SCALE = 0.5;
const WIDTH = RW / UNIT;
const HEIGHT = RH / UNIT;

const art = createArt({ width: WIDTH, height: HEIGHT, seed: 5150 });
const land = createWasteland(art, { seed: 41 });
const hulk = createHulk(art, { at: HULK.map((n) => n / UNIT), scale: 1 / UNIT, seed: 12 });
const { W, H } = art;
const rng = makeRng(51);

const unit = (pts) => pts.map(([x, y]) => [x / UNIT, y / UNIT]);

const ROAD = smoothLine(unit([[-20, 502], [120, 495], [240, 470], [310, 430], [420, 390], [470, 368]]));
const GULLY = smoothLine(unit([[215, 618], [330, 622], [362, 560], [400, 480], [440, 440], [476, 412]]));
const FURROW = unit([RP(63, -8), RP(520, -8), RP(520, 8), RP(63, 8)]);
const PATROL = 230;
const AIR_LINE = unit([[800, 0], [760, RH]]);
const PIT = [88.2, 61];
const CAMP = [9.5, 60];

/** A rocky ridge: broken rock heaped along it, the biggest blocks on the crest, scree at the foot. */
function massif(pts) {
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const inside = (p) => pointInPoly(p, pts);
  const blocks = [];
  for (let tries = 0; blocks.length < 340 && tries < 4000; tries++) {
    const p = [rng.range(x0, x1), rng.range(y0, y1)];
    if (!inside(p)) continue;
    const depth = distToPoly(p, pts);
    blocks.push({ p, depth, r: 34 + Math.min(depth, 3.4) * rng.range(26, 46) });
  }
  blocks.sort((a, b) => a.depth - b.depth);
  const rock = blocks.map(({ p, r }) => {
    const b = land.boulder(p[0] * M, p[1] * M, r, { squash: rng.range(0.7, 1) });
    return b.shadow + b.body;
  }).join('');
  const talus = land.stones(520, (p) => !inside(p) && distToPoly(p, pts) < 3.6, { min: 6, max: 30, area: [x0 - 4, y0 - 4, x1 + 4, y1 + 4] });
  const base = polyPath(smoothLine([...pts, pts[0]], 6));
  return {
    shadow: svgPath(base, { fill: '#160d09', opacity: 0.6, transform: 'translate(70 92)', filter: 'url(#b16)' }),
    body: g(svgPath(base, { fill: '#4a3226', stroke: '#2a1a12', 'stroke-width': 30, 'stroke-linejoin': 'round' }), { filter: 'url(#ragged)' }) + rock,
    talus: talus.shadow + talus.body,
  };
}

/** An old dump of cut hull: plates and frames thrown down in a long heap. */
function dump(pts, { count = 90, seed = 1 } = {}) {
  const r = makeRng(seed);
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const [a, b] = [pts[0], pts[1]];
  const along = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const items = [];
  for (let tries = 0; items.length < count && tries < count * 40; tries++) {
    const p = [r.range(x0, x1), r.range(y0, y1)];
    if (!pointInPoly(p, pts)) continue;
    const depth = distToPoly(p, pts);
    if (r.next() > 0.22 + depth * 0.9) continue;
    items.push({ p, depth });
  }
  items.sort((p, q) => p.depth - q.depth);
  let body = '';
  for (const { p } of items) {
    const [w, h, rot] = [r.range(24, 120), r.range(10, 44), along + r.jitter(50)];
    const tone = shade(r.pick([...PALETTE.hull, ...PALETTE.rust, ...PALETTE.zinc]), r.jitter(0.14));
    body += place(p[0] * M, p[1] * M, rot, rect(-w / 2 + 8, -h / 2 + 11, w, h, { fill: '#000', opacity: 0.42 }) + rect(-w / 2, -h / 2, w, h, { fill: tone, stroke: '#0a0b0c', 'stroke-width': 2.6 }) + rect(-w / 2 + 2, -h / 2 + 2, w - 4, 3, { fill: '#fff', opacity: 0.16 }));
  }
  const base = polyPath(smoothLine([...pts, pts[0]], 6));
  return {
    shadow: svgPath(base, { fill: '#000', opacity: 0.4, transform: 'translate(40 54)', filter: 'url(#b16)' }),
    body: g(svgPath(base, { fill: '#17110c', opacity: 0.7, stroke: '#17110c', 'stroke-width': 26, 'stroke-linejoin': 'round' }), { filter: 'url(#ragged)' }) + body,
  };
}

/** A ship picked almost clean: keel, ribs, a stretch of plating left on the bow. */
function carcass(pts) {
  const [a, b, c, d] = pts;
  const [p, q] = [[(a[0] + d[0]) / 2, (a[1] + d[1]) / 2], [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]];
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]) * M;
  const half = Math.hypot(d[0] - a[0], d[1] - a[1]) * M * 0.5;
  const rot = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
  const widthAt = (t) => half * (t < 0.2 ? 0.45 + (t / 0.2) * 0.55 : t > 0.86 ? 1 - ((t - 0.86) / 0.14) * 0.3 : 1);
  let ribs = '';
  let shadow = '';
  for (let t = 0.03; t < 1; t += 0.052) {
    const w = widthAt(t);
    const x = t * len;
    for (const side of [-1, 1]) {
      if (rng.chance(0.16)) continue;
      const reach = w * rng.range(0.6, 1);
      const d2 = `M${x.toFixed(1)} 0Q${(x + 14).toFixed(1)} ${(side * reach * 0.7).toFixed(1)} ${(x + 30).toFixed(1)} ${(side * reach).toFixed(1)}`;
      ribs += svgPath(d2, { fill: 'none', stroke: '#0a0b0c', 'stroke-width': 19, 'stroke-linecap': 'round' }) + svgPath(d2, { fill: 'none', stroke: shade(rng.pick(PALETTE.hull), rng.jitter(0.12)), 'stroke-width': 13, 'stroke-linecap': 'round' });
      shadow += svgPath(d2, { fill: 'none', stroke: '#000', 'stroke-width': 17, opacity: 0.5, transform: 'translate(20 26)', 'stroke-linecap': 'round' });
    }
  }
  const keel = rect(0, -18, len, 36, { fill: '#50585b', stroke: '#0a0b0c', 'stroke-width': 5 }) + rect(0, -16, len, 8, { fill: '#fff', opacity: 0.14 });
  let bow = '';
  for (let x = 0; x < len * 0.26; x += 70) {
    const w = widthAt(x / len) * 0.92;
    bow += rect(x, -w, 66, w * 2, { fill: shade(rng.pick(PALETTE.hull), rng.jitter(0.1) + 0.04), stroke: '#0a0b0c', 'stroke-width': 3 });
  }
  const litter = dump(pts, { count: 110, seed: 5 });
  return { shadow: litter.shadow, body: litter.body + place(p[0] * M, p[1] * M, rot, shadow + ribs + keel + bow) };
}

/** Debris strewn along the furrow. */
function strewn(list) {
  const items = list.map(([x, y, w, h]) => dump([[x / UNIT - w / UNIT, y / UNIT - h / UNIT], [x / UNIT + w / UNIT, y / UNIT - h / UNIT], [x / UNIT + w / UNIT, y / UNIT + h / UNIT], [x / UNIT - w / UNIT, y / UNIT + h / UNIT]], { count: 16, seed: Math.round(x + y) }));
  return { shadow: items.map((i) => i.shadow).join(''), body: items.map((i) => i.body).join('') };
}

/** A tiny outpost: a box, sandbags, a mast. */
function outpost(x, y, { rot = 0, lamp = '#ffc27a' } = {}) {
  const box = rect(-40, -24, 80, 48, { fill: rng.pick(PALETTE.container), stroke: '#0a0a0b', 'stroke-width': 3 }) + rect(-34, -18, 68, 36, { fill: 'url(#corr)', opacity: 0.5 });
  const bags = svgPath('M-70 -40L-70 44L70 44L70 34', { fill: 'none', stroke: '#7a6a4c', 'stroke-width': 13, 'stroke-dasharray': '16 3', 'stroke-linejoin': 'round' });
  const s = rect(-34, -18, 80, 48, { fill: '#000', opacity: 0.5, transform: 'translate(8 11)' }) + box + bags + circle(46, -30, 6, { fill: '#7a7f80', stroke: '#0a0a0a', 'stroke-width': 2 });
  art.addLight(x, y, 2.4, lamp, { strength: 0.9, tint: 0.34 });
  art.bulb(x + 0.46, y - 0.3, lamp, { r: 5, reach: 0.3, strength: 0.2, tint: 0.2 });
  return place(x * M, y * M, rot, s);
}

/** The sawyers' camp: containers round a yard, tarps, fires. Beside the old hulk. */
function camp() {
  let s = '';
  const units = [[7, 60.6, 0], [8.2, 62, 90], [11.4, 61.4, 8], [12.6, 60.2, 80], [14.6, 61.8, -6], [16.2, 60.6, 90], [9.8, 63, 0], [13.2, 63.2, 4]];
  for (const [x, y, rot] of units) {
    const color = rng.pick(PALETTE.container);
    s += place(x * M, y * M, rot, rect(-46, -19, 100, 44, { fill: '#000', opacity: 0.5, transform: 'translate(8 10)' }) + rect(-52, -18, 104, 36, { fill: color, stroke: '#0a0a0b', 'stroke-width': 3 }) + rect(-46, -12, 92, 24, { fill: 'url(#corr)', opacity: 0.5 }));
  }
  for (const [x, y] of [[10, 61.6], [13.4, 61.2], [15.4, 62.8]]) s += place(x * M, y * M, rng.jitter(10), rect(-30, -22, 60, 44, { fill: rng.pick(PALETTE.tarp), stroke: '#0a0a0b', 'stroke-width': 2.4 }));
  for (const [x, y] of [[11, 62.3], [14.2, 62.4]]) art.addLight(x, y, 3, '#ffb35c', { strength: 0.95, tint: 0.38 });
  art.bulb(11, 62.3, '#ff9a4a', { r: 7, reach: 0.3, strength: 0.2, tint: 0.2 });
  art.bulb(14.2, 62.4, '#ff9a4a', { r: 7, reach: 0.3, strength: 0.2, tint: 0.2 });
  return s;
}

/** Warning pylons along the line past which you want a suit. */
function pylons() {
  const [a, b] = AIR_LINE;
  let s = '';
  let lamps = 0;
  for (let t = 0.03; t < 1; t += 0.09) {
    const [x, y] = [a[0] + (b[0] - a[0]) * t + rng.jitter(0.6), a[1] + (b[1] - a[1]) * t];
    s += line(x * M + 2, y * M + 2, x * M + 44, y * M + 58, { stroke: '#000', 'stroke-width': 9, opacity: 0.5 }) + rect(x * M - 16, y * M - 16, 32, 32, { fill: 'url(#hazard)', stroke: '#0a0a0b', 'stroke-width': 4 });
    if (lamps++ % 2 === 0) art.bulb(x, y, '#ff4a3a', { r: 5, reach: 0.5, strength: 0.3, tint: 0.3 });
  }
  return s;
}

function paintTerrain() {
  const rnd = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
  const roadD = linePath(ROAD);
    const road = '' + svgPath(roadD, { ...rnd, stroke: '#b98559', 'stroke-width': 150, opacity: 0.6, filter: 'url(#w12)' })
    + land.tyreTracks(ROAD, { gauge: 0.3, w: 8, opacity: 0.5 });
  const gully = land.channel(GULLY, (t) => 1.1 * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.05)) ** 0.6 + 0.14);
  const furrowAxis = unit([RP(63, 0), RP(520, 0)]);
  const furrow = land.trench(FURROW, { floor: '#764729', shadeWidth: 70, opacity: 0.75 })
    + land.bank(unit([RP(66, -11), RP(520, -11)]), 1.2, { strength: 0.5 }) + land.bank(unit([RP(66, 11), RP(520, 11)]), 1.2, { strength: 0.5 })
    + land.gouges(furrowAxis, 1.3, 40, { w: [3, 10], opacity: 0.5 });
  const cx = CRATER[0] / UNIT;
  const cy = CRATER[1] / UNIT;
  const [rx, ry] = [CRATER[2] / UNIT, CRATER[3] / UNIT];
  const ringPts = Array.from({ length: 49 }, (_, i) => [cx + Math.cos((i / 48) * 6.283) * rx, cy + Math.sin((i / 48) * 6.283) * ry]);
  const crater = g(land.trench(ringPts, { floor: '#7d4c2e', shadeWidth: 150, opacity: 0.7 }) + land.bank(ringPts, 1.6, { strength: 0.72 }), { filter: 'url(#ragged)' });

  // tracks of the patrol car round the hulk, plain to anyone who crosses them
  const patrol = Array.from({ length: 61 }, (_, i) => {
    const a = (i / 60) * 6.283;
    const wob = 1 + Math.sin(a * 5) * 0.025 + Math.sin(a * 3 + 1) * 0.02;
    return [(HULK[0] + Math.cos(a) * PATROL * wob) / UNIT, (HULK[1] + Math.sin(a) * PATROL * wob) / UNIT];
  });
  const tracks = land.tyreTracks(patrol, { gauge: 0.26, w: 7, opacity: 0.34 });
  const beaten = land.tyreTracks(smoothLine(unit([[105, 600], [130, 545], [170, 520], [200, 490]])), { gauge: 0.26, w: 7, opacity: 0.3 });

  // paler ground past the air line: thin, swept, stonier
  const barren = svgPath(polyPath([[AIR_LINE[0][0], -2], [WIDTH + 2, -2], [WIDTH + 2, HEIGHT + 2], [AIR_LINE[1][0], HEIGHT + 2]]), { fill: '#c4a184', opacity: 0.24, filter: 'url(#w90)' });
  const patches = Array.from({ length: 40 }, () => land.patch(rng.range(0, W), rng.range(0, H), rng.range(300, 1000), rng.pick(['#b37a54', '#6d4229', '#7d4c2e']), 0.3)).join('');
  const washes = [[[4, 22], [16, 25], [26, 21], [33, 27]], [[56, 8], [62, 16], [60, 24]], [[70, 40], [82, 37], [92, 44], [100, 42]], [[22, 54], [30, 50], [34, 52]], [[86, 12], [92, 20], [98, 19]], [[48, 62], [62, 66], [74, 62]]]
    .map((pts) => land.channel(smoothLine(pts), (t) => 0.32 * Math.sin(Math.PI * t) + 0.05, { floor: '#7a4a2e', edge: '#50301e' })).join('');

  const pit = svgPath(polyPath(land.outline(PIT[0] * M, PIT[1] * M, 120, { points: 11, squash: 0.7, wobble: 0.2 }).map(([x, y]) => [x / M, y / M])), { fill: '#060403', stroke: '#2a1a12', 'stroke-width': 14 })
    + land.bank(land.outline(PIT[0] * M, PIT[1] * M, 190, { points: 12, squash: 0.7, wobble: 0.1 }).map(([x, y]) => [x / M, y / M]), 0.5, { strength: 0.5 });

  return {
    floor: land.regolith(barren) + patches + washes + g(furrow, { filter: 'url(#ragged)' }) + crater + road + gully + tracks + beaten,
    pit,
  };
}

function paintShip() {
  const top = hulk.foreTop({ detail: true });
  const nozzles = hulk.nozzles();
  const engine = hulk.plating(ENGINE, { tone: '#4a4a44', row: [2, 3], len: [3, 6], rust: 0.3 });
  const body = hulk.frame(engine + hulk.radiators() + nozzles.map((n) => n.s).join('') + top.lower + top.body + hulk.sawnEdge() + hulk.turret(30, 0, 2.2, 24)
    + hulk.turret(26, 16, 1.4, 70) + hulk.turret(8, -10, 1.4, -100));
  const shadow = g(hulk.frame(svgPath(hulk.silhouettes.fore, { fill: '#000' }) + svgPath(hulk.silhouettes.engine, { fill: '#000' })), { transform: 'translate(16 21)', opacity: 0.6, filter: 'url(#b4)' });
  return { body: g(body, {}), shadow };
}

/** The gallery she lost in the fall, lying where it stopped. */
function paintLostSponson() {
  const [cx, cy] = unit([[646, 287]])[0];
  const skin = hulk.plating(SPONSON, { tone: '#5f676a' }) + hulk.chamfer(SPONSON, { width: 30 }) + hulk.scars(SPONSON, 6);
  const at = `translate(${cx * M} ${cy * M}) rotate(-12) scale(${(1 / UNIT) * 1.6}) translate(${-28.5 * M} ${-13.5 * M})`;
  return g(svgPath(polyPath(SPONSON), { fill: '#000' }), { transform: `translate(14 18) ${at}`, opacity: 0.5 }) + g(skin, { transform: at });
}

/** Knots of rock too low to hide behind. */
function paintCrags(free) {
  let s = '';
  for (const [x, y, n] of [[8, 12, 16], [22, 38, 10], [86, 8, 14], [94, 34, 14], [60, 8, 8], [30, 56, 8], [66, 62, 10], [92, 52, 10], [12, 30, 10], [48, 22, 6]]) {
    for (let i = 0; i < n; i++) {
      const p = [x + rng.jitter(2.6), y + rng.jitter(1.8)];
      if (!free(p)) continue;
      const b = land.boulder(p[0] * M, p[1] * M, rng.range(14, 54), { squash: 0.8 });
      s += b.shadow + b.body;
    }
  }
  return s;
}

function reviewGrid() {
  const STEP = 5;
  let fine = '';
  for (let x = 0; x <= WIDTH; x += 1) fine += `M${x * M} 0V${H}`;
  for (let y = 0; y <= HEIGHT; y += 1) fine += `M0 ${y * M}H${W}`;
  let lines = '';
  for (let x = 0; x <= WIDTH; x += STEP) lines += `M${x * M} 0V${H}`;
  for (let y = 0; y <= HEIGHT; y += STEP) lines += `M0 ${y * M}H${W}`;
  let labels = '';
  for (let c = 0; c < WIDTH / STEP; c++) {
    for (let r = 0; r < HEIGHT / STEP; r++) {
      labels += `<text x="${c * STEP * M + 14}" y="${r * STEP * M + 56}" font-size="46" font-family="Segoe UI, Arial" font-weight="700" fill="#fff" stroke="#000" stroke-width="7" paint-order="stroke" opacity=".8">${String.fromCharCode(65 + c)}${r + 1}</text>`;
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${W * ART_SCALE}" height="${H * ART_SCALE}" viewBox="0 0 ${W} ${H}"><path d="${fine}" stroke="#fff" stroke-opacity=".1" stroke-width="2" fill="none"/><path d="${lines}" stroke="#fff" stroke-opacity=".34" stroke-width="5" fill="none"/>${labels}</svg>`;
}

function build() {
  const terrain = paintTerrain();
  const ridges = [massif(unit(RIDGE_NW)), massif(unit(RIDGE_S))];
  const dumps = [dump(unit(WRECK_W), { count: 320, seed: 3 }), dump(unit(WRECK_NE), { count: 320, seed: 4 }), carcass(unit(OLD_HULK))];
  const debris = strewn([[585, 250, 10, 6], [610, 325, 8, 5], [690, 268, 11, 6], [735, 290, 9, 5], [790, 262, 12, 7], [560, 300, 7, 4], [840, 300, 8, 5], [760, 335, 7, 4]]);
  const ship = paintShip();
  const free = (p) => !ridges.length || ![...[RIDGE_NW, RIDGE_S].map(unit)].some((poly) => pointInPoly(p, poly));
  const stones = land.stones(3600, free, { min: 3, max: 10 });
  const boulders = Array.from({ length: 70 }, () => {
    const p = [rng.range(1, WIDTH - 1), rng.range(1, HEIGHT - 1)];
    return free(p) ? land.boulder(p[0] * M, p[1] * M, rng.range(14, 44), { squash: 0.8 }) : null;
  }).filter(Boolean);
  const lost = paintLostSponson();
  const crags = paintCrags(free);
  const posts = outpost(31, 43, { rot: -20 }) + outpost(38, 13.8, { rot: 0 }) + outpost(69, 15, { rot: 12 });
  const sawyers = camp();
  const beacons = pylons();

  // the gang's lamps on the hulk
  art.addLight(HULK[0] / UNIT + 1, HULK[1] / UNIT, 2.6, '#d7ecff', { strength: 0.9, tint: 0.22 });
  art.addLight(HULK[0] / UNIT + 3.6, HULK[1] / UNIT + 2.6, 1.8, '#ffc27a', { strength: 0.8, tint: 0.3 });

  const fullMap = `M0 0H${W}V${H}H0Z`;
  const night = art.nightLight({ floors: [{ d: fullMap, ambient: 0.4 }] });
  const day = art.dayLight();
  const ground = terrain.floor;
  const things = stones.shadow + stones.body + boulders.map((b) => b.shadow + b.body).join('') + terrain.pit
    + ridges.map((r) => r.talus + r.shadow + r.body).join('')
    + dumps.map((d) => d.shadow + d.body).join('') + debris.shadow + debris.body + crags + lost
    + ship.shadow + g(ship.body, { filter: 'url(#roofWeather)' }) + posts + sawyers + beacons;
  const dust = rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.2 });
  const doc = (time) => art.document(ground + (time === 'day' ? day.floor : '') + things + dust + (time === 'day' ? day.ground : night.ground) + (time === 'day' ? art.unlit.roofs.join('') : art.glow.roofs.join('')), { time, scale: ART_SCALE });
  return { night: doc('night'), day: doc('day') };
}

const PREVIEW_SCALE = 0.2; // of the baked size: the scene's thumbnail

async function main() {
  const map = build();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const chrome = await openChrome(Math.round(W * ART_SCALE), Math.round(H * ART_SCALE));
  const grid = chrome.file('grid.svg', reviewGrid());
  for (const time of ['night', 'day']) {
    const svg = path.join(OUT_DIR, `region-${time}.svg`);
    fs.writeFileSync(svg, map[time], 'utf8');
    await chrome.bake({ layers: [svg], background: '#000', out: path.join(OUT_DIR, `region-${time}.webp`), quality: 90 });
    await chrome.bake({ layers: [svg, grid], background: '#000', out: path.join(OUT_DIR, `review-region-${time}.webp`), quality: 86 });
    await chrome.bake({ layers: [svg], background: '#000', out: path.join(OUT_DIR, `preview-region-${time}.webp`), quality: 80, scale: PREVIEW_SCALE });
  }
  await chrome.close();
  process.exit(0);
}

await main();
