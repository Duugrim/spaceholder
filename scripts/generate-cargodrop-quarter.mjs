/**
 * Draw «Каргодроп: квартал»: a plain, weathered town block, 60×40 m, 1 m = 100 px. West to east the town thins out:
 * a tenement, a warehouse, a canteen along the main street, a garage and a hostel across it, a monument on the
 * crossing, and then the street breaks up into the dump: a scrap depot, a container village, the heap itself.
 *
 * Drawing only. Night and day, ground and roofs. No adventure until the picture is accepted.
 *
 * Usage: npm run generate:cargodrop-quarter [-- --fast]   (--fast: night only, previews only)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  M, blobPath, circle, createArt, g, line, makeRng, path as svgPath, place, polyPath, rect, shade, textPath,
} from './lib/map-art.mjs';
import {
  bboxOf, boxPoly, createCity, shadowVec, sweptPaths,
} from './lib/city-art.mjs';
import { createWasteland } from './lib/wasteland-art.mjs';
import { openChrome } from './lib/chrome-bake.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'assets', 'scenes', 'cargodrop-quarter');
const FAST = process.argv.includes('--fast');

const WIDTH = 60;
const HEIGHT = 40;
const art = createArt({ width: WIDTH, height: HEIGHT, seed: 4410 });
const land = createWasteland(art, { seed: 19 });
const city = createCity(art, { seed: 77 });
const { W, H } = art;
const DEG = Math.PI / 180;
const px = (m) => m * M;
/** Bare ground all round the plan, so the buildings stop short of the canvas edge (the streets and the depot fence run off it). */
const MARGIN = 2.5;
const TOTAL_W = W + 2 * MARGIN * M;
const TOTAL_H = H + 2 * MARGIN * M;
const NEON = { pink: '#ff2f9e', cyan: '#22d3ff', amber: '#ffb35c', green: '#7dff8a', red: '#ff5a4a' };

/* ------------------------------------------------------------------ *
 *  Plan, metres. Streets first, buildings are what stands beside them.  *
 *  Everything that reaches the canvas edge runs off it: the map grows.  *
 * ------------------------------------------------------------------ */

const NB = 14.0; // the north row's face, on the street
const SB = 28.0; // the south row's face
const KN = 16.7; // north kerb of the main street
const KS = 25.3; // south kerb
const SIDE = { west: 31.5, east: 42.5, kw: 34.0, ke: 40.0 }; // the side street: building faces and kerbs
const ALLEY = { west: 19.5, east: 23.5 };
const LANE = { west: 45.5, east: 48.5 }; // service lane up to the depot gate
const CORNER = 1.5;
const EDGE = 47.4; // where the paving gives up
const OUT = MARGIN + 0.6; // how far past the plan the streets run: off the canvas
const SOUTH = 40 + OUT;

const arc = (cx, cy, r, a0, a1, n = 8) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (a0 + ((a1 - a0) * i) / n) * DEG;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});

const raggedRng = makeRng(8);
/** A broken edge: x wanders, `amp` m, from y0 to y1. */
const raggedEdge = (x, y0, y1, amp = 0.55, step = 0.55) => {
  const pts = [];
  const dir = y1 > y0 ? 1 : -1;
  for (let y = y0; dir > 0 ? y < y1 : y > y1; y += dir * step * raggedRng.range(0.6, 1.4)) pts.push([x + raggedRng.jitter(amp), y]);
  pts.push([x + raggedRng.jitter(amp), y1]);
  return pts;
};

const ROAD = [
  [-OUT, KN], [EDGE, KN], ...raggedEdge(EDGE + 0.4, KN, KS, 0.7), [EDGE, KS], [SIDE.ke + CORNER, KS],
  ...arc(SIDE.ke + CORNER, KS + CORNER, CORNER, -90, -180), [SIDE.ke, SOUTH], [SIDE.kw, SOUTH], [SIDE.kw, KS + CORNER],
  ...arc(SIDE.kw - CORNER, KS + CORNER, CORNER, 0, -90), [-OUT, KS],
];
const WALK_N = [[-OUT, NB], [EDGE - 1.4, NB], ...raggedEdge(EDGE - 0.6, NB, KN, 0.5), [EDGE - 1.4, KN], [-OUT, KN]];
const WALK_SW = [
  [-OUT, KS], [SIDE.kw - CORNER, KS], ...arc(SIDE.kw - CORNER, KS + CORNER, CORNER, 270, 360), [SIDE.kw, SOUTH], [SIDE.west, SOUTH], [SIDE.west, SB], [-OUT, SB],
];
const WALK_SE = [
  [SIDE.ke + CORNER, KS], [EDGE - 0.6, KS], ...raggedEdge(EDGE - 0.2, KS, SB, 0.6), [SIDE.east, SB], [SIDE.east, SOUTH], [SIDE.ke, SOUTH], [SIDE.ke, KS + CORNER],
  ...arc(SIDE.ke + CORNER, KS + CORNER, CORNER, 180, 270),
];
const ALLEY_FLOOR = [[ALLEY.west, -OUT], [ALLEY.east, -OUT], [ALLEY.east, NB], [ALLEY.west, NB]];
const LANE_FLOOR = [[LANE.west, -OUT], [LANE.east, -OUT], [LANE.east, NB], [LANE.west, NB]];
const COURT = [[18.5, 32.5], [27.5, 32.5], [27.5, SOUTH], [18.5, SOUTH]];
const DEPOT_YARD = [[LANE.east, -OUT], [60 + OUT, -OUT], [60 + OUT, NB - 0.2], [LANE.east, NB - 0.2]];
const STREET_FLOORS = [ROAD, WALK_N, WALK_SW, WALK_SE, ALLEY_FLOOR, LANE_FLOOR, COURT];

/** Every building: its outline and how tall it stands. The shadows and the roofs both come from here. */
const BUILDINGS = {
  apt: { name: 'Жилой дом', poly: [[0, 0], [ALLEY.west, 0], [ALLEY.west, NB], [0, NB]], h: 12 },
  ware: { name: 'Склад', poly: [[ALLEY.east, 0], [37.5, 0], [37.5, NB], [ALLEY.east, NB]], h: 7.5 },
  canteen: { name: 'Столовая', poly: [[37.5, 0], [LANE.west, 0], [LANE.west, NB], [37.5, NB]], h: 6.5 },
  garage: { name: 'Мастерская', poly: [[0, SB], [14.5, SB], [14.5, 40], [0, 40]], h: 6 },
  hostel: {
    name: 'Гостиница',
    poly: [[14.5, SB], [SIDE.west, SB], [SIDE.west, 40], [27.5, 40], [27.5, 32.5], [18.5, 32.5], [18.5, 40], [14.5, 40]],
    h: 10,
  },
  shedA: { name: 'Навес приёмки', poly: [[49.6, 0.4], [55.8, 0.4], [55.8, 6.6], [49.6, 6.6]], h: 4 },
  shedB: { name: 'Сарай приёмки', poly: [[57.2, 0], [59.6, 0], [59.6, 5.4], [57.2, 5.4]], h: 3.6 },
};

/** Shipping containers of the village: centres in metres, tier 2 rests on the row below. */
const CONTAINERS = [
  { x: 45.9, y: 29.5, len: 6, rot: 0, color: '#6b3528', label: 'ТК-83' },
  { x: 52.3, y: 29.5, len: 6, rot: 0, color: '#2f4753', label: 'CD-5120' },
  { x: 45.9, y: 33.4, len: 6, rot: 0, color: '#75602c', label: 'CD-2271' },
  { x: 52.3, y: 33.4, len: 6, rot: 0, color: '#50555a', label: 'ГРУЗ 7' },
  { x: 45.4, y: 37.3, len: 6, rot: 0, color: '#2f5046', label: 'CD-2308' },
  { x: 51.6, y: 37.4, len: 6, rot: 1.2, color: '#5c3a26', label: 'CD-6644' },
  { x: 47.1, y: 29.5, len: 6, rot: 0, color: '#373f4b', label: 'ТК-15', tier: 2 },
  { x: 51.0, y: 33.4, len: 6, rot: 0, color: '#6b3528', label: 'ТК-118', tier: 2 },
];
const containerPoly = (c) => boxPoly(c.x, c.y, c.len, 2.44, c.rot);
const TIER_HEIGHT = 2.6;

/* ---- rooms: plan inside the buildings, 0.4 m walls, 0.3 m partitions --------------------------- */

const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const ROOMS = {
  shop: { name: 'Лавка «Продукты»', poly: R(0.4, 8.2, 7.2, NB - 0.4), floor: 'tiles', tone: '#5e6a60' },
  lobby: { name: 'Подъезд', poly: R(7.5, 4.0, 11.7, NB - 0.4), floor: 'tiles', tone: '#6a655c' },
  flatS: { name: 'Квартира 1', poly: R(12.0, 8.8, 19.1, NB - 0.4), floor: 'planks', tone: '#7a6a52' },
  flatN: { name: 'Квартира 2', poly: R(12.0, 4.2, 19.1, 8.4), floor: 'planks', tone: '#74644e' },
  hall: {
    name: 'Склад: зал',
    poly: [[ALLEY.east + 0.4, 0.4], [37.1, 0.4], [37.1, 2.7], [33.6, 2.7], [33.6, 7.7], [37.1, 7.7], [37.1, NB - 0.4], [ALLEY.east + 0.4, NB - 0.4]],
    floor: 'deck',
    tone: '#5a5a54',
  },
  office: { name: 'Склад: контора', poly: R(33.9, 3.0, 37.1, 7.4), floor: 'carpet', tone: '#4a4a40' },
  canteen: { name: 'Столовая: зал', poly: R(37.9, 7.2, LANE.west - 0.4, NB - 0.4), floor: 'tiles', tone: '#66584a' },
  kitchen: { name: 'Столовая: кухня', poly: R(37.9, 3.0, LANE.west - 0.4, 6.9), floor: 'tiles', tone: '#5a6460' },
  garage: { name: 'Мастерская', poly: R(0.4, SB + 0.4, 14.1, 39.6), floor: 'deck', tone: '#4e4e4a' },
  reception: { name: 'Гостиница: холл', poly: R(14.9, SB + 0.4, 20.7, 32.1), floor: 'carpet', tone: '#5a3a3a' },
  arch: { name: 'Арка', poly: R(21.1, SB - 0.2, 24.9, 32.8), floor: 'deck', tone: '#5a5852' },
  guest: { name: 'Гостиница: комната', poly: R(14.9, 34.0, 18.1, 38.9), floor: 'planks', tone: '#7a6a52' },
  laundry: { name: 'Гостиница: прачечная', poly: R(27.9, 33.4, 31.1, 38.4), floor: 'tiles', tone: '#5a6a68' },
};

/**
 * Doors from the street (and the courtyard) into the rooms. `x`, `y` on the wall's outer face, `facing` as in
 * `doorFrame`: 0 = what lies outside is south of the wall, 90 west, 180 north, 270 east.
 */
const DOORS = [
  { id: 'shop', x: 3.9, y: NB, facing: 0, width: 1.2, room: 'shop', lamp: NEON.green, stoop: true },
  { id: 'lobby', x: 9.6, y: NB, facing: 0, width: 1.4, room: 'lobby', lamp: '#ffb35c', stoop: true },
  { id: 'hall-roller', x: 29.6, y: NB, facing: 0, width: 3.6, room: 'hall', kind: 'hatch', lamp: '#ffc27a', roller: true },
  { id: 'hall-side', x: ALLEY.east, y: 9.2, facing: 90, width: 1.1, room: 'hall', lamp: '#ffb35c' },
  { id: 'canteen', x: 39.5, y: NB, facing: 0, width: 1.3, room: 'canteen', lamp: NEON.amber, stoop: true },
  { id: 'garage-roller', x: 5.4, y: SB, facing: 180, width: 4.2, room: 'garage', kind: 'hatch', lamp: NEON.cyan, roller: true },
  { id: 'garage-side', x: 11.6, y: SB, facing: 180, width: 1.1, room: 'garage', lamp: '#ffb35c' },
  { id: 'reception', x: 21.1, y: 30.3, facing: 270, width: 1.2, room: 'reception', lamp: NEON.pink },
  { id: 'guest', x: 18.5, y: 36.5, facing: 270, width: 1.0, room: 'guest', lamp: null },
  { id: 'laundry', x: 27.5, y: 35.9, facing: 90, width: 1.0, room: 'laundry', lamp: null },
];
/** Doors between rooms: only a gap in the partition. */
const INNER_DOORS = [
  { id: 'office', x: 33.6, y: 5.2, facing: 90, width: 1.0, rooms: ['hall', 'office'] },
  { id: 'flat-south', x: 11.7, y: 11.2, facing: 90, width: 1.0, rooms: ['lobby', 'flatS'] },
  { id: 'flat-north', x: 11.7, y: 6.0, facing: 90, width: 1.0, rooms: ['lobby', 'flatN'] },
  { id: 'kitchen', x: 43.6, y: 7.2, facing: 0, width: 1.0, rooms: ['canteen', 'kitchen'] },
];

const DOOR_LEAF = 0.26;
const DOOR_BACK = 0.5;
const DOOR_FRONT = 0.24;
const doorGeom = (d) => {
  const [back, front] = d.inner ? [0.34, 0.04] : [DOOR_BACK, DOOR_FRONT];
  const notch = city.doorway(d.x, d.y, d.facing, { width: d.width, back, front });
  const leaf = [-d.width / 2, d.width / 2].map((u) => city.toWorld(d.x, d.y, d.facing, [u, -DOOR_LEAF]));
  return { notch, leaf };
};

/* ------------------------------------------------------------------ *
 *  Small helpers                                                      *
 * ------------------------------------------------------------------ */

const sweep = (poly, hm) => sweptPaths(poly, shadowVec(hm)).map((d) => svgPath(d)).join('');

/** A fire in a barrel: the body is for the ground picture, the flames only at night. */
function fireBarrel(x, y) {
  const body = art.barrel(x, y, { color: '#4a3a2c', lid: false });
  art.fit('ground',
    circle(px(x), px(y), 15, { fill: '#ff7a2a', opacity: 0.9 }) + circle(px(x), px(y), 8, { fill: '#ffe08a' }) + circle(px(x), px(y), 62, { fill: '#ff7a2a', opacity: 0.28, filter: 'url(#b16)' }),
    circle(px(x), px(y), 14, { fill: '#17130f' }) + circle(px(x) - 3, px(y) + 2, 7, { fill: '#5a5148', opacity: 0.6 }));
  art.addLight(x, y, 4.2, '#ff8a3a', { strength: 0.8, tint: 0.36 });
  return body;
}

/* ------------------------------------------------------------------ *
 *  The ground                                                         *
 * ------------------------------------------------------------------ */

const SIDEWALK_TONES = ['#716c64', '#79746b', '#67625a', '#7d786e'];

function paintFloor() {
  const dirt = land.regolith(
    land.bank([[48.2, 29], [50.5, 31.6], [56, 32.3]], 1.1, { strength: 0.35 })
    + land.bank([[48.4, 17.2], [51, 14.6], [57, 14.4]], 1.0, { strength: 0.35 })
    + land.patch(px(54.5), px(22.4), px(6.6), '#2a1a12', 0.5, { squash: 0.8 }),
  );
  const road = city.asphalt(ROAD, {
    lanes: [[[-OUT, 19.0], [34, 19.0]], [[-OUT, 23.0], [34, 23.0]], [[41, 19.0], [EDGE, 19.0]], [[41, 23.0], [EDGE, 23.0]], [[37, 26], [37, 40]]],
    patches: 20,
    cracks: 20,
    potholes: [[44.2, 22.3, 0.5], [45.4, 18.4, 0.42], [43.1, 24.1, 0.34], [9.4, 18.1, 0.3], [28.7, 24.4, 0.36], [46.6, 20.8, 0.6]],
  });
  const walks = [WALK_N, WALK_SW, WALK_SE].map((p, i) => city.slabs(p, { size: 1.5, tones: SIDEWALK_TONES, cracks: 6, missing: i === 2 ? 0.08 : 0.025 })).join('');
  const alley = city.slabs(ALLEY_FLOOR, { size: 1.25, tones: ['#6a655b', '#726d63', '#5e5950'], cracks: 3, missing: 0.05 });
  const lane = city.slabs(LANE_FLOOR, { size: 1.5, tones: ['#6e5f50', '#76675a', '#625448'], cracks: 3, missing: 0.22, joint: '#3a2c20' });
  const court = city.slabs(COURT, { size: 1.1, tones: ['#716a5f', '#797267', '#665f56'], cracks: 3, missing: 0.04, bond: false });
  const yard = city.slabs(DEPOT_YARD, { size: 1.5, tones: ['#6e5f50', '#6a5a4c', '#76675a'], cracks: 5, missing: 0.18, joint: '#3a2c20' });
  // no road paint: nobody here repaints it, nobody enforces it

  const kerbs = city.kerb([[-OUT, KN], [EDGE - 0.4, KN]])
    + city.kerb([[-OUT, KS], [SIDE.kw - CORNER, KS], ...arc(SIDE.kw - CORNER, KS + CORNER, CORNER, 270, 360), [SIDE.kw, SOUTH]])
    + city.kerb([[SIDE.ke, SOUTH], [SIDE.ke, KS + CORNER], ...arc(SIDE.ke + CORNER, KS + CORNER, CORNER, 180, 270), [EDGE - 0.4, KS]]);

  const iron = [[7.6, 20.0], [17.2, 22.6], [29.5, 19.4], [43.0, 20.4]].map(([x, y]) => city.manhole(x, y)).join('')
    + [[3.5, KN + 0.14], [15.5, KN + 0.14], [27.5, KN + 0.14], [41, KN + 0.14], [8.5, KS - 0.14], [20, KS - 0.14], [30.5, KS - 0.14]]
      .map(([x, y]) => city.drain(x, y, 0.9, 0)).join('')
    + city.drain(21.5, 7, 1.4, 90) + city.manhole(21.5, 12.6, 0.3);

  const tracks = land.tyreTracks([[EDGE - 1, 21.6], [49.2, 19.4], [52.5, 15.6], [58, 14.8]], { gauge: 1.9, w: 20, opacity: 0.38 })
    + land.tyreTracks([[EDGE - 1, 22.6], [49.6, 25.6], [53, 28.1], [60, 30]], { gauge: 1.9, w: 20, opacity: 0.36 });

  return g(dirt + tracks + road + lane + yard + walks + alley + court + kerbs + iron, { filter: 'url(#groundWeather)' });
}

/** What no street looks like bare: things fall off roofs and out of windows. */
function paintLitter() {
  return art.litter([ALLEY_FLOOR, WALK_N, WALK_SW, WALK_SE, LANE_FLOOR, COURT], 430) + art.litter([DEPOT_YARD], 110);
}

const PUDDLES = [
  [21.9, 4.4, 0.7, 0.55, 20], [20.6, 11.0, 0.6, 0.5, 70], [5.0, 26.9, 0.8, 0.45, 10], [22.6, 38.2, 0.9, 0.55, 15],
  [14.3, 22.9, 1.1, 0.5, 8], [47.6, 24.0, 0.8, 0.6, 30], [33.1, 31.0, 0.7, 0.45, 80], [58.0, 28.8, 0.9, 0.5, 5],
].map(([x, y, r, squash, rot]) => art.puddle(x, y, r, { squash, rot }));

/* ------------------------------------------------------------------ *
 *  What is fixed to the ground: lamps, poles, monument, fences, heap    *
 * ------------------------------------------------------------------ */

const LAMPS = [
  [5, 15.9, [5.3, 17.9]], [15, 15.9, [15.2, 17.9]], [26.2, 15.9, [26.0, 17.9]], [41.5, 15.9, [41.3, 17.9]],
  [10, 26.1, [10.2, 24.0]], [18, 26.1, [18.2, 24.0]], [29.5, 26.1, [29.3, 24.0]],
  [32.7, 36.5, [34.9, 36.5]], [41.2, 32.5, [39.1, 32.5]],
];

function paintFixed() {
  let [ground, shadow, over] = ['', '', ''];
  const add = (o) => {
    ground += o.ground ?? '';
    shadow += o.shadow ?? '';
    over += o.over ?? '';
  };
  for (const [x, y, to] of LAMPS) add(city.lampPost(x, y, to, { reach: 7.5, strength: 0.9 }));
  const poles = [city.pole(17.6, 15.35, { rot: 90 }), city.pole(18.2, 26.65, { rot: 90 }), city.pole(32.2, 15.35, { rot: 90 }), city.pole(32.8, 26.65, { rot: 90 })];
  poles.forEach(add);
  for (const k of [-0.3, 0.3]) {
    art.cable([17.6 + k, 15.35], [18.2 + k, 26.65], { sag: 0.5, height: 6.5, w: 3 });
    art.cable([32.2 + k, 15.35], [32.8 + k, 26.65], { sag: 0.45, height: 6.5, w: 3 });
  }
  art.cable([17.6, 15.35], [32.2, 15.35], { sag: 0.5, height: 6.5, w: 3.2 });
  art.cable([32.2, 15.35], [36.4, 13.0], { sag: 0.25, height: 6, w: 3 });
  art.cable([18.2, 26.65], [18.4, 28.4], { sag: 0.1, height: 5, w: 2.6 });
  art.cable([17.6, 15.35], [17.0, 13.6], { sag: 0.1, height: 5, w: 2.6 });

  // the courtyard: a rain tank on a concrete foot, standpipe at its side, a bench by the wall
  ground += circle(px(23.0), px(36.6), 112, { fill: '#5a544a', stroke: '#14100c', 'stroke-width': 5 })
    + art.tank(23.0, 36.6, 0.9)
    + city.drain(23.0, 38.2, 0.9, 0);
  ground += city.bench(21.0, 33.3, 0, 1.6);

  // bus stop and benches on the pavement
  const shelter = city.shelter(29.6, 15.4, 3.0, 1.3, { label: 'МАРШРУТ 7' });
  add({ ground: shelter.ground, shadow: shelter.shadow, over: shelter.over });
  ground += city.bench(12.5, 15.35, 0, 1.6) + city.bench(24.0, 27.35, 0, 1.6);

  // fences: the depot, the village
  const gateFence = art.scrapFence([LANE.east, -OUT], [LANE.east, NB - 0.2], { gap: [9.0, 12.2] });
  const frontFence = art.scrapFence([LANE.east, NB - 0.2], [60 + OUT, NB - 0.2], { gap: [3.0, 7.4] });
  const villageFence = city.chainFence([55.9, 27.9], [60 + OUT, 27.9]);
  shadow += g(gateFence.shadow + frontFence.shadow + villageFence.shadow, { opacity: 0.5 });
  ground += gateFence.body + frontFence.body + villageFence.body;

  // depot: weighbridge at the gate, crane rails, heaps sorted by what they are
  ground += weighbridge(53.7, 15.2, 4.4, 2.4);
  ground += gantryRails();
  ground += art.junkPile(50.9, 9.9, 1.4, { mix: { scrap: 5, rebar: 3, box: 0.4 } })
    + art.junkPile(56.5, 9.4, 1.1, { mix: { scrap: 3, rebar: 5, tire: 0.3 } })
    + art.junkPile(59.5, 10.8, 1.1, { mix: { tire: 6, scrap: 1 } })
    + art.junkPile(50.8, 12.5, 0.8, { mix: { box: 4, bag: 3, scrap: 1 } });
  ground += fireBarrel(57.6, 15.5) + fireBarrel(44.7, 31.45);
  for (const [x, y] of [[49.3, 31.45], [53.6, 35.4], [55.4, 31.5]]) art.bulb(x, y, '#ffc27a', { reach: 4, strength: 0.7 });

  // the dump itself
  ground += dump();
  return { ground, shadow, over };
}

/** A truck scale: a tread plate with hazard edges, in the gate of the depot. */
function weighbridge(cx, cy, w, h) {
  const [pw, ph] = [px(w), px(h)];
  return place(px(cx), px(cy), 0, rect(-pw / 2 + 8, -ph / 2 + 10, pw, ph, { fill: '#000', opacity: 0.4 })
    + rect(-pw / 2 - 5, -ph / 2 - 5, pw + 10, ph + 10, { fill: '#17171a', stroke: '#0b0b0c', 'stroke-width': 3 })
    + rect(-pw / 2, -ph / 2, pw, ph, { fill: 'url(#tread)' })
    + rect(-pw / 2, -ph / 2, 16, ph, { fill: 'url(#hazard)', opacity: 0.7, filter: 'url(#wearLight)' })
    + rect(pw / 2 - 16, -ph / 2, 16, ph, { fill: 'url(#hazard)', opacity: 0.7, filter: 'url(#wearLight)' })
    + rect(pw * 0.08, ph / 2 + 10, 44, 24, { fill: '#2a2e30', stroke: '#0b0b0c', 'stroke-width': 3 })
    + rect(pw * 0.08 + 6, ph / 2 + 15, 32, 10, { fill: '#2f6a48' }));
}

/** Rails of a gantry crane across the depot yard, laid on the ground. */
function gantryRails() {
  let s = '';
  for (const y of [7.6, 12.5]) {
    s += line(px(LANE.east + 0.4), px(y), px(60 + OUT), px(y), { stroke: '#0b0b0c', 'stroke-width': 11 })
      + line(px(LANE.east + 0.4), px(y), px(60 + OUT), px(y), { stroke: '#7a6048', 'stroke-width': 5 })
      + line(px(LANE.east + 0.4), px(y), px(60 + OUT), px(y), { stroke: '#1a1410', 'stroke-width': 11, 'stroke-dasharray': '3 48', opacity: 0.6 });
  }
  return s;
}

/** The overhead part of the crane: a bridge beam over the rails with a trolley, its cable hanging. */
function gantryBridge() {
  const [x, y0, y1] = [58.4, 6.9, 13.2];
  const [dx, dy] = shadowVec(4.2);
  let s = rect(px(x - 0.3), px(y0), px(0.6), px(y1 - y0), { fill: '#b8602a', stroke: '#0b0b0c', 'stroke-width': 4 });
  for (let y = y0 + 0.3; y < y1 - 0.2; y += 0.45) s += line(px(x - 0.3), px(y), px(x + 0.3), px(y + 0.22), { stroke: '#0b0b0c', 'stroke-width': 2, opacity: 0.55 });
  s += rect(px(x - 0.7), px(y0 - 0.14), px(1.4), px(0.5), { fill: '#33383a', stroke: '#0b0b0c', 'stroke-width': 3 })
    + rect(px(x - 0.7), px(y1 - 0.36), px(1.4), px(0.5), { fill: '#33383a', stroke: '#0b0b0c', 'stroke-width': 3 })
    + rect(px(x - 0.42), px(9.2), px(0.84), px(0.8), { fill: '#d0a02a', stroke: '#0b0b0c', 'stroke-width': 3 })
    + circle(px(x), px(9.6), 10, { fill: '#2a2e30', stroke: '#0b0b0c', 'stroke-width': 2.4 });
  const shadow = g(svgPath(polyPath(boxPoly(x + dx, 10.05 + dy, 0.6, y1 - y0, 0)), { fill: '#000', opacity: 0.4 }), { filter: 'url(#b4)' });
  return { shadow, body: s };
}

/** The heap, and what the dump keeps around it: a dead crawler, a half-buried colony module, tyres. */
function dump() {
  let s = '';
  const [hx, hy, hr, hsq, hrot] = [54.3, 22.6, 5.6, 0.8, -12];
  s += svgPath(blobPath(px(hx + 0.9), px(hy + 1.2), px(hr * 1.1), makeRng(3), { points: 11, wobble: 0.16, squash: hsq, rot: hrot * DEG }), { fill: '#000', opacity: 0.25, filter: 'url(#b16)' });
  s += art.junkPile(hx, hy, hr, { mix: { bag: 6, scrap: 4, box: 2, rebar: 1.2, tire: 0.6 }, squash: hsq, rot: hrot });
  for (const [x, y, r] of [[50.2, 27.2, 1.9], [58.6, 18.2, 1.7], [59.2, 29.6, 1.5]]) {
    s += svgPath(blobPath(px(x + 0.3), px(y + 0.4), px(r * 1.1), makeRng(5), { points: 9, wobble: 0.2 }), { fill: '#000', opacity: 0.35, filter: 'url(#b8)' });
    s += art.junkPile(x, y, r);
  }
  const habShadow = g(sweptPaths(boxPoly(58.2, 35.2, 9.6, 3.7, 84), shadowVec(3.7)).map((d) => svgPath(d)).join(''), { fill: '#000', opacity: 0.46, filter: 'url(#b8)' });
  s += habShadow;
  s += art.habModule({ x: 58.2, y: 35.2, len: 9.6, dia: 3.7, rot: 84, paint: '#8e969a', stripe: '#7a2c28', label: 'СЕЛЕН-4', hatches: 2, ribStep: 1.5 });
  s += art.junkPile(56.6, 30.6, 1.3, { mix: { bag: 4, scrap: 4, rebar: 1 } });
  s += svgPath(blobPath(px(58.4), px(18.6), px(2.0), makeRng(7), { squash: 0.6 }), { fill: '#000', opacity: 0.3, filter: 'url(#b8)' }) + art.crawlerWreck(57.6, 17.6, -24);
  for (const [x, y] of [[56.2, 29.8], [57.4, 30.4], [55.8, 31.0]]) s += art.tireShape(px(x), px(y), rng2.range(26, 32));
  return s;
}
const rng2 = makeRng(23);

/* ------------------------------------------------------------------ *
 *  Buildings: roofs                                                   *
 * ------------------------------------------------------------------ */

function paintRoofSurfaces() {
  const b = BUILDINGS;
  return city.roofSlab(b.apt.poly, { tones: ['#7d7a72', '#85817a', '#76736c', '#8a867d'], patches: 5, stains: 7 })
    + city.roofSawtooth(b.ware.poly, { pitch: 3.4, glass: 0.9, broken: 2 }).svg
    + city.roofTar(b.canteen.poly, { tone: '#3f3d3b', strip: 1, dir: 'x' })
    + city.roofTar(b.garage.poly, { tone: '#3a3b3c', strip: 1.1, dir: 'y' })
    + city.roofSlab(b.hostel.poly, { tones: ['#8a8070', '#948a7a', '#7e7466', '#9a8f7e'], panel: [2.6, 2], patches: 4, stains: 6 })
    + ['shedA', 'shedB'].map((key) => {
      const [x0, y0, x1, y1] = bboxOf(b[key].poly);
      return art.roofBlock({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, style: 'corrugated' });
    }).join('');
}

function paintParapets() {
  const b = BUILDINGS;
  return city.parapet(b.apt.poly, { w: 0.4, tone: '#8c877d', band: '#3e646c' })
    + city.parapet(b.ware.poly, { w: 0.38, tone: '#7c776e', band: '#7a2c28' })
    + city.parapet(b.canteen.poly, { w: 0.38, tone: '#85807a', band: '#b8932a' })
    + city.parapet(b.garage.poly, { w: 0.4, tone: '#7c7870', band: '#2b5f73' })
    + city.parapet(b.hostel.poly, { w: 0.4, tone: '#96897a', band: '#6e2840' })
    + city.parapet(b.shedA.poly, { w: 0.14, tone: '#4a4c4a' })
    + city.parapet(b.shedB.poly, { w: 0.14, tone: '#4a4c4a' });
}

/** Gear on the roofs, building by building. Shadows go to `city`, bodies come back in one string. */
function paintRoofGear() {
  let s = '';
  // ---- tenement
  s += city.bulkhead(9.6, 5.2, 3.4, 2.8, { rot: 0, height: 2.8 });
  s += city.bulkhead(15.6, 3.7, 2.2, 2.2, { rot: 90, height: 2.6 });
  s += city.waterTank(4.2, 3.2, 1.1);
  s += city.waterTank(7.2, 2.2, 0.85);
  s += [11.7, 13.4, 15.1, 17.7].map((x, i) => art.acUnit(x, 1.3, i % 2 ? 180 : 0)).join('');
  s += city.solarArray(14.8, 9.2, 4, 2, { rot: -3 });
  s += city.skylight(13.0, 6.5, 1.3, 1.0, { state: 'whole' });
  s += city.skylight(5.6, 6.6, 1.5, 1.0, { state: 'boarded' });
  s += city.stack(11.9, 10.2, 0.28);
  s += city.stack(9.0, 9.4, 0.22, { height: 2.4 });
  s += city.tyreGarden(4.6, 11.5, 6, 1.4);
  s += city.roofShack(1.9, 6.1, 2.6, 2.0, { rot: 3, tarp: '#8f4c25' });
  s += art.dish(3.4, 9.4, 0.6) + art.dish(17.5, 12.5, 0.52) + art.mast(1.6, 12.2, 2.6) + art.mast(18.5, 7.4, 1.8);
  s += art.hatchShape(px(6.5), px(10.4), 26);
  // ---- warehouse
  s += city.extractor(27.4, 7.7, 1.1);
  s += city.extractor(32.6, 4.4, 1.0);
  s += city.extractor(35.2, 11.2, 1.1, { rot: 8 });
  s += city.stack(25.3, 1.0, 0.3);
  s += art.dish(36.0, 0.9, 0.5);
  // ---- canteen
  s += city.stack(41.0, 9.6, 0.42, { height: 4.2, tone: '#4a4e4c' });
  s += city.extractor(41.6, 4.8, 1.5, { height: 1.5 });
  s += art.acUnit(43.9, 4.4, 0) + art.acUnit(44.2, 6.2, 90);
  s += city.waterTank(38.9, 5.0, 0.6, { height: 2.6 });
  s += city.skylight(43.4, 10.4, 1.5, 1.1, { state: 'broken' });
  s += art.vent(39.2, 10.6, 0.3);
  // ---- garage
  s += [3.0, 7.4, 11.2].map((x, i) => city.skylight(x, 34.4, 2.4, 1.5, { state: ['whole', 'broken', 'whole'][i] })).join('');
  s += city.stack(1.6, 38.2, 0.34);
  s += city.extractor(7.4, 38.6, 1.3, { height: 1.4 });
  s += city.waterTank(12.2, 38.4, 0.8, { height: 2.2 });
  s += art.tireShape(px(2.4), px(31.6), 30) + art.tireShape(px(2.8), px(32.0), 30);
  // ---- hostel
  s += city.bulkhead(16.6, 33.6, 2.2, 2.4, { rot: 270, height: 2.8 });
  s += city.bulkhead(29.4, 38.2, 2.2, 2.4, { rot: 90, height: 2.8 });
  s += city.waterTank(29.4, 30.4, 1.0);
  s += city.waterTank(26.4, 29.8, 0.8, { height: 3 });
  s += [0, 1, 2].map((i) => art.acUnit(15.6, 36.8 + i * 1.1, 270)).join('');
  s += city.solarArray(29.5, 34.6, 2, 2, { rot: 90, pw: 1, ph: 1.5 });
  s += city.skylight(22.9, 30.2, 1.8, 1.3, { state: 'whole' });
  s += art.dish(19.4, 30.0, 0.5) + art.mast(17.4, 31.1, 1.8);
  // ---- sheds of the depot
  s += city.stack(53.6, 2.8, 0.34) + city.extractor(51.2, 4.2, 1.0);
  // lines of washing over the courtyard and the tenement
  art.laundry([18.7, 35.2], [27.3, 35.6], { count: 6 });
  art.laundry([18.7, 37.6], [27.3, 37.8], { count: 5 });
  art.laundry([2.6, 12.4], [8.6, 12.2], { count: 5 });
  return s;
}

/** A name across a roof, centred and never wider than the roof: the letters shrink to fit. */
function roofTextFitted(text, poly, h, options) {
  const [x0, y0, x1, y1] = bboxOf(poly);
  const perMetre = textPath(text, 0, 0, 1).width;
  const size = Math.min(h, ((x1 - x0) * 0.8) / perMetre);
  return city.roofText(text, (x0 + x1) / 2 - (perMetre * size) / 2, (y0 + y1) / 2 - size / 2, size, options);
}

/** Painted things on roofs: numbers, names, the neon that is lit at night. */
function paintRoofSigns() {
  let s = '';
  s += city.roofText('14', 1.7, 2.8, 2.6, { w: 22, opacity: 0.42, color: '#d6cfb8' });
  s += city.roofText('СКЛАД 3', 25.2, 10.55, 1.0, { w: 14, opacity: 0.55 });
  art.neonText('СТОЛОВАЯ', 38.15, 12.5, 0.8, NEON.amber);
  art.neonText('АВТОРЕМОНТ', 2.2, 29.0, 1.0, NEON.cyan);
  art.neonText('ГОСТИНИЦА', 15.2, 29.4, 0.78, NEON.pink);
  s += roofTextFitted('МЕТАЛЛОЛОМ', BUILDINGS.shedA.poly, 0.9, { w: 8, opacity: 0.5, color: '#e0d6b0' });
  return s;
}

/** The village of containers: shadows on the ground and on the row below, bodies, planks, signs. */
function paintContainers() {
  const ground = CONTAINERS.filter((c) => !c.tier);
  const upper = CONTAINERS.filter((c) => c.tier);
  const onGround = g(ground.map((c) => sweep(containerPoly(c), TIER_HEIGHT)).join('') + upper.map((c) => sweep(containerPoly(c), TIER_HEIGHT * 2)).join(''), { fill: '#000', opacity: 0.5, filter: 'url(#shadowBlur)' });
  const clip = city.clipOf(...ground.map(containerPoly));
  const onLower = g(g(upper.map((c) => sweep(containerPoly(c), TIER_HEIGHT)).join(''), { fill: '#000', opacity: 0.5, filter: 'url(#b4)' }), { 'clip-path': clip });
  const body = (list) => list.map((c) => art.container({ x: c.x, y: c.y, len: c.len, rot: c.rot, color: c.color, label: c.label })).join('');
  let s = g(body(ground), { filter: 'url(#roofWeather)' }) + onLower + g(body(upper), { filter: 'url(#roofWeather)' });
  // tier two: lashed to the one below, planks and a ladder to the street
  s += art.catwalk([49.6, 30.9], [49.6, 32.2], { w: 0.7, height: 2.6 });
  s += city.ladder([44.0, 31.0], [44.0, 28.3], { w: 0.44 });
  s += art.barrelDown(53.8, 29.2, 14) + art.barrel(54.4, 30.3, { lid: true }) + art.vent(46.5, 33.6, 0.26) + art.mast(47.6, 37.0, 2.2) + art.dish(43.8, 33.0, 0.5);
  s += city.tyreGarden(44.4, 37.4, 4, 0.9);
  art.neonText('ЛОМБАРД', 44.0, 28.7, 0.52, NEON.green);
  art.neonText('КОЙКИ', 43.4, 36.6, 0.5, NEON.amber);
  art.cable([42.6, 27.5], [43.4, 28.9], { sag: 0.1, height: 4, w: 2.6 });
  art.laundry([48.4, 31.4], [52.6, 31.6], { count: 4 });
  return { ground: onGround, body: s, lower: onLower };
}

/** Shadow of the depot's crane bridge and the hostel's tanks fall on the roofs themselves: only what the plan marks. */

/* ------------------------------------------------------------------ *
 *  Over the street                                                    *
 * ------------------------------------------------------------------ */

function paintOverStreet() {
  const awnings = [
    city.awning([0.5, NB], [7.0, NB], 1.1, { colors: ['#3f6a52', '#d2cab4'], height: 2.7 }),
    city.awning([41.2, NB], [45.2, NB], 1.2, { colors: ['#a8742a', '#d8cfb8'], height: 2.7 }),
    city.awning([2.8, SB], [0.4, SB], 1.0, { colors: ['#2b5f73', '#cfc7b4'], height: 2.7 }),
  ];
  const blades = [
    city.signBoard(6.9, NB, 0, { text: 'ПРОДУКТЫ', color: NEON.green, h: 0.4 }),
    city.signBoard(44.6, NB, 0, { text: 'ЕДА', color: NEON.amber, h: 0.4 }),
    city.signBoard(14.6, 30.0, 180, { text: 'ВЕЗДЕХОД', color: NEON.cyan, h: 0.36 }),
  ];
  const crane = gantryBridge();
  return {
    shadow: awnings.map((a) => a.shadow).join('') + crane.shadow,
    body: awnings.map((a) => a.body).join('') + blades.join('') + crane.body,
  };
}

/* ------------------------------------------------------------------ *
 *  Doors                                                              *
 * ------------------------------------------------------------------ */

function paintDoors() {
  const notches = DOORS.map((d) => doorGeom(d).notch);
  let [frames, floors, stoops, leaves] = ['', '', '', ''];
  for (const d of DOORS) {
    const geom = doorGeom(d);
    floors += svgPath(polyPath(geom.notch), { fill: '#6a655d', stroke: '#14120f', 'stroke-width': 3 });
    if (d.stoop) stoops += city.stoop(...city.toWorld(d.x, d.y, d.facing, [0, DOOR_FRONT]), d.facing, { width: d.width + 0.7, depth: 0.55, steps: 2 });
    frames += art.doorFrame(d.x, d.y, d.facing, { width: d.width, depth: DOOR_BACK - 0.1, front: DOOR_FRONT, kind: d.kind ?? 'steel', lamp: d.lamp });
    leaves += d.roller ? city.rollerLeaf(geom.leaf[0], geom.leaf[1]) : art.doorLeaf(geom.leaf[0], geom.leaf[1], { color: d.room === 'hall' ? '#5a6a60' : '#5d6264', hazard: d.kind === 'hatch' });
  }
  return { notches, frames, floors, stoops, leaves };
}

/* ------------------------------------------------------------------ *
 *  Inside                                                             *
 * ------------------------------------------------------------------ */

function paintInteriors() {
  const doorPolys = {};
  const addPoly = (room, poly) => (doorPolys[room] ??= []).push(poly);
  for (const d of DOORS) addPoly(d.room, doorGeom(d).notch);
  const inner = INNER_DOORS.map((d) => ({ ...d, notch: doorGeom({ ...d, inner: true }).notch }));
  for (const d of inner) for (const room of d.rooms) addPoly(room, d.notch);

  const floor = (key) => art.roomFloor(ROOMS[key].poly, ROOMS[key].floor, ROOMS[key].tone, { also: doorPolys[key] ?? [] });
  const walls = Object.values(ROOMS).map((r) => art.roomWall(r.poly)).join('');
  const lamps = [];
  const lamp = (x, y, r, color = '#fff0c8', strength = 0.78, tint = 0.24) => lamps.push({ x, y, r, color, strength, tint });
  const loose = [];
  const put = (svg) => loose.push(svg);
  let body = '';
  let lit = '';

  // ---- shop
  body += floor('shop');
  body += art.shelf([0.4, 8.6], [6.9, 8.6], { depth: 0.34, goods: ['#8a6a2c', '#3f5f66', '#7a2c28', '#5e6463'] });
  body += art.shelf([0.38, 9.2], [0.38, 12.3], { depth: 0.3, goods: ['#6a7a50', '#8a6a2c', '#5e6463'] });
  body += art.counter([3.0, 10.7], [6.8, 10.7], 0.6, { top: '#6a5a44', edge: '#33261a' });
  body += city.appliance(6.45, 9.15, 1.0, 0.85, { detail: 'fridge' }) + city.appliance(5.35, 9.1, 0.8, 0.8, { detail: 'cabinet', tone: '#8a8d88' });
  body += rect(px(5.9), px(10.5), 36, 24, { fill: '#2a2e30', stroke: '#0b0b0c', 'stroke-width': 2 }) + rect(px(5.9) + 4, px(10.5) + 4, 28, 9, { fill: '#2f6a48' });
  lamp(3.4, 10.9, 3.4, '#d6ffd0');
  put(art.crate(1.3, 12.5, 8, { s: 0.7, kind: 'wood' })); put(art.crate(2.05, 12.7, -6, { s: 0.55, kind: 'supply' }));
  put(art.sack(6.2, 12.6, 20)); put(art.barrel(0.8, 10.1, { color: '#5a5f63' })); put(art.stool(4.2, 9.8, { seat: '#4a5248' }));

  // ---- lobby
  body += floor('lobby');
  body += city.stairsRun(7.7, 4.2, 10.7, 7.0, 'n');
  body += city.mailboxes([7.7, 12.9], [7.7, 8.6]);
  body += city.appliance(11.28, 8.3, 0.7, 1.2, { tone: '#5a5f62', detail: 'cabinet' });
  body += art.vendingMachine(11.3, 9.7, 90, '#7dffe0');
  art.lights.pop(); // its own light is for open streets: indoors it would shine through the roof
  lamp(10.6, 9.7, 2.0, '#7dffe0', 0.7, 0.26);
  body += art.rug(9.6, 10.6, 0, { w: 1.9, h: 1.0, color: '#3a3a30' });
  lamp(9.6, 9.0, 3.2, '#ffe6b0'); lamp(9.6, 5.6, 2.2, '#ffe6b0', 0.6);
  put(art.stool(8.6, 12.7, { seat: '#7a2c28' })); put(art.barrel(8.4, 7.4, { color: '#5a5f63', lid: false }));

  // ---- two flats off the lobby
  body += floor('flatS');
  body += art.shelf([13.6, 9.0], [18.8, 9.0], { depth: 0.28, goods: ['#8a6a2c', '#5e6463', '#3f5f66', '#7a2c28'] });
  body += art.bed(13.0, 10.2, 90, { frame: '#8c8672', blanket: '#5f4a40' });
  body += art.rug(15.6, 11.2, 0, { w: 2.2, h: 1.5, color: '#3a3a30' });
  body += art.stove(18.2, 13.1, 0).body + art.counter([16.4, 13.3], [17.3, 13.3], 0.5, { top: '#a0a49e', edge: '#33261a' });
  lamp(15.6, 11.2, 3.6, '#ffd6a0', 0.74);
  put(art.table(15.6, 11.2, 0.42)); put(art.chair(15.6, 12.0, 180)); put(art.chair(15.6, 10.4, 0)); put(art.crate(18.6, 9.7, 12, { s: 0.6, kind: 'wood' })); put(art.barrel(13.0, 13.1, { color: '#35525a', lid: false }));

  body += floor('flatN');
  body += art.sofa(15.8, 4.65, 0, { len: 1.6, color: '#3a5a58' });
  body += art.bed(13.0, 6.9, 90, { frame: '#8c8672', blanket: '#4a5648' });
  body += art.rug(15.6, 6.4, 0, { w: 2.0, h: 1.4, color: '#4a2436' });
  body += art.shelf([18.95, 4.7], [18.95, 7.8], { depth: 0.26, goods: ['#8a6a2c', '#7a2c28', '#5e6463'] });
  lamp(15.6, 6.2, 3.2, '#ffe0b0', 0.7);
  put(art.table(15.8, 6.5, 0.36)); put(art.stool(16.7, 6.7, { seat: '#7a2c28' })); put(art.crate(13.4, 4.7, -8, { s: 0.55, kind: 'supply' }));

  // ---- warehouse hall and its office
  body += floor('hall');
  let racks = city.rack(24.4, -OUT, 25.3, 11.7, { along: 'y' }) + city.rack(25.7, -OUT, 26.6, 11.7, { along: 'y' });
  racks += city.rack(31.9, 8.6, 32.9, 13.2, { along: 'y' }) + city.rack(31.9, -OUT, 32.9, 2.1, { along: 'y' });
  body += racks;
  body += g(line(px(27.3), px(1.0), px(27.3), px(12.9), { stroke: '#d8b030', 'stroke-width': 7, opacity: 0.7, 'stroke-dasharray': '48 28' })
    + line(px(31.3), px(2.4), px(31.3), px(12.9), { stroke: '#d8b030', 'stroke-width': 7, opacity: 0.7, 'stroke-dasharray': '48 28' })
    + rect(px(27.6), px(10.2), px(3.4), px(3.2), { fill: 'none', stroke: '#d8d2c0', 'stroke-width': 6, opacity: 0.35, 'stroke-dasharray': '30 24' }), { filter: 'url(#wearLight)' });
  body += svgPath(blobPath(px(29.0), px(6.2), 46, makeRng(2), { squash: 0.6 }), { fill: '#161410', opacity: 0.5, filter: 'url(#b8)' });
  lamp(35.4, 0.8, 2.6, '#d6e4ff', 0.7, 0.18); lamp(29.4, 9.6, 4.6, '#d6e4ff', 0.84, 0.18); lamp(29.4, 3.2, 4.2, '#d6e4ff', 0.8, 0.18); lamp(24.9, 12.5, 2.0, '#ffe0a0', 0.6);
  put(art.crate(28.4, 6.0, 4, { s: 0.9, kind: 'wood' })); put(art.crate(29.4, 5.9, -4, { s: 0.9, kind: 'wood' })); put(art.crate(28.9, 5.0, 2, { s: 0.8, kind: 'supply' }));
  put(art.barrel(31.3, 12.4, { color: '#7a6a2a' })); put(art.barrel(31.6, 11.5, { color: '#35525a' })); put(art.weldCart(26.9, 13.0, 90));

  body += floor('office');
  body += art.counter([34.2, 6.7], [36.8, 6.7], 0.7, { top: '#6a5a44', edge: '#33261a' });
  body += city.appliance(34.35, 3.6, 0.6, 0.8, { detail: 'cabinet', tone: '#7d8480' }) + city.appliance(34.35, 4.45, 0.6, 0.8, { detail: 'cabinet', tone: '#7d8480' });
  body += art.shelf([36.95, 3.3], [36.95, 6.3], { depth: 0.26, goods: ['#8a6a2c', '#5e6463', '#3f5f66'] });
  body += art.rug(35.5, 5.2, 0, { w: 1.4, h: 1.0, color: '#3a3a30' });
  lamp(35.5, 5.2, 2.1, '#ffd8a0', 0.7);
  put(art.chair(35.5, 5.9, 180, { seat: '#3c2e20' }));

  // ---- canteen
  body += floor('canteen');
  body += art.counter([38.4, 8.0], [42.2, 8.0], 0.6, { top: '#6a4e34', edge: '#33261a' });
  const jukebox = art.jukebox(44.7, 9.5, 90);
  body += jukebox.body;
  lit += jukebox.lit;
  body += art.rug(41.3, 11.4, 0, { w: 3.6, h: 1.8, color: '#4a2436' });
  lamp(41.0, 10.2, 3.8, '#ffc27a'); lamp(44.3, 9.4, 1.8, '#ff5aa8', 0.7, 0.34);
  [[39.5, 11.4], [42.3, 11.2], [43.9, 12.6]].forEach(([x, y]) => put(art.table(x, y, 0.45)));
  [[38.8, 8.8], [39.7, 8.8], [40.6, 8.8], [41.5, 8.8]].forEach(([x, y]) => put(art.stool(x, y, { seat: '#7a2c28' })));
  put(art.chair(39.0, 11.4, 90)); put(art.chair(40.0, 11.4, 270)); put(art.chair(42.3, 10.5, 0)); put(art.chair(42.3, 12.0, 180));

  body += floor('kitchen');
  const stove = art.stove(41.2, 3.75, 0);
  body += stove.body;
  lit += stove.lit;
  body += art.counter([38.2, 3.45], [40.2, 3.45], 0.6, { top: '#a0a49e', edge: '#33261a' }) + art.counter([42.4, 3.45], [44.7, 3.45], 0.6, { top: '#a0a49e', edge: '#33261a' });
  body += art.basin(38.5, 6.3, 0) + art.shelf([44.85, 4.2], [44.85, 6.5], { depth: 0.26, goods: ['#8a6a2c', '#7a2c28', '#5e6463'] });
  lamp(41.5, 4.8, 2.8, '#ffe0b0');
  put(art.barrel(44.3, 6.3, { color: '#35525a' })); put(art.crate(39.6, 5.8, 6, { s: 0.6, kind: 'wood' })); put(art.table(42.0, 5.9, 0.4));

  // ---- garage
  body += floor('garage');
  body += svgPath(blobPath(px(5.5), px(31.2), 70, makeRng(4), { squash: 0.8 }), { fill: '#120f0b', opacity: 0.45, filter: 'url(#b8)' });
  body += svgPath(blobPath(px(10.2), px(37.2), 50, makeRng(6), { squash: 0.7 }), { fill: '#120f0b', opacity: 0.4, filter: 'url(#b8)' });
  body += city.inspectionPit(4.2, 31.6, 6.8, 36.2);
  body += art.shelf([0.4, 28.95], [3.0, 28.95], { depth: 0.3, goods: ['#8a6a2c', '#5e6463', '#3f5f66', '#7a2c28'] }) + art.shelf([7.9, 28.95], [10.9, 28.95], { depth: 0.3, goods: ['#8a6a2c', '#5e6463', '#7a2c28'] });
  body += art.workbench(1.1, 36.8, 90, 3.2) + art.workbench(1.1, 33.2, 90, 2.2);
  body += art.engineBlock(2.3, 30.4, 0);
  body += art.lathe(12.2, 38.6, 0);
  body += [0, 1, 2].map((i) => art.gasBottle(13.5, 30.2 + i * 0.4, ['#3f5f66', '#7a2c28', '#a8862e'][i])).join('');
  body += city.appliance(13.4, 33.2, 0.8, 1.4, { detail: 'cabinet', tone: '#6a7a60' });
  lamp(5.5, 33.8, 5.2, '#d6e4ff', 0.84, 0.16); lamp(10.8, 36.0, 3.4, '#ffe0a0', 0.7); lamp(2.4, 38.6, 2.4, '#ffd8a0', 0.6);
  put(city.van(9.9, 34.1, 92, { color: '#7a5a2c', stripe: '#d6cfc0' }));
  put(art.weldCart(8.4, 39.0, -20)); put(art.tireShape(px(3.4), px(39.0), 30)); put(art.tireShape(px(3.8), px(39.4), 30)); put(art.barrel(12.6, 31.6, { color: '#5a5f63' }));

  // ---- hostel: reception, the arch, a guest room, the wash house
  body += floor('reception');
  body += art.counter([15.4, 29.15], [19.2, 29.15], 0.7, { top: '#6a4e34', edge: '#33261a' });
  body += art.shelf([15.4, 28.75], [19.2, 28.75], { depth: 0.22, goods: ['#8a6a2c', '#b8932a', '#5e6463'] });
  body += art.rug(17.4, 30.9, 0, { w: 2.4, h: 0.9, color: '#2a2030' });
  body += art.sofa(15.9, 31.65, 180, { len: 1.5, color: '#6e2840' });
  lamp(17.5, 30.5, 3.0, '#ff9ac8', 0.74, 0.3);
  put(art.stool(18.0, 29.9, { seat: '#6e2840' })); put(art.table(19.7, 31.5, 0.3));

  body += floor('arch');
  body += rect(px(22.55), px(SB - 0.2), 16, px(32.8 - SB + 0.2), { fill: '#16130f', opacity: 0.6 });
  lamp(23.0, 30.4, 3.0, '#ffc27a', 0.8);
  put(art.dumpster(22.1, 31.7, 90, { color: '#2f4150', open: true })); put(art.barrel(24.3, 29.0, { color: '#5a5f63' }));

  body += floor('guest');
  body += art.stove(17.65, 38.0, 90).body;
  lamp(16.4, 36.2, 2.6, '#ffc27a', 0.7);
  put(art.bed(15.75, 36.5, 90, { frame: '#8c8672', blanket: '#5f4a40' })); put(art.table(17.3, 35.0, 0.38)); put(art.chair(17.3, 35.7, 180)); put(art.crate(15.4, 38.3, 12, { s: 0.6, kind: 'wood' }));

  body += floor('laundry');
  body += [34.2, 35.5, 36.8].map((y) => art.basin(30.82, y, 90)).join('');
  body += city.appliance(30.5, 33.9, 0.9, 0.8, { detail: 'cabinet', tone: '#8a8d88' });
  body += circle(px(28.7), px(37.5), 54, { fill: '#3a4a44', stroke: '#0b0b0c', 'stroke-width': 4 }) + circle(px(28.7), px(37.5), 36, { fill: '#17211f', stroke: '#0b0b0c', 'stroke-width': 3 });
  lamp(29.5, 35.8, 3.2, '#d6ffe8', 0.78, 0.2);
  put(art.barrel(28.5, 34.4, { color: '#35525a', lid: false })); put(art.barrel(29.3, 34.2, { color: '#35525a', lid: false })); put(art.crate(30.4, 37.7, -8, { s: 0.55, kind: 'supply' }));
  art.laundry([28.0, 34.7], [30.7, 34.9], { count: 3 });

  // walls between rooms: a doorway is open, so the partition's stroke is wiped out at each
  const clip = city.clipOf(...Object.values(ROOMS).map((r) => r.poly), ...Object.values(doorPolys).flat());
  return { walls, body, lit, lamps, clip, loose: loose.join(''), doorPolys };
}

/* ------------------------------------------------------------------ *
 *  Loose pieces: what can be shoved around. Their shadows are in them.   *
 * ------------------------------------------------------------------ */

function paintPieces() {
  const out = [];
  const put = (svg) => out.push(svg);
  // on the street
  put(city.van(6.4, 24.05, 1, { color: '#6a7a80', stripe: '#d6cfc0' }));
  put(city.pickup(22.6, 24.1, 178, { color: '#7a4a2c', load: 'scrap' }));
  put(city.trike(28.6, 17.9, 2, { color: '#7a2c28' }));
  // at the doors
  put(art.crate(1.5, 15.15, 8, { s: 0.7, kind: 'supply' })); put(art.crate(2.3, 15.0, -5, { s: 0.6, kind: 'wood' })); put(art.crate(6.3, 15.2, 12, { s: 0.6, kind: 'wood' }));
  put(city.bin(8.0, 14.6, 4)); put(city.bin(8.6, 14.5, -6, { color: '#54443a' }));
  put(art.crate(26.9, 14.8, 4, { s: 0.9, kind: 'supply' })); put(art.crate(27.9, 14.7, -6, { s: 0.9, kind: 'wood' }));
  put(art.barrel(46.3 - 1.0, 14.9, { color: '#7a2c28' }));
  put(art.tireShape(px(9.0), px(26.9), 30)); put(art.tireShape(px(9.2), px(27.2), 30)); put(art.tireShape(px(9.6), px(26.7), 30));
  put(city.bin(14.9, 27.0, 8)); put(art.barrel(13.4, 26.9, { color: '#5a5f63' }));
  // in the alley
  put(art.dumpster(21.5, 2.9, 90, { color: '#2e4a45', open: true })); put(art.dumpster(20.5, 11.2, 86, { color: '#54321f', open: true }));
  put(city.bin(22.8, 6.2, 80)); put(city.bin(22.8, 6.9, 92, { color: '#3a4a3e' })); put(art.crate(20.2, 6.4, 20, { s: 0.7, kind: 'wood' })); put(art.barrel(22.9, 13.1, { color: '#6a3a22' }));
  put(art.barrelDown(20.4, 8.6, 70));
  // the courtyard
  put(art.table(21.0, 37.9, 0.42)); put(art.stool(20.1, 37.5, { seat: '#5a4632' })); put(art.stool(21.9, 38.0, { seat: '#5a4632' })); put(art.stool(21.0, 38.8, { seat: '#7a2c28' }));
  put(art.crate(25.6, 34.4, 10, { s: 0.7, kind: 'wood' })); put(art.crate(26.3, 34.7, -8, { s: 0.55, kind: 'supply' })); put(art.barrel(19.3, 34.1, { color: '#35525a' }));
  // the depot
  [[56.0, 10.9, 4], [55.3, 12.1, -6], [57.2, 12.3, 0], [59.0, 12.3, 5]].forEach(([x, y, r]) => put(city.bale(x, y, r)));
  put(art.barrel(50.4, 12.8, { color: '#7a6a2a' })); put(art.barrel(50.9, 13.3, { color: '#35525a' })); put(art.crate(57.6, 5.8, 12, { s: 0.9, kind: 'supply' })); put(art.crate(58.5, 6.3, -10, { s: 0.8, kind: 'wood' }));
  put(city.pickup(53.7, 10.9, 90, { color: '#7a5a2c', load: 'scrap' }));
  // the village
  put(art.barrel(48.6, 31.1, { color: '#6a3a22' })); put(art.crate(43.4, 31.5, 8, { s: 0.7, kind: 'wood' })); put(city.bin(54.9, 31.3, 80));
  put(art.stool(46.0, 31.3, { seat: '#5a4632' })); put(art.table(47.0, 31.3, 0.32)); put(art.crate(50.3, 35.4, -4, { s: 0.65, kind: 'supply' })); put(art.barrel(54.6, 35.4, { color: '#5a5f63' }));
  put(city.bin(43.6, 35.3, 100)); put(art.sack(48.8, 35.3, 20));
  return out.join('');
}

/* ------------------------------------------------------------------ *
 *  Dust                                                               *
 * ------------------------------------------------------------------ */

function paintDust() {
  const id = art.uid('banks');
  const outline = Object.values(BUILDINGS).map((b) => svgPath(polyPath(b.poly), { fill: 'none', stroke: '#fff', 'stroke-width': 150, 'stroke-linejoin': 'round' })).join('');
  const drifts = [[47.6, 21, 3.4, 0.9], [46.5, 15.4, 1.8, 0.7], [46.5, 26.8, 2.0, 0.7], [19.0, 6.0, 1.2, 0.8], [47.0, 7.0, 1.4, 0.8], [23, 38.6, 2.6, 0.6], [34.8, 38, 1.2, 0.6], [55, 22, 6.5, 0.45]]
    .map(([x, y, r, o]) => circle(px(x), px(y), px(r), { fill: '#fff', opacity: o })).join('');
  const kerbs = [[-OUT, KN + 0.2], [EDGE, KN + 0.2]];
  const along = svgPath(`M${kerbs.map(([x, y]) => `${px(x)} ${px(y)}`).join('L')}`, { fill: 'none', stroke: '#fff', 'stroke-width': 90, opacity: 0.3 });
  art.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#000"/><g filter="url(#aoBlur)">${outline}${drifts}${along}</g></mask>`);
  return {
    film: rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.55 }),
    banks: g(rect(0, 0, W, H, { fill: '#a3603c', opacity: 0.5 }) + rect(0, 0, W, H, { filter: 'url(#dustBank)' }), { mask: `url(#${id})` }),
    settled: rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.35 }),
    roofs: rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.4 }) + rect(0, 0, W, H, { filter: 'url(#dustBank)', opacity: 0.08 }),
  };
}

/* ------------------------------------------------------------------ *
 *  Build                                                              *
 * ------------------------------------------------------------------ */

/**
 * The kit draws on 0..W x 0..H. The plan sits in the middle of a larger canvas: the document's view grows by MARGIN on every
 * side and every full-canvas filter, mask and fill grows with it, so the streets can run out to the edge.
 */
function widen(svg) {
  const m = MARGIN * M;
  const from = `x="0" y="0" width="${W}" height="${H}"`;
  const to = `x="${-m}" y="${-m}" width="${TOTAL_W}" height="${TOTAL_H}"`;
  return svg
    .replace(`width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"`, `width="${TOTAL_W}" height="${TOTAL_H}" viewBox="${-m} ${-m} ${TOTAL_W} ${TOTAL_H}"`)
    .replaceAll(from, to)
    .replaceAll(`<rect width="${W}" height="${H}"`, `<rect ${to}`);
}

function build() {
  // Order is the random stream. New painters go at the end, or the roofs re-roll.
  const floor = paintFloor();
  const litter = paintLitter();
  const fixed = paintFixed();
  const containers = paintContainers();
  const surfaces = paintRoofSurfaces();
  const parapets = paintParapets();
  const gear = paintRoofGear();
  const roofSigns = paintRoofSigns();
  const over = paintOverStreet();
  const doors = paintDoors();
  const interiors = paintInteriors();
  const pieces = paintPieces();
  const dust = paintDust();

  const footprints = [...Object.values(BUILDINGS).map((b) => b.poly), ...CONTAINERS.filter((c) => !c.tier).map(containerPoly)];
  const underRoofs = footprints.map((p) => svgPath(polyPath(p), { fill: '#14110e' })).join('');
  const footMask = art.uid('foot');
  art.defs.push(`<mask id="${footMask}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${footprints.map((p) => svgPath(polyPath(p), { fill: '#000' })).join('')}</mask>`);
  const buildingShadows = g(Object.values(BUILDINGS).map((b) => g(sweep(b.poly, b.h), { fill: '#000' })).join(''), { opacity: 0.46, filter: 'url(#shadowBlur)' });
  const shadows = g(buildingShadows + containers.ground + g(over.shadow, { opacity: 1, filter: 'url(#shadowBlur)' }) + g(fixed.shadow, { filter: 'url(#b4)' }) + art.over.shadow.join(''), { mask: `url(#${footMask})` });

  const buildingsClip = city.clipOf(...footprints);
  const underRoof = (inner) => g(inner, { 'clip-path': buildingsClip });
  const doorMask = art.uid('doorways');
  art.defs.push(`<mask id="${doorMask}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${doors.notches.map((n) => svgPath(polyPath(n), { fill: '#000' })).join('')}</mask>`);

  const standing = g(g(surfaces, { filter: 'url(#roofWeather)' }) + parapets + city.takeRoofShadows() + gear + roofSigns + containers.body, { mask: `url(#${doorMask})` });
  const roofLayer = standing + over.body + fixed.over + art.over.body.join('');

  const night = art.nightLight({
    night: '#7c7a8e',
    roofShade: '#bbb5ad',
    floors: [{ d: polyPath(ROAD), ambient: 0.62 }, ...[WALK_N, WALK_SW, WALK_SE, ALLEY_FLOOR, COURT].map((p) => ({ d: polyPath(p), ambient: 0.52 }))],
  });
  const day = art.dayLight({ floorLift: '#3d3228', roofGrey: 0.26, hazeOpacity: 0.05 });
  const reflections = g(PUDDLES.map((p) => svgPath(p.d, { fill: '#ffb35c', opacity: 0.05 })).join(''), { style: 'mix-blend-mode:screen' });

  const indoorLight = art.roomLight(interiors.lamps, { dark: '#5a5870' });
  const inRooms = (inner) => underRoof(g(inner, { 'clip-path': interiors.clip }));
  const indoors = underRoof(interiors.walls + doors.floors) + inRooms(interiors.body + interiors.loose + indoorLight + interiors.lit);
  const outdoorThings = g(g(pieces, { filter: 'url(#propWeather)' }), { filter: 'url(#propDust)' });

  const ground = (time, loose = false) => {
    const look = time === 'night'
      ? { under: floor + litter + dust.banks + PUDDLES.map((p) => p.draw).join(''), light: night.ground + reflections, glow: art.glow.ground.join('') }
      : { under: floor + litter + dust.banks + PUDDLES.map((p) => p.draw).join('') + day.floor, light: day.ground, glow: art.unlit.ground.join('') };
    return art.document(look.under + fixed.ground + doors.stoops + (loose ? outdoorThings : '') + shadows + dust.settled + look.light + underRoofs + indoors + doors.frames + (loose ? doors.leaves : '') + look.glow, { time });
  };
  const roofDoc = (time) => art.document(
    art.cutOut(roofLayer, dust.roofs + (time === 'night' ? night.roofs : day.roofs)) + (time === 'night' ? art.glow.roofs : art.unlit.roofs).join(''),
    { time },
  );

  return {
    layers: {
      'ground-night.svg': widen(ground('night')),
      'ground-day.svg': widen(ground('day')),
      'roofs-night.svg': widen(roofDoc('night')),
      'roofs-day.svg': widen(roofDoc('day')),
    },
    flat: { night: widen(ground('night', true)), day: widen(ground('day', true)) },
  };
}

/* ------------------------------------------------------------------ *
 *  Preview                                                            *
 * ------------------------------------------------------------------ */

function reviewGrid() {
  const step = 5;
  let fine = '';
  for (let x = 0; x <= TOTAL_W; x += M) fine += `M${x} 0V${TOTAL_H}`;
  for (let y = 0; y <= TOTAL_H; y += M) fine += `M0 ${y}H${TOTAL_W}`;
  let lines = '';
  for (let x = 0; x <= TOTAL_W; x += step * M) lines += `M${x} 0V${TOTAL_H}`;
  for (let y = 0; y <= TOTAL_H; y += step * M) lines += `M0 ${y}H${TOTAL_W}`;
  let labels = '';
  for (let c = 0; c < TOTAL_W / (step * M); c++) {
    for (let r = 0; r < TOTAL_H / (step * M); r++) {
      labels += `<text x="${c * step * M + 16}" y="${r * step * M + 58}" font-size="48" font-family="Segoe UI, Arial" font-weight="700" fill="#fff" stroke="#000" stroke-width="8" paint-order="stroke" opacity=".82">${String.fromCharCode(65 + c)}${r + 1}</text>`;
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${TOTAL_W}" height="${TOTAL_H}" viewBox="0 0 ${TOTAL_W} ${TOTAL_H}"><path d="${fine}" stroke="#fff" stroke-opacity=".1" stroke-width="2" fill="none"/><path d="${lines}" stroke="#fff" stroke-opacity=".4" stroke-width="5" fill="none"/>${labels}</svg>`;
}

/** Crops to look at close up, in plan metres. */
const CROPS = {
  'apt-roof': { x: -2.5, y: -2.5, w: 23, h: 17 },
  'main-west': { x: 0, y: 12, w: 25, h: 18 },
  'junction': { x: 24, y: 12, w: 24, h: 18 },
  'hostel': { x: 12, y: 26, w: 22, h: 16.5 },
  'depot': { x: 46, y: -2.5, w: 16.5, h: 19.5 },
  'dump': { x: 42, y: 17, w: 20.5, h: 25.5 },
  'alley-ware': { x: 18, y: -2.5, w: 22, h: 17.5 },
  'garage': { x: -2.5, y: 26, w: 19, h: 16.5 },
};
/** The same without the roofs: what is inside. */
const INSIDE = {
  'in-west': { x: -2.5, y: -2.5, w: 23, h: 17.5 },
  'in-ware': { x: 19, y: -2.5, w: 31, h: 17.5 },
  'in-garage': { x: -2.5, y: 27, w: 30, h: 15.5 },
  'in-court': { x: 14, y: 27, w: 18, h: 15.5 },
};
const cropOf = ({ x, y, w, h }) => ({ x: Math.round((x + MARGIN) * M), y: Math.round((y + MARGIN) * M), width: Math.round(w * M), height: Math.round(h * M) });

async function main() {
  const map = build();
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  const review = path.join(OUT_DIR, 'review');
  fs.mkdirSync(review, { recursive: true });
  for (const [name, svg] of Object.entries(map.layers)) fs.writeFileSync(path.join(OUT_DIR, name), svg, 'utf8');

  const chrome = await openChrome(TOTAL_W, TOTAL_H);
  const grid = chrome.file('grid.svg', reviewGrid());
  const out = (name, dir = OUT_DIR) => path.join(dir, name);
  for (const time of FAST ? ['night'] : ['night', 'day']) {
    const flat = chrome.file(`flat-${time}.svg`, map.flat[time]);
    const roofs = path.join(OUT_DIR, `roofs-${time}.svg`);
    // the owner gets three pictures per time of day: both layers together, the roofs alone, the inside alone
    await chrome.bake({ layers: [flat, roofs, grid], background: '#000', out: out(`preview-${time}.webp`), quality: 84, scale: 0.28 });
    await chrome.bake({ layers: [roofs, grid], background: '#000', out: out(`preview-roofs-${time}.webp`), quality: 84, scale: 0.28 });
    await chrome.bake({ layers: [flat, grid], background: '#000', out: out(`preview-interior-${time}.webp`), quality: 84, scale: 0.28 });
    for (const [name, crop] of Object.entries(INSIDE)) {
      await chrome.bake({ layers: [flat], background: '#000', out: out(`${name}-${time}.webp`, review), quality: 90, clip: cropOf(crop), scale: 0.6 });
    }
    for (const [name, crop] of Object.entries(CROPS)) {
      await chrome.bake({ layers: [flat, roofs], background: '#000', out: out(`${name}-${time}.webp`, review), quality: 90, clip: cropOf(crop), scale: 0.6 });
    }
  }
  await chrome.close();
  console.log(`preview: ${out('preview-night.webp')}`);
}

await main();
