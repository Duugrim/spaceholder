/**
 * Smoke tests for the actor inventory tree (quick HUD inventory). Plain Node, no Foundry globals needed:
 *   node module/helpers/item-container.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import { listActorInventoryTree } from './item-container.mjs';

let failed = 0;

function assert(label, cond, detail) {
  if (cond) {
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

/** Minimal actor: `items` iterable with `get`, items carry `system.containerHostId` / `system.container.contents`. */
function fakeActor(defs) {
  const items = defs.map(([id, host = '', contents = [], type = 'item']) => ({
    id,
    type,
    system: {
      containerHostId: host,
      container: { contents: contents.map((itemId) => ({ kind: 'actorItem', itemId })) },
    },
  }));
  const map = new Map(items.map((it) => [it.id, it]));
  return { items: Object.assign(items, { get: (id) => map.get(id) }) };
}

const line = (tree) => tree.map((r) => `${'.'.repeat(r.depth)}${r.item.id}${r.parentId ? `<${r.parentId}` : ''}`).join(' ');

const actor = fakeActor([
  ['rifle'],
  ['mag', 'rifle'],
  ['backpack', '', ['ammo', 'pouch']],
  ['pouch', 'backpack'],
  ['bandage', 'pouch'],
  ['ammo', 'backpack'],
  ['torch'],
  ['feat', '', [], 'feature'],
]);
const tree = listActorInventoryTree(actor);
assert('parents first, children right after, contents order kept, non-items skipped',
  line(tree) === 'rifle .mag<rifle backpack .ammo<backpack .pouch<backpack ..bandage<pouch torch', line(tree));

const orphan = listActorInventoryTree(fakeActor([['lost', 'gone'], ['knife']]));
assert('an item whose host is gone sits at the root', line(orphan) === 'lost knife', line(orphan));

const cycle = listActorInventoryTree(fakeActor([['a', 'b'], ['b', 'a'], ['c']]));
assert('a host cycle still lists every item once', cycle.length === 3 && new Set(cycle.map((r) => r.item.id)).size === 3, line(cycle));

assert('no actor, no rows', listActorInventoryTree(null).length === 0);

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll inventory tree tests passed.');
