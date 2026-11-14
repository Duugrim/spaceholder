/**
 * Smoke tests for the look of the aiming arcs. Plain Node, no Foundry globals needed:
 *   node module/helpers/aiming-arc-style.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import { ARC_STYLE, arcSegments, fadeSlices } from './aiming-arc-style.mjs';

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
// Fade
// ---------------------------------------------------------------------------------------------

const red = side(1).at(-1);
const slices = fadeSlices(red);
assert('fade: slices lie edge to edge over the whole zone', near(slices[0].from, red.from) && near(slices.at(-1).to, red.to)
  && slices.every((s, i) => i === 0 || near(s.from, slices[i - 1].to)));
assert('fade: from near the axis outwards the opacity only falls', slices.every((s, i) => i === 0 || s.alpha < slices[i - 1].alpha));
assert('fade: it starts almost full and ends almost nothing', slices[0].alpha > 0.99 && slices.at(-1).alpha < 0.01, [slices[0].alpha, slices.at(-1).alpha]);
assert('fade: the opacity stays within [0, 1]', slices.every((s) => s.alpha >= 0 && s.alpha <= 1));
assert('fade: smooth — no step between neighbours bigger than a tenth', slices.every((s, i) => i === 0 || (slices[i - 1].alpha - s.alpha) < 0.1));
assert('fade: it is the zone that is cut, not the angles shifted (36° in about one-degree slices)', slices.length === 36);
assert('fade: a narrow zone still gets the minimum number of slices', fadeSlices({ side: 1, from: 0, to: 2, sweep: 2 }).length === ARC_STYLE.FADE_MIN_SLICES);
assert('fade: a wide zone is capped', fadeSlices({ side: 1, from: 0, to: 300, sweep: 300 }).length === ARC_STYLE.FADE_MAX_SLICES);
assert('fade: on the other shoulder the near end is at the axis too', (() => {
  const left = side(-1).at(-1);
  const sl = fadeSlices(left);
  return sl[0].alpha > 0.99 && near(sl[0].to, left.to) && near(sl.at(-1).from, left.from) && sl.every((s) => s.from < s.to);
})());

// ---------------------------------------------------------------------------------------------
// Look
// ---------------------------------------------------------------------------------------------

assert('look: translucent, as it was', ARC_STYLE.ALPHA === 0.56);
assert('look: the old thickness is kept, and the old distance from the token at zoom 1 (a 100 px token: 50 + 50 = its size)',
  ARC_STYLE.THICKNESS === 44 && ARC_STYLE.GAP === 50);

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nall passed');
