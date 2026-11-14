/**
 * Selection frame of a token: four corner brackets instead of Foundry's solid square. Hovering a token holds
 * the brackets a little way off it and half transparent; selecting it makes them fly in to the corners as they
 * fade up (the lock-on of an RTS); letting it go fades them out again. A token of a round shape (ellipse, on a
 * scene without a grid) gets the same frame as four arcs around the outline.
 *
 * Pure rules, no Foundry globals: the token class (`canvas/token.mjs`) supplies sizes and a drawing surface.
 * The brackets and the pointer take the colour of the token's faction when it has one.
 */

import { normalizeUuid } from './faction-display.mjs';

/** Look and timing of the frame. */
export const FRAME = Object.freeze({
  /** Length of a bracket arm: this share of the token's smaller side… */
  ARM_SHARE: 0.22,
  /** …but not shorter / longer than this, px at UI scale 1. */
  ARM_MIN: 12,
  ARM_MAX: 40,
  /** How far off the token the brackets start: this share of the smaller side, at most {@link FRAME.FLY_MAX} px. */
  FLY_SHARE: 0.35,
  FLY_MAX: 36,
  /** Openness of a hovered, not selected token (1 = selected: on the corners, fully visible). */
  HOVER_OPEN: 0.55,
  /** Animation times, ms. */
  SELECT_MS: 240,
  HOVER_MS: 130,
  RELEASE_MS: 170,
  /** Arcs of a round token: points per arc, and how far an arc may reach to each side of its diagonal (rad). */
  ARC_POINTS: 14,
  ARC_MAX_HALF_SWEEP: 0.65,
});

/** `PIXI.SHAPES` ids of the shapes a token has (`Token#shape`). */
const PIXI_SHAPE = Object.freeze({ CIRCLE: 2, ELLIPSE: 3 });

/**
 * Param angles of the four arcs: the diagonals of the bounding box, in the order top left, top right, bottom left,
 * bottom right (the y axis points down).
 */
const ARC_CENTERS = Object.freeze([(5 * Math.PI) / 4, (7 * Math.PI) / 4, (3 * Math.PI) / 4, Math.PI / 4]);

/** @param {number} n */
const clamp01 = (n) => Math.min(1, Math.max(0, n));

/**
 * @param {number} pt progress on [0, 1]
 * @returns {number} eased progress: fast start, soft landing
 */
export function easeOutCubic(pt) {
  const t = clamp01(pt);
  return 1 - ((1 - t) ** 3);
}

/**
 * Where the frame is headed.
 * @param {{ controlled?: boolean, hover?: boolean, secret?: boolean }} state
 * @returns {number} openness: 1 selected, {@link FRAME.HOVER_OPEN} hovered, 0 hidden (a secret token shows none)
 */
export function frameTarget({ controlled = false, hover = false, secret = false } = {}) {
  if (secret) return 0;
  if (controlled) return 1;
  return hover ? FRAME.HOVER_OPEN : 0;
}

/**
 * @param {number} from openness now
 * @param {number} to   openness aimed at
 * @returns {number} ms the change takes: landing on a selected token is the slowest, letting go the next
 */
export function frameDuration(from, to) {
  if (to >= 1) return FRAME.SELECT_MS;
  return to < from ? FRAME.RELEASE_MS : FRAME.HOVER_MS;
}

/**
 * What does not depend on the shape: how long the arms are, how far off the token the frame is, how visible.
 * @param {object} args
 * @param {number} args.side      the smaller side of the token, px
 * @param {number} args.open      openness on [0, 1]
 * @param {number} args.lineWidth width of the bright line, px
 * @param {number} args.uiScale   canvas UI scale
 * @returns {{ alpha: number, arm: number, offset: number }}
 */
function frameMetrics({ side, open, lineWidth, uiScale }) {
  const t = clamp01(open);
  const arm = Math.min(FRAME.ARM_MAX * uiScale, Math.max(FRAME.ARM_MIN * uiScale, side * FRAME.ARM_SHARE));
  const fly = Math.min(FRAME.FLY_MAX * uiScale, side * FRAME.FLY_SHARE);
  // The centre line of the stroke is half a line width off the token edge, so the stroke touches the token.
  return { alpha: t, arm, offset: (lineWidth / 2) + (fly * (1 - t)) };
}

/**
 * Corner brackets for one openness.
 *
 * @param {object} args
 * @param {number} args.width     token width, px
 * @param {number} args.height    token height, px
 * @param {number} args.open      openness on [0, 1], 1 = the brackets sit on the corners
 * @param {number} args.lineWidth width of the bright line, px (the stroke hugs the token from outside)
 * @param {number} [args.uiScale] canvas UI scale
 * @returns {{ alpha: number, arm: number, offset: number, corners: number[][][] }} `corners` are four
 *   polylines of three `[x, y]` points (top left, top right, bottom left, bottom right), arm end → corner → arm end,
 *   in the token's own coordinates
 */
export function frameGeometry({ width, height, open, lineWidth, uiScale = 1 }) {
  const { alpha, arm, offset } = frameMetrics({ side: Math.min(width, height), open, lineWidth, uiScale });
  const left = -offset;
  const top = -offset;
  const right = width + offset;
  const bottom = height + offset;
  return {
    alpha,
    arm,
    offset,
    corners: [
      [[left, top + arm], [left, top], [left + arm, top]],
      [[right - arm, top], [right, top], [right, top + arm]],
      [[left, bottom - arm], [left, bottom], [left + arm, bottom]],
      [[right - arm, bottom], [right, bottom], [right, bottom - arm]],
    ],
  };
}

/**
 * The outline of a round token.
 * @param {{ type?: number, x?: number, y?: number, radius?: number, width?: number, height?: number }|null|undefined} shape
 *   `Token#shape`, a PIXI shape in the token's own coordinates (a circle has `radius`, an ellipse the half-extents
 *   `width` and `height`)
 * @returns {{ cx: number, cy: number, a: number, b: number }|null} centre and semi-axes; null for any other shape
 *   (a rectangle, a hex): those keep the corner brackets
 */
export function roundShapeOf(shape) {
  if (!shape) return null;
  if (shape.type === PIXI_SHAPE.CIRCLE) return { cx: shape.x, cy: shape.y, a: shape.radius, b: shape.radius };
  if (shape.type === PIXI_SHAPE.ELLIPSE) return { cx: shape.x, cy: shape.y, a: shape.width, b: shape.height };
  return null;
}

/**
 * How far along an ellipse (semi-axes A, B) one has to go from param angle `from` to cover `length` px.
 * @returns {number} the param angle reached, at most `limit` rad from `from`
 */
function sweepParam(A, B, from, length, direction, limit) {
  const step = 0.01 * direction;
  let t = from;
  let travelled = 0;
  while ((travelled < length) && (Math.abs(t - from) < limit)) {
    const mid = t + (step / 2);
    travelled += Math.hypot(A * Math.sin(mid), B * Math.cos(mid)) * Math.abs(step);
    t += step;
  }
  return from + (direction * Math.min(Math.abs(t - from), limit));
}

/**
 * The frame of a round token: four arcs around the outline, one on each diagonal of the bounding box (where the
 * square frame has its corners), as long as the two arms of a bracket together. Same openness, flight and fade as
 * {@link frameGeometry}.
 *
 * @param {object} args
 * @param {number} args.cx        centre of the token, px, in its own coordinates
 * @param {number} args.cy
 * @param {number} args.a         semi-axis along x (the radius of a circle)
 * @param {number} args.b         semi-axis along y
 * @param {number} args.open      openness on [0, 1], 1 = the arcs hug the outline
 * @param {number} args.lineWidth width of the bright line, px
 * @param {number} [args.uiScale] canvas UI scale
 * @returns {{ alpha: number, arm: number, offset: number, arcs: number[][][] }} `arcs` are four polylines of
 *   `FRAME.ARC_POINTS` `[x, y]` points (top left, top right, bottom left, bottom right) on the outline pushed out
 *   by `offset`
 */
export function frameArcs({ cx, cy, a, b, open, lineWidth, uiScale = 1 }) {
  const { alpha, arm, offset } = frameMetrics({ side: Math.min(2 * a, 2 * b), open, lineWidth, uiScale });
  const A = a + offset;
  const B = b + offset;
  const arcs = ARC_CENTERS.map((center) => {
    const start = sweepParam(A, B, center, arm, -1, FRAME.ARC_MAX_HALF_SWEEP);
    const end = sweepParam(A, B, center, arm, 1, FRAME.ARC_MAX_HALF_SWEEP);
    return Array.from({ length: FRAME.ARC_POINTS }, (_, i) => {
      const t = start + (((end - start) * i) / (FRAME.ARC_POINTS - 1));
      return [cx + (A * Math.cos(t)), cy + (B * Math.sin(t))];
    });
  });
  return { alpha, arm, offset, arcs };
}

/**
 * How far below the token its frame reaches in the widest state it rests in (hovered, brackets held off the
 * token). What hangs under the token — the name — starts below this, so the brackets never lie on it.
 *
 * @param {object} args
 * @param {number} args.width     token width, px
 * @param {number} args.height    token height, px
 * @param {number} args.lineWidth width of the bright line, px
 * @param {number} [args.rim]     extra width of the black rim, px
 * @param {number} [args.uiScale] canvas UI scale
 * @returns {number} px from the token's bottom edge to the lowest point of the brackets
 */
export function frameClearance({ width, height, lineWidth, rim = 0, uiScale = 1 }) {
  const { offset } = frameGeometry({ width, height, open: FRAME.HOVER_OPEN, lineWidth, uiScale });
  return offset + ((lineWidth + rim) / 2);
}

/**
 * The target arrows: four triangles on the middles of the sides, tips towards the token. The frame holds the corners,
 * so the arrows stand in its gaps.
 * @param {object} args
 * @param {number} args.width   token width, px
 * @param {number} args.height  token height, px
 * @param {number} args.side    length of the two equal sides of a triangle, px
 * @param {number} [args.margin] how far off the token the tips stand, px
 * @returns {number[][]} flat point lists for `drawPolygon`
 */
export function targetArrows({ width, height, side, margin = 0 }) {
  const reach = side * Math.SQRT1_2;
  const cx = width / 2;
  const cy = height / 2;
  const top = -margin;
  const left = -margin;
  const bottom = height + margin;
  const right = width + margin;
  return [
    [cx, top, cx - reach, top - reach, cx + reach, top - reach],
    [cx, bottom, cx - reach, bottom + reach, cx + reach, bottom + reach],
    [left, cy, left - reach, cy - reach, left - reach, cy + reach],
    [right, cy, right + reach, cy - reach, right + reach, cy + reach],
  ];
}

/**
 * @param {unknown} raw CSS colour, `#rgb` or `#rrggbb`
 * @returns {number|null} `0xRRGGBB`, or null when it is not one
 */
export function parseCssColor(raw) {
  const text = String(raw ?? '').trim();
  const short = /^#([0-9a-f]{3})$/i.exec(text);
  if (short) return parseInt([...short[1]].map((c) => c + c).join(''), 16);
  const long = /^#([0-9a-f]{6})$/i.exec(text);
  return long ? parseInt(long[1], 16) : null;
}

/**
 * The colour of the faction an actor belongs to: its own colour for a faction actor, otherwise the colour of the
 * faction actor `system.gFaction` points to.
 *
 * @param {object} args
 * @param {{ type?: string, system?: { gFaction?: unknown, fColor?: unknown } }|null|undefined} args.actor
 * @param {(uuid: string) => ({ type?: string, system?: { fColor?: unknown } }|null|undefined)} args.resolveFaction
 *   synchronous lookup of a faction actor by UUID (`fromUuidSync`)
 * @returns {number|null} `0xRRGGBB`, or null (no faction, no colour, unresolvable)
 */
export function factionColorOf({ actor, resolveFaction }) {
  if (!actor) return null;
  if (actor.type === 'faction') return parseCssColor(actor.system?.fColor);
  const uuid = normalizeUuid(actor.system?.gFaction);
  if (!uuid || typeof resolveFaction !== 'function') return null;
  let faction = null;
  try {
    faction = resolveFaction(uuid);
  } catch (_) {
    faction = null;
  }
  return faction?.type === 'faction' ? parseCssColor(faction.system?.fColor) : null;
}
