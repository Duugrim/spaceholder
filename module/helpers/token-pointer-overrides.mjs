/**
 * Which settings of a token's pointer are its own (pure, no Foundry globals). Test: `token-pointer-overrides.test.mjs`.
 */

const same = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b);

/**
 * @param {Record<string, unknown>} settings of the token
 * @param {Record<string, unknown>} world    what the token has without settings of its own
 * @returns {{ keep: Record<string, unknown>, drop: string[] }} `drop` - the keys equal to the world
 */
export function splitPointerOverrides(settings, world) {
  const keep = {};
  const drop = [];
  for (const [key, value] of Object.entries(settings ?? {})) {
    // A select gives a string where the world has a number.
    const typed = typeof world[key] === 'number' && value !== '' && value != null ? Number(value) : value;
    if (same(typed, world[key])) drop.push(key);
    else keep[key] = value;
  }
  return { keep, drop };
}
