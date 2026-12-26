/**
 * What a token has before its eyes (pure, no Foundry globals). Test: `field-of-view.test.mjs`.
 */

/** A man looks half around; an anatomy may name another angle (`viewAngle` of `SPECIES_DEFAULTS`). */
export const HUMAN_VIEW_ANGLE = 180;

const FULL_CIRCLE = 360;
const NORMAL_PER = 100;

/** The edge of the view still sees: room for the error of the sine and cosine. */
const EDGE_TOLERANCE_DEG = 1e-6;

/**
 * @param {unknown} base of the species, degrees
 * @param {unknown} per  Perception on the scale of 100
 * @returns {number} the whole angle of view, degrees, at most 360
 */
export function viewAngleOf(base, per) {
  const species = Number(base) > 0 ? Number(base) : HUMAN_VIEW_ANGLE;
  const ability = Number.isFinite(Number(per ?? NaN)) ? Math.max(0, Number(per)) : NORMAL_PER;
  return Math.min(FULL_CIRCLE, species * Math.sqrt(ability / NORMAL_PER));
}

/**
 * @param {{ eye: {x: number, y: number}, facingDeg: number, angle: number, point: {x: number, y: number} }} args
 *   degrees of the canvas (0 right, 90 down), `angle` the whole angle of view
 * @returns {boolean} the point is within the angle, its edge included
 */
export function isInView({ eye, facingDeg, angle, point }) {
  const dx = point.x - eye.x;
  const dy = point.y - eye.y;
  if (!dx && !dy) return true;
  const turn = (Math.atan2(dy, dx) * 180) / Math.PI - facingDeg;
  const aside = Math.abs(((((turn + 180) % FULL_CIRCLE) + FULL_CIRCLE) % FULL_CIRCLE) - 180);
  return aside <= angle / 2 + EDGE_TOLERANCE_DEG;
}
