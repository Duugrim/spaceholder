/**
 * Smoke tests for the look of the turn pick ring. Plain Node, no Foundry globals needed:
 *   node module/helpers/combat/turn-pick-ring.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import {
  PICK_FALLBACK_COLOR,
  PICK_RING,
  parsePickColor,
  pickRingRadius,
  pickRingSegments,
} from './turn-pick-ring.mjs';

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
const deg = (rad) => (rad * 180) / Math.PI;

// ---------------------------------------------------------------------------------------------
// Segments: as many as the starts of the round, whatever is left
// ---------------------------------------------------------------------------------------------

for (const n of [1, 2, 3, 5]) {
  assert(`segments: ${n} start${n > 1 ? 's' : ''} in a round — ${n} segment${n > 1 ? 's' : ''}`, pickRingSegments(n, n).length === n);
}
assert('segments: spending a start does not change their number', pickRingSegments(3, 3).length === 3 && pickRingSegments(3, 2).length === 3
  && pickRingSegments(3, 1).length === 3);
assert('segments: fewer than one in a round is one', pickRingSegments(0, 0).length === 1 && pickRingSegments(-4, 1).length === 1
  && pickRingSegments(Number.NaN, 1).length === 1 && pickRingSegments(undefined, 1).length === 1);
assert('segments: a fraction is cut off', pickRingSegments(2.9, 2.9).length === 2);

const spentCount = (segments) => segments.filter((s) => s.spent).length;
assert('segments: nothing spent: none are spent', spentCount(pickRingSegments(3, 3)) === 0);
assert('segments: a start spent: one segment is spent', spentCount(pickRingSegments(3, 2)) === 1);
assert('segments: two spent', spentCount(pickRingSegments(3, 1)) === 2);
assert('segments: all spent', spentCount(pickRingSegments(3, 0)) === 3);
assert('segments: the spent ones are the last ones, the ones left come first', (() => {
  const s = pickRingSegments(5, 2);
  return s.map((seg) => (seg.spent ? 1 : 0)).join('') === '00111';
})());
assert('segments: more left than there are is all left; a negative number is none', spentCount(pickRingSegments(3, 7)) === 0 && spentCount(pickRingSegments(3, -2)) === 3);
assert('segments: a junk number left counts as none left', spentCount(pickRingSegments(3, Number.NaN)) === 3 && spentCount(pickRingSegments(3, undefined)) === 3);

// ---------------------------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------------------------

assert('geometry: they go round the ring in order, start < end', pickRingSegments(4, 4).every((s, i, all) => s.start < s.end && (i === 0 || s.start > all[i - 1].end)));
assert('geometry: the gap between neighbours is GAP_DEG', (() => {
  const [a, b] = pickRingSegments(3, 3);
  return near(deg(b.start - a.end), PICK_RING.GAP_DEG, 1e-9);
})());
assert('geometry: the ring closes with the same gap', (() => {
  const s = pickRingSegments(3, 3);
  return near(deg((s[0].start + (Math.PI * 2)) - s.at(-1).end), PICK_RING.GAP_DEG, 1e-9);
})());
assert('geometry: one start is an almost whole ring with one gap', (() => {
  const [only] = pickRingSegments(1, 1);
  return near(deg(only.end - only.start), 360 - PICK_RING.GAP_DEG, 1e-9);
})());
assert('geometry: segments are of one size, spent or not', (() => {
  const s = pickRingSegments(5, 2);
  return s.every((seg) => near(seg.end - seg.start, s[0].end - s[0].start));
})());

// Round caps
const cap = (2 * Math.PI) / 180; // a cap that reaches 2° past the end of the line
const capped = pickRingSegments(3, 3, { capRad: cap });
assert('caps: the line is drawn short by the cap at each end', (() => {
  const plain = pickRingSegments(3, 3);
  return near(plain[0].end - plain[0].start, (capped[0].end - capped[0].start) + (2 * cap), 1e-9);
})());
assert('caps: with the caps on, the visible gap is still GAP_DEG', (() => {
  const [a, b] = capped;
  return near(deg((b.start - cap) - (a.end + cap)), PICK_RING.GAP_DEG, 1e-9);
})());
assert('caps: the segments stay centred where they were', (() => {
  const plain = pickRingSegments(3, 3);
  return plain.every((p, i) => near((p.start + p.end) / 2, (capped[i].start + capped[i].end) / 2, 1e-9));
})());
assert('caps: a cap that is too big for the segment is held back, the segment never vanishes', (() => {
  const s = pickRingSegments(40, 40, { capRad: 1 });
  return s.every((seg) => seg.end > seg.start) && s.length === 40;
})());
assert('caps: a negative cap is no cap', near(pickRingSegments(3, 3, { capRad: -1 })[0].start, pickRingSegments(3, 3)[0].start));

// Many starts
assert('many: smaller gaps, a segment never vanishes or overlaps its neighbour', (() => {
  const s = pickRingSegments(40, 40);
  const width = deg(s[0].end - s[0].start);
  return s.length === 40 && width > 0 && width < 360 / 40 && width > 0.5 * (360 / 40) && s.every((seg, i) => i === 0 || seg.start > s[i - 1].end);
})());

// ---------------------------------------------------------------------------------------------
// Radius, colour
// ---------------------------------------------------------------------------------------------

assert('radius: a 1×1 token on a 100 px grid: 75 px (as the old ring)', pickRingRadius({ widthGrid: 1, heightGrid: 1, gridPx: 100 }) === 75);
assert('radius: follows the bigger side', pickRingRadius({ widthGrid: 2, heightGrid: 1, gridPx: 100 }) === 125);
assert('radius: scales with the grid', pickRingRadius({ widthGrid: 1, heightGrid: 1, gridPx: 50 }) === 37.5);
assert('radius: a missing size counts as one cell', pickRingRadius({ gridPx: 100 }) === 75);
assert('colour: #rrggbb', parsePickColor('#3fb68b') === 0x3fb68b && parsePickColor(' #FFAA00 ') === 0xffaa00);
assert('colour: anything else is the fallback', parsePickColor('red') === PICK_FALLBACK_COLOR && parsePickColor('#12') === PICK_FALLBACK_COLOR
  && parsePickColor(undefined) === PICK_FALLBACK_COLOR && parsePickColor('#12345g') === PICK_FALLBACK_COLOR);

// ---------------------------------------------------------------------------------------------
// Look
// ---------------------------------------------------------------------------------------------

assert('look: thinner than the old ring (it was a fifth of the radius)', PICK_RING.LINE + PICK_RING.RIM < 15);
assert('look: hover is brighter and thicker', PICK_RING.ALPHA_HOVER > PICK_RING.ALPHA_IDLE && PICK_RING.HOVER_LINE_BOOST > 1);
assert('look: a spent start is grey and far more transparent than a start left',
  PICK_RING.SPENT_ALPHA < PICK_RING.ALPHA_IDLE / 2 && (() => {
    const c = PICK_RING.SPENT_COLOR;
    const r = (c >> 16) & 0xff; const g = (c >> 8) & 0xff; const b = c & 0xff;
    return Math.max(r, g, b) - Math.min(r, g, b) < 24;
  })());

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nall passed');
