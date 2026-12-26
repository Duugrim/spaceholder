export const ITEM_PILES_SH = {
  MODULE_ID: 'item-piles-sh',
  MODULE_NS: 'spaceholder',
  FLAG_SCOPE: 'spaceholder',
  FLAG_ROOT: 'itemPilesSh',
  ACTION_DROP_ITEM: 'DROP_ITEM',
  ACTION_CREATE_PILE: 'CREATE_PILE',
  ACTION_TRANSFER_ITEM: 'TRANSFER_ITEM',
  ACTION_TRANSFER_ALL: 'TRANSFER_ALL',
  ACTION_SPLIT_ITEM: 'SPLIT_ITEM',
  ACTION_OPEN_PILE: 'OPEN_PILE',
  PILE_DEFAULT_NAME: 'Item Pile',
  PILE_GENERIC_ACTOR_NAME: 'Generic Item Pile',
  PILE_TECH_FOLDER_NAME: 'SH Hidden',
  PILE_DEFAULT_ACTOR_TYPE: 'loot',
  PILE_DEFAULT_TOKEN_TEXTURE: 'icons/svg/chest.svg',
  PILE_MERGE_DISTANCE_MULTIPLIER: 0.5,
  /** Cached stack identity hash under `flags.spaceholder.itemPilesSh` */
  STACK_FINGERPRINT_KEY: 'stackFingerprint',
  /** Suffix after the identity hash of a stack that must never merge with an identical one (a container moved with its contents). */
  STACK_FRESH_MARK: '|fresh:',
};

export function getPileFlagPath() {
  return `flags.${ITEM_PILES_SH.FLAG_SCOPE}.${ITEM_PILES_SH.FLAG_ROOT}.isPile`;
}
