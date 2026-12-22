/**
 * Who deals with a loot container: the token that takes from it and puts into it.
 *
 * A double click that opens the container also selects its token, and the selection of the player's own token is lost.
 * So the last token selected that is not a container is remembered, and the loot sheet goes on with it.
 */

const LOOT_ACTOR_TYPE = 'loot';

/** Uuid of the last token selected that is not a container. */
let lastPartnerUuid = '';

/** Reasons the GM side refuses with → localization keys under `SPACEHOLDER.ItemPilesSh.Errors`. */
const ERROR_KEYS = Object.freeze([
  ['no active GM', 'NoGm'],
  ['interaction distance exceeded', 'TooFar'],
  ['pile is locked', 'Locked'],
  ['permission denied', 'NoAccess'],
  ['item cannot be split', 'CannotSplit'],
  ['cannot split a non-empty container', 'CannotSplitContainer'],
]);

/**
 * @param {object} args
 * @param {TokenDocument[]} args.controlled tokens selected now
 * @param {TokenDocument|null} args.last    the last one selected
 * @param {TokenDocument[]} args.owned      tokens on the scene the user owns
 * @returns {TokenDocument|null} the selected token, else the last one selected, else the only character of the user
 */
export function chooseLootPartner({ controlled = [], last = null, owned = [] } = {}) {
  const isPartner = (doc) => !!doc?.actor && doc.actor.type !== LOOT_ACTOR_TYPE;
  const selected = controlled.find(isPartner);
  if (selected) return selected;
  if (isPartner(last) && owned.includes(last)) return last;
  const mine = owned.filter(isPartner);
  return mine.length === 1 ? mine[0] : null;
}

/** Remember the tokens the user selects. Call once. */
export function installLootPartnerTracking() {
  Hooks.on('controlToken', (token, controlled) => {
    if (controlled && token?.actor && token.actor.type !== LOOT_ACTOR_TYPE) lastPartnerUuid = token.document.uuid;
  });
}

/** @returns {TokenDocument|null} the token that deals with a container on the scene viewed */
export function lootPartnerToken() {
  const docs = (tokens) => (tokens ?? []).map((token) => token.document);
  return chooseLootPartner({
    controlled: docs(canvas?.tokens?.controlled),
    last: lastPartnerUuid ? fromUuidSync(lastPartnerUuid, { strict: false }) : null,
    owned: docs(canvas?.tokens?.placeables?.filter((token) => token.isOwner)),
  });
}

/**
 * @param {Actor} actor
 * @returns {TokenDocument|null} the token of the actor on the scene viewed (its own one for an unlinked actor)
 */
export function tokenOfActor(actor) {
  return actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;
}

/**
 * @param {unknown} error what the container API threw
 * @param {string} [fallback] what to say for a reason that is not a known refusal; the reason itself when absent
 * @returns {string} what to tell the user
 */
export function lootErrorText(error, fallback = '') {
  const message = String(error?.message ?? error ?? '');
  const known = ERROR_KEYS.find(([part]) => message.includes(part));
  return known ? game.i18n.localize(`SPACEHOLDER.ItemPilesSh.Errors.${known[1]}`) : fallback || message;
}
