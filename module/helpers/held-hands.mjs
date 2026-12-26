/**
 * More things in hand than there are hands. Nothing is forbidden and nobody asks which hand holds what: the quick HUD
 * and the sheet only tease the player with a line above the held items.
 */

/** Tag of a body part that can hold things (`data/anatomy`). */
const HAND_TAG = 'dexterous';

/** Up to this many the line names the number of hands, beyond it «that many». */
const MAX_NAMED_HANDS = 5;

/**
 * @param {Actor|object} actor
 * @returns {{ held: number, hands: number }|null} `null`: enough hands, or the body has no such parts at all
 */
export function lackOfHands(actor) {
  const parts = Object.values(actor?.system?.health?.bodyParts ?? {}).filter((part) => part?.tags?.includes?.(HAND_TAG));
  if (!parts.length) return null;
  const hands = parts.filter((part) => !part.lost && !part.disabled).length;
  const held = [...(actor.items ?? [])].filter((item) => item?.system?.held).length;
  return held > hands ? { held, hands } : null;
}

/**
 * The line above the held items.
 * @param {Actor} actor
 * @returns {string} empty when there is nothing to tease about
 */
export function handsNote(actor) {
  const lack = lackOfHands(actor);
  if (!lack) return '';
  const key = 'SPACEHOLDER.HeldHands';
  if (!lack.hands) return game.i18n.localize(`${key}.NoHands`);
  const count = game.i18n.localize(`${key}.Count.${lack.held <= MAX_NAMED_HANDS ? lack.held : 'many'}`);
  return game.i18n.format(`${key}.Note`, { hands: count });
}
