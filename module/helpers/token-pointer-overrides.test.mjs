/**
 * Node test: node module/helpers/token-pointer-overrides.test.mjs
 */
import { splitPointerOverrides } from './token-pointer-overrides.mjs';

let failed = 0;
function assert(name, ok, details) {
  console.log(`${ok ? 'ok' : 'FAIL'} - ${name}`);
  if (!ok) {
    failed += 1;
    if (details !== undefined) console.log(details);
  }
}

const world = { color: '#00FF00', scale: 1, mode: 2, lockToGrid: true };
const untouched = splitPointerOverrides({ color: '#00ff00', scale: 1, mode: '2', lockToGrid: true }, world);
assert('the tab saved as it was: nothing of its own', !Object.keys(untouched.keep).length && untouched.drop.length === 4, untouched);
const own = splitPointerOverrides({ color: '#ff0000', scale: 1, mode: 0, lockToGrid: false }, world);
assert('only what differs is kept', JSON.stringify(own.keep) === '{"color":"#ff0000","mode":0,"lockToGrid":false}' && own.drop.join() === 'scale', own);
assert('no settings', !splitPointerOverrides(undefined, world).drop.length);

if (failed) process.exit(1);
console.log('\nAll token pointer override tests passed');
