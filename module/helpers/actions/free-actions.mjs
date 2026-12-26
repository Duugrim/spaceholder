/**
 * Free actions of a character: what the player types in the «Free action» window. The last ones are remembered
 * (a flag of the actor), a starred one is kept in `system.actions` and so stands in the general list of actions.
 * Pure lists, no Foundry globals; the window and the AP are in `action-service.mjs`.
 */

/** How many of the last free actions the window offers. */
export const RECENT_FREE_ACTIONS = 5;

/** Flag of the actor (`flags.spaceholder.*`) with the last free actions, the newest first. */
export const RECENT_FREE_ACTIONS_FLAG = 'recentFreeActions';

/**
 * @param {unknown} raw
 * @returns {{ id: string, name: string, description: string, apCost: number }|null} `null` without an id or a name
 */
export function normalizeFreeAction(raw) {
  const id = String(raw?.id ?? '').trim();
  const name = String(raw?.name ?? '').trim();
  if (!id || !name) return null;
  return {
    id,
    name,
    description: String(raw.description ?? '').trim(),
    apCost: Math.max(0, Math.floor(Number(raw.apCost) || 0)),
  };
}

const _list = (raw) => (Array.isArray(raw) ? raw : []);
const _same = (a, b) => a.name === b.name && a.description === b.description && a.apCost === b.apCost;

/**
 * Put an action in front of the remembered ones. The same action typed again is not a new one.
 * @param {unknown} recent
 * @param {object} action
 * @returns {object[]} at most {@link RECENT_FREE_ACTIONS}
 */
export function rememberFreeAction(recent, action) {
  const next = normalizeFreeAction(action);
  const old = _list(recent).map(normalizeFreeAction).filter(Boolean);
  if (!next) return old;
  return [next, ...old.filter((a) => a.id !== next.id && !_same(a, next))].slice(0, RECENT_FREE_ACTIONS);
}

/**
 * The id a typed action goes by: that of the same action already remembered or saved, so that its star stays.
 * @param {{ name: string, description: string, apCost: number }} action
 * @param {unknown[]} lists the remembered and the saved ones
 * @param {string} newId id for an action that is really new
 */
export function freeActionId(action, lists, newId) {
  const known = lists.flatMap(_list).map(normalizeFreeAction).filter(Boolean);
  return known.find((a) => _same(a, action))?.id ?? newId;
}

/**
 * What the window lists above the fields of a new action.
 * @param {unknown} recent
 * @param {unknown} saved `system.actions`
 * @returns {{ recent: object[], saved: object[] }} `recent` with `isSaved`; `saved`: the ones not among the recent
 */
export function freeActionRows(recent, saved) {
  const kept = _list(saved).filter((a) => normalizeFreeAction(a));
  const savedIds = new Set(kept.map((a) => String(a.id)));
  const last = _list(recent).map(normalizeFreeAction).filter(Boolean).slice(0, RECENT_FREE_ACTIONS);
  const lastIds = new Set(last.map((a) => a.id));
  return {
    recent: last.map((a) => ({ ...a, isSaved: savedIds.has(a.id) })),
    saved: kept
      .filter((a) => !lastIds.has(String(a.id)))
      .map((a) => ({ ...normalizeFreeAction(a), isSaved: true })),
  };
}

/**
 * Star an action or take the star off.
 * @param {unknown} saved `system.actions`
 * @param {object} action what to add: an entry of `system.actions` (kept whole) or a free action
 * @returns {object[]} the next `system.actions`
 */
export function toggleSavedAction(saved, action) {
  const list = _list(saved);
  const id = String(action?.id ?? '');
  if (list.some((a) => String(a?.id ?? '') === id)) return list.filter((a) => String(a?.id ?? '') !== id);
  // A free action does not stop the run, and saving it does not change that.
  return [...list, { mode: 'chat', showInCombat: true, showInQuickbar: true, breaksMovement: false, ...action }];
}
