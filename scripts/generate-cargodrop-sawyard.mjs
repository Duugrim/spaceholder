/**
 * «Каргодроп: площадка распиловки», тактическая карта: остов, закопанный на 5 м, и площадка вокруг него. 110×75 м.
 *
 * Три слоя, по слою на уровень сцены, ночь и день у каждого:
 *   hold-*   трюм, −5…−1 м: порода, лавовая трубка, дно реза, пост автоматики;
 *   ground-* земля и палуба, 0–4 м: площадка, каюты, машинный зал, лагерь;
 *   top-*    верх, от 5 м, прозрачный: крыша корпуса, турели, кран, леса.
 * План лежит в `lib/sawyard-plan.mjs`, кисти — в `lib/map-art.mjs`, `lib/wasteland-art.mjs`, `lib/hulk-art.mjs`.
 * Подвижные вещи и полотна дверей живут в `movables`: в картинки слоёв не входят, в сцене это плитки.
 *
 * Сцены: тактическая карта (три уровня) и регион (картинка — `generate-cargodrop-sawyard-region.mjs`, его надо
 * запустить раньше), ночь и день. Всё это одно приключение в паке `sh-scenes`.
 *
 * Запекается в `ART_SCALE` от полного размера: 11000×7500 на три уровня слишком тяжело для клиента.
 *
 * Usage:  npm run generate:cargodrop-sawyard        (нужен Chrome, см. scripts/lib/chrome-bake.mjs)
 *         node scripts/generate-cargodrop-sawyard.mjs night   только картинки одного времени суток, без сцен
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
  CAMPAIGN_CREATED, PROBE_GREY, SHOT, TIMES, bakePieces, campaignFolder, coverOf, lightBox, namePieces, tintOver, traceWalls, wipeAdventure,
} from './lib/map-scene.mjs';
import {
  CONTAINERS, CRATER, CUT, DORSAL, ENGINE, FORE_OUTLINE, GANG_POSTS, HEAP, HOLD_OUTLINE, HULK, MINES, PATROL_R, REGION_RANGE, RH, RIDGE_NW, RIDGE_S,
  RP, RW, SCAFFOLD, SHIP_CENTRE, SIDE_N, SIDE_S, SPONSON_LOST, TACTICAL, TH, TP, TW, WRECK_NE, WRECK_W, deadZone, ellipsePts, sector, turretShadow,
} from './lib/sawyard-plan.mjs';
import { SCENE_CORE_VERSION, makeStats, stableId } from './lib/sh-actor-builder.mjs';
import {
  DOOR_STATE, FOG_MODE, LEVEL_ID, changeLevelDoc, levelDoc, regionDoc, sceneDoc, surfaceDoc, tileDoc, wallDoc, writeAdventure,
} from './lib/sh-scene-builder.mjs';
import { basalt, createWasteland, smoothLine } from './lib/wasteland-art.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'assets', 'scenes', 'cargodrop-sawyard');
const ART_SCALE = 0.6;

const art = createArt({ width: TW, height: TH, seed: 4417 });
const land = createWasteland(art, { seed: 11 });
const hulk = createHulk(art, { at: SHIP_CENTRE, seed: 12 });
const { W, H } = art;
const rng = makeRng(21);
const { frame } = hulk;

/** Ship metres to map metres, for a whole polygon. */
const onMap = (pts) => pts.map(([u, v]) => TP(u, v));
const shipD = (pts) => polyPath(onMap(pts));

const box = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

/* ------------------------------------------------------------------ *
 *  Plan: what is where, in ship metres                                *
 * ------------------------------------------------------------------ */

const RAMP = [[40, 11], [47, 11], [46, 24], [41, 24]];
const PIT = box(CUT.u[0], CUT.v[0], CUT.u[1], CUT.v[1]);
const HOLD_PIT = [[40, -11], [47, -11], [47, 11], [46, 24], [41, 24], [40, 11]];
const FURROW = [[58, -10], [125, -10], [125, 10], [58, 10]];
const ROAD = smoothLine([[18, 77], [30, 70], [60, 69], [84, 64.5], [112, 64.5]]);
const DRAG = smoothLine([TP(43.5, 24), [66, 62], [72, 66]]);

/** Decks. `kind` is the floor, `tone` its colour. */
const ROOMS = {
  bridge: { name: 'Рубка', poly: [[2, -10], [8, -10], [8, 10], [2, 10], [2, 5], [0, 5], [0, -5], [2, -5]], kind: 'tiles', tone: '#4d5a60' },
  comms: { name: 'Связь', poly: [[8, -10], [13, -10], [15, -8], [15, -5], [21, -5], [21, -1.5], [8, -1.5]], kind: 'deck', tone: '#4a4f50' },
  crew: { name: 'Кубрик', poly: [[8, 1.5], [21, 1.5], [21, 5], [15, 5], [15, 8], [13, 10], [8, 10]], kind: 'planks', tone: '#51483c' },
  corridor: { name: 'Коридор', poly: box(8, -1.5, 40, 1.5), kind: 'deck', tone: '#565a58' },
  mess: { name: 'Кают-компания', poly: [[21, -8], [27, -8], [27, -10], [28.5, -9.2], [30, -10.6], [32, -9.4], [32, -1.5], [21, -1.5]], kind: 'tiles', tone: '#5a544b' },
  shop: { name: 'Мастерская', poly: box(32, -8, 40, -1.5), kind: 'deck', tone: '#45494a' },
  arsenal: { name: 'Арсенал', poly: box(21, 1.5, 27, 8), kind: 'deck', tone: '#3d4447' },
  lock: { name: 'Переход', poly: box(27, 1.5, 32, 8), kind: 'deck', tone: '#4b4f4f' },
  store: { name: 'Склад', poly: box(32, 1.5, 40, 8), kind: 'deck', tone: '#4b473f' },
  gallery: { name: 'Орудийная галерея', poly: [[27, 8], [32, 8], [32, 11], [35, 11], [37, 13.5], [35, 16], [22, 16], [20, 13.5], [22, 11], [27, 11]], kind: 'deck', tone: '#42484b' },
};

const HOLD_ROOMS = {
  post: { name: 'Пост автоматики', poly: [[2, -10], [13, -10], [15, -8], [15, 8], [13, 10], [2, 10], [2, 5], [0, 5], [0, -5], [2, -5]], kind: 'tiles', tone: '#39464c' },
  passage: { name: 'Проход', poly: box(15, -1.5, 21, 1.5), kind: 'deck', tone: '#44494a' },
  pocketN: { name: 'Трубы', poly: box(15, -5, 21, -1.5), kind: 'deck', tone: '#33383a' },
  pocketS: { name: 'Трубы', poly: box(15, 1.5, 21, 5), kind: 'deck', tone: '#33383a' },
  stores: { name: 'Склад трюма', poly: box(21, -8, 30, 8), kind: 'deck', tone: '#47443c' },
  bay: { name: 'Трюм', poly: box(30, -8, 40, 8), kind: 'deck', tone: '#4b4b46' },
};

/** Where the hull wall is open: the tear in the stump and the gallery lock; the breach to the tube and the stern door. */
const DECK_GAPS = [[[28.725, -9.41], [29.775, -10.39]], [[34.6, 16], [33.2, 16]]];
const HOLD_GAPS = [[[35, -8], [38, -8]], [[40, -1.2], [40, 1.2]]];

/** Partition lines between rooms, `[from, to, gaps]` in ship metres. Gaps are door openings along the line. */
const PARTITIONS = [
  { a: [8, -10], b: [8, 10], doors: [[-0.8, 0.8]] },
  { a: [8, -1.5], b: [40, -1.5], doors: [[11, 12.5], [26, 27.5], [35, 36.5]] },
  { a: [8, 1.5], b: [40, 1.5], doors: [[11, 12.5], [23.5, 25], [29, 30.5], [35, 36.5]] },
  { a: [21, -8], b: [21, 8], doors: [[-0.8, 0.8]] },
  { a: [32, -8], b: [32, -1.5], doors: [] },
  { a: [27, 1.5], b: [27, 8], doors: [] },
  { a: [32, 1.5], b: [32, 8], doors: [] },
  { a: [27, 8], b: [32, 8], doors: [[28.8, 30.2]] },
];
const HOLD_PARTITIONS = [
  { a: [15, -5], b: [15, 5], doors: [[-0.8, 0.8]] },
  { a: [21, -5], b: [21, 5], doors: [[-0.8, 0.8]] },
  { a: [15, -1.5], b: [21, -1.5], doors: [] },
  { a: [15, 1.5], b: [21, 1.5], doors: [] },
  { a: [30, -8], b: [30, 8], doors: [[-0.8, 0.8]] },
];

/* ------------------------------------------------------------------ *
 *  Pieces: things that can be moved become tiles later                *
 * ------------------------------------------------------------------ */

const movables = [];
const movable = (level, kind, name, svg, at) => movables.push({ level, kind, name, svg, at });
/** Every door: its gap in ship metres, the level it is on, how it stands and what it is made of. */
const doors = [];
/** A door in a gap from `a` to `b`, ship metres: its leaf is a piece, its wall comes from `doors`. */
function door(level, a, b, { color = '#7f9aa4', state = DOOR_STATE.CLOSED, shot = SHOT.door } = {}) {
  doors.push({ level, a, b, state, shot });
  movable(level, 'door', 'Дверь', frame(art.doorLeaf(a, b, { color })), TP((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
}
/** A piece painted in ship metres, on deck or in the hold. */
const onShip = (level, kind, name, paint) => (u, v, ...rest) => movable(level, kind, name, frame(paint(u, v, ...rest)), TP(u, v));
/** A piece on open ground, map metres. */
const onLand = (kind, name, paint) => (x, y, ...rest) => movable('ground', kind, name, paint(x, y, ...rest), [x, y]);

/** A stack of cut hull plates, the thing this place makes. */
function plateStack(x, y, rot = 0, { w = 2.4, h = 1.5, layers = 5 } = {}) {
  const [hw, hh] = [(w * M) / 2, (h * M) / 2];
  let s = rect(-hw + 14, -hh + 18, w * M, h * M, { fill: '#000', opacity: 0.55, filter: 'url(#b4)' });
  for (let i = 0; i < layers; i++) {
    const [dx, dy, r] = [rng.jitter(6), rng.jitter(6), rng.jitter(2.2)];
    const tone = shade(rng.pick([...PALETTE.hull, ...PALETTE.rust]), rng.jitter(0.1));
    s += g(rect(-hw, -hh, w * M, h * M, { fill: tone, stroke: '#0c0d0e', 'stroke-width': 3 })
      + rect(-hw + 3, -hh + 3, w * M - 6, 5, { fill: '#fff', opacity: 0.14 }), { transform: `translate(${dx} ${dy}) rotate(${r})` });
  }
  s += line(-hw + 30, -hh, -hw + 30, hh, { stroke: '#c7a23a', 'stroke-width': 7, opacity: 0.8 }) + line(hw - 30, -hh, hw - 30, hh, { stroke: '#c7a23a', 'stroke-width': 7, opacity: 0.8 });
  return place(x * M, y * M, rot, s);
}

/** A row of sandbags, `a` to `b` in metres. */
function sandbags(a, b, { rows = 2 } = {}) {
  const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
  const len = Math.hypot(bx - ax, by - ay);
  let s = rect(-8, -rows * 19 + 8, len + 16, rows * 38, { fill: '#000', opacity: 0.5, filter: 'url(#b4)' });
  for (let r = 0; r < rows; r++) {
    for (let u = (r % 2) * 24; u < len; u += 50) {
      const tone = shade(rng.pick(['#7a6a4c', '#6e5f44', '#857350', '#5f5340']), rng.jitter(0.08));
      s += place(u + 22, (r - (rows - 1) / 2) * 34, rng.jitter(7), rect(-27, -17, 54, 34, { fill: tone, stroke: '#17120c', 'stroke-width': 2.6, rx: 13 }) + line(-14, -7, 16, -7, { stroke: '#fff', 'stroke-width': 3, opacity: 0.1 }));
    }
  }
  return place(ax, ay, (Math.atan2(by - ay, bx - ax) * 180) / Math.PI, s);
}

/** A hull plate stood up as a shield on two struts, `a` to `b` in metres. */
function shieldPlate(a, b) {
  const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
  const len = Math.hypot(bx - ax, by - ay);
  const tone = shade(rng.pick(PALETTE.hull), rng.jitter(0.1));
  const s = rect(6, -8, len, 34, { fill: '#000', opacity: 0.5, filter: 'url(#b4)' })
    + rect(len * 0.2, -4, 12, 44, { fill: '#2e3234', stroke: '#0a0a0b', 'stroke-width': 2.5 }) + rect(len * 0.75, -4, 12, 44, { fill: '#2e3234', stroke: '#0a0a0b', 'stroke-width': 2.5 })
    + rect(0, -13, len, 26, { fill: tone, stroke: '#0a0b0c', 'stroke-width': 3.5 }) + rect(4, -11, len - 8, 5, { fill: '#fff', opacity: 0.16 })
    + rect(len * 0.34, -10, len * 0.2, 20, { fill: '#7a2c28', opacity: 0.6, filter: 'url(#wearSmall)' });
  return place(ax, ay, (Math.atan2(by - ay, bx - ax) * 180) / Math.PI, s);
}

/** A cable drum on its side. */
function cableDrum(x, y, rot = 0) {
  const s = rect(-52, -66, 120, 150, { fill: '#000', opacity: 0.5, filter: 'url(#b4)', transform: 'translate(10 14)' })
    + rect(-60, -70, 16, 140, { fill: '#6a4c2c', stroke: '#17110b', 'stroke-width': 3 }) + rect(44, -70, 16, 140, { fill: '#6a4c2c', stroke: '#17110b', 'stroke-width': 3 })
    + rect(-44, -52, 88, 104, { fill: '#1b1c1e', stroke: '#050506', 'stroke-width': 3 });
  let turns = '';
  for (let u = -40; u < 44; u += 9) turns += line(u, -52, u + 3, 52, { stroke: '#3a3d40', 'stroke-width': 3 });
  return place(x * M, y * M, rot, s + turns);
}

/** A sled the cut plates ride on. */
function sled(x, y, rot = 0, { load = true } = {}) {
  let s = rect(-158, -82, 330, 180, { fill: '#000', opacity: 0.5, filter: 'url(#b4)' });
  for (const v of [-74, 56]) s += rect(-170, v, 340, 18, { fill: '#4a4f50', stroke: '#0b0c0d', 'stroke-width': 3 });
  for (let u = -150; u <= 150; u += 60) s += rect(u, -74, 20, 148, { fill: '#3a3e3f', stroke: '#0b0c0d', 'stroke-width': 3 });
  if (load) {
    s += rect(-130, -58, 260, 116, { fill: shade(rng.pick(PALETTE.hull), 0.05), stroke: '#0b0c0d', 'stroke-width': 4 });
    s += rect(-126, -54, 252, 6, { fill: '#fff', opacity: 0.14 });
    s += line(-130, -20, 130, -16, { stroke: '#000', 'stroke-width': 3, opacity: 0.5 });
  }
  return place(x * M, y * M, rot, s);
}

/** A rack of guns on a wall, no bigger than a locker. */
function gunRack(u, v, rot = 0, len = 1.8) {
  const L = len * M;
  let s = rect(0, -20, L, 40, { fill: '#2a2e30', stroke: '#0a0b0c', 'stroke-width': 3 });
  for (let x = 16; x < L - 10; x += 26) s += rect(x, -15, 8, 30, { fill: '#121415', stroke: '#050506', 'stroke-width': 1.5 }) + rect(x - 2, 8, 12, 9, { fill: '#6a4c2c' });
  return place(u * M, v * M, rot, s);
}

const pieces = {
  plates: (x, y, ...r) => movable('ground', 'plates', 'Штабель листов', plateStack(x, y, ...r), [x, y]),
  crate: onLand('crate', 'Ящик', art.crate),
  barrel: onLand('barrel', 'Бочка', art.barrel),
  barrelDown: onLand('barrel', 'Бочка', art.barrelDown),
  bottle: onLand('bottle', 'Баллон', art.gasBottle),
  cart: onLand('cart', 'Сварочная тележка', art.weldCart),
  drum: onLand('drum', 'Катушка кабеля', cableDrum),
  sled: onLand('sled', 'Салазки', sled),
  junk: onLand('heap', 'Куча лома', (x, y, r, o) => art.junkPile(x, y, r, { mix: { scrap: 7, rebar: 2.4, box: 1, tire: 0.3 }, ...o })),
  bags: (a, b, o) => movable('ground', 'bags', 'Мешки с песком', sandbags(a, b, o), a),
  shield: (a, b) => movable('ground', 'shield', 'Щит из листа', shieldPlate(a, b), a),
  deck: {
    crate: onShip('deck', 'crate', 'Ящик', art.crate),
    barrel: onShip('deck', 'barrel', 'Бочка', art.barrel),
    bed: onShip('deck', 'bed', 'Койка', art.bed),
    chair: onShip('deck', 'chair', 'Стул', art.chair),
    table: onShip('deck', 'table', 'Стол', art.table),
    stool: onShip('deck', 'stool', 'Табурет', art.stool),
    sack: onShip('deck', 'sack', 'Мешок', art.sack),
    bottle: onShip('deck', 'bottle', 'Баллон', art.gasBottle),
    cart: onShip('deck', 'cart', 'Сварочная тележка', art.weldCart),
    engine: onShip('deck', 'engine', 'Двигатель', art.engineBlock),
    plates: onShip('deck', 'plates', 'Штабель листов', plateStack),
    drum: onShip('deck', 'drum', 'Катушка кабеля', cableDrum),
  },
  hold: {
    crate: onShip('hold', 'crate', 'Ящик', art.crate),
    barrel: onShip('hold', 'barrel', 'Бочка', art.barrel),
    sack: onShip('hold', 'sack', 'Мешок', art.sack),
    container: (u, v, rot, label) => movable('hold', 'container', 'Контейнер', frame(art.container({ x: u, y: v, len: 6, rot, label })), TP(u, v)),
    plates: onShip('hold', 'plates', 'Штабель листов', plateStack),
    sled: onShip('hold', 'sled', 'Салазки', sled),
    chair: onShip('hold', 'chair', 'Стул', art.chair),
  },
};

/* ------------------------------------------------------------------ *
 *  Ground                                                             *
 * ------------------------------------------------------------------ */

const FORE_MAP = onMap(FORE_OUTLINE);
const ENGINE_MAP = onMap(ENGINE);
const PIT_MAP = onMap(PIT);
const RAMP_MAP = onMap(RAMP);
const isHull = (p) => [FORE_MAP, ENGINE_MAP, PIT_MAP, RAMP_MAP, HEAP].some((poly) => pointInPoly(p, poly));
const nearRoad = (p) => ROAD.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3.4);

/** The first boulders of the list are outcrops, too big to step round: they get walls, the rest are cover for later. */
const OUTCROPS = 7;

function paintLand() {
  const furrow = onMap(FURROW);
  const furrowAxis = [TP(58, 0), TP(125, 0)];

  // the banks thrown up round the nose where she ploughed in
  const arc = (from, to, r = 18, rv = 17) => {
    const pts = [];
    for (let t = from; t <= to; t += 7) pts.push(TP(10 + r * Math.cos((t * Math.PI) / 180), rv * Math.sin((t * Math.PI) / 180)));
    return pts;
  };
  const banks = land.bank(arc(100, 168), 5.2, { strength: 0.55 }) + land.bank(arc(192, 260), 5.2, { strength: 0.55 })
    + land.bank(arc(110, 160, 23, 22), 2.6, { strength: 0.3 }) + land.bank(arc(205, 250, 23, 22), 2.6, { strength: 0.3 })
    + land.bank([TP(60, -12), TP(120, -12.6)], 3.2, { strength: 0.5 }) + land.bank([TP(60, 12), TP(120, 12.4)], 3.2, { strength: 0.5 });

  const trough = land.trench(furrow, { floor: '#764729', shadeWidth: 150, opacity: 0.72 });
  const scratches = land.gouges(furrowAxis, 16, 56, { w: [8, 26], opacity: 0.5 });

  const round = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
  const roadD = linePath(ROAD);
  const road = svgPath(roadD, { ...round, stroke: '#b98559', 'stroke-width': 5.4 * M, opacity: 0.55, filter: 'url(#w24)' })
    + svgPath(roadD, { ...round, stroke: '#6f4530', 'stroke-width': 3.5 * M, opacity: 0.32, filter: 'url(#w24)' })
    + land.tyreTracks(ROAD, { gauge: 2, w: 30, opacity: 0.4 }) + land.tyreTracks(ROAD.map(([x, y]) => [x, y + 1]), { gauge: 1.6, w: 20, opacity: 0.22 });
  const dragD = linePath(DRAG);
  const drag = svgPath(dragD, { ...round, stroke: '#6a412a', 'stroke-width': 4.4 * M, opacity: 0.6, filter: 'url(#w24)' })
    + land.gouges(DRAG, 2.6, 12, { w: [6, 14], opacity: 0.32 });

  // old pad the sawyers cleared for the camp and the stacks
  const patches = land.patch(88 * M, 62 * M, 10.5 * M, '#6f452d', 0.5, { squash: 0.74 })
    + land.patch(72 * M, 54 * M, 6.6 * M, '#6f452d', 0.45, { squash: 0.7 })
    + land.patch(42 * M, 63 * M, 9 * M, '#553321', 0.5, { squash: 0.72 })
    + [[18, 14], [28, 46], [14, 50], [78, 9], [100, 40], [60, 8]].map(([x, y]) => land.patch(x * M, y * M, rng.range(5, 9) * M, rng.pick(['#b37a54', '#6d4229']), 0.3)).join('');

  const tracks = land.tyreTracks(smoothLine([[72, 66], [76, 60], [79, 53], [76, 47], [69, 44]]), { gauge: 1.8, w: 24, opacity: 0.32 })
    + land.tyreTracks(smoothLine([[84, 64.5], [85, 60], [83, 52], [90, 44], [100, 40]]), { gauge: 1.8, w: 22, opacity: 0.24 });

  const free = (p) => !isHull(p) && !nearRoad(p);
  const fine = land.stones(2600, free, { min: 4, max: 13 });
  const coarse = land.stones(420, free, { min: 12, max: 34 });
  const onBanks = land.stones(900, (p) => {
    const r = Math.hypot((TP(10, 0)[0] - p[0]) / 18, (TP(10, 0)[1] - p[1]) / 17);
    return r > 0.86 && r < 1.2 && !isHull(p);
  }, { min: 8, max: 28 });

  const boulderAt = [[10, 8, 3.5, 0.68], [44, 6, 3, 0.66], [80, 7, 3.6, 0.6], [101, 12, 2.4, 0.74], [9, 58, 3, 0.73], [22, 68, 2.4, 0.7], [103, 46, 2.6, 0.7],
    [17, 7, 1.5], [52, 5, 1.2], [30, 8, 1], [96, 22, 1.4], [6, 36, 1.5], [12, 47, 1.1], [33, 56, 1], [56, 70, 1.2], [104, 66, 1.3], [62, 72, 0.8], [74, 4, 1], [3, 20, 1.2]]
    .map(([x, y, r, squash]) => land.boulder(x * M, y * M, r * M * 0.9, { squash: squash ?? 0.8 }));

  const under = patches + g(banks + trough, { filter: 'url(#ragged)' }) + scratches + road + drag + tracks;
  return {
    floor: land.regolith() + under,
    stones: fine.shadow + fine.body + coarse.shadow + coarse.body + onBanks.shadow + onBanks.body,
    boulders: boulderAt.map((b) => b.shadow).join('') + boulderAt.map((b) => b.body).join(''),
    outcrops: boulderAt.slice(0, OUTCROPS).map((b) => b.rim),
  };
}

/** The ramp the sled road goes down, into the cut: nothing at the top, deep shade at the bottom. */
function paintRamp() {
  const d = shipD([[40, 10.8], [47, 10.8], ...RAMP.slice(2)]);
  const id = art.uid('ramp');
  art.defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`);
  const [top, bottom] = [TP(43.5, 24), TP(43.5, 11)];
  const line2 = `gradientUnits="userSpaceOnUse" x1="${top[0] * M}" y1="${top[1] * M}" x2="${bottom[0] * M}" y2="${bottom[1] * M}"`;
  art.defs.push(`<linearGradient id="${id}g" ${line2}><stop offset="0" stop-color="#3a2317" stop-opacity="0"/><stop offset=".4" stop-color="#2a1a11" stop-opacity=".5"/><stop offset="1" stop-color="#130c08" stop-opacity=".96"/></linearGradient>`);
  art.defs.push(`<linearGradient id="${id}r" ${line2}><stop offset="0" stop-color="#1d110a" stop-opacity="0"/><stop offset=".3" stop-color="#1d110a" stop-opacity=".55"/><stop offset="1" stop-color="#0a0604" stop-opacity=".8"/></linearGradient>`);
  art.defs.push(`<linearGradient id="${id}s" ${line2}><stop offset="0" stop-color="#0e0806" stop-opacity="0"/><stop offset=".5" stop-color="#0e0806" stop-opacity=".6"/><stop offset="1" stop-color="#0e0806" stop-opacity=".85"/></linearGradient>`);
  const ruts = [41.6, 42.7, 44.3, 45.4].map((u) => svgPath(linePath([TP(u, 24), TP(u, 11)]), { fill: 'none', stroke: `url(#${id}r)`, 'stroke-width': 22 })).join('');
  const sides = svgPath(linePath([TP(41, 24), TP(40, 11)]), { fill: 'none', stroke: `url(#${id}s)`, 'stroke-width': 90 });
  return g(svgPath(d, { fill: `url(#${id}g)` }) + ruts + sides, { 'clip-path': `url(#${id})` });
}

/* ------------------------------------------------------------------ *
 *  Decks                                                              *
 * ------------------------------------------------------------------ */

const WALL_W = 20;

/** Partition walls in ship metres, gaps at the doors. Doors go in their gaps, on `level`. */
function paintPartitions(list, level) {
  let walls = '';
  const seg = (a, b) => line(a[0] * M, a[1] * M, b[0] * M, b[1] * M, { stroke: '#0b0c0d', 'stroke-width': WALL_W + 8 })
    + line(a[0] * M, a[1] * M, b[0] * M, b[1] * M, { stroke: '#596064', 'stroke-width': WALL_W })
    + line(a[0] * M - 2, a[1] * M - 3, b[0] * M - 2, b[1] * M - 3, { stroke: '#fff', 'stroke-width': 2, opacity: 0.16 });
  for (const { a, b, doors: gaps } of list) {
    const alongU = a[1] === b[1];
    const [from, to] = alongU ? [a[0], b[0]] : [a[1], b[1]];
    const at = (t) => (alongU ? [t, a[1]] : [a[0], t]);
    let cursor = from;
    for (const [g0, g1] of gaps) {
      walls += seg(at(cursor), at(g0));
      door(level, at(g0), at(g1));
      cursor = g1;
    }
    walls += seg(at(cursor), at(to));
  }
  return { walls };
}

/** The outline as a path that breaks at `gaps`: pairs of points on its edges, in walking order. */
function brokenOutline(pts, gaps = []) {
  const on = ([x, y], a, b) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy);
    return t >= 0 && t <= 1 && Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < 1e-6 ? t : null;
  };
  const px = ([x, y]) => `${(x * M).toFixed(1)} ${(y * M).toFixed(1)}`;
  let d = `M${px(pts[0])}`;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const here = gaps.filter(([from]) => on(from, a, b) !== null).sort((p, q) => on(p[0], a, b) - on(q[0], a, b));
    for (const [from, to] of here) d += `L${px(from)}M${px(to)}`;
    d += `L${px(b)}`;
  });
  return d;
}

/** Thick hull wall round a deck, open at `gaps`. */
function hullWall(pts, gaps = []) {
  const d = brokenOutline(pts, gaps);
  const o = { fill: 'none', 'stroke-linejoin': 'miter' };
  return svgPath(d, { ...o, stroke: '#08090a', 'stroke-width': 58 })
    + svgPath(d, { ...o, stroke: '#363c3f', 'stroke-width': 44 })
    + svgPath(d, { ...o, stroke: '#14171a', 'stroke-width': 44, 'stroke-dasharray': '6 148' })
    + svgPath(d, { ...o, stroke: '#566064', 'stroke-width': 5, transform: 'translate(-4 -5)', opacity: 0.55 });
}

/** Plates bent back at both ends of a tear in the hull: the middle stays open to walk through. */
function tornPlates(a, b, count = 6) {
  const [du, dv] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(du, dv);
  let s = '';
  for (let i = 0; i < count; i++) {
    const end = i % 2;
    const back = rng.range(0, 0.5) / len; // along the wall, away from the opening
    const t = end ? 1 + back : -back;
    const [u, v] = [a[0] + du * t + rng.jitter(0.16), a[1] + dv * t + rng.jitter(0.16)];
    const w = rng.range(36, 90);
    const tone = shade(rng.pick([...PALETTE.hull, ...PALETTE.rust]), rng.jitter(0.12));
    s += place(u * M, v * M, rng.range(0, 180), svgPath(`M${-w / 2} -12L${w / 2} -22L${w * 0.4} 8L${w * 0.1} 16L${-w / 2} 10Z`, { fill: tone, stroke: '#0a0b0c', 'stroke-width': 3 }));
  }
  return s;
}

/** A bank of dead or living consoles along a wall. `lit`: a screen glowing, for the hold. */
function consoleRow(a, b, { depth = 0.55, screens = 'dark' } = {}) {
  const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
  const len = Math.hypot(bx - ax, by - ay);
  const D = depth * M;
  let s = rect(0, 0, len, D, { fill: '#30373a', stroke: '#090a0b', 'stroke-width': 4 }) + rect(0, D - 12, len, 12, { fill: '#1a1e20' });
  for (let x = 14; x < len - 50; x += 66) {
    const live = screens === 'live' && rng.chance(0.7);
    s += rect(x, 8, 52, D - 28, { fill: live ? rng.pick(['#1d6a5f', '#7a6420', '#284e78']) : '#0e1417', stroke: '#050607', 'stroke-width': 2 });
    if (live) s += line(x + 6, 16, x + 40, 16, { stroke: '#cfe', 'stroke-width': 2, opacity: 0.55 }) + line(x + 6, 24, x + 30, 24, { stroke: '#cfe', 'stroke-width': 2, opacity: 0.4 });
  }
  return place(ax, ay, (Math.atan2(by - ay, bx - ax) * 180) / Math.PI, s);
}

/** A row of machine cabinets, seen from above, with cable trays. */
function rackRow(a, b, { depth = 0.8, live = false } = {}) {
  const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
  const len = Math.hypot(bx - ax, by - ay);
  const D = depth * M;
  let s = rect(8, 10, len, D, { fill: '#000', opacity: 0.5 });
  for (let x = 0; x < len - 4; x += 74) {
    s += rect(x, 0, 70, D, { fill: shade('#3a4145', rng.jitter(0.1)), stroke: '#08090a', 'stroke-width': 3.5 })
      + rect(x + 8, 8, 54, D - 16, { fill: 'url(#grate)', opacity: 0.55 });
    if (live) s += circle(x + 14, D - 12, 4.5, { fill: rng.pick(['#5dffa8', '#ffb35c', '#5dffa8', '#ff5a5a']) });
  }
  return place(ax, ay, (Math.atan2(by - ay, bx - ax) * 180) / Math.PI, s);
}

/** Rungs up a wall to the level above or below. */
function ladder(u, v, rot = 0, { hatch = true } = {}) {
  let s = hatch ? circle(0, 0, 62, { fill: '#17191a', stroke: '#0a0b0c', 'stroke-width': 4 }) + circle(0, 0, 62, { fill: 'none', stroke: 'url(#hazard)', 'stroke-width': 9, opacity: 0.8 }) : '';
  s += rect(-26, -46, 7, 92, { fill: '#8a8f90', stroke: '#0a0b0c', 'stroke-width': 2 }) + rect(19, -46, 7, 92, { fill: '#8a8f90', stroke: '#0a0b0c', 'stroke-width': 2 });
  for (let y = -38; y <= 38; y += 19) s += rect(-22, y, 44, 6, { fill: '#a4a9aa', stroke: '#0a0b0c', 'stroke-width': 1.5 });
  return place(u * M, v * M, rot, s);
}

/** Yellow-black strip on a floor, ship metres. */
const hazardStrip = (u0, v0, u1, v1) => rect(u0 * M, v0 * M, (u1 - u0) * M, (v1 - v0) * M, { fill: 'url(#hazard)', opacity: 0.7, filter: 'url(#wearLight)' });

/** A gang's bed on the floor. */
function mattress(u, v, rot = 0) {
  const tone = rng.pick(['#5a4a3c', '#4c5240', '#514035']);
  return place(u * M, v * M, rot, rect(-88, -42, 176, 84, { fill: '#000', opacity: 0.4, transform: 'translate(5 7)' }) + rect(-88, -42, 176, 84, { fill: tone, stroke: '#14100c', 'stroke-width': 3, rx: 14 })
    + rect(-82, -30, 40, 60, { fill: '#a39a84', rx: 10 }) + rect(-30, -40, 112, 80, { fill: shade(tone, -0.16), rx: 12 }));
}

function paintDeck() {
  const dk = pieces.deck;
  const floors = Object.values(ROOMS).map((r) => art.roomFloor(r.poly, r.kind, r.tone)).join('');
  const { walls } = paintPartitions(PARTITIONS, 'deck');
  const lamps = [];
  const lamp = (u, v, r, color = '#ffe2bd', strength = 0.8, tint = 0.07) => {
    const [x, y] = TP(u, v);
    lamps.push({ x, y, r, color, strength, tint });
  };

  // bridge: consoles along the nose, chairs bolted down, the plot table
  let fixed = consoleRow([0.4, 4.4], [0.4, -4.4], { depth: 0.7 }) + consoleRow([2.3, -9.4], [7.6, -9.4]) + consoleRow([7.6, 9.4], [2.3, 9.4]);
  fixed += place(4.6 * M, 0, 0, rect(-110, -160, 220, 320, { fill: '#2b3134', stroke: '#090a0b', 'stroke-width': 4, rx: 8 }) + rect(-96, -146, 192, 292, { fill: '#112026' }) + rect(-96, -146, 192, 292, { fill: 'url(#solar)', opacity: 0.45 }));
  fixed += [[2.7, -2.4], [2.7, 2.4], [2.7, 0]].map(([u, v]) => circle(u * M, v * M, 36, { fill: '#3a3f42', stroke: '#090a0b', 'stroke-width': 3 }) + rect(u * M - 30, v * M - 26, 22, 52, { fill: '#59402f', stroke: '#090a0b', 'stroke-width': 2 })).join('');

  // comms: racks, one console still wired
  fixed += rackRow([9, -9.2], [12.6, -9.2], { depth: 0.7 }) + rackRow([16, -4.6], [20.6, -4.6], { depth: 0.7 }) + consoleRow([9, -2.4], [14.5, -2.4], { depth: 0.5 });
  dk.chair(10.4, -3.4, 200); dk.crate(14.6, -6.8, 16); dk.sack(13.2, -5.4, 40); dk.barrel(18.6, -3, {});
  dk.table(12, -6, 0.42); dk.stool(11.2, -6.5); dk.stool(12.9, -5.5);

  // crew: bunks along the walls, the gang's bedding on the floor
  for (const u of [9.4, 11.4]) dk.bed(u, 8.7, 0, { s: 0.9 });
  for (const v of [3, 5.1, 7]) dk.bed(14.2, v > 6 ? 7 : v, 90, { s: 0.9 });
  fixed += mattress(17.6, 3.2, 8) + mattress(10.8, 3.2, -6) + art.counter([19, 1.9], [20.7, 1.9], 0.34, { top: '#55504a', edge: '#23201c' });
  dk.sack(9.1, 5.2, 12); dk.crate(16, 4.1, -20);

  // corridor: pipes along the wall, lamps
  fixed += art.pipe([[9, -1.3], [20, -1.3]], { w: 11, color: '#6e4e36' }) + art.pipe([[22, 1.25], [39, 1.25]], { w: 11, color: '#54595b' });
  fixed += hazardStrip(20.4, -1.5, 20.8, 1.5) + hazardStrip(38.8, -1.5, 39.2, 1.5) + ladder(11, 0) + ladder(25, 0);

  // mess: long tables, galley along the north wall
  fixed += art.counter([21.5, -7.6], [26.6, -7.6], 0.6, { top: '#6a665c', edge: '#2a2822' }) + art.stove(24, -7.42, 0) + art.basin(22.4, -7.5, 0);
  fixed += art.shelf([21.2, -6.7], [21.2, -3], { depth: 0.3 });
  for (const [u, v] of [[24.4, -4.2], [28.4, -4.2]]) {
    fixed += place(u * M, v * M, 0, rect(-160, -44, 320, 88, { fill: '#000', opacity: 0.4, transform: 'translate(6 8)' }) + rect(-160, -44, 320, 88, { fill: '#5a5e5d', stroke: '#0c0d0e', 'stroke-width': 4 }));
    for (const du of [-1.1, 0, 1.1]) { dk.stool(u + du, v - 0.74); dk.stool(u + du, v + 0.74); }
  }
  dk.crate(30.9, -2.5, 8); dk.crate(30.2, -7.2, -14); dk.barrel(29, -2.4, {}); dk.table(26.4, -2.6, 0.42);

  // workshop: bench, lathe, the ladder to the hatch
  fixed += art.workbench(35, -7.5, 0, 3.2) + art.lathe(33, -3, 90) + ladder(37.5, -3.6) + art.shelf([39.7, -7.6], [39.7, -4.8], { depth: 0.3, goods: ['#5e6463', '#7a2c28', '#8a6a2c'] });
  dk.cart(35.2, -5, 30); dk.bottle(33, -6.6, '#3f5f66'); dk.bottle(33.5, -6.1, '#7a2c28'); dk.engine(38.2, -2.5, 20);

  // arsenal: racks, ammunition
  fixed += gunRack(21.3, 2.2, 90, 2.4) + gunRack(21.3, 5.1, 90, 2.4) + gunRack(22, 7.7, 0, 2) + gunRack(24.4, 7.7, 0, 2.2) + gunRack(26.7, 3, 90, 2);
  dk.crate(23.2, 3.2, 12, { s: 0.9, kind: 'ammo' }); dk.crate(24.4, 5.4, -8, { s: 0.9 }); dk.crate(23, 5.6, 40, { s: 0.9 });

  // the passage to the gallery
  fixed += hazardStrip(27.2, 7.4, 31.8, 7.8) + art.pipe([[27.3, 2], [27.3, 7.4]], { w: 12, color: '#54595b' });

  // stores: shelves, loot
  fixed += art.shelf([32.4, 7.6], [39.6, 7.6], { depth: 0.42 }) + art.shelf([39.7, 2], [39.7, 7], { depth: 0.42 }) + art.shelf([32.3, 2], [32.3, 7], { depth: 0.42 });
  for (const [u, v, r] of [[34.2, 3.4, 8], [35.4, 4.7, -14], [37.6, 3.1, 24], [37.8, 5.6, 4], [34.3, 5.8, 30]]) dk.crate(u, v, r);
  dk.barrel(36.1, 3, {}); dk.sack(38.8, 2.4, 60);

  // gallery: gun mount under the roof, ammunition feed, the lock
  fixed += place(26 * M, 15.1 * M, 0, circle(0, 0, 120, { fill: '#2a2f31', stroke: '#090a0b', 'stroke-width': 5 }) + circle(0, 0, 84, { fill: '#171a1c', stroke: '#5a6063', 'stroke-width': 4 }));
  fixed += art.pipe([[22.4, 12], [34.4, 12]], { w: 14, color: '#54595b' }) + rackRow([28.4, 15.1], [33, 15.1], { depth: 0.6 });
  fixed += hazardStrip(33.2, 15.3, 34.6, 15.6);
  dk.crate(24, 12.8, 4, { s: 0.9, kind: 'ammo' }); dk.crate(22.8, 14, -10, { s: 0.9 }); dk.drum(30, 12.8, 90);

  for (const [u, v] of [[4.8, -6], [4.8, 6], [12, -6], [12, 6], [15, 0], [29, 0], [36, 0], [25, -4.6], [30, -5.2], [36, -4.8], [24, 4.6], [29.6, 5], [36, 4.8], [24, 13.5], [32, 13.4]]) lamp(u, v, 5.6);
  lamp(28.4, -9.2, 3.4, '#ffb35c', 0.5, 0.12);

  return { floors, walls, fixed, lamps };
}

function paintHold() {
  const hd = pieces.hold;
  const floors = Object.values(HOLD_ROOMS).map((r) => art.roomFloor(r.poly, r.kind, r.tone)).join('');
  const { walls } = paintPartitions(HOLD_PARTITIONS, 'hold');
  const lamps = [];
  const lamp = (u, v, r, color = '#9fd0ff', strength = 0.8, tint = 0.1) => {
    const [x, y] = TP(u, v);
    lamps.push({ x, y, r, color, strength, tint });
  };

  // automation post: rows of cabinets, the control desk in the middle, all of it alive
  let fixed = '';
  for (const v of [-8.8, -6.4, 5.6, 8]) fixed += rackRow([3, v], [12.6, v], { live: true });
  fixed += rackRow([13.7, -5], [13.7, 5], { live: true, depth: 0.7 });
  fixed += consoleRow([5, -2.2], [10.6, -2.2], { screens: 'live', depth: 0.7 }) + consoleRow([10.6, 2.2], [5, 2.2], { screens: 'live', depth: 0.7 }) + consoleRow([0.4, 4], [0.4, -4], { screens: 'live', depth: 0.7 });
  fixed += place(7.8 * M, 0, 0, rect(-126, -62, 252, 124, { fill: '#2b3134', stroke: '#090a0b', 'stroke-width': 4, rx: 6 }) + rect(-112, -48, 224, 96, { fill: '#0c2a2a', stroke: '#050607', 'stroke-width': 3 })
    + rect(-100, -36, 200, 72, { fill: 'url(#solar)', opacity: 0.7 }) + circle(0, 0, 18, { fill: '#c23a2a', stroke: '#2a0a06', 'stroke-width': 4 }));
  fixed += art.pipe([[2.4, 4.2], [13.2, 4.2]], { w: 12, color: '#6e4e36' }) + art.pipe([[2.4, -4.3], [13.2, -4.3]], { w: 12, color: '#54595b' }) + ladder(11, 0);
  hd.chair(7.8, 1.1, 180); hd.chair(4.6, -3.2, 90);
  hd.crate(2.8, 3, 20, { s: 0.85 }); hd.sack(12.6, 2.8, 30);

  // pipe spaces either side of the passage
  for (const v of [-4.4, -3.6, -2.8, -2.1, 2.1, 2.8, 3.6, 4.4]) fixed += art.pipe([[15.1, v], [20.9, v]], { w: 26, color: v > 0 ? '#54595b' : '#6e4e36' });

  // stores
  fixed += art.shelf([21.4, -7.6], [29.6, -7.6], { depth: 0.5 }) + art.shelf([21.4, 7.6], [29.6, 7.6], { depth: 0.5 }) + ladder(25, 0);
  fixed += art.shelf([21.5, -5], [21.5, -1.6], { depth: 0.5 }) + art.shelf([21.5, 1.6], [21.5, 5], { depth: 0.5 });
  hd.crate(25, -5, 12); hd.crate(26.2, -4.4, -20); hd.crate(24.2, -4.1, 40); hd.crate(27.5, 4, 8); hd.crate(26.4, 3.1, -6); hd.crate(28.6, 2.7, 34); hd.crate(27.9, -2.5, 16); hd.barrel(23.6, 3.4, {}); hd.barrel(24.2, 4.2, {}); hd.sack(28.6, 6, 10);

  // bay: open cargo floor, cargo rings, containers somebody never got out
  let rings = '';
  for (let u = 31.5; u < 40; u += 2.6) for (const v of [-6, 6]) rings += circle(u * M, v * M, 12, { fill: 'none', stroke: '#17191a', 'stroke-width': 4 });
  fixed += rings + hazardStrip(38.6, -3, 39.3, 3);
  fixed += svgPath(polyPath([[31, -0.5], [39, -0.5], [39, 0.5], [31, 0.5]]), { fill: 'url(#tread)', opacity: 0.4 });
  hd.container(34.6, -5.4, 0, 'ТК-77'); hd.container(35, 4.8, 0, 'CD-1180'); hd.plates(33.6, 2.1, 0, { w: 2.2, h: 1.3 }); hd.crate(37.6, 2.1, 14);

  for (const [u, v] of [[8, 0], [4.4, -5], [4.4, 5], [11, -5], [11, 5]]) lamp(u, v, 5.2, '#7fe0d0', 0.82, 0.14);
  for (const [u, v] of [[18, 0], [25, 0], [34, 0]]) lamp(u, v, 6, '#ffd9a8', 0.8, 0.08);
  return { floors, walls, fixed, lamps };
}

/* ------------------------------------------------------------------ *
 *  Engine end, the cut, the crane                                     *
 * ------------------------------------------------------------------ */

const LEGS = [[39.4, -14], [47.6, -14], [39.4, 14], [47.6, 14]];
const GIRDER = { u: [42.3, 44.7], v: [-15, 15] };

/** Engine hall floor: bare beds where the machines were. */
function paintEngineHall() {
  const dk = pieces.deck;
  const pts = ENGINE;
  let s = hulk.plating(pts, { tone: '#4a4a44', row: [2, 3], len: [3, 6], rust: 0.3 });
  // machine beds
  for (const [u, v, r] of [[52, -5, 3], [52, 5, 3], [57.5, 0, 3.4]]) {
    s += circle(u * M, v * M, r * M, { fill: '#25282a', stroke: '#0d0e0f', 'stroke-width': 8 }) + circle(u * M, v * M, r * 0.8 * M, { fill: 'none', stroke: '#6a7072', 'stroke-width': 7, opacity: 0.5, 'stroke-dasharray': '18 26' });
    for (let a = 0; a < 12; a++) s += circle((u + Math.cos(a / 1.91) * r * 0.9) * M, (v + Math.sin(a / 1.91) * r * 0.9) * M, 9, { fill: '#3d4244', stroke: '#0a0b0c', 'stroke-width': 2 });
  }
  for (const v of [-6, 0, 6]) s += rect(60.4 * M, (v - 1.1) * M, 2.6 * M, 2.2 * M, { fill: '#17191a', stroke: '#0d0e0f', 'stroke-width': 6 });
  s += art.pipe([[48, -9.8], [59, -9.8]], { w: 16, color: '#6e4e36' }) + art.pipe([[48, 8.8], [55, 8.8]], { w: 16, color: '#54595b' });
  s += hulk.scars(pts, 18);
  dk.engine(55, 7, 40); dk.plates(50.4, -8, 8); dk.plates(49, 0.8, 90, { w: 2.2, h: 1.4 }); dk.drum(56, -8, 12); dk.cart(48.8, 7.4, -30);
  dk.bottle(49, 5.4, '#7a2c28'); dk.bottle(49.5, 5, '#3f5f66'); dk.crate(58.6, 6.9, 10); dk.crate(61, -3.6, -30);
  return s;
}

/** Hull sides and frames of the engine room, the walls it still has. */
function paintEngineFrames() {
  let ribs = '';
  const rib = (u, v0, v1) => rect(u * M, v0 * M, 70, (v1 - v0) * M, { fill: '#454c4f', stroke: '#090a0b', 'stroke-width': 5 }) + rect(u * M + 6, v0 * M, 12, (v1 - v0) * M, { fill: '#fff', opacity: 0.1 });
  for (let u = 47; u <= 59; u += 3) ribs += rib(u, 9, 11);
  for (const u of [57, 60]) ribs += rib(u, -11, -9);
  for (let v = -6; v <= 6; v += 3) ribs += rect(62.3 * M, v * M, 70, 70, { fill: '#454c4f', stroke: '#090a0b', 'stroke-width': 5 });
  const northWall = linePath([[47, -11], [56, -11]]);
  const sternEdge = linePath([[60, -11], [63, -8], [63, 8], [60, 11]]);
  const walls = svgPath(northWall, { fill: 'none', stroke: '#090a0b', 'stroke-width': 62 }) + svgPath(northWall, { fill: 'none', stroke: '#4a5154', 'stroke-width': 48 })
    + svgPath(sternEdge, { fill: 'none', stroke: '#090a0b', 'stroke-width': 18, opacity: 0.8 })
    + svgPath(sternEdge, { fill: 'none', stroke: '#596064', 'stroke-width': 8, opacity: 0.8 });
  return { ribs, walls };
}

/** The cut seen from the deck: down into the pit, walls showing the decks they cut through. */
function paintPit(view) {
  let s = view === 'hold' ? '' : rect(40 * M, -11 * M, 7 * M, 22 * M, { fill: '#231a15' });
  let trash = '';
  for (let i = 0; i < 70; i++) {
    const [u, v] = [rng.range(40.4, 46.6), rng.range(-10.6, 10.6)];
    trash += place(u * M, v * M, rng.range(0, 180), rect(rng.range(-60, -12), -8, rng.range(24, 90), rng.range(10, 26), { fill: shade(rng.pick([...PALETTE.hull, ...PALETTE.rust]), rng.jitter(0.1)), stroke: '#0a0b0c', 'stroke-width': 2 }));
  }
  s += g(trash, { opacity: view === 'hold' ? 0.9 : 0.55 });
  for (const u of [41.8, 45.2]) s += svgPath(linePath([[u, -11], [u, 11]]), { fill: 'none', stroke: '#120c08', 'stroke-width': 18, opacity: 0.6 });
  if (view !== 'hold') {
    // from up here the bottom sits in the shade of the sides, walls of the cut show as strips
    s += rect(40 * M, -11 * M, 7 * M, 22 * M, { fill: '#000', opacity: 0.42 })
      + rect(40 * M, -11 * M, 90, 22 * M, { fill: '#000', opacity: 0.72, filter: 'url(#b16)' })
      + rect(47 * M - 90, -11 * M, 90, 22 * M, { fill: '#caa07a', opacity: 0.12, filter: 'url(#b16)' })
      + rect(40 * M, -11 * M, 7 * M, 80, { fill: '#000', opacity: 0.6, filter: 'url(#b16)' });
    for (const u of [40, 47]) {
      s += rect(u * M - 20, -11 * M, 40, 22 * M, { fill: '#a7adaf', stroke: '#0a0b0c', 'stroke-width': 4 });
      for (let v = -10.6; v < 11; v += 1.2) s += rect(u * M - 20, v * M, 40, 18, { fill: '#3a3f42' });
    }
  }
  return g(s, { 'clip-path': hulk.clipTo(box(40, -11, 47, 11)) });
}

/** The scaffold in the cut: poles and braces, stairs up one side. `top`: the planked top instead. */
function paintScaffold(view) {
  const [u0, u1] = SCAFFOLD.u;
  const [v0, v1] = SCAFFOLD.v;
  const [x, y, w, h] = [u0 * M, v0 * M, (u1 - u0) * M, (v1 - v0) * M];
  const pole = (cx, cy) => circle(cx, cy, 11, { fill: '#b08a3c', stroke: '#14100a', 'stroke-width': 3 });
  let s = '';
  if (view === 'top') {
    s += rect(x + 22, y + 30, w, h, { fill: '#000', opacity: 0.5, filter: 'url(#b8)' });
    for (let px = x; px < x + w - 20; px += 34) s += rect(px, y, 32, h, { fill: shade('#7a5a36', rng.jitter(0.14)), stroke: '#1a120b', 'stroke-width': 2.4 });
    s += rect(x + w - 130, y + h - 120, 120, 110, { fill: '#17191a', stroke: '#0a0b0c', 'stroke-width': 4 });
    s += rect(x, y, w, h, { fill: 'none', stroke: '#c7a23a', 'stroke-width': 8 });
    for (let px = x; px <= x + w; px += w / 4) s += pole(px, y) + pole(px, y + h);
    return s;
  }
  s += rect(x, y, w, h, { fill: '#000', opacity: view === 'hold' ? 0.2 : 0.3 });
  for (let i = 0; i < 4; i++) {
    const [p0, p1] = [x + (w * i) / 4, x + (w * (i + 1)) / 4];
    s += line(p0, y, p1, y + h, { stroke: '#8a6a2c', 'stroke-width': 7 }) + line(p1, y, p0, y + h, { stroke: '#8a6a2c', 'stroke-width': 7 });
  }
  // stairs run down the long side, flight by flight
  for (let k = 0; k < 13; k++) s += rect(x + 40 + k * 28, y + h - 92, 24, 80, { fill: '#6f7374', stroke: '#101112', 'stroke-width': 2.4 });
  s += rect(x, y, w, h, { fill: 'none', stroke: '#b08a3c', 'stroke-width': 12 });
  for (let px = x; px <= x + w; px += w / 4) s += pole(px, y) + pole(px, y + h);
  return s;
}

/** Crane legs on the ground, with their pads. */
function paintCraneLegs() {
  return LEGS.map(([u, v]) => place(u * M, v * M, 0, rect(-92, -92, 184, 184, { fill: '#3a3e40', stroke: '#0a0b0c', 'stroke-width': 5 })
    + rect(-62, -62, 124, 124, { fill: 'url(#hazard)', stroke: '#0a0b0c', 'stroke-width': 5 })
    + rect(-34, -34, 68, 68, { fill: '#50565a', stroke: '#0a0b0c', 'stroke-width': 4 }))).join('');
}

/** The crane overhead: end beams on the legs, the main girder, the cab where the gang keeps a look-out. */
function paintCraneTop() {
  const truss = (u0, v0, u1, v1) => {
    const [x, y, w, h] = [u0 * M, v0 * M, (u1 - u0) * M, (v1 - v0) * M];
    let s = rect(x, y, w, h, { fill: '#16130c', opacity: 0.4 });
    const alongV = h > w;
    const [len, cross] = alongV ? [h, w] : [w, h];
    for (let t = 0; t < len; t += cross) {
      const [a, b] = alongV ? [[x, y + t], [x + w, y + Math.min(t + cross, len)]] : [[x + t, y], [x + Math.min(t + cross, len), y + h]];
      const [c, d] = alongV ? [[x + w, y + t], [x, y + Math.min(t + cross, len)]] : [[x + t, y + h], [x + Math.min(t + cross, len), y]];
      s += line(...a, ...b, { stroke: '#a88a2c', 'stroke-width': 12 }) + line(...c, ...d, { stroke: '#8f7524', 'stroke-width': 12 });
      s += alongV ? line(x, y + t, x + w, y + t, { stroke: '#7a6420', 'stroke-width': 14 }) : line(x + t, y, x + t, y + h, { stroke: '#7a6420', 'stroke-width': 14 });
    }
    return s + rect(x, y, w, h, { fill: 'none', stroke: '#14100a', 'stroke-width': 24 }) + rect(x, y, w, h, { fill: 'none', stroke: '#c9a227', 'stroke-width': 14 });
  };
  const ends = truss(38.6, -14.6, 48.4, -13.4) + truss(38.6, 13.4, 48.4, 14.6);
  const girder = truss(...[GIRDER.u[0], GIRDER.v[0], GIRDER.u[1], GIRDER.v[1]]);
  const walk = rect(43.1 * M, -15 * M, 0.8 * M, 30 * M, { fill: 'url(#grate)', opacity: 0.9 });
  const trolley = rect(41.9 * M, 0.5 * M, 3.2 * M, 2.4 * M, { fill: '#4a4f50', stroke: '#0a0b0c', 'stroke-width': 6 }) + circle(43.5 * M, 1.7 * M, 40, { fill: '#17191a', stroke: '#8a8f90', 'stroke-width': 7 });
  const cab = rect(41.6 * M, 10 * M, 3.8 * M, 3.4 * M, { fill: '#a88a2c', stroke: '#0a0b0c', 'stroke-width': 7 })
    + rect(41.8 * M, 10.2 * M, 3.4 * M, 3 * M, { fill: 'url(#corr)', opacity: 0.6 })
    + rect(41.8 * M, 12.6 * M, 3.4 * M, 0.6 * M, { fill: '#17242b', stroke: '#0a0b0c', 'stroke-width': 4 })
    + rect(42 * M, 10.4 * M, 1.2 * M, 1.2 * M, { fill: '#7a2c28', opacity: 0.8 });
  return { shadowShapes: [box(38.6, -14.6, 48.4, -13.4), box(38.6, 13.4, 48.4, 14.6), box(GIRDER.u[0], GIRDER.v[0], GIRDER.u[1], GIRDER.v[1]), box(41.6, 10, 45.4, 13.4)], body: ends + girder + walk + trolley + cab };
}

/** The dump: hull plate, frames and pipe, thrown down in a heap. */
function paintHeap() {
  const [cx, cy] = [42.5, 63];
  const heapRng = makeRng(61);
  const d = polyPath(HEAP);
  let items = [];
  for (let i = 0; i < 420; i++) {
    const p = [heapRng.range(35.5, 49.5), heapRng.range(57.6, 67.4)];
    if (!pointInPoly(p, HEAP)) continue;
    const dist = Math.hypot((p[0] - cx) / 7, (p[1] - cy) / 4.6);
    const kind = heapRng.weighted({ plate: 6, rib: 2, pipe: 1.4 });
    const tone = shade(heapRng.pick([...PALETTE.hull, ...PALETTE.rust, ...PALETTE.zinc]), (1 - dist) * 0.16 + heapRng.jitter(0.1));
    const w = heapRng.range(60, 240);
    const h = kind === 'plate' ? heapRng.range(40, 150) : heapRng.range(12, 30);
    const shape = kind === 'pipe'
      ? rect(-w / 2, -h / 2, w, h, { fill: tone, stroke: '#0a0b0c', 'stroke-width': 2.6, rx: h / 2 }) + rect(-w / 2 + 4, -h / 2 + 3, w - 8, 3, { fill: '#fff', opacity: 0.2 })
      : rect(-w / 2, -h / 2, w, h, { fill: tone, stroke: '#0a0b0c', 'stroke-width': 3 }) + rect(-w / 2 + 2, -h / 2 + 2, w - 4, 4, { fill: '#fff', opacity: 0.14 });
    items.push({ dist, draw: place(p[0] * M, p[1] * M, heapRng.range(0, 180), rect(-w / 2 + 7, -h / 2 + 9, w, h, { fill: '#000', opacity: 0.4 }) + shape) });
  }
  items = items.sort((a, b) => b.dist - a.dist);
  return svgPath(d, { fill: '#17110c', stroke: '#17110c', 'stroke-width': 60, 'stroke-linejoin': 'round', opacity: 0.92, filter: 'url(#b8)' }) + items.map((i) => i.draw).join('');
}

/** Tarp stretched on poles over the camp's table. */
function paintAwning() {
  const [x, y, w, h] = [84 * M, 61 * M, 5 * M, 3.6 * M];
  const tone = PALETTE.tarp[0];
  let s = rect(x, y, w, h, { fill: tone, stroke: '#0f0c09', 'stroke-width': 5 });
  for (let i = 1; i < 5; i++) s += line(x + (w * i) / 5, y, x + (w * i) / 5 - 12, y + h, { stroke: '#000', 'stroke-width': 4, opacity: 0.22 });
  s += svgPath(`M${x} ${y}Q${x + w / 2} ${y + 46} ${x + w} ${y}`, { fill: '#000', opacity: 0.16 });
  return { body: s, shadow: rect(x, y, w, h, { fill: '#000', opacity: 0.55, transform: 'translate(46 62)', filter: 'url(#b8)' }) };
}

/** The gang's mark, sprayed. */
function gangMark(x, y, s = 1, rot = 0) {
  const k = s * 100;
  return place(x * M, y * M, rot, svgPath(`M${-k} ${-k * 0.8}L0 ${k}L${k} ${-k * 0.8}M${-k * 0.5} ${-k * 0.05}H${k * 0.5}`, { fill: 'none', stroke: '#c0392b', 'stroke-width': 30 * s, 'stroke-linecap': 'round', opacity: 0.85, filter: 'url(#wearSmall)' }));
}

function paintCamp() {
  const [a, b, c] = CONTAINERS;
  const labels = ['ТК-209', 'ГРУЗ 12', 'СЕЛЕН'];
  const colors = ['#6b3528', '#2f4753', '#75602c'];
  const shells = [
    art.container({ x: a[0] + a[2] / 2, y: a[1] + a[3] / 2, len: a[2], rot: 0, color: colors[0], label: labels[0] }),
    art.container({ x: b[0] + b[2] / 2, y: b[1] + b[3] / 2, len: b[2], rot: 0, color: colors[1], label: labels[1] }),
    art.container({ x: c[0] + c[2] / 2, y: c[1] + c[3] / 2, len: c[3], rot: 90, color: colors[2], label: labels[2] }),
  ].join('');
  const shadow = CONTAINERS.map(([x, y, w, h]) => rect(x * M, y * M, w * M, h * M, { fill: '#000', opacity: 0.6, transform: 'translate(40 54)', filter: 'url(#b8)' })).join('');
  const fixed = art.generator(99, 68, 90);
  return { shells, shadow, fixed };
}

function placeYardPieces() {
  // stacks left by the sawyers
  for (const x of [69, 72.4, 75.8]) for (const y of [52, 55]) pieces.plates(x + 1.2, y + 0.75, rng.jitter(4));
  pieces.plates(15.2, 20.7, 18); pieces.plates(93.2, 34.7, -12); pieces.plates(31.2, 14.7, 30); pieces.plates(93.2, 50.7, 6);
  pieces.sled(26.2, 59.2, 8, { load: true });
  pieces.junk(30, 63, 1.3, { squash: 0.8 }); pieces.junk(61, 28.5, 1, {}); pieces.junk(11, 41, 1.1, { squash: 0.7 }); pieces.junk(99, 27, 1.2, { squash: 0.7 });

  // tools round the cut, where they were dropped
  const [ax, ay] = TP(39.2, 18);
  pieces.cart(ax, ay, 30); pieces.bottle(ax + 1, ay + 0.6, '#7a2c28'); pieces.bottle(ax + 1.5, ay + 0.2, '#3f5f66'); pieces.drum(ax - 2, ay + 2, 40);

  // barricade over the ramp
  const [w0, w1] = [TP(41, 15.6), TP(46.4, 15.6)];
  pieces.bags(w0, [w0[0] + 2.2, w0[1] - 0.23]); pieces.bags([w1[0] - 2, w1[1] + 0.21], w1); pieces.shield(TP(42.7, 16.4), TP(44.8, 16.4));
  pieces.barrel(...TP(41.4, 17), {}); pieces.crate(...TP(45.9, 17.2), 16);

  // the camp: table under the tarp, what the gang took from the sawyers
  pieces.crate(87.2, 60.2, 12); pieces.crate(90.6, 60.4, -18); pieces.crate(91.2, 61.7, 30); pieces.barrel(92, 63, {}); pieces.barrel(92.6, 63.7, {});
  pieces.barrelDown(93.6, 66.4, 40); pieces.bags([82.2, 60.5], [82.2, 64.8], { rows: 2 }); pieces.bags([89.5, 70.4], [95, 70.6], { rows: 2 });
  pieces.crate(97.4, 65.6, 12); pieces.barrel(96.6, 69.4, {}); pieces.bottle(100.4, 66, '#3f5f66');
  pieces.junk(103, 58, 1, { squash: 0.7 });

  // along the hull
  const nearHull = [[-11.6, 45], [-11.8, 38], [18.6, 30], [18.4, 13.4]];
  for (const [v, u] of nearHull) pieces.crate(...TP(u, v), rng.range(0, 90));
  pieces.barrel(...TP(36, -10), {}); pieces.barrelDown(...TP(22, -10.6), 30); pieces.bags(TP(33.5, -12), TP(36.5, -12.1), { rows: 1 });
}

/* ------------------------------------------------------------------ *
 *  Assembly                                                           *
 * ------------------------------------------------------------------ */

const SHIP_SHADOW = { dx: 120, dy: 160 };
const CLIP_ROOMS = (rooms) => {
  const id = art.uid('rooms');
  art.defs.push(`<clipPath id="${id}">${rooms.map((r) => svgPath(shipD(r.poly))).join('')}</clipPath>`);
  return `url(#${id})`;
};

function build() {
  const terrain = paintLand();
  const ramp = paintRamp();
  const deck = paintDeck();
  const hold = paintHold();
  const engineFloor = paintEngineHall();
  const frames = paintEngineFrames();
  const pitTop = paintPit('deck');
  const pitBottom = paintPit('hold');
  const heap = paintHeap();
  const camp = paintCamp();
  const awning = paintAwning();
  const crane = paintCraneTop();
  const nozzles = hulk.nozzles();
  const roof = hulk.foreTop();
  const sawn = hulk.sawnEdge();
  placeYardPieces();

  const turrets = frame(hulk.turret(...DORSAL, 2.2, 24) + hulk.turret(...SIDE_S.at, 1.4, 70, { barrels: 2 }) + hulk.turret(...SIDE_N.at, 1.4, -100, { barrels: 2 }));
  const hatch4 = frame(art.hatchShape(37.5 * M, -3.6 * M, 56) + hazardRing(37.5, -3.6, 0.76));

  /* main level */
  const hullFoot = frame(svgPath(polyPath(FORE_OUTLINE), { fill: 'none', stroke: '#0a0705', 'stroke-width': 120, opacity: 0.75, filter: 'url(#b16)', 'stroke-linejoin': 'round' })
    + svgPath(polyPath(ENGINE), { fill: 'none', stroke: '#0a0705', 'stroke-width': 80, opacity: 0.6, filter: 'url(#b16)' }));
  const drifts = frame(land.drift(polyPath(FORE_OUTLINE), 260, { opacity: 0.45, transform: 'translate(-40 -50)' }) + land.drift(polyPath(ENGINE), 180, { opacity: 0.4, transform: 'translate(-30 -40)' }));

  const silhouette = (o = {}) => frame(svgPath(polyPath(FORE_OUTLINE), { fill: '#000' }), o);
  const hullShadow = g(silhouette({}), { transform: `translate(${SHIP_SHADOW.dx} ${SHIP_SHADOW.dy})`, opacity: 0.6, filter: 'url(#shadowBlur)' });

  const nozzleBodies = frame(nozzles.map((n) => n.s).join(''));
  const nozzleShadow = g(frame(nozzles.map((n) => svgPath(polyPath(n.pts), { fill: '#000' })).join('')), { transform: 'translate(60 80)', opacity: 0.6, filter: 'url(#shadowBlur)' });
  const radiators = frame(hulk.radiators());
  const radiatorShadow = g(frame(svgPath(polyPath([[50, -11], [56, -11], [56, -19], [50, -19]]), { fill: '#000' }) + svgPath(polyPath([[50, 11], [56, 11], [60, 17], [54, 18]]), { fill: '#000' })), { transform: 'translate(70 92)', opacity: 0.5, filter: 'url(#shadowBlur)' });
  const craneShadow = g(frame(crane.shadowShapes.map((pts) => svgPath(polyPath(pts), { fill: '#000' })).join('')), { transform: 'translate(170 230)', opacity: 0.42, filter: 'url(#shadowBlur)' });
  const craneLegs = frame(paintCraneLegs());
  const heapShadow = svgPath(polyPath(HEAP), { fill: '#000', transform: 'translate(70 95)', opacity: 0.55, filter: 'url(#shadowBlur)' });

  const outdoorFloor = terrain.floor + hullFoot;
  const hardFloor = frame(pitTop) + ramp + frame(engineFloor);
  const pitScaffold = frame(paintScaffold('deck'));
  const onGround = [terrain.stones, terrain.boulders].join('\n');
  const structures = [heap, camp.fixed, craneLegs, frame(frames.walls + frames.ribs), nozzleBodies, radiators, pitScaffold, camp.shells].join('\n');
  const outdoorShadows = [hullShadow, heapShadow, camp.shadow, nozzleShadow, radiatorShadow].join('\n');
  const overheadShadows = [awning.shadow, craneShadow].join('\n');

  // the lamps of the site
  const flood = (u, v, r, color = '#d7ecff', strength = 0.9) => art.addLight(...TP(u, v), r, color, { strength, tint: 0.12 });
  flood(43.5, -3, 11); flood(43.5, 6, 9); flood(43.5, 15, 7, '#ffc27a', 0.8);
  art.addLight(87, 62.6, 8, '#ffc27a', { strength: 0.9, tint: 0.3 }); art.addLight(92, 66, 6, '#ff9a4a', { strength: 0.85, tint: 0.34 });
  art.addLight(99, 66, 3.6, '#cfe6ff', { strength: 0.6, tint: 0.2 });
  flood(34.5, 17.6, 3.6, '#ff6a5a', 0.5);
  art.lampLine([84.4, 60], [90, 60.2], 3); art.lampLine([84.4, 66.8], [90, 66.6], 3);
  for (const [u, v, color] of [[43.5, -14.2, '#d7ecff'], [43.5, 14.2, '#ffc27a'], [30, 0, '#ff3a2a'], [26, 16, '#ff3a2a'], [8, -10, '#ff3a2a']]) {
    const [x, y] = TP(u, v);
    art.bulb(x, y, color, { r: 8, reach: 0.4, strength: 0.2, tint: 0.2 });
  }

  const dust = {
    film: rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.22 }),
    top: rect(0, 0, W, H, { filter: 'url(#dustVeil)', opacity: 0.55 }) + rect(0, 0, W, H, { filter: 'url(#dustBank)', opacity: 0.1 }),
  };

  /* interiors */
  const roomsClip = CLIP_ROOMS(Object.values(ROOMS));
  const deckArt = g(frame(deck.floors + deck.fixed), { filter: 'url(#propWeather)' });
  const deckLight = art.roomLight(deck.lamps, { dark: '#a39ea4' });
  const deckBones = frame(deck.walls + hullWall(FORE_OUTLINE, DECK_GAPS) + tornPlates(...DECK_GAPS[0]) + lockDoor());

  /* hold level */
  const holdRoomsClip = CLIP_ROOMS(Object.values(HOLD_ROOMS));
  const tube = paintTube();
  const bedrock = basalt(art, '', '#171312');
  const holdPit = paintPitFloor(pitBottom);
  const pitClip = CLIP_ROOMS([{ poly: HOLD_PIT }]);
  const holdScaffold = frame(paintScaffold('hold'));
  const holdArt = g(frame(hold.floors + hold.fixed), { filter: 'url(#propWeather)' });
  const holdLight = art.roomLight(hold.lamps, { dark: '#77778a' });
  const holdBones = frame(hold.walls + hullWall(HOLD_OUTLINE, HOLD_GAPS) + tornPlates(...HOLD_GAPS[0], 8) + sternDoor());

  /* top level */
  const top = [g(frame(roof.lower + roof.body + sawn), { filter: 'url(#roofWeather)' }), turrets, hatch4, frame(paintScaffold('top')), gangMark(...TP(36, 4.4), 0.9, -6)].join('\n');
  const overhead = frame(crane.body);

  const fullMap = `M0 0H${W}V${H}H0Z`;
  const night = art.nightLight({ floors: [{ d: fullMap, ambient: 0.42 }] });
  const day = art.dayLight();

  const looks = {
    night: { light: night.ground, topLight: night.ground, glowGround: art.glow.ground.join(''), glowTop: art.glow.roofs.join('') },
    day: { light: day.ground, topLight: day.roofs, glowGround: art.unlit.ground.join(''), glowTop: art.unlit.roofs.join('') },
  };

  const pieceSvg = (level) => movables.filter((p) => p.level === level).map((p) => g(g(p.svg, { filter: 'url(#propWeather)' }), { filter: 'url(#propDust)' })).join('');

  const groundDoc = (time, things = '', deckThings = '') => art.document(
    outdoorFloor + (time === 'day' ? day.floor : '') + drifts + hardFloor + onGround + outdoorShadows + structures + things + overheadShadows + awning.body + dust.film + looks[time].light + g(deckArt + deckThings + deckLight, { 'clip-path': roomsClip }) + deckBones + looks[time].glowGround,
    { time, scale: ART_SCALE },
  );
  const pitSky = (time) => (time === 'night' ? rect(0, 0, W, H, { fill: '#a9a8ba', style: 'mix-blend-mode:multiply' }) : '');
  const holdDoc = (time, things = '') => {
    const pit = g(holdPit + holdScaffold + pitSky(time), { 'clip-path': pitClip });
    return art.document(bedrock + tube.art + pit + g(holdArt + things + holdLight, { 'clip-path': holdRoomsClip }) + holdBones, { time, scale: ART_SCALE });
  };

  // how a place lights what stands on it: mid grey under the same shadows and the same light
  const grey = rect(0, 0, W, H, { fill: PROBE_GREY });
  const groundProbe = (time) => art.document(grey + outdoorShadows + overheadShadows + looks[time].light + g(grey + deckLight, { 'clip-path': roomsClip }), { time, scale: ART_SCALE });
  const holdProbe = (time) => art.document(g(grey + pitSky(time), { 'clip-path': pitClip }) + g(grey + holdLight, { 'clip-path': holdRoomsClip }), { time, scale: ART_SCALE });

  // the open rock of the tube, without the part of it the hold took: its edge is read off for walls
  const outsideHold = art.uid('outsideHold');
  art.defs.push(`<mask id="${outsideHold}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${frame(svgPath(polyPath(HOLD_OUTLINE), { fill: '#000' }))}</mask>`);
  const topDoc = (time) => art.document(art.cutOut(top + overhead, dust.top + looks[time].topLight) + looks[time].glowTop, { time, scale: ART_SCALE });

  return {
    layers: {
      'hold-night.svg': holdDoc('night'), 'hold-day.svg': holdDoc('day'),
      'ground-night.svg': groundDoc('night'), 'ground-day.svg': groundDoc('day'),
      'top-night.svg': topDoc('night'), 'top-day.svg': topDoc('day'),
    },
    flat: {
      hold: { night: holdDoc('night', pieceSvg('hold')), day: holdDoc('day', pieceSvg('hold')) },
      ground: { night: groundDoc('night', pieceSvg('ground'), pieceSvg('deck')), day: groundDoc('day', pieceSvg('ground'), pieceSvg('deck')) },
    },
    probes: { ground: { night: groundProbe('night'), day: groundProbe('day') }, hold: { night: holdProbe('night'), day: holdProbe('day') } },
    tube: art.document(g(tube.shape, { mask: `url(#${outsideHold})` }), { scale: ART_SCALE }),
    outcrops: terrain.outcrops,
    nozzles: nozzles.map((n) => n.pts),
  };
}

/** A hazard ring round a hatch, ship metres. */
function hazardRing(u, v, r) {
  return circle(u * M, v * M, r * M, { fill: 'none', stroke: 'url(#hazard)', 'stroke-width': 16, opacity: 0.8 });
}

/** The lock door at the gun gallery: the gang keeps it locked. */
function lockDoor() {
  door('deck', ...DECK_GAPS[1], { color: '#a03a2e', state: DOOR_STATE.LOCKED, shot: SHOT.lock });
  return hazardStrip(33.2, 16.3, 34.6, 16.6);
}

/** The cargo door from the hold into the cut. */
function sternDoor() {
  door('hold', ...HOLD_GAPS[1], { color: '#b08a3c', shot: SHOT.lock });
  return hazardStrip(40.25, -1.6, 40.6, 1.6);
}

/** The bottom of the cut and the ramp up to the south: dirt, sled ruts, walls of raw rock. */
function paintPitFloor(trash) {
  const d = shipD(HOLD_PIT);
  const id = art.uid('pit');
  art.defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`);
  const [south, north] = [TP(43.5, 24), TP(43.5, -11)];
  art.defs.push(`<linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="${south[0] * M}" y1="${south[1] * M}" x2="${north[0] * M}" y2="${north[1] * M}"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".4" stop-color="#000" stop-opacity=".3"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient>`);
  const ruts = [41.8, 42.8, 44.2, 45.2].map((u) => svgPath(linePath([TP(u, 24), TP(u, -10)]), { fill: 'none', stroke: '#1d110a', 'stroke-width': 20, opacity: 0.6 })).join('');
  const walls = svgPath(d, { fill: 'none', stroke: '#050403', 'stroke-width': 150, opacity: 0.8, filter: 'url(#w24)' });
  return g(land.regolith('', '#6d4630') + ruts + frame(trash) + rect(0, 0, W, H, { fill: `url(#${id}g)` }) + walls, { 'clip-path': `url(#${id})` })
    + svgPath(d, { fill: 'none', stroke: '#060504', 'stroke-width': 14 });
}

/** The lava tube: a cave with a ropy floor, from the east edge to the breach. Its width wanders. */
function paintTube() {
  const tubeRng = makeRng(31);
  const axis = smoothLine([[114, 6.4], [97, 9.6], [84, 14], [70, 15], [60, 12], TP(44, -17), TP(36.6, -14), TP(36.5, -8)], 16);
  const blobs = axis.map(([x, y], i) => {
    const r = (2.6 + Math.sin(i / 7) * 0.5 + Math.sin(i / 3.1) * 0.3 + tubeRng.jitter(0.25)) * (i > axis.length - 10 ? 0.7 : 1);
    return { x: x + tubeRng.jitter(0.3), y: y + tubeRng.jitter(0.3), r };
  });
  const shape = (grow, o) => g(blobs.map(({ x, y, r }) => circle(x * M, y * M, (r + grow) * M, o)).join(''), { filter: 'url(#ragged)' });
  const id = art.uid('tube');
  art.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">${shape(0, { fill: '#fff' })}</mask>`);
  let ropes = '';
  for (let i = 0; i < 260; i++) {
    const c = axis[Math.floor(tubeRng.next() * axis.length)];
    const [x, y] = [c[0] * M + tubeRng.jitter(240), c[1] * M + tubeRng.jitter(240)];
    ropes += svgPath(`M${(x - 90).toFixed(1)} ${y.toFixed(1)}q45 ${tubeRng.jitter(70).toFixed(1)} 90 0t90 0`, { fill: 'none', stroke: tubeRng.pick(['#231b18', '#6e5a50']), 'stroke-width': tubeRng.range(5, 12), opacity: 0.55 });
  }
  const falls = [[97, 10.2, 1.3], [71, 16, 1.1], [62, 10.6, 1.2], [83, 12.6, 0.8], [66, 13.4, 0.7]].map(([x, y, r]) => land.boulder(x * M, y * M, r * M, { squash: 0.75, tones: ['#4a3f3a', '#544740', '#3f3532'] }));
  const scree = land.stones(420, ([x, y]) => axis.some((p) => Math.hypot(p[0] - x, p[1] - y) < 2.2), { min: 6, max: 20, tones: ['#3e3430', '#4b3f3a', '#2f2826'] });
  return {
    art: shape(0.5, { fill: '#060505' })
      + g(rect(0, 0, W, H, { fill: '#41352f', filter: 'url(#basalt)' }) + ropes + scree.shadow + scree.body + falls.map((b) => b.shadow + b.body).join(''), { mask: `url(#${id})` }),
    shape: shape(0, { fill: '#fff' }),
  };
}

/* ------------------------------------------------------------------ *
 *  Scenes                                                             *
 * ------------------------------------------------------------------ */

const SLUG = 'cargodrop-sawyard';
const ASSETS = `systems/spaceholder/assets/scenes/${SLUG}`;
const PACK_SRC = path.join(ROOT, 'pack-src', 'sh-scenes');
const SCENE_NAME = 'Каргодроп: площадка распиловки';
const REGION_NAME = 'Каргодроп: подступы к остову';
const LEVELS = { ground: LEVEL_ID, hold: stableId(`${SLUG}:level:hold`), top: stableId(`${SLUG}:level:top`) };
const OVERHEAD_ELEVATION = 3; // metres: the deckhead over the rooms
const [HOLD_BOTTOM, HOLD_TOP] = [-5, -1]; // metres: the ship is buried 5 m, the hold is under the ground
const GROUND_TOP = 4;
const TOP_BOTTOM = 5; // the top of the hull
const LEG_HALF = 0.62; // metres: a crane leg's foot, the hazard block on its pad
const TUBE_HULL_GAP = 0.2; // metres: a traced tube edge this close to the hull is the hull's own line, the hull wall stands there
const REGION_UNIT = 10; // metres in a cell of the region scene
const SCENE_SORT = 2000; // after the alley's scenes in the campaign folder
/** Which levels show a piece: what stands outside is seen from the roof too, what is indoors or underground is not. */
const PIECE_LEVELS = { ground: [LEVELS.ground, LEVELS.top], deck: [LEVELS.ground], hold: [LEVELS.hold] };

/** Ship metres, map metres to px. */
const shipPx = (p) => TP(...p).map((c) => Math.round(c * M));
const mapPx = ([x, y]) => [Math.round(x * M), Math.round(y * M)];

/** Where `p` lies along `a`–`b`, 0 to 1, or null when it is off the segment. */
function along(p, a, b) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  return t >= -1e-9 && t <= 1 + 1e-9 && Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]) < 1e-6 ? t : null;
}

/** What is left of `a`–`b` between `gaps` (pairs of points on it), as segments. */
function between(a, b, gaps) {
  const lerp = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const cuts = gaps.map(([p, q]) => [along(p, a, b), along(q, a, b)]).filter(([t0, t1]) => t0 !== null && t1 !== null)
    .map(([t0, t1]) => [Math.min(t0, t1), Math.max(t0, t1)]).sort((x, y) => x[0] - y[0]);
  const out = [];
  let from = 0;
  for (const [t0, t1] of cuts) {
    if (t0 > from) out.push([lerp(from), lerp(t0)]);
    from = t1;
  }
  if (from < 1) out.push([lerp(from), b]);
  return out;
}

/** A closed outline as segments, open at `gaps`. */
const outlineSegments = (pts, gaps = []) => pts.flatMap((a, i) => between(a, pts[(i + 1) % pts.length], gaps));

/** Partition lines as segments, open at their doors. */
const partitionSegments = (list) => list.flatMap(({ a, b, doors: gaps }) => {
  const at = (t) => (a[1] === b[1] ? [t, a[1]] : [a[0], t]);
  return between(a, b, gaps.map(([g0, g1]) => [at(g0), at(g1)]));
});

const ring = (pts) => pts.map((a, i) => [a, pts[(i + 1) % pts.length]]);
const roundPts = ([x, y], r, n = 12) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 2 * Math.PI) * r, y + Math.sin((i / n) * 2 * Math.PI) * r]);

/** The cut is a drop for whoever is on the ground: the pit and the ramp down to the landing. */
const LANDING_V = 20;
const rampIn = (v) => (v - RAMP[0][1]) / (RAMP[3][1] - RAMP[0][1]); // how far the ramp's sides have come in at `v`
const CUT_DROP = [[40, -11], [47, -11], [47, 11], [47 - rampIn(LANDING_V), LANDING_V], [40 + rampIn(LANDING_V), LANDING_V], [40, 11]];
/** The top of the ramp: here one goes down into the hold or comes up out of it. */
const LANDING = [[40 + rampIn(LANDING_V), LANDING_V], [47 - rampIn(LANDING_V), LANDING_V], RAMP[2], RAMP[3]];

/**
 * Every wall of the tactical map: `{ level, a, b, shot, door?, ds? }`, px. The hull is drawn straight from the plan,
 * so its walls come from the plan too; the tube is drawn ragged, its walls are read off the drawing (`tube`).
 */
function planWalls({ tube, outcrops, nozzles }) {
  const walls = [];
  const add = (level, shot, segments, toPx = shipPx) => {
    for (const [a, b] of segments) walls.push({ level, shot, a: toPx(a), b: toPx(b) });
  };
  const box = (u0, v0, u1, v1) => ring([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);

  // ground and deck: the hull and its rooms, what is left of the engine room, what stands in the yard
  add('ground', SHOT.warship, outlineSegments(FORE_OUTLINE, DECK_GAPS));
  add('ground', SHOT.bulkhead, partitionSegments(PARTITIONS));
  add('ground', SHOT.warship, [[[47, -11], [56, -11]]]);
  for (let u = 47; u <= 59; u += 3) add('ground', SHOT.warship, box(u, 9, u + 0.7, 11));
  for (const u of [57, 60]) add('ground', SHOT.warship, box(u, -11, u + 0.7, -9));
  for (let v = -6; v <= 6; v += 3) add('ground', SHOT.warship, box(62.3, v, 63, v + 0.7));
  for (const pts of nozzles) add('ground', SHOT.warship, ring(pts));
  for (const [u, v] of LEGS) add('ground', SHOT.scrap, box(u - LEG_HALF, v - LEG_HALF, u + LEG_HALF, v + LEG_HALF));
  add('ground', SHOT.scrap, ring(HEAP), mapPx);
  for (const [x, y, w, h] of CONTAINERS) add('ground', SHOT.sheet, box(x, y, x + w, y + h), mapPx);
  for (const rim of outcrops) add('ground', SHOT.rock, ring(rim), (p) => p.map(Math.round));

  // hold: its hull and rooms, the rock round the cut and the ramp, the tube
  add('hold', SHOT.warship, outlineSegments(HOLD_OUTLINE, HOLD_GAPS));
  add('hold', SHOT.bulkhead, partitionSegments(HOLD_PARTITIONS));
  add('hold', SHOT.rock, [[[40, -8], [40, -11]], [[40, -11], [47, -11]], [[47, -11], [47, 11]], [[47, 11], RAMP[2]], [RAMP[2], RAMP[3]], [RAMP[3], [40, 11]], [[40, 11], [40, 8]]]);
  const hullOnMap = HOLD_OUTLINE.map((p) => TP(...p));
  for (const [a, b] of tube) {
    const mid = [(a[0] + b[0]) / 2 / M, (a[1] + b[1]) / 2 / M];
    if (distToPoly(mid, hullOnMap) > TUBE_HULL_GAP) walls.push({ level: 'hold', shot: SHOT.rock, a, b });
  }

  // doors, a touch past their gaps so nothing slips by at the jambs
  const REACH = 0.04;
  for (const { level, a, b, state, shot } of doors) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uy] = [((b[0] - a[0]) / len) * REACH, ((b[1] - a[1]) / len) * REACH];
    walls.push({ level: level === 'deck' ? 'ground' : level, shot, a: shipPx([a[0] - ux, a[1] - uy]), b: shipPx([b[0] + ux, b[1] + uy]), door: true, ds: state });
  }
  return walls.filter(({ a, b }) => a[0] !== b[0] || a[1] !== b[1]);
}

/** A region only the GM sees (on the regions layer): where the turrets reach, the mines, the patrol. */
const gmZone = (key, name, quads, holes = [], color = '#c0392b') => regionDoc({ id: stableId(`${SLUG}:zone:${key}`), name, quads, holes, color });

/** Regions of the tactical map: roofs that open over the rooms, the drop of the cut, the ways between levels, the zones of fire. */
function planRegions() {
  const id = (key) => stableId(`${SLUG}:region:${key}`);
  const ship = (pts) => pts.map(shipPx);
  const [down, up] = [[LEVELS.ground, LEVELS.hold], [LEVELS.ground, LEVELS.top]];
  const ways = [
    { key: 'hatch-post', name: 'Люк: кубрик — пост автоматики', quads: [ship(roundPts([11, 0], 0.6))], levels: down },
    { key: 'hatch-stores', name: 'Люк: коридор — склад трюма', quads: [ship(roundPts([25, 0], 0.6))], levels: down },
    { key: 'hatch-roof', name: 'Люк на крышу', quads: [ship(roundPts([37.5, -3.6], 0.6))], levels: up },
    { key: 'ramp', name: 'Съезд в рез', quads: [ship(LANDING)], levels: down },
    { key: 'scaffold', name: 'Лестница лесов', quads: [ship([[44.6, -5.2], [46.4, -5.2], [46.4, -4], [44.6, -4]])], levels: [LEVELS.hold, LEVELS.top] },
  ];
  const W = TW * M;
  const H = TH * M;
  return [
    ...Object.entries(ROOMS).map(([key, { name, poly }]) => surfaceDoc({ id: id(`room:${key}`), name, quads: [ship(poly)], elevation: OVERHEAD_ELEVATION })),
    regionDoc({ id: id('drop'), name: 'Обрыв реза', quads: [ship(CUT_DROP)], levels: [LEVELS.ground], restrict: true, color: '#8a3a1c' }),
    ...ways.map(({ key, ...way }) => changeLevelDoc({ id: id(key), ...way })),
    gmZone('dorsal', 'Огонь верхней турели', [[[0, 0], [W, 0], [W, H], [0, H]]], [deadZone(TP).map(mapPx)]),
    gmZone('side-s', 'Огонь южной турели', [sector(TP, SIDE_S, 70).map(mapPx)]),
    gmZone('side-n', 'Огонь северной турели', [sector(TP, SIDE_N, 70).map(mapPx)]),
  ];
}

/** The GM's zones on the region scene, region metres to its px. */
function regionZones() {
  const px = (pts) => pts.map(([x, y]) => [Math.round((x * M) / REGION_UNIT), Math.round((y * M) / REGION_UNIT)]);
  const hills = [RIDGE_NW, RIDGE_S, WRECK_W, WRECK_NE, SPONSON_LOST, ellipsePts(CRATER)];
  const square = ([x, y], r) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];
  const { x, y, w, h } = TACTICAL;
  return [
    gmZone('region-dorsal', 'Огонь верхней турели', [px(roundPts(HULK, REGION_RANGE, 72))], [px(deadZone(RP)), ...hills.map((hill) => px(turretShadow(hill)))]),
    gmZone('region-mines', 'Мины', [px(MINES)]),
    gmZone('region-patrol', 'Круг патруля', [px(roundPts(HULK, PATROL_R + 5, 72))], [px(roundPts(HULK, PATROL_R - 5, 72))], '#8e2a7a'),
    gmZone('region-posts', 'Посты банды', GANG_POSTS.map((p) => px(square(p, 8))), [], '#8e2a7a'),
    gmZone('region-tactical', 'Тактическая карта', [px([[x, y], [x + w, y], [x + w, y + h], [x, y + h]])], [], '#3a8fb3'),
  ];
}

function buildScenes({ walls: planned, placed, probes, probeScale }) {
  const stats = makeStats(CAMPAIGN_CREATED, 0, SCENE_CORE_VERSION);
  const folder = campaignFolder(stats);
  const walls = planned.map(({ level, a, b, shot, door: isDoor, ds }, i) => wallDoc({ id: stableId(`${SLUG}:wall:${i}`), c: [...a, ...b], shot, door: isDoor, ds, levels: [LEVELS[level]] }));
  const regions = planRegions();
  const tiles = (time) => placed.map(({ piece, sprite, src }, sort) => tileDoc({
    id: stableId(`${SLUG}:tile:${piece.file}`),
    name: piece.title,
    src: src[time],
    x: sprite.x + sprite.width / 2,
    y: sprite.y + sprite.height / 2,
    width: sprite.width,
    height: sprite.height,
    tint: tintOver(probes[piece.level === 'hold' ? 'hold' : 'ground'][time], probeScale, lightBox(piece, sprite)),
    sort,
    elevation: piece.level === 'hold' ? HOLD_BOTTOM : 0,
    levels: PIECE_LEVELS[piece.level],
    cover: coverOf(piece.kind, sprite),
  }));

  // three levels: the hold under the ground, the ground with the decks, the top of the hull. The ground sees the top
  // (the roofs over the rooms open over a token, as in the alley), the top sees the ground; nothing is seen from the hold.
  const tactical = Object.entries(TIMES).map(([time, label], i) => sceneDoc({
    id: stableId(`${SLUG}:scene:${time}`),
    name: `${SCENE_NAME} (${label})`,
    width: TW,
    height: TH,
    levels: [
      levelDoc({ name: 'Земля и палуба', background: `${ASSETS}/ground-${time}.webp`, bottom: 0, top: GROUND_TOP, visible: [LEVELS.top], fog: `${ASSETS}/top-${time}.webp`, sort: 1 }),
      levelDoc({ id: LEVELS.hold, name: 'Трюм', background: `${ASSETS}/hold-${time}.webp`, bottom: HOLD_BOTTOM, top: HOLD_TOP }),
      levelDoc({ id: LEVELS.top, name: 'Верх корпуса', background: `${ASSETS}/top-${time}.webp`, bottom: TOP_BOTTOM, visible: [LEVELS.ground], sort: 2 }),
    ],
    thumb: `${ASSETS}/preview-${time}.webp`,
    tokenVision: true,
    fogMode: FOG_MODE.DISABLED,
    walls,
    tiles: tiles(time),
    regions,
    folder: folder._id,
    sort: SCENE_SORT + 2000 + i * 1000,
    stats,
  }));

  // the region: one level, a cell is 10 m; what the turrets reach and where the gang is are regions for the GM
  const zones = regionZones();
  const region = Object.entries(TIMES).map(([time, label], i) => sceneDoc({
    id: stableId(`${SLUG}:region-scene:${time}`),
    name: `${REGION_NAME} (${label})`,
    width: RW / REGION_UNIT,
    height: RH / REGION_UNIT,
    distance: REGION_UNIT,
    levels: [levelDoc({ name: 'Местность', background: `${ASSETS}/region-${time}.webp`, bottom: 0 })],
    thumb: `${ASSETS}/preview-region-${time}.webp`,
    regions: zones,
    folder: folder._id,
    sort: SCENE_SORT + i * 1000,
    stats,
  }));

  const adventureId = stableId(`${SLUG}:adventure`);
  const adventure = {
    _id: adventureId,
    name: SCENE_NAME,
    img: `${ASSETS}/preview-night.webp`,
    caption: 'Вторая карта кампании: остов, который захватила банда, и подступы к нему.',
    description: '<p>Две карты, у каждой ночь и день.</p>'
      + '<p><strong>Подступы к остову</strong> — километр пустоши, клетка 10 м. Где бьёт верхняя турель, мины, посты и круг патруля — регионы, их видит только ГМ на слое регионов.</p>'
      + '<p><strong>Площадка распиловки</strong> — остов, закопанный на 5 м: трюм, земля с палубой и верх корпуса тремя уровнями сцены. Между ними люки, съезд в рез и лестница лесов. Всё, что можно сдвинуть, и полотна дверей — плитки, дверь шлюза заперта.</p>',
    folder: null,
    sort: 100,
    flags: {},
    _stats: stats,
    _key: `!adventures!${adventureId}`,
  };
  return { adventure, docs: { folders: [folder], scenes: [...region, ...tactical] } };
}

/* ------------------------------------------------------------------ *
 *  Files                                                              *
 * ------------------------------------------------------------------ */

const REVIEW_CELL = 5;

/** The labelled grid the owner points at the map with. Never goes into a scene. */
function reviewGrid() {
  let lines = '';
  for (let x = 0; x <= TW; x += REVIEW_CELL) lines += `M${x * M} 0V${H}`;
  for (let y = 0; y <= TH; y += REVIEW_CELL) lines += `M0 ${y * M}H${W}`;
  let labels = '';
  for (let c = 0; c < TW / REVIEW_CELL; c++) {
    for (let r = 0; r < TH / REVIEW_CELL; r++) {
      labels += `<text x="${c * REVIEW_CELL * M + 14}" y="${r * REVIEW_CELL * M + 58}" font-size="48" font-family="Segoe UI, Arial" font-weight="700" fill="#fff" stroke="#000" stroke-width="7" paint-order="stroke" opacity=".8">${String.fromCharCode(65 + c)}${r + 1}</text>`;
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${W * ART_SCALE}" height="${H * ART_SCALE}" viewBox="0 0 ${W} ${H}"><path d="${lines}" stroke="#fff" stroke-opacity=".34" stroke-width="5" fill="none"/>${labels}</svg>`;
}

const PREVIEW_SCALE = 0.15; // of the baked size: a scene's thumbnail
const PROBE_SCALE = 0.25; // of the baked size: light is soft, a quarter is plenty
const TUBE_TRACE = 0.5; // of the baked size: the tube's edge is read at 3 cm a pixel
const TUBE_TOLERANCE = 1.5; // px of that picture: smooths the pixel steps, keeps the rock's wobble

/** A piece as it stands on the map, weathered and dusty like everything round it. */
const pieceArt = (piece) => g(g(piece.svg, { filter: 'url(#propWeather)' }), { filter: 'url(#propDust)' });

async function main() {
  const only = process.argv[2];
  const map = build();
  namePieces(movables);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [name, svg] of Object.entries(map.layers)) fs.writeFileSync(path.join(OUT_DIR, name), svg, 'utf8');
  console.log('svg', Object.values(map.layers).map((s) => `${(s.length / 1048576).toFixed(1)} MB`).join(' '), 'pieces', movables.length);

  const chrome = await openChrome(Math.round(W * ART_SCALE), Math.round(H * ART_SCALE));
  const grid = chrome.file('grid.svg', reviewGrid());
  const out = (name) => path.join(OUT_DIR, name);
  const started = Date.now();
  for (const time of only ? [only] : Object.keys(TIMES)) {
    const [hold, ground, top] = ['hold', 'ground', 'top'].map((layer) => out(`${layer}-${time}.svg`));
    await chrome.bake({ layers: [hold], background: '#000', out: out(`hold-${time}.webp`), quality: 90 });
    await chrome.bake({ layers: [ground], background: '#000', out: out(`ground-${time}.webp`), quality: 90 });
    await chrome.bake({ layers: [top], out: out(`top-${time}.webp`), quality: 90 });
    const flatHold = chrome.file(`flat-hold-${time}.svg`, map.flat.hold[time]);
    const flatGround = chrome.file(`flat-ground-${time}.svg`, map.flat.ground[time]);
    await chrome.bake({ layers: [flatHold, grid], background: '#000', out: out(`review-hold-${time}.webp`), quality: 86 });
    await chrome.bake({ layers: [flatGround, grid], background: '#000', out: out(`review-deck-${time}.webp`), quality: 86 });
    await chrome.bake({ layers: [flatGround, top, grid], background: '#000', out: out(`review-top-${time}.webp`), quality: 86 });
    await chrome.bake({ layers: [flatGround, top], background: '#000', out: out(`preview-${time}.webp`), quality: 80, scale: PREVIEW_SCALE });
    console.log(time, `${Math.round((Date.now() - started) / 1000)} s`);
  }
  if (only) {
    await chrome.close();
    process.exit(0);
  }

  const propsDir = out('props');
  fs.rmSync(propsDir, { recursive: true, force: true });
  fs.mkdirSync(propsDir, { recursive: true });
  const placed = await bakePieces(chrome, movables, { pieceSvg: pieceArt, defs: art.allDefs(), dir: propsDir, assets: `${ASSETS}/props` });
  const probes = { ground: {}, hold: {} };
  for (const [level, times] of Object.entries(map.probes)) {
    for (const [time, svg] of Object.entries(times)) probes[level][time] = await chrome.readPixels({ layers: [chrome.file(`probe-${level}-${time}.svg`, svg)], scale: PROBE_SCALE });
  }
  const tubePixels = await chrome.readPixels({ layers: [chrome.file('tube.svg', map.tube)], scale: TUBE_TRACE });
  const tube = traceWalls(tubePixels, { tolerance: TUBE_TOLERANCE, scale: ART_SCALE * TUBE_TRACE });
  await chrome.close();

  wipeAdventure(PACK_SRC, SLUG);
  const pack = buildScenes({ walls: planWalls({ tube, outcrops: map.outcrops, nozzles: map.nozzles }), placed, probes, probeScale: ART_SCALE * PROBE_SCALE });
  writeAdventure(PACK_SRC, pack, SLUG);
  for (const scene of pack.docs.scenes) console.log(`${scene.name}: walls ${scene.walls.length}, tiles ${scene.tiles.length}, regions ${scene.regions.length}`);
  process.exit(0);
}

await main();
