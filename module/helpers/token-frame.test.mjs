/**
 * Smoke tests for the token selection frame and the effect strip. Plain Node, no Foundry globals needed:
 *   node module/helpers/token-frame.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import {
  FRAME,
  easeOutCubic,
  factionColorOf,
  frameArcs,
  frameClearance,
  targetArrows,
  frameDuration,
  frameGeometry,
  frameTarget,
  parseCssColor,
  roundShapeOf,
} from './token-frame.mjs';
import { STRIP_MIN_CAPACITY, STRIP_TILE_PX, layoutEffectStrip } from './token-effect-strip.mjs';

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
// Where the frame is headed
// ---------------------------------------------------------------------------------------------

assert('selected: fully open', frameTarget({ controlled: true }) === 1);
assert('selected and hovered: still fully open', frameTarget({ controlled: true, hover: true }) === 1);
assert('hovered only: part way', frameTarget({ hover: true }) === FRAME.HOVER_OPEN && FRAME.HOVER_OPEN > 0 && FRAME.HOVER_OPEN < 1);
assert('neither: hidden', frameTarget({}) === 0 && frameTarget() === 0);
assert('a secret token shows no frame even when selected', frameTarget({ controlled: true, hover: true, secret: true }) === 0);

assert('landing on a selected token takes the longest', frameDuration(0, 1) === FRAME.SELECT_MS && frameDuration(0.55, 1) === FRAME.SELECT_MS);
assert('letting go is quicker than landing', frameDuration(1, 0) === FRAME.RELEASE_MS && FRAME.RELEASE_MS < FRAME.SELECT_MS);
assert('hover in is the quickest', frameDuration(0, FRAME.HOVER_OPEN) === FRAME.HOVER_MS && FRAME.HOVER_MS < FRAME.RELEASE_MS);
assert('hover out is a release', frameDuration(FRAME.HOVER_OPEN, 0) === FRAME.RELEASE_MS);
assert('easing starts at 0, ends at 1, is front-loaded', easeOutCubic(0) === 0 && easeOutCubic(1) === 1 && easeOutCubic(0.5) > 0.5);
assert('easing stays on [0, 1]', easeOutCubic(-3) === 0 && easeOutCubic(7) === 1);

// ---------------------------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------------------------

const closed = frameGeometry({ width: 100, height: 100, open: 1, lineWidth: 3 });
const hover = frameGeometry({ width: 100, height: 100, open: FRAME.HOVER_OPEN, lineWidth: 3 });
const gone = frameGeometry({ width: 100, height: 100, open: 0, lineWidth: 3 });

assert('four corners of three points each', closed.corners.length === 4 && closed.corners.every((c) => c.length === 3));
assert('selected: the stroke touches the token (centre line half a line width out)',
  near(closed.offset, 1.5) && closed.corners[0][1][0] === -1.5 && closed.corners[0][1][1] === -1.5);
assert('selected: fully opaque; hidden: transparent', closed.alpha === 1 && gone.alpha === 0);
assert('hovered: half way in alpha', near(hover.alpha, FRAME.HOVER_OPEN));
assert('the brackets are further out the less open they are', gone.offset > hover.offset && hover.offset > closed.offset);
assert('hidden: they start FLY_SHARE of the token off (capped)', near(gone.offset, 1.5 + 35), gone.offset);
assert('arm: 22% of the side', near(closed.arm, 22));
assert('arm: not shorter than ARM_MIN on a tiny token', frameGeometry({ width: 20, height: 20, open: 1, lineWidth: 3 }).arm === FRAME.ARM_MIN);
assert('arm: not longer than ARM_MAX on a huge token', frameGeometry({ width: 500, height: 500, open: 1, lineWidth: 3 }).arm === FRAME.ARM_MAX);
assert('the flight is capped on a huge token', near(frameGeometry({ width: 500, height: 500, open: 0, lineWidth: 3 }).offset, 1.5 + FRAME.FLY_MAX));
assert('the UI scale scales the arm limits', frameGeometry({ width: 100, height: 100, open: 1, lineWidth: 3, uiScale: 2 }).arm === 2 * FRAME.ARM_MIN
  && frameGeometry({ width: 500, height: 500, open: 1, lineWidth: 3, uiScale: 2 }).arm === 2 * FRAME.ARM_MAX);

const [tl, tr, bl, br] = closed.corners;
assert('top left: arms go down and right from the corner', tl[0][0] === tl[1][0] && tl[0][1] > tl[1][1] && tl[2][1] === tl[1][1] && tl[2][0] > tl[1][0]);
assert('bottom right: arms go up and left from the corner', br[0][1] === br[1][1] && br[0][0] < br[1][0] && br[2][0] === br[1][0] && br[2][1] < br[1][1]);
assert('the corners are the corners of one rectangle', tl[1][0] === bl[1][0] && tr[1][0] === br[1][0] && tl[1][1] === tr[1][1] && bl[1][1] === br[1][1]);
assert('the rectangle is symmetric about the token',
  near(tl[1][0] + tr[1][0], 100) && near(tl[1][1] + bl[1][1], 100));
assert('a wide token gets a wide rectangle',
  near(frameGeometry({ width: 200, height: 100, open: 1, lineWidth: 3 }).corners[1][1][0], 201.5));
assert('open beyond [0, 1] is clamped', frameGeometry({ width: 100, height: 100, open: 4, lineWidth: 3 }).alpha === 1
  && frameGeometry({ width: 100, height: 100, open: -2, lineWidth: 3 }).alpha === 0);

// ---------------------------------------------------------------------------------------------
// Round tokens: arcs
// ---------------------------------------------------------------------------------------------

const polylineLength = (points) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
const circle = { cx: 50, cy: 50, a: 50, b: 50 };
const ring = frameArcs({ ...circle, open: 1, lineWidth: 3 });
const ringHover = frameArcs({ ...circle, open: FRAME.HOVER_OPEN, lineWidth: 3 });
const ringGone = frameArcs({ ...circle, open: 0, lineWidth: 3 });
const distFromCentre = (p, c = circle) => Math.hypot(p[0] - c.cx, p[1] - c.cy);

assert('shape: a circle of Foundry (centre and radius)', JSON.stringify(roundShapeOf({ type: 2, x: 50, y: 50, radius: 50 })) === JSON.stringify(circle));
assert('shape: an ellipse of Foundry (centre and half-extents)', JSON.stringify(roundShapeOf({ type: 3, x: 80, y: 50, width: 80, height: 50 }))
  === JSON.stringify({ cx: 80, cy: 50, a: 80, b: 50 }));
assert('shape: a rectangle, a hex and nothing are not round', roundShapeOf({ type: 1, x: 0, y: 0, width: 100, height: 100 }) === null
  && roundShapeOf({ type: 0, points: [] }) === null && roundShapeOf(null) === null && roundShapeOf(undefined) === null);

assert('arcs: four, of the same number of points each', ring.arcs.length === 4 && ring.arcs.every((arc) => arc.length === FRAME.ARC_POINTS));
assert('arcs: selected, they hug the outline (the stroke touches the token, half a line width out)',
  ring.arcs.flat().every((p) => near(distFromCentre(p), 50 + 1.5, 1e-9)), ring.arcs[0][0]);
assert('arcs: open 0 is a flight further out, the same as the corners fly', near(distFromCentre(ringGone.arcs[0][3]), 50 + 1.5 + 35, 1e-9));
assert('arcs: hovered is between', distFromCentre(ringHover.arcs[0][3]) > distFromCentre(ring.arcs[0][3])
  && distFromCentre(ringHover.arcs[0][3]) < distFromCentre(ringGone.arcs[0][3]));
assert('arcs: offset, alpha and arm are the ones of the corners', (() => {
  const corners = frameGeometry({ width: 100, height: 100, open: FRAME.HOVER_OPEN, lineWidth: 3 });
  return corners.offset === ringHover.offset && corners.alpha === ringHover.alpha && corners.arm === ringHover.arm;
})());
assert('arcs: each is as long as the two arms of a bracket (within the polyline error)',
  ring.arcs.every((arc) => Math.abs(polylineLength(arc) - (2 * ring.arm)) < 0.02 * 2 * ring.arm), ring.arcs.map(polylineLength));
assert('arcs: they sit on the diagonals — top left is up and to the left of the centre, bottom right down and to the right', (() => {
  const mid = (arc) => arc[Math.floor(arc.length / 2)];
  const [tl, tr, bl, br] = ring.arcs.map(mid);
  return tl[0] < 50 && tl[1] < 50 && tr[0] > 50 && tr[1] < 50 && bl[0] < 50 && bl[1] > 50 && br[0] > 50 && br[1] > 50;
})());
assert('arcs: the ends of an arc are mirror images about its diagonal (circle, top left: x and y swap)', (() => {
  const arc = ring.arcs[0];
  const first = arc[0];
  const last = arc.at(-1);
  return near(first[0] - 50, last[1] - 50, 1e-9) && near(first[1] - 50, last[0] - 50, 1e-9);
})());
assert('arcs: they do not touch each other', (() => {
  const flat = ring.arcs.map((arc) => arc);
  for (let i = 0; i < 4; i += 1) {
    for (let j = i + 1; j < 4; j += 1) {
      for (const p of flat[i]) for (const q of flat[j]) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 3) return false;
    }
  }
  return true;
})());

const tiny = frameArcs({ cx: 10, cy: 10, a: 10, b: 10, open: 1, lineWidth: 3 });
assert('arcs: a tiny token: the arcs are held to the sweep limit and do not run into each other',
  tiny.arcs.every((arc) => polylineLength(arc) < 2 * tiny.arm + 1e-9)
  && Math.hypot(tiny.arcs[0].at(-1)[0] - tiny.arcs[1][0][0], tiny.arcs[0].at(-1)[1] - tiny.arcs[1][0][1]) > 1);

const wide = { cx: 80, cy: 50, a: 80, b: 50 };
const oval = frameArcs({ ...wide, open: 1, lineWidth: 3 });
const onOutline = (p) => (((p[0] - 80) / 81.5) ** 2) + (((p[1] - 50) / 51.5) ** 2);
assert('arcs: an ellipse: every point is on the outline pushed out by the offset', oval.arcs.flat().every((p) => near(onOutline(p), 1, 1e-9)));
assert('arcs: an ellipse: the arm comes from the smaller side', oval.arm === frameGeometry({ width: 160, height: 100, open: 1, lineWidth: 3 }).arm);
assert('arcs: an ellipse: all four arcs are as long as the arms say',
  oval.arcs.every((arc) => Math.abs(polylineLength(arc) - (2 * oval.arm)) < 0.02 * 2 * oval.arm), oval.arcs.map(polylineLength));
assert('arcs: an ellipse: opposite arcs are the same shape (point symmetry about the centre)',
  oval.arcs[0].every((p, i) => near(p[0] + oval.arcs[3][i][0], 160, 1e-9) && near(p[1] + oval.arcs[3][i][1], 100, 1e-9)));
assert('arcs: open beyond [0, 1] is clamped', frameArcs({ ...circle, open: 4, lineWidth: 3 }).alpha === 1
  && frameArcs({ ...circle, open: -1, lineWidth: 3 }).alpha === 0);
assert('arcs: the UI scale scales the arm limits', frameArcs({ ...circle, open: 1, lineWidth: 3, uiScale: 2 }).arm === 2 * FRAME.ARM_MIN);

// ---------------------------------------------------------------------------------------------
// Clearance under the frame
// ---------------------------------------------------------------------------------------------

const clear = frameClearance({ width: 100, height: 100, lineWidth: 3, rim: 2 });
const hoverBottom = frameGeometry({ width: 100, height: 100, open: FRAME.HOVER_OPEN, lineWidth: 3 }).corners[3][1][1];
assert('clearance: reaches the lowest point of the hovered brackets, stroke included',
  near(clear, (hoverBottom - 100) + ((3 + 2) / 2)), clear);
assert('clearance: more than the brackets of a selected token (they sit on the corners)', clear > frameGeometry({ width: 100, height: 100, open: 1, lineWidth: 3 }).offset + 2.5);
assert('clearance: a thicker rim reaches lower', frameClearance({ width: 100, height: 100, lineWidth: 3, rim: 6 }) > clear);
assert('clearance: a big token is capped by the flight limit, not by its size',
  frameClearance({ width: 500, height: 500, lineWidth: 3 }) < frameClearance({ width: 100, height: 100, lineWidth: 3 }) + FRAME.FLY_MAX);

// ---------------------------------------------------------------------------------------------
// Colour of the faction
// ---------------------------------------------------------------------------------------------

assert('colour: #rrggbb', parseCssColor('#3fb68b') === 0x3fb68b && parseCssColor('  #FFAA00 ') === 0xffaa00);
assert('colour: #rgb', parseCssColor('#fa0') === 0xffaa00);
assert('colour: junk is no colour', parseCssColor('green') === null && parseCssColor('#12') === null && parseCssColor('') === null
  && parseCssColor(null) === null && parseCssColor('#12345g') === null);

const factions = {
  'Actor.f1': { type: 'faction', system: { fColor: '#3fb68b' } },
  'Actor.f2': { type: 'faction', system: { fColor: 'nonsense' } },
  'Actor.c1': { type: 'character', system: { fColor: '#ff0000' } },
};
const resolveFaction = (uuid) => factions[uuid] ?? null;
const member = (gFaction) => ({ type: 'character', system: { gFaction } });

assert('faction colour of a member', factionColorOf({ actor: member('Actor.f1'), resolveFaction }) === 0x3fb68b);
assert('a content link is understood', factionColorOf({ actor: member('@UUID[Actor.f1]{Red}'), resolveFaction }) === 0x3fb68b);
assert('no faction: no colour', factionColorOf({ actor: member(''), resolveFaction }) === null
  && factionColorOf({ actor: { type: 'character', system: {} }, resolveFaction }) === null);
assert('a faction that cannot be found: no colour', factionColorOf({ actor: member('Actor.nope'), resolveFaction }) === null);
assert('a faction with a broken colour: no colour', factionColorOf({ actor: member('Actor.f2'), resolveFaction }) === null);
assert('only a faction actor counts as a faction', factionColorOf({ actor: member('Actor.c1'), resolveFaction }) === null);
assert('a faction actor shows its own colour', factionColorOf({ actor: factions['Actor.f1'], resolveFaction }) === 0x3fb68b);
assert('a lookup that throws is no colour', factionColorOf({ actor: member('Actor.f1'), resolveFaction: () => { throw new Error('x'); } }) === null);
assert('no actor, no lookup: no colour', factionColorOf({ actor: null, resolveFaction }) === null
  && factionColorOf({ actor: member('Actor.f1') }) === null);

// ---------------------------------------------------------------------------------------------
// Effect strip
// ---------------------------------------------------------------------------------------------

const strip = (count, extra = {}) => layoutEffectStrip({ count, tokenWidth: 100, ...extra });
const kinds = (s) => s.cells.map((c) => c.kind).join();

assert('strip: nothing to show, nothing drawn', strip(0).cells.length === 0 && strip(0).width === 0 && strip(0).height === 0);
assert('strip: three icons are three tiles wide', kinds(strip(3)) === 'icon,icon,icon' && strip(3).width === 3 * STRIP_TILE_PX && strip(3).height === STRIP_TILE_PX);
assert('strip: cells follow each other without gaps', strip(4).cells.every((c, i, all) => i === 0 || c.x === all[i - 1].x + all[i - 1].width));
assert('strip: the first cell is at 0', strip(2).cells[0].x === 0);
assert('strip: five icons fit under a 100 px token', strip(5).shown === 5 && strip(5).more === 0);
assert('strip: a sixth does not: five cells, the last one is «+2»', (() => {
  const s = strip(6);
  const last = s.cells.at(-1);
  return s.shown === 4 && s.more === 2 && last.kind === 'more' && last.count === 2 && kinds(s) === 'icon,icon,icon,icon,more';
})());
assert('strip: the badge goes first and takes room from the icons', (() => {
  const s = strip(5, { badge: true });
  return s.cells[0].kind === 'badge' && s.cells[0].x === 0 && s.shown + s.more === 5 && s.shown === 2 && s.more === 3;
})());
assert('strip: a badge alone is a strip', kinds(strip(0, { badge: true })) === 'badge' && strip(0, { badge: true }).height === STRIP_TILE_PX);
assert('strip: a small token still has room for the minimum', strip(STRIP_MIN_CAPACITY, { tokenWidth: 30 }).more === 0
  && strip(STRIP_MIN_CAPACITY, { tokenWidth: 30 }).shown === STRIP_MIN_CAPACITY);
assert('strip: a big token shows more', layoutEffectStrip({ count: 9, tokenWidth: 300 }).more === 0);
assert('strip: the UI scale scales the tile', layoutEffectStrip({ count: 2, tokenWidth: 100, uiScale: 2 }).tile === 2 * STRIP_TILE_PX);
assert('strip: icon indexes run 0..shown-1', strip(6).cells.filter((c) => c.kind === 'icon').map((c) => c.index).join() === '0,1,2,3');
assert('strip: a bad count is nothing', strip(-3).cells.length === 0 && strip(Number.NaN).cells.length === 0);

/* Target arrows */
const arrows = targetArrows({ width: 100, height: 60, side: 20 });
assert('arrows: four, on the middles of the sides', arrows.length === 4
  && arrows[0][0] === 50 && arrows[0][1] === 0 && arrows[1][1] === 60 && arrows[2][1] === 30 && arrows[3][0] === 100);
assert('arrows: the tip is nearer the token than the base', arrows[0][3] < arrows[0][1] && arrows[3][2] > arrows[3][0]);
assert('arrows: the sides of a triangle are `side` long',
  Math.abs(Math.hypot(arrows[0][2] - arrows[0][0], arrows[0][3] - arrows[0][1]) - 20) < 1e-9);
assert('arrows: a margin moves the tips off the token', targetArrows({ width: 100, height: 60, side: 20, margin: 5 })[0][1] === -5);

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nall passed');
