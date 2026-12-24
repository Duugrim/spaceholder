/**
 * Tests for the steps of aiming. Plain Node:
 *   node module/helpers/aim-steps.test.mjs
 */

import { AIM_FLAG, PURPLE_DEG_PER_STEP, aimOf, aimStepsOf, aimSway, aimedPartOn, narrowArcs, stepsLostToRecoil } from './aim-steps.mjs';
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
assert('recoil: AR 1, AK 2, Barrett 12', [3, 4, 14].map((v) => stepsLostToRecoil(recoil(v))).join() === '1,2,12');
assert('recoil: held whole', stepsLostToRecoil(recoil(2)) === 0 && stepsLostToRecoil(recoil(0)) === 0);
assert('recoil: a strong shooter holds more', stepsLostToRecoil(recoil(4), 400) === 0 && stepsLostToRecoil(recoil(4), 150) === 2);
assert('recoil: switched off or absent', stepsLostToRecoil({ enabled: false, value: 9 }) === 0 && stepsLostToRecoil(null) === 0);

const aim = { steps: 2, targetUuid: 'T1', part: 'head#1', partName: 'Голова' };
assert('the part counts on its token only', aimedPartOn(aim, 'T1').slot === 'head#1' && aimedPartOn(aim, 'T2') === null);
assert('the part gets heavier with steps', aimedPartOn(aim, 'T1').weight > aimedPartOn({ ...aim, steps: 1 }, 'T1').weight);
const eye = { ...aim, organ: 'eyes', organName: 'Глаза' };
assert('an organ inside the part', aimedPartOn(eye, 'T1').organ.id === 'eyes' && aimedPartOn(eye, 'T1').name === 'Голова: Глаза' && aimedPartOn(aim, 'T1').organ === null);
assert('the organ gets likelier with steps', aimedPartOn(eye, 'T1').organ.weight > aimedPartOn({ ...eye, steps: 1 }, 'T1').organ.weight);
assert('one who waits has no part', aimedPartOn({ steps: 1, targetUuid: '', part: '' }, '') === null && aimedPartOn(null, 'T1') === null);

if (failed) process.exit(1);
console.log('\nall passed');
