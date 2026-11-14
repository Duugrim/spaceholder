/**
 * What an inventory item is, for lists that show many items at once (the inventory tab of the character
 * sheet, the quick HUD inventory): the item's kinds by its function tags, the glyph composed from them (shown
 * instead of the item picture — a small picture says little, the preview shows the big one), and the
 * kind / name filter over a tree of rows.
 *
 * Pure: no Foundry globals. `applyInventoryRowVisibility` touches only the element it is given.
 */

/** The «all kinds» filter value. */
export const ALL_KINDS = 'all';

/**
 * Kinds a list filters by, in strip order; the glyph takes the first kind of an item as its main icon.
 * An item with none of the first four is `other`.
 */
export const INVENTORY_KINDS = Object.freeze(['weapon', 'armor', 'ammo', 'container', 'other']);

/** Function tags that add a badge to the glyph but are not filter kinds. */
export const GLYPH_FUNCTIONS = Object.freeze(['actions', 'modifiers']);

/** Icons of kinds and functions (the same as the item sheet tabs, a gun for weapons). */
export const KIND_ICONS = Object.freeze({
  [ALL_KINDS]: 'fa-solid fa-layer-group',
  weapon: 'fa-solid fa-gun',
  armor: 'fa-solid fa-shield-halved',
  ammo: 'fa-solid fa-bullseye',
  container: 'fa-solid fa-box-open',
  other: 'fa-solid fa-cube',
  actions: 'fa-solid fa-bolt',
  modifiers: 'fa-solid fa-dumbbell',
});

/** i18n keys of kinds and functions. */
export const KIND_LABEL_KEYS = Object.freeze({
  [ALL_KINDS]: 'SPACEHOLDER.Inventory.Kinds.All',
  weapon: 'SPACEHOLDER.Inventory.Kinds.Weapon',
  armor: 'SPACEHOLDER.Inventory.Kinds.Armor',
  ammo: 'SPACEHOLDER.Inventory.Kinds.Ammo',
  container: 'SPACEHOLDER.Inventory.Kinds.Container',
  other: 'SPACEHOLDER.Inventory.Kinds.Other',
  actions: 'SPACEHOLDER.Inventory.Kinds.Actions',
  modifiers: 'SPACEHOLDER.Inventory.Kinds.Modifiers',
});

/** Badges of a glyph beyond its main icon. */
export const GLYPH_BADGE_LIMIT = 2;

/** Row heights of the sheet inventory list. */
export const INVENTORY_DENSITIES = Object.freeze(['compact', 'normal']);

/** Client setting with the row height of the sheet inventory (picked on the tab itself, not in the settings). */
export const INVENTORY_DENSITY_SETTING = 'inventoryRowDensity';

/** Register the inventory list settings (on `init`). */
export function registerInventoryListSettings() {
  globalThis.game.settings.register('spaceholder', INVENTORY_DENSITY_SETTING, {
    scope: 'client',
    config: false,
    type: String,
    default: INVENTORY_DENSITIES[0],
  });
}

/** @returns {string} the row height picked on this client */
export function getInventoryDensity() {
  try {
    const value = globalThis.game.settings.get('spaceholder', INVENTORY_DENSITY_SETTING);
    return INVENTORY_DENSITIES.includes(value) ? value : INVENTORY_DENSITIES[0];
  } catch (_) {
    return INVENTORY_DENSITIES[0];
  }
}

/**
 * @param {string} density
 * @returns {Promise<unknown>}
 */
export function setInventoryDensity(density) {
  const value = INVENTORY_DENSITIES.includes(density) ? density : INVENTORY_DENSITIES[0];
  return globalThis.game.settings.set('spaceholder', INVENTORY_DENSITY_SETTING, value);
}

/** @returns {Record<string, unknown>} */
function tagsOf(itemLike) {
  const tags = itemLike?.system?.itemTags;
  return tags && typeof tags === 'object' ? tags : {};
}

/**
 * @param {{ system?: { itemTags?: object } }|null|undefined} itemLike Item document or nested-storage snapshot
 * @returns {string[]} kinds of the item in `INVENTORY_KINDS` order; `['other']` when it has none
 */
export function itemKinds(itemLike) {
  const t = tagsOf(itemLike);
  const kinds = [];
  if (t.isWeapon || t.isMelee || t.isRanged || t.isThrown) kinds.push('weapon');
  if (t.isArmor) kinds.push('armor');
  if (t.isAmmo) kinds.push('ammo');
  if (t.isContainer) kinds.push('container');
  return kinds.length ? kinds : ['other'];
}

/**
 * Everything the item does: its kinds (without `other`), then the function tags.
 * @param {{ system?: { itemTags?: object } }|null|undefined} itemLike
 * @returns {string[]}
 */
export function itemFunctions(itemLike) {
  const t = tagsOf(itemLike);
  const functions = itemKinds(itemLike).filter((k) => k !== 'other');
  if (t.isActions) functions.push('actions');
  if (t.isModifiers) functions.push('modifiers');
  return functions;
}

/**
 * The glyph of an item: the icon of its first function (a plain item gets a cube) and badges of the next ones.
 * @param {{ system?: { itemTags?: object } }|null|undefined} itemLike
 * @param {(key: string) => string} [t] localize; the title stays empty without it
 * @returns {{ kind: string, icon: string, badges: Array<{ id: string, icon: string }>, title: string }}
 */
export function buildItemGlyph(itemLike, t = null) {
  const functions = itemFunctions(itemLike);
  const kind = functions[0] ?? 'other';
  const named = functions.length ? functions : ['other'];
  return {
    kind,
    icon: KIND_ICONS[kind],
    badges: functions.slice(1, 1 + GLYPH_BADGE_LIMIT).map((id) => ({ id, icon: KIND_ICONS[id] })),
    title: t ? named.map((id) => t(KIND_LABEL_KEYS[id])).join(' · ') : '',
  };
}

/**
 * @param {unknown} text
 * @returns {string} lower-cased, trimmed, «ё» read as «е»
 */
export function normalizeSearch(text) {
  return String(text ?? '').trim().toLocaleLowerCase().replace(/ё/g, 'е');
}

/**
 * @param {{ kind?: string, query?: string }} [filter]
 * @returns {boolean}
 */
export function isInventoryFilterActive({ kind = ALL_KINDS, query = '' } = {}) {
  return (!!kind && kind !== ALL_KINDS) || !!normalizeSearch(query);
}

/**
 * @param {{ kinds?: string[], name?: string }} row
 * @param {{ kind?: string, query?: string }} [filter]
 * @returns {boolean}
 */
export function rowMatchesInventoryFilter(row, { kind = ALL_KINDS, query = '' } = {}) {
  if (kind && kind !== ALL_KINDS && !(row?.kinds ?? []).includes(kind)) return false;
  const q = normalizeSearch(query);
  return !q || normalizeSearch(row?.name).includes(q);
}

/**
 * Which rows of a tree list to show. Rows come parents first; `parentKey` is the key of the row it is nested in
 * (empty at the root).
 * - Without a filter a row is hidden when any of its ancestors is collapsed.
 * - With a filter (kind or text) matching rows show wherever they are, their ancestors show as context, the
 *   rest is hidden; collapsing is ignored, so nothing found stays behind a closed container.
 * @param {Array<{ key: string, parentKey?: string, kinds?: string[], name?: string }>} rows
 * @param {{ kind?: string, query?: string, collapsedKeys?: Iterable<string> }} [options]
 * @returns {Map<string, 'shown'|'context'|'hidden'>}
 */
export function inventoryRowVisibility(rows, { kind = ALL_KINDS, query = '', collapsedKeys = [] } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const out = new Map();

  if (!isInventoryFilterActive({ kind, query })) {
    const collapsed = new Set(collapsedKeys);
    // A row hides its children when it is collapsed or hidden itself.
    const hidesChildren = new Map();
    for (const row of list) {
      const parentKey = String(row.parentKey ?? '');
      const hidden = !!parentKey && !!hidesChildren.get(parentKey);
      out.set(row.key, hidden ? 'hidden' : 'shown');
      hidesChildren.set(row.key, hidden || collapsed.has(row.key));
    }
    return out;
  }

  const byKey = new Map(list.map((row) => [row.key, row]));
  for (const row of list) out.set(row.key, 'hidden');
  for (const row of list) {
    if (!rowMatchesInventoryFilter(row, { kind, query })) continue;
    out.set(row.key, 'shown');
    let parent = byKey.get(String(row.parentKey ?? ''));
    while (parent && out.get(parent.key) === 'hidden') {
      out.set(parent.key, 'context');
      parent = byKey.get(String(parent.parentKey ?? ''));
    }
  }
  return out;
}

/**
 * @param {Array<{ kinds?: string[] }>} rows
 * @returns {Record<string, number>} rows per kind, `all` = every row
 */
export function countInventoryKinds(rows) {
  const counts = Object.fromEntries([ALL_KINDS, ...INVENTORY_KINDS].map((k) => [k, 0]));
  for (const row of rows ?? []) {
    counts[ALL_KINDS] += 1;
    for (const kind of row?.kinds ?? []) {
      if (Object.hasOwn(counts, kind)) counts[kind] += 1;
    }
  }
  return counts;
}

/**
 * Buttons of the kind filter strip. A kind no row has is empty (shown dim, cannot be picked) unless it is the
 * active one.
 * @param {Array<{ kinds?: string[] }>} rows
 * @param {string} activeKind
 * @param {(key: string) => string} [t] localize
 * @returns {Array<{ id: string, icon: string, label: string, count: number, active: boolean, empty: boolean }>}
 */
export function buildKindFilterStrip(rows, activeKind = ALL_KINDS, t = (key) => key) {
  const counts = countInventoryKinds(rows);
  const active = [ALL_KINDS, ...INVENTORY_KINDS].includes(activeKind) ? activeKind : ALL_KINDS;
  return [ALL_KINDS, ...INVENTORY_KINDS].map((id) => ({
    id,
    icon: KIND_ICONS[id],
    label: `${t(KIND_LABEL_KEYS[id])} (${counts[id]})`,
    count: counts[id],
    active: id === active,
    empty: id !== active && id !== ALL_KINDS && counts[id] === 0,
  }));
}

/**
 * @param {unknown} kind
 * @returns {string} a known kind or `all`
 */
export function normalizeInventoryKind(kind) {
  const id = String(kind ?? '').trim();
  return INVENTORY_KINDS.includes(id) ? id : ALL_KINDS;
}

/**
 * Mark the picked kind on a rendered strip (`sh-inventory-kind-strip.hbs`) without a re-render: the same rules
 * as `buildKindFilterStrip`, the counts are read from `data-count`.
 * @param {HTMLElement} stripEl
 * @param {string} activeKind
 */
export function syncKindFilterStrip(stripEl, activeKind) {
  if (!stripEl?.querySelectorAll) return;
  for (const btn of stripEl.querySelectorAll('[data-kind]')) {
    const id = String(btn.dataset.kind ?? '');
    const active = id === activeKind;
    const empty = !active && id !== ALL_KINDS && Number(btn.dataset.count) === 0;
    btn.classList.toggle('is-active', active);
    btn.classList.toggle('is-empty', empty);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.disabled = empty;
  }
}

/**
 * Show / hide the rendered rows of a list after the filter changed, without a re-render. Rows are the elements
 * with `data-inventory-row`, carrying `data-row-key`, `data-parent-key`, `data-kinds` (space separated) and
 * `data-name`. A context row gets `is-context`; an element with `data-inventory-no-match` shows when rows exist
 * and none is left.
 * @param {HTMLElement} listEl
 * @param {{ kind?: string, query?: string, collapsedKeys?: Iterable<string> }} options
 */
export function applyInventoryRowVisibility(listEl, options) {
  if (!listEl?.querySelectorAll) return;
  const nodes = Array.from(listEl.querySelectorAll('[data-inventory-row]'));
  const rows = nodes.map((node) => ({
    key: String(node.dataset.rowKey ?? ''),
    parentKey: String(node.dataset.parentKey ?? ''),
    kinds: String(node.dataset.kinds ?? '').split(/\s+/).filter(Boolean),
    name: String(node.dataset.name ?? ''),
  }));
  const visibility = inventoryRowVisibility(rows, options);
  let shown = 0;
  nodes.forEach((node, i) => {
    const state = visibility.get(rows[i].key) ?? 'shown';
    node.hidden = state === 'hidden';
    node.classList.toggle('is-context', state === 'context');
    if (state === 'shown') shown += 1;
  });
  const noMatch = listEl.querySelector('[data-inventory-no-match]');
  if (noMatch) noMatch.hidden = !(nodes.length > 0 && shown === 0);
}
