/**
 * Pushes on actors: how stable an actor stands now and what a push leaves on it (`stability.mjs` has the rules).
 */

import { isByCover } from './cover-tiles.mjs';
import { PUSH_OUTCOME, PUSH_THRESHOLD, computeStability, judgePush, postureOf } from './stability.mjs';
import { STATUS_EVENTS, STATUS_IDS } from './status-effects.mjs';
import { activeStatusIds, endStatuses, hangStatus } from './status-lifecycle.mjs';

/**
 * @param {Actor} actor
 * @returns {number} stability in the posture the actor is in
 */
export function stabilityOfActor(actor) {
  const system = actor.system ?? {};
  const token = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  return computeStability({
    massKg: system.massKg,
    footing: system.footing,
    loadKg: system.derivedStats?.loadKg,
    gravity: system.params?.gravity,
    posture: postureOf(activeStatusIds(actor), !!token?.parent && token.parent === canvas?.scene && isByCover(token)),
  });
}

/**
 * @param {Actor} actor
 * @returns {number} a push above it puts the actor off balance
 */
export function pushThresholdOf(actor) {
  return PUSH_THRESHOLD * stabilityOfActor(actor);
}

/**
 * Push an actor. Pushes do not add up: each is judged alone. The dead and the dying do not stand on their feet.
 * @param {Actor} actor one the user may change
 * @param {number} push
 * @returns {Promise<{ value: number, threshold: number, outcome: string }|null>} `null` — nothing pushed
 */
export async function applyPush(actor, push) {
  const { dead, dying } = actor?.system?.health?.dead ?? {};
  if (!(push > 0) || actor.type !== 'character' || dead || dying) return null;
  const stability = stabilityOfActor(actor);
  const outcome = judgePush(push, stability);
  if (outcome === PUSH_OUTCOME.FALL) {
    await endStatuses(actor, STATUS_EVENTS.FALL);
    await hangStatus(actor, STATUS_IDS.PRONE);
  }
  if (outcome) await hangStatus(actor, STATUS_IDS.OFF_BALANCE);
  return { value: push, threshold: PUSH_THRESHOLD * stability, outcome };
}
