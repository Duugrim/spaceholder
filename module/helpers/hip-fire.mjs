/**
 * Shooting from the hip: the attack skips readying the weapon and does not stop a run, but its aiming arc has no green
 * zone (nor the purple one): their width goes to the yellow. A choice of the shooter, kept on the actor like shooting
 * through covers. It excludes deliberate aiming: who has gathered steps shoots with a readied weapon.
 *
 * Pure (`node module/helpers/hip-fire.test.mjs`).
 */

import { aimStepsOf } from './aim-steps.mjs';

const FLAG_SCOPE = 'spaceholder';
export const HIP_FIRE_FLAG = 'hipFire';

/** Index of the first zone a shot from the hip can have: purple 0, green 1, yellow 2. */
const FIRST_HIP_ZONE = 2;

/** @param {Actor|null|undefined} actor @returns {boolean} the choice itself */
export const isHipFireChosen = (actor) => actor?.getFlag?.(FLAG_SCOPE, HIP_FIRE_FLAG) === true;

/** @param {Actor} actor @param {boolean} on */
export const chooseHipFire = (actor, on) => actor.setFlag(FLAG_SCOPE, HIP_FIRE_FLAG, on === true);

/**
 * The attack line says itself whether it can be shot from the hip: a checkbox in its settings.
 * @param {{ line?: object }|null|undefined} attack `resolveEffectiveAttackParams`
 * @returns {boolean}
 */
export const canShootFromHip = (attack) => attack?.line?.hipFire === true;

/**
 * @param {Actor|null|undefined} actor
 * @param {{ line?: object }|null|undefined} attack `resolveEffectiveAttackParams`
 * @returns {boolean} the next attack goes from the hip
 */
export const shootsFromHip = (actor, attack) => isHipFireChosen(actor) && canShootFromHip(attack) && aimStepsOf(actor) === 0;

/**
 * The zones of a shot from the hip.
 * @param {number[]} zones degrees on a shoulder, the purple first
 * @returns {number[]} the same sum
 */
export function hipZones(zones) {
  const better = zones.slice(0, FIRST_HIP_ZONE).reduce((sum, width) => sum + width, 0);
  return zones.map((width, index) => (index < FIRST_HIP_ZONE ? 0 : index === FIRST_HIP_ZONE ? width + better : width));
}
