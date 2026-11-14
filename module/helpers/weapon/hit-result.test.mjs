/**
 * Smoke tests for the result of a hit and its look. Plain Node, no Foundry globals. Execute with:
 *   node module/helpers/weapon/hit-result.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import {
  BODY_RESULT,
  classifyBodyResult,
  hitLook,
  snapshotParts,
  worseBodyResult,
} from './hit-result.mjs';

let failed = 0;
function assert(label, cond, detail) {
  if (cond) {
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

const dmg = (amount) => [{ type: 'ballistic', amount }];
const part = (currentHp, effectiveMaxHp, extra = {}) => ({ currentHp, effectiveMaxHp, disabled: false, lost: false, ...extra });

/* -------------------------------------------- */
/*  classifyBodyResult                          */
/* -------------------------------------------- */

{
  const r = classifyBodyResult({ trace: [{ kind: 'hold' }], damageBySlot: {}, slotRef: 'torso' });
  assert('stopped at the first layer: blocked', r.stage === BODY_RESULT.BLOCKED && r.share === undefined, r);
}
{
  const r = classifyBodyResult({ trace: [{ kind: 'penetrate' }, { kind: 'hold' }], damageBySlot: {}, slotRef: 'torso' });
  assert('went through a layer but no damage reached the body: pierced', r.stage === BODY_RESULT.PIERCED, r);
}
{
  const r = classifyBodyResult({ trace: [], damageBySlot: { torso: [] }, slotRef: 'torso' });
  assert('an empty damage list is no damage', r.stage === BODY_RESULT.BLOCKED, r);
}
{
  const r = classifyBodyResult({ trace: [{ kind: 'gap' }], damageBySlot: { torso: dmg(0) }, slotRef: 'torso' });
  assert('zero damage after a gap in the armour: pierced', r.stage === BODY_RESULT.PIERCED, r);
}
{
  const r = classifyBodyResult({
    trace: [{ kind: 'body' }],
    damageBySlot: { torso: dmg(30) },
    partsAfter: { torso: part(70, 100) },
    slotRef: 'torso',
  });
  assert('damage in the part: a wound with the share of the HP that is gone', r.stage === BODY_RESULT.WOUND && Math.abs(r.share - 0.3) < 1e-9, r);
}
{
  const r = classifyBodyResult({
    damageBySlot: { arm: dmg(40) },
    partsAfter: { arm: part(0, 40, { disabled: true }) },
    slotRef: 'arm',
  });
  assert('part out of HP: disabled, no share', r.stage === BODY_RESULT.DISABLED && r.share === undefined, r);
}
{
  const r = classifyBodyResult({
    damageBySlot: { arm: dmg(90) },
    partsAfter: { arm: part(-10, 40, { disabled: false, lost: true }) },
    slotRef: 'arm',
  });
  assert('part lost: destroyed beats disabled', r.stage === BODY_RESULT.DESTROYED, r);
}
{
  const r = classifyBodyResult({
    damageBySlot: { arm: dmg(5), torso: dmg(60) },
    partsAfter: { arm: part(35, 40), torso: part(0, 100, { disabled: true }) },
    slotRef: 'arm',
  });
  assert('the worst part decides: a wound that went on and disabled the part behind', r.stage === BODY_RESULT.DISABLED, r);
}
{
  const r = classifyBodyResult({
    damageBySlot: { arm: dmg(5), torso: dmg(10) },
    partsAfter: { arm: part(30, 40), torso: part(95, 100) },
    slotRef: 'arm',
  });
  assert('two wounds: the one that lost more of its HP', r.stage === BODY_RESULT.WOUND && Math.abs(r.share - 0.25) < 1e-9, r);
}
{
  const r = classifyBodyResult({ damageBySlot: { torso: dmg(10) }, slotRef: 'torso' });
  assert('no part snapshot: still a wound, share unknown', r.stage === BODY_RESULT.WOUND && r.share === undefined, r);
}
{
  const worse = worseBodyResult({ stage: 'wound', share: 0.2 }, { stage: 'disabled' });
  assert('worseBodyResult picks the worse stage', worse.stage === 'disabled', worse);
  const deeper = worseBodyResult({ stage: 'wound', share: 0.2 }, { stage: 'wound', share: 0.6 });
  assert('worseBodyResult picks the deeper wound', deeper.share === 0.6, deeper);
  assert('worseBodyResult with nothing on one side', worseBodyResult(null, { stage: 'pierced' }).stage === 'pierced' && worseBodyResult({ stage: 'pierced' }, null).stage === 'pierced');
}
{
  const snap = snapshotParts({ torso: { currentHp: 12, effectiveMaxHp: 100, disabled: false, destroyed: true, lost: false, junk: 'x' } }, ['torso', 'ghost']);
  assert('a snapshot keeps the plain numbers and flags only, a destroyed part counts as lost',
    JSON.stringify(snap) === JSON.stringify({ torso: { currentHp: 12, effectiveMaxHp: 100, disabled: false, lost: true } }), snap);
}

/* -------------------------------------------- */
/*  hitLook                                     */
/* -------------------------------------------- */

{
  const look = hitLook({ outcome: 'hit', kind: 'line', zone: 'purple', quality: 'crit', crit: true, body: { stage: 'destroyed' } });
  assert('a bullseye in the purple zone that destroyed the part', look.zone === 'purple' && look.aim === 'crit' && look.result === 'destroyed', look);
}
{
  const look = hitLook({ kind: 'line', zone: 'red', quality: 'full', energyScale: 1, body: { stage: 'wound', share: 0.45 } });
  assert('a full-zone hit that wounded the part', look.aim === 'full' && look.result === 'wound' && look.resultT === 0.45 && look.aimT === 1, look);
}
{
  const look = hitLook({ kind: 'line', zone: 'yellow', quality: 'glancing', energyScale: 0.35, body: { stage: 'pierced' } });
  assert('a glancing hit keeps the share of the energy that reached the target', look.aim === 'ramp' && look.aimT === 0.35, look);
}
{
  assert('an unknown zone is no zone', hitLook({ zone: 'teal' }).zone === null && hitLook({}).zone === null);
  const bare = hitLook({ kind: 'line' });
  assert('a hit with nothing known paints nothing', bare.aim === null && bare.result === null, bare);
}
{
  assert('a hit that waits for the GM is pending', hitLook({ queued: true, body: { stage: 'wound' } }).result === 'pending');
  assert('a hit whose damage failed is failed', hitLook({ failed: true }).result === 'failed');
}
{
  const full = hitLook({ kind: 'area', effectScale: 1 });
  const half = hitLook({ kind: 'area', effectScale: 0.5 });
  assert('a blast: the share of it that reached the target stands for the aim', full.aim === 'full' && half.aim === 'ramp' && half.aimT === 0.5, [full, half]);
}
{
  const look = hitLook({ kind: 'line', quality: 'glancing', energyScale: 7, body: { stage: 'wound', share: 9 } });
  assert('ramp positions are clamped to 0–1', look.aimT === 1 && look.resultT === 1, look);
}

if (failed > 0) {
  console.log(`\n${failed} test(s) failed`);
  process.exit(1);
}
console.log('\nAll hit-result tests passed');
