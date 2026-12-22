/**
 * Draw «Каргодроп: мостки»: a weathered city crossing, 30×20 m. Two concrete blocks almost meet over a dust
 * wash; a steel grate bridge runs between them. The east bank is still a paved street, the west one has slumped
 * into the wash. The trash sits in the channel, downstream, not on the buildings.
 *
 * Drawing only. Night and day, ground and roofs. No adventure until the picture is accepted.
 *
 * Usage: npm run generate:cargodrop-footbridge
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  M, blobPath, circle, createArt, g, line, makeRng, path as svgPath, place, pointInPoly, polyPath, rect, shade, textPath,
} from './lib/map-art.mjs';
import { createWasteland } from './lib/wasteland-art.mjs';
import { openChrome } from './lib/chrome-bake.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'assets', 'scenes', 'cargodrop-footbridge');

const WIDTH = 30;
const HEIGHT = 20;
const art = createArt({ width: WIDTH, height: HEIGHT, seed: 1204 });
const land = createWasteland(art, { seed: 27 });
const { rng, W, H } = art;
const round = (n) => Math.round(n * 100) / 100;

/* ------------------------------------------------------------------ *
 *  Plan, metres. Canvas edges stay open: the blocks and the street   *
 *  run off them, the map can grow later.                              *
 * ------------------------------------------------------------------ */

const WEST = [[-0.6, -0.6], [10.7, -0.6], [10.7, 9.35], [-0.6, 9.35]];
const EAST = [[19.15, -0.6], [30.6, -0.6], [30.6, 7.7], [24.7, 7.7], [24.7, 11.55], [19.15, 11.55]];
/** The wing under the east roof: the watch room, inset by the wall. */
const BOOTH = [[19.55, 8.15], [24.28, 8.15], [24.28, 11.15], [19.55, 11.15]];
const DOOR = { a: [21.2, 11.55], b: [22.75, 11.55] };
/** Floor runs through the leaf and stops at the outer face of the wall. */
const DOOR_FLOOR = [[21.15, 11.15], [22.8, 11.15], [22.8, 11.72], [21.15, 11.72]];
/** Service window in the west wall of the wing, just south of where the bridge lands. */
const WINDOW = { y0: 9.78, y1: 10.72 };
/** A notch through the parapet, deep enough to show the counter. Not part of the room clip. */
const WINDOW_NOTCH = [[19.02, 9.78], [20.55, 9.78], [20.55, 10.72], [19.02, 10.72]];

const BR_A = [10.7, 7.2];
const BR_B = [19.15, 7.9];
const BR_W = 2.4;

/** Stair on the south wall of the west block, and the concrete pad it lands on. */
const STAIR = { x0: 7.88, x1: 9.42, y0: 9.35, y1: 12.42 };
const PAD = [[6.45, 9.35], [10.7, 9.35], [10.7, 12.15], [8.55, 12.72], [6.55, 11.7]];

/**
 * The wash, off the top and the bottom. South of the west block it opens west; the east side stays a bank.
 * @type {[number, number][]}
 */
const WASH = [
  [10.7, -0.5], [19.15, -0.5], [19.15, 11.55], [18.2, 14.2], [19.0, 20.5],
  [-0.5, 20.5], [-0.5, 13.2], [6.6, 11.5], [10.7, 9.35],
];
/** Paved street on the east bank, off the right edge and the bottom. */
const PLAZA = [
  [19.15, 11.55], [24.7, 11.55], [24.7, 7.7], [30.6, 7.7], [30.6, 20.5],
  [19.0, 20.5], [18.2, 14.2], [19.15, 11.55],
];
const HEAP = { x: 15.7, y: 16.7, r: 2.15 };
const SEEP = [[14.7, -0.5], [14.3, 3.6], [15.2, 8.2], [14.5, 12.6], [15.5, 16.4], [14.9, 20.5]];
const MEMBRANE = ['#8e8a82', '#857f76', '#938e86', '#7c7872', '#8a867e'];
const PARA = '#4e4b47';
const PARA_W = 50;

/** A span from `a` to `b`. `at(u, v)` is metres along it and across it; +v is to the right going from a to b. */
function spanOf(a, b, w) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const at = (u, v) => [a[0] + ux * u - uy * v, a[1] + uy * u + ux * v];
  return { a, b, len, w, at, ang: Math.atan2(uy, ux) * 180 / Math.PI };
}

const bridge = spanOf(BR_A, BR_B, BR_W);

/** Deck quad, wall to wall, in metres. */
function deckQuad(sp) {
  const h = sp.w / 2;
  return [sp.at(0, -h), sp.at(sp.len, -h), sp.at(sp.len, h), sp.at(0, h)];
}

/** The panel that gave way, local metres (along, across). Irregular, inset from both rails. */
function holeLocal() {
  const u = bridge.len * 0.56;
  return [[u, -0.1], [u + 1.22, -0.34], [u + 1.34, 0.5], [u + 0.05, 0.4]];
}

const holeWorld = holeLocal().map(([u, v]) => bridge.at(u, v));

/** How far a y-range sits along a wall that starts at y = -0.5. */
function onWall(y0, y1) {
  return [y0 + 0.5, y1 + 0.5];
}

/** Where the deck meets a vertical wall: the parapet stops, the grate runs into the roof. */
function bridgeGap(u) {
  const ys = [-bridge.w / 2, bridge.w / 2].map((v) => bridge.at(u, v)[1]);
  return onWall(Math.min(...ys) - 0.1, Math.max(...ys) + 0.1);
}

const px = (m) => m * M;
const pxy = ([x, y]) => [px(x), px(y)];

/** Sub-ranges of [from, to] with `gaps` (pairs along the same line) taken out. */
function segments(from, to, gaps) {
  const cuts = gaps
    .map(([a, b]) => [Math.max(a, from), Math.min(b, to)])
    .filter(([a, b]) => b - a > 0.02)
    .sort((p, q) => p[0] - q[0]);
  const out = [];
  let cursor = from;
  for (const [a, b] of cuts) {
    if (a > cursor + 0.04) out.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (to > cursor + 0.04) out.push([cursor, to]);
  return out;
}

/** Stroke the pieces of a polyline that are not in `gaps` (`{ i, from, to }` along segment i). */
function wallStrokes(pts, gaps, style) {
  let s = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const cuts = gaps.filter((gap) => gap.i === i).map((gap) => [gap.from, gap.to]);
    for (const [u0, u1] of segments(0, len, cuts)) {
      const at = (u) => [a[0] + ((b[0] - a[0]) * u) / len, a[1] + ((b[1] - a[1]) * u) / len];
      const [x0, y0] = pxy(at(u0));
      const [x1, y1] = pxy(at(u1));
      s += line(x0, y0, x1, y1, style);
    }
  }
  return s;
}

function parapet(pts, gaps, band) {
  const edge = { fill: 'none', 'stroke-linecap': 'butt', 'stroke-linejoin': 'round' };
  const mass = wallStrokes(pts, gaps, { ...edge, stroke: PARA, 'stroke-width': PARA_W });
  const hi = wallStrokes(pts, gaps, { ...edge, stroke: '#a39e94', 'stroke-width': 12, transform: 'translate(-3 -4)' });
  const lo = wallStrokes(pts, gaps, { ...edge, stroke: '#1a1814', 'stroke-width': 7, transform: 'translate(3 4)' });
  const stripe = wallStrokes(pts, gaps, { ...edge, stroke: band, 'stroke-width': 14, opacity: 0.75, filter: 'url(#wear)' });
  const joints = pts.slice(1, -1).map(([x, y]) => circle(px(x), px(y), PARA_W / 2 - 1, { fill: PARA })).join('');
  return lo + mass + joints + hi + stripe;
}

/** A flat membrane roof clipped to `poly`. Walls are a separate parapet, so the cut canvas edges stay open. */
function membrane(poly) {
  const d = polyPath(poly);
  const id = art.uid('roof');
  art.defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`);
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  let panels = rect(px(x0), px(y0), px(x1 - x0), px(y1 - y0), { fill: '#6a6660' });
  const step = 2.2;
  for (let y = y0 - step; y < y1; y += step) {
    for (let x = x0 - step; x < x1; x += step) {
      panels += rect(px(x) + 4, px(y) + 4, px(step) - 8, px(step) - 8, { fill: shade(rng.pick(MEMBRANE), rng.jitter(0.05)) });
    }
  }
  return g(panels, { 'clip-path': `url(#${id})`, filter: 'url(#roofWeather)' });
}

/** Straight parapet runs. North and west of the west block, and north and east of the east block, leave the canvas. */
function paintWalls() {
  const westPts = [[10.7, -0.5], [10.7, 9.35], [-0.5, 9.35]];
  const eastPts = [[19.15, -0.5], [19.15, 11.55], [24.7, 11.55], [24.7, 7.7], [30.6, 7.7]];
  const stairFrom = 10.7 - (STAIR.x1 + 0.06);
  const stairTo = 10.7 - (STAIR.x0 - 0.06);
  const westGaps = [
    { i: 0, from: bridgeGap(0)[0], to: bridgeGap(0)[1] },
    { i: 1, from: stairFrom, to: stairTo },
  ];
  const eastGaps = [
    { i: 0, from: bridgeGap(bridge.len)[0], to: bridgeGap(bridge.len)[1] },
    { i: 0, from: WINDOW.y0 + 0.5, to: WINDOW.y1 + 0.5 },
    { i: 1, from: DOOR.a[0] - 19.15 - 0.06, to: DOOR.b[0] - 19.15 + 0.06 },
  ];
  return parapet(westPts, westGaps, '#3e646c') + parapet(eastPts, eastGaps, '#6d6244');
}

/** Punches through the membrane: the door, the window, so the ground shows in the opening. */
function openingMask() {
  const id = art.uid('open');
  const holes = [DOOR_FLOOR, WINDOW_NOTCH].map((poly) => svgPath(polyPath(poly), { fill: '#000' })).join('');
  art.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${holes}</mask>`);
  return id;
}

function mark(text, x, y, h) {
  const { d } = textPath(text, 0, 0, h * M);
  return place(px(x), px(y), 0, svgPath(d, {
    fill: 'none', stroke: '#2a2826', 'stroke-width': 9, 'stroke-linecap': 'square', 'stroke-linejoin': 'round', opacity: 0.42, filter: 'url(#wear)',
  }));
}

function bulkhead(x, y, w, h) {
  const [px0, py0, pw, ph] = [px(x), px(y), px(w), px(h)];
  const doorW = px(0.95);
  const doorX = px0 + (pw - doorW) / 2;
  return rect(px0 + 8, py0 + 10, pw, ph, { fill: '#000', opacity: 0.35 })
    + rect(px0, py0, pw, ph, { fill: '#5c6164', stroke: '#16181a', 'stroke-width': 6 })
    + rect(px0 + 14, py0 + 14, pw - 28, ph - 28, { fill: '#7a7e80' })
    + rect(doorX, py0 + ph - 16, doorW, 16, { fill: '#2e3336' })
    + line(doorX + doorW - 14, py0 + ph - 8, doorX + doorW - 8, py0 + ph - 8, { stroke: '#c0b48a', 'stroke-width': 3 });
}

function paintBuildings() {
  const west = membrane(WEST) + mark('ДОМ 4', 1.15, 6.15, 0.82);
  const east = membrane(EAST) + mark('12', 26.4, 5.35, 0.7);
  const gear = [
    art.tank(4.5, 1.85, 0.48),
    art.acUnit(2.15, 4.15, -8),
    art.acUnit(7.7, 2.7, 6),
    art.vent(3.5, 6.35, 0.28),
    bulkhead(7.65, 6.15, 2.05, 1.65),
    art.acUnit(22.5, 2.15, 4),
    art.acUnit(27.4, 3.35, -6),
    art.vent(25.1, 5.05, 0.26),
    art.dish(21.15, 4.55, 0.62),
    art.hatchShape(px(20.35), px(5.85), 26),
    art.vent(22.15, 9.55, 0.22),
  ].join('');
  const patch = rect(px(2.5), px(3.55), px(1.7), px(1.15), { fill: '#5e635c', stroke: '#1c1e1c', 'stroke-width': 3, 'stroke-dasharray': '8 5' });
  const stains = [
    [9.4, 8.15, 0.9], [3.2, 8.4, 0.7], [23.4, 10.45, 0.85], [28.6, 6.5, 0.6],
  ].map(([x, y, r]) => svgPath(blobPath(px(x), px(y), px(r), rng, { squash: 0.55, rot: 0.4 }), { fill: '#3a342c', opacity: 0.45, filter: 'url(#b16)' })).join('');
  const id = openingMask();
  return g(west + east + patch + stains + gear, { mask: `url(#${id})` });
}

function bentFlap(local) {
  const [a, b] = [local[1], local[2]];
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return svgPath(`M${round(a[0] * M)} ${round(a[1] * M)}L${round(mx * M + 16)} ${round(my * M + 22)}L${round(b[0] * M)} ${round(b[1] * M)}Z`, { fill: '#6a5344', stroke: '#1a120e', 'stroke-width': 2 });
}

/** Municipal grate: concrete cheeks keyed into both walls, rails that reach them, one panel missing. */
function paintBridge() {
  const len = bridge.len * M;
  const hw = (bridge.w * M) / 2;
  const localHole = holeLocal();
  const holeD = `M${localHole.map(([u, v]) => `${round(u * M)} ${round(v * M)}`).join('L')}Z`;
  const id = art.uid('grate');
  art.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="-80" y="${round(-hw - 80)}" width="${round(len + 160)}" height="${round(bridge.w * M + 160)}"><rect x="-80" y="${round(-hw - 80)}" width="${round(len + 160)}" height="${round(bridge.w * M + 160)}" fill="#fff"/>${svgPath(holeD, { fill: '#000' })}</mask>`);
  const cheek = (x) => rect(x, -hw - 26, 86, bridge.w * M + 52, { fill: '#6e6a62', stroke: '#1a1916', 'stroke-width': 4 })
    + rect(x + 8, -hw - 16, 70, bridge.w * M + 32, { fill: '#7a756c' });
  let beams = '';
  for (let u = 36; u < len - 24; u += 118) beams += rect(u, -hw + 6, 12, bridge.w * M - 12, { fill: '#2a2e30' });
  const deck = rect(0, -hw, len, bridge.w * M, { fill: '#52585b' })
    + rect(0, -hw, len, bridge.w * M, { fill: 'url(#grate)', opacity: 0.8 })
    + line(0, -hw, len, -hw, { stroke: '#23272a', 'stroke-width': 11 })
    + line(0, hw, len, hw, { stroke: '#23272a', 'stroke-width': 11 })
    + beams;
  let rails = '';
  for (const y of [-hw - 8, hw + 8]) {
    rails += line(0, y, len, y, { stroke: '#121416', 'stroke-width': 8 });
    rails += line(0, y, len, y, { stroke: '#9aa0a2', 'stroke-width': 4 });
  }
  for (let u = 0; u <= len; u += 145) {
    rails += rect(u - 4, -hw - 18, 8, 16, { fill: '#5c6164', stroke: '#121416', 'stroke-width': 1.6 });
    rails += rect(u - 4, hw + 2, 8, 16, { fill: '#5c6164', stroke: '#121416', 'stroke-width': 1.6 });
  }
  const hazard = (x) => rect(x, -hw + 8, 20, bridge.w * M - 16, { fill: 'url(#hazard)', opacity: 0.4, filter: 'url(#wearLight)' });
  const lip = svgPath(holeD, { fill: 'none', stroke: '#1a120e', 'stroke-width': 7 })
    + svgPath(holeD, { fill: 'none', stroke: '#8d6848', 'stroke-width': 3 });
  const body = cheek(-16) + cheek(len - 70) + g(deck, { mask: `url(#${id})` }) + lip + bentFlap(localHole) + rails + hazard(8) + hazard(len - 28);
  return place(px(bridge.a[0]), px(bridge.a[1]), bridge.ang, body);
}

/** A concrete hood over the door, part of the roof art so it is not clipped away. */
function paintHood() {
  const [x0, x1, y0, y1] = [21.05, 22.9, 11.7, 12.28];
  return rect(px(x0) + 6, px(y0) + 8, px(x1 - x0), px(y1 - y0), { fill: '#000', opacity: 0.35 })
    + rect(px(x0), px(y0), px(x1 - x0), px(y1 - y0), { fill: '#6a6660', stroke: '#1a1916', 'stroke-width': 3 });
}

function paintSign() {
  const board = rect(px(23.02), px(11.48), px(1.85), px(0.42), { fill: '#2a2c2e', stroke: '#121416', 'stroke-width': 3 });
  art.neonText('ПРОХОД', 23.08, 11.52, 0.32, '#ffb35c');
  art.addLight(23.9, 12.15, 3.4, '#ffb35c', { strength: 0.78, tint: 0.26 });
  return board;
}

/** Lamps on the deck, and one hung in the missing panel so it shows through the hole. */
function paintLamps() {
  const posts = [bridge.at(0.85, -bridge.w / 2 - 0.02), bridge.at(bridge.len - 0.85, -bridge.w / 2 - 0.02)];
  let s = '';
  for (const [x, y] of posts) {
    s += rect(px(x) - 5, px(y) - 5, 10, 16, { fill: '#5c6164', stroke: '#121416', 'stroke-width': 1.6 });
    art.bulb(x, y - 0.05, '#ffd7a4', { r: 5, reach: 2.5, strength: 0.7, tint: 0.22, layer: 'roofs' });
  }
  const [hx, hy] = holeWorld.reduce(([sx, sy], p) => [sx + p[0], sy + p[1]], [0, 0]).map((v) => v / holeWorld.length);
  art.bulb(hx, hy, '#ffc27a', { r: 5, reach: 3.6, strength: 0.9, tint: 0.3, layer: 'ground' });
  return s;
}

const SLAB = 1.55;

function paintSlabs(keep) {
  let slabs = '';
  let cracks = '';
  for (let y = 0; y < HEIGHT; y += SLAB) {
    for (let x = 0; x < WIDTH; x += SLAB) {
      const centre = [x + SLAB / 2, y + SLAB / 2];
      if (!keep(centre)) continue;
      if (rng.chance(0.02)) continue;
      const tone = shade(rng.pick(['#7c776e', '#847f76', '#736e66', '#8a857c']), rng.jitter(0.04));
      slabs += rect(px(x) + 3, px(y) + 3, px(SLAB) - 6, px(SLAB) - 6, { fill: tone });
    }
  }
  for (const [x, y] of [[25.2, 13.6], [28.4, 17.2], [21.4, 15.8], [27.2, 9.4], [9.1, 10.3], [7.3, 11.2]]) {
    cracks += art.crackPx(px(x), px(y), rng.range(0, 360), rng.range(50, 140), '#2a2824', 2.2);
  }
  return slabs + cracks;
}

function paintStreet() {
  const paved = (p) => (pointInPoly(p, PLAZA) || pointInPoly(p, PAD)) && !pointInPoly(p, WEST) && !pointInPoly(p, EAST);
  const clip = art.uid('pave');
  art.defs.push(`<clipPath id="${clip}">${svgPath(polyPath(PLAZA))}${svgPath(polyPath(PAD))}</clipPath>`);
  const slabs = g(paintSlabs(paved), { 'clip-path': `url(#${clip})` });
  const lane = line(px(30.6), px(16.15), px(23.6), px(14.7), {
    stroke: '#d5d0c4', 'stroke-width': 10, 'stroke-dasharray': '46 28', opacity: 0.38, filter: 'url(#wear)', 'stroke-linecap': 'butt',
  });
  const cover = circle(px(26.6), px(14.7), 28, { fill: '#5a5854', stroke: '#2a2826', 'stroke-width': 4 })
    + circle(px(26.6), px(14.7), 16, { fill: 'none', stroke: '#2a2826', 'stroke-width': 3 })
    + line(px(26.6) - 16, px(14.7), px(26.6) + 16, px(14.7), { stroke: '#2a2826', 'stroke-width': 3 });
  return slabs + lane + cover;
}

/** Concrete edge of the maintained bank, and the foot of the walls along the wash. */
function paintQuay() {
  const edge = { fill: 'none', 'stroke-linecap': 'butt', 'stroke-linejoin': 'round' };
  const lineOf = (pts, style) => svgPath(`M${pts.map((p) => pxy(p).map(round).join(' ')).join('L')}`, style);
  const bank = [[19.15, 11.55], [18.2, 14.2], [19.0, 20.5]];
  const westToe = [[10.7, -0.4], [10.7, 9.35], [6.5, 9.35]];
  const eastToe = [[19.15, -0.4], [19.15, 11.55]];
  const mass = { ...edge, stroke: '#5c5953', 'stroke-width': 16 };
  const hi = { ...edge, stroke: '#9a958c', 'stroke-width': 4, transform: 'translate(-2 -3)' };
  return lineOf(westToe, mass) + lineOf(eastToe, mass) + lineOf(bank, mass) + lineOf(bank, hi);
}

/** Rail on the plaza side of the drop. Runs off the bottom with the bank. */
function paintRail() {
  const pts = [[19.15, 11.55], [18.35, 14.05], [19.15, 20.5]];
  let posts = '';
  let bar = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    bar += line(px(a[0]), px(a[1]), px(b[0]), px(b[1]), { stroke: '#121416', 'stroke-width': 7, 'stroke-linecap': 'butt' });
    bar += line(px(a[0]), px(a[1]), px(b[0]), px(b[1]), { stroke: '#b7bcbe', 'stroke-width': 3.2, 'stroke-linecap': 'butt' });
    for (let u = (i === 0 ? 0 : 1.5); u < len; u += 1.5) {
      const [x, y] = [a[0] + ((b[0] - a[0]) * u) / len, a[1] + ((b[1] - a[1]) * u) / len];
      posts += place(px(x), px(y), ang, rect(-4, -3, 8, 14, { fill: '#5c6164', stroke: '#121416', 'stroke-width': 1.4 }));
    }
  }
  const shadow = svgPath(`M${pts.map((p) => pxy([p[0] + 0.16, p[1] + 0.22]).map(round).join(' ')).join('L')}`, {
    fill: 'none', stroke: '#000', 'stroke-width': 16, opacity: 0.4, 'stroke-linecap': 'butt', filter: 'url(#b8)',
  });
  return shadow + posts + bar;
}

function paintStair() {
  const { x0, x1, y0, y1 } = STAIR;
  let s = rect(px(x0), px(y0), px(x1 - x0), px(y1 - y0), { fill: '#5e5b56' });
  for (let y = y0; y < y1 - 0.05; y += 0.32) {
    s += line(px(x0), px(y), px(x1), px(y), { stroke: '#3a3834', 'stroke-width': 5 });
    s += line(px(x0), px(y) + 3, px(x1), px(y) + 3, { stroke: '#9a958c', 'stroke-width': 2, opacity: 0.75 });
  }
  s += rect(px(x0) - 7, px(y0), 8, px(y1 - y0), { fill: '#3e4244' });
  s += rect(px(x1) - 1, px(y0), 8, px(y1 - y0), { fill: '#3e4244' });
  s += line(px(x0) - 3, px(y0), px(x0) - 3, px(y1), { stroke: '#d5d8d6', 'stroke-width': 3.4, 'stroke-linecap': 'butt' });
  s += line(px(x1) + 3, px(y0), px(x1) + 3, px(y1), { stroke: '#d5d8d6', 'stroke-width': 3.4, 'stroke-linecap': 'butt' });
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    s += circle(px(x), px(y), 5.5, { fill: '#5c6164', stroke: '#121416', 'stroke-width': 2 });
  }
  return s;
}

function paintChannel() {
  const open = (p) => pointInPoly(p, WASH) && !pointInPoly(p, PAD) && Math.hypot(p[0] - HEAP.x, p[1] - HEAP.y) > HEAP.r + 0.3;
  const stones = land.stones(26, open, { min: 5, max: 16, area: [0, 8, 20, 20] });
  const seepD = `M${SEEP.map((p) => pxy(p).map(round).join(' ')).join('L')}`;
  const seep = svgPath(seepD, { fill: 'none', stroke: '#2a1a10', 'stroke-width': 22, opacity: 0.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: 'url(#b8)' })
    + svgPath(seepD, { fill: 'none', stroke: '#4a3424', 'stroke-width': 8, opacity: 0.55, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const puddles = [[13.4, 11.6, 0.85, 0.45, 80], [11.2, 15.2, 0.6, 0.5, 20]].map(([x, y, r, squash, rot]) => art.puddle(x, y, r, { squash, rot }));
  const litter = art.litter([WASH], 70);
  const heap = art.junkPile(HEAP.x, HEAP.y, HEAP.r, { mix: { bag: 6, scrap: 3, box: 2, rebar: 1, tire: 0.4 } });
  const drips = [[11.15, 4.4, 0.55], [5.2, 9.7, 0.4], [23.2, 12.05, 0.45]]
    .map(([x, y, r]) => svgPath(blobPath(px(x), px(y), px(r), rng, { squash: 0.45, rot: 1.2 }), { fill: '#4a3018', opacity: 0.55, filter: 'url(#b16)' })).join('');
  return {
    art: stones.shadow + seep + stones.body + puddles.map((p) => p.draw).join('') + litter + drips + heap,
    puddles,
  };
}

function paintBooth() {
  const floor = art.roomFloor(BOOTH, 'tiles', '#5c6560', { also: [DOOR_FLOOR] });
  const counter = art.counter([19.82, WINDOW.y0 + 0.04], [19.82, WINDOW.y1 - 0.04], 0.4, { top: '#6a6e68', edge: '#2e3230' });
  const shelf = art.shelf([19.75, 8.4], [23.9, 8.4], { goods: ['#8a6a2c', '#3f5f66', '#5e6463', '#6e5430'], step: 22 });
  const rug = art.rug(21.95, 10.55, 0, { w: 1.15, h: 0.7, color: '#3e4038' });
  const seat = art.stool(22.55, 9.7, { seat: '#4a5248' });
  const lamp = circle(px(22.3), px(9.7), 7, { fill: '#c4b49a', stroke: '#2a2826', 'stroke-width': 2 })
    + circle(px(22.3), px(9.7), 16, { fill: '#ffb35c', opacity: 0.25, filter: 'url(#b8)' });
  const leaf = art.doorLeaf(DOOR.a, DOOR.b, { color: '#3e5550' });
  const jambs = art.doorJambs(DOOR.a, DOOR.b);
  const light = art.roomLight([{ x: 22.3, y: 9.7, r: 2.4, color: '#ffb35c', strength: 0.62, tint: 0.2 }], { dark: '#5a5870' });
  const id = art.uid('booth');
  art.defs.push(`<clipPath id="${id}">${[BOOTH, DOOR_FLOOR].map((poly) => svgPath(polyPath(poly))).join('')}</clipPath>`);
  return g(floor + counter + shelf + rug + seat + lamp + leaf + jambs + light, { 'clip-path': `url(#${id})` });
}

function shifted(poly, dx, dy) {
  return poly.map(([x, y]) => [x + dx, y + dy]);
}

/** Shadow of a footprint: the shape slid down-right, the footprint itself cut out, so it starts at the wall. */
function castShadow(poly, dx, dy, { opacity = 0.4, hole = null } = {}) {
  const id = art.uid('cast');
  const cut = svgPath(polyPath(poly), { fill: '#000' }) + (hole ? svgPath(polyPath(hole), { fill: '#000' }) : '');
  art.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${cut}</mask>`);
  return svgPath(polyPath(shifted(poly, dx, dy)), { fill: '#000', opacity, filter: 'url(#shadowBlur)', mask: `url(#${id})` });
}

function convexHull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return chain(p).concat(chain([...p].reverse()));
}

/**
 * Shadow of something drawn above the ground. The shape includes the footprint, so the visible part starts at the
 * edge instead of a gap beyond it: whatever stands on top hides the shadow underneath.
 * `holes` are openings the light falls through.
 */
function attachedShadow(poly, dx, dy, { opacity = 0.4, holes = [] } = {}) {
  const spill = convexHull([...poly, ...shifted(poly, dx, dy)]);
  const id = art.uid('cast');
  const cut = holes.map((hole) => svgPath(polyPath(hole), { fill: '#000' })).join('');
  art.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${cut}</mask>`);
  return svgPath(polyPath(spill), { fill: '#000', opacity, filter: 'url(#shadowBlur)', mask: `url(#${id})` });
}

/** Shade under the deck and past its lower-right edge. The missing panel is open to the ground. */
function bridgeShade() {
  const deck = deckQuad(bridge);
  const [dx, dy] = [0.55, 0.72];
  const sun = shifted(holeWorld, dx * 0.9, dy * 0.9);
  return attachedShadow(deck, dx, dy, { opacity: 0.46, holes: [holeWorld, sun] });
}

function paintDust() {
  const id = art.uid('dust');
  const toes = [[10.7, -0.4], [10.7, 9.35], [6.4, 9.35], [6.6, 11.5], [-0.5, 13.2]];
  art.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#000"/>${svgPath(polyPath(WASH), { fill: '#fff', opacity: 0.35 })}${svgPath(`M${toes.map((p) => pxy(p).map(round).join(' ')).join('L')}`, { fill: 'none', stroke: '#fff', 'stroke-width': 90, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })}</mask>`);
  return {
    film: rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.26 }),
    banks: g(rect(0, 0, W, H, { fill: '#a8694a', opacity: 0.34 }), { mask: `url(#${id})` }),
    roofs: rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.18 }),
  };
}

function loosePieces() {
  const piece = (svg) => g(g(svg, { filter: 'url(#propWeather)' }), { filter: 'url(#propDust)' });
  return [
    piece(art.crate(6.85, 10.95, 8, { s: 0.72, kind: 'supply' })),
    piece(art.crate(27.1, 13.4, -6, { s: 0.8, kind: 'supply' })),
    piece(art.dumpster(22.7, 13.15, -6, { color: '#2f4150', open: false })),
    piece(art.barrel(12.2, 14.9, { color: '#35525a' })),
  ].join('');
}

function build() {
  // Order is the random stream. New painters go at the end, or the roofs re-roll.
  const street = paintStreet();
  const buildings = paintBuildings();
  const walls = paintWalls();
  const deck = paintBridge();
  const hood = paintHood();
  const sign = paintSign();
  const lamps = paintLamps();
  const channel = paintChannel();
  const stair = paintStair();
  const quay = paintQuay();
  const rail = paintRail();
  const pieces = loosePieces();
  art.cable([8.4, 2.3], [22.6, 2.75], { sag: 0.42, height: 5.5, w: 4 });
  const tracks = land.tyreTracks([[30.6, 16.3], [26.4, 15.4], [23.6, 14.2]], { gauge: 1.5, w: 16, opacity: 0.28 });
  const booth = paintBooth();
  const dust = paintDust();

  const floor = g(land.regolith('') + street + quay + tracks, { filter: 'url(#groundWeather)' });
  const fixed = channel.art + stair + rail;
  const hoodFoot = [[21.05, 11.7], [22.9, 11.7], [22.9, 12.28], [21.05, 12.28]];
  const stairFoot = [[STAIR.x0, STAIR.y0], [STAIR.x1, STAIR.y0], [STAIR.x1, STAIR.y1], [STAIR.x0, STAIR.y1]];
  const shades = castShadow(WEST, 0.58, 0.8, { opacity: 0.38 })
    + castShadow(EAST, 0.58, 0.8, { opacity: 0.38 })
    + bridgeShade()
    + attachedShadow(hoodFoot, 0.2, 0.28, { opacity: 0.34 })
    + attachedShadow(stairFoot, 0.18, 0.24, { opacity: 0.3 })
    + art.over.shadow.join('');

  const night = art.nightLight({
    night: '#7c7a8e',
    roofShade: '#b4aea6',
    floors: [
      { d: polyPath(WASH), ambient: 0.48 },
      { d: polyPath(PLAZA), ambient: 0.66 },
      { d: polyPath(PAD), ambient: 0.6 },
    ],
  });
  const day = art.dayLight({ floorLift: '#3d3228', roofGrey: 0.26, hazeOpacity: 0.04 });
  const reflections = g(channel.puddles.map((p) => svgPath(p.d, { fill: '#ffb35c', opacity: 0.05 })).join(''), { style: 'mix-blend-mode:screen' });

  const roofsBody = buildings + walls + hood + sign + lamps + deck + art.over.body.join('');
  const ground = (time, things = '') => {
    const look = time === 'night'
      ? { under: floor, light: night.ground + reflections, glow: art.glow.ground.join('') }
      : { under: floor + day.floor, light: day.ground, glow: art.unlit.ground.join('') };
    return art.document(look.under + fixed + things + shades + dust.banks + dust.film + look.light + booth + look.glow, { time });
  };
  const roofDoc = (time) => art.document(
    art.cutOut(roofsBody, dust.roofs + (time === 'night' ? night.roofs : day.roofs)) + (time === 'night' ? art.glow.roofs : art.unlit.roofs).join(''),
    { time },
  );

  return {
    layers: {
      'ground-night.svg': ground('night'),
      'ground-day.svg': ground('day'),
      'roofs-night.svg': roofDoc('night'),
      'roofs-day.svg': roofDoc('day'),
    },
    flat: { night: ground('night', pieces), day: ground('day', pieces) },
  };
}

function reviewGrid() {
  const step = 5;
  let fine = '';
  for (let x = 0; x <= WIDTH; x += 1) fine += `M${x * M} 0V${H}`;
  for (let y = 0; y <= HEIGHT; y += 1) fine += `M0 ${y * M}H${W}`;
  let lines = '';
  for (let x = 0; x <= WIDTH; x += step) lines += `M${x * M} 0V${H}`;
  for (let y = 0; y <= HEIGHT; y += step) lines += `M0 ${y * M}H${W}`;
  let labels = '';
  for (let c = 0; c < WIDTH / step; c++) {
    for (let r = 0; r < HEIGHT / step; r++) {
      labels += `<text x="${c * step * M + 16}" y="${r * step * M + 58}" font-size="48" font-family="Segoe UI, Arial" font-weight="700" fill="#fff" stroke="#000" stroke-width="8" paint-order="stroke" opacity=".82">${String.fromCharCode(65 + c)}${r + 1}</text>`;
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><path d="${fine}" stroke="#fff" stroke-opacity=".1" stroke-width="2" fill="none"/><path d="${lines}" stroke="#fff" stroke-opacity=".4" stroke-width="5" fill="none"/>${labels}</svg>`;
}

const CROPS = {
  'bridge-night': { x: 8.2, y: 4.6, w: 13.2, h: 6.4 },
  'shadow-night': { x: 10.2, y: 6.4, w: 10.2, h: 6.6 },
  'door-night': { x: 17.6, y: 7.6, w: 8.6, h: 6.6 },
  'door-ground': { x: 17.6, y: 7.6, w: 8.6, h: 6.6, ground: true },
  'heap-night': { x: 10.2, y: 13.2, w: 10.4, h: 6.6 },
  'stair-night': { x: 5.6, y: 7.4, w: 6.4, h: 6.2 },
  'bridge-day': { x: 8.2, y: 4.6, w: 13.2, h: 6.4, time: 'day' },
};

function cropOf({ x, y, w, h }) {
  return { x: Math.round(x * M), y: Math.round(y * M), width: Math.round(w * M), height: Math.round(h * M) };
}

async function main() {
  const map = build();
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  const review = path.join(OUT_DIR, 'review');
  fs.mkdirSync(review, { recursive: true });
  for (const [name, svg] of Object.entries(map.layers)) fs.writeFileSync(path.join(OUT_DIR, name), svg, 'utf8');

  const chrome = await openChrome(W, H);
  const grid = chrome.file('grid.svg', reviewGrid());
  for (const time of ['night', 'day']) {
    const flat = chrome.file(`flat-${time}.svg`, map.flat[time]);
    const roofs = path.join(OUT_DIR, `roofs-${time}.svg`);
    await chrome.bake({
      layers: [flat, roofs, grid], background: '#000',
      out: path.join(OUT_DIR, `preview-${time}.webp`), quality: 84, scale: 0.46,
    });
  }
  for (const [name, crop] of Object.entries(CROPS)) {
    const time = crop.time ?? 'night';
    const flat = chrome.file(`flat-${name}.svg`, map.flat[time]);
    const layers = crop.ground ? [flat] : [flat, path.join(OUT_DIR, `roofs-${time}.svg`)];
    await chrome.bake({ layers, background: '#000', out: path.join(review, `${name}.webp`), quality: 90, clip: cropOf(crop) });
  }
  await chrome.close();
  console.log(`preview: ${path.join(OUT_DIR, 'preview-night.webp')}`);
}

await main();
