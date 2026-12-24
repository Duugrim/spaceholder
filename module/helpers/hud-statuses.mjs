/**
 * The state toggles of the quick HUD: the statuses of the system that the rules read (`status-effects.mjs`,
 * `HIT_RESISTANCE_STATES` in `shot-confidence.mjs`) as a row of switches, each with the resistance it gives.
 * Pure view model, no Foundry globals: the HUD passes the registry, the actor type and the ids of the statuses
 * the actor has, and localizes the names itself.
 */

import { STATUS_IDS, activeBlockers, statusFitsActorType } from './status-effects.mjs';
import { HIT_RESISTANCE_STATES } from './shot-confidence.mjs';

/** Statuses with actions of their own. */
const NOT_SWITCHES = [STATUS_IDS.AIMING, STATUS_IDS.OFF_BALANCE, STATUS_IDS.PRONE];

/** Statuses the quick HUD offers as switches, in HUD order (the order of the system registry). */
export const HUD_STATE_STATUS_IDS = Object.freeze(Object.values(STATUS_IDS).filter((id) => !NOT_SWITCHES.includes(id)));

/**
 * @typedef {object} StatusChip
 * @property {string} id         status id
 * @property {string} nameKey    localization key of the status name (`entry.name`)
 * @property {string} img        status icon
 * @property {boolean} active    the actor has the status
 * @property {string[]} blockedBy ids of the statuses that forbid it now (it cannot be switched on while any is on)
 * @property {boolean} disabled  the switch is dead: forbidden and not on (an active one can always be switched off)
 * @property {number|null} resistance hit resistance the state gives, `null` when it gives none
 */

/**
 * @param {object} args
 * @param {object} args.registry            `CONFIG.statusEffects`, or any `{ [id]: entry }` map
 * @param {string} args.actorType           type of the actor the HUD shows
 * @param {Iterable<string>} [args.activeIds] ids of the statuses the actor has now (`actor.statuses`)
 * @param {readonly string[]} [args.ids]    statuses to offer
 * @returns {StatusChip[]} only the statuses meant for this actor type that are registered
 */
export function buildStatusChips({ registry, actorType, activeIds = [], ids = HUD_STATE_STATUS_IDS }) {
  const active = activeIds instanceof Set ? activeIds : new Set(activeIds);
  const chips = [];
  for (const id of ids) {
    const entry = registry?.[id];
    if (!entry || !statusFitsActorType(id, actorType, registry)) continue;
    const isActive = active.has(id);
    const blockedBy = activeBlockers(id, active, registry);
    chips.push({
      id,
      nameKey: String(entry.name ?? ''),
      img: String(entry.img ?? ''),
      active: isActive,
      blockedBy,
      disabled: !isActive && blockedBy.length > 0,
      resistance: HIT_RESISTANCE_STATES[id] ?? null,
    });
  }
  return chips;
}

/**
 * Whether an effect is already shown as a switch, so the HUD does not draw its icon twice.
 * @param {Iterable<string>|null|undefined} effectStatusIds `effect.statuses`
 * @param {Iterable<string>} chipIds ids of the offered switches
 * @returns {boolean}
 */
export function isShownAsChip(effectStatusIds, chipIds) {
  const chips = chipIds instanceof Set ? chipIds : new Set(chipIds);
  for (const id of effectStatusIds ?? []) {
    if (chips.has(id)) return true;
  }
  return false;
}
