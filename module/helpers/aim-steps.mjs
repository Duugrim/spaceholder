/**
 * Steps of deliberate aiming: the upper half of the scale it shares with recoil (zero is the usual state). Pure
 * rules, no Foundry globals (`node module/helpers/aim-steps.test.mjs`); the action and its hooks — `aim-action.mjs`.
 *
 * The aim is the «aiming» status of the shooter, what it is at lies in the flag {@link AIM_FLAG} of the effect.
 */

import { STATUS_IDS } from './status-effects.mjs';

const FLAG_SCOPE = 'spaceholder';

/** Flag of the «aiming» effect with an {@link Aim}. */
export const AIM_FLAG = 'aim';

/**
 * @typedef {object} Aim
 * @property {number} steps       steps gathered, 1 and more
 * @property {number} limit       the most the weapon allows
 * @property {string} weaponUuid
 * @property {string} lineId      line of fire of the weapon
 * @property {string} targetUuid  token aimed at; empty: the shooter waits for one
 * @property {string} targetName
 * @property {string} part        slotRef of the body part aimed at; empty: none was chosen
 * @property {string} partName
 * @property {string} organ       id of an organ inside the part; empty: the part as a whole
 * @property {string} organName
 */

/** What is left of the arc after a step. */
const ARC_PER_STEP = 0.5;

/** Width of the purple zone a step gives, degrees on a shoulder. */
export const PURPLE_DEG_PER_STEP = 2;

/** The sway of the aim: its radius and the time between its points after a step. */
const SWAY_RADIUS_PER_STEP = 0.85;
const SWAY_TIME_PER_STEP = 1.15;

/** How many times heavier the part aimed at gets with each step when it is decided where the hit lands. */
const PART_WEIGHT_PER_STEP = 4;

/** The same for the organ aimed at, once the part is hit: the exponent of its chance. */
const ORGAN_WEIGHT_PER_STEP = 2.5;

/** Recoil an untrained shooter of average strength holds without losing the aim. */
const RECOIL_HELD = 2;

/** Strength of an average person. */
const STR_NORM = 100;

const stepCount = (steps) => Math.max(0, Math.floor(Number(steps) || 0));

/**
 * The «aiming» effect of an actor.
 * @param {Actor|object|null|undefined} actor
 * @returns {ActiveEffect|null}
 */
export function aimEffectOf(actor) {
  for (const effect of actor?.effects ?? []) {
    if (effect.active !== false && effect.statuses?.has?.(STATUS_IDS.AIMING)) return effect;
  }
  return null;
}

/**
 * @param {Actor|object|null|undefined} actor the shooter
 * @returns {Aim|null}
 */
export function aimOf(actor) {
  const aim = aimEffectOf(actor)?.getFlag?.(FLAG_SCOPE, AIM_FLAG);
  return stepCount(aim?.steps) > 0 ? aim : null;
}

/**
 * @param {Actor|object|null|undefined} actor
 * @returns {number} 0 when it does not aim
 */
export function aimStepsOf(actor) {
  return stepCount(aimOf(actor)?.steps);
}

/**
 * The arcs of a shooter that aims: every step cuts the whole arc in half and widens the purple zone.
 * @template {{ totalArcDeg: number, purpleZoneDeg: number }} A
 * @param {A} arcs
 * @param {number} steps
 * @returns {A}
 */
export function narrowArcs(arcs, steps) {
  const n = stepCount(steps);
  if (!n) return arcs;
  return {
    ...arcs,
    totalArcDeg: arcs.totalArcDeg * ARC_PER_STEP ** n,
    purpleZoneDeg: arcs.purpleZoneDeg + PURPLE_DEG_PER_STEP * n,
  };
}

/**
 * @param {number} steps
 * @returns {{ radius: number, time: number }} what the radius of the sway and its time are multiplied by
 */
export function aimSway(steps) {
  const n = stepCount(steps);
  return { radius: SWAY_RADIUS_PER_STEP ** n, time: SWAY_TIME_PER_STEP ** n };
}

/**
 * Steps a shot takes away: the recoil the shooter could not hold, rounded up. Skill and stability are not in the
 * system yet: everyone is untrained and stands (`docs/Kanban/B Отдача.md`).
 * @param {{ enabled?: boolean, value?: number }|null|undefined} recoil `line.recoil` of the weapon
 * @param {number} [str] strength of the shooter
 * @returns {number}
 */
export function stepsLostToRecoil(recoil, str = STR_NORM) {
  const value = recoil?.enabled ? Math.max(0, Number(recoil.value) || 0) : 0;
  const held = RECOIL_HELD * Math.sqrt(Math.max(0, Number(str) || 0) / STR_NORM);
  return Math.max(0, Math.ceil(value - held - 1e-9));
}

/**
 * The body part the shooter aims at on this token.
 * @param {Aim|null|undefined} aim
 * @param {string|null|undefined} tokenUuid the token hit
 * @returns {{ slot: string, name: string, weight: number, organ: { id: string, weight: number }|null }|null} `weight`:
 *   how many times heavier the part is; `organ`: for `aimedOrgan` of `Actor#applyDamagePackage`
 */
export function aimedPartOn(aim, tokenUuid) {
  if (!aim?.part || !tokenUuid || aim.targetUuid !== tokenUuid) return null;
  const steps = stepCount(aim.steps);
  return {
    slot: aim.part,
    name: [aim.partName || aim.part, aim.organName].filter(Boolean).join(': '),
    weight: PART_WEIGHT_PER_STEP ** steps,
    organ: aim.organ ? { id: aim.organ, weight: ORGAN_WEIGHT_PER_STEP ** steps } : null,
  };
}
