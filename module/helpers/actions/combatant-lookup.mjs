/**
 * Which combatant an actor is. Pure lookup, no Foundry globals
 * (`node module/helpers/actions/combatant-lookup.test.mjs`).
 */

/**
 * The combatant of the token, else of the actor. An unlinked token is only ever its own combatant: other tokens
 * made from the same actor share its id, but they are different fighters.
 * @param {Combat|null|undefined} combat
 * @param {Actor|null|undefined} actor
 * @param {TokenDocument|null} [tokenDoc]
 * @returns {Combatant|null}
 */
export function findCombatant(combat, actor, tokenDoc = null) {
  if (!combat || !actor) return null;
  const list = combat.combatants?.contents ?? [];
  const tokenId = String(tokenDoc?.id ?? (actor.isToken ? actor.token?.id : '') ?? '');
  const byToken = tokenId ? list.find((c) => String(c.tokenId ?? c.token?.id ?? '') === tokenId) : null;
  if (byToken || actor.isToken) return byToken ?? null;
  return list.find((c) => String(c.actorId ?? c.actor?.id ?? '') === String(actor.id)) ?? null;
}
