/**
 * Cover: what stands between the shooter and the target and which parts of the target it hides.
 *
 * Cover is a tile with a height, a material and a thickness (`flags.spaceholder.cover`). It works from every side:
 * what matters is not that the target stands by a barricade but that the barricade is on the line of fire. A part
 * of the body is hidden when the line from the muzzle to its middle passes below the top of a tile, so the same
 * counter hides the legs and the belly of a man right behind it and nothing of a man far behind it.
 *
 * What becomes of the bullet (`createTokenJudge` in `shot-confidence.mjs`, `ShotManager#_passCover`):
 * not confident enough even without the cover — a miss; confident enough without it but not with it — any part may
 * be hit, a hidden one through the cover; confident enough with it — only the parts in the open.
 *
 * Pure rules, no Foundry globals (`node module/helpers/cover.test.mjs`); documents are read in `cover-tiles.mjs`.
 */

import { partSilhouette } from './anatomy-groups.mjs';

/** Key of the cover data in the tile's `flags.spaceholder`. */
export const COVER_FLAG_KEY = 'cover';

/** Actor flag: the shooter aims at the hidden parts, through the cover. */
export const THROUGH_COVER_FLAG = 'throughCover';

/** Height the shot leaves from, a share of the shooter's height. */
export const MUZZLE_HEIGHT_SHARE = 0.75;
/** Height of a body that has no silhouettes, m. */
export const DEFAULT_BODY_HEIGHT_M = 1.75;
/** Height a hidden or lying man keeps to, m: all of him is behind whatever stands higher. */
export const HIDDEN_HEIGHT_M = 0.3;
/** A cover this close to the shooter does not stop his own shots however tall it is: he leans out, m. */
export const LEAN_OUT_M = 1;

/** Resistance «in cover» by the share of the silhouette that is hidden: the first row it does not exceed. */
export const COVER_RESISTANCE_STEPS = Object.freeze([
  Object.freeze({ upTo: 0.25, value: 1 }),
  Object.freeze({ upTo: 0.6, value: 2 }),
  Object.freeze({ upTo: 1, value: 3 }),
]);

/** The least and the most a cover on the line of fire gives. */
export const COVER_RESISTANCE_RANGE = Object.freeze({
  min: COVER_RESISTANCE_STEPS[0].value,
  max: COVER_RESISTANCE_STEPS.at(-1).value,
});

/** Which parts of a target in cover a shot may hit. */
export const COVER_MODE = Object.freeze({ OPEN: 'open', ANY: 'any', HIDDEN: 'hidden' });

const positive = (raw) => {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * @param {unknown} raw `flags.spaceholder.cover`
 * @returns {{ material: string, thickness: number, height: number, inset: number, placed: boolean }|null}
 *   `thickness` mm; `height` m; `inset` px the picture is larger than the thing on every side; `placed` — put by
 *   the action «take cover». `null` — no height, not a cover. Without a material it stops every shot
 */
export function normalizeCover(raw) {
  const height = positive(raw?.height);
  if (!height) return null;
  return {
    material: String(raw.material ?? '').trim(),
    thickness: positive(raw.thickness),
    height,
    inset: positive(raw.inset),
    placed: raw.placed === true,
  };
}

/**
 * @typedef {object} CoverBox a rectangle on the scene, px
 * @property {number} x      centre
 * @property {number} y
 * @property {number} width
 * @property {number} height
 * @property {number} rotation degrees
 */

/**
 * The rectangle of a tile, which is placed and turned around its anchor.
 * @param {{ x: number, y: number, width: number, height: number, rotation?: number, texture?: { anchorX?: number, anchorY?: number } }} tile
 * @param {number} [inset] px to take off every side
 * @returns {CoverBox}
 */
export function coverBoxOfTile(tile, inset = 0) {
  const rotation = Number(tile.rotation) || 0;
  const angle = (rotation * Math.PI) / 180;
  const dx = (0.5 - (tile.texture?.anchorX ?? 0.5)) * tile.width;
  const dy = (0.5 - (tile.texture?.anchorY ?? 0.5)) * tile.height;
  return {
    x: tile.x + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: tile.y + dx * Math.sin(angle) + dy * Math.cos(angle),
    width: Math.max(1, tile.width - 2 * inset),
    height: Math.max(1, tile.height - 2 * inset),
    rotation,
  };
}

/** A point in the frame of a box. */
function toBox(point, box) {
  const angle = (-box.rotation * Math.PI) / 180;
  const dx = point.x - box.x;
  const dy = point.y - box.y;
  return { x: dx * Math.cos(angle) - dy * Math.sin(angle), y: dx * Math.sin(angle) + dy * Math.cos(angle) };
}

/**
 * How far a point is from a box, px (0 inside).
 * @param {{ x: number, y: number }} point
 * @param {CoverBox} box
 */
export function distanceToBox(point, box) {
  const p = toBox(point, box);
  return Math.hypot(Math.max(0, Math.abs(p.x) - box.width / 2), Math.max(0, Math.abs(p.y) - box.height / 2));
}

/**
 * Where a line crosses a box.
 * @param {{ x: number, y: number }} from
 * @param {{ x: number, y: number }} to
 * @param {CoverBox} box
 * @returns {{ entry: number, exit: number }|null} px from `from`; an end inside the box is the end of the line
 */
export function crossBox(from, to, box) {
  const a = toBox(from, box);
  const b = toBox(to, box);
  let entry = 0;
  let exit = 1;
  for (const [axis, half] of [['x', box.width / 2], ['y', box.height / 2]]) {
    const d = b[axis] - a[axis];
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(a[axis]) > half) return null;
      continue;
    }
    const t1 = (-half - a[axis]) / d;
    const t2 = (half - a[axis]) / d;
    entry = Math.max(entry, Math.min(t1, t2));
    exit = Math.min(exit, Math.max(t1, t2));
  }
  if (!(entry < exit)) return null;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return { entry: entry * length, exit: exit * length };
}

/**
 * Height of a body by its silhouettes, m.
 * @param {Record<string, object>} bodyParts
 */
export function bodyHeight(bodyParts) {
  const tops = Object.values(bodyParts ?? {}).map(partSilhouette).filter(Boolean).map((box) => box.h + box.ht / 2);
  return tops.length ? Math.max(...tops) : DEFAULT_BODY_HEIGHT_M;
}

/** Height a shot leaves from, m above the shooter's ground. */
export const muzzleHeight = (bodyParts) => bodyHeight(bodyParts) * MUZZLE_HEIGHT_SHARE;

/**
 * @typedef {object} CoverPiece a cover on the scene
 * @property {CoverBox} box
 * @property {number} bottom m
 * @property {number} top    m
 */

/**
 * What of the target is hidden along one ray.
 * @param {object} args
 * @param {CoverPiece[]} args.pieces
 * @param {{ x: number, y: number }} args.from   where the ray starts, px
 * @param {{ x: number, y: number }} args.to     where it passes the middle of the target, px
 * @param {number} args.metresPerPx
 * @param {number} args.muzzle   height of the muzzle, m
 * @param {number} args.ground   height the target stands at, m
 * @param {Record<string, object>} args.bodyParts parts of the target that can be hit
 * @param {boolean} [args.hidden] the target keeps down behind the cover, or lies
 * @param {boolean} [args.leansOut] the shooter looks out from behind a high thing right by him (a lying one does not)
 * @param {number} [args.after]  px along the ray the projectile has flown already: covers up to there do not count
 * @returns {{ share: number, open: string[], hidden: Record<string, { piece: CoverPiece, entry: number }[]> }|null}
 *   `share` of the silhouette that is hidden, 0–1; `hidden`: the covers in front of each hidden part, in flight
 *   order. `null` — nothing is hidden, or the body has a part with no silhouette
 */
export function coverOnLine({ pieces, from, to, metresPerPx, muzzle, ground, bodyParts, hidden = false, leansOut = true, after = 0 }) {
  const slots = Object.keys(bodyParts ?? {});
  const boxes = slots.map((slot) => partSilhouette(bodyParts[slot]));
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  if (!(distance > 0) || !slots.length || boxes.some((box) => !box)) return null;

  const onWay = [];
  for (const piece of pieces) {
    // Who stands on the thing or in it is not behind it.
    if (distanceToBox(from, piece.box) === 0 || distanceToBox(to, piece.box) === 0) continue;
    const crossing = crossBox(from, to, piece.box);
    if (!crossing || crossing.entry < after) continue;
    if (leansOut && piece.top > muzzle && crossing.entry * metresPerPx <= LEAN_OUT_M) continue;
    onWay.push({ piece, ...crossing });
  }
  if (!onWay.length) return null;
  onWay.sort((a, b) => a.entry - b.entry);

  const result = { share: 0, open: [], hidden: {} };
  let whole = 0;
  slots.forEach((slot, i) => {
    const target = ground + (hidden ? HIDDEN_HEIGHT_M : boxes[i].h);
    const heightAt = (px) => muzzle + ((target - muzzle) * px) / distance;
    const inFront = onWay.filter(({ piece, entry, exit }) => {
      const low = Math.min(heightAt(entry), heightAt(exit));
      const high = Math.max(heightAt(entry), heightAt(exit));
      return low < piece.top && high > piece.bottom;
    });
    const area = Math.max(boxes[i].w, boxes[i].l) * boxes[i].ht;
    whole += area;
    if (inFront.length) {
      result.hidden[slot] = inFront.map(({ piece, entry }) => ({ piece, entry }));
      result.share += area;
    } else result.open.push(slot);
  });
  result.share /= whole;
  return result.share > 0 ? result : null;
}

/**
 * @param {number} share of the silhouette that is hidden, 0–1
 * @returns {number} resistance «in cover», 0 when nothing is hidden
 */
export function coverResistance(share) {
  if (!(share > 0)) return 0;
  return (COVER_RESISTANCE_STEPS.find((step) => share <= step.upTo) ?? COVER_RESISTANCE_STEPS.at(-1)).value;
}
