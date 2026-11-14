/**
 * Smoke tests for inventory kinds, item glyphs and the inventory filter. Plain Node, no Foundry globals needed:
 *   node module/helpers/inventory-kinds.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import { readFileSync } from 'node:fs';
import {
  ALL_KINDS,
  INVENTORY_KINDS,
  KIND_LABEL_KEYS,
  buildItemGlyph,
  buildKindFilterStrip,
  countInventoryKinds,
  inventoryRowVisibility,
  isInventoryFilterActive,
  itemFunctions,
  itemKinds,
  normalizeInventoryKind,
  rowMatchesInventoryFilter,
} from './inventory-kinds.mjs';

let failed = 0;

function assert(label, cond, detail) {
  if (cond) {
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

const item = (tags = {}, name = 'x') => ({ name, system: { itemTags: tags } });

// ---------------------------------------------------------------------------------------------
// Kinds and functions
// ---------------------------------------------------------------------------------------------

assert('a plain item is «other»', itemKinds(item()).join() === 'other');
assert('no system at all is «other»', itemKinds(null).join() === 'other');
assert('weapon', itemKinds(item({ isWeapon: true })).join() === 'weapon');
assert('legacy melee / ranged / thrown tags read as weapon',
  ['isMelee', 'isRanged', 'isThrown'].every((t) => itemKinds(item({ [t]: true })).join() === 'weapon'));
assert('a magazine is ammo and container, ammo first',
  itemKinds(item({ isAmmo: true, isContainer: true })).join() === 'ammo,container');
assert('kinds follow strip order whatever the tag order',
  itemKinds(item({ isContainer: true, isArmor: true, isWeapon: true })).join() === 'weapon,armor,container');
assert('actions / modifiers are not kinds (an item with only them is «other»)',
  itemKinds(item({ isActions: true, isModifiers: true })).join() === 'other');
assert('functions = kinds without «other» + actions + modifiers',
  itemFunctions(item({ isArmor: true, isModifiers: true, isActions: true })).join() === 'armor,actions,modifiers');
assert('a plain item has no functions', itemFunctions(item()).length === 0);

// ---------------------------------------------------------------------------------------------
// Glyph
// ---------------------------------------------------------------------------------------------

const t = (key) => `<${key.split('.').pop()}>`;
const vest = buildItemGlyph(item({ isArmor: true, isContainer: true }), t);
assert('armor with pockets: shield main icon, box badge',
  vest.kind === 'armor' && vest.icon.includes('shield') && vest.badges.map((b) => b.id).join() === 'container', vest);
assert('glyph title names every function', vest.title === '<Armor> · <Container>', vest.title);
const plain = buildItemGlyph(item(), t);
assert('a plain item gets a cube and no badges', plain.kind === 'other' && plain.icon.includes('cube') && plain.badges.length === 0);
assert('a plain item is titled «other»', plain.title === '<Other>', plain.title);
const medkit = buildItemGlyph(item({ isActions: true }), t);
assert('an item with only actions shows the actions icon', medkit.kind === 'actions' && medkit.icon.includes('bolt'), medkit);
const all = buildItemGlyph(item({ isWeapon: true, isAmmo: true, isContainer: true, isActions: true }), t);
assert('at most two badges', all.badges.length === 2 && all.badges.map((b) => b.id).join() === 'ammo,container', all.badges);
assert('the title still names all four', all.title.split(' · ').length === 4, all.title);
assert('without a localizer the title is empty', buildItemGlyph(item({ isWeapon: true })).title === '');

// ---------------------------------------------------------------------------------------------
// Filter
// ---------------------------------------------------------------------------------------------

assert('no kind and no text = filter off', !isInventoryFilterActive({ kind: ALL_KINDS, query: '  ' }));
assert('a kind turns it on', isInventoryFilterActive({ kind: 'ammo' }));
assert('text turns it on', isInventoryFilterActive({ query: 'ак' }));
const ak = { kinds: ['weapon'], name: 'АК-74М' };
assert('kind match', rowMatchesInventoryFilter(ak, { kind: 'weapon' }));
assert('kind miss', !rowMatchesInventoryFilter(ak, { kind: 'ammo' }));
assert('text is case-insensitive', rowMatchesInventoryFilter(ak, { query: 'ак-7' }));
assert('«ё» finds «е»', rowMatchesInventoryFilter({ kinds: ['other'], name: 'Седло' }, { query: 'сёдло' }));
assert('kind and text both must match', !rowMatchesInventoryFilter(ak, { kind: 'weapon', query: 'магазин' }));
assert('unknown kind falls back to all', normalizeInventoryKind('spell') === ALL_KINDS && normalizeInventoryKind('ammo') === 'ammo');

// Tree:   backpack ─┬─ pouch ─── bandage
//                   └─ ammo box
//         rifle ───── magazine
const rows = [
  { key: 'backpack', parentKey: '', kinds: ['container'], name: 'Рюкзак' },
  { key: 'pouch', parentKey: 'backpack', kinds: ['container'], name: 'Подсумок' },
  { key: 'bandage', parentKey: 'pouch', kinds: ['other'], name: 'Бинт' },
  { key: 'box', parentKey: 'backpack', kinds: ['ammo'], name: 'Патроны 5.45' },
  { key: 'rifle', parentKey: '', kinds: ['weapon'], name: 'АК-74' },
  { key: 'mag', parentKey: 'rifle', kinds: ['ammo', 'container'], name: 'Магазин АК' },
];
const states = (v) => rows.map((r) => `${r.key}:${v.get(r.key)}`).join(' ');

const open = inventoryRowVisibility(rows);
assert('no filter, nothing collapsed: all shown', [...open.values()].every((s) => s === 'shown'), states(open));
const folded = inventoryRowVisibility(rows, { collapsedKeys: ['backpack'] });
assert('a collapsed container hides its whole subtree, not itself',
  states(folded) === 'backpack:shown pouch:hidden bandage:hidden box:hidden rifle:shown mag:shown', states(folded));
const inner = inventoryRowVisibility(rows, { collapsedKeys: new Set(['pouch']) });
assert('a collapsed inner container hides only its children',
  states(inner) === 'backpack:shown pouch:shown bandage:hidden box:shown rifle:shown mag:shown', states(inner));

const ammo = inventoryRowVisibility(rows, { kind: 'ammo', collapsedKeys: ['backpack', 'rifle'] });
assert('kind filter: matches show through collapsed containers, parents are context',
  states(ammo) === 'backpack:context pouch:hidden bandage:hidden box:shown rifle:context mag:shown', states(ammo));
const deep = inventoryRowVisibility(rows, { query: 'бинт' });
assert('a deep match lifts every ancestor as context',
  states(deep) === 'backpack:context pouch:context bandage:shown box:hidden rifle:hidden mag:hidden', states(deep));
const both = inventoryRowVisibility(rows, { kind: 'container', query: 'рюк' });
assert('a matching parent stays shown, not context',
  states(both) === 'backpack:shown pouch:hidden bandage:hidden box:hidden rifle:hidden mag:hidden', states(both));
const none = inventoryRowVisibility(rows, { query: 'граната' });
assert('nothing found hides everything', [...none.values()].every((s) => s === 'hidden'));
assert('an orphan (parent not in the list) is still judged on its own',
  inventoryRowVisibility([{ key: 'a', parentKey: 'gone', kinds: ['ammo'], name: 'a' }], { kind: 'ammo' }).get('a') === 'shown');

// ---------------------------------------------------------------------------------------------
// Counts and the strip
// ---------------------------------------------------------------------------------------------

const counts = countInventoryKinds(rows);
assert('counts: every row in «all», a two-kind row counts twice',
  counts.all === 6 && counts.ammo === 2 && counts.container === 3 && counts.weapon === 1 && counts.armor === 0 && counts.other === 1, counts);
const strip = buildKindFilterStrip(rows, 'ammo', t);
assert('strip: all + every kind, in order', strip.map((b) => b.id).join() === [ALL_KINDS, ...INVENTORY_KINDS].join());
assert('strip: the active kind is marked', strip.filter((b) => b.active).map((b) => b.id).join() === 'ammo');
assert('strip: a kind nobody has is empty', strip.find((b) => b.id === 'armor').empty === true);
assert('strip: «all» is never empty', buildKindFilterStrip([], ALL_KINDS, t)[0].empty === false);
assert('strip: an empty kind that is active stays pickable',
  buildKindFilterStrip(rows, 'armor', t).find((b) => b.id === 'armor').empty === false);
assert('strip: label carries the count', strip.find((b) => b.id === 'container').label === '<Container> (3)');
assert('strip: an unknown active kind falls back to all', buildKindFilterStrip(rows, 'spell', t)[0].active === true);

// ---------------------------------------------------------------------------------------------
// Localization keys exist
// ---------------------------------------------------------------------------------------------

for (const lang of ['ru', 'en']) {
  const dict = JSON.parse(readFileSync(new URL(`../../lang/${lang}.json`, import.meta.url), 'utf8'));
  const missing = Object.values(KIND_LABEL_KEYS).filter((key) => {
    let node = dict;
    for (const part of key.split('.')) node = node?.[part];
    return typeof node !== 'string';
  });
  assert(`${lang}.json has every kind label`, missing.length === 0, missing);
}

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll inventory kind tests passed.');
