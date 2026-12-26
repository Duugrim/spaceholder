/**
 * Shot confidence vs hit resistance.
 *
 * A shot is a miss for a reason, never for a die roll: the aiming-arc zone says how confidently the
 * shot was taken (a barrel thrown aside is not a tir), the target's state says how hard it is to hit
 * (a man under fire who is running is not an easy mark). A projectile that touches a token's hitbox:
 * confidence **greater** than the token's resistance — a hit; **equal** — a hard hit, as if the ray had
 * passed closer to the edge of the hitbox (`penalty` in `hit-quality.mjs`); lower — it flies past
 * (`walkProjectileCollisions`, `judgeToken` in `hit-luck.mjs`).
 *
 * Pure rules, no Foundry globals: the shot manager supplies `resistanceFor(token)`.
 */

import { COVER_MODE, COVER_RESISTANCE_RANGE, coverResistance } from './cover.mjs';
import { normalizeLuckZone } from './hit-luck.mjs';
import { MOVING_RESISTANCE_RANGE } from './movement-resistance.mjs';
import { STATUS_IDS } from './status-effects.mjs';

/**
 * Confidence of a shot per aiming-arc zone. 4 is left out on purpose. Purple (the shooter's crit
 * zone, nobody has it by default) sits above green so that it beats every resistance state.
 */
export const SHOT_CONFIDENCE_BY_ZONE = Object.freeze({
  red: 1,
  orange: 2,
  yellow: 3,
  green: 5,
  purple: 6,
});

/**
 * What a state of the shooter adds to the confidence of its shots. The sum may drop below zero: such a shot
 * misses even a target that does not resist.
 */
export const SHOT_CONFIDENCE_STATES = Object.freeze({
  [STATUS_IDS.DODGING]: -3,
});

/**
 * Resistance a state of the target gives, by source. A state is a status of the actor (`status-effects.mjs`,
 * ids are the keys); the shot manager passes the ids of the statuses the actor has. Within a source the highest
 * state counts, the sources add up: a man running behind cover is harder to hit than one who does either.
 */
export const HIT_RESISTANCE_GROUPS = Object.freeze({
  /** How the target moves. */
  movement: Object.freeze({
    [STATUS_IDS.COMBAT_READY]: 1,
    // Hung by hand. With a recorded path the number depends on the shot: `movement-resistance.mjs`.
    [STATUS_IDS.MOVING]: 2,
    [STATUS_IDS.DODGING]: 3,
  }),
  /** How much of the target is hidden. */
  concealment: Object.freeze({
    // Hung by hand. With a cover on the line of fire the number depends on how much it hides: `cover.mjs`.
    // «Hidden» has none: every bullet goes into the cover.
    [STATUS_IDS.COVER]: 3,
    // Only for a shot from afar: `PRONE_RESISTANCE_FROM_M`.
    [STATUS_IDS.PRONE]: 1,
  }),
});

/** From this distance on a man lying in the open is harder to hit, m. */
export const PRONE_RESISTANCE_FROM_M = 10;

/** Resistance of every state, whatever its source. */
export const HIT_RESISTANCE_STATES = Object.freeze(Object.assign({}, ...Object.values(HIT_RESISTANCE_GROUPS)));

/** Resistance of a target in none of the states (not yet in the fight, standing in the open). */
export const HIT_RESISTANCE_BASE = 0;

/**
 * @param {unknown} zone aiming-arc zone id (`red` … `purple`); anything unknown counts as green
 * @returns {number} the shot's confidence
 */
export function zoneConfidence(zone) {
  return SHOT_CONFIDENCE_BY_ZONE[normalizeLuckZone(zone)];
}

/**
 * The confidence of a shot taken by an actor: its zone plus what the shooter's states add.
 * @param {unknown} zone aiming-arc zone id
 * @param {Iterable<string>} [shooterStates] ids of the shooter's statuses
 * @returns {{ value: number, states: { id: string, value: number }[] }} `states` are the ones that changed it
 */
export function computeShotConfidence(zone, shooterStates = []) {
  const states = [...new Set(shooterStates)]
    .filter((id) => Object.hasOwn(SHOT_CONFIDENCE_STATES, id))
    .map((id) => ({ id, value: SHOT_CONFIDENCE_STATES[id] }));
  return { value: states.reduce((sum, state) => sum + state.value, zoneConfidence(zone)), states };
}

/**
 * The flat resistance modifier an actor carries (`system.hitResistanceMod`, filled by active effects).
 * @param {unknown} raw stored value
 * @returns {number} a whole number; missing / invalid → 0
 */
export function normalizeHitResistanceMod(raw) {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? n : 0;
}

/**
 * @param {{ states?: Iterable<string>, modifier?: unknown, moving?: number|null, cover?: number|null, prone?: number|null, seen?: boolean }} [args]
 *   ids of the actor's statuses (those not in {@link HIT_RESISTANCE_STATES} are ignored), the actor's flat modifier,
 *   what «moving», «in cover» and «prone» give against this shot (none — the number of the table). `cover` counts
 *   whether the status is on or not: 0 — not in cover. `seen`: the target sees the shooter; «combat-ready» is nothing
 *   against one it does not see
 * @returns {{ value: number, base: number, modifier: number, states: string[], stateValues: Record<string, number> }}
 *   `value` is never below 0; `states` are the ones that count, at most one of each source
 */
export function computeHitResistance({ states = [], modifier = 0, moving = null, cover = null, prone = null, seen = true } = {}) {
  const active = new Set(states);
  if (cover > 0) active.add(STATUS_IDS.COVER);
  else if (cover === 0) active.delete(STATUS_IDS.COVER);
  if (prone === 0) active.delete(STATUS_IDS.PRONE);
  if (!seen) active.delete(STATUS_IDS.COMBAT_READY);
  const ofShot = { [STATUS_IDS.MOVING]: moving, [STATUS_IDS.COVER]: cover, [STATUS_IDS.PRONE]: prone };
  const valueOf = (id) => ofShot[id] ?? HIT_RESISTANCE_STATES[id];
  const stateValues = {};
  for (const group of Object.values(HIT_RESISTANCE_GROUPS)) {
    // Of two equal ones the later in the table is named: a man running straight on is «moving», not just «ready».
    const [strongest] = Object.keys(group).reverse().filter((id) => active.has(id)).sort((a, b) => valueOf(b) - valueOf(a));
    if (strongest) stateValues[strongest] = valueOf(strongest);
  }
  const base = Object.values(stateValues).reduce((sum, value) => sum + value, HIT_RESISTANCE_BASE);
  const mod = normalizeHitResistanceMod(modifier);
  return { value: Math.max(0, base + mod), base, modifier: mod, states: Object.keys(stateValues), stateValues };
}

/**
 * How hard an actor is to hit right now: its statuses that count as states plus its flat modifier.
 * @param {{ statuses?: Iterable<string>, system?: { hitResistanceMod?: unknown } }|null|undefined} actor
 * @param {{ moving?: number|null, cover?: number|null, prone?: number|null, seen?: boolean }} [options] what the states give against
 *   this shot, see {@link computeHitResistance}
 * @returns {ReturnType<typeof computeHitResistance>} an actor-less token has no resistance
 */
export function hitResistanceOfActor(actor, { moving = null, cover = null, prone = null, seen = true } = {}) {
  return computeHitResistance({
    states: actor?.statuses ?? [],
    modifier: actor?.system?.hitResistanceMod,
    moving,
    cover,
    prone,
    seen,
  });
}

/**
 * The resistance to show without a shooter: what readiness, a run and a cover give depends on who shoots, so it is a
 * range.
 * @param {Parameters<typeof hitResistanceOfActor>[0]} actor
 * @param {boolean} [hasPath] the target has run this turn
 * @param {boolean} [byCover] there is a cover by the target: it may hide it from the shooter or not
 * @returns {{ min: number, max: number }} equal when it does not depend on the shot
 */
export function hitResistanceRange(actor, hasPath = false, byCover = false) {
  const { min, max } = MOVING_RESISTANCE_RANGE;
  const at = (moving, cover, prone = null, seen = true) => (
    hitResistanceOfActor(actor, { moving: hasPath ? moving : null, cover, prone, seen }).value);
  // Off the line of fire the cover gives nothing, unless the status is hung by hand.
  return { min: at(min, null, 0, false), max: Math.max(at(max, null), byCover ? at(max, COVER_RESISTANCE_RANGE.max) : 0) };
}

/** What comes of a projectile that touched a hitbox. */
export const SHOT_VERDICT = Object.freeze({ MISS: 'miss', HARD: 'hard', HIT: 'hit' });

/**
 * What a shot of this confidence does to a target of this resistance.
 * @param {number} confidence
 * @param {number} resistance
 * @returns {string} one of {@link SHOT_VERDICT}
 */
export function judgeShot(confidence, resistance) {
  const margin = Number(confidence) - Number(resistance);
  if (margin > 0) return SHOT_VERDICT.HIT;
  return margin === 0 ? SHOT_VERDICT.HARD : SHOT_VERDICT.MISS;
}

/**
 * The `judgeToken` hook of `walkProjectileCollisions` for one shot: a touched token is flown past
 * when the shot's confidence is below its resistance. The verdict's `details` say why, for the
 * journal; `details.hard` marks a hit with the penalty.
 *
 * With a cover on the line of fire (`coverFor`) `verdict.cover` says which parts may be hit: a shot the cover alone
 * has robbed of its confidence lands in any part, a confident one in the open ones, one fired through the cover on
 * purpose in the hidden ones. Of the last two the one that has no such part turns into the other.
 *
 * @param {{
 *   confidence: number|null|undefined,
 *   resistanceFor: (tokenObject: any, options?: { cover?: number|null }) => ReturnType<typeof computeHitResistance>,
 *   coverFor?: (collision: object) => ReturnType<typeof import('./cover.mjs').coverOnLine>,
 *   throughCover?: boolean,
 *   bonusFor?: (collision: object) => number
 * }} args `confidence` null/undefined — the shot carries no confidence (AoE, debug shots): no judging; `bonusFor`:
 *   what the way the ray meets this token adds to the confidence (the bullseye of automatic fire)
 * @returns {((collision: { object?: any }) => { pass: boolean, details: object, cover?: object })|null} `null` when
 *   there is nothing to judge with
 */
export function createTokenJudge({ confidence, resistanceFor, coverFor = null, throughCover = false, bonusFor = null }) {
  if (confidence == null || !Number.isFinite(Number(confidence)) || typeof resistanceFor !== 'function') return null;
  return (collision) => {
    const shotConfidence = Number(confidence) + (Number(bonusFor?.(collision)) || 0);
    const line = coverFor?.(collision) ?? null;
    let resistance = resistanceFor(collision?.object, { cover: line ? coverResistance(line.share) : null });
    let verdict = judgeShot(shotConfidence, resistance.value);
    let mode = COVER_MODE.OPEN;
    let withCover = null;
    if (line) {
      if (throughCover) mode = COVER_MODE.HIDDEN;
      else if (verdict === SHOT_VERDICT.MISS) mode = COVER_MODE.ANY;
      else if (!line.open.length) mode = COVER_MODE.HIDDEN;
      if (mode === COVER_MODE.ANY) withCover = resistance;
      if (mode !== COVER_MODE.OPEN) {
        resistance = resistanceFor(collision?.object, { cover: 0 });
        verdict = judgeShot(shotConfidence, resistance.value);
      }
    }
    return {
      ...(line && { cover: { ...line, mode } }),
      pass: verdict === SHOT_VERDICT.MISS,
      details: {
        hard: verdict === SHOT_VERDICT.HARD,
        confidence: shotConfidence,
        resistance: resistance.value,
        resistanceStates: resistance.states,
        resistanceValues: resistance.stateValues,
        resistanceMod: resistance.modifier,
        // The resistance that decided for the hidden parts: it was the cover that robbed the shot of its confidence.
        ...(withCover && { withCover }),
      },
    };
  };
}
