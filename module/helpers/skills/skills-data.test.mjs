/**
 * Tests for the skills of an actor. Plain Node:
 *   node module/helpers/skills/skills-data.test.mjs
 */

import { addSkillExtra, getSkillEffect, getSkillLevel, setSkillLevel } from './skills.mjs';

let failed = 0;
function assert(label, cond, detail) {
  if (!cond) failed += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond || detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}

/** An actor that keeps what is written to it. */
const actor = () => ({
  type: 'character',
  system: { skills: { levels: {}, extras: [] } },
  async update(data) {
    this.system.skills = { levels: data['system.skills.levels'], extras: data['system.skills.extras'] };
  },
});

const a = actor();
await setSkillLevel(a, 'combat', 6);
await setSkillLevel(a, 'combat.ranged', 9);
await setSkillLevel(a, 'combat.ranged.firearms', 5);
assert('a child is not above its parent', getSkillLevel(a, 'combat.ranged') === 6, a.system.skills);
assert('stored keys have no dots: Foundry takes them for paths', Object.keys(a.system.skills.levels).join() === 'combat,combat_ranged,combat_ranged_firearms');
assert('the effect counts the untrained end of the branch', getSkillEffect(a, 'combat.ranged.firearms.pistol') === (6 + 9 + 12.5) / 9);
await addSkillExtra(a, { parentId: 'combat.ranged.firearms', name: 'X', level: 5 });
await setSkillLevel(a, 'combat', 2);
assert('a lower root takes the branch down, records too', getSkillLevel(a, 'combat.ranged.firearms') === 2 && a.system.skills.extras[0].level === 2);
await setSkillLevel(a, 'physdev', 3);
await setSkillLevel(a, 'physdev.endurance', 3);
await setSkillLevel(a, 'lockpicking', 4);
assert('mixed skills the system knows have levels', getSkillLevel(a, 'lockpicking') === 4 && getSkillLevel(a, 'physdev.endurance') === 3);
const token = { ...actor(), _source: { system: { skills: { levels: { combat: 5, physdev: 0 } } } } };
await setSkillLevel(token, 'combat', 0);
assert('a level taken away is written as 0', JSON.stringify(token.system.skills.levels) === '{"combat":0,"physdev":0}' && getSkillLevel(token, 'combat') === 0, token.system.skills);

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll skills checks passed');
