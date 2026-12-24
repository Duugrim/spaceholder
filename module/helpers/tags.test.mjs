/** Tags of items, actors and actions: `node module/helpers/tags.test.mjs` */
import fs from 'node:fs';
import { ACTION_TAGS } from './action-tags.mjs';
import {
  NAMED_TAGS, actionTags, addTag, hasTag, listTags, tagFromText, tagLabel, tagsOf, tagsOfSkill, toggleTag,
} from './tags.mjs';
import { getPhysicalSkillTrees } from './skills/skills-tree.mjs';

let failed = 0;
const assert = (name, ok, got) => {
  if (!ok) { failed += 1; console.error(`FAIL ${name}`, got ?? ''); } else console.log(`ok ${name}`);
};
const ru = JSON.parse(fs.readFileSync(new URL('../../lang/ru.json', import.meta.url), 'utf8'));
const en = JSON.parse(fs.readFileSync(new URL('../../lang/en.json', import.meta.url), 'utf8'));
const lookup = (lang, key) => key.split('.').reduce((o, k) => o?.[k], lang) ?? key;
globalThis.game = { i18n: { localize: (key) => lookup(ru, key) } };
globalThis.CONFIG = { statusEffects: { cover: { name: 'SPACEHOLDER.Effect.Statuses.cover' } } };

const doc = (documentName, system, extra = {}) => ({
  documentName, system, flags: {}, ...extra,
  async setFlag(scope, key, value) { (this.flags[scope] ??= {})[key] = value; },
});
const glock = () => doc('Item', {
  itemFunctions: { isWeapon: true },
  weapon: { skill: 'combat.ranged.firearms.pistol', lines: [{ ammoBlocks: [{ caliber: '9mm, .45' }] }] },
});

assert('a branch gives its tags without the root', tagsOfSkill('combat.ranged.firearms.pistol').join() === 'ranged,firearms,pistol');
assert('no branch, no tags', tagsOfSkill('').length === 0);
assert('weapon', tagsOf(glock()).join() === 'weapon,ranged,firearms,pistol,caliber:9mm,caliber:.45', tagsOf(glock()));
assert('names', listTags(glock()).slice(0, 4).map((t) => t.label).join() === 'оружие,дальнобойное,огнестрельное,пистолет');
assert('ammo has its calibre', tagsOf(doc('Item', { itemFunctions: { isAmmo: true }, weapon: { ammo: { caliber: '9mm' } } })).join() === 'ammo,caliber:9mm');
const vest = doc('Item', { itemFunctions: { isArmor: true }, coveredParts: [{ layers: [{ material: 'kevlar' }] }, { layers: [{ material: 'kevlar' }, { material: 'steel' }] }] });
assert('armour has each material once', tagsOf(vest).join() === 'armor,material:kevlar,material:steel', tagsOf(vest));
const soldier = doc('Actor', { anatomy: { id: 'humanoid' } }, { statuses: new Set(['cover']) });
assert('actor: anatomy and statuses', tagsOf(soldier).join() === 'anatomy:humanoid,status:cover');
assert('a status is named by its status', listTags(soldier)[1].label === 'в укрытии', listTags(soldier));

const gun = glock();
await toggleTag(gun, 'pistol');
assert('switched off: not a pistol', !hasTag(gun, 'pistol') && listTags(gun).some((t) => t.id === 'pistol' && !t.active));
await addTag(gun, 'Пистолет');
assert('typed by its name: back on, not doubled', hasTag(gun, 'pistol') && listTags(gun).filter((t) => t.id === 'pistol').length === 1 && !gun.flags.spaceholder.tags.own.length);
await addTag(gun, ' Трофей ');
assert('own tag', hasTag(gun, 'трофей') && listTags(gun).at(-1).own);
await toggleTag(gun, 'трофей');
assert('a click removes an own tag', !listTags(gun).some((t) => t.id === 'трофей'));
assert('empty text adds nothing', (await addTag(gun, '  ')) === null);
const rock = doc('Item', {});
await addTag(rock, 'пистолет');
assert('a known name typed by hand is the known tag', hasTag(rock, 'pistol') && tagFromText('пистолет') === 'pistol');

assert('an action has the tags of its item and its own', actionTags(gun, [ACTION_TAGS.ATTACK]).join().startsWith('weapon,') && actionTags(gun, [ACTION_TAGS.ATTACK]).at(-1) === 'attack');
assert('an action without an item', actionTags(null, ['reload']).join() === 'reload');

const ids = new Set();
const walk = (node) => { tagsOfSkill(node.id).forEach((id) => ids.add(id)); node.children?.forEach(walk); };
walk(getPhysicalSkillTrees()[0]);
assert('every weapon branch is a named tag', [...ids].every((id) => NAMED_TAGS.includes(id)), [...ids].filter((id) => !NAMED_TAGS.includes(id)));
for (const [name, lang] of Object.entries({ ru, en })) {
  const missing = NAMED_TAGS.filter((id) => typeof lang.SPACEHOLDER.Tags.Names[id] !== 'string');
  assert(`${name}: every tag has a name`, !missing.length, missing);
  assert(`${name}: names differ`, new Set(NAMED_TAGS.map((id) => lang.SPACEHOLDER.Tags.Names[id])).size === NAMED_TAGS.length);
}
assert('an unknown tag is its own name', tagLabel('трофей') === 'трофей');
if (failed) process.exit(1);
