/**
 * What every campaign map needs on its way from a drawing to a scene: walls read off the painted structures, movable
 * pieces cut out as sprites and lit like the place they stand in, the pack's sources rewritten one map at a time.
 * The documents themselves come from `sh-scene-builder.mjs`, the drawing from `map-art.mjs`.
 */
import fs from 'node:fs';
import path from 'node:path';

import { M, simplifyPoly, traceOutlines } from './map-art.mjs';
import { stableId } from './sh-actor-builder.mjs';
import { folderDoc } from './sh-scene-builder.mjs';

export const TIMES = { night: 'ночь', day: 'день' };
export const PROBE_GREY = '#808080';
export const SPRITE_MARGIN = 30; // px past a piece's geometry: its outline, its soft shadow
export const CAMPAIGN_CREATED = 1794000000000;

/** What each kind of wall is made of (`flags.spaceholder.wall`), thickness in mm. */
export const SHOT = {
  sheet: { material: 'steel-plate', kind: 'thin', thickness: 3 },
  hull: { material: 'steel-plate', kind: 'thin', thickness: 12 },
  fence: { material: 'steel-plate', kind: 'thin', thickness: 2 },
  mesh: { material: 'steel-plate', kind: 'thin', thickness: 1 },
  door: { material: 'steel-plate', kind: 'thin', thickness: 8 },
  counter: { material: 'wood', kind: 'thin', thickness: 60 },
  footing: { material: 'concrete', kind: 'thin', thickness: 300 },
  warship: { material: 'steel-plate', kind: 'thin', thickness: 40 },
  bulkhead: { material: 'steel-plate', kind: 'thin', thickness: 6 },
  lock: { material: 'steel-plate', kind: 'thin', thickness: 30 },
  scrap: { material: 'steel-plate', kind: 'thin', thickness: 20 },
  rock: { material: 'rock', kind: 'thin', thickness: 2000 },
};

/**
 * What the movable things are as covers from shots: height in m (`tall` — a share of the shorter side of the picture,
 * for things of many sizes), material, thickness in mm. What is not here hides nobody: chairs, tables, rugs, doors
 * (a door has its wall).
 */
const COVERS = {
  bags: { height: 1, material: 'rock', thickness: 400 },
  barrel: { height: 0.9, material: 'steel-plate', thickness: 2 },
  bed: { height: 0.5, material: 'wood', thickness: 40 },
  bin: { height: 1.2, material: 'steel-plate', thickness: 2 },
  bottle: { height: 1.3, material: 'steel-plate', thickness: 8 },
  cart: { height: 1, material: 'steel-plate', thickness: 3 },
  container: { height: 2.6, material: 'steel-plate', thickness: 4 },
  crate: { tall: 0.9, material: 'wood', thickness: 40 },
  drum: { height: 1.2, material: 'wood', thickness: 100 },
  engine: { height: 0.9, material: 'steel-plate', thickness: 60 },
  heap: { tall: 0.6, material: 'wood', thickness: 100 },
  keg: { height: 0.6, material: 'steel-plate', thickness: 3 },
  plates: { height: 0.6, material: 'steel-plate', thickness: 100 },
  pool: { height: 0.85, material: 'wood', thickness: 80 },
  sack: { height: 0.6, material: 'wood', thickness: 200 },
  shield: { height: 1.6, material: 'steel-plate', thickness: 12 },
  sled: { height: 0.4, material: 'wood', thickness: 60 },
  sofa: { height: 0.8, material: 'wood', thickness: 50 },
  wreck: { height: 1.8, material: 'steel-plate', thickness: 6 },
};
/** Tallest thing measured by its picture, m. */
const COVER_MAX_TALL = 1.4;

/**
 * @param {string} kind    kind of the piece
 * @param {{ width: number, height: number }} sprite  its picture, map px, `SPRITE_MARGIN` included
 * @returns {object|null} `flags.spaceholder.cover`
 */
export function coverOf(kind, sprite) {
  const cover = COVERS[kind];
  if (!cover) return null;
  const { tall, ...rest } = cover;
  const side = (Math.min(sprite.width, sprite.height) - 2 * SPRITE_MARGIN) / M;
  const height = tall ? Math.round(Math.min(COVER_MAX_TALL, side * tall) * 10) / 10 : cover.height;
  return { ...rest, height, inset: SPRITE_MARGIN };
}

/** The campaign's scene folder, one for every map: each map's Adventure carries it, the same id keeps it one folder. */
export const campaignFolder = (stats) => folderDoc(stableId('cargodrop-alley:folder'), 'Каргодроп', 'Scene', { color: '#b3703a', stats });

/**
 * Walls round everything solid in a picture: its outline, smoothed by `tolerance` px of the picture. Segments along the
 * picture's edge are dropped. `scale` is picture px per map px; the walls come back in map px.
 * @param {{ width: number, height: number, data: Buffer }} pixels  RGBA
 * @returns {number[][][]} `[a, b]` pairs
 */
export function traceWalls({ width, height, data }, { tolerance = 3.5, scale = 1 } = {}) {
  const isSolid = (x, y) => data[(y * width + x) * 4 + 3] >= 128;
  const onEdge = ([ax, ay], [bx, by]) => (ax === bx && (ax <= 0 || ax >= width)) || (ay === by && (ay <= 0 || ay >= height));
  const toMap = ([x, y]) => [Math.round(x / scale), Math.round(y / scale)];
  const walls = [];
  for (const loop of traceOutlines(width, height, isSolid)) {
    const outline = simplifyPoly(loop, tolerance);
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length];
      if (!onEdge(a, b)) walls.push([toMap(a), toMap(b)]);
    });
  }
  return walls;
}

/** How the place a piece stands in lights it: the probe's light over the piece's whole box, as a colour to multiply by. */
export function tintOver(probe, scale, sprite) {
  const grey = parseInt(PROBE_GREY.slice(1, 3), 16);
  const sum = [0, 0, 0];
  let count = 0;
  const [x0, y0] = [Math.max(0, Math.floor(sprite.x * scale)), Math.max(0, Math.floor(sprite.y * scale))];
  const [x1, y1] = [Math.min(probe.width - 1, Math.ceil((sprite.x + sprite.width) * scale)), Math.min(probe.height - 1, Math.ceil((sprite.y + sprite.height) * scale))];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      for (let c = 0; c < 3; c++) sum[c] += probe.data[(y * probe.width + x) * probe.channels + c];
      count++;
    }
  }
  return `#${sum.map((v) => Math.min(255, Math.round((v / count / grey) * 255)).toString(16).padStart(2, '0')).join('')}`;
}

/** Where a piece takes its light from: a small box at `litAt` (metres), or the whole sprite. */
export const lightBox = (piece, sprite) => (piece.litAt ? { x: piece.litAt[0] * M - 15, y: piece.litAt[1] * M - 15, width: 30, height: 30 } : sprite);

/** Number the pieces within their kind: file names and tile names. */
export function namePieces(movables) {
  const counts = {};
  for (const piece of movables) {
    counts[piece.kind] = (counts[piece.kind] ?? 0) + 1;
    piece.file = `${piece.kind}-${String(counts[piece.kind]).padStart(2, '0')}`;
    piece.title = `${piece.name} ${counts[piece.kind]}`;
  }
}

/**
 * One sprite per piece; a piece that looks different by night and by day (`piece.lit`) gets two.
 * @param {object} chrome     from `openChrome`
 * @param {object[]} movables named by `namePieces`
 * @param {object} options
 * @param {(piece: object, time: string) => string} options.pieceSvg  the piece as it stands on the map
 * @param {string} options.defs     everything the art refers to
 * @param {string} options.dir      where the files go
 * @param {string} options.assets   the same folder as Foundry sees it
 * @returns {Promise<{ piece: object, sprite: object, src: Record<string, string> }[]>}
 */
export async function bakePieces(chrome, movables, { pieceSvg, defs, dir, assets }) {
  const jobs = movables.flatMap((piece) => (piece.lit
    ? Object.keys(TIMES).map((time) => ({ piece, time, name: `${piece.file}-${time}.webp`, svg: pieceSvg(piece, time) }))
    : [{ piece, name: `${piece.file}.webp`, svg: pieceSvg(piece, 'night') }]));
  const sprites = await chrome.bakeSprites(jobs.map(({ name, svg }) => ({ svg, out: path.join(dir, name) })), { defs, margin: SPRITE_MARGIN, quality: 90 });
  const placed = new Map();
  jobs.forEach(({ piece, time, name }, i) => {
    const entry = placed.get(piece) ?? { piece, sprite: sprites[i], src: {} };
    for (const t of time ? [time] : Object.keys(TIMES)) entry.src[t] = `${assets}/${name}`;
    placed.set(piece, entry);
  });
  return [...placed.values()];
}

/** Remove one map's Adventure from a pack's sources, leaving the other maps in it alone. */
export function wipeAdventure(dir, slug) {
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(path.join(dir, slug), { recursive: true, force: true });
  for (const name of fs.readdirSync(dir)) if (name.startsWith(`SH_Adventure_${slug}_`)) fs.rmSync(path.join(dir, name));
}
