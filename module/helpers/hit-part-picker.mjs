/**
 * The windows that ask where a hit lands. Only a single bullet asks: a burst, auto fire and a volley of several
 * projectiles are left to chance.
 *
 * - A crit of a mode with the effect «pick the part»: the shooter picks the group of the target's body.
 * - GM tool for testing: with the switch on (Token Controls), every hit asks for the body part.
 */

const MODULE_NS = 'spaceholder';
export const HIT_PICKER_SETTING = 'aiming.pickHitPart';

/** Register the switch: a client setting, so that it stays on between shots and reloads. */
export function registerHitPickerSetting() {
  game.settings.register(MODULE_NS, HIT_PICKER_SETTING, {
    name: 'SPACEHOLDER.TokenControls.HitPickerTool.Title',
    scope: 'client',
    config: false,
    type: Boolean,
    default: false,
  });
}

/** @returns {boolean} this user is a GM and has the switch on */
export function isHitPickerOn() {
  return !!game.user?.isGM && game.settings.get(MODULE_NS, HIT_PICKER_SETTING) === true;
}

/**
 * A window with a button for each choice.
 * @param {object} args
 * @param {string} args.title
 * @param {string} args.hint
 * @param {Array<{id: string, label: string}>} args.choices
 * @returns {Promise<string|null>} id of the choice; `null`: the window was closed
 */
async function askChoice({ title, hint, choices }) {
  const choice = await foundry.applications.api.DialogV2.wait({
    classes: ['spaceholder', 'spaceholder-hit-picker'],
    window: { title, icon: 'fa-solid fa-crosshairs' },
    position: { width: 460 },
    content: `<p class="hint">${hint}</p>`,
    buttons: choices.map(({ id, label }) => ({ action: id, label })),
    rejectClose: false,
  });
  return choices.some(({ id }) => id === choice) ? choice : null;
}

/**
 * Ask which body part a hit lands in.
 * @param {Actor} actor the target
 * @param {string[]} slots slotRefs of the parts that can be hit
 * @returns {Promise<string|null>} slotRef; `null`: the window was closed
 */
export function askHitPart(actor, slots) {
  const bodyParts = actor.system?.health?.bodyParts ?? {};
  return askChoice({
    title: game.i18n.format('SPACEHOLDER.TokenControls.HitPickerTool.Dialog', { name: actor.name }),
    hint: game.i18n.localize('SPACEHOLDER.TokenControls.HitPickerTool.DialogHint'),
    choices: slots.map((slot) => ({ id: slot, label: bodyParts[slot]?.displayName || bodyParts[slot]?.name || slot })),
  });
}

/**
 * The name of a group of the body as the player reads it: the standard groups have a translation.
 * @param {{id: string, name?: string}} group
 * @returns {string}
 */
export function hitGroupLabel(group) {
  const key = `SPACEHOLDER.AnatomyGroups.Names.${group.id}`;
  return game.i18n?.has?.(key) ? game.i18n.localize(key) : (group.name || group.id);
}

/**
 * A crit lets the shooter pick the group it lands in.
 * @param {Actor} actor the target
 * @param {Array<{id: string, name?: string}>} groups the groups that can be hit
 * @returns {Promise<object|null>} the group; `null`: the window was closed
 */
export async function askCritGroup(actor, groups) {
  const id = await askChoice({
    title: game.i18n.format('SPACEHOLDER.HitQuality.CritDialog', { name: actor.name }),
    hint: game.i18n.localize('SPACEHOLDER.HitQuality.CritDialogHint'),
    choices: groups.map((group) => ({ id: group.id, label: hitGroupLabel(group) })),
  });
  return groups.find((group) => group.id === id) ?? null;
}
