/**
 * The windows that ask where a hit lands. Only a single bullet asks: a burst, auto fire and a volley of several
 * projectiles land by the rules of `hit-location.mjs`.
 *
 * - A crit of a mode with the effect «pick the part»: the shooter picks the part of the target's body.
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
 * Close the open «where did it hit» window, if there is one: the hit lands by the usual rules.
 * @returns {boolean} there was a window to close
 */
export function closeHitPicker() {
  const app = [...foundry.applications.instances.values()].find((a) => a.element?.classList?.contains('spaceholder-hit-picker'));
  if (!app) return false;
  void app.close();
  return true;
}

/** The part as the window names it: a wounded one says how much of it is left. */
function partLabel(part, slot) {
  const name = part?.displayName || part?.name || slot;
  const health = Number(part?.healthPercentage);
  return Number.isFinite(health) && health < 100 ? `${name} · ${Math.max(0, Math.round(health))}%` : name;
}

/**
 * Ask which body part a hit lands in.
 * @param {Actor} actor the target
 * @param {string[]} slots slotRefs of the parts that can be hit
 * @param {{crit?: boolean}} [options] `crit`: it is the shooter's crit that asks, not the GM's tool
 * @returns {Promise<string|null>} slotRef; `null`: the window was closed
 */
export function askHitPart(actor, slots, { crit = false } = {}) {
  const bodyParts = actor.system?.health?.bodyParts ?? {};
  const [title, hint] = crit
    ? ['SPACEHOLDER.HitQuality.CritDialog', 'SPACEHOLDER.HitQuality.CritDialogHint']
    : ['SPACEHOLDER.TokenControls.HitPickerTool.Dialog', 'SPACEHOLDER.TokenControls.HitPickerTool.DialogHint'];
  return askChoice({
    title: game.i18n.format(title, { name: actor.name }),
    hint: game.i18n.localize(hint),
    choices: slots.map((slot) => ({ id: slot, label: partLabel(bodyParts[slot], slot) })),
  });
}
