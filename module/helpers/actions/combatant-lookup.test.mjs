import assert from 'node:assert/strict';
import { findCombatant } from './combatant-lookup.mjs';

const combat = { combatants: { contents: [
  { id: 'c1', tokenId: 't1', actorId: 'bandit' },
  { id: 'c2', tokenId: 't2', actorId: 'bandit' },
  { id: 'c3', tokenId: 't3', actorId: 'hero' },
] } };
const unlinked = (tokenId) => ({ id: 'bandit', isToken: true, token: { id: tokenId } });

// Tokens of one actor are told apart, with and without the token document
assert.equal(findCombatant(combat, unlinked('t2')).id, 'c2');
assert.equal(findCombatant(combat, unlinked('t2'), { id: 't2' }).id, 'c2');
// A third token of the same actor that is not in the fight is nobody's combatant
assert.equal(findCombatant(combat, unlinked('t9')), null);
assert.equal(findCombatant(combat, unlinked('t9'), { id: 't9' }), null);
// A linked actor is found by its id, also through another of its tokens
assert.equal(findCombatant(combat, { id: 'hero', isToken: false }).id, 'c3');
assert.equal(findCombatant(combat, { id: 'hero', isToken: false }, { id: 't8' }).id, 'c3');
assert.equal(findCombatant(combat, { id: 'other', isToken: false }), null);
assert.equal(findCombatant(null, unlinked('t1')), null);

console.log('combatant-lookup tests passed');
