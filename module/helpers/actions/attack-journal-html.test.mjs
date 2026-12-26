/**
 * Smoke tests for the attack row of the chat journal: the rows of hits and misses, the AP written in them, the way
 * into the penetration view. Runs in plain Node with stubbed `game` / `foundry`
 * globals (English strings come from lang/en.json, so keys and placeholders are checked too). Execute with:
 *   node module/helpers/actions/attack-journal-html.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import { readFileSync } from 'node:fs';
import { addModeSwitch, addShot, createAttackLog } from '../weapon/attack-log.mjs';
import { MAX_HITS_SHOWN } from './attack-journal-html.mjs';

const lang = JSON.parse(readFileSync(new URL('../../../lang/en.json', import.meta.url), 'utf8'));
const lookup = (key) => key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), lang);

globalThis.foundry = {
  utils: {
    escapeHTML: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
  },
};
globalThis.game = {
  i18n: {
    localize: (key) => lookup(key) ?? key,
    format: (key, data) => {
      const template = lookup(key);
      if (typeof template !== 'string') return key;
      return template.replace(/\{(\w+)\}/g, (_, name) => String(data?.[name] ?? ''));
    },
  },
};

const { renderAttackRowHtml } = await import('./attack-journal-html.mjs');

let failed = 0;

function assert(label, cond, detail) {
  if (cond) {
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

const renderApChip = (ap) => `<span class="chip">${ap}</span>`;
const render = (log, extra = {}) => renderAttackRowHtml({ id: log.id, kind: 'attack', label: 'Attack: AK-74', attack: log, ...extra }, { renderApChip });

/** The rows of the hits and misses: attributes, the text, the AP written in the row. */
const rows = (html) => [...html.matchAll(/<li class="spaceholder-action-journal__hit([^"]*)"([^>]*)>[^]*?hit-part">([^<]*)<[^]*?hit-ap">([^<]*)</g)]
  .map((m) => ({ miss: m[1].includes('--miss'), attrs: m[2], part: m[3], ap: m[4] }));
const attr = (attrs, name) => attrs.match(new RegExp(` ${name}="([^"]*)"`))?.[1];
const opens = (html) => rows(html).map((r) => attr(r.attrs, 'data-shot-id'));
const chip = (html) => Number(html.match(/class="chip">(\d+)</)?.[1]);

const hit = (name, over = {}) => ({
  tokenUuid: `Token.${name}`, name, kind: 'line', outcome: 'hit', clock: 3, centrality: 0.82, energyScale: 1,
  quality: 'full', qualityLabel: 'full hit', partName: 'Torso', damage: [{ type: 'ballistic', amount: 12 }], ...over,
});

/* -------------------------------------------- */
/*  A burst: several shots                      */
/* -------------------------------------------- */

const log = createAttackLog({ weapon: { name: 'AK-74' }, lineName: 'Barrel', modeName: 'Burst', fireMode: 'burst' });
addShot(log, {
  apCost: 15, baseApCost: 20, ids: ['shot_1a'],
  luck: { zone: 'green', zoneLabel: 'Green zone', confidence: 5, clamped: false },
  spread: { deltaDeg: 0.4, maxDeg: 1.5 },
  impacts: [hit('Orc <b>Boss</b>', { shotId: 'shot_1a' })],
});
addShot(log, {
  apCost: 6, baseApCost: 8, ids: ['shot_2a', 'shot_2b'],
  passes: ['Crate · confidence 1 (Red zone) is not above resistance 1 (in combat) — flies past'],
  impacts: [hit('Orc <b>Boss</b>', { shotId: 'shot_2a' }), hit('Orc <b>Boss</b>', { shotId: 'shot_2a', clock: 12, crit: true, picked: true }), hit('Bandit', { shotId: 'shot_2b', kind: 'area', outcome: 'area', queued: true })],
});
addShot(log, { apCost: 6, baseApCost: 8, ids: ['shot_3a'], luck: { zone: 'red', zoneLabel: 'Red zone', confidence: 1, clamped: false }, impacts: [] });

const html = render(log);
const burst = rows(html);

assert('the row is an attack row with the label', html.includes('spaceholder-action-journal__row--attack') && html.includes('Attack: AK-74'));
assert('the AP chip carries the total', chip(html) === 27, html.match(/chip">\d+/g));
assert('the summary line has the mode and the totals', html.includes('Barrel / Burst · Shots: 3 · Hits: 4'), html.match(/attack-meta">[^<]*/)?.[0]);
assert('targets: names escaped, hit counts shown',
  html.includes('Orc &lt;b&gt;Boss&lt;/b&gt;') && !html.includes('<b>Boss</b>') && html.includes('×3') && html.includes('Bandit') && html.includes('×1'));
assert('the dump of the hits and of the shots is not in the journal (it is in the penetration view)',
  !/centrality|energy ×|o'clock|Spread|Confidence|flies past|picked|Show hits|Shot \d+ ·/i.test(html), html.match(/centrality|energy ×|o'clock|Spread|Confidence|flies past|picked|Show hits|Shot \d+ ·/i));
assert('nothing of the attack unfolds: no chevron, no list of shots, no panel, no button in the row',
  !/chevron|attack-shot|Show shots|data-collapsed|data-target|sh-journal-toggle-panel|fa-layer-group|<button/.test(html), html.match(/chevron|attack-shot|Show shots|data-collapsed|data-target|sh-journal-toggle-panel|fa-layer-group|<button/));
assert('a row for every hit, then a row for the shot that hit nothing',
  burst.map((r) => r.part).join('|') === 'Torso|Torso|Torso|Torso|Miss · shot 3', burst.map((r) => r.part));
assert('the AP of a shot stands once, in the first row of its hits; a shot with no hits has a row of its own',
  burst.map((r) => r.ap).join('|') === '15|6|||6', burst.map((r) => r.ap));
assert('the AP of the rows adds up to the total of the attack', burst.reduce((sum, r) => sum + (Number(r.ap) || 0), 0) === chip(html));
assert('every row opens the penetration view of its shot, named by the first ray of the shot (a shot of several rays is one view)',
  JSON.stringify(opens(html)) === JSON.stringify(['shot_1a', 'shot_2a', 'shot_2a', 'shot_2a', 'shot_3a']), opens(html));
assert('a row that opens is a button for the keyboard too', burst.every((r) => attr(r.attrs, 'role') === 'button' && attr(r.attrs, 'tabindex') === '0' && attr(r.attrs, 'data-action') === 'sh-journal-open-penetration'));
assert('the miss row is framed by the zone of its shot and says so in the tooltip',
  attr(burst[4].attrs, 'data-zone') === 'red' && attr(burst[4].attrs, 'title') === 'Red zone · Missed' && burst[4].miss, burst[4]);
assert('panel ids are unique', (() => {
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  return new Set(ids).size === ids.length;
})());

/* -------------------------------------------- */
/*  One shot, and shots with no ray to open     */
/* -------------------------------------------- */

{
  const single = createAttackLog({ weapon: { name: 'Pistol' } });
  addShot(single, { apCost: 12, ids: ['shot_only'], impacts: [hit('Guard', { shotId: 'shot_only' })] });
  const out = render(single);
  assert('one shot: its one row opens the view and carries the AP', JSON.stringify(opens(out)) === JSON.stringify(['shot_only']) && rows(out)[0].ap === '12', rows(out));
  assert('one shot: the summary is still there', out.includes('Shots: 1 · Hits: 1') && out.includes('Guard') && out.includes('×1'));

  const older = createAttackLog({ weapon: { name: 'Pistol' } });
  addShot(older, { apCost: 12, tracks: [{ v: 1, shotId: 'shot_old', groups: [{ kind: 'wall', stages: [{ kind: 'wall', verdict: 'hold', name: 'W', items: [] }] }] }], impacts: [] });
  assert('an entry without ids is opened by the ray of its track', JSON.stringify(opens(render(older))) === JSON.stringify(['shot_old']), opens(render(older)));

  const bare = createAttackLog({ weapon: { name: 'Pistol' } });
  addShot(bare, { apCost: 12, impacts: [] });
  const bareRows = rows(render(bare));
  assert('an entry with no ray at all is a plain row: listed, with its AP, not a button',
    bareRows.length === 1 && bareRows[0].ap === '12' && attr(bareRows[0].attrs, 'data-action') === undefined && attr(bareRows[0].attrs, 'role') === undefined, bareRows);
}

/* -------------------------------------------- */
/*  Hit rows: the body part, painted            */
/* -------------------------------------------- */

{
  const painted = createAttackLog({ weapon: { name: 'Rifle' } });
  addShot(painted, { apCost: 10, ids: ['s1'], impacts: [
    hit('Orc', { shotId: 's1', zone: 'purple', quality: 'crit', crit: true, partName: 'Head', body: { stage: 'destroyed' } }),
    hit('Orc', { shotId: 's1', zone: 'yellow', quality: 'glancing', energyScale: 0.35, partName: 'Left <arm>', body: { stage: 'wound', share: 0.4 } }),
    hit('Orc', { shotId: 's1', zone: 'red', quality: 'full', partName: 'Torso', body: { stage: 'blocked' } }),
    hit('Bandit', { shotId: 's1', quality: 'full', partName: '', queued: true }),
  ] });
  const out = render(painted);
  const r = rows(out);
  assert('one painted row per hit, in the order of the hits, the body part as the text',
    r.map((x) => x.part).join('|') === 'Head|Left &lt;arm&gt;|Torso|—', r.map((x) => x.part));
  assert('the part name is escaped', !out.includes('Left <arm>'));
  assert('a bullseye in the purple zone that destroyed the part',
    attr(r[0].attrs, 'data-zone') === 'purple' && attr(r[0].attrs, 'data-aim') === 'crit' && attr(r[0].attrs, 'data-result') === 'destroyed', r[0]);
  assert('a glancing hit carries the share of the energy and the wound the share of the HP, as ramp positions',
    attr(r[1].attrs, 'data-aim') === 'ramp' && attr(r[1].attrs, 'style') === '--aim-t:0.35;--result-t:0.4', r[1]);
  assert('a full hit that was stopped has no ramp positions',
    attr(r[2].attrs, 'data-aim') === 'full' && attr(r[2].attrs, 'data-result') === 'blocked' && attr(r[2].attrs, 'style') === undefined, r[2]);
  assert('a hit with no zone and no part yet is still a row (waits for the GM)',
    attr(r[3].attrs, 'data-zone') === undefined && attr(r[3].attrs, 'data-result') === 'pending', r[3]);
  assert('the title reads the colours in words: the zone, the aim, the result',
    attr(r[1].attrs, 'title') === 'Yellow zone · Glancing: 35% of the energy · Wound: 40% of the part\'s HP lost', attr(r[1].attrs, 'title'));
  assert('every hit row has the two halves of the background; the frame is a style, not an inline border',
    (out.match(/hit-fill--aim/g) ?? []).length === 4 && (out.match(/hit-fill--result/g) ?? []).length === 4 && !out.includes('style="border'));
}

/* -------------------------------------------- */
/*  A long list                                 */
/* -------------------------------------------- */

{
  const many = createAttackLog({ weapon: { name: 'SMG' } });
  const impacts = Array.from({ length: MAX_HITS_SHOWN + 3 }, (_, i) => hit('Orc', { shotId: 'm1', quality: 'full', partName: `Part ${i + 1}`, body: { stage: 'wound', share: 0.1 } }));
  addShot(many, { apCost: 10, ids: ['m1'], impacts });
  const out = render(many);
  const r = rows(out);
  assert('a long list of hits: the first ones are open, the rest are in a collapsed panel',
    r.length === MAX_HITS_SHOWN + 3 && out.includes('attack-panel" id="sh-attack-') && (out.match(/data-collapsed="1"/g) ?? []).length === 1, r.length);
  const button = out.match(/class="spaceholder-action-journal__more" data-action="sh-journal-toggle-panel" data-target="([^"]+)" aria-expanded="false" title="([^"]+)">([^<]+)</);
  assert('the button names the panel and says how many are left', !!button && out.includes(`id="${button[1]}"`) && button[3] === '3 more' && button[2] === 'Show the rest of the hits', button);
  assert('the rest sit after the open ones in the same order',
    r[MAX_HITS_SHOWN].part === `Part ${MAX_HITS_SHOWN + 1}` && r[MAX_HITS_SHOWN - 1].part === `Part ${MAX_HITS_SHOWN}`);
  assert('a short list has no button', !html.includes('spaceholder-action-journal__more'));
}
{
  // The AP of a shot is on screen whenever a hit of it is: a shot whose hit on a target waits behind the
  // button, but that has another hit in view, is written there.
  const split = createAttackLog({ weapon: { name: 'SMG' } });
  addShot(split, { apCost: 9, ids: ['a1'], impacts: Array.from({ length: MAX_HITS_SHOWN }, () => hit('Orc', { shotId: 'a1' })) });
  addShot(split, { apCost: 4, ids: ['b1'], impacts: [hit('Orc', { shotId: 'b1', partName: 'Hidden' }), hit('Bandit', { shotId: 'b1', partName: 'Seen' })] });
  const r = rows(render(split));
  assert('the AP of a shot is written in a row that is in view when it can be',
    r.find((x) => x.part === 'Seen').ap === '4' && r.find((x) => x.part === 'Hidden').ap === '', r.map((x) => `${x.part}:${x.ap}`));
  const lonely = createAttackLog({ weapon: { name: 'SMG' } });
  addShot(lonely, { apCost: 9, ids: ['a1'], impacts: Array.from({ length: MAX_HITS_SHOWN }, () => hit('Orc', { shotId: 'a1' })) });
  addShot(lonely, { apCost: 4, ids: ['b1'], impacts: [hit('Orc', { shotId: 'b1', partName: 'Hidden' })] });
  assert('…and in the hidden one when it has none in view (the total is still on the row)', rows(render(lonely)).find((x) => x.part === 'Hidden').ap === '4');
}

/* -------------------------------------------- */
/*  Confidence against resistance, covers       */
/* -------------------------------------------- */

{
  const judged = createAttackLog({ weapon: { name: 'Rifle' } });
  addShot(judged, { apCost: 10, ids: ['c1'], impacts: [hit('Orc', { check: { confidence: 3, resistance: 2, why: 'moving 2' } })], misses: [
    { tokenUuid: 'Token.Orc', name: 'Orc', check: { confidence: 3, resistance: 4, why: 'moving 4' } },
    { tokenUuid: 'Token.Elf', name: 'Elf', check: { confidence: 3, resistance: 4, why: 'moving 4' } },
    { tokenUuid: 'Token.Elf', name: 'Elf', check: { confidence: 3, resistance: 4, why: 'moving 4' } },
  ] });
  addShot(judged, { apCost: 5, ids: ['c2'], impacts: [], misses: [{ tokenUuid: 'Token.Orc', name: 'Orc', part: 'Leg', cover: 'Crate', check: { confidence: 3, resistance: 3, why: 'in cover 3', byCover: true } }] });
  addShot(judged, { apCost: 5, ids: ['c3'], impacts: [hit('Orc', { hard: true, cover: '', check: { confidence: 1, resistance: 1, why: 'combat ready 1' } })] });
  const out = render(judged);
  const r = rows(out);
  const checks = [...out.matchAll(/hit-check">(.*?)<\/span>/g)].map((m) => m[1].replace(/<[^>]*>/g, ''));
  const notes = [...out.matchAll(/hit-note">([^<]*)</g)].map((m) => m[1]);
  assert('hits and misses show the confidence, the resistance and the sign', checks.join('|') === '3 &gt; 2|1 = 1|3 &lt; 4|3 = 3', checks);
  assert('a token flown past is named once; one that was hit all the same is not a miss; the AP is not written twice',
    r.map((x) => `${x.part}:${x.ap}`).join('|') === 'Torso:10|Torso:5|Miss: Elf:|Miss: Orc:5', r.map((x) => `${x.part}:${x.ap}`));
  assert('under the row: what the resistance is made of, a hard hit, the cover',
    notes.join('|') === 'moving 2|only just · combat ready 1 · went through the cover &quot;Cover&quot;|moving 4|in cover 3 · stuck in the cover &quot;Crate&quot;', notes);
  assert('the title says what came of the numbers', attr(r[2].attrs, 'title') === 'Confidence 3 is below resistance 4: a miss', attr(r[2].attrs, 'title'));
}

/* -------------------------------------------- */
/*  Misses, nested, empty                       */
/* -------------------------------------------- */

{
  const miss = createAttackLog({ weapon: { name: 'Pistol' } });
  addShot(miss, { apCost: 12, ids: ['shot_miss'], impacts: [] });
  const out = render(miss);
  assert('no hits: a row for the shot instead of a bare "no hits"; it opens the view (the arc, what it flew past)',
    rows(out).length === 1 && rows(out)[0].part === 'Miss · shot 1' && !out.includes('No hits') && opens(out).join() === 'shot_miss', rows(out));
}
{
  const misses = createAttackLog({ weapon: { name: 'SMG' } });
  for (let i = 0; i < MAX_HITS_SHOWN + 2; i += 1) addShot(misses, { apCost: 3, ids: [`miss${i}`], impacts: [] });
  const out = render(misses);
  assert('a long run of misses is cut like a long list of hits', rows(out).length === MAX_HITS_SHOWN + 2 && out.includes('2 more') && chip(out) === 3 * (MAX_HITS_SHOWN + 2));
}
{
  assert('a nested row (reaction) gets the nested class', renderAttackRowHtml({ id: 'x', kind: 'attack', label: 'A', attack: log }, { nested: true, renderApChip }).includes('row--nested'));
  const many = createAttackLog({ weapon: { name: 'SMG' } });
  addShot(many, { apCost: 10, ids: ['m1'], impacts: Array.from({ length: MAX_HITS_SHOWN + 1 }, () => hit('Orc', { shotId: 'm1' })) });
  assert('the row id is part of the panel ids (several attacks in one message stay apart)', render(many, { id: 'reaction-1' }).includes('id="sh-attack-reaction-1-more-0"'));
}
{
  const out = renderAttackRowHtml({ id: 'e', kind: 'attack', label: 'Empty', attack: createAttackLog() }, { renderApChip });
  assert('an empty log says no hits and renders no rows', out.includes('No hits') && rows(out).length === 0 && !out.includes('data-target'));
  const broken = renderAttackRowHtml({ id: 'b', kind: 'attack', label: 'No attack' }, { renderApChip });
  assert('a line with no attack data does not throw', broken.includes('No attack'));
}

{
  const mixed = createAttackLog({ weapon: { name: 'AR' }, modeName: 'Single' });
  addShot(mixed, { at: 10, apCost: 10, ids: ['x1'], impacts: [hit('Orc', { shotId: 'x1' })] });
  addModeSwitch(mixed, { at: 20, modeName: 'Burst <b>', apCost: 2 });
  addShot(mixed, { at: 30, apCost: 5, ids: ['x2'], impacts: [hit('Orc', { shotId: 'x2' })] });
  const list = rows(render(mixed));
  assert('a change of the mode has a row between the shots, its AP on the right', list.map((r) => r.ap).join('|') === '10|2|5' && list[1].part.includes('Burst &lt;b&gt;'), list);
  assert('the row of a change opens nothing, the total has its AP', !attr(list[1].attrs, 'data-action') && chip(render(mixed)) === 17);
}

if (failed > 0) {
  console.log(`\n${failed} test(s) failed`);
  process.exit(1);
}
console.log('\nAll attack-journal-html tests passed');
