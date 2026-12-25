/**
 * Tests for the context of the «Skills» tab. Plain Node:
 *   node module/helpers/skills/skills-view.test.mjs
 */

import { buildSkillsSheetContext } from './skills-view.mjs';

let failed = 0;
function assert(label, cond, detail) {
  if (!cond) failed += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond || detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}

const RIFLE = 'combat.ranged.firearms.rifle';
const gun = (name, held = false, difficulty = 0, skill = RIFLE) => ({ name, system: { held, weapon: { skill, ergonomics: { difficulty } } } });
const actor = ({ levels = {}, extras = [], items = [] } = {}) => ({
  type: 'character',
  items,
  system: { skills: { levels, extras }, abilities: { str: { value: 100 }, cor: { value: 100 } }, derivedStats: { stability: 1 } },
});
const levels = { combat: 6, 'combat.ranged': 5, 'combat.ranged.firearms': 5, [RIFLE]: 4, lockpicking: 2 };
const extras = [
  { id: 'm16', parentId: RIFLE, category: 'physical', name: 'M16', level: 3 },
  { id: 'lore', parentId: null, category: 'knowledge', name: 'История', level: 7 },
];
const flat = (nodes) => nodes.flatMap((node) => [node, ...flat(node.children)]);
const list = (view) => flat(view.groups.flatMap((group) => group.nodes));
const row = (view, id) => list(view).find((node) => node.id === id);
const a = actor({ levels, extras, items: [gun('АК', true, 6), gun('АК'), gun('M16A2')] });

// --- the list --------------------------------------------------------------------------------------
const view = buildSkillsSheetContext(a);
assert('opens with the skill of the weapon in hands', view.inspect.id === RIFLE && row(view, RIFLE).selected && row(view, RIFLE).inHands === 'АК');
assert('the way to it is open and marked', ['combat', 'combat.ranged', 'combat.ranged.firearms', RIFLE].every((id) => row(view, id).onPath)
  && !row(view, 'combat.melee').onPath);
assert('other deep branches are folded', row(view, 'combat.ranged.laser').collapsed && row(view, 'combat.ranged.laser').hasChildren
  && !row(view, 'combat.ranged.laser').children.length);
assert('a branch folded by hand stays folded', !row(buildSkillsSheetContext(a, { fold: { 'combat.ranged': true } }), RIFLE));
assert('single weapons are not in the list', !row(view, 'm16'));
assert('knowledge is', row(view, 'lore').level === 7);
assert('without a weapon it opens with the root', buildSkillsSheetContext(actor()).inspect.id === 'combat');
assert('a skill that is gone does not break it', buildSkillsSheetContext(a, { selected: 'nothing' }).inspect.id === RIFLE);
assert('filter: one category', buildSkillsSheetContext(a, { category: 'knowledge' }).groups.map((g) => g.id).join() === 'knowledge');
assert('filter: learned', list(buildSkillsSheetContext(a, { learned: true })).map((n) => n.id).join()
  === `combat,combat.ranged,combat.ranged.firearms,${RIFLE},lockpicking,lore`);

// --- the inspection --------------------------------------------------------------------------------
const { inspect } = view;
assert('the chain adds up to the total', inspect.chain.length === 4
  && Math.abs(inspect.chain.reduce((sum, step) => sum + Number(step.gives.replace(',', '.')), 0) - Number(inspect.total.replace(',', '.'))) < 0.25, inspect);
assert('the level goes up to the parent', inspect.control.level === 4 && inspect.control.canRaise && inspect.control.pips.filter((p) => p.blocked).length === 5);
const capped = buildSkillsSheetContext(a, { selected: 'combat.ranged.firearms' }).inspect;
assert('at the parent: no higher, and why', !capped.control.canRaise && capped.control.raiseHint !== '' && capped.weapons === null);
const lore = buildSkillsSheetContext(a, { selected: 'lore' }).inspect;
assert('knowledge: a name, a level, no chain', lore.record && lore.name === 'История' && !lore.chain.length && lore.control.canRaise);

// --- single weapons --------------------------------------------------------------------------------
const { rows, unknown } = inspect.weapons;
assert('weapons: known and carried, the one in hands first, no doubles', rows.map((r) => r.label).join() === 'АК,M16' && rows[0].inHands, rows);
assert('weapons: a carried one without a record waits for its first level', rows[0].id === '' && rows[0].control.level === 0 && rows[1].id === 'm16');
assert('weapons: difficulty counts', rows[0].total !== unknown.total);
const shots = buildSkillsSheetContext(a, { shotOf: () => ({ ap: 30, recoil: 4 }) }).inspect.weapons;
assert('weapons: the shot is of a weapon at hand', shots.rows.every((r) => r.shot) && !shots.unknown.shot);
const knife = 'combat.melee.blade.knife';
const blades = buildSkillsSheetContext(actor({ levels, items: [gun('Нож', true, 0, knife)] })).inspect.weapons;
assert('weapons: blades have no recoil', !blades.ranged && blades.rows[0].held === '');

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
