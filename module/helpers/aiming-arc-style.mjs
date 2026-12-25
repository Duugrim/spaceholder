/**
 * Look of the aiming arcs around a token (`aiming-arc-overlay.mjs`): flat translucent bands, one colour per zone, the
 * zones side by side without gaps. The size is the size on screen, not on the map: the same band at any zoom, like the
 * name tag. The outermost zone of each shoulder fades out smoothly into transparency. How well the zones are told apart
 * goes by the skill with the type of weapon (`arcSlices`).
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
  /** The arc of a shooter who does not tell its zones apart. */
  PLAIN_COLOR: 0xb9b6c9,
  /** A fading or blending zone is cut into slices of about this many degrees, but into at least / at most this many. */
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

/** Which zone each one is taken for, by the level of skill with the type of weapon; the last row goes on. */
const ZONES_SEEN = Object.freeze([
  null,
  [4, 4, 4, 4, 4],
  [1, 1, 3, 3, 3],
  [1, 1, 2, 3, 3],
  [1, 1, 2, 3, 4],
  [1, 1, 2, 3, 4],
  [0, 1, 2, 3, 4],
]);
/** Below this level the outer border is a blend; the zones of an ordinary shot are clear from it on. */
const CLEAR_ZONES_LEVEL = 5;
/** The border of the crit zone is a blend until this one. */
const CLEAR_CRIT_LEVEL = 10;
/** The share of the narrower of two zones a full blend takes. */
const BLEND_SHARE = 0.9;
/** How much of the arc fades at most while the outer zone is not told apart. */
const FADE_SHARE = 0.4;

const smoothstep = (t) => t * t * (3 - (2 * t));

/** Colour between two, `t` from 0 to 1. */
function mixColors(a, b, t) {
  const channel = (shift) => Math.round(((a >> shift) & 0xff) * (1 - t) + ((b >> shift) & 0xff) * t) << shift;
  return channel(16) | channel(8) | channel(0);
}

/** How blurred the border after a zone is, 0–1. */
function blendAfter(segment, next, level) {
  if (!next) return 0;
  if (level < CLEAR_ZONES_LEVEL) return next.outer ? 1 : 0;
  return segment.zone === 0 ? Math.max(0, (CLEAR_CRIT_LEVEL - level) / CLEAR_ZONES_LEVEL) : 0;
}

/**
 * The arc as the shooter sees it, in slices of one colour from the axis outwards on each shoulder, edge to edge.
 * @param {object} args
 * @param {number[]} args.zones           width of each zone on one shoulder, degrees, the crit zone first
 * @param {number} args.visiblePerSideDeg how far a shoulder reaches
 * @param {number[]} args.colors          colour of each zone
 * @param {number} [args.level]           skill with the type of weapon: 0 — no arc, 10 — everything clear
 * @returns {{ from: number, to: number, color: number, alpha: number }[]} degrees, `from < to`; `alpha` is the share of
 *   the full opacity
 */
export function arcSlices({ zones, visiblePerSideDeg, colors, level = CLEAR_CRIT_LEVEL }) {
  const seen = ZONES_SEEN[Math.min(Math.max(0, Math.floor(level)), ZONES_SEEN.length - 1)];
  if (!seen) return [];
  const merged = colors.map(() => 0);
  zones.forEach((width, zone) => { merged[seen[zone]] += Math.max(0, Number(width) || 0); });
  const colorOf = (segment) => (level < 2 ? ARC_STYLE.PLAIN_COLOR : colors[segment.zone]);
  const all = arcSegments({ zones: merged, visiblePerSideDeg });
  const slices = [];

  for (const side of [1, -1]) {
    const shoulder = all.filter((segment) => segment.side === side);
    const reach = shoulder.reduce((sum, segment) => sum + segment.sweep, 0);
    const halfBlends = shoulder.map((segment, i) => {
      const next = shoulder[i + 1];
      return (blendAfter(segment, next, level) * BLEND_SHARE * Math.min(segment.sweep, next?.sweep ?? 0)) / 2;
    });
    let start = 0;
    shoulder.forEach((segment, i) => {
      const end = start + segment.sweep;
      const color = colorOf(segment);
      const before = halfBlends[i - 1] ?? 0;
      const after = halfBlends[i];
      const fade = segment.outer
        ? (level < CLEAR_ZONES_LEVEL ? Math.min(segment.sweep, reach * FADE_SHARE) : segment.sweep)
        : 0;
      const paint = (a, b, soft) => {
        if (b - a <= 1e-9) return;
        const count = soft
          ? Math.min(ARC_STYLE.FADE_MAX_SLICES, Math.max(ARC_STYLE.FADE_MIN_SLICES, Math.round((b - a) / ARC_STYLE.FADE_STEP_DEG)))
          : 1;
        for (let k = 0; k < count; k += 1) {
          const from = a + ((b - a) * k) / count;
          const to = a + ((b - a) * (k + 1)) / count;
          const mid = (from + to) / 2;
          let tint = color;
          if (mid < start + before) tint = mixColors(colorOf(shoulder[i - 1]), color, 0.5 + (mid - start) / (2 * before));
          else if (mid > end - after) tint = mixColors(color, colorOf(shoulder[i + 1]), (mid - (end - after)) / (2 * after));
          // The fade starts flush with the neighbouring zone and ends softly
          const alpha = mid > end - fade ? 1 - smoothstep((mid - (end - fade)) / fade) : 1;
          slices.push({ from: side === 1 ? from : -to, to: side === 1 ? to : -from, color: tint, alpha });
        }
      };
      // The soft parts apart from the flat one between them
      const flatFrom = start + before;
      const flatTo = Math.max(flatFrom, end - Math.max(after, fade));
      paint(start, flatFrom, true);
      paint(flatFrom, flatTo, false);
      paint(flatTo, end, true);
      start = end;
    });
  }
  return slices;
}
