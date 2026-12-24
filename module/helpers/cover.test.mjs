/** Smoke tests: node module/helpers/cover.test.mjs */
import fs from 'node:fs';
import { HIDDEN_HEIGHT_M, bodyHeight, coverBoxOfTile, coverOnLine, coverResistance, crossBox, distanceToBox, muzzleHeight, normalizeCover } from './cover.mjs';

let failed = 0;
function assert(label, cond, detail) {
  if (cond) console.log(`PASS  ${label}`);
  else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

const human = JSON.parse(fs.readFileSync(new URL('../../data/anatomy/humanoid.json', import.meta.url), 'utf8')).bodyParts;
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

assert('data: no height is no cover', normalizeCover({ material: 'wood', thickness: 50 }) === null && normalizeCover(undefined) === null);
assert('data: height makes a cover', normalizeCover({ height: '1.1', thickness: 60, material: ' wood ' }).material === 'wood');
assert('muzzle of a man: about 1.3 m', near(muzzleHeight(human), 1.31, 0.02), [bodyHeight(human), muzzleHeight(human)]);

{
  const box = coverBoxOfTile({ x: 100, y: 100, width: 40, height: 20, rotation: 90, texture: { anchorX: 0, anchorY: 0 } });
  assert('box: turned around its anchor', near(box.x, 90) && near(box.y, 120), box);
  const wide = { x: 0, y: 0, width: 100, height: 20, rotation: 90 };
  const hit = crossBox({ x: -100, y: 0 }, { x: 100, y: 0 }, wide);
  assert('box: crossed by its turned side', near(hit.entry, 90) && near(hit.exit, 110), hit);
  assert('box: a line beside it', crossBox({ x: -100, y: 60 }, { x: 100, y: 60 }, wide) === null);
  assert('box: distance', near(distanceToBox({ x: 30, y: 0 }, wide), 20) && distanceToBox({ x: 0, y: 0 }, wide) === 0);
}

// 100 px to a metre, the shooter at 0, the target 10 m away, a counter 1 m high and 10 cm deep.
const counter = (at, extra = {}) => ({ box: { x: 1000 - at * 100, y: 0, width: 10, height: 200, rotation: 0 }, bottom: 0, top: 1, ...extra });
const look = (pieces, extra = {}) => coverOnLine({
  pieces, from: { x: 0, y: 0 }, to: { x: 1000, y: 0 }, metresPerPx: 0.01, muzzle: muzzleHeight(human), ground: 0, bodyParts: human, ...extra,
});
{
  const close = look([counter(0.5)]);
  const far = look([counter(3)]);
  assert('a counter by the target hides the legs and the belly', 'lowerTorso' in close.hidden && !('upperTorso' in close.hidden) && coverResistance(close.share) === 2, close.share);
  assert('further off it hides the legs only', !('lowerTorso' in far.hidden) && 'leftThigh' in far.hidden && far.share < close.share, far.share);
  assert('close to the shooter it hides nothing', look([counter(8)]) === null);
  assert('off the line of fire it hides nothing', look([counter(0.5, { box: { x: 950, y: 300, width: 10, height: 200, rotation: 0 } })]) === null);
  assert('from the other side it is still a cover', coverOnLine({
    pieces: [counter(-0.5)], from: { x: 2000, y: 0 }, to: { x: 1000, y: 0 }, metresPerPx: 0.01, muzzle: 1.3, ground: 0, bodyParts: human,
  }) !== null);
  const down = look([counter(0.5)], { hidden: true });
  assert('a hidden man has nothing in the open', down.open.length === 0 && near(down.share, 1));
  assert('a hidden man without a cover on the line is in the open', look([], { hidden: true }) === null);
  assert('who stands on the thing is not behind it', look([counter(0)]) === null);
  assert('a tall cover by the shooter: he leans out', look([counter(9.5, { top: 2 })]) === null && look([counter(5, { top: 2 })]).open.length === 0);
  const lying = { muzzle: HIDDEN_HEIGHT_M, leansOut: false };
  assert('who lies behind a low thing shoots into it', look([counter(9.5)], lying)?.open.length === 0, look([counter(9.5)], lying));
  assert('a cover behind the bullet does not count', look([counter(5, { top: 2 })], { after: 600 }) === null);
  assert('a shooter above looks over it', look([counter(3)], { muzzle: 6 }) === null);
  assert('two covers are met in flight order', look([counter(0.5), counter(2, { top: 2 })]).hidden.leftFoot.map((c) => c.entry < 900).join() === 'true,false');
}
assert('resistance by share', [0, 0.1, 0.25, 0.38, 0.49, 0.6, 0.7, 1].map(coverResistance).join() === '0,1,1,2,2,2,3,3');

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll cover checks passed');
