import { ITEM_PILES_SH } from './constants.mjs';
import { ItemPilesShApi } from './api.mjs';
import { ItemPilesShPrivateApi } from './private-api.mjs';
import { registerItemPilesShAction } from './socket-adapter.mjs';

let _bootstrapped = false;

/** After `installGmActions`: loot goes through the GM actions. */
export function initializeItemPilesSh() {
  if (_bootstrapped) return;
  _bootstrapped = true;

  registerItemPilesShAction(ITEM_PILES_SH.ACTION_DROP_ITEM, (payload) => ItemPilesShPrivateApi.dropData(payload));
  registerItemPilesShAction(ITEM_PILES_SH.ACTION_CREATE_PILE, (payload) => ItemPilesShPrivateApi.createPile(payload));
  registerItemPilesShAction(ITEM_PILES_SH.ACTION_TRANSFER_ITEM, (payload, meta) => ItemPilesShPrivateApi.transferItem(payload, meta));
  registerItemPilesShAction(ITEM_PILES_SH.ACTION_TRANSFER_ALL, (payload, meta) => ItemPilesShPrivateApi.transferAll(payload, meta));
  registerItemPilesShAction(ITEM_PILES_SH.ACTION_SPLIT_ITEM, (payload, meta) => ItemPilesShPrivateApi.splitItem(payload, meta));
  registerItemPilesShAction(ITEM_PILES_SH.ACTION_OPEN_PILE, (payload, meta) => ItemPilesShPrivateApi.canOpenPile(payload, meta));

  ItemPilesShPrivateApi.initialize();

  game.spaceholder = game.spaceholder || {};
  game.spaceholder.itemPilesSh = {
    api: ItemPilesShApi,
    privateApi: ItemPilesShPrivateApi,
    constants: ITEM_PILES_SH,
  };
}
