/**
 * Tests for the steps of aiming. Plain Node:
 *   node module/helpers/aim-steps.test.mjs
 */

import { AIM_FLAG, PURPLE_DEG_PER_STEP, aimOf, aimStepsOf, aimSway, aimedPartOn, narrowArcs, recoilRing, recoilSway, spendRecoil, unheldRecoil } from './aim-steps.mjs';
import { judgePush } from './stability.mjs';
import { resolveAimingArcZones } from './aiming-arc-zones.mjs';

let failed = 0;
function assert(label, cond, detail) {
  if (!cond) failed += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond || detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}

const shooter = (aim) => ({
  effects: [
    { statuses: new Set(['moving']) },
    { statuses: new Set(['aiming']), getFlag: (_scope, key) => (key === AIM_FLAG ? aim : undefined) },
  ],
  system: { aimingArc: { purpleZoneDeg: 0, totalArcDeg: 75, zoneWeights: [5, 15, 25, 30], deadZoneDeg: 0 } },
});
const near = (a, b) => Math.abs(a - b) < 1e-9;

assert('nobody aims by default', aimOf({ effects: [] }) === null && aimOf(null) === null && aimStepsOf(null) === 0);
assert('the status without steps is no aim', aimOf(shooter(undefined)) === null);
assert('steps are read from the effect', aimStepsOf(shooter({ steps: 2 })) === 2);

const arcs = { totalArcDeg: 80, purpleZoneDeg: 1, weights: [1] };
assert('no steps, the same arcs', narrowArcs(arcs, 0) === arcs);
assert('every step halves the arc', [1, 2, 3].map((n) => narrowArcs(arcs, n).totalArcDeg).join() === '40,20,10');
assert('the purple zone is not cut, it grows', narrowArcs(arcs, 3).purpleZoneDeg === 1 + 3 * PURPLE_DEG_PER_STEP);

const usual = resolveAimingArcZones(shooter(undefined));
assert('usual zones', usual.zones.join() === '0,5,15,25,30' && usual.allowedPerSideDeg === 75, usual);
const aimed = resolveAimingArcZones(shooter({ steps: 1 }));
assert('zones after a step', aimed.zones.join() === '2,2.5,7.5,12.5,15' && aimed.allowedPerSideDeg === 39.5, aimed);

assert('the aim sways less and slower', near(aimSway(2).radius, 0.7225) && near(aimSway(2).time, 1.3225) && aimSway(0).radius === 1);

const recoil = (value) => ({ enabled: true, value });
assert('recoil: all of it when nothing is held', near(unheldRecoil(recoil(4), { skill: -5 }), 4));
assert('recoil: a third when just held', Math.abs(unheldRecoil(recoil(2)) / 2 - 0.326) < 1e-3);
assert('recoil: skill, strength and stability hold more', [{ skill: 5 }, { str: 400 }, { stability: 2 }]
  .every((shooter) => unheldRecoil(recoil(4), shooter) < unheldRecoil(recoil(4)) * 0.6));
assert('recoil: a master hardly has any, but never none', unheldRecoil(recoil(4), { skill: 10 }) < 0.2
  && unheldRecoil(recoil(4), { skill: 10, str: 400, stability: 3 }) > 0);
assert('recoil: switched off or absent', unheldRecoil({ enabled: false, value: 9 }) === 0 && unheldRecoil(null) === 0 && unheldRecoil(recoil(0)) === 0);
assert('recoil: takes whole steps, the rest is kept for the next shot', JSON.stringify(spendRecoil(1.5, 3)) === '{"stepsLost":1,"wear":0.5,"recoil":0}'
  && JSON.stringify(spendRecoil(0.5, 2, 0.5)) === '{"stepsLost":1,"wear":0,"recoil":0}');
assert('recoil: past the steps gathers by half', JSON.stringify(spendRecoil(5, 1)) === '{"stepsLost":1,"wear":0,"recoil":2}' && spendRecoil(5, 0).recoil === 2.5);
assert('ring: nothing gathered', recoilRing(0, 2, 6) === null);
assert('ring: gathered and the next shot', JSON.stringify(recoilRing(3, 1.5, 6)) === '{"filled":0.5,"next":0.25,"last":false}');
assert('ring: the next shot closes it', JSON.stringify(recoilRing(4.5, 3, 6)) === '{"filled":0.75,"next":0.25,"last":true}');
assert('ring: thrown by the very first shot', recoilRing(0, 7, 6).last === true && recoilRing(0, 7, 6).next === 1);
assert('recoil: wider and as many times faster', recoilSway(4).radius === 2 && recoilSway(4).time === 0.5 && recoilSway(0).radius === 1);
{
  /** The shot that puts the shooter off balance; 0: never. */
  const lostAt = (value, skill, stability = 1) => {
    let sum = 0;
    for (let shot = 1; shot <= 100; shot += 1) {
      sum += spendRecoil(unheldRecoil(recoil(value), { skill, stability }), 0).recoil;
      if (judgePush(sum, stability)) return shot;
    }
    return 0;
  };
  const table = [[4, 1], [7, 1], [14, 1], [14, 2]].map(([value, stability]) => [0, 5, 10].map((skill) => lostAt(value, skill, stability)).join());
  assert('recoil: the table of the card', table.join(' ') === '5,17,81 3,4,9 1,2,2 3,4,9', table);
}

const aim = { steps: 2, targetUuid: 'T1', part: 'head#1', partName: 'Голова' };
assert('the part counts on its token only', aimedPartOn(aim, 'T1').slot === 'head#1' && aimedPartOn(aim, 'T2') === null);
assert('the part gets heavier with steps', aimedPartOn(aim, 'T1').weight > aimedPartOn({ ...aim, steps: 1 }, 'T1').weight);
const eye = { ...aim, organ: 'eyes', organName: 'Глаза' };
assert('an organ inside the part', aimedPartOn(eye, 'T1').organ.id === 'eyes' && aimedPartOn(eye, 'T1').name === 'Голова: Глаза' && aimedPartOn(aim, 'T1').organ === null);
assert('the organ gets likelier with steps', aimedPartOn(eye, 'T1').organ.weight > aimedPartOn({ ...eye, steps: 1 }, 'T1').organ.weight);
assert('one who waits has no part', aimedPartOn({ steps: 1, targetUuid: '', part: '' }, '') === null && aimedPartOn(null, 'T1') === null);

if (failed) process.exit(1);
console.log('\nall passed');
