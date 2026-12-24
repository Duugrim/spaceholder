/** Tags of actions. What tags are — `tags.mjs`; what ends on them — `endOn` of a status (`status-effects.mjs`). */
export const ACTION_TAGS = Object.freeze({
  ATTACK: 'attack',
  RELOAD: 'reload',
  /** The status «moving» ends on it. */
  BREAKS_MOVEMENT: 'breaksMovement',
});

/** Own tags of an action that says nothing about them: it takes the whole attention and stops the actor. */
export const DEFAULT_ACTION_TAGS = Object.freeze([ACTION_TAGS.BREAKS_MOVEMENT]);

/** Loading rounds one after another. */
export const LOAD_ONE_BY_ONE_TAGS = Object.freeze([ACTION_TAGS.RELOAD, ACTION_TAGS.BREAKS_MOVEMENT]);

/**
 * Tags of reloading an ammunition block: a magazine or a battery is changed on the run, rounds are not.
 * @param {{ type?: string }|null|undefined} block
 * @returns {readonly string[]}
 */
export const reloadTags = (block) => (block?.type === 'internalMagazine' ? LOAD_ONE_BY_ONE_TAGS : [ACTION_TAGS.RELOAD]);
