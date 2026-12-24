/**
 * Smoke test: which body part a hit lands in (hit-location.mjs), on the real anatomy presets. Plain Node:
 *   node module/helpers/hit-location.test.mjs
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import fs from 'node:fs';
import { partSilhouette } from './anatomy-groups.mjs';
import {
  AIM_TARGETS,
  computePartWeights,
  driftOf,
  normalizeAimTarget,
  pickHitParts,
  pickWeightedPart,
  resolveAimSlots,
} from './hit-location.mjs';

let failed = 0;
function assert(label, cond, detail) {
  if (!cond) failed += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

const CONFIG = { fullZone: 0.3, spread: 0.25 };

/** A target with the body of a preset; `change` edits its parts. */
function body(name, change = () => {}) {
  const data = JSON.parse(fs.readFileSync(new URL(`../../data/anatomy/${name}.json`, import.meta.url), 'utf8'));
  change(data.bodyParts);
  return { system: { health: { bodyParts: data.bodyParts }, anatomy: { groups: data.groups } } };
}

/** Share of the weight per part. */
function shares(actor, aim, shot) {
  const aimSlots = resolveAimSlots(actor, aim).slots;
  const { weights } = computePartWeights({ bodyParts: actor.system.health.bodyParts, aimSlots, config: CONFIG, ...shot });
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const of = (...slots) => slots.reduce((sum, slot) => sum + weights[slot], 0) / total;
  return { of, aimed: of(...aimSlots) };
}

const human = body('humanoid');
const beast = body('quadruped');

for (const name of ['humanoid', 'quadruped', 'arachnid']) {
  const parts = Object.entries(body(name).system.health.bodyParts);
  assert(`${name}: every part has a silhouette`, parts.every(([, part]) => partSilhouette(part)), parts.filter(([, p]) => !partSilhouette(p)).map(([k]) => k));
}

/* Aim target */
assert('an unknown aim target is the centre of mass', normalizeAimTarget('knee') === AIM_TARGETS.CENTER && normalizeAimTarget() === AIM_TARGETS.CENTER);
assert('centre of mass: the parts tagged core', resolveAimSlots(human, 'center').slots.sort().join() === 'lowerTorso,upperTorso');
assert('head: the sensory group', resolveAimSlots(human, 'head').slots.join() === 'head');
{
  const none = resolveAimSlots(beast, 'manipulation');
  assert('no such group on the body: centre of mass', none.aim === 'center' && none.slots.join() === 'torso', none);
  const legless = body('humanoid', (parts) => { for (const [k, p] of Object.entries(parts)) if (/Thigh|Shin|Foot/.test(k)) p.lost = true; });
  assert('all the parts aimed at are lost: centre of mass', resolveAimSlots(legless, 'movement').aim === 'center');
  const torsoless = body('humanoid', (parts) => { parts.upperTorso.lost = true; parts.lowerTorso.lost = true; });
  assert('the centre of mass is gone too: any living part', resolveAimSlots(torsoless, 'center').slots.length === 14);
}

/* Drift */
assert('no drift inside the full zone, its border included', driftOf(0, 2, CONFIG) === 0 && driftOf(0.3, 2, CONFIG) === 0);
assert('the drift grows evenly to the edge', near(driftOf(0.65, 2, CONFIG), 0.25) && near(driftOf(1, 2, CONFIG), 0.5));
assert('a full hit lands only in what was aimed at', near(shares(human, 'head', { offset: 0.3 }).aimed, 1) && near(shares(beast, 'center', { offset: 0.1, clock: 3 }).aimed, 1));
{
  const run = [0.3, 0.5, 0.7, 1].map((offset) => shares(human, 'center', { offset }).aimed);
  assert('the worse the hit, the less of it lands where it was aimed', run.every((x, i) => !i || x < run[i - 1]) && run[3] > 0.3 && run[3] < 0.5, run);
}

/* Where the shot came from */
{
  const near3 = shares(human, 'center', { offset: 0.7, clock: 3 });
  assert('a man from the right: the near arm does not shield the torso', near3.aimed > near3.of('rightArm', 'rightHand', 'rightShoulder'), near3);
  assert('a man from the right: the far arm is hit several times less than the near one', near3.of('rightArm') > 4 * near3.of('leftArm'));
  const near9 = shares(human, 'center', { offset: 0.7, clock: 9 });
  assert('from the left it is the same body mirrored', near(near3.of('rightArm'), near9.of('leftArm')) && near(near3.aimed, near9.aimed));
}
{
  const arms = ['leftArm', 'rightArm', 'leftHand', 'rightHand'];
  const front = shares(human, 'center', { offset: 1, clock: 12 }).of(...arms);
  const back = shares(human, 'center', { offset: 1, clock: 6 }).of(...arms);
  assert('from behind the arms holding a weapon are hidden by the body', back < front * 0.65, { front, back });
}
{
  const head = (clock) => shares(beast, 'head', { offset: 0.5, clock }).aimed;
  assert('a beast: its head is hard to hit from behind and easy from the side', head(6) < head(12) && head(12) < head(3), [head(6), head(12), head(3)]);
}

/* The side the ray passed on */
{
  const right = (lateral, clock = 12) => shares(human, 'manipulation', { offset: 0.2, lateral, clock }).of('rightShoulder', 'rightArm', 'rightHand');
  assert('a central ray does not choose between the arms', near(right(0), 0.5));
  assert('from the front the shooter\'s left is the target\'s right', right(0.2) > 0.6 && near(right(0.2) + right(-0.2), 1), right(0.2));
  assert('from behind it is the target\'s left', right(0.2, 6) < 0.4, right(0.2, 6));
}

/* The roll */
assert('the roll follows the weights', pickWeightedPart({ a: 1, b: 3 }, () => 0.2) === 'a' && pickWeightedPart({ a: 1, b: 3 }, () => 0.3) === 'b');
assert('nothing weighs anything: no part', pickWeightedPart({ a: 0 }) === null && pickWeightedPart({}) === null);
{
  const parts = pickHitParts(human, { offset: 1, clock: 12, count: 3, config: CONFIG }).slots;
  assert('a blast: several different parts', new Set(parts).size === 3, parts);
  const one = body('humanoid', (all) => { for (const [k, p] of Object.entries(all)) if (k !== 'head') p.lost = true; });
  assert('a blast: no more parts than are left', pickHitParts(one, { offset: 1, count: 3, config: CONFIG }).slots.join() === 'head');
  const gone = body('humanoid', (all) => { for (const p of Object.values(all)) p.lost = true; });
  assert('nothing left of the body: nothing is hit', pickHitParts(gone, { offset: 0, config: CONFIG }).slots.length === 0);
}
{
  const at = (weight, only = null) => Array.from({ length: 400 }, () => pickHitParts(human, {
    aim: 'center', aimedPart: { slot: 'leftHand', weight }, offset: 0.5, only, config: CONFIG,
  }));
  const share = (rolls) => rolls.filter(({ slots }) => slots[0] === 'leftHand').length / rolls.length;
  assert('the part aimed at goes before the aim target', at(1)[0].atPart === true && pickHitParts(human, { aim: 'center', offset: 0, config: CONFIG }).atPart === false);
  assert('it gets likelier with its weight, but is not certain', share(at(4)) < share(at(64)) && share(at(64)) < 1);
  assert('hidden behind a cover it is not aimed at', at(64, ['head']).every(({ slots, atPart }) => slots[0] === 'head' && !atPart));
}
{
  const flat = body('humanoid', (parts) => { delete parts.neck.silhouette; });
  const rolls = new Set(Array.from({ length: 200 }, () => pickHitParts(flat, { offset: 1, config: CONFIG }).slots[0]));
  assert('a body without silhouettes: any of the parts aimed at, by chance', [...rolls].sort().join() === 'lowerTorso,upperTorso', [...rolls]);
}

process.exit(failed ? 1 : 0);
