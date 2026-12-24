/**
 * Draw the first campaign map: an L-shaped back alley in the slums of Cargodrop (a dead landing apron overgrown with
 * salvaged colony modules) and the empty yard behind it. Layout in metres, 1 m = 1 grid cell = 100 px. Both ends of the
 * alley run off the canvas: the map grows outward later, toward the main street.
 *
 * Two layers, each by night and by day: `ground` and `roofs` (transparent), the backgrounds of the scene's two levels,
 * the street and the roofs over it: tokens walk under the roofs and can be taken up onto them. Everything that can be
 * shoved aside (crates, barrels, bins, heaps) is in neither: each piece
 * is its own image and a tile on the scene, so a GM moves it instead of anyone redrawing the map.
 *
 * Output: assets/scenes/cargodrop-alley/ — {ground,roofs}-{night,day}.svg, the art's source; the same as .webp, what the
 * scenes load; props/*.webp, the pieces; preview-{night,day}.webp.
 * pack-src/sh-scenes — one Adventure, a scene per time of day. Walls are traced from the drawn structures.
 *
 * Usage:  npm run generate:cargodrop-alley     (Chrome paints the art, see scripts/lib/chrome-bake.mjs)
 *         npm run pack:sh-scenes               (Foundry closed)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  M, createArt, makeRng, g, rect, line, path as svgPath, circle, place, polyPath, linePath, pointInPoly, distToPoly,
  closestOnPoly, splitPoly, steppedEdge, splitBlocks, blobPath, textPath, shade,
} from './lib/map-art.mjs';
import { openChrome } from './lib/chrome-bake.mjs';
import { SCENE_CORE_VERSION, makeStats, stableId } from './lib/sh-actor-builder.mjs';
import {
  DOOR_STATE, FOG_MODE, LEVEL_ID, SENSE, levelDoc, sceneDoc, surfaceDoc, tileDoc, wallDoc, writeAdventure,
} from './lib/sh-scene-builder.mjs';
import {
  CAMPAIGN_CREATED, PROBE_GREY, SHOT, TIMES, bakePieces, campaignFolder, coverOf, lightBox, namePieces, tintOver, traceWalls, wipeAdventure,
} from './lib/map-scene.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'assets', 'scenes', 'cargodrop-alley');

const WIDTH = 40;
const HEIGHT = 30;
const art = createArt({ width: WIDTH, height: HEIGHT, seed: 707 });
const { rng, W, H } = art;

const NEON = { pink: '#ff2f9e', cyan: '#22d3ff', amber: '#ffb35c', green: '#7dff8a' };

/* ------------------------------------------------------------------ *
 *  Plan                                                               *
 * ------------------------------------------------------------------ */

/**
 * The walkable floor, clockwise from the court's north-west corner. The stem of the Г runs south off the map, the
 * bar runs east off the map. The bay at x 25–31.6 is the torn-open dead module.
 */
const POD = { x: 6.1, y: 5.7, r: 2.35 };
const podArc = [];
for (let deg = 104; deg >= -14; deg -= 13) podArc.push([POD.x + Math.cos((deg * Math.PI) / 180) * POD.r, POD.y + Math.sin((deg * Math.PI) / 180) * POD.r]);

const ALLEY_PLAN = [
  ...podArc, [8.6, 5], [11, 5], [11, 6], [17, 6], [17, 6.5], [22, 6.5], [22, 4], [26, 4], [26, 6.2], [33, 6.2], [33, 5.6], [41, 5.6],
  [41, 9.2], [35.5, 9.2], [35.5, 8.6], [31.6, 8.6], [31.6, 13.2], [25.2, 13.2], [25.2, 9.6], [19, 9.6], [19, 10], [12.5, 10],
  [12.5, 15], [12, 15], [12, 20], [12.8, 20], [12.8, 25], [13.4, 25], [13.4, 31],
  [8.6, 31], [8.6, 26], [9.2, 26], [9.2, 20.5], [9.8, 20.5], [9.8, 17.5], [8.6, 17.5], [8.6, 12], [7, 12], [7, 10.5], [5.5, 10.5],
];
const alley = steppedEdge(ALLEY_PLAN, rng);
const alleyD = polyPath(alley);
const isFloor = (p) => pointInPoly(p, alley);

/**
 * The yard behind the dead module: nobody lives here. Two ways in for anyone: a hole torn through the module, open to
 * whoever turns off the alley, and a locked door in the fence across the lane off the south edge. The bar's back door
 * opens onto it too, locked as well.
 */
const YARD_PLAN = [
  [22.4, 16.9], [24.6, 16.2], [36.3, 16.2], [35.9, 28.6], [34.6, 28.6], [34.6, 31], [31.4, 31], [31.4, 28.6], [28.05, 28.6], [28.05, 25.7], [22.9, 25.7], [22.5, 20],
];
const yard = steppedEdge(YARD_PLAN, makeRng(808), { amp: 0.1 });
const yardD = polyPath(yard);
const FENCE_Y = 28.75;

/** The hole through the hull, bay to yard. Its own random stream: the alley and the roofs must not re-roll. */
const BREACH = { west: 26.9, east: 30.7 };
const tornRng = makeRng(909);
const tornSide = (x) => {
  const side = [];
  for (let y = 13.5; y < 16; y += 0.4) side.push([x + tornRng.jitter(0.24), y]);
  return side;
};
const breachWest = tornSide(BREACH.west);
const breachEast = tornSide(BREACH.east);
const breachEastUp = [...breachEast].reverse();
const breachD = polyPath([[BREACH.west, 13], ...breachWest, [BREACH.west, 16.45], [BREACH.east, 16.45], ...breachEastUp, [BREACH.east, 13]]);

/** Where an outline crosses `x` near `y`: the segment's index and the point. */
function crossing(outline, x, y) {
  for (let i = 0; i < outline.length; i++) {
    const [a, b] = [outline[i], outline[(i + 1) % outline.length]];
    if (a[0] !== b[0] && (a[0] - x) * (b[0] - x) <= 0 && Math.abs(a[1] - y) < 0.5) return { i, at: [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])] };
  }
  throw new Error(`no outline at x ${x} near y ${y}`);
}

/** All the open floor as one outline: along the alley to the hole, through it, round the yard, back through it. */
function joinFloors() {
  const [bayEast, bayWest] = [crossing(alley, BREACH.east, 13.2), crossing(alley, BREACH.west, 13.2)];
  const [yardWest, yardEast] = [crossing(yard, BREACH.west, 16.2), crossing(yard, BREACH.east, 16.2)];
  return [
    ...alley.slice(0, bayEast.i + 1), bayEast.at, ...breachEast, yardEast.at, ...yard.slice(yardEast.i + 1),
    ...yard.slice(0, yardWest.i + 1), yardWest.at, ...[...breachWest].reverse(), bayWest.at, ...alley.slice(bayWest.i + 1),
  ];
}
const open = joinFloors();
const openD = polyPath(open);
const isOpen = (p) => pointInPoly(p, open);

const GUTTER = [[41, 7.5], [36, 7.3], [33, 7.3], [28, 8.0], [20, 8.1], [14, 8.0], [10.8, 8.3], [10.4, 12], [10.5, 17], [10.9, 19], [10.9, 24], [11, 31]];

/** Module and container footprints: roof clutter keeps off them. */
const footprints = [];
const addFootprint = (x, y, len, dia, rot) => {
  const [c, s] = [Math.cos((rot * Math.PI) / 180), Math.sin((rot * Math.PI) / 180)];
  footprints.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + (u * len * c) / 2 - (v * dia * s) / 2, y + (u * len * s) / 2 + (v * dia * c) / 2]));
};

const CONTAINERS = [
  { x: 15.6, y: 11.3, rot: 1, label: 'CD-4471' },
  { x: 21.5, y: 11, rot: -1.5, color: '#7a3324' },
  { x: 15, y: 13.7, rot: 3.5, color: '#2e5a4c', label: 'ТК-209' },
  { x: 14.6, y: 17.2, rot: 88 },
  { x: 14.7, y: 23.4, rot: 91, color: '#8a6a24' },
  { x: 7.3, y: 19, len: 5, rot: -7, color: '#2f4f5e', label: 'ГРУЗ 12' },
  { x: 37.2, y: 21, len: 12, rot: 93, color: '#2f4f5e', label: 'CD-1180' },
  { x: 3.2, y: 2.3, rot: 3, color: '#7a3324' },
  { x: 9.6, y: 2.3, rot: -3, color: '#5a5f63' },
  { x: 15.8, y: 3.2, rot: 1, color: '#2e5a4c' },
  { x: 21.3, y: 1.7, rot: -2, color: '#8a6a24' },
  { x: 2.2, y: 8.6, rot: 86, color: '#39424f' },
  { x: 25, y: 26.8, rot: 2, color: '#39424f', label: 'СЕЛЕН' },
];
for (const c of CONTAINERS) addFootprint(c.x, c.y, c.len ?? 6, 2.44, c.rot);
const containerCount = footprints.length;

const HABS = [
  { x: 19.4, y: 22.8, len: 16, dia: 6, rot: 86, paint: '#b4bbbb', stripe: '#2b5f73', label: 'К-07', hatches: 3 },
  { x: 2.2, y: 21, len: 17, dia: 5.2, rot: 92, paint: '#a2aaab', stripe: '#7a2c28', label: 'АРГОН-2' },
  { x: 34.5, y: 1.7, len: 22, dia: 6, rot: 2, paint: '#aab1b0', stripe: '#b8932a', label: 'КМ-3', labelAt: 0.24 },
];
for (const h of HABS) addFootprint(h.x, h.y, h.len, h.dia, h.rot);

const DEAD_MODULE = { x: 30.4, y: 13.2, len: 15.4, dia: 6.5, rot: 0, paint: '#9aa2a3', stripe: '#7a2c28', hatches: 1, ribStep: 1.2 };
addFootprint(DEAD_MODULE.x, DEAD_MODULE.y, DEAD_MODULE.len, DEAD_MODULE.dia, 0);

/** Hulls of the colony modules, as opposed to containers and shanty roofs. */
const hullFootprints = () => footprints.slice(containerCount);

/** The dome was stripped for its plates: the roofs around are made of them. A few ribs and the north-east skin are left. */
const DOME = {
  x: 30.4, y: 22.9, r: 4.6, paint: '#a2aaab',
  ribs: { 0: 0.2, 1: 0.2, 2: 0.62, 4: 0.72, 7: 0.56, 8: 0.2, 9: 0.76, 10: 0.2, 11: 0.5, 12: 0.2, 13: 0.2, 14: 0.2, 15: 0.2 },
  skin: [[12, 13, 14, 15, 0], [12, 14, 15], [12, 13, 14]],
  gaps: [2, 3, 6, 9, 11],
};

/* ------------------------------------------------------------------ *
 *  Rooms                                                              *
 * ------------------------------------------------------------------ */

const rad = (deg) => (deg * Math.PI) / 180;
const onPod = (r, deg) => [POD.x + Math.cos(rad(deg)) * r, POD.y + Math.sin(rad(deg)) * r];
/** A slice of a ring round the drop pod. */
const podSector = (r0, r1, from, to) => {
  const degs = [];
  for (let d = from; d < to; d += 6) degs.push(d);
  degs.push(to);
  return [...degs.map((d) => onPod(r1, d)), ...degs.reverse().map((d) => onPod(r0, d))];
};
/** A point of a lying module: `u` along it, `v` across, from its centre. */
const onHab = ({ x, y, rot }, u, v) => [x + u * Math.cos(rad(rot)) - v * Math.sin(rad(rot)), y + u * Math.sin(rad(rot)) + v * Math.cos(rad(rot))];
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const [BAR_MODULE, SHOP_MODULE] = HABS;
const K = (u, v) => onHab(BAR_MODULE, u, v);
const A = (u, v) => onHab(SHOP_MODULE, u, v);

const BAR_HALF = 2.72; // the hall's half-width inside the hull
const BAR_PARTITION = -3.7; // along the module: the hall south of it, the back room north
const BAR_COUNTER_V = -1.35; // across the module: the staff behind it, on the yard side
const barCap = [];
for (let t = -1; t <= 1.001; t += 0.25) barCap.push(K(-6.2 - 1.5 * Math.sqrt(Math.max(0, 1 - t * t)), BAR_HALF * t));

/**
 * What is under the roofs. A room is cut out of the solid structures, so walls trace round it like round everything else;
 * `gaps` are the doorways through what stands between rooms and out to the alley. The roofs above stay whole: a surface
 * region opens them over a token inside, `opens` adds what else opens them (the noodle stall opens to whoever stands at it).
 */
const ROOMS = [
  { name: 'Лапшичная', floor: 'planks', tone: '#6a5238', poly: podSector(0, 2.1, 0, 360).slice(0, 61), opens: [podSector(2.1, 3.45, 14, 76)] },
  { name: 'Бар', floor: 'planks', tone: '#54402c', poly: [K(BAR_PARTITION + 0.15, -BAR_HALF), K(7.8, -BAR_HALF), K(7.8, BAR_HALF), K(BAR_PARTITION + 0.15, BAR_HALF)], opens: [box(13.3, 28.5, 17.1, 29.7)] },
  { name: 'Подсобка бара', floor: 'deck', tone: '#4b4a44', poly: [K(BAR_PARTITION - 0.15, -BAR_HALF), K(BAR_PARTITION - 0.15, BAR_HALF), ...[...barCap].reverse()] },
  { name: 'Мастерская', floor: 'deck', tone: '#514c43', poly: box(5.05, 25.45, 8.32, 29.85) },
  { name: 'Склад мастерской', floor: 'deck', tone: '#47484a', poly: [A(3.2, -2.3), A(7.4, -2.3), A(7.4, 1.75), A(3.2, 1.75)] },
  { name: 'Приёмная', floor: 'carpet', tone: '#4a1f2c', poly: box(13.2, 3.2, 16.8, 5.72) },
  { name: 'Комната', floor: 'carpet', tone: '#3a2240', poly: box(11.25, 3, 13.05, 5.72) },
  // the alley's wall steps out at x 17: the room's corner stays clear of it
  { name: 'Комната', floor: 'carpet', tone: '#3f1d33', poly: [[16.95, 3], [19.35, 3], [19.35, 6.2], [17.25, 6.2], [17.25, 5.72], [16.95, 5.72]] },
];

const DOOR_FRONT = 0.24; // how far a doorway's cut reaches out past the wall line: the wall wanders by 0.14
const DOOR_NOTCH = 0.34; // how deep it goes into the roofs
const DOOR_LEAF = 0.28; // where the door stands: at the back of the notch, the frame's head right behind it

/**
 * A door in a wall of the alley or the yard, at its wall line, `facing` as in `art.doorFrame`. The doorway is a notch through
 * the roofs: it shows from outside, under an open sky, and the door stands in it. `back`: how far the way goes on behind the
 * wall line, to the room; a door to nowhere has a recess.
 */
function wallDoor(name, x, y, facing, { width = 1.1, back = DOOR_NOTCH, leaf = DOOR_LEAF, ...rest } = {}) {
  const [c, s] = [Math.cos(rad(facing)), Math.sin(rad(facing))];
  const at = (u, v) => [x + u * c - v * s, y + u * s + v * c];
  const across = (from, to) => [at(-width / 2, from), at(width / 2, from), at(width / 2, to), at(-width / 2, to)];
  return {
    name, x, y, facing, width, ...rest,
    gap: across(DOOR_FRONT, -back), notch: across(DOOR_FRONT, -Math.max(DOOR_NOTCH, leaf + 0.06)), inside: across(-leaf, -back),
    a: at(-width / 2, -leaf), b: at(width / 2, -leaf),
    outside: at(0, 0.55), // where the light that falls on the door is
  };
}

/**
 * Every door of the map. The art has the doorway and nothing in it; the door itself is a piece standing in the doorway, and a
 * Foundry door wall lies under it, `a` to `b`, invisible by itself. Doors with no room behind them on this map are locked.
 */
const DOORS = [
  wallDoor('Бар', 13.42, 29.1, 90, { width: 1.2, back: 3.7, lamp: NEON.cyan }),
  { name: 'Из бара в подсобку', gap: [K(BAR_PARTITION - 0.25, -2.45), K(BAR_PARTITION + 0.25, -2.45), K(BAR_PARTITION + 0.25, -1.55), K(BAR_PARTITION - 0.25, -1.55)], a: K(BAR_PARTITION, -2.45), b: K(BAR_PARTITION, -1.55), kind: 'wood' },
  wallDoor('Задняя дверь бара', 22.46, 18, 270, { back: 0.9, kind: 'rust', locked: true, padlock: true, lamp: null }),
  wallDoor('Мастерская', 8.6, 28, 270, { back: 0.45, kind: 'hatch', lamp: NEON.cyan }),
  { name: 'Склад мастерской', gap: box(4.25, 26.4, 5.15, 27.4), a: [4.7, 26.4], b: [4.7, 27.4] },
  wallDoor('Лапшичная', ...onPod(2.32, 92), 2, { width: 0.95, back: 0.6, leaf: 0.18, kind: 'hatch', lamp: null }), // the capsule's wall is thin
  wallDoor('24', 15, 6, 0, { back: 0.45, kind: 'red' }),
  { name: 'Комната', gap: box(12.95, 4.35, 13.3, 5.3), a: [13.125, 4.35], b: [13.125, 5.3], kind: 'wood' },
  { name: 'Комната', gap: box(16.7, 4.35, 17.05, 5.3), a: [16.875, 4.35], b: [16.875, 5.3], kind: 'wood' },
  { name: 'Дальше в заведение', gap: box(14.6, 2.75, 15.6, 3.3), a: [14.6, 3.1], b: [15.6, 3.1], kind: 'rust', locked: true, padlock: true },
  wallDoor('Чёрный ход', 14.4, 10, 180, { kind: 'rust', locked: true }),
  wallDoor('Чёрный ход', 12, 16.6, 90, { locked: true }),
  wallDoor('Чёрный ход', 12.8, 22.4, 90, { kind: 'rust', locked: true }),
  wallDoor('Чёрный ход', 32.1, 6.2, 0, { kind: 'hatch', locked: true }),
  wallDoor('Чёрный ход', 8.6, 13, 270, { kind: 'rust', locked: true, lamp: null }),
  { name: 'Дверь в заборе', a: [33.7, FENCE_Y], b: [32.3, FENCE_Y], locked: true, padlock: true }, // between the fence's posts
];

/**
 * What floor lies in a doorway. A room's floor runs on up to the door, so a door on a carpet stands on the carpet; a door
 * with nothing behind it on this map has the carpet on both sides. Only outdoors a doorway has a threshold of its own.
 * @returns {{ reach: Map<object, number[][][]>, thresholds: number[][][] }} what each room's floor covers besides the room
 */
function doorwayFloors() {
  const reach = new Map(ROOMS.map((room) => [room, []]));
  const thresholds = [];
  const roomAt = (side, door) => {
    const line = [door.a, door.b];
    const far = side.filter((p) => distToPoly(p, line) > 0.05);
    return ROOMS.find((r) => far.some((p) => pointInPoly(p, r.poly) || distToPoly(p, r.poly) < 0.2));
  };
  for (const door of DOORS.filter((d) => d.gap)) {
    const sides = splitPoly(door.gap, door.a, door.b);
    const rooms = sides.map((side) => roomAt(side, door));
    sides.forEach((side, i) => {
      const room = rooms[i] ?? (door.notch ? null : rooms[1 - i]);
      if (room) reach.get(room).push(side);
      else thresholds.push(side);
    });
  }
  return { reach, thresholds };
}

/** The way into a room through each of its doors: its regions open over that too. */
const doorsOf = (poly) => DOORS.filter((d) => d.gap && d.gap.some((p) => pointInPoly(p, poly) || distToPoly(p, poly) < 0.5)).map((d) => d.inside ?? d.gap);

/** The noodle stall's serving hatch: open to look through, you do not climb in. */
const HATCH = { from: 20, to: 70, r: 2.2 };
const HATCH_GAP = podSector(1.95, 2.7, HATCH.from, HATCH.to);

/** Fitted counters: see over them, not through them, on foot. Metres. */
const COUNTERS = [
  [K(BAR_PARTITION, BAR_COUNTER_V), K(2.6, BAR_COUNTER_V), K(2.6, -BAR_HALF)],
  [[14, 4.25], [16.1, 4.25], [16.1, 3.2]],
];

const roomCuts = () => [...ROOMS.map((r) => r.poly), ...DOORS.flatMap((d) => (d.gap ? [d.gap] : [])), HATCH_GAP];

/* ------------------------------------------------------------------ *
 *  Ground: an old landing apron under years of dirt                   *
 * ------------------------------------------------------------------ */

const SLAB = 2;

/** Apron slabs wherever `keep` says, cracks and bolt holes on a separate string. */
function paintSlabs(keep, { missing = 0.07 } = {}) {
  let slabs = '';
  let details = '';
  for (let y = -0.5; y < HEIGHT; y += SLAB) {
    for (let x = -0.3; x < WIDTH; x += SLAB) {
      if (!keep([x + SLAB / 2, y + SLAB / 2])) continue;
      if (rng.chance(missing)) continue; // slab gone, dirt showing
      slabs += rect(x * M + 3, y * M + 3, SLAB * M - 6, SLAB * M - 6, { fill: shade(rng.pick(['#6a655c', '#625e56', '#726c62', '#5a5750']), rng.jitter(0.05)) });
      if (rng.chance(0.4)) details += art.crackPx((x + rng.next() * SLAB) * M, (y + rng.next() * SLAB) * M, rng.range(0, 360), rng.range(70, 220));
      for (const [cx, cy] of [[14, 14], [SLAB * M - 14, 14], [14, SLAB * M - 14], [SLAB * M - 14, SLAB * M - 14]]) {
        if (rng.chance(0.5)) details += circle(x * M + cx, y * M + cy, 5, { fill: '#17140f' });
      }
    }
  }
  return { slabs, details };
}

function paintGround() {
  const { slabs, details } = paintSlabs((centre) => isFloor(centre) || distToPoly(centre, alley) <= SLAB);

  // apron paint from before anyone lived here: a landing ring, bars, the pad number
  const paint = { fill: 'none', stroke: '#c7a23a' };
  const apron = circle(9.3 * M, 8 * M, 5.4 * M, { ...paint, 'stroke-width': 26 })
    + [15.4, 16.4, 17.4].map((x) => svgPath(polyPath([[x, 5], [x + 0.55, 5], [x - 1.45, 11], [x - 2, 11]]), { fill: '#c7a23a' })).join('')
    + place(11.7 * M, 21.4 * M, 90, svgPath(textPath('07', 0, 0, 2.6 * M).d, { ...paint, 'stroke-width': 42, 'stroke-linecap': 'square' }))
    + line(27 * M, 6.4 * M, 27 * M, 9.4 * M, { stroke: '#c7a23a', 'stroke-width': 20 })
    + rect(33.5 * M, 6.0 * M, 1.8 * M, 0.32 * M, { fill: 'url(#hazard)' });

  // drain down the middle of the alley
  const gutterD = linePath(GUTTER);
  const round = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
  let drain = svgPath(gutterD, { ...round, stroke: '#22201b', 'stroke-width': 34 })
    + svgPath(gutterD, { ...round, stroke: '#2a363e', 'stroke-width': 18 })
    + svgPath(gutterD, { ...round, stroke: '#5b6b75', 'stroke-width': 2.5, opacity: 0.4 });
  for (let i = 0; i < GUTTER.length - 1; i++) {
    const [[ax, ay], [bx, by]] = [GUTTER[i], GUTTER[i + 1]];
    const len = Math.hypot(bx - ax, by - ay);
    const ang = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    for (let t = 1.2; t < len; t += 3.4) {
      drain += place((ax + ((bx - ax) * t) / len) * M, (ay + ((by - ay) * t) / len) * M, ang, rect(-34, -25, 68, 50, { fill: 'url(#grate)', stroke: '#0c0c0b', 'stroke-width': 3 }));
    }
  }

  // dirt banks up against the walls; rust runs out of them
  let grime = svgPath(alleyD, { fill: 'none', stroke: '#1b1510', 'stroke-width': 110, opacity: 0.5, filter: 'url(#aoBlur)' });
  for (let i = 0; i < 46; i++) {
    const [x, y] = alley[Math.floor(rng.next() * alley.length)];
    grime += svgPath(blobPath(x * M, y * M, rng.range(40, 120), rng, { squash: 0.6, rot: rng.range(0, 3) }), { fill: rng.pick(['#5b3017', '#3a2413', '#4a2a16']), opacity: rng.range(0.3, 0.6), filter: 'url(#b16)' });
  }
  for (let i = 0; i < 12; i++) {
    const p = [rng.range(6, 38), rng.range(5, 30)];
    if (isFloor(p)) grime += svgPath(blobPath(p[0] * M, p[1] * M, rng.range(40, 100), rng, { squash: 0.7 }), { fill: '#0c0b0a', opacity: 0.55, filter: 'url(#b8)' });
  }

  return g(rect(0, 0, W, H, { fill: '#2e2b26' }) + slabs + details + g(apron, { filter: 'url(#wear)', opacity: 0.72 }) + grime + drain, { filter: 'url(#groundWeather)' });
}

const PUDDLES = [
  [10.2, 14.9, 1.05, 0.5, 80], [11.2, 22.8, 0.9, 0.45, 95], [10.6, 28.2, 1.4, 0.55, 86], [9.3, 27.1, 0.6, 0.6, 0],
  [14.8, 8.6, 1.2, 0.42, 4], [21.4, 7.7, 0.8, 0.5, 0], [29.8, 7.6, 1.1, 0.4, 0], [38.2, 7.4, 1, 0.5, 8], [8.6, 9.4, 0.7, 0.55, 30],
].map(([x, y, r, squash, rot]) => art.puddle(x, y, r, { squash, rot }));

/** The dead module's belly: deck plates, stripped frames, somebody's corner. */
function paintBay() {
  let deck = rect(25.2 * M, 9.4 * M, 6.4 * M, 4 * M, { fill: '#33332f' });
  for (let x = 25.2; x < 31.6; x += 1.6) deck += rect(x * M + 3, 9.5 * M, 1.6 * M - 6, 3.8 * M, { fill: shade('#47473f', rng.jitter(0.1)) });
  deck += rect(26.4 * M, 10.9 * M, 4.2 * M, 0.9 * M, { fill: 'url(#grate)', stroke: '#101010', 'stroke-width': 4 });
  for (let i = 0; i < 9; i++) deck += art.crackPx(rng.range(25.5, 31) * M, rng.range(9.7, 13) * M, rng.range(0, 360), rng.range(60, 160));
  const clip = art.uid('bay');
  art.defs.push(`<clipPath id="${clip}"><path d="${alleyD}"/></clipPath>`);
  return g(deck, { 'clip-path': `url(#${clip})`, filter: 'url(#propWeather)' });
}

/* ------------------------------------------------------------------ *
 *  Things on the ground                                               *
 * ------------------------------------------------------------------ */

/** Everything that can be shoved aside: a tile each, never part of the ground art. */
const movables = [];
const movable = (kind, name, svg, at) => {
  const piece = { kind, name, svg, at };
  movables.push(piece);
  return piece;
};
/** A piece from a kit painter that takes `x, y` first. */
const pieceOf = (kind, name, paint) => (x, y, ...rest) => movable(kind, name, paint(x, y, ...rest), [x, y]);
const pieces = {
  heap: pieceOf('heap', 'Куча мусора', art.junkPile),
  crate: pieceOf('crate', 'Ящик', art.crate),
  barrel: pieceOf('barrel', 'Бочка', art.barrel),
  barrelDown: pieceOf('barrel', 'Бочка', art.barrelDown),
  dumpster: pieceOf('bin', 'Мусорный бак', art.dumpster),
  tire: (x, y) => movable('tire', 'Покрышка', art.tireShape(x * M, y * M, 26), [x, y]),
  stool: pieceOf('stool', 'Табурет', art.stool),
  bed: pieceOf('bed', 'Кровать', art.bed),
  chair: pieceOf('chair', 'Стул', art.chair),
  table: pieceOf('table', 'Стол', art.table),
  sofa: pieceOf('sofa', 'Диван', art.sofa),
  rug: pieceOf('rug', 'Ковёр', art.rug),
  pool: pieceOf('pool', 'Бильярдный стол', art.poolTable),
  keg: (x, y) => movable('keg', 'Кега', art.barrel(x, y, { r: 0.25, color: '#868c8e' }), [x, y]),
  bottle: pieceOf('bottle', 'Баллон', art.gasBottle),
  engine: pieceOf('engine', 'Двигатель', art.engineBlock),
  cart: pieceOf('cart', 'Сварочная тележка', art.weldCart),
  sack: pieceOf('sack', 'Мешок', art.sack),
};

/** Heaps that landed in front of a doorway go: numbering is done by then, the others keep their files. */
function clearDoorways() {
  const mouths = [[13.1, 29.1], [8.9, 28], onPod(2.8, 92), [22.8, 18]];
  for (let i = movables.length - 1; i >= 0; i--) {
    const { kind, at } = movables[i];
    if (kind === 'heap' && mouths.some(([x, y]) => Math.hypot(at[0] - x, at[1] - y) < 1)) movables.splice(i, 1);
  }
}

/** Small heaps along the walls, clear of the doors. */
function paintWallDrifts(count) {
  const keepClear = [[14.4, 10], [15, 6], [12, 16.6], [12.8, 22.4], [8.6, 28], [8.6, 13], [7.76, 7.36], [19.2, 6.9], [32.1, 6.2]];
  const heaps = [];
  for (let tries = 0; heaps.length < count && tries < count * 200; tries++) {
    const [a, b] = [alley[Math.floor(rng.next() * alley.length)], alley[Math.floor(rng.next() * alley.length)]];
    const p = [a[0] + rng.jitter(1.2), a[1] + rng.jitter(1.2)];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0 || !isFloor(p)) continue;
    const d = distToPoly(p, alley);
    if (d < 0.18 || d > 0.5) continue;
    if (p[0] > 25.2 && p[0] < 31.6 && p[1] > 9.8) continue;
    if (keepClear.some(([x, y]) => Math.hypot(p[0] - x, p[1] - y) < 1.1)) continue;
    heaps.push(pieces.heap(p[0], p[1], rng.range(0.24, 0.46), { squash: rng.range(0.6, 1), mix: { bag: 3, scrap: 5, box: 2.4, rebar: 1.6, tire: 0.3 } }));
  }
}

/** The named pieces of the alley. Returns the barrel with the fire and what stays in the ground art. */
function paintProps() {
  const { heap, barrel, barrelDown, crate, dumpster, tire } = pieces;
  // court: a fire, seats, the heap in the inner corner
  heap(11.8, 9.5, 1.25, { squash: 0.8 });
  const fire = barrel(9.35, 8.05, { color: '#3c2a1c', lid: false, r: 0.36 });
  crate(8.2, 8.95, 14, { s: 0.6, kind: 'wood' });
  crate(10.5, 7.1, -20, { s: 0.6, kind: 'supply' });
  tire(8.5, 7.3);
  tire(10.2, 9.1);
  heap(5.9, 9.6, 0.8, { squash: 0.7 });
  // stem
  dumpster(9.25, 14.3, 90, { open: true });
  heap(9.3, 16.4, 0.72, { squash: 1.1 });
  barrel(11.5, 12.7);
  barrel(11.55, 13.4);
  barrelDown(11.2, 11.3, 70);
  crate(11.45, 18.1, 4, { s: 0.9 });
  crate(11.4, 19.1, -8, { s: 0.8, kind: 'supply' });
  heap(12, 24.2, 0.75, { squash: 1.2 });
  crate(9.85, 23.4, 8, { s: 1 });
  crate(9.95, 24.5, -4, { s: 0.9, kind: 'supply' });
  crate(9.9, 23.4, 32, { s: 0.6, kind: 'wood' });
  barrel(9.3, 28.8);
  barrel(9.15, 29.5);
  barrelDown(9.7, 30.2, 20);
  dumpster(12.8, 26.3, 90, { open: false, color: '#2f4150' }); // clear of the bar's door
  // bar of the Г
  dumpster(17.6, 9.35, 0, { open: true, color: '#54321f' });
  heap(20.4, 9, 0.85, { squash: 0.62 });
  barrel(16, 6.5);
  barrel(16.7, 6.45);
  heap(12.6, 6.5, 0.6, { squash: 0.7 });
  crate(29.6, 6.8, 6, { s: 1 });
  crate(30.7, 6.75, -5, { s: 0.8, kind: 'supply' });
  heap(34.6, 8, 0.7, { squash: 0.7 });
  barrelDown(32.6, 8.1, 12);
  heap(39.1, 8.7, 0.8, { squash: 0.55 });
  crate(36.2, 6.1, 3, { s: 0.9 });
  // by the power tap, which stays: it is wired in, and so is the dispenser
  barrel(22.6, 4.5);
  barrel(25.5, 4.5);
  barrel(25.5, 5.3, { color: '#7a6a2a' });
  // inside the dead module
  crate(25.85, 10.35, 12, { s: 0.8 });
  barrelDown(31.05, 12.55, 75);
  heap(30.3, 10.6, 0.55);
  // somebody sleeps in the dead module
  movable('bed', 'Лежанка', art.bed(25.78, 11.92, 88), [25.78, 11.92]);
  return { fire, fixed: g(art.generator(24, 5, 0) + art.vendingMachine(19.2, 6.92, 0), { filter: 'url(#propWeather)' }) };
}

/** Back doors, over the roof edge so their frames show from above. */
function paintDoors() {
  const a = art;
  for (const [x, y] of [[8.5, 7.72], [8.05, 8.05], [8.92, 7.2]]) pieces.stool(x, y);
  const leafColor = { steel: '#868d91', rust: '#94592b', hatch: '#548086', wood: '#5e4230', red: '#7a2c40' };
  for (const { a: from, b: to, kind = 'steel', padlock, outside } of DOORS) {
    const piece = movable('door', 'Дверь', a.doorLeaf(from, to, { color: leafColor[kind], lock: padlock, hazard: kind === 'hatch' }), [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]);
    piece.litAt = outside;
  }
  const frames = DOORS.filter((d) => d.notch).map(({ x, y, facing, width, kind, lamp }) => a.doorFrame(x, y, facing, { width, depth: DOOR_NOTCH, front: DOOR_FRONT, kind, lamp })).join('');
  return g(frames, { filter: 'url(#propWeather)' });
}

/** Scrap fence across the east end of the alley, with a gap someone cut in it. */
function paintFence() {
  const x = 37.8 * M;
  const piece = (y1, y2) => rect(x - 6, y1 * M, 12, (y2 - y1) * M, { fill: 'url(#chain)', stroke: '#0c0d0e', 'stroke-width': 2 });
  let s = piece(5.5, 6.9) + piece(8.1, 9.3);
  for (const y of [5.6, 6.9, 8.1, 9.2]) s += circle(x, y * M, 9, { fill: '#3a3e40', stroke: '#0a0a0b', 'stroke-width': 3 });
  s += place(x - 18, 6.1 * M, 3, rect(-12, -44, 24, 88, { fill: '#70401f', stroke: '#0c0a08', 'stroke-width': 3 }));
  s += place(x + 14, 8.7 * M, -4, rect(-12, -38, 24, 76, { fill: '#59605f', stroke: '#0c0a08', 'stroke-width': 3 }));
  return g(s, { filter: 'url(#ds)' });
}

/* ------------------------------------------------------------------ *
 *  Structures                                                         *
 * ------------------------------------------------------------------ */

const FILLER_D = `M-300 -300H${W + 300}V${H + 300}H-300Z${openD}`;

/** The low roofscape: everything that is not floor, a patchwork of owners. */
function paintRoofs() {
  const clip = art.uid('filler');
  art.defs.push(`<clipPath id="${clip}"><path d="${FILLER_D}" clip-rule="evenodd"/></clipPath>`);
  const blocks = splitBlocks(-0.5, -0.5, WIDTH + 1, HEIGHT + 1, rng).filter((b) => {
    const corners = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h], [b.x + b.w / 2, b.y + b.h / 2]];
    return !corners.every(isFloor);
  });
  blocks.sort(() => rng.next() - 0.5);
  return { blocks, svg: g(rect(0, 0, W, H, { fill: '#17130f' }) + blocks.map((b) => art.roofBlock(b)).join(''), { 'clip-path': `url(#${clip})`, filter: 'url(#roofWeather)' }) };
}

/** Roof clutter: vents, tanks, lights where people live. */
function paintRoofClutter(blocks) {
  const taken = [];
  const free = (p, r) => !isOpen(p) && distToPoly(p, open) > r + 0.15
    && !footprints.some((f) => pointInPoly(p, f) || distToPoly(p, f) < r)
    && Math.hypot(p[0] - POD.x, p[1] - POD.y) > POD.r + r
    && !taken.some(([x, y, tr]) => Math.hypot(p[0] - x, p[1] - y) < tr + r);
  let out = '';
  for (const b of blocks) {
    for (let i = 0, n = rng.int(1, 4); i < n; i++) {
      const p = [b.x + rng.range(0.5, b.w - 0.5), b.y + rng.range(0.5, b.h - 0.5)];
      const kind = rng.weighted({ vent: 4, ac: 3, tank: 2, dish: 0.8, mast: 1 });
      const r = { vent: 0.35, ac: 0.6, tank: 0.7, dish: 0.8, mast: 0.3 }[kind];
      if (!free(p, r)) continue;
      taken.push([p[0], p[1], r]);
      if (kind === 'vent') out += art.vent(p[0], p[1], rng.range(0.2, 0.34));
      else if (kind === 'ac') out += art.acUnit(p[0], p[1], rng.pick([0, 90, 180]) + rng.jitter(5));
      else if (kind === 'tank') out += art.tank(p[0], p[1], rng.range(0.42, 0.66));
      else if (kind === 'dish') out += art.dish(p[0], p[1], rng.range(0.5, 0.75));
      else out += art.mast(p[0], p[1], rng.range(1.2, 2.2));
    }
  }
  return out;
}

const shadowOf = (shape, height) => g(shape, { transform: `translate(${height * 11} ${height * 14})`, opacity: 0.62 });

/** A dark silhouette of a rotated box, for cast shadows. */
const boxSilhouette = ({ x, y, len = 6, dia = 2.44, rot = 0, rx = 0 }) => place(x * M, y * M, rot, rect(-len * 50, -dia * 50, len * M, dia * M, { fill: '#000', rx }));

function paintContainers() {
  const shadows = g(CONTAINERS.map((c) => boxSilhouette(c)).join(''), { filter: 'url(#shadowBlur)' });
  return { shadow: shadowOf(shadows, 1.6), body: g(CONTAINERS.map((c) => art.container(c)).join(''), { filter: 'url(#roofWeather)' }) };
}

/** Where the dead module's ribs end: wires across the bay tie to them, there is no wall there. */
const RIB_TIPS = [];

function paintHabs() {
  const clip = art.uid('dead');
  const silhouette = (h) => boxSilhouette({ ...h, rx: h.dia * 30 });
  const silhouettes = HABS.map(silhouette).join('') + g(silhouette(DEAD_MODULE), { 'clip-path': `url(#${clip})` }) + circle(POD.x * M, POD.y * M, POD.r * M, { fill: '#000' });
  // the dead module's north flank is gone: a torn line runs along the back of the bay
  const tear = [[24.6, 9.4]];
  for (let x = 24.8; x < 32; x += 0.46) tear.push([x, 13.05 + rng.jitter(0.34)]);
  tear.push([32.2, 9.4]);
  // the hole through to the yard takes the skin from the tear to the south flank
  const [tearWest, tearEast] = [tear.filter(([x]) => x < BREACH.west), tear.filter(([x]) => x > BREACH.east)];
  const torn = [...tearWest, ...breachWest, [BREACH.west, 17.2], [BREACH.east, 17.2], ...breachEastUp, ...tearEast];
  art.defs.push(`<clipPath id="${clip}"><path clip-rule="evenodd" d="M2000 700H4200V2000H2000Z${polyPath(torn)}"/></clipPath>`);

  // the hull's own frames, running on past the torn skin: they start under it, so it is drawn after them
  const iron = (d, w, tone) => svgPath(d, { fill: 'none', stroke: '#0b0a09', 'stroke-width': w + 7, 'stroke-linecap': 'round' })
    + svgPath(d, { fill: 'none', stroke: tone, 'stroke-width': w, 'stroke-linecap': 'round' })
    + svgPath(d, { fill: 'none', stroke: '#fff', 'stroke-width': 3, opacity: 0.16, transform: 'translate(-4 0)' });
  const inBreach = (x) => x > BREACH.west && x < BREACH.east;
  const ribD = [26.3, 27.5, 28.7, 29.9, 31.1].map((x) => {
    const tip = [x + rng.jitter(0.06), 9.75 + rng.next() * 0.9];
    RIB_TIPS.push(tip);
    const foot = inBreach(x) ? 13.7 + tornRng.next() * 0.8 : 14; // snapped short over the hole, under the skin elsewhere
    return `M${(x + (inBreach(x) ? tornRng.jitter(0.1) : 0)) * M} ${foot * M}L${tip[0] * M} ${tip[1] * M}`;
  });
  // what is left of those ribs on the yard side, and the stringers sticking out of the hole's sides
  const stumps = [27.5, 28.7, 29.9].map((x) => ({ foot: [x * M, 16.55 * M], top: [(x + tornRng.jitter(0.14)) * M, (15.35 + tornRng.next() * 0.5) * M] }));
  const stumpD = stumps.map(({ foot, top }) => `M${foot[0]} ${foot[1]}L${top[0]} ${top[1]}`);
  const stubD = [];
  for (const y of [14.2, 15.3]) {
    stubD.push(`M${(BREACH.west - 0.5) * M} ${y * M}L${(BREACH.west + 0.4 + tornRng.next() * 0.5) * M} ${(y + tornRng.jitter(0.1)) * M}`);
    stubD.push(`M${(BREACH.east + 0.5) * M} ${(y + 0.2) * M}L${(BREACH.east - 0.4 - tornRng.next() * 0.5) * M} ${(y + 0.2 + tornRng.jitter(0.1)) * M}`);
  }
  const stringers = [[26.3, 11.5, 28.7, 11.55], [29.9, 11, 31.1, 11.05]].map(([x1, y1, x2, y2]) => iron(`M${x1 * M} ${y1 * M}L${x2 * M} ${y2 * M}`, 9, '#463226')).join('');
  const ribs = stringers + ribD.map((d) => iron(d, 17, rng.pick(['#553a2a', '#4d3527', '#5e3f2c']))).join('') + [...stumpD, ...stubD].map((d) => iron(d, 15, tornRng.pick(['#553a2a', '#4d3527', '#5e3f2c']))).join('');
  const [castX, castY] = [26, 34];
  const blackLine = (d) => svgPath(d, { fill: 'none', stroke: '#000', 'stroke-width': 18 });
  const ribShadow = g([...ribD, ...stubD].map(blackLine).join(''), { transform: `translate(${castX} ${castY})`, opacity: 0.5, filter: 'url(#b4)' })
    + g(stumps.map(({ foot, top }) => blackLine(`M${foot[0]} ${foot[1]}L${top[0] + castX} ${top[1] + castY}`)).join(''), { opacity: 0.5, filter: 'url(#b4)' });
  const tornEdge = [linePath([...tearWest.slice(1), ...breachWest, [BREACH.west, 16.5]]), linePath([[BREACH.east, 16.5], ...breachEastUp, ...tearEast.slice(0, -1)])]
    .map((edge) => svgPath(edge, { fill: 'none', stroke: '#070706', 'stroke-width': 8 }) + svgPath(edge, { fill: 'none', stroke: '#a89a86', 'stroke-width': 2.4, opacity: 0.5, transform: 'translate(0 6)' })).join('');

  const pod = art.dome({ x: POD.x, y: POD.y, r: POD.r, paint: '#6a5a4a', crown: false });
  const habs = art.habModule(HABS[0]) + art.habModule(HABS[1]) + art.habModule(HABS[2]);
  const dead = g(art.habModule(DEAD_MODULE), { 'clip-path': `url(#${clip})` });
  return {
    shadow: shadowOf(g(silhouettes, { filter: 'url(#shadowBlur)' }), 2.6),
    ribShadow,
    body: g(habs + ribs + dead + tornEdge + pod, { filter: 'url(#roofWeather)' }),
    solid: g(habs + dead + pod, { filter: 'url(#roofWeather)' }),
  };
}

/** The walkway over the alley's east end. */
const CATWALK = { ends: [[36.4, 4.6], [36.8, 9.9]], w: 0.7 };

/** Sheds and tanks people added on top of the big modules. */
function paintModuleTops() {
  const sheds = [
    { x: 17.6, y: 17.4, w: 3.2, h: 2.6, rot: 5 }, { x: 18.2, y: 25.6, w: 3.4, h: 3, rot: -3 }, { x: 0.6, y: 15, w: 3, h: 2.4, rot: 4 },
    { x: 29.2, y: 0.6, w: 3.4, h: 2.8, rot: -6 }, { x: 34.6, y: 12.6, w: 3, h: 2.5, rot: 7 },
    { x: 15.6, y: 19.6, w: 2.2, h: 2.2, rot: 2 }, { x: 22.4, y: 25.8, w: 2.4, h: 1.8, rot: -8 },
  ];
  const a = art;
  const shedPaint = sheds.map((b) => g(a.roofBlock({ ...b, style: a.rng.chance(0.7) ? 'corrugated' : 'plates' }), { transform: `rotate(${b.rot} ${(b.x + b.w / 2) * M} ${(b.y + b.h / 2) * M})` })).join('');
  const joints = [
    [16.3, 15.1, 1.6, 0.9, 12], [22.5, 15.8, 1.4, 1, -9], [23.2, 11.9, 1.1, 1.5, 4], [14.2, 20, 1.2, 0.8, 3],
    [36.5, 15.1, 1.6, 1, 8], [5.4, 15, 0.9, 1.6, -3], [5.5, 24.4, 1, 1.8, 4], [26.4, 4, 1.2, 0.5, 2], [38.2, 15.8, 1.1, 0.8, -6],
  ].map(([x, y, w, h, r]) => a.weldPlate(x, y, w, h, r)).join('');
  const links = a.catwalk([4.8, 23.6], [8.3, 22.2], { w: 0.7 }) + a.catwalk(...CATWALK.ends, { w: CATWALK.w, height: 3.4 });
  const mains = a.pipe([[4.7, 18.1], [4.9, 18.1]], { w: 12, color: '#70401f' });
  return g(shedPaint, { filter: 'url(#roofWeather)' }) + g(joints, { filter: 'url(#roofWeather)' }) + mains + links
    + a.tank(20.2, 20.9, 0.62) + a.acUnit(20.8, 24.2, 88) + a.vent(21.2, 19.4)
    + a.tank(36.6, 11.4, 0.5) + a.acUnit(26, 15, 0) + a.vent(23.7, 14.4)
    + a.vent(1.4, 25) + a.acUnit(3.2, 26.2, 90) + a.tank(2.6, 12.9, 0.5)
    + a.dish(38.2, 2.2, 0.7) + a.vent(26.8, 2.6) + a.acUnit(36.9, 3.5, 0);
}

/* ------------------------------------------------------------------ *
 *  Overhead                                                           *
 * ------------------------------------------------------------------ */

/** A wire end over the floor moves out to the nearest roof: nothing ties off in mid-air. */
function onRoof(p, reach = 0.26) {
  if (!isFloor(p) && distToPoly(p, alley) >= reach) return p;
  const edge = closestOnPoly(p, alley);
  const dist = Math.hypot(p[0] - edge[0], p[1] - edge[1]) || 1;
  const out = isFloor(p) ? 1 : -1; // from the floor: on past the edge; from a roof too close to it: back off it
  return [edge[0] + ((edge[0] - p[0]) / dist) * reach * out, edge[1] + ((edge[1] - p[1]) / dist) * reach * out];
}

function paintOverhead() {
  const a = art;
  // wire webs across both legs, thick around the power tap
  for (let x = 12.5; x < 40; x += rng.range(1.2, 3.2)) {
    const y1 = x > 22 && x < 26 ? 4 : 5.8;
    const north = onRoof([x + rng.jitter(0.5), y1 - 0.3]);
    const overBay = x > 25.2 && x < 31.6;
    const south = overBay ? RIB_TIPS.reduce((best, tip) => (Math.abs(tip[0] - x) < Math.abs(best[0] - x) ? tip : best)) : onRoof([x + rng.jitter(1.4), 10.1]);
    a.cable(north, south, { sag: rng.range(0.1, 0.5), w: rng.range(2.4, 4.2) });
  }
  for (let y = 11.5; y < 30; y += rng.range(1.4, 3.4)) a.cable(onRoof([8.3, y + rng.jitter(0.5)]), onRoof([13, y + rng.jitter(1.2)]), { sag: rng.range(0.1, 0.5), w: rng.range(2.4, 4.2) });
  for (const end of [[21.6, 3.2], [20, 5.6], [19, 10.2], [27.3, 3.6], [29, 5.8], [24, 9.8], RIB_TIPS[0]]) a.cable([24, 5], end, { sag: 0.35, w: 4.4, height: 2 });

  a.lampLine(onRoof([12.8, 6]), onRoof([21.8, 6.6]), 4, '#ffc27a', { sag: 0.9 });
  a.lampLine(onRoof([8.8, 12.2]), onRoof([8.8, 17.2]), 3, '#ffc27a', { sag: 0.3 });
  a.lampLine(onRoof([12.7, 20.4]), onRoof([9.4, 25.6]), 3, '#ffc27a', { sag: 0.4 });
  a.lampLine(onRoof([26.2, 6.1]), onRoof([33, 6.2]), 3, '#ffc27a', { sag: 0.9 });

  a.laundry(onRoof([11, 5.8]), onRoof([12.6, 10]), { count: 5 });
  a.laundry(onRoof([8.7, 25]), onRoof([12.9, 25.8]), { count: 6 });
  a.laundry(onRoof([19.2, 6.5]), onRoof([20.2, 9.7]), { count: 4 });

  // a fat pipe bridging the alley overhead
  const bridge = a.pipe([[34.2, 4.6], [34.2, 9.8]], { w: 26, color: '#70401f' }) + a.pipe([[34.62, 4.6], [34.62, 9.8]], { w: 15, color: '#59605f', brackets: false });
  const shadow = g(svgPath(linePath([[34.2, 4.6], [34.2, 9.8]]), { stroke: '#000', 'stroke-width': 30, opacity: 0.5, transform: 'translate(44 58)' }), { filter: 'url(#b8)' });

  return { shadow: g(a.over.shadow.join(''), { filter: 'url(#wireBlur)' }) + shadow, body: a.over.body.join('') + bridge };
}

function paintWallPipes() {
  return art.pipe([[11, 6.16], [14.1, 6.16], [14.1, 5.9]], { w: 13, color: '#59605f' }) // through the wall and round the door of the «24»
    + art.pipe([[15.9, 5.9], [15.9, 6.16], [17, 6.16], [17, 6.62], [22.1, 6.62], [22.1, 4.2], [23.2, 4.2]], { w: 13, color: '#59605f' })
    + art.pipe([[12.3, 10.2], [12.3, 15]], { w: 11, color: '#70401f' })
    + art.pipe([[8.42, 18], [8.42, 12.3]], { w: 11, color: '#3f5f66', brackets: true })
    + art.pipe([[19, 9.62], [25, 9.62]], { w: 10, color: '#70401f' });
}

/* ------------------------------------------------------------------ *
 *  Light                                                              *
 * ------------------------------------------------------------------ */

/** `fire` is the barrel piece: its flames move with it, by night and by day it is a different picture. */
function paintSigns(fire) {
  const a = art;
  // the noodle stall in the drop pod: a board on its crown, a pink ring round its open side
  const board = place(4.55 * M, 4.95 * M, -8, rect(-22, -22, 300, 100, { fill: '#0c0d10', stroke: '#2a2c30', 'stroke-width': 5, rx: 6 }));
  a.neonText('ЛАПША', 4.55, 4.95, 0.56, NEON.pink, -8);
  const ring = [];
  for (let d = 4; d <= 76; d += 6) ring.push([POD.x + Math.cos((d * Math.PI) / 180) * (POD.r - 0.1), POD.y + Math.sin((d * Math.PI) / 180) * (POD.r - 0.1)]);
  a.neonLine(ring, NEON.pink);
  a.neonText('БАР', 14.3, 26.75, 0.62, NEON.cyan, 90); // turned a quarter: the letters stand on the strip below
  a.neonLine([[13.5, 26.4], [13.5, 28.3]], NEON.cyan, { w: 6 });
  a.neonLine([[8.5, 26.05], [8.5, 27.15]], NEON.green, { w: 5 });
  a.neonText('РЕМОНТ', 8.16, 27.15, 0.26, NEON.green, -90); // the letters stand on the strip, like the bar's
  a.neonText('24', 14.62, 5, 0.34, NEON.amber, 0); // over the door's frame

  // fire in the barrel
  const [fx, fy] = [9.35 * M, 8.05 * M];
  const embers = svgPath(blobPath(fx, fy, 24, rng, { points: 7, wobble: 0.4 }), { fill: '#ff8a2a' });
  fire.lit = {
    night: circle(fx, fy, 60, { fill: '#ff7a1a', opacity: 0.4, filter: 'url(#b16)' }) + embers + svgPath(blobPath(fx - 2, fy, 13, rng, { points: 6, wobble: 0.4 }), { fill: '#ffe08a' }),
    day: g(embers, { opacity: 0.45 }) + svgPath(blobPath(fx + 34, fy + 44, 40, rng, { squash: 0.6, rot: 0.9 }), { fill: '#8b8378', opacity: 0.16, filter: 'url(#b16)' }),
  };

  // the generator's status lights
  for (const [x, y, c] of [[24.6, 4.5, NEON.green], [24.85, 4.5, NEON.green], [25.1, 4.5, '#ff4040']]) a.fit('ground', circle(x * M, y * M, 18, { fill: c, opacity: 0.45, filter: 'url(#b8)' }) + circle(x * M, y * M, 5, { fill: c }), circle(x * M, y * M, 5, { fill: c }));

  a.addLight(11, 29.6, 8.6, NEON.cyan, { strength: 1, tint: 0.42 });
  a.addLight(9, 30.4, 4.6, NEON.pink, { strength: 0.6, tint: 0.3 });
  a.addLight(13.3, 28.4, 4.2, NEON.cyan, { strength: 0.9, tint: 0.34 });
  a.neonLine([[12.02, 18.3], [12.02, 19.9]], NEON.pink, { w: 5 });
  a.addLight(11.4, 19.1, 3.2, NEON.pink, { strength: 0.8, tint: 0.24 });
  a.addLight(8, 7.6, 5.4, NEON.pink, { strength: 1, tint: 0.3 });
  a.addLight(9.35, 8.05, 3.6, '#ff8a2a', { strength: 1, tint: 0.34 });
  a.addLight(24.2, 5.8, 3, NEON.green, { strength: 0.6, tint: 0.12 });
  a.addLight(28.2, 11.4, 4.2, NEON.amber, { strength: 1, tint: 0.24 });
  a.bulb(28.4, 10.4, '#ffc27a', { r: 7, reach: 3, strength: 0.7 });
  a.addLight(41, 7.4, 7, '#6e7bff', { strength: 0.9, tint: 0.24 });
  a.addLight(33, 30.8, 2.8, '#6e7bff', { strength: 0.75, tint: 0.2 }); // the street, on the far side of the fence
  const [lockX, lockY] = [33.7 * M, FENCE_Y * M];
  a.fit('ground', circle(lockX, lockY, 16, { fill: '#ff3030', opacity: 0.5, filter: 'url(#b8)' }) + circle(lockX, lockY, 3.6, { fill: '#ff5a50' }), circle(lockX, lockY, 3.6, { fill: '#6a2420' }));
  return board;
}

/* ------------------------------------------------------------------ *
 *  The yard                                                           *
 * ------------------------------------------------------------------ */

/** Thick dust, a dead crawler, the stripped dome. Nothing here is lit and nobody stays. */
function paintYard() {
  const a = art;
  const clip = a.uid('yard');
  a.defs.push(`<clipPath id="${clip}"><path d="${yardD}"/></clipPath>`);
  const inYard = (p) => pointInPoly(p, yard) || distToPoly(p, yard) <= 1;
  const { slabs, details } = paintSlabs(inYard, { missing: 0.16 });
  const ruin = a.domeRuin(DOME);

  let grime = svgPath(openD, { fill: 'none', stroke: '#1b1510', 'stroke-width': 120, opacity: 0.5, filter: 'url(#aoBlur)' });
  for (const [x, y, r] of [[27.2, 22.4, 80], [26.9, 21.7, 46]]) grime += svgPath(blobPath(x * M, y * M, r, rng, { squash: 0.7 }), { fill: '#260d0a', opacity: 0.5, filter: 'url(#b8)' }); // nobody cleaned this up
  const floor = g(rect(21.5 * M, 15.5 * M, 15.5 * M, 15.5 * M, { fill: '#2e2a24' }) + slabs + details + ruin.deck + grime, { 'clip-path': `url(#${clip})`, filter: 'url(#groundWeather)' });

  for (const [x, y, r] of [[24.3, 17.3, 0.6], [35, 27.7, 0.52], [29.2, 27.9, 0.56], [35.3, 17.3, 0.42], [23.6, 24.9, 0.42]]) {
    pieces.heap(x, y, r, { squash: 0.75, mix: { scrap: 5, rebar: 2, box: 1.4, bag: 1, tire: 0.4 } });
  }
  // the lane is shut: a fence wall to wall and a door with a padlock, the only other way in
  const fence = a.scrapFence([31.2, FENCE_Y], [34.8, FENCE_Y], { gap: [1.1, 2.5] });
  const fixed = g(ruin.footing + fence.body, { filter: 'url(#propWeather)' });
  movable('wreck', 'Вездеход', a.crawlerWreck(24.25, 21.6, 96));
  pieces.barrel(27.4, 17.5, { color: '#3c2a1c', lid: false, r: 0.34 });
  pieces.barrelDown(26.3, 18.2, 40);
  // somebody's goods, under the only skin left
  pieces.crate(33.1, 20.9, 8, { s: 1, kind: 'supply' });
  pieces.crate(32.6, 19.9, -6, { s: 0.8, kind: 'supply' });
  pieces.crate(31.7, 20.6, 14, { s: 0.7, kind: 'wood' });

  // a handcart's ruts from the door to the goods, boots from the hole
  const rut = { fill: 'none', stroke: '#3f2415', 'stroke-width': 12, 'stroke-dasharray': '20 7', opacity: 0.42 };
  const ruts = ['M3268 3040C3280 2760 3370 2600 3280 2200', 'M3332 3040C3344 2760 3434 2600 3344 2200'].map((d) => svgPath(d, rut)).join('');
  const walked = [[28.8, 16.5], [29.1, 18], [30.2, 19.4], [31.4, 20.3], [32.1, 21.2]];
  let boots = '';
  for (let i = 0; i < walked.length - 1; i++) {
    const [[ax, ay], [bx, by]] = [walked[i], walked[i + 1]];
    const len = Math.hypot(bx - ax, by - ay);
    const ang = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    for (let t = 0, side = 1; t < len; t += 0.36, side = -side) {
      boots += place((ax + ((bx - ax) * t) / len) * M, (ay + ((by - ay) * t) / len) * M, ang, svgPath('M-11 0a11 5 0 1 0 22 0a11 5 0 1 0 -22 0', { fill: '#3f2415', opacity: 0.5, transform: `translate(0 ${side * 9})` }));
    }
  }
  return { floor, litter: a.litter([yard], 90), fixed, skinQuads: ruin.skinQuads, tracks: g(ruts + boots, { 'clip-path': `url(#${clip})` }), frame: g(ruin.frame, { filter: 'url(#roofWeather)' }), shadow: g(ruin.shadow + fence.shadow, { opacity: 0.5, filter: 'url(#b4)' }) };
}

/** The floor of the hole: the module's deck where the skin came off. What fell from it, kicked to the sides, are pieces. */
function paintBreach() {
  const clip = art.uid('breach');
  art.defs.push(`<clipPath id="${clip}"><path d="${breachD}"/></clipPath>`);
  let deck = rect((BREACH.west - 0.5) * M, 12.9 * M, (BREACH.east - BREACH.west + 1) * M, 3.7 * M, { fill: '#33332f' });
  for (let x = 25.2; x < 31.6; x += 1.6) deck += rect(x * M + 3, 12.9 * M, 1.6 * M - 6, 3.7 * M, { fill: shade('#47473f', rng.jitter(0.1)) });
  for (let i = 0; i < 6; i++) deck += art.crackPx(rng.range(BREACH.west, BREACH.east) * M, rng.range(13.2, 16.2) * M, rng.range(0, 360), rng.range(60, 150));
  for (const [x, y, r] of [[BREACH.west + 0.3, 14.7, 0.28], [BREACH.west + 0.25, 15.9, 0.24], [BREACH.east - 0.3, 14, 0.3], [BREACH.east - 0.25, 15.6, 0.26]]) {
    pieces.heap(x, y, r, { squash: 1.3, mix: { scrap: 6, rebar: 2 } });
  }
  return g(deck, { 'clip-path': `url(#${clip})`, filter: 'url(#propWeather)' });
}

/** Sheets sticking out over the alley: what tokens walk under on the way past. */
function paintEaves() {
  const eaves = [
    [[18.8, 10], [15.7, 10], 0.75], [[26.7, 6.2], [29.2, 6.2], 0.85], [[12.8, 23.3], [12.8, 24.95], 0.65], [[8.6, 16.9], [8.6, 13.9], 0.7], [[40.4, 9.2], [36.5, 9.2], 0.8],
  ].map(([from, to, depth]) => art.eave(from, to, depth));
  return { shadow: g(eaves.map((e) => e.shadow).join(''), { opacity: 0.5, filter: 'url(#b8)' }), body: g(eaves.map((e) => e.body).join(''), { filter: 'url(#roofWeather)' }), quads: eaves.map((e) => e.quad) };
}

/* ------------------------------------------------------------------ *
 *  Interiors                                                          *
 * ------------------------------------------------------------------ */

/** Warm, cold, seedy: the three kinds of lamp under these roofs. */
const LAMP = { warm: '#ffc27a', cold: '#cfe6ff', red: '#ff5a7a' };

/** The noodle stall's awning over its hatch, on the roofs layer. */
function paintAwning() {
  const stripes = [];
  for (let d = 18, i = 0; d < 72; d += 9, i++) stripes.push(svgPath(polyPath(podSector(2.32, 2.82, d, d + 9)), { fill: i % 2 ? '#d6c9b0' : '#8a2c4a', stroke: '#0b0b0c', 'stroke-width': 3 }));
  const outline = polyPath(podSector(2.32, 2.82, 18, 72));
  return { body: g(stripes.join(''), { filter: 'url(#roofWeather)' }), shadow: g(svgPath(outline, { fill: '#000' }), { transform: 'translate(20 27)', opacity: 0.5, filter: 'url(#b8)' }) };
}

function paintNoodleStall() {
  const a = art;
  const counter = svgPath(polyPath(podSector(1.6, 2.32, 14, 76)), { fill: '#33261a', stroke: '#0b0b0c', 'stroke-width': 3 }) + svgPath(polyPath(podSector(1.68, 2.26, 16, 74)), { fill: '#8c9092' });
  const stove = a.stove(4.55, 5.6, 90);
  const shelf = a.shelf([4.95, 4.05], [7.25, 4.05], { goods: ['#b0894c', '#a8322a', '#6a7a4c', '#d6c9b0'] });
  const bowls = [18, 30, 44, 58, 70].map((d) => {
    const [x, y] = onPod(1.96, d);
    return circle(x * M, y * M, 10, { fill: '#d6c9b0', stroke: '#0b0b0c', 'stroke-width': 2 }) + circle(x * M, y * M, 6, { fill: '#b0894c' });
  }).join('');
  pieces.stool(6.05, 6.1, { seat: '#5a5f63' });
  pieces.sack(4.75, 6.75, 20);
  pieces.sack(5, 7.15, -30);
  pieces.crate(7.45, 4.6, 12, { s: 0.5, kind: 'wood' });
  return { fixed: counter + stove.body + shelf + bowls, lit: stove.lit, lamps: [{ x: 6, y: 5.6, r: 2.8, color: '#ffb38a', tint: 0.26 }] };
}

function paintBar() {
  const a = art;
  // frames of the hull across the floor, at the hull's own spacing
  let frames = '';
  for (let u = -6; u < 7.8; u += 2.2) frames += svgPath(linePath([K(u, -BAR_HALF), K(u, BAR_HALF)]), { fill: 'none', stroke: '#17140f', 'stroke-width': 10, opacity: 0.55 });
  const bottles = ['#3f8a5a', '#a8622a', '#c9b37a', '#7a2c28', '#3f5f88', '#b7bcbe'];
  const top = { top: '#7a5a3a' };
  const counter = a.counter(K(BAR_PARTITION + 0.15, BAR_COUNTER_V), K(2.85, BAR_COUNTER_V), 0.5, top) + a.counter(K(2.6, BAR_COUNTER_V + 0.25), K(2.6, -BAR_HALF), 0.5, top);
  const backShelf = a.shelf(K(BAR_PARTITION + 0.4, -2.54), K(2.3, -2.54), { goods: bottles, depth: 0.32, step: 16 });
  const taps = [-1.9, -1.4, -0.9].map((u) => place(...K(u, BAR_COUNTER_V).map((v) => v * M), 86, rect(-6, -6, 12, 12, { fill: '#b7bcbe', stroke: '#0b0b0c', 'stroke-width': 2 }))).join('');
  const jukebox = a.jukebox(...K(4.4, 2.42), 86 - 90);

  for (const u of [-2.6, -1.6, -0.6, 0.4, 1.4]) pieces.stool(...K(u, -0.82), { seat: '#3a2e38' });
  for (const [u, v] of [[-2.3, 1.45], [0.4, 1.5], [3.1, 1.3]]) {
    pieces.table(...K(u, v));
    for (const [du, dv, rot] of [[-0.72, 0, 180], [0.72, 0, 0], [0, -0.72, 90]]) pieces.chair(...K(u + du, v + dv), rot + 86 + 90);
  }
  pieces.pool(...K(5.2, -1.15), 86);
  // back room: drink and whatever came with it
  for (const [u, v] of [[-6.1, 1.1], [-6.1, 1.7], [-5.5, 1.9], [-5.5, 1.3], [-4.9, 2]]) pieces.keg(...K(u, v));
  pieces.crate(...K(-4.6, 0.9), 6, { s: 0.8, kind: 'wood' });
  pieces.crate(...K(-6.5, -0.7), -8, { s: 0.7, kind: 'supply' });
  pieces.barrel(...K(-5.6, -1.6), { color: '#6a3a22' });

  const lamps = [
    { x: K(-1, -1.1)[0], y: K(-1, -1.1)[1], r: 3, color: LAMP.warm, tint: 0.2 },
    ...[[-2.3, 1.45], [0.4, 1.5], [3.1, 1.3]].map(([u, v]) => ({ x: K(u, v)[0], y: K(u, v)[1], r: 2.3, color: LAMP.warm, tint: 0.2 })),
    { x: K(5.2, -1.15)[0], y: K(5.2, -1.15)[1], r: 2.4, color: '#bfe6c8', tint: 0.16 },
    { x: K(4.4, 2.2)[0], y: K(4.4, 2.2)[1], r: 1.5, color: '#ff5aa8', tint: 0.22, strength: 0.6 },
    { x: 15.2, y: 29.1, r: 2.1, color: NEON.cyan, tint: 0.18 },
    { x: K(-5.3, 0)[0], y: K(-5.3, 0)[1], r: 2.8, color: LAMP.warm, tint: 0.12, strength: 0.8 },
  ];
  return { fixed: frames + counter + backShelf + taps + jukebox.body, lit: jukebox.lit, lamps };
}

function paintWorkshop() {
  const a = art;
  const tools = ['#8d9394', '#a8622a', '#59605f', '#3f5f66'];
  const fixed = a.shelf([5.3, 25.62], [8.05, 25.62], { goods: tools, depth: 0.24 }) + a.workbench(6.55, 26.12, 0) + a.lathe(5.5, 28.6, 90)
    + a.shelf(A(3.5, 1.58), A(7.1, 1.58), { goods: ['#3f5f66', '#59605f', '#7a2c28'], depth: 0.3 });
  pieces.cart(6.45, 27.35, 8);
  pieces.engine(6.65, 29.05, -12);
  pieces.heap(7.88, 29.42, 0.38, { squash: 0.9, mix: { scrap: 6, rebar: 2, tire: 0.6 } });
  pieces.barrel(5.5, 29.5, { color: '#2c3b34' });
  pieces.crate(7.75, 26.75, 8, { s: 0.6, kind: 'supply' });
  // the stuff the module is named for, and the rest of the gas
  for (let i = 0; i < 6; i++) pieces.bottle(1.1 + i * 0.5, 24.72, i % 3 === 2 ? '#7a2c28' : '#59605f');
  for (let i = 0; i < 5; i++) pieces.bottle(1.35 + i * 0.5, 25.14, i % 2 ? '#3f5f66' : '#59605f');
  pieces.crate(3.75, 27.8, -6, { s: 0.9, kind: 'supply' });
  pieces.crate(2.7, 27.85, 10, { s: 0.7, kind: 'wood' });
  pieces.barrelDown(1.35, 27.6, 80);
  const lamps = [{ x: 6.5, y: 26.5, r: 2.7, color: LAMP.cold, tint: 0.14 }, { x: 6.6, y: 28.7, r: 2.6, color: LAMP.warm, tint: 0.14 }, { x: 2.4, y: 26.2, r: 3, color: LAMP.cold, tint: 0.08, strength: 0.75 }];
  return { fixed, lit: '', lamps };
}

function paintBrothel() {
  const a = art;
  const desk = a.counter([14, 4.25], [16.35, 4.25], 0.42, { top: '#5a2c34', edge: '#2a1218' }) + a.counter([16.1, 4.3], [16.1, 3.2], 0.42, { top: '#5a2c34', edge: '#2a1218' });
  const rack = a.shelf([13.45, 3.38], [14.5, 3.38], { goods: ['#7a2c28', '#c9b37a', '#a8622a'], depth: 0.24 });
  const fixed = desk + rack + a.basin(19.1, 5.85, 180);
  const blanket = { frame: '#3a2a22', pillow: '#c9b8a8', blanket: '#6e2840' };
  pieces.sofa(13.75, 5.3, 180, { len: 0.95, color: '#6e2840' });
  pieces.sofa(16.25, 5.3, 180, { len: 0.95, color: '#6e2840' });
  pieces.rug(15, 4.95, 0, { w: 1.1, h: 0.9, color: '#6a3a22' });
  pieces.bed(11.8, 4.15, 90, blanket);
  pieces.crate(12.6, 3.35, 4, { s: 0.38, kind: 'wood' });
  pieces.rug(12.4, 5.05, 0, { w: 0.9, h: 0.7 });
  pieces.bed(18.72, 4, 90, { ...blanket, blanket: '#4a2446', s: 1.35 });
  pieces.chair(17.45, 3.55, 150, { seat: '#6e2840' });
  pieces.rug(17.9, 5.5, 0, { w: 1.1, h: 0.9 });
  const lamps = [{ x: 15, y: 4.8, r: 2.6, color: LAMP.red, tint: 0.2 }, { x: 12.15, y: 4.3, r: 2.2, color: LAMP.red, tint: 0.22 }, { x: 18.1, y: 4.5, r: 2.6, color: '#d86aa0', tint: 0.2 }];
  return { fixed, lit: '', lamps };
}

/** All the rooms: what stands fixed, the walls, the doors, and the light they live by. */
function paintInteriors() {
  const a = art;
  const parts = [paintNoodleStall(), paintBar(), paintWorkshop(), paintBrothel()];
  const walls = [...ROOMS.map((r) => r.poly), ...DOORS.flatMap((d) => (d.gap ? [d.gap] : []))].map((poly) => a.roomWall(poly)).join('');
  const { reach, thresholds } = doorwayFloors();
  const floors = ROOMS.map((r) => a.roomFloor(r.poly, r.floor, r.tone, { also: reach.get(r) })).join('')
    + [...thresholds.map((side) => a.roomFloor(side, 'tread', undefined, { corners: false })), a.roomFloor(HATCH_GAP, 'deck', '#5a5850', { corners: false })].join('');
  const jambs = DOORS.filter((d) => d.gap && !d.notch).map((d) => a.doorJambs(d.a, d.b)).join('');
  const rooms = art.uid('rooms');
  art.defs.push(`<clipPath id="${rooms}">${roomCuts().map((poly) => svgPath(polyPath(poly))).join('')}</clipPath>`);
  return {
    walls,
    lamps: parts.flatMap((p) => p.lamps),
    clip: `url(#${rooms})`,
    art: floors + g(parts.map((p) => p.fixed).join('') + jambs, { filter: 'url(#propWeather)' }),
    lit: parts.map((p) => p.lit).join(''),
  };
}

/* ------------------------------------------------------------------ *
 *  Dust                                                               *
 * ------------------------------------------------------------------ */

/** Red dust: a film on everything, banks along the walls, the yard deep in it. Feet keep the alley's middle scuffed. */
function paintDust() {
  const id = art.uid('banks');
  const sheltered = [[11.8, 9.4, 2.2], [8.9, 17, 1.4], [12.4, 19.4, 1.1], [13, 25.5, 1.3], [25.4, 6.3, 1.5], [18.6, 9.2, 1.4], [33, 8.3, 1.4], [23.2, 4.6, 1.2], [7.4, 11.4, 1.4]]
    .map(([x, y, r]) => circle(x * M, y * M, r * M, { fill: '#fff', opacity: 0.8 })).join('');
  const round = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
  art.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#000"/><g filter="url(#aoBlur)">${svgPath(openD, { ...round, stroke: '#fff', 'stroke-width': 170 })}${sheltered}${svgPath(yardD, { fill: '#fff', opacity: 0.74 })}${svgPath(breachD, { fill: '#fff', opacity: 0.4 })}${circle(DOME.x * M, DOME.y * M, DOME.r * M, { fill: '#000', opacity: 0.36 })}${svgPath(linePath(GUTTER), { ...round, stroke: '#000', 'stroke-width': 130, opacity: 0.85 })}</g></mask>`);
  const bed = rect(0, 0, W, H, { fill: '#a3603c', opacity: 0.5 });
  return {
    film: rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.75 }),
    banks: g(bed + rect(0, 0, W, H, { filter: 'url(#dustBank)' }), { mask: `url(#${id})` }),
    settled: rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.4 }),
    roofs: rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.5 }) + rect(0, 0, W, H, { filter: 'url(#dustBank)', opacity: 0.09 }),
  };
}

/* ------------------------------------------------------------------ *
 *  Assembly                                                           *
 * ------------------------------------------------------------------ */

function build() {
  // the order of these calls is the order of the random stream: new painters go at the end, or the roofs re-roll
  const street = paintGround();
  const bay = paintBay();
  const puddles = PUDDLES.map((p) => p.draw).join('');
  const litter = art.litter([alley], 760);
  const fence = paintFence();
  paintWallDrifts(46);
  const { fire, fixed: fixedProps } = paintProps();
  const { blocks, svg: roofBlocks } = paintRoofs();
  const clutter = paintRoofClutter(blocks);
  const containers = paintContainers();
  const habs = paintHabs();
  const tops = paintModuleTops();
  const wallPipes = paintWallPipes();
  const doors = paintDoors();
  const overhead = paintOverhead();
  const board = paintSigns(fire);
  const yardArt = paintYard();
  const breach = paintBreach();
  const eaves = paintEaves();
  const dust = paintDust();
  const awning = paintAwning();
  const interiors = paintInteriors();

  const roofShadow = g(svgPath(FILLER_D, { fill: '#000', 'fill-rule': 'evenodd', transform: 'translate(36 50)', opacity: 0.72 }), { filter: 'url(#shadowBlur)' });
  const roofEdge = svgPath(openD, { fill: 'none', stroke: '#050505', 'stroke-width': 9 }) + svgPath(openD, { fill: 'none', stroke: '#6c4a30', 'stroke-width': 2.6, opacity: 0.7, transform: 'translate(-3 -4)' });
  const underRoofs = svgPath(FILLER_D, { fill: '#14110e', 'fill-rule': 'evenodd' }) + svgPath(openD, { fill: 'none', stroke: '#050505', 'stroke-width': 9 });

  // shadows fall on whatever is under them: the floor on the ground layer, the roofs on the roofs layer
  const onRoofsOnly = art.uid('sky');
  art.defs.push(`<clipPath id="${onRoofsOnly}"><path d="${FILLER_D}" clip-rule="evenodd"/></clipPath>`);
  const onRoofs = (shadow) => g(shadow, { 'clip-path': `url(#${onRoofsOnly})` });

  const floor = [street, yardArt.floor, bay, breach, dust.film, litter, yardArt.litter, dust.banks, yardArt.tracks].join('\n');
  const fixed = [puddles, fence, fixedProps, yardArt.fixed, wallPipes].join('\n');
  const shadows = [roofShadow, containers.shadow, habs.shadow, habs.ribShadow, yardArt.shadow, eaves.shadow, awning.shadow, overhead.shadow].join('\n');
  // what stands is cut through at the doorways, what hangs over them is not
  const doorways = art.uid('doorways');
  art.defs.push(`<mask id="${doorways}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${DOORS.filter((d) => d.notch).map((d) => svgPath(polyPath(d.notch), { fill: '#000' })).join('')}</mask>`);
  const standing = g([roofBlocks, roofEdge, clutter, onRoofs(containers.shadow), containers.body, onRoofs(habs.shadow), habs.body, tops].join('\n'), { mask: `url(#${doorways})` });
  const roofs = [
    standing, onRoofs(doors), board, awning.body, yardArt.frame, eaves.body, onRoofs(overhead.shadow), overhead.body,
  ].join('\n');

  // neon light lying in the water
  const reflections = g(PUDDLES.map((p, i) => svgPath(p.d, { fill: i < 4 ? NEON.cyan : i === 8 ? NEON.pink : NEON.amber, opacity: i < 4 ? 0.035 : 0.04 })).join(''), { style: 'mix-blend-mode:screen' });

  const night = art.nightLight({ floors: [{ d: alleyD, ambient: 0.7 }, { d: yardD, ambient: 0.3 }, { d: breachD, ambient: 0.45 }] });
  const day = art.dayLight();
  const looks = {
    night: { under: floor, light: night.ground + reflections, glow: art.glow.ground.join('') },
    day: { under: floor + day.floor, light: day.ground, glow: art.unlit.ground.join('') },
  };
  // rooms go in after the street's light: none of it gets through a wall. Under the roofs, so only there
  const indoorLight = art.roomLight(interiors.lamps);
  const underRoof = (inner) => g(inner, { 'clip-path': `url(#${onRoofsOnly})` });
  const inRooms = (inner) => underRoof(g(inner, { 'clip-path': interiors.clip }));
  const indoors = underRoof(interiors.walls) + inRooms(interiors.art + indoorLight + interiors.lit);
  const ground = (time, things = '') => art.document(looks[time].under + fixed + things + shadows + dust.settled + looks[time].light + underRoofs + indoors + looks[time].glow, { time });
  const piecesArt = (time) => movables.map((piece) => pieceSvg(piece, time)).join('');
  // how a place lights what stands on it: mid grey under the same shadows and the same light
  const probe = (time, light) => art.document(rect(0, 0, W, H, { fill: PROBE_GREY }) + shadows + light + inRooms(rect(0, 0, W, H, { fill: PROBE_GREY }) + indoorLight), { time });

  return {
    layers: {
      'ground-night.svg': ground('night'),
      'roofs-night.svg': art.document(art.cutOut(roofs, dust.roofs + night.roofs) + art.glow.roofs.join(''), { time: 'night' }),
      'ground-day.svg': ground('day'),
      'roofs-day.svg': art.document(art.cutOut(roofs, dust.roofs + day.roofs) + art.unlit.roofs.join(''), { time: 'day' }),
    },
    flat: { night: ground('night', piecesArt('night')), day: ground('day', piecesArt('day')) },
    probes: { night: probe('night', night.ground), day: probe('day', day.ground) },
    solid: art.document(g(roofBlocks + containers.body + habs.solid, { mask: `url(#${solidMask()})` })),
    surfaces: [
      ...eaves.quads.map((quad) => ({ name: 'Козырёк', quads: [quad] })),
      { name: 'Мостки', quads: [catwalkQuad()] },
      { name: 'Обшивка купола', quads: yardArt.skinQuads },
      ...ROOMS.map(({ name, poly, opens = [] }) => ({ name, quads: [poly, ...opens, ...doorsOf(poly)].map((quad) => quad.map(([x, y]) => [x * M, y * M])) })),
    ],
  };
}

/** The structures with the rooms taken out of them: what the walls are traced from. */
function solidMask() {
  const id = art.uid('solid');
  art.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${roomCuts().map((poly) => svgPath(polyPath(poly), { fill: '#000' })).join('')}</mask>`);
  return id;
}

/** A piece's art, weathered as it would be on the ground. The barrel with the fire differs by time of day. */
const pieceSvg = (piece, time) => g(g(piece.svg, { filter: 'url(#propWeather)' }) + (piece.lit?.[time] ?? ''), { filter: 'url(#propDust)' });

function catwalkQuad() {
  const [[ax, ay], [bx, by]] = CATWALK.ends;
  const len = Math.hypot(bx - ax, by - ay);
  const [nx, ny] = [(-(by - ay) / len) * (CATWALK.w / 2), ((bx - ax) / len) * (CATWALK.w / 2)];
  return [[ax - nx, ay - ny], [bx - nx, by - ny], [bx + nx, by + ny], [ax + nx, ay + ny]].map(([x, y]) => [x * M, y * M]);
}

/* ------------------------------------------------------------------ *
 *  Scenes                                                             *
 * ------------------------------------------------------------------ */

const SLUG = 'cargodrop-alley';
const SCENE_NAME = 'Каргодроп: улочка';
const ASSETS = `systems/spaceholder/assets/scenes/${SLUG}`;
const PACK_SRC = path.join(ROOT, 'pack-src', 'sh-scenes');
const OVERHEAD_ELEVATION = 3; // metres: what tokens walk under
const STREET_TOP = 4; // metres: where the street level ends
const ROOFS_BOTTOM = 5; // metres: the roofs level's floor
const WALL_TOLERANCE = 3.5; // px: smooths the outline's pixel steps and the art's wobble, keeps every drawn corner

/** Every wall of the map: `{ a, b, shot, see?, door?, ds? }`, px. */
function planWalls(mask) {
  const traced = traceWalls(mask, { tolerance: WALL_TOLERANCE });
  const onHull = ([ax, ay], [bx, by]) => {
    const mid = [(ax + bx) / 2 / M, (ay + by) / 2 / M];
    const inHull = hullFootprints().find((f) => pointInPoly(mid, f) || distToPoly(mid, f) < 0.4);
    if (!inHull) return false;
    // a partition inside a module is sheet like any other, only its flanks are hull
    return !(distToPoly(mid, inHull) > 0.6 && ROOMS.some((r) => distToPoly(mid, r.poly) < 0.3));
  };
  const walls = traced.map(([a, b]) => ({ a, b, shot: onHull(a, b) ? SHOT.hull : SHOT.sheet }));
  const px = ([x, y]) => [Math.round(x * M), Math.round(y * M)];

  // the mesh across the alley's east end, and the gap someone cut in it
  for (const [from, to] of [[5.5, 6.9], [8.1, 9.3]]) walls.push({ a: px([37.8, from]), b: px([37.8, to]), shot: SHOT.mesh, see: true });

  // the lane: fence wall to wall, the locked door in the middle
  const fenceReach = (near) => traced.flatMap(([a, b]) => {
    if ((a[1] - FENCE_Y * M) * (b[1] - FENCE_Y * M) > 0 || a[1] === b[1]) return [];
    return [a[0] + ((b[0] - a[0]) * (FENCE_Y * M - a[1])) / (b[1] - a[1])];
  }).reduce((best, x) => (Math.abs(x - near * M) < Math.abs(best - near * M) ? x : best));
  const [doorFrom, doorTo] = [32.3, 33.7];
  const fenceY = Math.round(FENCE_Y * M);
  walls.push({ a: [Math.round(fenceReach(31.4)), fenceY], b: px([doorFrom, FENCE_Y]), shot: SHOT.fence }, { a: px([doorTo, FENCE_Y]), b: [Math.round(fenceReach(34.6)), fenceY], shot: SHOT.fence });

  // doors, a touch past their gaps so nothing slips by at the jambs
  const REACH = 0.04;
  for (const { a, b, locked } of DOORS) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uy] = [((b[0] - a[0]) / len) * REACH, ((b[1] - a[1]) / len) * REACH];
    walls.push({ a: px([a[0] - ux, a[1] - uy]), b: px([b[0] + ux, b[1] + uy]), shot: SHOT.door, door: true, ds: locked ? DOOR_STATE.LOCKED : DOOR_STATE.CLOSED });
  }

  // counters and the noodle hatch: stop feet, not eyes
  for (const run of COUNTERS) for (let i = 0; i < run.length - 1; i++) walls.push({ a: px(run[i]), b: px(run[i + 1]), shot: SHOT.counter, see: true });
  for (let d = HATCH.from; d < HATCH.to; d += 5) walls.push({ a: px(onPod(HATCH.r, d)), b: px(onPod(HATCH.r, d + 5)), shot: SHOT.counter, see: true });

  // the dome's footing: stops feet and shots, not sight; short chords, so the wall stays on the drawn arc
  const CHORDS = 4;
  const rim = (i) => [DOME.x + Math.cos((i / 8) * Math.PI) * DOME.r, DOME.y + Math.sin((i / 8) * Math.PI) * DOME.r];
  for (let i = 0; i < 16; i++) {
    if (DOME.gaps.includes(i) || !isOpen(rim(i + 0.5))) continue;
    for (let c = 0; c < CHORDS; c++) walls.push({ a: px(rim(i + c / CHORDS)), b: px(rim(i + (c + 1) / CHORDS)), shot: SHOT.footing, see: true });
  }
  return walls;
}

function buildScenes({ walls: planned, placed, probes, probeScale, surfaces }) {
  const stats = makeStats(CAMPAIGN_CREATED, 0, SCENE_CORE_VERSION);
  const walls = planned.map(({ a, b, shot, see, door, ds }, i) => wallDoc({
    id: stableId(`${SLUG}:wall:${i}`), c: [...a, ...b], shot, see, door, ds, sound: see ? SENSE.NONE : undefined, levels: [LEVEL_ID], // nothing here stops anyone up on the roofs
  }));
  const roofsLevel = stableId(`${SLUG}:level:roofs`);
  const regions = surfaces.map(({ name, quads }, i) => surfaceDoc({ id: stableId(`${SLUG}:surface:${i}`), name, quads, elevation: OVERHEAD_ELEVATION }));
  const sceneFolder = campaignFolder(stats);

  const tiles = (time) => placed.map(({ piece, sprite, src }, sort) => tileDoc({
    id: stableId(`${SLUG}:tile:${piece.file}`),
    name: piece.title,
    src: src[time],
    x: sprite.x + sprite.width / 2,
    y: sprite.y + sprite.height / 2,
    width: sprite.width,
    height: sprite.height,
    tint: piece.lit ? '#ffffff' : tintOver(probes[time], probeScale, lightBox(piece, sprite)),
    sort,
    cover: coverOf(piece.kind, sprite),
  }));

  // How the roofs show, the owner's pick from six trials: the street sees the roofs level, regions open it over a token,
  // and where a token sees nothing the roofs are the fog picture. The fog is not remembered: what a token saw goes back to roofs.
  const scenes = Object.entries(TIMES).map(([time, label], sort) => sceneDoc({
    id: stableId(`${SLUG}:scene:${time}`),
    name: `${SCENE_NAME} (${label})`,
    width: WIDTH,
    height: HEIGHT,
    levels: [
      levelDoc({ name: 'Улица', background: `${ASSETS}/ground-${time}.webp`, bottom: 0, top: STREET_TOP, visible: [roofsLevel], fog: `${ASSETS}/roofs-${time}.webp` }),
      levelDoc({ id: roofsLevel, name: 'Крыши', background: `${ASSETS}/roofs-${time}.webp`, bottom: ROOFS_BOTTOM, visible: [LEVEL_ID], sort: 1 }),
    ],
    thumb: `${ASSETS}/preview-${time}.webp`,
    tokenVision: true,
    fogMode: FOG_MODE.DISABLED,
    walls,
    tiles: tiles(time),
    regions,
    folder: sceneFolder._id,
    sort: sort * 1000,
    stats,
  }));

  const adventureId = stableId(`${SLUG}:adventure`);
  const adventure = {
    _id: adventureId,
    name: SCENE_NAME,
    img: `${ASSETS}/preview-night.webp`,
    caption: 'Первая карта кампании: Г-образная улочка трущоб и пустой двор за ней.',
    description: '<p>Две сцены, ночь и день: улицы и крыши двумя уровнями сцены, всё, что можно сдвинуть, отдельными плитками, стены и запертая дверь в заборе на месте. Концы улочки уходят за край карты.</p>',
    folder: null,
    sort: 0,
    flags: {},
    _stats: stats,
    _key: `!adventures!${adventureId}`,
  };
  return { adventure, docs: { folders: [sceneFolder], scenes } };
}

async function main() {
  const map = build();
  namePieces(movables);
  clearDoorways();
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  const propsDir = path.join(OUT_DIR, 'props');
  fs.mkdirSync(propsDir, { recursive: true });
  for (const [name, svg] of Object.entries(map.layers)) fs.writeFileSync(path.join(OUT_DIR, name), svg, 'utf8');

  const PROBE_SCALE = 0.25;
  const chrome = await openChrome(W, H);
  for (const time of Object.keys(TIMES)) {
    const [ground, roofs] = ['ground', 'roofs'].map((layer) => path.join(OUT_DIR, `${layer}-${time}.svg`));
    const out = (name) => path.join(OUT_DIR, `${name}-${time}.webp`);
    await chrome.bake({ layers: [ground], background: '#000', out: out('ground'), quality: 94 });
    await chrome.bake({ layers: [roofs], out: out('roofs'), quality: 94 });
    await chrome.bake({ layers: [chrome.file(`flat-${time}.svg`, map.flat[time]), roofs], background: '#000', out: out('preview'), quality: 80, scale: 0.3 });
  }
  const mask = await chrome.readPixels({ layers: [chrome.file('solid.svg', map.solid)] });
  const probes = {};
  for (const time of Object.keys(TIMES)) probes[time] = await chrome.readPixels({ layers: [chrome.file(`probe-${time}.svg`, map.probes[time])], scale: PROBE_SCALE });
  const placed = await bakePieces(chrome, movables, { pieceSvg, defs: art.allDefs(), dir: propsDir, assets: `${ASSETS}/props` });
  await chrome.close();

  wipeAdventure(PACK_SRC, SLUG);
  const pack = buildScenes({ walls: planWalls(mask), placed, probes, probeScale: PROBE_SCALE, surfaces: map.surfaces });
  writeAdventure(PACK_SRC, pack, SLUG);
  const [scene] = pack.docs.scenes;
  console.log(`${SCENE_NAME}: scenes ${pack.docs.scenes.length}, walls ${scene.walls.length}, tiles ${scene.tiles.length}, surfaces ${scene.regions.length}`);
  process.exit(0);
}

await main();
