/**
 * Tests for the skill with a weapon. Plain Node:
 *   node module/helpers/weapon/weapon-skill.test.mjs
 */

import { actorActionCost, modelSkillOf, skillCostFactor, skillSway, swayRadius, weaponSkillLevels, weaponSkillOf } from './weapon-skill.mjs';

let failed = 0;
function assert(label, cond, detail) {
  if (!cond) failed += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond || detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}
const near = (a, b, eps = 0.01) => Math.abs(a - b) < eps;

const PISTOL = 'combat.ranged.firearms.pistol';
const BRANCH = ['combat', 'combat.ranged', 'combat.ranged.firearms', PISTOL];
const shooter = (level, extras = [], cor = 100) => ({
  type: 'character',
  system: { skills: { levels: Object.fromEntries(BRANCH.map((id) => [id, level])), extras }, abilities: { cor: { value: cor } } },
});
const model = (name, level) => ({ id: name, parentId: PISTOL, category: 'physical', name, level });
const gun = (name = 'Глок', difficulty = 0, skill = PISTOL) => ({ name, system: { weapon: { skill, ergonomics: { difficulty } } } });

// --- the skill -------------------------------------------------------------------------------------
assert('untrained', weaponSkillOf(shooter(0), gun()) === 0);
assert('a master with his own model', near(weaponSkillOf(shooter(10, [model('Глок', 10)]), gun()), 10));
assert('a master with a model never held loses a tenth, not a third', near(weaponSkillOf(shooter(10), gun('1911')), 9));
assert('another model does not help', near(weaponSkillOf(shooter(10, [model('Глок', 10)]), gun('1911')), 9));
assert('a model is found by the start of a word', modelSkillOf(shooter(5, [model('глок', 3)]), gun('Старый Глок-17'))?.level === 3
  && modelSkillOf(shooter(5, [model('M16', 3)]), gun('M16A2'))?.level === 3);
assert('not by the middle of it', modelSkillOf(shooter(5, [model('ок', 3)]), gun()) === null);
assert('a record without a name fits nothing', modelSkillOf(shooter(5, [model('', 3)]), gun()) === null);
assert('the best of the records', modelSkillOf(shooter(5, [model('Глок', 1), model('Глок 17', 4)]), gun('Глок 17'))?.level === 4);
assert('not judged: loot, no branch, no weapon', weaponSkillOf({ type: 'loot' }, gun()) === null
  && weaponSkillOf(shooter(5), gun('x', 0, '')) === null && weaponSkillOf(shooter(5), null) === null
  && weaponSkillOf(null, gun()) === null);

const mixed = shooter(3, [model('Глок', 2)]);
mixed.system.skills.levels['combat.ranged.firearms'] = 7;
assert('levels: category, type and model apart', (({ category, type, model: own }) => [category, type, own].join())(weaponSkillLevels(mixed, gun())) === '7,3,2'
  && weaponSkillLevels(mixed, gun('1911')).model === 0);
assert('levels: not judged', weaponSkillLevels({ type: 'loot' }, gun()) === null);

// --- a weapon too hard -----------------------------------------------------------------------------
const four = shooter(4, [model('Глок', 4)]);
assert('what is missing is taken off once more', near(weaponSkillOf(four, gun('Глок', 5)), 3));
assert('and leads below zero', near(weaponSkillOf(shooter(0), gun('Глок', 3)), -3));
assert('an easy weapon gives nothing', near(weaponSkillOf(four, gun('Глок', 2)), 4));

// --- the price -------------------------------------------------------------------------------------
assert('price: twice, as is, half', [0, 5, 10].map(skillCostFactor).join() === '2,1,0.5');
assert('price: goes on below zero', near(skillCostFactor(-5), 4) && skillCostFactor(null) === 1);
assert('price: a step of aiming', [0, 5, 10].map((n) => actorActionCost(shooter(n, [model('Глок', n)]), 20, gun())).join() === '40,20,10');
assert('price: skill and COR multiply', actorActionCost(shooter(0, [], 300), 20, gun()) === 27);
assert('price: other actions know nothing of the skill', actorActionCost(shooter(0), 20) === 20);
assert('price: nothing becomes free, free stays free', actorActionCost(shooter(10), 1, gun()) === 1 && actorActionCost(shooter(0), 0, gun()) === 0);

// --- the sway --------------------------------------------------------------------------------------
const STEP = 0.85;
const cells = (skill, accuracy, steps) => swayRadius((skillSway(skill).radius * 100 / accuracy) * STEP ** steps);
assert('sway: the table of the card', [
  [0, 100, 0, 1.59], [5, 100, 0, 1], [10, 100, 0, 0.41], [10, 130, 0, 0.28], [10, 130, 3, 0.1], [10, 200, 0, 0.12], [10, 200, 3, 0], [10, 350, 0, 0],
].every(([skill, accuracy, steps, radius]) => near(cells(skill, accuracy, steps), radius, 0.011)));
assert('sway: slower with skill', near(skillSway(0).time, 0.7, 0.02) && skillSway(5).time === 1 && near(skillSway(10).time, 1.5, 0.06));
assert('sway: a weapon too hard', near(skillSway(-3).radius, 1.8) && skillSway(-3).time < skillSway(0).time);
assert('sway: not judged', skillSway(null).radius === 1 && skillSway(null).time === 1);

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll weapon-skill checks passed');
