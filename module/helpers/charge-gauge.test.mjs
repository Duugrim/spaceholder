/**
 * Node test: node module/helpers/charge-gauge.test.mjs
 */
import { buildGauge, gaugeLookOf } from './charge-gauge.mjs';

let failed = 0;
function assert(name, ok, details) {
  console.log(`${ok ? 'ok' : 'FAIL'} - ${name}`);
  if (!ok) {
    failed += 1;
    if (details !== undefined) console.log(JSON.stringify(details));
  }
}

const item = (style, color) => ({ system: { gauge: { style, color } } });
const segments = (current, max) => buildGauge({ current, max, look: gaugeLookOf(item('segments', '')) });

assert('nothing is set: solid, the ordinary colour', JSON.stringify(gaugeLookOf({ system: {} }, null)) === '{"style":"solid","color":""}');
assert('the weapon goes before the magazine', gaugeLookOf(item('solid', '#ff0000'), item('segments', '#00ff00')).style === 'solid');
const mixed = gaugeLookOf(item('', '#ff0000'), item('segments', '#00ff00'));
assert('what the weapon leaves out comes from the magazine', mixed.style === 'segments' && mixed.color === '#ff0000', mixed);
assert('an unknown style and a broken colour do not count', JSON.stringify(gaugeLookOf(item('toString', 'red'))) === '{"style":"solid","color":""}');

const solid = buildGauge({ current: 7, max: 28 });
assert('solid: one bar', solid.lanes.length === 1 && solid.lanes[0].percent === 0.25, solid);
assert('nothing to fill', buildGauge({ current: 1, max: 0 }) === null);
assert('more than the top is the top', buildGauge({ current: 9, max: 4 }).lanes[0].percent === 1);

const thirty = segments(10, 30);
assert('30 rounds are 30 ticks in one lane', thirty.lanes.length === 1 && thirty.pitch === 30 && thirty.lanes[0].percent === 0.333, thirty);
const hundred = segments(40, 100);
assert('100 rounds take lanes with 100 ticks in all', hundred.lanes.map((l) => l.slots).join() === '34,34,32', hundred);
assert('the first lanes are filled first', hundred.lanes.map((l) => Math.round(l.percent * l.slots)).join() === '34,6,0', hundred);
const huge = segments(1, 1000);
assert('a huge charge stays within the lanes, a trace of it is a tick', huge.lanes.length === 4 && huge.lanes[0].percent > 0 && huge.pitch <= 34, huge);

if (failed) process.exit(1);
console.log('\nAll charge gauge tests passed');
