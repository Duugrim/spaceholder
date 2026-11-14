/**
 * «Каргодроп: площадка распиловки», схемы простыми цветами и формами: что где стоит, до всякого рисунка.
 * Две карты: региональная (1000×700 м, остов в центре) и тактическая (110×75 м, сам остов, три уровня).
 * План в метрах, север сверху. Корабль задан своими координатами: u — от носа к корме, v — поперёк, плюс на юг.
 * Мёртвые зоны считаются по геометрии корпуса (`deadZone`), а не рисуются на глаз.
 * Картинки только для обсуждения с владельцем, в сцену они не попадают.
 *
 * node scripts/sketch-cargodrop-sawyard.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ROOF, SPONSON_ROOF, MOUNT, TARGET, DORSAL, SIDE_S, SIDE_N, REGION_RANGE, COMMAND, ENGINE, RADIATOR_N, RADIATOR_S, NOZZLES, CUT, SCAFFOLD, FORE_OUTLINE, HOLD_OUTLINE, shipAt, reachBuried, reachOnGround, deadZone, sector, RW, RH, HULK, RP, TACTICAL, RIDGE_NW, RIDGE_S, WRECK_W, WRECK_NE, SPONSON_LOST, CRATER, ellipsePts, OLD_HULK, TW, TH, TP, CONTAINERS, HEAP,
  MINES, GANG_POSTS, PATROL_R, turretShadow,
} from './lib/sawyard-plan.mjs';

const CHROME = process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT = 'assets/scenes/cargodrop-sawyard';
const PANEL = 420;

const C = {
  ground: '#e4d5bd', furrow: '#cfb998', berm: '#9c7a55', road: '#c2b6a3', rock: '#8a8178', bedrock: '#4a433c',
  hold: '#c6d3dc', deck: '#d5dfe6', pit: '#8f8a83', engine: '#dde3e6', top: '#b8c6d0', radiator: '#9fb2bf',
  hull: '#16181b', bulkhead: '#55606a', door: '#10a5c9',
  danger: '#d8332a', route: '#1d9a4a', ladder: '#7a3fc4', goal: '#f0b429', shade: '#cfe6c6', thin: '#b9c7e6',
  saw: '#e8872b', gang: '#b0228c', tile: '#2fa39a', solid: '#6b6660', crane: '#c9a227', tube: '#d9622b', gully: '#a98f6c',
};

let S = 16;

const r = (n) => Math.round(n * 100) / 100;
const px = ([x, y]) => `${r(x * S)} ${r(y * S)}`;
const attrs = (o) => Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}="${v}"`).join(' ');

const poly = (pts, o) => `<path d="M${pts.map(px).join('L')}Z" ${attrs(o)}/>`;
const lineOf = (pts, o) => `<path d="M${pts.map(px).join('L')}" fill="none" ${attrs(o)}/>`;
const box = (x, y, w, h, o) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], o);
const ell = (x, y, rx, ry, o) => `<ellipse cx="${r(x * S)}" cy="${r(y * S)}" rx="${r(rx * S)}" ry="${r(ry * S)}" ${attrs(o)}/>`;

function text(x, y, str, { size = 15, color = '#111', anchor = 'middle', weight = 600, halo = true } = {}) {
  const lines = str.split('\n');
  const top = y * S - ((lines.length - 1) * size * 1.15) / 2 + size * 0.35;
  return lines.map((l, i) => `<text x="${r(x * S)}" y="${r(top + i * size * 1.15)}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}"${halo ? ' stroke="#fff" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke"' : ''}>${l}</text>`).join('');
}

/** A round or square sticker, sized in screen pixels so it reads on either map. */
function mark([x, y], label, color, { square = false } = {}) {
  const [cx, cy] = [x * S, y * S];
  const shape = square
    ? `<rect x="${cx - 13}" y="${cy - 13}" width="26" height="26" fill="${color}" stroke="#fff" stroke-width="2"/>`
    : `<circle cx="${cx}" cy="${cy}" r="14" fill="${color}" stroke="#fff" stroke-width="2"/>`;
  return `${shape}<text x="${cx}" y="${cy + 5.5}" font-size="15" font-weight="800" fill="#fff" text-anchor="middle">${label}</text>`;
}

function grid(W, H, cell, fine) {
  let out = '';
  if (fine) {
    for (let x = 0; x <= W; x += fine) out += lineOf([[x, 0], [x, H]], { stroke: '#000', 'stroke-opacity': 0.07, 'stroke-width': 1 });
    for (let y = 0; y <= H; y += fine) out += lineOf([[0, y], [W, y]], { stroke: '#000', 'stroke-opacity': 0.07, 'stroke-width': 1 });
  }
  for (let x = 0; x <= W; x += cell) out += lineOf([[x, 0], [x, H]], { stroke: '#000', 'stroke-opacity': 0.24, 'stroke-width': 1 });
  for (let y = 0; y <= H; y += cell) out += lineOf([[0, y], [W, y]], { stroke: '#000', 'stroke-opacity': 0.24, 'stroke-width': 1 });
  for (let c = 0; c < W / cell; c++) {
    for (let row = 0; row < H / cell; row++) {
      out += `<text x="${c * cell * S + 4}" y="${row * cell * S + 12}" font-size="10" fill="#000" fill-opacity="0.5">${String.fromCharCode(65 + c)}${row + 1}</text>`;
    }
  }
  return out;
}


function regionMap() {
  const hills = [RIDGE_NW, RIDGE_S, WRECK_W, WRECK_NE, SPONSON_LOST, ellipsePts(CRATER)];
  const wide = (pts, color, width, extra = {}) => lineOf(pts, { stroke: color, 'stroke-width': width, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...extra });
  const dash = (pts, color = C.route, w = 4) => wide(pts, color, w, { 'stroke-dasharray': '14 9' });
  const debris = [[585, 250, 10, 6], [610, 325, 8, 5], [690, 268, 11, 6], [735, 290, 9, 5], [790, 262, 12, 7], [560, 300, 7, 4], [840, 300, 8, 5], [760, 335, 7, 4]];
  const ROAD = [[0, 500], [120, 495], [240, 470], [310, 430], [420, 390], [470, 368]];
  const GULLY = [[215, 618], [330, 622], [362, 560], [400, 480], [440, 440], [476, 412]];
  const TUBE = [[880, 610], [840, 430], [720, 330], [620, 270], [545, 322]];

  const body = box(0, 0, RW, RH, { fill: C.ground })
    + poly([[800, 0], [RW, 0], [RW, RH], [760, RH]], { fill: C.thin, 'fill-opacity': 0.55 })
    + lineOf([[800, 0], [760, RH]], { stroke: '#4a64a8', 'stroke-width': 3, 'stroke-dasharray': '4 7' })
    + ell(...HULK, REGION_RANGE, REGION_RANGE, { fill: C.danger, 'fill-opacity': 0.2, stroke: C.danger, 'stroke-width': 3, 'stroke-dasharray': '14 9' })
    + hills.map((h) => poly(turretShadow(h), { fill: C.shade })).join('')
    + poly([RP(63, -8), RP(480, -8), RP(480, 8), RP(63, 8)], { fill: C.furrow, stroke: C.berm, 'stroke-width': 2 })
    + wide(GULLY, C.gully, 26) + wide(GULLY, C.shade, 12)
    + wide(ROAD, C.road, 16)
    + poly(MINES, { fill: C.danger, 'fill-opacity': 0.4, stroke: C.danger, 'stroke-width': 2 })
    + [RIDGE_NW, RIDGE_S].map((h) => poly(h, { fill: C.rock, stroke: '#5c554c', 'stroke-width': 2 })).join('')
    + ell(...CRATER.slice(0, 2), CRATER[2], CRATER[3], { fill: C.ground, stroke: C.rock, 'stroke-width': 18 })
    + [WRECK_W, WRECK_NE, SPONSON_LOST].map((h) => poly(h, { fill: C.solid, stroke: '#222', 'stroke-width': 2 })).join('')
    + debris.map(([x, y, w, h]) => box(x, y, w, h, { fill: C.solid })).join('')
    + poly(OLD_HULK, { fill: C.solid, stroke: '#222', 'stroke-width': 2 })
    + box(95, 600, 90, 42, { fill: C.saw, 'fill-opacity': 0.85, stroke: '#7a430e', 'stroke-width': 2 })
    + box(TACTICAL.x, TACTICAL.y, TACTICAL.w, TACTICAL.h, { fill: '#fff', 'fill-opacity': 0.4, stroke: '#114', 'stroke-width': 2.5 })
    + poly([...FORE_OUTLINE].map(([u, v]) => RP(u, v)), { fill: C.hull })
    + poly(ENGINE.map(([u, v]) => RP(u, v)), { fill: C.hull })
    + ell(...RP(...DORSAL), 4, 4, { fill: C.danger, stroke: '#fff', 'stroke-width': 1.5 })
    + wide(ellipsePts([300, 430, 0, 0]), C.gang, 1)
    + `<circle cx="${HULK[0] * S}" cy="${HULK[1] * S}" r="${PATROL_R * S}" fill="none" stroke="${C.gang}" stroke-width="2.5" stroke-dasharray="3 9"/>`
    + dash([[175, 515], [250, 470], [305, 436]])
    + dash([[215, 618], [330, 622], [362, 560], [400, 480], [440, 440], [476, 412], [492, 392]])
    + dash([[170, 520], [225, 260], [300, 95], [440, 90], [495, 140], [497, 312]])
    + dash([[200, 650], [560, 660], [880, 640], [880, 612]]) + dash(TUBE, C.tube, 5);

  const labels = text(500, 300, 'ОСТОВ', { size: 17 }) + text(500, 402, 'Тактическая карта', { size: 13, color: '#114' })
    + text(790, 228, 'Поле обломков', { size: 14 }) + text(646, 312, 'Сорванный спонсон', { size: 12 })
    + text(840, 335, 'Борозда: с боков укрывает,\nвдоль простреливается', { size: 13 })
    + text(360, 155, 'Гряда', { size: 14, color: '#fff', halo: false }) + text(530, 540, 'Южная гряда', { size: 14, color: '#fff', halo: false })
    + text(730, 490, 'Кратер', { size: 14 }) + text(308, 315, 'Старый\nсброс', { size: 12, color: '#fff', halo: false }) + text(685, 178, 'Старый сброс', { size: 12, color: '#fff', halo: false })
    + text(392, 357, 'Мины', { size: 14, color: '#7a120c' }) + text(130, 620, 'Лагерь пильщиков', { size: 15, color: '#fff', halo: false })
    + text(130, 560, 'Старый остов', { size: 12, color: '#fff', halo: false })
    + text(52, 482, '← к городу', { size: 14 }) + text(866, 40, 'Дальше только\nв скафандре', { size: 14, color: '#2b427e' })
    + text(885, 590, 'Провал', { size: 14, color: '#9a3c12' }) + text(800, 640, '', {})
    + text(600, 90, 'Патруль банды', { size: 13, color: '#7a1763' })
    + text(250, 330, '', {}) + text(150, 90, 'Зона верхней турели: 350 м', { size: 15, color: '#a01d16' });

  const marks = GANG_POSTS.map((p) => mark(p, 'П', C.gang, { square: true })).join('')
    + mark([260, 455], 'А', C.route) + mark([350, 600], 'Б', C.route) + mark([225, 262], 'В', C.route) + mark([640, 660], 'Г', C.route);
  const scale = lineOf([[20, 680], [120, 680]], { stroke: '#111', 'stroke-width': 4 }) + text(70, 668, '100 м', { size: 13 });
  return { body, labels, marks: marks + scale };
}

/* ---------- tactical map ---------- */

const shipPoly = (pts, o) => poly(pts.map(([u, v]) => TP(u, v)), o);
const shipRect = ([u1, u2], [v1, v2], o) => poly([TP(u1, v1), TP(u2, v1), TP(u2, v2), TP(u1, v2)], o);
const wall = (a, b, o = {}) => lineOf([TP(...a), TP(...b)], { stroke: C.bulkhead, 'stroke-width': 4, ...o });
const door = (a, b) => lineOf([TP(...a), TP(...b)], { stroke: C.door, 'stroke-width': 7 });
const at = (u, v, str, o) => text(...TP(u, v), str, o);
const hullLine = (pts) => shipPoly(pts, { fill: 'none', stroke: C.hull, 'stroke-width': 8, 'stroke-linejoin': 'round' });


function ribs() {
  let out = '';
  for (let u = 47; u <= 59; u += 3) {
    out += shipRect([u, u + 0.7], [9, 11], { fill: C.hull });
    if (u > 56) out += shipRect([u, u + 0.7], [-11, -9], { fill: C.hull });
  }
  for (let v = -6; v <= 6; v += 3) out += shipRect([62.3, 63], [v, v + 0.7], { fill: C.hull });
  return out;
}

function tacticalGround() {
  const rock = (x, y, rx, ry) => ell(x, y, rx, ry, { fill: C.rock });
  const stack = (x, y) => box(x, y, 2.4, 1.5, { fill: C.tile, stroke: '#0c5a54', 'stroke-width': 1 });
  const arc = (from, to) => {
    const pts = [];
    for (let t = from; t <= to; t += 8) pts.push(TP(10 + 18 * Math.cos((t * Math.PI) / 180), 17 * Math.sin((t * Math.PI) / 180)));
    return lineOf(pts, { stroke: C.berm, 'stroke-width': 16, 'stroke-linecap': 'round' });
  };
  return box(0, 0, TW, TH, { fill: C.ground })
    + poly([TP(58, -10), TP(100, -10), TP(100, 10), TP(58, 10)], { fill: C.furrow })
    + arc(105, 165) + arc(195, 255)
    + lineOf([[20, 75], [30, 70], [60, 69], [84, 64.5], [110, 64.5]], { stroke: C.road, 'stroke-width': 72, 'stroke-linejoin': 'round' })
    + lineOf([TP(43.5, 11), [65, 50], [66, 62], [72, 66]], { stroke: C.road, 'stroke-width': 60, 'stroke-linejoin': 'round' })
    + rock(10, 8, 3.5, 2.4) + rock(44, 6, 3, 2) + rock(80, 7, 3.6, 2.2) + rock(101, 12, 2.4, 1.8) + rock(9, 58, 3, 2.2) + rock(22, 68, 2.4, 1.7) + rock(103, 46, 2.6, 1.8);
}

function tacticalProps() {
  const stack = (x, y) => box(x, y, 2.4, 1.5, { fill: C.tile, stroke: '#0c5a54', 'stroke-width': 1 });
  return poly(HEAP, { fill: C.solid })
    + [69, 72.4, 75.8].flatMap((x) => [stack(x, 52), stack(x, 55)]).join('')
    + box(24, 58, 4.5, 2.4, { fill: C.tile, stroke: '#0c5a54', 'stroke-width': 1 })
    + stack(14, 20) + stack(92, 34) + stack(30, 14) + stack(92, 50)
    + CONTAINERS.map(([x, y, w, h]) => box(x, y, w, h, { fill: C.gang, stroke: '#5a0f47', 'stroke-width': 2 })).join('')
    + box(84, 61, 5, 3.6, { fill: C.gang, 'fill-opacity': 0.25, stroke: '#5a0f47', 'stroke-width': 2, 'stroke-dasharray': '6 4' })
    + box(98, 67, 2, 2, { fill: C.solid })
    + [[41.5, -14], [45.5, -14], [41.5, 14], [45.5, 14]].map(([u, v]) => shipRect([u - 0.7, u + 0.7], [v - 0.7, v + 0.7], { fill: C.crane, stroke: '#6b5610', 'stroke-width': 2 })).join('')
    + shipRect([41, 46], [12.2, 13], { fill: C.gang });
}

function turretFire(withSides) {
  const map = `M0 0H${TW * S}V${TH * S}H0Z`;
  const dead = `M${deadZone(TP).map(px).join('L')}Z`;
  const dorsal = `<path d="${map}${dead}" fill="url(#fire)" fill-rule="evenodd"/><path d="${dead}" fill="none" stroke="${C.danger}" stroke-width="2.5" stroke-dasharray="12 8"/>`;
  if (!withSides) return dorsal;
  const side = (s) => poly(sector(TP, s, 70), { fill: C.saw, 'fill-opacity': 0.24, stroke: '#c0520c', 'stroke-width': 2, 'stroke-dasharray': '8 6' });
  return dorsal + side(SIDE_S) + side(SIDE_N);
}

function pieces() {
  return shipPoly(RADIATOR_N, { fill: C.radiator, stroke: C.hull, 'stroke-width': 2 })
    + shipPoly(RADIATOR_S, { fill: C.radiator, stroke: C.hull, 'stroke-width': 2 })
    + NOZZLES.map(([u, v]) => ell(...TP(u, v), 3, 3, { fill: '#7f8c96', stroke: C.hull, 'stroke-width': 4 })).join('');
}

/** Cross walls per deck: u, from v, to v. */
function deckWalls() {
  const cross = [[8, -9.8, 9.8], [32, -8, -1.5], [21, -5, 5], [32, 1.5, 8], [27, 1.5, 8]];
  return wall([8, -1.5], [21, -1.5]) + wall([8, 1.5], [21, 1.5]) + wall([21, -1.5], [40, -1.5]) + wall([21, 1.5], [40, 1.5])
    + cross.map(([u, a, b]) => wall([u, a], [u, b])).join('')
    + [[[8, -0.8], [8, 0.8]], [[21, -0.8], [21, 0.8]], [[11, -1.5], [12.5, -1.5]], [[11, 1.5], [12.5, 1.5]], [[26, -1.5], [27.5, -1.5]], [[35, -1.5], [36.5, -1.5]], [[23.5, 1.5], [25, 1.5]], [[29, 1.5], [30.5, 1.5]], [[35, 1.5], [36.5, 1.5]], [[28.8, 8], [30.2, 8]], [[33.8, 15.4], [35.2, 15.8]]].map(([a, b]) => door(a, b)).join('');
}

function mainDeck({ fire = true } = {}) {
  return tacticalGround() + (fire ? turretFire(true) : '') + tacticalProps() + pieces()
    + shipRect(CUT.u, CUT.v, { fill: C.pit })
    + shipPoly(ENGINE, { fill: C.engine })
    + shipPoly(FORE_OUTLINE, { fill: C.deck })
    + shipRect([27, 32], [1.5, 8], { fill: C.door, 'fill-opacity': 0.18 })
    + deckWalls()
    + hullLine(FORE_OUTLINE)
    + lineOf([TP(28.7, -9.4), TP(29.8, -10.4)], { stroke: C.ground, 'stroke-width': 12 })
    + lineOf([TP(47, -11), TP(56, -11)], { stroke: C.hull, 'stroke-width': 8 })
    + ribs()
    + shipRect(SCAFFOLD.u, SCAFFOLD.v, { fill: C.saw, 'fill-opacity': 0.55, stroke: '#7a430e', 'stroke-width': 3 })
    + ell(...TP(...SIDE_S.at), 1.5, 1.5, { fill: C.danger, stroke: '#fff', 'stroke-width': 2 })
    + ell(...TP(...SIDE_N.at), 1.5, 1.5, { fill: C.danger, stroke: '#fff', 'stroke-width': 2 });
}

function levelMain() {
  const labels = at(4.8, 0, 'Рубка', { size: 14 }) + at(11.5, -5.8, 'Связь', { size: 13 }) + at(11.5, 5.8, 'Кубрик', { size: 13 })
    + at(26.5, -5, 'Кают-компания', { size: 13 }) + at(36, -5.6, 'Мастерская', { size: 12 })
    + at(24, 5, 'Арсенал', { size: 13 }) + at(29.5, 4.8, 'Переход', { size: 12 }) + at(36, 5, 'Склад', { size: 13 })
    + at(28.5, 13.5, 'Орудийная галерея', { size: 13 }) + at(43.5, 2, 'РЕЗ:\nяма до трюма', { size: 14, color: '#fff', halo: false })
    + at(54, -2, 'Машинный зал:\nразобран', { size: 14 }) + at(53, -15, 'Радиатор', { size: 12 }) + at(57.5, 14.8, 'Радиатор', { size: 12 })
    + at(43.5, -7.1, 'Леса', { size: 13, color: '#7a430e' }) + at(43.5, 16, 'Баррикада', { size: 12, color: '#7a1763' })
    + text(99, 26, 'Борозда', { size: 14 }) + text(13, 25, 'Вал', { size: 13 })
    + text(87, 55.6, 'Лагерь: теперь банда', { size: 14, color: '#7a1763' }) + text(87, 58.7, 'Бытовка', { size: 12, color: '#fff', halo: false }) + text(87, 68.2, 'Бытовка', { size: 12, color: '#fff', halo: false })
    + text(86.5, 62.8, 'Навес', { size: 12 }) + text(99, 70, 'Генератор', { size: 11 })
    + text(42.5, 63, 'Куча лома', { size: 14, color: '#fff', halo: false }) + text(73, 50.4, 'Штабеля листов', { size: 13 })
    + text(62.5, 58, 'Волок', { size: 13 }) + text(70, 71.5, 'Дорога', { size: 13 })
    + text(60, 17, 'Мёртвая зона: сюда турели не достают', { size: 15, color: '#0f6b31' })
    + text(26, 4, 'Боковая турель, север', { size: 14, color: '#a8460a' }) + text(30, 72, 'Боковая турель, юг', { size: 14, color: '#a8460a' });
  const marks = mark(TP(34.5, 17.6), '2', C.route) + mark(TP(30, -11.8), '3', C.route)
    + mark(TP(11, 0), 'Л', C.ladder) + mark(TP(25, 0), 'Л', C.ladder) + mark(TP(37.5, -3.6), 'Л', C.ladder) + mark(TP(43.5, -4.9), 'Л', C.ladder);
  return { body: mainDeck(), labels, marks };
}

function levelHold() {
  const dim = `<g opacity="0.12">${mainDeck({ fire: false })}</g>`;
  const body = box(0, 0, TW, TH, { fill: C.bedrock }) + dim
    + lineOf([[110, 7], [84, 14], TP(44, -14), TP(36, -7)], { stroke: C.tube, 'stroke-width': 96, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-opacity': 0.85 })
    + shipPoly([[40, -11], [47, -11], [47, 11], [46, 24], [41, 24], [40, 11]], { fill: C.pit, stroke: '#2b2723', 'stroke-width': 3 })
    + shipPoly(HOLD_OUTLINE, { fill: C.hold })
    + shipPoly([[2, -10], [13, -10], [15, -8], [15, 8], [13, 10], [2, 10], [2, 5], [0, 5], [0, -5], [2, -5]], { fill: C.goal, 'fill-opacity': 0.65 })
    + wall([15, -4.9], [15, 4.9]) + wall([21, -4.9], [21, 4.9]) + wall([30, -8], [30, 8])
    + wall([15, -1.5], [21, -1.5]) + wall([15, 1.5], [21, 1.5])
    + door([15, -0.8], [15, 0.8]) + door([21, -0.8], [21, 0.8]) + door([30, -0.8], [30, 0.8])
    + hullLine(HOLD_OUTLINE) + door([40, -1.2], [40, 1.2])
    + lineOf([TP(35, -8), TP(38, -8)], { stroke: C.tube, 'stroke-width': 11 })
    + shipRect(SCAFFOLD.u, SCAFFOLD.v, { fill: C.saw, 'fill-opacity': 0.55, stroke: '#7a430e', 'stroke-width': 3 })
    + shipRect([24, 26], [-6, -4], { fill: C.tile }) + shipRect([26.5, 28.5], [3, 5], { fill: C.tile }) + shipRect([33, 35], [2, 4], { fill: C.tile }) + shipRect([36, 38], [3, 5], { fill: C.tile });
  const labels = at(7.5, -4.5, 'Пост автоматики\n(цель: отключить турели)', { size: 14, color: '#6b4a00' })
    + at(27.5, -2.4, 'Склад', { size: 14 }) + at(35, -3, 'Трюм', { size: 14 })
    + at(43.5, 2.5, 'Дно реза', { size: 14, color: '#fff', halo: false }) + at(43.5, 19, 'Съезд\nволока', { size: 13, color: '#fff', halo: false })
    + text(90, 8, 'Лавовая трубка', { size: 15, color: '#fff', halo: false }) + text(95, 66, 'Сплошная порода', { size: 16, color: '#cfc7bc', halo: false });
  const marks = mark(TP(38.6, 0), '1', C.route) + mark(TP(36.5, -9.8), '5', C.route)
    + mark(TP(11, 0), 'Л', C.ladder) + mark(TP(25, 0), 'Л', C.ladder) + mark(TP(43.5, -4.9), 'Л', C.ladder);
  return { body, labels, marks };
}

function levelTop() {
  const ghost = `<g opacity="0.28">${mainDeck({ fire: false })}</g>`;
  const [tx, ty] = TP(...DORSAL);
  const roof = (x, y, w, h) => box(x, y, w, h, { fill: C.deck, stroke: C.hull, 'stroke-width': 3 });
  const body = ghost + turretFire(false)
    + shipPoly(FORE_OUTLINE, { fill: C.top, stroke: C.hull, 'stroke-width': 5, 'stroke-linejoin': 'round' })
    + shipRect(SCAFFOLD.u, SCAFFOLD.v, { fill: C.saw, 'fill-opacity': 0.75, stroke: '#7a430e', 'stroke-width': 3 })
    + shipRect([42.3, 44.7], [-18, 18], { fill: C.crane, stroke: '#6b5610', 'stroke-width': 3 })
    + shipRect([41.6, 45.4], [10, 13.4], { fill: C.crane, stroke: '#6b5610', 'stroke-width': 3 })
    + ell(tx, ty, 2.2, 2.2, { fill: C.danger, stroke: '#fff', 'stroke-width': 3 })
    + ell(...TP(9, 0), 0.8, 0.8, { fill: C.solid })
    + CONTAINERS.map((c) => roof(...c)).join('') + poly(HEAP, { fill: C.deck, stroke: C.hull, 'stroke-width': 3 });
  const labels = at(8, -5.5, 'Верх командного блока', { size: 14 }) + at(30, 3.8, 'Верхняя турель', { size: 14, color: '#a01d16' })
    + at(9, 1.8, 'Мачта', { size: 12 }) + at(28.5, 13.5, 'Крыша галереи: 3 м', { size: 12 })
    + at(38, -13, 'Верх лесов', { size: 13, color: '#7a430e' }) + at(50.5, 12, 'Кабина крана:\nпост банды', { size: 13, color: '#6b5610' }) + at(47.5, -19, 'Балка крана', { size: 13, color: '#6b5610' })
    + text(42.5, 63, 'Верх кучи', { size: 14 }) + text(87, 58.7, 'Крыша', { size: 12 }) + text(87, 68.2, 'Крыша', { size: 12 })
    + text(62, 6, 'Здесь верхняя турель уже достаёт', { size: 15, color: '#a01d16' })
    + text(66, 70, 'Здесь тоже', { size: 15, color: '#a01d16' });
  const marks = mark(TP(37.5, -3.6), '4', C.route) + mark(TP(43.5, -4.9), 'Л', C.ladder);
  return { body, labels, marks };
}

/* ---------- legend and pages ---------- */

function legend(width, height, title, sub, rows) {
  const x = width + 22;
  const sw = (y, kind, color) => {
    if (kind === 'line') return `<rect x="${x}" y="${y + 6}" width="34" height="7" fill="${color}"/>`;
    if (kind === 'dash') return `<line x1="${x}" y1="${y + 10}" x2="${x + 34}" y2="${y + 10}" stroke="${color}" stroke-width="4" stroke-dasharray="9 6"/>`;
    if (kind === 'num') return `<circle cx="${x + 17}" cy="${y + 10}" r="11" fill="${C.route}"/><text x="${x + 17}" y="${y + 15}" font-size="14" font-weight="800" fill="#fff" text-anchor="middle">${color}</text>`;
    if (kind === 'dot') return `<circle cx="${x + 17}" cy="${y + 10}" r="11" fill="${color}"/>`;
    if (kind === 'hatch') return `<rect x="${x}" y="${y}" width="34" height="20" fill="url(#fire)" stroke="#333" stroke-width="1"/>`;
    return `<rect x="${x}" y="${y}" width="34" height="20" fill="${color}" stroke="#333" stroke-width="1"/>`;
  };
  let y = 104;
  const lines = rows.map(([kind, color, label]) => {
    if (kind === 'head') {
      y += 12;
      const out = `<text x="${x}" y="${y + 14}" font-size="15" font-weight="800" fill="#111">${label}</text>`;
      y += 28;
      return out;
    }
    const out = `${sw(y, kind, color)}<text x="${x + 46}" y="${y + 15}" font-size="14.5" fill="#222">${label}</text>`;
    y += 29;
    return out;
  }).join('');
  return `<rect x="${width}" y="0" width="${PANEL}" height="${height}" fill="#f7f6f3"/>`
    + `<text x="${x}" y="42" font-size="24" font-weight="800" fill="#111">${title}</text>`
    + `<text x="${x}" y="72" font-size="16" fill="#444">${sub}</text>${lines}`;
}

const DEFS = `<pattern id="fire" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="${C.danger}" fill-opacity="0.08"/><line x1="0" y1="0" x2="0" y2="16" stroke="${C.danger}" stroke-width="5" stroke-opacity="0.32"/></pattern>`;

function page({ body, labels, marks }, { W, H, cell, fine }, title, sub, rows) {
  const [mapW, mapH] = [W * S, H * S];
  const width = mapW + PANEL;
  return {
    width,
    height: mapH,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${mapH}" viewBox="0 0 ${width} ${mapH}" font-family="Segoe UI, Arial, sans-serif">
<defs>${DEFS}<clipPath id="map"><rect width="${mapW}" height="${mapH}"/></clipPath></defs>
<g clip-path="url(#map)">${body}${grid(W, H, cell, fine)}${labels}${marks}</g>
${legend(mapW, mapH, title, sub, rows)}
</svg>`,
  };
}

const WALLS = [['line', C.hull, 'Корпус: толстый, держит пули'], ['line', C.bulkhead, 'Переборка: тонкая, пробивается'], ['line', C.door, 'Дверь']];
const MOVES = [['dot', C.ladder, 'Л: лестница на другой уровень']];

function regionPage() {
  S = 1.7;
  return page(regionMap(), { W: RW, H: RH, cell: 50, fine: 10 }, 'Регион', '1000×700 м, тонкая сетка 10 м, крупная 50 м', [
    ['box', '#f0c4bb', 'Бьёт верхняя турель'],
    ['box', C.shade, 'Тень: турель не видит'],
    ['box', C.rock, 'Гряды, вал кратера'],
    ['box', C.solid, 'Старые сбросы, обломки'],
    ['box', C.furrow, 'Борозда от падения'],
    ['box', C.thin, 'Воздуха мало'],
    ['box', C.saw, 'Лагерь пильщиков: начало'],
    ['dot', C.gang, 'П: пост банды'],
    ['dash', C.gang, 'Круг патруля'],
    ['dash', C.tube, 'Лавовая трубка: под землёй'],
    ['head', '', 'Пути к остову'],
    ['dot', C.route, 'А: дорога через заставу'],
    ['dot', C.route, 'Б: овраг, конец открыт'],
    ['dot', C.route, 'В: тень гряды, потом рывок'],
    ['dot', C.route, 'Г: пустошь и трубка, в скафандрах'],
  ]);
}

function tacticalPage(art, title, sub, rows) {
  S = 16;
  return page(art(), { W: TW, H: TH, cell: 5 }, title, sub, rows);
}

/* ---------- side views ---------- */

function sectionPage() {
  const width = 2100;
  const height = 860;
  const X = (u) => 150 + (u + 6) * 24;
  const Y = (h) => 240 - h * 20;
  const rect = (u1, u2, h1, h2, o) => `<rect x="${X(u1)}" y="${Y(h2)}" width="${X(u2) - X(u1)}" height="${Y(h1) - Y(h2)}" ${attrs(o)}/>`;
  const halo = 'stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke"';
  const label = (u, h, str, o = {}) => `<text x="${X(u)}" y="${Y(h)}" font-size="${o.size ?? 15}" font-weight="600" fill="${o.color ?? '#111'}" text-anchor="middle" ${halo}>${str}</text>`;
  const band = (h1, h2, name, fill) => `<rect x="0" y="${Y(h2)}" width="${width}" height="${Y(h1) - Y(h2)}" fill="${fill}"/><text x="14" y="${(Y(h1) + Y(h2)) / 2 + 5}" font-size="14" font-weight="700" fill="#333">${name}</text>`;
  let frames = '';
  for (let u = 47; u <= 59; u += 3) frames += rect(u, u + 0.5, 0, 5, { fill: C.hull });

  /** One side of the ship, seen along it: the line of fire from the muzzle over the edge of the roof to the ground. */
  function cross(x0, roof, bottom, title) {
    const scale = 13;
    const base = 800;
    const cx = (m) => x0 + 40 + m * scale;
    const cy = (h) => base - 90 - h * scale;
    const muzzle = roof + MOUNT;
    const edge = 8;
    const reach = ((muzzle - TARGET) / (MOUNT / edge));
    return `<rect x="${x0}" y="${cy(0)}" width="1000" height="${base + 40 - cy(0)}" fill="${C.ground}"/>
<rect x="${cx(-3)}" y="${cy(roof)}" width="${(edge + 3) * scale}" height="${(roof - bottom) * scale}" fill="${C.hold}" stroke="${C.hull}" stroke-width="5"/>
<rect x="${cx(-1)}" y="${cy(muzzle)}" width="${2 * scale}" height="${MOUNT * scale}" fill="${C.danger}"/>
<line x1="${cx(0)}" y1="${cy(muzzle)}" x2="${cx(reach)}" y2="${cy(TARGET)}" stroke="${C.danger}" stroke-width="3" stroke-dasharray="12 7"/>
<line x1="${cx(edge)}" y1="${cy(0) + 16}" x2="${cx(reach)}" y2="${cy(0) + 16}" stroke="${C.route}" stroke-width="6"/>
<rect x="${cx(reach) - 5}" y="${cy(1.8)}" width="10" height="${1.8 * scale}" fill="#111"/>
<text x="${cx(edge) + 14}" y="${cy(0) + 44}" font-size="17" font-weight="700" fill="#0f6b31">Мёртвая зона: ${Math.round(reach - edge)} м от борта</text>
<text x="${x0 + 20}" y="${cy(muzzle) - 40}" font-size="19" font-weight="800" fill="#111">${title}</text>`;
  }

  return {
    width,
    height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Segoe UI, Arial, sans-serif">
<rect width="${width}" height="${height}" fill="#f7f6f3"/>
${band(5, 11.5, 'Верх: от 5 м', '#eef0f3')}${band(0, 5, 'Земля и палуба: 0–4 м', '#e3e8ec')}
<rect x="0" y="${Y(0)}" width="${width}" height="${20 * 6}" fill="${C.ground}"/>
<text x="14" y="${Y(-2.5) + 5}" font-size="14" font-weight="700" fill="#333">Трюм: −5…−1 м</text>
${rect(0, 40, -5, 5, { fill: C.hold, stroke: C.hull, 'stroke-width': 6 })}
${rect(0, 40, -0.25, 0.25, { fill: C.bulkhead })}
${rect(40, 47, -5, 0, { fill: C.pit })}
${frames}${rect(47, 63, -0.25, 0.25, { fill: C.bulkhead })}
${rect(63, 67, 0.5, 4.5, { fill: '#7f8c96', stroke: C.hull, 'stroke-width': 3 })}
${rect(40.5, 46.5, -5, 5, { fill: C.saw, 'fill-opacity': 0.4, stroke: '#7a430e', 'stroke-width': 2 })}
${rect(41, 46, 10, 10.6, { fill: C.crane, stroke: '#6b5610', 'stroke-width': 2 })}${rect(41, 41.5, 0, 10, { fill: C.crane, 'fill-opacity': 0.6 })}${rect(45.5, 46, 0, 10, { fill: C.crane, 'fill-opacity': 0.6 })}
${rect(29, 31, 5, 7, { fill: C.danger })}${rect(35.4, 36.6, 5, 5.4, { fill: C.route })}
${label(20, 2, 'Палуба: рубка, кают-компания, арсенал')}${label(20, -3, 'Трюм: пост автоматики, склад')}
${label(30, 7.6, 'Верхняя турель', { color: '#a01d16' })}${label(36, 5.9, 'Люк', { color: '#0f6b31' })}
${label(43.5, 11, 'Кран', { color: '#6b5610' })}${label(43.5, -2.8, 'Яма реза', { color: '#7a430e' })}
${label(55, 2, 'Машинный зал: верх снят')}
<text x="${X(-6)}" y="${Y(-6.5)}" font-size="14" fill="#333">← нос</text><text x="${X(65)}" y="${Y(-6.5)}" font-size="14" fill="#333">корма →</text>
<text x="${width - 18}" y="30" font-size="20" font-weight="800" fill="#111" text-anchor="end">Разрез вдоль корабля: закопан на 5 м</text>
${cross(20, 10, 0, 'Поперёк: если бы стоял на земле')}
${cross(1070, ROOF, -5, 'Поперёк: закопан, как на схемах')}
</svg>`,
  };
}

/* ---------- output ---------- */

function shoot({ svg, width, height }, name) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sawyard-'));
  const file = path.join(work, 'page.html');
  fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><body style="margin:0">${svg}</body>`);
  const out = path.resolve(OUT, `sketch-${name}.png`);
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(work, 'profile')}`, `--window-size=${Math.round(width)},${Math.round(height)}`, `--screenshot=${out}`, `file:///${file.replaceAll('\\', '/')}`], { stdio: 'ignore' });
  console.log(out);
}

fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.startsWith('sketch-')) fs.rmSync(path.join(OUT, f));

shoot(regionPage(), '1-region');
shoot(tacticalPage(levelHold, 'Трюм', 'Тактическая, уровень 1: −5…−1 м', [
  ...WALLS, ...MOVES,
  ['box', C.goal, 'Цель'],
  ['box', C.tube, 'Лавовая трубка'],
  ['box', C.pit, 'Дно реза и съезд'],
  ['box', C.bedrock, 'Сплошная порода'],
  ['box', C.tile, 'Подвижное: будет плитками'],
  ['head', '', 'Входы'],
  ['num', 1, 'Гермодверь из ямы реза'],
  ['num', 5, 'Пробоина в трубку: путь Г'],
]), '2-hold');
shoot(tacticalPage(levelMain, 'Земля и палуба', 'Тактическая, уровень 2: 0–4 м, 110×75 м', [
  ...WALLS, ...MOVES,
  ['hatch', '', 'Бьёт верхняя турель'],
  ['box', '#f3cfa5', 'Бьёт боковая турель'],
  ['dot', C.danger, 'Боковая турель'],
  ['box', C.gang, 'Банда'],
  ['box', C.tile, 'Подвижное: будет плитками'],
  ['box', C.solid, 'Стоит намертво'],
  ['box', C.crane, 'Опоры крана'],
  ['box', C.radiator, 'Радиаторы'],
  ['head', '', 'Входы'],
  ['num', 2, 'Шлюз галереи: под боковой'],
  ['num', 3, 'Обрубок пилона: мёртвая зона'],
  ['num', 1, 'Гермодверь: см. трюм'],
  ['num', 4, 'Люк: см. верх'],
]), '3-main');
shoot(tacticalPage(levelTop, 'Верх', 'Тактическая, уровень 3: от 5 м', [
  ...MOVES,
  ['box', C.top, 'Верх корпуса: ходить можно'],
  ['dot', C.danger, 'Верхняя турель: бьёт всех наверху'],
  ['hatch', '', 'Здесь достаёт и до земли'],
  ['box', C.crane, 'Кран над резом'],
  ['box', C.saw, 'Верх лесов'],
  ['box', C.deck, 'Крыши и верх кучи'],
  ['head', '', 'Вход'],
  ['num', 4, 'Люк в мастерскую'],
]), '4-top');
shoot(sectionPage(), '5-section');

const round = (n) => Math.round(n);
console.log('dorsal reach, buried: abeam N', round(reachBuried(-90)), 'abeam S', round(reachBuried(90)), 'forward', round(reachBuried(180)), 'aft', round(reachBuried(0)));
console.log('dorsal reach, on ground: abeam N', round(reachOnGround(-90)), 'abeam S', round(reachOnGround(90)), 'forward', round(reachOnGround(180)), 'aft', round(reachOnGround(0)));
