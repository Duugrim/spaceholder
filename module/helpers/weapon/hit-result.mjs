/**
 * What a hit did, in the terms the attack row of the combat journal paints it with. Pure maths (no Foundry
 * globals), so it runs in plain Node (`node module/helpers/weapon/hit-result.test.mjs`).
 *
 * A hit is read in three layers:
 * - **the zone** of the aiming arc the shot was taken in (how sure the shot was): `Impact.zone`;
 * - **the aim** — where on the token the projectile met it (`hit-quality.mjs`): the bullseye, the full zone, or
 *   a glancing hit that carried only a share of the energy;
 * - **the result** — what the hit did to the body: {@link BODY_RESULT}.
 *
 * The result is written into the impact by `AimingManager` once the damage is applied (`Impact.body`); the look
 * ({@link hitLook}) is derived from the impact when the row is drawn, so the colours live in the styles only.
 */

/** What a hit that reached a body did, from nothing to the worst. */
export const BODY_RESULT = Object.freeze({
  /** Nothing went through: the projectile was stopped before the body. */
  BLOCKED: 'blocked',
  /** Something was pierced (armour, a gap), but no damage reached the body. */
  PIERCED: 'pierced',
  /** Damage reached the part; `share` is how much of its HP is gone (0–1). */
  WOUND: 'wound',
  /** The part is out of HP and does not work (but is still there). */
  DISABLED: 'disabled',
  /** The part is destroyed (lost). */
  DESTROYED: 'destroyed',
});

/** States of a hit whose damage is not in the impact: it waits for the GM, or could not be applied. */
export const PENDING_RESULT = Object.freeze({ PENDING: 'pending', FAILED: 'failed' });

/** Aiming-arc zones, as the zone ids of the shot's luck (`hit-luck.mjs`). */
export const ARC_ZONES = Object.freeze(['red', 'orange', 'yellow', 'green', 'purple']);

const SEVERITY = Object.freeze({
  [BODY_RESULT.BLOCKED]: 0,
  [BODY_RESULT.PIERCED]: 1,
  [BODY_RESULT.WOUND]: 2,
  [BODY_RESULT.DISABLED]: 3,
  [BODY_RESULT.DESTROYED]: 4,
});

/** Trace entries of the armour stack that mean the projectile went through something. */
const PIERCING_TRACE_KINDS = new Set(['penetrate', 'bypass', 'gap']);

function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, toNumber(value)));
}

/**
 * The state of a body part after a wound, as the actor keeps it (`applyBodyState`).
 * @typedef {Object} PartAfter
 * @property {number} [currentHp]
 * @property {number} [effectiveMaxHp]
 * @property {boolean} [disabled]
 * @property {boolean} [destroyed]
 * @property {boolean} [lost]
 */

/**
 * Snapshot of the parts a wound landed in, for the damage result (`Actor#applyDamagePackage`): only what
 * the row needs, plain numbers and flags (it travels through the GM action manager as JSON).
 * @param {Record<string, PartAfter>} bodyParts the actor's parts after the wound
 * @param {Iterable<string>} slots slotRefs to keep
 * @returns {Record<string, PartAfter>}
 */
export function snapshotParts(bodyParts, slots) {
  const out = {};
  for (const slot of slots ?? []) {
    const part = bodyParts?.[slot];
    if (!part) continue;
    out[slot] = {
      currentHp: toNumber(part.currentHp),
      effectiveMaxHp: toNumber(part.effectiveMaxHp ?? part.maxHp),
      disabled: part.disabled === true,
      lost: part.lost === true || part.destroyed === true,
    };
  }
  return out;
}

/**
 * Read one part after the wound: destroyed, out of HP, or wounded (how much of its HP is gone).
 * @param {PartAfter|undefined} part
 * @returns {{ stage: string, share: number|null }}
 */
function readPart(part) {
  if (part?.lost || part?.destroyed) return { stage: BODY_RESULT.DESTROYED, share: null };
  const max = toNumber(part?.effectiveMaxHp);
  const hp = toNumber(part?.currentHp, max);
  if (part?.disabled || (max > 0 && hp <= 0)) return { stage: BODY_RESULT.DISABLED, share: null };
  return { stage: BODY_RESULT.WOUND, share: max > 0 ? clamp01((max - hp) / max) : null };
}

/**
 * What a wound did. The worst part it landed in decides: destroyed, then out of HP, then the most wounded;
 * with no damage in the body at all it is "pierced" when the projectile went through anything on its way
 * (armour layers, a gap in them), else "blocked".
 *
 * @param {object} [wound]
 * @param {Array<{kind?: string}>} [wound.trace] the traces of the damage resolver (`applyDamagePackage`)
 * @param {Record<string, Array<{amount?: number}>>} [wound.damageBySlot] damage that went into each part
 * @param {Record<string, PartAfter>} [wound.partsAfter] the parts after the wound ({@link snapshotParts})
 * @param {string|null} [wound.slotRef] the part the hit entered
 * @returns {{ stage: string, share?: number }} `share` (0–1) only for a wound whose part HP is known
 */
export function classifyBodyResult({ trace = [], damageBySlot = {}, partsAfter = {}, slotRef = null } = {}) {
  const damaged = Object.entries(damageBySlot ?? {})
    .filter(([, hits]) => (Array.isArray(hits) ? hits : []).reduce((sum, d) => sum + toNumber(d?.amount), 0) > 0)
    .map(([slot]) => slot);

  if (!damaged.length) {
    const pierced = (Array.isArray(trace) ? trace : []).some((entry) => PIERCING_TRACE_KINDS.has(String(entry?.kind)));
    return { stage: pierced ? BODY_RESULT.PIERCED : BODY_RESULT.BLOCKED };
  }

  // The entry part counts too: a hit that went through it and hurt the one behind has still made it lose HP.
  const slots = new Set(damaged);
  if (slotRef) slots.add(slotRef);
  let worst = null;
  for (const slot of slots) {
    const read = readPart(partsAfter?.[slot]);
    const rank = SEVERITY[read.stage];
    const worstRank = worst ? SEVERITY[worst.stage] : -1;
    if (rank > worstRank || (rank === worstRank && (read.share ?? 0) > (worst.share ?? 0))) worst = read;
  }
  const out = { stage: worst.stage };
  if (worst.stage === BODY_RESULT.WOUND && worst.share !== null) out.share = worst.share;
  return out;
}

/**
 * The worse of two results (a blast reaches several parts).
 * @param {{stage: string, share?: number}|null|undefined} a
 * @param {{stage: string, share?: number}|null|undefined} b
 */
export function worseBodyResult(a, b) {
  if (!a) return b ?? null;
  if (!b) return a;
  const ra = SEVERITY[a.stage] ?? -1;
  const rb = SEVERITY[b.stage] ?? -1;
  if (ra !== rb) return ra > rb ? a : b;
  return toNumber(b.share) > toNumber(a.share) ? b : a;
}

/**
 * How to paint a hit: three independent readings, each a name plus a 0–1 position on the colour ramp the
 * styles use.
 *
 * @param {object} impact an `Impact` of the attack log (`weapon/attack-log.mjs`)
 * @returns {{
 *   zone: (string|null),
 *   aim: ('crit'|'full'|'ramp'|null),
 *   aimT: number,
 *   result: (string|null),
 *   resultT: number
 * }} `aimT`: share of the energy that reached the target (a glancing hit; 1 = all of it);
 *   `resultT`: share of the part's HP that is gone (a wound)
 */
export function hitLook(impact) {
  const zone = ARC_ZONES.includes(String(impact?.zone)) ? String(impact.zone) : null;

  let aim = null;
  let aimT = 1;
  if (impact?.kind === 'area') {
    const scale = impact.effectScale;
    aim = toNumber(scale, 1) >= 1 ? 'full' : 'ramp';
    aimT = clamp01(toNumber(scale, 1));
  } else if (impact?.quality === 'crit' || impact?.crit === true) {
    aim = 'crit';
  } else if (impact?.quality === 'glancing') {
    aim = 'ramp';
    aimT = clamp01(toNumber(impact.energyScale, 1));
  } else if (impact?.quality === 'full') {
    aim = 'full';
  }

  let result = null;
  let resultT = 0;
  if (impact?.queued) result = PENDING_RESULT.PENDING;
  else if (impact?.failed) result = PENDING_RESULT.FAILED;
  else if (impact?.body?.stage) {
    result = String(impact.body.stage);
    resultT = clamp01(impact.body.share);
  }
  return { zone, aim, aimT, result, resultT };
}
