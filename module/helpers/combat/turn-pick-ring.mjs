/**
 * Look of the ring that offers a token the turn (`turn-pick-overlay.mjs`): a thin segmented ring with a black rim and
 * rounded ends, one segment per start the fighter has in a round. The starts already spent stay in the ring, grey and
 * almost transparent; the ones left are in the colour of the side. It is the style of the selection frame
 * (`token-frame.mjs`); it replaces the thick flat ring.
 *
 * Pure rules, no Foundry globals: the overlay supplies sizes and a drawing surface.
 */

/** Look of the ring. Widths in px at UI scale 1. */
export const PICK_RING = Object.freeze({
  /** The bright line of the ring, and what the black rim adds to it. */
  LINE: 5,
  RIM: 3,
  /** Gap between the rounded ends of neighbouring segments, degrees (less when there are many). */
  GAP_DEG: 10,
  /** The ring when the mouse is not on it, and when it is (a bit thicker too). */
  ALPHA_IDLE: 0.82,
  ALPHA_HOVER: 1,
  HOVER_LINE_BOOST: 1.4,
  /** A start already spent: grey and nearly transparent. */
  SPENT_COLOR: 0x8b9199,
  SPENT_ALPHA: 0.28,
  /** Turn of the ring, degrees per second. */
  SPIN_DEG_PER_S: 70,
});

/** Colour of a side whose own colour is unusable. */
export const PICK_FALLBACK_COLOR = 0x8c8cf0;

/**
 * @param {unknown} css `#rrggbb`
 * @returns {number} `0xRRGGBB`; {@link PICK_FALLBACK_COLOR} for anything else
 */
export function parsePickColor(css) {
  const text = String(css ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(text) ? Number.parseInt(text.slice(1), 16) : PICK_FALLBACK_COLOR;
}

/**
 * Radius of the ring: a half grid cell clear of the token on every side (its bigger side plus half a cell, halved).
 * @param {object} args
 * @param {number} args.widthGrid  token width in grid cells
 * @param {number} args.heightGrid token height in grid cells
 * @param {number} args.gridPx     size of a cell, px
 * @returns {number} px
 */
export function pickRingRadius({ widthGrid, heightGrid, gridPx }) {
  const cells = Math.max(Number(widthGrid) || 1, Number(heightGrid) || 1) + 0.5;
  return (cells * gridPx) / 2;
}

/** Smallest sweep of a segment's centre line, radians: a segment never shrinks to a dot. */
const MIN_SWEEP = 0.02;

/**
 * The segments of the ring: one per start of the round, the ones left first and the spent ones last.
 *
 * Segments are drawn with round caps, which reach past the ends of the line by half its width; the ends are drawn
 * short by `capRad` so that the caps, not the line, are what the gap is measured to.
 *
 * @param {number} max        starts in a round (segments in the ring); fewer than one counts as one
 * @param {number} remaining  starts left; held to `[0, max]`
 * @param {object} [options]
 * @param {number} [options.gapDeg] visible gap between neighbours, degrees
 * @param {number} [options.capRad] how far the round cap of the line reaches past its end, radians
 * @returns {{ start: number, end: number, spent: boolean }[]} radians, `start < end`, the centre line of the segment
 */
export function pickRingSegments(max, remaining, { gapDeg = PICK_RING.GAP_DEG, capRad = 0 } = {}) {
  const n = Math.max(1, Math.floor(Number(max) || 1));
  const left = Math.min(n, Math.max(0, Math.floor(Number(remaining) || 0)));
  const share = (Math.PI * 2) / n;
  // Many segments need smaller gaps and caps: together at most 40% of a segment's share of the ring
  const gap = Math.min((gapDeg * Math.PI) / 180, share * 0.4);
  const cap = Math.min(Math.max(0, capRad), share * 0.2);
  return Array.from({ length: n }, (_, i) => {
    const inset = (gap / 2) + cap;
    const lo = (share * i) + inset;
    const hi = (share * (i + 1)) - inset;
    const centre = (lo + hi) / 2;
    const half = Math.max(MIN_SWEEP / 2, (hi - lo) / 2);
    return { start: centre - half, end: centre + half, spent: i >= left };
  });
}
