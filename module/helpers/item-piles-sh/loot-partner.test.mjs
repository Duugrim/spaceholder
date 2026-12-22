/** Run: node module/helpers/item-piles-sh/loot-partner.test.mjs */
import { chooseLootPartner, lootErrorText } from './loot-partner.mjs';

let failed = 0;
const assert = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed += 1; };

const token = (name, type = 'character') => ({ name, actor: { type } });
const rin = token('Rin');
const bo = token('Bo');
const pile = token('Pile', 'loot');

assert('the selected character takes', chooseLootPartner({ controlled: [pile, rin], last: bo, owned: [rin, bo, pile] }) === rin);
assert('with the container selected it is the last one selected', chooseLootPartner({ controlled: [pile], last: bo, owned: [rin, bo, pile] }) === bo);
assert('a last token that is not on the scene any more does not count', chooseLootPartner({ controlled: [], last: bo, owned: [rin, pile] }) === rin);
assert('the only character of the player needs no selection', chooseLootPartner({ controlled: [pile], owned: [rin, pile] }) === rin);
assert('several characters and none selected: nobody', chooseLootPartner({ controlled: [pile], owned: [rin, bo, pile] }) === null);
assert('containers alone: nobody', chooseLootPartner({ controlled: [pile], last: pile, owned: [pile] }) === null);

globalThis.game = { i18n: { localize: (key) => key } };
assert('a known refusal is told in the language of the user', lootErrorText(new Error('interaction distance exceeded')) === 'SPACEHOLDER.ItemPilesSh.Errors.TooFar');
assert('an unknown one is told as it is', lootErrorText(new Error('boom')) === 'boom');
assert('or with the words of the caller', lootErrorText(new Error('boom'), 'failed') === 'failed' && lootErrorText(new Error('no active GM'), 'failed').endsWith('.NoGm'));

console.log(failed ? `\n${failed} failed` : '\nAll loot-partner tests passed');
process.exit(failed ? 1 : 0);
