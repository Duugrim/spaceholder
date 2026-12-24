/**
 * Smoke tests for the quick HUD state switches. Plain Node, no Foundry globals needed:
 *   node module/helpers/hud-statuses.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import { readFileSync } from 'node:fs';
import { SPACEHOLDER_STATUS_EFFECTS, STATUS_IDS } from './status-effects.mjs';
import { HIT_RESISTANCE_STATES, hitResistanceOfActor } from './shot-confidence.mjs';
import { HUD_STATE_STATUS_IDS, buildStatusChips, isShownAsChip } from './hud-statuses.mjs';

let failed = 0;

function assert(label, cond, detail) {
  if (cond) {
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

const registry = Object.fromEntries(SPACEHOLDER_STATUS_EFFECTS.map((s) => [s.id, structuredClone(s)]));
const ids = (chips) => chips.map((c) => c.id).join();

// ---------------------------------------------------------------------------------------------
// Which switches there are
// ---------------------------------------------------------------------------------------------

assert('switches are the system statuses, in registry order, those with actions of their own aside',
  HUD_STATE_STATUS_IDS.join() === SPACEHOLDER_STATUS_EFFECTS.map((s) => s.id).filter((id) => ![STATUS_IDS.AIMING, STATUS_IDS.OFF_BALANCE, STATUS_IDS.PRONE].includes(id)).join(), HUD_STATE_STATUS_IDS);
assert('every switch gives resistance, «hidden» aside (the HUD states are the ones the shot reads)',
  HUD_STATE_STATUS_IDS.every((id) => Object.hasOwn(HIT_RESISTANCE_STATES, id) || id === STATUS_IDS.HIDDEN));

const character = buildStatusChips({ registry, actorType: 'character' });
assert('a character gets all of them', character.length === HUD_STATE_STATUS_IDS.length && ids(character) === HUD_STATE_STATUS_IDS.join(), ids(character));
assert('loot gets none (the statuses are for actors that fight)', buildStatusChips({ registry, actorType: 'loot' }).length === 0);
assert('a status missing from the registry is skipped',
  ids(buildStatusChips({ registry: { moving: registry.moving }, actorType: 'character' })) === 'moving');
assert('no registry, no switches', buildStatusChips({ registry: null, actorType: 'character' }).length === 0);

// ---------------------------------------------------------------------------------------------
// State of a switch
// ---------------------------------------------------------------------------------------------

const withCover = buildStatusChips({ registry, actorType: 'character', activeIds: ['cover'] });
assert('active flag follows the statuses', withCover.find((c) => c.id === 'cover').active === true
  && withCover.filter((c) => c.active).length === 1);
assert('a Set of ids works as well', buildStatusChips({ registry, actorType: 'character', activeIds: new Set(['moving']) })
  .find((c) => c.id === 'moving').active === true);

const resistance = Object.fromEntries(character.map((c) => [c.id, c.resistance]));
assert('resistance of a switch is the table of the shot', HUD_STATE_STATUS_IDS.map((id) => [id, HIT_RESISTANCE_STATES[id] ?? null])
  .every(([id, value]) => resistance[id] === value), resistance);
assert('resistance numbers are 1, 2, 3, 3 and none in HUD order', character.map((c) => c.resistance).join() === '1,2,3,3,');

const dead = buildStatusChips({ registry, actorType: 'character', activeIds: ['dead'] });
const deadReady = dead.find((c) => c.id === STATUS_IDS.COMBAT_READY);
assert('a dead actor cannot be made combat ready', deadReady.disabled === true && deadReady.blockedBy.join() === 'dead', deadReady);
assert('a dead actor cannot dodge either, other switches stay free',
  dead.filter((c) => c.disabled).map((c) => c.id).join() === [STATUS_IDS.COMBAT_READY, STATUS_IDS.DODGING].join());
assert('a blocked status that is on can still be switched off', buildStatusChips({
  registry, actorType: 'character', activeIds: ['dead', 'combatReady'],
}).find((c) => c.id === STATUS_IDS.COMBAT_READY).disabled === false);
assert('a healthy actor has nothing blocked', character.every((c) => !c.disabled && c.blockedBy.length === 0));

// ---------------------------------------------------------------------------------------------
// Dedupe with the effect icons
// ---------------------------------------------------------------------------------------------

assert('an effect that carries a switch status is already shown', isShownAsChip(new Set(['cover']), HUD_STATE_STATUS_IDS));
assert('an effect with other statuses is not', !isShownAsChip(['poison', 'bleeding'], HUD_STATE_STATUS_IDS));
assert('an effect with no statuses is not', !isShownAsChip(null, HUD_STATE_STATUS_IDS) && !isShownAsChip([], HUD_STATE_STATUS_IDS));

// ---------------------------------------------------------------------------------------------
// The number on the pill is the number a shot is judged by
// ---------------------------------------------------------------------------------------------

assert('actor in cover: 3', hitResistanceOfActor({ statuses: new Set(['cover']), system: {} }).value === 3);
assert('moving and in cover: the sum of the two sources', hitResistanceOfActor({ statuses: new Set(['moving', 'cover']), system: {} }).value === 5);
assert('flat modifier is added', hitResistanceOfActor({ statuses: new Set(['cover']), system: { hitResistanceMod: 1 } }).value === 4);
assert('no actor: 0', hitResistanceOfActor(null).value === 0);

// ---------------------------------------------------------------------------------------------
// Localization
// ---------------------------------------------------------------------------------------------

const readLang = (code) => JSON.parse(readFileSync(new URL(`../../lang/${code}.json`, import.meta.url), 'utf8'));
const resolve = (tree, dotted) => dotted.split('.').reduce((node, key) => node?.[key], tree);
for (const code of ['en', 'ru']) {
  const lang = readLang(code);
  for (const key of [
    'SPACEHOLDER.TokenQuickHud.HitResistance',
    'SPACEHOLDER.TokenQuickHud.States',
    'SPACEHOLDER.TokenQuickHud.StatusTooltip',
    'SPACEHOLDER.Combat.EndTurn',
    'SPACEHOLDER.Effect.Blocked',
  ]) {
    const text = resolve(lang, key);
    assert(`${code}: «${key}» is localized`, typeof text === 'string' && text.length > 0, text);
  }
}

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nall passed');
