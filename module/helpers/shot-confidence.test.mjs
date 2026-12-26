/**
 * Smoke tests for shot-confidence: zone → confidence, the target's resistance, the "confidence must
 * be greater" verdict and its plug into `walkProjectileCollisions`. Plain Node, no Foundry globals:
 *   node module/helpers/shot-confidence.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import {
  HIT_RESISTANCE_STATES,
  computeHitResistance,
  computeShotConfidence,
  createTokenJudge,
  hitResistanceRange,
  judgeShot,
  normalizeHitResistanceMod,
  zoneConfidence,
} from './shot-confidence.mjs';
import { walkProjectileCollisions } from './hit-luck.mjs';

let failed = 0;

function assert(label, cond, detail) {
  if (cond) {
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

// --- zone → confidence -----------------------------------------------------------------------------
assert('zones: red 1, orange 2, yellow 3, green 5, purple above green',
  zoneConfidence('red') === 1 && zoneConfidence('orange') === 2 && zoneConfidence('yellow') === 3
  && zoneConfidence('green') === 5 && zoneConfidence('purple') > zoneConfidence('green'));
assert('zones: unknown / missing counts as green',
  zoneConfidence('blue') === 5 && zoneConfidence(undefined) === 5);

// --- resistance ------------------------------------------------------------------------------------
assert('resistance: no state, no modifier → 0', computeHitResistance().value === 0);
assert('resistance: combat ready → 1', computeHitResistance({ states: ['combatReady'] }).value === 1);
assert('resistance: the table (combatReady 1, moving 2, dodging 3, cover 3; hidden has none)',
  Object.entries({ combatReady: 1, moving: 2, dodging: 3, cover: 3, hidden: 0 })
    .every(([id, v]) => computeHitResistance({ states: [id] }).value === v && (HIT_RESISTANCE_STATES[id] ?? 0) === v));
assert('resistance: within a source the highest state counts',
  computeHitResistance({ states: ['combatReady', 'moving'] }).value === 2
  && computeHitResistance({ states: ['dodging', 'combatReady', 'moving'] }).value === 3
  && computeHitResistance({ states: ['hidden', 'cover'] }).value === 3);
assert('resistance: a lying man, from afar only', computeHitResistance({ states: ['prone'] }).value === 1
  && computeHitResistance({ states: ['prone'], prone: 0 }).value === 0 && computeHitResistance({ states: ['prone'], cover: 2 }).value === 2
  && Object.values(hitResistanceRange({ statuses: ['prone'], system: {} })).join() === '0,1');
assert('resistance: movement and concealment add up',
  computeHitResistance({ states: ['combatReady', 'cover'] }).value === 4
  && computeHitResistance({ states: ['combatReady', 'moving', 'cover'] }).value === 5
  && computeHitResistance({ states: ['dodging', 'cover'] }).value === 6);
assert('resistance: only the states that count are named',
  computeHitResistance({ states: ['cover', 'combatReady', 'moving'] }).states.join() === 'moving,cover');

assert('resistance: what «moving» gives can come from the shot',
  computeHitResistance({ states: ['moving'], moving: 4 }).value === 4
  && computeHitResistance({ states: ['moving', 'cover'], moving: 1 }).value === 4
  && computeHitResistance({ states: ['moving', 'dodging'], moving: 4 }).stateValues.moving === 4
  && computeHitResistance({ states: ['moving', 'dodging'], moving: 1 }).states.join() === 'dodging'
  && computeHitResistance({ states: ['combatReady', 'moving'], moving: 1 }).states.join() === 'moving');
{
  const range = (statuses, hasPath) => Object.values(hitResistanceRange({ statuses, system: {} }, hasPath)).join();
  assert('range: a run depends on the shooter, the rest does not',
    range(['moving'], true) === '1,4' && range(['moving'], false) === '2,2'
    && range(['dodging', 'moving', 'cover'], true) === '6,7' && range(['cover'], true) === '3,3');
}

assert('resistance: a cover on the line of fire replaces the status',
  computeHitResistance({ states: ['cover', 'moving'], cover: 0 }).value === 2
  && computeHitResistance({ states: [], cover: 2 }).states.join() === 'cover'
  && computeHitResistance({ states: ['cover'], cover: 1 }).value === 1);
assert('range: a cover near by may hide or not',
  Object.values(hitResistanceRange({ statuses: ['combatReady'], system: {} }, false, true)).join() === '0,4');
{
  const line = { share: 0.5, open: ['head'], hidden: { leg: [] } };
  const mode = (zone, options = {}) => {
    const verdict = createTokenJudge({
      confidence: zoneConfidence(zone),
      resistanceFor: (token, { cover } = {}) => computeHitResistance({ states: token.states, cover }),
      coverFor: () => options.line ?? line,
      throughCover: options.through,
    })({ object: { states: ['moving'] } });
    return verdict.pass ? 'miss' : `${verdict.cover.mode}${verdict.details.hard ? ' hard' : ''}`;
  };
  // Moving 2, in cover 2.
  assert('cover: what a shot may hit', ['red', 'orange', 'yellow', 'green'].map((z) => mode(z)).join() === 'miss,any hard,any,open',
    ['red', 'orange', 'yellow', 'green'].map((z) => mode(z)));
  const byCover = createTokenJudge({
    confidence: zoneConfidence('yellow'),
    resistanceFor: (token, { cover } = {}) => computeHitResistance({ states: ['moving'], cover }),
    coverFor: () => line,
  })({ object: {} }).details;
  assert('cover: the resistance that made the bullet go for any part is told', byCover.resistance === 2 && byCover.withCover.value === 4
    && byCover.withCover.states.join() === 'moving,cover', byCover);
  assert('cover: through it on purpose', mode('yellow', { through: true }) === 'hidden' && mode('red', { through: true }) === 'miss');
  assert('cover: nothing in the open, nothing to choose', mode('purple', { line: { ...line, share: 1, open: [] } }) === 'hidden');
}

// --- the shooter's states --------------------------------------------------------------------------
{
  const green = computeShotConfidence('green', ['dodging', 'combatReady']);
  assert('confidence: a dodging shooter loses 3, the reason is named',
    green.value === 2 && green.states.length === 1 && green.states[0].id === 'dodging' && green.states[0].value === -3, green);
  assert('confidence: other states of the shooter change nothing',
    computeShotConfidence('yellow', ['moving', 'cover']).value === 3 && computeShotConfidence('red').value === 1);
  assert('confidence: below zero misses a target that does not resist',
    judgeShot(computeShotConfidence('orange', ['dodging']).value, 0) === 'miss'
    && judgeShot(computeShotConfidence('yellow', ['dodging']).value, 0) === 'hard');
}
assert('resistance: unknown states are ignored', computeHitResistance({ states: ['bogus'] }).value === 0
  && computeHitResistance({ states: ['bogus', 'combatReady'] }).states.join() === 'combatReady');
assert('resistance: the flat modifier adds to the base',
  computeHitResistance({ states: ['combatReady'], modifier: 2 }).value === 3
  && computeHitResistance({ modifier: 1 }).value === 1);
assert('resistance: never below 0', computeHitResistance({ states: ['combatReady'], modifier: -5 }).value === 0);
assert('modifier: invalid → 0, fractions round',
  normalizeHitResistanceMod('x') === 0 && normalizeHitResistanceMod(undefined) === 0 && normalizeHitResistanceMod(1.6) === 2);

// --- verdict ---------------------------------------------------------------------------------------
assert('verdict: greater hits, equal hits hard, lower misses',
  judgeShot(2, 1) === 'hit' && judgeShot(1, 1) === 'hard' && judgeShot(1, 2) === 'miss' && judgeShot(1, 0) === 'hit');
{
  // Every state has one zone that hits it hard; the ones below miss, the ones above hit.
  const row = (states) => ['red', 'orange', 'yellow', 'green', 'purple']
    .map((zone) => judgeShot(zoneConfidence(zone), computeHitResistance({ states }).value)).join(' ');
  assert('table: no states — every zone hits', row([]) === 'hit hit hit hit hit', row([]));
  assert('table: combat ready — red is hard', row(['combatReady']) === 'hard hit hit hit hit', row(['combatReady']));
  assert('table: moving — orange is hard', row(['moving']) === 'miss hard hit hit hit', row(['moving']));
  assert('table: in cover — yellow is hard', row(['cover']) === 'miss miss hard hit hit', row(['cover']));
  assert('table: combat ready in cover — green is clean', row(['combatReady', 'cover']) === 'miss miss miss hit hit', row(['combatReady', 'cover']));
  assert('table: moving in cover — green is hard', row(['moving', 'cover']) === 'miss miss miss hard hit', row(['moving', 'cover']));
  assert('table: dodging in cover — purple is hard', row(['dodging', 'cover']) === 'miss miss miss miss hard', row(['dodging', 'cover']));
}

// --- the judge ---------------------------------------------------------------------------------------
const resistanceFor = (token) => computeHitResistance({ states: token.states ?? [], modifier: token.mod ?? 0 });
const tok = (id, extra = {}) => ({ id, ...extra });
const touch = (object) => ({ type: 'token', object, point: { x: 0, y: 0 }, details: { centrality: 0.7 } });

{
  // Automatic fire from the red zone: 1 − 1, the bullseye gives the one back.
  const judge = createTokenJudge({ confidence: 0, resistanceFor, bonusFor: (collision) => (collision.details?.centrality > 0.9 ? 1 : 0) });
  const at = (centrality) => judge({ object: tok('A', { states: [] }), details: { centrality } });
  assert('judge: the bullseye bonus is of the token it meets', at(0.95).details.confidence === 1 && !at(0.95).details.hard
    && at(0.5).details.confidence === 0 && at(0.5).details.hard);
}
assert('judge: no confidence → no judge (AoE, debug shots)',
  createTokenJudge({ confidence: null, resistanceFor }) === null
  && createTokenJudge({ confidence: undefined, resistanceFor }) === null
  && createTokenJudge({ confidence: 3 }) === null);
{
  const judge = createTokenJudge({ confidence: zoneConfidence('red'), resistanceFor });
  const verdict = judge(touch(tok('A', { states: ['combatReady'] })));
  assert('judge: red (1) vs a combat-ready target (1) — a hard hit, details say why',
    verdict.pass === false && verdict.details.hard === true && verdict.details.confidence === 1 && verdict.details.resistance === 1
    && verdict.details.resistanceStates.join() === 'combatReady' && verdict.details.resistanceMod === 0, verdict);
  assert('judge: red (1) vs a target with no state (0) — a clean hit',
    judge(touch(tok('B'))).pass === false && judge(touch(tok('B'))).details.hard === false);
  assert('judge: red (1) vs a moving target (2) — flies past', judge(touch(tok('D', { states: ['moving'] }))).pass === true);
  assert('judge: an effect modifier raises resistance',
    judge(touch(tok('C', { mod: 2 }))).pass === true && judge(touch(tok('C', { mod: 2 }))).details.resistanceMod === 2);
}

// --- plugged into the collision walk ------------------------------------------------------------------
{
  const state = () => ({ passedTokens: new Set(), passedThrough: [] });
  const A = tok('A', { states: ['moving'] });
  const B = tok('B');
  const judgeToken = createTokenJudge({ confidence: zoneConfidence('red'), resistanceFor });
  const st = state();
  const out = walkProjectileCollisions([touch(A), touch(B)], 'stop', st, null, { judgeToken });
  assert('walk: a red shot flies past the moving man and hits the one standing behind him',
    out.length === 1 && out[0].object === B && st.passedThrough.length === 1 && st.passedThrough[0].object === A);
  assert('walk: the fly-past keeps the reason (centrality + confidence + resistance)',
    st.passedThrough[0].details.confidence === 1 && st.passedThrough[0].details.resistance === 2
    && st.passedThrough[0].details.centrality === 0.7, st.passedThrough[0]);
  assert('walk: the token that was hit carries the verdict too',
    out[0].details.confidence === 1 && out[0].details.resistance === 0, out[0].details);

  const green = createTokenJudge({ confidence: zoneConfidence('green'), resistanceFor });
  const st2 = state();
  const out2 = walkProjectileCollisions([touch(A), touch(B)], 'stop', st2, null, { judgeToken: green });
  assert('walk: a green shot hits the first man', out2.length === 1 && out2[0].object === A && st2.passedThrough.length === 0);
}

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll shot-confidence checks passed');
