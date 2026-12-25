/**
 * What the shooter sees of his own aim: the hints of aiming open with skill. Pure rules, no Foundry globals
 * (`node module/helpers/aim-sight.test.mjs`). See `docs/code/reference/AIMING.md`.
 *
 * - the model of the weapon: how long the line is;
 * - its type: the zones of the arc (`arcSlices` in `aiming-arc-style.mjs`);
 * - its category: the feel of the barrel — whether the line follows the cursor or the real aim, the area of the sway
 *   and the reticle in it.
 */

import { SKILL_LEVEL_MAX } from './skills/skills-const.mjs';

/** The line, cells from the edge of the token: `0.5 × (1 + skill)`, and what the mastered model adds at most. */
const LINE_PER_SKILL = 0.5;
const LINE_FROM_MODEL = 25;

/** The area of the sway is a haze up to this level of the category, its edge blurred by a share of the radius. */
const HAZE_LEVELS = 3;
const HAZE_PER_LEVEL = 0.2;

/** The reticle shows from this level of the category, pale, and is clear at the last one. */
const RETICLE_FROM_LEVEL = 7;
const RETICLE_PALE = 0.25;
const RETICLE_PER_LEVEL = 0.15;

/**
 * @typedef {object} AimSight
 * @property {number} lineCells    length of the line from the edge of the token
 * @property {number} follow       0: the line points at the cursor, 1: at the real aim
 * @property {number|null} haze    blur of the edge of the area, a share of its radius; 0: a clear circle, `null`: not seen
 * @property {number} reticleAlpha 0: not seen
 * @property {number} arcLevel     level at which the zones of the arc are seen
 */

/**
 * @param {{ category: number, type: number, model: number, skill: number }|null} levels `weaponSkillLevels`; `null`:
 *   not judged, everything is seen
 * @returns {AimSight}
 */
export function aimSight(levels) {
  const { category, type, model, skill } = levels
    ?? { category: SKILL_LEVEL_MAX, type: SKILL_LEVEL_MAX, model: SKILL_LEVEL_MAX, skill: SKILL_LEVEL_MAX };
  const mastered = model / SKILL_LEVEL_MAX;
  let reticleAlpha = 0;
  if (category >= SKILL_LEVEL_MAX) reticleAlpha = 1;
  else if (category >= RETICLE_FROM_LEVEL) reticleAlpha = RETICLE_PALE + RETICLE_PER_LEVEL * (category - RETICLE_FROM_LEVEL);
  return {
    lineCells: LINE_PER_SKILL * (1 + Math.max(0, skill)) + LINE_FROM_MODEL * mastered ** 2,
    follow: category / SKILL_LEVEL_MAX,
    haze: category > 0 ? Math.max(0, HAZE_LEVELS + 1 - category) * HAZE_PER_LEVEL : null,
    reticleAlpha,
    arcLevel: type,
  };
}
