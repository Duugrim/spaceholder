/** node module/helpers/stability.test.mjs */
import { PUSH_OUTCOME, computeStability, judgePush, postureOf, pushOfProjectile } from './stability.mjs';
import { buildProjectileFromDamageEntries } from './weapon/damage-profile.mjs';

let failed = 0;
function assert(name, ok, info) {
  if (ok) return console.log(`PASS  ${name}`);
  failed += 1;
  console.error(`FAIL  ${name}`, info ?? '');
}
const near = (a, b) => Math.abs(a - b) < 0.01;

assert('a man on Earth: 1', computeStability({ massKg: 80, footing: 1 }) === 1 && computeStability() === 1);
assert('a robot of 200 kg: 2.5', computeStability({ massKg: 200 }) === 2.5);
assert('the load counts as mass', computeStability({ massKg: 80, loadKg: 20 }) === 1.25);
assert('a dog and a spider', near(computeStability({ massKg: 60, footing: 1.5 }), 1.125) && near(computeStability({ massKg: 20, footing: 2 }), 0.5));
assert('postures', ['moving', 'standing', 'braced', 'prone'].map((posture) => computeStability({ posture })).join() === '0.5,1,1.5,2');
assert('on the Moon it is easy to fall', near(computeStability({ gravity: 0.165 }), 0.165));

assert('posture: lying beats running, running beats a cover',
  postureOf(['moving', 'prone'], true) === 'prone' && postureOf(['moving'], true) === 'moving'
  && postureOf([], true) === 'braced' && postureOf(['hidden']) === 'braced' && postureOf(['combatReady']) === 'standing');

const push = (...entries) => pushOfProjectile(buildProjectileFromDamageEntries(entries));
assert('bullets: damage / 50', push({ damageType: 'ballistic', damage: 100 }) === 2 && near(push({ damageType: 'ballistic', damage: 280 }), 5.6));
assert('a blow and a blast: damage / 10', push({ damageType: 'concussive', damage: 160 }) === 16);
assert('a laser does not push', push({ damageType: 'laser', damage: 180 }) === 0);
assert('an own push replaces the usual one, zero too',
  push({ damageType: 'ballistic', damage: 20, push: 9 }) === 9 && push({ damageType: 'ballistic', damage: 500, push: 0 }) === 0
  && near(push({ damageType: 'ballistic', damage: 100, push: '' }), 2));
assert('entries add up', push({ damageType: 'ballistic', damage: 100 }, { damageType: 'concussive', damage: 10 }) === 3);
assert('a bare projectile', pushOfProjectile({ damageType: 'concussive', damage: 50 }) === 5 && pushOfProjectile(null) === 0);

const at = (value, posture) => judgePush(value, computeStability({ posture }));
assert('buckshot: a standing man holds, a running one does not', at(5.6, 'standing') === PUSH_OUTCOME.NONE && at(5.6, 'moving') === PUSH_OUTCOME.OFF_BALANCE);
assert('a mace: off balance, but not a lying one', at(7, 'standing') === PUSH_OUTCOME.OFF_BALANCE && at(7, 'prone') === PUSH_OUTCOME.NONE);
assert('HE by the feet: down', at(16, 'standing') === PUSH_OUTCOME.FALL);
assert('exactly the threshold holds', at(6, 'standing') === PUSH_OUTCOME.NONE && at(12, 'standing') === PUSH_OUTCOME.OFF_BALANCE);

if (failed) process.exit(1);
console.log('\nall passed');
