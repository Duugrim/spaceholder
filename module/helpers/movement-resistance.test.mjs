/** Smoke tests: node module/helpers/movement-resistance.test.mjs */
import {
  crossSpeed,
  movementTurnKey,
  movingResistance,
  segmentsOfMovement,
} from './movement-resistance.mjs';

let failed = 0;
function assert(label, cond, detail) {
  if (cond) console.log(`PASS  ${label}`);
  else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

// The table of the design card: laser, rifle, pistol, rocket, thrown knife.
const PROJECTILES = [0, 800, 370, 100, 20];
for (const [name, speed, distance, expected] of [
  ['walk, 50 m', 1.4, 50, '1 1 2 3 4'],
  ['combat speed, 10 m', 3, 10, '2 2 2 2 3'],
  ['sprint, 3 m', 6, 3, '3 3 3 3 3'],
  ['sprint, 10 m', 6, 10, '2 2 2 3 4'],
  ['sprint, 50 m', 6, 50, '1 2 3 4 4'],
]) {
  const row = PROJECTILES.map((projectileSpeed) => movingResistance({
    segments: [{ dx: 0, dy: speed * 10 }], fire: { x: distance, y: 0 }, projectileSpeed,
  })).join(' ');
  assert(`table: ${name}`, row === expected, row);
}

const across = [{ dx: 0, dy: 30 }];
assert('straight at the shooter or away: 1, whatever the projectile',
  [30, -30].every((dx) => movingResistance({ segments: [{ dx, dy: 0 }], fire: { x: 3, y: 0 }, projectileSpeed: 20 }) === 1));
assert('two shooters at a right angle get different numbers',
  movingResistance({ segments: across, fire: { x: 5, y: 0 } }) === 2 && movingResistance({ segments: across, fire: { x: 0, y: 5 } }) === 1);
assert('a zigzag adds up', Math.abs(crossSpeed([{ dx: 0, dy: 10 }, { dx: 0, dy: -10 }], { x: 5, y: 0 }) - 2) < 1e-9);
assert('no path: 1', movingResistance({ segments: [], fire: { x: 5, y: 0 } }) === 1);
assert('shooter on top of the target: no crash', movingResistance({ segments: across, fire: { x: 0, y: 0 } }) === 1);

const movement = (waypoints) => ({ id: 'M1', origin: { x: 0, y: 0 }, passed: { waypoints } });
const options = { turn: '1:1', metresPerPx: 0.01 };
{
  const s = segmentsOfMovement(movement([{ x: 100, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 300 }]), options);
  assert('segments: straight steps are joined, a corner starts a new one',
    s.length === 2 && s[0].dx === 2 && s[0].dy === 0 && s[1].dy === 3 && s[1].id === 'M1' && s[1].turn === '1:1', s);
  const back = segmentsOfMovement(movement([{ x: 100, y: 0 }, { x: 0, y: 0 }]), options);
  assert('segments: there and back do not cancel out', back.length === 2, back);
  const put = segmentsOfMovement(movement([{ x: 500, y: 0, action: 'displace' }, { x: 500, y: 100 }]), options);
  assert('segments: being put elsewhere is not a path', put.length === 1 && put[0].dx === 0 && put[0].dy === 1, put);
  assert('segments: no movement', segmentsOfMovement(undefined, options).length === 0);
}
{
  const state = { round: 2, startedTurnsByCombatant: { A: 1 }, activeTurn: null, turnPick: { active: true, eligibleCombatantIds: ['A'] } };
  assert('turn: a move that starts the turn belongs to it',
    movementTurnKey(state, 'A') === '2:1' && movementTurnKey(state, 'A', { forMove: true }) === '2:2');
  assert('turn: a move out of turn belongs to the last one', movementTurnKey(state, 'B', { forMove: true }) === '2:0'
    && movementTurnKey({ ...state, activeTurn: { combatantId: 'B' } }, 'A', { forMove: true }) === '2:1');
}

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll movement-resistance checks passed');
