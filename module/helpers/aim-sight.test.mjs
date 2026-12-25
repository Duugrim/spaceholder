/**
 * Tests for what the shooter sees of his aim. Plain Node:
 *   node module/helpers/aim-sight.test.mjs
 */

import { aimSight } from './aim-sight.mjs';

let failed = 0;
function assert(label, cond, detail) {
  if (!cond) failed += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond || detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}
const at = (category, type = category, model = type, skill = model) => aimSight({ category, type, model, skill });

const none = at(0);
assert('untrained: a short line to the cursor and nothing else', none.lineCells === 0.5 && none.follow === 0 && none.haze === null
  && none.reticleAlpha === 0 && none.arcLevel === 0, none);
assert('a weapon too hard does not turn the line inside out', at(0, 0, 0, -5).lineCells === 0.5);
assert('a master with a model he hardly knows: the line is still short', at(10, 10, 1, 9).lineCells < 6);
assert('the model makes the line long', at(10).lineCells > 30 && at(10, 10, 5, 9.5).lineCells > 2 * at(10, 10, 1, 9.1).lineCells);
assert('the line turns to the aim by a tenth a level', at(3).follow === 0.3 && at(10).follow === 1);
assert('the area: a haze that gathers, then a clear circle', at(1).haze > at(2).haze && at(2).haze > at(3).haze && at(3).haze > 0
  && at(4).haze === 0 && at(10).haze === 0);
assert('the reticle: hidden, pale, clear', at(6).reticleAlpha === 0 && at(7).reticleAlpha > 0 && at(9).reticleAlpha > at(8).reticleAlpha
  && at(9).reticleAlpha < 1 && at(10).reticleAlpha === 1);
assert('the arc goes by the type', at(8, 4).arcLevel === 4);
assert('not judged: everything', JSON.stringify(aimSight(null)) === JSON.stringify(at(10)));

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
