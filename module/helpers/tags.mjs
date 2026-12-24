/**
 * Tags of a document: the answer to «is it an X?» for effects and rules. An item is a pistol because «pistol» is among
 * its tags, whatever its functions (`system.itemFunctions`) let it do.
 *
 * Tags come by themselves: from the functions of an item, the skill branch of its weapon, calibres and materials of
 * its armour; from the anatomy and the statuses of an actor. On top of them the flag {@link TAGS_FLAG} keeps what
 * people changed: `own` — tags added by hand, `off` — tags switched off.
 *
 * Names are looked up through `game` when there is one, so the rules run in Node (`node module/helpers/tags.test.mjs`).
 * See `docs/code/reference/TAGS.md`.
 */

import { ACTION_TAGS } from './action-tags.mjs';
import { getSkillPath } from './skills/skills-tree.mjs';
import { parseCompatTokens } from './weapon/weapon-model.mjs';

const FLAG_SCOPE = 'spaceholder';

/** Flag of a document: `{ own: string[], off: string[] }`. */
export const TAGS_FLAG = 'tags';

/** Function flag of an item → its tag. */
const FUNCTION_TAGS = Object.freeze({ isWeapon: 'weapon', isArmor: 'armor', isAmmo: 'ammo', isContainer: 'container' });

/** Tags that carry a value after the prefix. */
const PREFIX = Object.freeze({ CALIBER: 'caliber:', MATERIAL: 'material:', ANATOMY: 'anatomy:', STATUS: 'status:' });

/** The root of the weapon branches: it says nothing about a weapon and gives no tag. */
const SKILL_ROOT = 'combat';

const LANG = 'SPACEHOLDER.Tags.Names.';

/** Tags that have a name in the lang files: a tag typed by its name becomes this one, not a tag of its own. */
export const NAMED_TAGS = Object.freeze([
  'weapon', 'armor', 'ammo', 'container',
  'melee', 'ranged', 'blade', 'knife', 'sword', 'spear', 'thrown', 'dart', 'blunt', 'mace',
  'firearms', 'laser', 'plasma', 'heavy', 'pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'mg', 'rocket',
  ...Object.values(ACTION_TAGS),
]);

const localize = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;
const plain = (text) => String(text ?? '').trim().toLocaleLowerCase().replace(/ё/g, 'е');
/** «Кевлар» → «кевлар»; abbreviations stay. */
const lowerFirst = (text) => (/^\p{Lu}(?!\p{Lu})/u.test(text) ? text[0].toLocaleLowerCase() + text.slice(1) : text);
const unique = (list) => [...new Set(list.filter(Boolean))];

/**
 * Tags of a branch of the skill tree: its nodes from the class down («ranged», «firearms», «pistol»).
 * @param {string} skillId
 * @returns {string[]}
 */
export function tagsOfSkill(skillId) {
  return getSkillPath(skillId).map(({ id }) => id.split('.').pop()).filter((id) => id !== SKILL_ROOT);
}

/** @returns {string[]} tags an item has by itself */
function automaticItemTags(item) {
  const system = item?.system ?? {};
  const functions = system.itemFunctions ?? {};
  const tags = Object.entries(FUNCTION_TAGS).filter(([flag]) => functions[flag]).map(([, tag]) => tag);
  const calibers = [];
  if (functions.isWeapon) {
    tags.push(...tagsOfSkill(system.weapon?.skill));
    for (const line of system.weapon?.lines ?? []) {
      for (const block of line?.ammoBlocks ?? []) calibers.push(...parseCompatTokens(block?.caliber));
    }
  }
  if (functions.isAmmo) calibers.push(...parseCompatTokens(system.weapon?.ammo?.caliber));
  tags.push(...calibers.map((caliber) => PREFIX.CALIBER + caliber));
  if (functions.isArmor) {
    for (const part of system.coveredParts ?? []) {
      for (const layer of part?.layers ?? []) if (layer?.material) tags.push(PREFIX.MATERIAL + layer.material);
    }
  }
  return unique(tags);
}

/** @returns {string[]} tags an actor has by itself */
function automaticActorTags(actor) {
  const anatomy = actor?.system?.anatomy;
  const anatomyId = String(anatomy?.id || anatomy?.type || '').trim();
  return unique([anatomyId && PREFIX.ANATOMY + anatomyId, ...[...(actor?.statuses ?? [])].map((id) => PREFIX.STATUS + id)]);
}

/**
 * What was changed by hand.
 * @param {Actor|Item|null|undefined} doc
 * @returns {{ own: string[], off: string[] }}
 */
function changesOf(doc) {
  const raw = doc?.flags?.[FLAG_SCOPE]?.[TAGS_FLAG];
  const list = (value) => (Array.isArray(value) ? value.map(String) : []);
  return { own: list(raw?.own), off: list(raw?.off) };
}

/**
 * The name of a tag for people.
 * @param {string} id
 * @returns {string}
 */
export function tagLabel(id) {
  const value = id.slice(id.indexOf(':') + 1);
  if (id.startsWith(PREFIX.CALIBER)) return value;
  if (id.startsWith(PREFIX.MATERIAL)) {
    return lowerFirst(globalThis.game?.spaceholder?.materialsManager?.getMaterial?.(value)?.name || value);
  }
  if (id.startsWith(PREFIX.ANATOMY)) {
    return lowerFirst(globalThis.game?.spaceholder?.anatomyManager?.getAnatomyDisplayName?.(value) || value);
  }
  if (id.startsWith(PREFIX.STATUS)) return lowerFirst(localize(globalThis.CONFIG?.statusEffects?.[value]?.name ?? value));
  return NAMED_TAGS.includes(id) ? localize(LANG + id) : id;
}

/**
 * @typedef {object} DocumentTag
 * @property {string} id
 * @property {string} label
 * @property {boolean} own    added by hand
 * @property {boolean} active `false`: switched off
 */

/**
 * All the tags of a document, those switched off too.
 * @param {Actor|Item|null|undefined} doc
 * @returns {DocumentTag[]}
 */
export function listTags(doc) {
  const automatic = doc?.documentName === 'Actor' ? automaticActorTags(doc) : automaticItemTags(doc);
  const { own, off } = changesOf(doc);
  return unique([...automatic, ...own]).map((id) => ({
    id,
    label: tagLabel(id),
    own: !automatic.includes(id),
    active: !off.includes(id),
  }));
}

/**
 * Ids of the tags that count.
 * @param {Actor|Item|null|undefined} doc
 * @returns {string[]}
 */
export function tagsOf(doc) {
  return listTags(doc).filter(({ active }) => active).map(({ id }) => id);
}

/**
 * «Is it an X?»
 * @param {Actor|Item|null|undefined} doc
 * @param {string} id
 * @returns {boolean}
 */
export function hasTag(doc, id) {
  return tagsOf(doc).includes(id);
}

/**
 * The tag a text typed by a person stands for: a known one when the text is its name, else a new one.
 * @param {string} text
 * @returns {string} empty for an empty text
 */
export function tagFromText(text) {
  const typed = plain(text);
  return NAMED_TAGS.find((id) => id === String(text).trim() || plain(tagLabel(id)) === typed) ?? typed;
}

const writeChanges = (doc, changes) => doc.setFlag(FLAG_SCOPE, TAGS_FLAG, changes);

/**
 * Add a tag by hand; one switched off comes back on.
 * @param {Actor|Item} doc
 * @param {string} text
 * @returns {Promise<unknown>}
 */
export async function addTag(doc, text) {
  const id = tagFromText(text);
  if (!id) return null;
  const { own, off } = changesOf(doc);
  const present = listTags(doc).some((tag) => tag.id === id);
  return writeChanges(doc, { own: present ? own : [...own, id], off: off.filter((other) => other !== id) });
}

/**
 * A click on a tag: one added by hand is removed, an automatic one is switched off or back on.
 * @param {Actor|Item} doc
 * @param {string} id
 * @returns {Promise<unknown>}
 */
export async function toggleTag(doc, id) {
  const tag = listTags(doc).find((other) => other.id === id);
  if (!tag) return null;
  const { own, off } = changesOf(doc);
  const offLeft = off.filter((other) => other !== id);
  if (tag.own) return writeChanges(doc, { own: own.filter((other) => other !== id), off: offLeft });
  return writeChanges(doc, { own, off: tag.active ? [...off, id] : offLeft });
}

/**
 * Tags of an action: those of its item and its own.
 * @param {Item|null|undefined} item
 * @param {string[]} [own]
 * @returns {string[]}
 */
export function actionTags(item, own = []) {
  return unique([...(item ? tagsOf(item) : []), ...own]);
}
