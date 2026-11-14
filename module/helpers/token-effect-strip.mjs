/**
 * Layout of the effect icons under a token: one dense strip instead of Foundry's column over the portrait.
 * Cells left to right: the hit-resistance badge (if the actor has resistance), the icons, a «+N» cell for what
 * does not fit. The strip is as wide as its cells and is centred on the token by the caller.
 *
 * Pure rules, no Foundry globals: the token class (`canvas/token.mjs`) draws the cells.
 */

/** Side of an icon cell, px at UI scale 1 (Foundry's own tile is the same size). */
export const STRIP_TILE_PX = 20;
/** The strip always has room for at least this many icons, even under a small token. */
export const STRIP_MIN_CAPACITY = 3;
/** Widths of the extra cells, in tiles. */
export const STRIP_BADGE_TILES = 1.6;
export const STRIP_MORE_TILES = 1.4;

/**
 * @typedef {object} StripCell
 * @property {'badge'|'icon'|'more'} kind
 * @property {number} x      left edge from the left edge of the strip, px
 * @property {number} width  px
 * @property {number} [index] `icon`: index of the effect among the icons the token shows
 * @property {number} [count] `more`: how many effects are hidden
 */

/**
 * @param {object} args
 * @param {number} args.count        effects the token shows an icon for
 * @param {number} args.tokenWidth   token width, px
 * @param {number} [args.uiScale]    canvas UI scale
 * @param {boolean} [args.badge]     there is a resistance badge
 * @returns {{ tile: number, width: number, height: number, cells: StripCell[], shown: number, more: number }}
 *   `width` and `height` are 0 for an empty strip
 */
export function layoutEffectStrip({ count, tokenWidth, uiScale = 1, badge = false }) {
  const tile = STRIP_TILE_PX * uiScale;
  const total = Math.max(0, Math.floor(count) || 0);
  const badgeWidth = badge ? tile * STRIP_BADGE_TILES : 0;
  const capacity = Math.max(STRIP_MIN_CAPACITY, Math.floor((tokenWidth - badgeWidth) / tile));
  const shown = total > capacity ? capacity - 1 : total;
  const more = total - shown;

  /** @type {StripCell[]} */
  const cells = [];
  let x = 0;
  const push = (cell) => {
    cells.push({ ...cell, x });
    x += cell.width;
  };
  if (badge) push({ kind: 'badge', width: badgeWidth });
  for (let index = 0; index < shown; index += 1) push({ kind: 'icon', index, width: tile });
  if (more > 0) push({ kind: 'more', count: more, width: tile * STRIP_MORE_TILES });

  return { tile, width: x, height: cells.length ? tile : 0, cells, shown, more };
}
