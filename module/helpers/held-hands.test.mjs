/**
 * Node test: node module/helpers/held-hands.test.mjs
 */
import { lackOfHands } from './held-hands.mjs';

let failed = 0;
function assert(name, ok, details) {
  console.log(`${ok ? 'ok' : 'FAIL'} - ${name}`);
  if (!ok) {
    failed += 1;
    if (details !== undefined) console.log(details);
  }
}

const hand = (extra = {}) => ({ tags: ['extremity', 'dexterous'], ...extra });
const actor = (hands, held, stowed = 0) => ({
  system: { health: { bodyParts: Object.fromEntries([{ tags: ['core'] }, ...hands].map((part, i) => [`p${i}`, part])) } },
  items: [...Array(held).fill({ system: { held: true } }), ...Array(stowed).fill({ system: { held: false } })],
});

assert('two things in two hands: fine', lackOfHands(actor([hand(), hand()], 2, 5)) === null);
assert('three things in two hands', lackOfHands(actor([hand(), hand()], 3))?.held === 3);
assert('a lost and a dead hand do not hold', lackOfHands(actor([hand({ lost: true }), hand({ disabled: true })], 1))?.hands === 0);
assert('one hand left, one thing: fine', lackOfHands(actor([hand({ lost: true }), hand()], 1)) === null);
assert('a body without hands is not teased', lackOfHands(actor([], 4)) === null);
assert('no anatomy, no actor', lackOfHands({ system: {}, items: [] }) === null && lackOfHands(null) === null);

if (failed) {
  console.log(`\n${failed} test(s) failed`);
  process.exit(1);
}
console.log('\nAll held hands tests passed');
