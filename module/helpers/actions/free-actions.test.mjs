/**
 * Node test: node module/helpers/actions/free-actions.test.mjs
 */
import { RECENT_FREE_ACTIONS, freeActionId, freeActionRows, rememberFreeAction, toggleSavedAction } from './free-actions.mjs';

let failed = 0;
function assert(name, ok, details) {
  console.log(`${ok ? 'ok' : 'FAIL'} - ${name}`);
  if (!ok) {
    failed += 1;
    if (details !== undefined) console.log(details);
  }
}

const act = (n, extra = {}) => ({ id: `a${n}`, name: `Action ${n}`, description: '', apCost: n, ...extra });
const ids = (list) => list.map((a) => a.id).join();

let recent = [];
for (let n = 1; n <= 6; n += 1) recent = rememberFreeAction(recent, act(n));
assert('the last five, the newest first', recent.length === RECENT_FREE_ACTIONS && ids(recent) === 'a6,a5,a4,a3,a2', ids(recent));
assert('a repeated one moves to the front', ids(rememberFreeAction(recent, act(3))) === 'a3,a6,a5,a4,a2');
assert('the same action under another id is not listed twice', ids(rememberFreeAction(recent, act(3, { id: 'x' }))) === 'x,a6,a5,a4,a2');
assert('no name — not remembered', ids(rememberFreeAction(recent, { id: 'y', name: ' ' })) === ids(recent));
assert('a missing flag is an empty list', ids(rememberFreeAction(undefined, act(1))) === 'a1');

assert('typed again: the old id', freeActionId({ name: 'Action 4', description: '', apCost: 4 }, [recent, []], 'new') === 'a4');
assert('another price: a new action', freeActionId({ name: 'Action 4', description: '', apCost: 5 }, [recent, []], 'new') === 'new');

const saved = toggleSavedAction([], act(1));
assert('a star saves the action and leaves the run alone', ids(saved) === 'a1' && saved[0].breaksMovement === false && saved[0].mode === 'chat', saved);
assert('the star is taken off', toggleSavedAction(saved, act(1)).length === 0);
const macro = { id: 'm', name: 'Macro', mode: 'macro', macro: '1', breaksMovement: true };
assert('an old entry comes back whole', toggleSavedAction([], macro)[0].mode === 'macro' && toggleSavedAction([], macro)[0].breaksMovement === true);

const rows = freeActionRows(recent, [...saved, act(5)]);
assert('a saved one pushed out of the last five stays below them', ids(rows.recent) === 'a6,a5,a4,a3,a2' && ids(rows.saved) === 'a1', rows);
assert('a saved one among the last is starred there', rows.recent.filter((a) => a.isSaved).map((a) => a.id).join() === 'a5');

if (failed) {
  console.log(`\n${failed} test(s) failed`);
  process.exit(1);
}
console.log('\nAll free action tests passed');
