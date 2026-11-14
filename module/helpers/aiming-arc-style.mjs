/**
 * Look of the aiming arcs around a token (`aiming-arc-overlay.mjs`): flat translucent bands, one colour per zone, the
 * zones side by side without gaps. The size is the size on screen, not on the map: the same band at any zoom, like the
 * name tag. The outermost zone of each shoulder fades out smoothly into transparency.
 *
 * Pure rules, no Foundry globals: the overlay supplies zone widths, the unit of the screen and a drawing surface.
 */

/** Look of the arcs. Sizes are screen pixels (the overlay multiplies them by the canvas pixels in a screen pixel). */
export const ARC_STYLE = Object.freeze({
  /** Width of the band. */
  THICKNESS: 44,
  /** Gap between the edge of the token and the inner edge of the band. */
  GAP: 50,
  ALPHA: 0.56,
  /** The fading zone is cut into slices of about this many degrees, but into at least / at most this many slices. */
  FADE_STEP_DEG: 1,
  FADE_MIN_SLICES: 8,
  FADE_MAX_SLICES: 48,
});

/**
 * @typedef {object} ArcSegment
 * @property {number} zone    index of the zone, from the crit zone outwards
 * @property {1|-1} side      the shoulder: +1 clockwise from the forward axis, −1 counter-clockwise
 * @property {number} from    start, degrees from the forward axis, `from < to`
 * @property {number} to      end
 * @property {number} sweep   `to - from`
 * @property {number} mid     middle
 * @property {boolean} outer  the outermost zone of its shoulder (the one that fades)
 */

/**
 * The zones as arcs on both shoulders of the forward axis. Zones are cut to the visible part of a shoulder and lie
 * edge to edge: no gaps, the two halves of the first zone meet at the axis.
 *
 * @param {object} args
 * @param {number[]} args.zones              width of each zone on one shoulder, degrees
 * @param {number} args.visiblePerSideDeg    how far a shoulder reaches, degrees
 * @returns {ArcSegment[]}
 */
export function arcSegments({ zones, visiblePerSideDeg }) {
  const segments = [];
  for (const side of [1, -1]) {
    let cursor = 0;
    let remaining = Math.max(0, Number(visiblePerSideDeg) || 0);
    const first = segments.length;
    for (let zone = 0; zone < zones.length && remaining > 0; zone += 1) {
      const width = Math.min(Math.max(0, Number(zones[zone]) || 0), remaining);
      if (width <= 0) continue;
      const near = side * cursor;
      const far = side * (cursor + width);
      const from = Math.min(near, far);
      const to = Math.max(near, far);
      segments.push({ zone, side, from, to, sweep: to - from, mid: (from + to) / 2, outer: false });
      cursor += width;
      remaining -= width;
    }
    if (segments.length > first) segments[segments.length - 1].outer = true;
  }
  return segments;
}

/**
 * A zone cut into slices whose opacity falls from full at the end near the axis to nothing at the far end: the
 * smooth fade of the outermost zone. Slices lie edge to edge.
 *
 * @param {ArcSegment} segment
 * @returns {{ from: number, to: number, alpha: number }[]} degrees, `from < to`; `alpha` is the share of the full opacity,
 *   in the order from the axis outwards
 */
export function fadeSlices(segment) {
  const count = Math.min(ARC_STYLE.FADE_MAX_SLICES, Math.max(ARC_STYLE.FADE_MIN_SLICES, Math.round(segment.sweep / ARC_STYLE.FADE_STEP_DEG)));
  const near = segment.side === 1 ? segment.from : segment.to;
  const far = segment.side === 1 ? segment.to : segment.from;
  const slices = [];
  for (let i = 0; i < count; i += 1) {
    const a = near + (((far - near) * i) / count);
    const b = near + (((far - near) * (i + 1)) / count);
    const t = (i + 0.5) / count;
    // Smoothstep: the fade starts flush with the neighbouring zone and ends softly
    slices.push({ from: Math.min(a, b), to: Math.max(a, b), alpha: 1 - (t * t * (3 - (2 * t))) });
  }
  return slices;
}
