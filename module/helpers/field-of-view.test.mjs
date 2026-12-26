/**
 * Node test: node module/helpers/field-of-view.test.mjs
 */
import { isInView, viewAngleOf } from './field-of-view.mjs';
import { computeHitResistance } from './shot-confidence.mjs';

let failed = 0;
function assert(name, ok, details) {
  console.log(`${ok ? 'ok' : 'FAIL'} - ${name}`);
  if (!ok) {
    failed += 1;
    if (details !== undefined) console.log(details);
  }
}

const table = [50, 100, 150, 200].map((per) => Math.round(viewAngleOf(180, per)));
assert('a man by Perception', table.join() === '127,180,220,255', table);
assert('at most the whole circle; without numbers a man', viewAngleOf(360, 200) === 360 && viewAngleOf(undefined, undefined) === 180);
assert('no Perception: sees nothing around', viewAngleOf(180, 0) === 0);

const sees = (angle, x, y, facingDeg = 0) => isInView({ eye: { x: 0, y: 0 }, facingDeg, angle, point: { x, y } });
assert('half around: ahead, on the edge, behind', sees(180, 5, 1) && sees(180, 0, 5) && sees(180, 0, -5) && !sees(180, -1, 5));
assert('the pointer turns the view', sees(180, -5, 0, 180) && sees(180, -5, 1, -180) && !sees(180, 5, 0, 180) && sees(90, 0, 5, 90));
assert('all around: sees behind', sees(360, -5, 0) && sees(360, -5, 0.001));

const value = (states, seen) => computeHitResistance({ states, seen }).value;
assert('readiness counts only against a shooter who is seen', value(['combatReady'], true) === 1 && value(['combatReady'], false) === 0);
assert('without a shooter it counts', value(['combatReady']) === 1);
assert('a run, a dodge and a cover do not care', value(['combatReady', 'moving'], false) === 2 && value(['dodging', 'cover'], false) === 6);

if (failed) process.exit(1);
console.log('\nAll field of view tests passed');
