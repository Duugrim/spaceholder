/**
 * Smoke tests for the look of the aiming arcs. Plain Node, no Foundry globals needed:
 *   node module/helpers/aiming-arc-style.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import { ARC_STYLE, arcSegments, arcSlices } from './aiming-arc-style.mjs';

let failed = 0;

function assert(label, cond, detail) {
  if (cond) {
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ---------------------------------------------------------------------------------------------
// Segments
// ---------------------------------------------------------------------------------------------

const zones = [1, 6, 18, 30, 36]; // crit, then the standard four
const segments = arcSegments({ zones, visiblePerSideDeg: 180 });
const side = (s) => segments.filter((seg) => seg.side === s);

assert('segments: every zone on both shoulders', segments.length === 10 && side(1).length === 5 && side(-1).length === 5);
assert('segments: the zones follow in order from the axis outwards', side(1).every((seg, i) => seg.zone === i));
assert('segments: no gaps — every zone starts where the previous one ends',
  side(1).every((seg, i, all) => i === 0 || near(seg.from, all[i - 1].to)) && side(-1).every((seg, i, all) => i === 0 || near(seg.to, all[i - 1].from)));
assert('segments: the first zone starts at the axis, so the two halves meet', side(1)[0].from === 0 && side(-1)[0].to === 0);
assert('segments: every zone is as wide as the zone says', side(1).every((seg, i) => near(seg.sweep, zones[i])) && side(-1).every((seg, i) => near(seg.sweep, zones[i])));
assert('segments: the shoulders mirror each other', side(1).every((seg, i) => near(seg.from, -side(-1)[i].to) && near(seg.to, -side(-1)[i].from)));
assert('segments: from < to, mid in the middle', segments.every((seg) => seg.from < seg.to && near(seg.mid, (seg.from + seg.to) / 2) && near(seg.sweep, seg.to - seg.from)));
assert('segments: the whole fan is the sum of the zones', near(Math.max(...segments.map((s) => s.to)) - Math.min(...segments.map((s) => s.from)), 2 * 91));

assert('segments: only the outermost zone of each shoulder is marked', side(1).filter((s) => s.outer).length === 1 && side(-1).filter((s) => s.outer).length === 1
  && side(1).at(-1).outer && side(-1).at(-1).outer);
assert('segments: a shoulder cut to the visible angle ends at it, the zone it ends in is the outer one', (() => {
  const cut = arcSegments({ zones, visiblePerSideDeg: 30 });
  const right = cut.filter((seg) => seg.side === 1);
  return near(right.at(-1).to, 30) && right.at(-1).outer && right.filter((s) => s.outer).length === 1;
})());
assert('segments: the zone that crosses the limit is cut at it', arcSegments({ zones: [10, 10], visiblePerSideDeg: 15 })
  .filter((seg) => seg.side === 1).map((seg) => seg.sweep).join() === '10,5');
assert('segments: a dead zone all the way is nothing', arcSegments({ zones, visiblePerSideDeg: 0 }).length === 0);
assert('segments: zero-width zones are skipped but keep their number', (() => {
  const cut = arcSegments({ zones: [0, 8, 0, 8], visiblePerSideDeg: 90 }).filter((seg) => seg.side === 1);
  return cut.map((seg) => seg.zone).join() === '1,3' && near(cut[1].from, cut[0].to);
})());
assert('segments: no zones, no arcs', arcSegments({ zones: [], visiblePerSideDeg: 90 }).length === 0);
assert('segments: a single zone is the outer one', arcSegments({ zones: [20], visiblePerSideDeg: 90 }).every((seg) => seg.outer));

// ---------------------------------------------------------------------------------------------
// The arc as it is seen
// ---------------------------------------------------------------------------------------------

const colors = [0x9b59ff, 0x46d36a, 0xf0d04a, 0xf39c3d, 0xe05252];
const [purple, green, yellow, orange, red] = colors;
const seenAt = (level, widths = zones) => arcSlices({ zones: widths, visiblePerSideDeg: 180, colors, level }).filter((s) => s.from >= 0);
const colorAt = (level, deg, widths) => seenAt(level, widths).find((s) => s.from <= deg && deg < s.to)?.color;
const pure = (level, widths) => colors.filter((color) => seenAt(level, widths).some((s) => s.color === color));

assert('seen: without skill there is no arc', arcSlices({ zones, visiblePerSideDeg: 180, colors, level: 0 }).length === 0);
for (let level = 1; level <= 10; level += 1) {
  const slices = seenAt(level);
  assert(`seen at ${level}: edge to edge over the whole reach`, near(slices[0].from, 0) && near(slices.at(-1).to, 91)
    && slices.every((s, i) => s.from < s.to && (i === 0 || near(s.from, slices[i - 1].to))));
  assert(`seen at ${level}: fades outwards smoothly to nothing`, slices[0].alpha === 1 && slices.at(-1).alpha < 0.01
    && slices.every((s, i) => i === 0 || (slices[i - 1].alpha - s.alpha >= 0 && slices[i - 1].alpha - s.alpha < 0.1)));
}
assert('seen: the shoulders mirror each other', (() => {
  const both = arcSlices({ zones, visiblePerSideDeg: 180, colors, level: 4 });
  const left = both.filter((s) => s.to <= 0);
  return left.length === both.length / 2 && seenAt(4).every((s, i) => near(s.from, -left[i].to) && s.color === left[i].color);
})());
assert('seen at 1: one plain colour', seenAt(1).every((s) => s.color === ARC_STYLE.PLAIN_COLOR));
assert('seen at 2: green into orange', pure(2).join() === [green, orange].join() && ![green, orange].includes(colorAt(2, 7.5)));
assert('seen at 3: a clear green, yellow into orange', pure(3).join() === [green, yellow, orange].join()
  && colorAt(3, 6.9) === green && colorAt(3, 7.1) === yellow && ![yellow, orange].includes(colorAt(3, 25)));
assert('seen at 4: orange into red', colorAt(4, 24.9) === yellow && colorAt(4, 25.1) === orange && ![orange, red].includes(colorAt(4, 55.2)));
assert('seen at 5: every ordinary zone is clear, no crit zone yet', colorAt(5, 54.9) === orange && colorAt(5, 55.1) === red && !pure(5).includes(purple));
const wide = [10, 10, 18, 30, 36];
assert('seen from 6: the crit zone, its border clearer with every level', [6, 7, 8, 9].every((level) => pure(level, wide).includes(purple)
  && ![purple, green].includes(colorAt(level, 9.9, wide))) && colorAt(6, 7, wide) !== purple && colorAt(9, 7, wide) === purple);
assert('seen at 10: everything is clear', colorAt(10, 9.9, wide) === purple && colorAt(10, 10.1, wide) === green && seenAt(10).filter((s) => s.alpha === 1).length === 4);
assert('seen from the hip: no green to see', !pure(3, [0, 0, 24, 30, 36]).includes(green) && pure(2, [0, 0, 24, 30, 36]).join() === `${orange}`);

assert('look: translucent, as it was', ARC_STYLE.ALPHA === 0.56);
assert('look: the old thickness is kept, and the old distance from the token at zoom 1 (a 100 px token: 50 + 50 = its size)',
  ARC_STYLE.THICKNESS === 44 && ARC_STYLE.GAP === 50);

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
