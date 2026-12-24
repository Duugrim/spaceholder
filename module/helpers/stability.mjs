/**
 * Stability: how hard it is to throw a body off its feet, and what a push does to it.
 *
 *   stability = posture × mass / 80 kg × footing of the species × gravity
 *
 * An ordinary man standing on Earth has 1. A push above `6 × stability` puts him off balance, one above twice that
 * knocks him down. A push comes from the projectile or the blow as it arrives, before armour: a stopped bullet does
 * not turn into a punch.
 *
 * Pure rules, no Foundry globals; `push.mjs` applies them to actors. See `docs/code/reference/STABILITY.md`.
 */

import { getDamageType } from './damage/damage-types.mjs';
import { effectiveGravity } from './derived-stats.mjs';
import { STATUS_IDS } from './status-effects.mjs';

/** Mass of a body with stability 1, kg. */
export const NORMAL_MASS_KG = 80;

/** Multiplier of each posture. */
export const POSTURES = Object.freeze({ moving: 0.5, standing: 1, braced: 1.5, prone: 2 });

/** A push above this times the stability puts the body off balance. */
export const PUSH_THRESHOLD = 6;
/** One push above this many thresholds knocks it down. */
export const FALL_THRESHOLDS = 2;

/** Damage per unit of push: a blow or a blast wave, and everything else that carries momentum (bullets, blades). */
const BLOW_DAMAGE_PER_PUSH = 10;
const PROJECTILE_DAMAGE_PER_PUSH = 50;

/** What a push does. */
export const PUSH_OUTCOME = Object.freeze({ NONE: '', OFF_BALANCE: 'offBalance', FALL: 'fall' });

const positive = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);

/**
 * @param {Iterable<string>} [statuses] ids of the actor's statuses
 * @param {boolean} [byCover] there is a cover within reach to lean on
 * @returns {keyof typeof POSTURES}
 */
export function postureOf(statuses = [], byCover = false) {
  const active = new Set(statuses);
  if (active.has(STATUS_IDS.PRONE)) return 'prone';
  if (active.has(STATUS_IDS.MOVING)) return 'moving';
  return byCover || active.has(STATUS_IDS.COVER) || active.has(STATUS_IDS.HIDDEN) ? 'braced' : 'standing';
}

/**
 * @param {object} args
 * @param {number} [args.massKg]  mass of the body
 * @param {number} [args.loadKg]  mass of what it carries
 * @param {number} [args.footing] how firmly the species stands (four legs, eight legs)
 * @param {number} [args.gravity] 1 — Earth
 * @param {keyof typeof POSTURES} [args.posture]
 * @returns {number}
 */
export function computeStability({ massKg, loadKg = 0, footing, gravity = 1, posture = 'standing' } = {}) {
  const mass = positive(massKg, NORMAL_MASS_KG) + Math.max(0, Number(loadKg) || 0);
  return POSTURES[posture] * (mass / NORMAL_MASS_KG) * positive(footing, 1) * effectiveGravity(gravity);
}

/**
 * The push of one damage entry: its own number when it is set, otherwise by its damage. Heat and light do not push.
 * @param {{ type?: string, damageType?: string, damage?: number, push?: number|null }} entry
 * @returns {number}
 */
export function pushOfDamage(entry) {
  if (entry?.push != null) return Math.max(0, Number(entry.push) || 0);
  const type = entry?.damageType ?? entry?.type;
  if (getDamageType(type)?.category !== 'mechanical') return 0;
  return Math.max(0, Number(entry.damage) || 0) / (type === 'concussive' ? BLOW_DAMAGE_PER_PUSH : PROJECTILE_DAMAGE_PER_PUSH);
}

/**
 * The push of a projectile as it leaves the muzzle.
 * @param {object|null|undefined} projectile
 * @returns {number}
 */
export function pushOfProjectile(projectile) {
  if (projectile?.push != null) return pushOfDamage(projectile);
  const items = (projectile?.applications ?? []).flatMap((phase) => phase?.items ?? []);
  return (items.length ? items : [projectile]).reduce((sum, item) => sum + pushOfDamage(item), 0);
}

/**
 * @param {number} push
 * @param {number} stability
 * @returns {string} one of {@link PUSH_OUTCOME}
 */
export function judgePush(push, stability) {
  const threshold = PUSH_THRESHOLD * stability;
  if (push > threshold * FALL_THRESHOLDS) return PUSH_OUTCOME.FALL;
  return push > threshold ? PUSH_OUTCOME.OFF_BALANCE : PUSH_OUTCOME.NONE;
}
