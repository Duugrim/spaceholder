/** Shooting from the hip: `node module/helpers/hip-fire.test.mjs` */
import { HIP_FIRE_FLAG, canShootFromHip, hipZones, shootsFromHip } from './hip-fire.mjs';
import { resolveAimingArcZones } from './aiming-arc-zones.mjs';
import { createWeaponLine } from './weapon/weapon-model.mjs';
import { reloadTags } from './action-tags.mjs';

let failed = 0;
const assert = (name, ok, got) => { if (!ok) failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`, ok ? '' : got ?? ''); };
const shooter = ({ on = true, steps = 0 } = {}) => ({
  getFlag: (_scope, key) => (key === HIP_FIRE_FLAG ? on : undefined),
  effects: steps ? [{ statuses: new Set(['aiming']), getFlag: () => ({ steps }) }] : [],
  system: { aimingArc: { purpleZoneDeg: 1, totalArcDeg: 75, zoneWeights: [5, 15, 25, 30], deadZoneDeg: 0 } },
});
const gun = { line: { hipFire: true } };

assert('green and purple go to yellow', hipZones([1, 5, 15, 25, 30]).join() === '0,0,21,25,30');
assert('a chosen shot from the hip', shootsFromHip(shooter(), gun));
assert('not chosen', !shootsFromHip(shooter({ on: false }), gun) && !shootsFromHip(null, gun));
assert('who aims readies the weapon', !shootsFromHip(shooter({ steps: 1 }), gun));
assert('the line decides', canShootFromHip(gun) && !canShootFromHip({ line: { hipFire: false } }) && !canShootFromHip(null));
assert('the model keeps the checkbox, off by default',
  createWeaponLine({ hipFire: true }).hipFire === true && createWeaponLine().hipFire === false);
const usual = resolveAimingArcZones(shooter());
const hip = resolveAimingArcZones(shooter(), { hipFire: true });
assert('the arc is as wide, without green', hip.zones.join() === '0,0,21,25,30' && hip.allowedPerSideDeg === usual.allowedPerSideDeg, hip);
assert('changing a magazine does not stop a run, loading rounds does',
  reloadTags({ type: 'externalMagazine' }).join() === 'reload' && reloadTags({ type: 'internalMagazine' }).join() === 'reload,breaksMovement');
if (failed) process.exit(1);
