/**
 * Hit location — which body part a hit lands in. Pure maths, no Foundry globals
 * (`node module/helpers/hit-location.test.mjs`).
 *
 * The shooter aims at a part of the body (the aim target, the centre of mass by default). A hit inside the full
 * zone of the hitbox lands there. Beyond it the hit drifts to the neighbouring parts, further the worse the hit
 * was. What counts as a neighbour depends on where the shot came from: every part has a silhouette, a box in
 * metres, and the body is seen from the shooter's side.
 *
 * Weight of a part = area seen × cover × side × closeness to the aim target; one weighted roll per wound.
 */

import { getGroupsByType, groupSlotRefs, isPartAlive, partSilhouette } from './anatomy-groups.mjs';

/** What the shooter aims at. */
export const AIM_TARGETS = Object.freeze({
  CENTER: 'center',
  HEAD: 'head',
  MOVEMENT: 'movement',
  MANIPULATION: 'manipulation',
});

export const AIM_TARGET_LIST = Object.freeze(Object.values(AIM_TARGETS));

/** Group type behind an aim target; the centre of mass goes by the part tag {@link CORE_TAG}. */
const AIM_GROUP_TYPE = Object.freeze({
  [AIM_TARGETS.HEAD]: 'sensory',
  [AIM_TARGETS.MOVEMENT]: 'movement',
  [AIM_TARGETS.MANIPULATION]: 'manipulation',
});

const CORE_TAG = 'core';

/** Actor flag with the shooter's aim target. */
export const AIM_TARGET_FLAG = 'aimTarget';

/**
 * How well the far side of the body is hidden: the farthest part keeps `exp(-COVER)` of its weight. Only what is
 * behind the middle of the body is hidden; a near part gains nothing, so the near arm of a man seen from the side
 * does not shield his torso (it moves and holds a weapon, it is not a plate).
 */
const COVER = 1.6;

/** How strongly the side the ray passed on picks between the left and the right parts. */
const SIDE_PULL = 3;

const DEGREES_PER_HOUR = 30;

/**
 * @param {unknown} raw
 * @returns {string} one of {@link AIM_TARGETS}, the centre of mass by default
 */
export function normalizeAimTarget(raw) {
  return AIM_TARGET_LIST.includes(raw) ? raw : AIM_TARGETS.CENTER;
}

/**
 * @param {Actor|null|undefined} actor the shooter
 * @returns {string} one of {@link AIM_TARGETS}
 */
export function getAimTarget(actor) {
  return normalizeAimTarget(actor?.getFlag?.('spaceholder', AIM_TARGET_FLAG));
}

/**
 * @param {Actor} actor the shooter
 * @param {string} target one of {@link AIM_TARGETS}
 */
export async function setAimTarget(actor, target) {
  await actor.setFlag('spaceholder', AIM_TARGET_FLAG, normalizeAimTarget(target));
}

/**
 * Parts of the target the aim covers. A body without such parts, or with all of them lost, is aimed at in the
 * centre of mass; when that is gone too, anywhere.
 * @param {Actor|object} actor the target
 * @param {string} aim one of {@link AIM_TARGETS}
 * @returns {{ aim: string, slots: string[] }} `aim`: what is really aimed at; `slots`: parts that can still be hit
 */
export function resolveAimSlots(actor, aim) {
  const bodyParts = actor?.system?.health?.bodyParts ?? {};
  const wanted = normalizeAimTarget(aim);
  const groupType = AIM_GROUP_TYPE[wanted];
  if (groupType) {
    const slots = new Set(getGroupsByType(actor, groupType).flatMap((g) => groupSlotRefs(bodyParts, g, { aliveOnly: true })));
    if (slots.size) return { aim: wanted, slots: [...slots] };
  }
  const alive = Object.keys(bodyParts).filter((slot) => isPartAlive(bodyParts[slot]));
  const core = alive.filter((slot) => Array.isArray(bodyParts[slot].tags) && bodyParts[slot].tags.includes(CORE_TAG));
  return { aim: AIM_TARGETS.CENTER, slots: core.length ? core : alive };
}

/** Largest dimension of the body, m. */
function bodyExtent(boxes) {
  const span = (axis, size) => Math.max(...boxes.map((b) => b[axis] + b[size] / 2)) - Math.min(...boxes.map((b) => b[axis] - b[size] / 2));
  return Math.max(span('u', 'w'), span('v', 'l'), span('h', 'ht'));
}

/**
 * How far a hit drifts from the aim target, m: nothing inside the full zone, then evenly more up to the edge.
 * @param {number} offset 0 = centre of the hitbox, 1 = its edge
 * @param {number} extent largest dimension of the body, m
 * @param {{fullZone: number, spread: number}} config fractions (`getHitQualityConfig`)
 * @returns {number}
 */
export function driftOf(offset, extent, { fullZone, spread }) {
  if (offset <= fullZone + 1e-9 || fullZone >= 1) return 0;
  return spread * extent * Math.min(1, (offset - fullZone) / (1 - fullZone));
}

/**
 * Weights of the parts a hit may land in.
 * @param {object} args
 * @param {Record<string, object>} args.bodyParts parts that can be hit, keyed by slotRef
 * @param {string[]} args.aimSlots parts aimed at
 * @param {number} [args.aimWeight] how many times heavier the parts aimed at are
 * @param {number} [args.offset] 0 = centre of the hitbox, 1 = its edge
 * @param {number} [args.clock] where the shooter is, hours in the target's frame (12 = in front, 3 = on its right)
 * @param {number} [args.lateral] how far the ray passed from the centre, −1…1; positive = to the shooter's left
 * @param {{fullZone: number, spread: number}} args.config fractions (`getHitQualityConfig`)
 * @returns {{ weights: Record<string, number>, drift: number }} `drift` in metres. A body with a part that has no
 *   silhouette is not looked at: every part aimed at weighs the same, nothing drifts
 */
export function computePartWeights({ bodyParts, aimSlots, aimWeight = 1, offset = 0, clock = 12, lateral = 0, config }) {
  const aimed = new Set(aimSlots);
  const slots = Object.keys(bodyParts);
  const boxes = slots.map((slot) => partSilhouette(bodyParts[slot]));
  if (!slots.length || boxes.some((box) => !box)) {
    return { weights: Object.fromEntries(slots.map((slot) => [slot, aimed.has(slot) ? 1 : 0])), drift: 0 };
  }

  const drift = driftOf(offset, bodyExtent(boxes), config);
  const angle = (Number(clock) || 0) * DEGREES_PER_HOUR * (Math.PI / 180);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // The body as the shooter sees it: `s` to the shooter's left, `n` towards the shooter.
  const seen = boxes.map((b) => ({
    s: b.u * cos - b.v * sin,
    n: b.u * sin + b.v * cos,
    h: b.h,
    width: Math.abs(b.w * cos) + Math.abs(b.l * sin),
    height: b.ht,
  }));
  const depth = Math.max(...seen.map((p) => Math.abs(p.n))) || 1;
  const halfWidth = Math.max(...seen.map((p) => Math.abs(p.s) + p.width / 2)) || 1;
  const targets = seen.filter((_p, i) => aimed.has(slots[i]));

  const weights = {};
  seen.forEach((p, i) => {
    let closeness = aimed.has(slots[i]) ? 1 : 0;
    if (!closeness && drift > 0 && targets.length) {
      const distance = Math.min(...targets.map((t) => Math.hypot(p.s - t.s, p.h - t.h)));
      closeness = Math.exp(-(distance ** 2) / (2 * drift ** 2));
    }
    const cover = Math.exp(COVER * Math.min(0, p.n / depth));
    const side = Math.exp(SIDE_PULL * lateral * (p.s / halfWidth));
    weights[slots[i]] = p.width * p.height * cover * side * closeness * (aimed.has(slots[i]) ? aimWeight : 1);
  });
  return { weights, drift };
}

/**
 * One weighted roll.
 * @param {Record<string, number>} weights
 * @param {() => number} [random] 0–1
 * @returns {string|null} `null` when nothing weighs anything
 */
export function pickWeightedPart(weights, random = Math.random) {
  const entries = Object.entries(weights).filter(([, weight]) => weight > 0);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (!(total > 0)) return null;
  let roll = random() * total;
  for (const [slot, weight] of entries) {
    roll -= weight;
    if (roll < 0) return slot;
  }
  return entries.at(-1)[0];
}

/**
 * Body parts a hit lands in. Lost parts cannot be hit; several parts (a blast) are distinct.
 * @param {Actor|object} actor the target
 * @param {object} shot
 * @param {string} [shot.aim] one of {@link AIM_TARGETS}
 * @param {{slot: string, weight: number}|null} [shot.aimedPart] the part the shooter took aim at (`aim-steps.mjs`),
 *   goes before `aim` while it can be hit
 * @param {number} [shot.count] how many parts
 * @param {number} [shot.offset] see {@link computePartWeights}
 * @param {number} [shot.clock]
 * @param {number} [shot.lateral]
 * @param {string[]|null} [shot.only] slotRefs that may be hit (a target in cover); all when omitted
 * @param {{fullZone: number, spread: number}} shot.config
 * @param {() => number} [random] 0–1
 * @returns {{ slots: string[], aim: string, atPart: boolean, drift: number }} `aim`: what was really aimed at;
 *   `atPart`: it was `aimedPart`
 */
export function pickHitParts(actor, { aim, aimedPart = null, count = 1, only = null, ...shot }, random = Math.random) {
  const all = actor?.system?.health?.bodyParts ?? {};
  const bodyParts = Object.fromEntries(Object.entries(all).filter(([slot, part]) => isPartAlive(part) && (!only || only.includes(slot))));
  const target = resolveAimSlots(actor, aim);
  // Nothing of what was aimed at can be hit: the shot goes for whatever can.
  const atPart = !!bodyParts[aimedPart?.slot];
  const aimed = atPart ? [aimedPart.slot] : target.slots.filter((slot) => bodyParts[slot]);
  const { weights, drift } = computePartWeights({
    ...shot, bodyParts, aimSlots: aimed.length ? aimed : Object.keys(bodyParts), aimWeight: atPart ? aimedPart.weight : 1,
  });

  const slots = [];
  const left = new Set(Object.keys(bodyParts));
  while (slots.length < count && left.size) {
    // Nothing with a weight is left (a blast on a body without silhouettes): any part that remains.
    const slot = pickWeightedPart(Object.fromEntries([...left].map((s) => [s, weights[s]])), random)
      ?? pickWeightedPart(Object.fromEntries([...left].map((s) => [s, 1])), random);
    slots.push(slot);
    left.delete(slot);
  }
  return { slots, aim: target.aim, atPart, drift };
}
