/**
 * What a player does with loot is done by the GM's client, through the GM actions (`gm-actions/`). It does not wait for
 * a GM who is away: by then the thing may lie in another pocket.
 */

import { getGmActionManager } from '../gm-actions/index.mjs';

const ACTION_PREFIX = 'loot.';

/**
 * @param {string} action one of `ITEM_PILES_SH.ACTION_*`
 * @param {(payload: object, meta: { requesterUserId: string }) => Promise<any>} handler runs on the GM's client
 */
export function registerItemPilesShAction(action, handler) {
  getGmActionManager().register(ACTION_PREFIX + action, {
    queue: false,
    handler: (payload, { requesterId }) => handler(payload, { requesterUserId: requesterId }),
  });
}

/**
 * @param {string} action
 * @param {object} [payload] plain JSON
 * @returns {Promise<any>} rejects with «no active GM» or with the reason of the handler (`loot-partner.mjs` words them)
 */
export async function executeItemPilesShAsGm(action, payload = {}) {
  return (await getGmActionManager().request(ACTION_PREFIX + action, payload)).result;
}
