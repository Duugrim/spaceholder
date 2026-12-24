/**
 * How hard a moving target is to hit: 1–4, from its speed across the line of fire, the distance and the speed of
 * the projectile. A man running at the shooter is an easy mark; the same man running past close by is not.
 *
 * The path of the target is kept on its «moving» status (`flags.spaceholder.movePath`, written by
 * `status-lifecycle.mjs`) as segments stamped with the turn they belong to: only the last turn counts.
 *
 * Pure rules, no Foundry globals (`node module/helpers/movement-resistance.test.mjs`).
 */

/** Seconds a turn lasts: the path of a turn over this time is the speed. */
export const TURN_SECONDS = 10;
/** Width of a body, m: the lead is measured in bodies. */
export const BODY_WIDTH_M = 0.5;
/** Closer than this the distance no longer makes the target harder, m (tokens may overlap). */
export const MIN_FIRE_DISTANCE_M = 1;

/** Resistance by difficulty: the first row whose limit the difficulty stays below. */
export const MOVING_RESISTANCE_STEPS = Object.freeze([
  Object.freeze({ below: 0.3, value: 1 }),
  Object.freeze({ below: 1.2, value: 2 }),
  Object.freeze({ below: 4, value: 3 }),
  Object.freeze({ below: Infinity, value: 4 }),
]);

/** The least and the most a moving target resists. */
export const MOVING_RESISTANCE_RANGE = Object.freeze({
  min: MOVING_RESISTANCE_STEPS[0].value,
  max: MOVING_RESISTANCE_STEPS.at(-1).value,
});

/** Movement that is not running: the token was put elsewhere. */
const DISPLACE_ACTION = 'displace';

/**
 * @typedef {object} PathSegment
 * @property {string} id    id of the Foundry movement (an undone movement takes its segments away)
 * @property {string} turn  the turn it was made in ({@link movementTurnKey})
 * @property {number} dx    m
 * @property {number} dy    m
 */

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * The turn of a combatant as a key. A move made while the combatant may still be picked starts its next turn,
 * so it is stamped with that one (`forMove`).
 * @param {{ round?: number, startedTurnsByCombatant?: object, activeTurn?: object|null, turnPick?: object|null }|null|undefined} state
 *   `combatState` of the combat
 * @param {string} combatantId
 * @param {{ forMove?: boolean }} [options]
 * @returns {string}
 */
export function movementTurnKey(state, combatantId, { forMove = false } = {}) {
  const started = Number(state?.startedTurnsByCombatant?.[combatantId]) || 0;
  const startsTurn = forMove && !state?.activeTurn?.combatantId && !!state?.turnPick?.active
    && !!state.turnPick.eligibleCombatantIds?.includes(combatantId);
  return `${Number(state?.round) || 1}:${started + (startsTurn ? 1 : 0)}`;
}

/**
 * The segments of one movement; steps in one direction are joined, being put elsewhere is not a path.
 * @param {{ id?: string, origin?: object, passed?: { waypoints?: object[] } }|null|undefined} movement `TokenDocument#movement`
 * @param {{ turn: string, metresPerPx: number }} options
 * @returns {PathSegment[]}
 */
export function segmentsOfMovement(movement, { turn, metresPerPx }) {
  const segments = [];
  let from = movement?.origin;
  for (const to of movement?.passed?.waypoints ?? []) {
    const dx = (Number(to.x) - Number(from?.x)) * metresPerPx;
    const dy = (Number(to.y) - Number(from?.y)) * metresPerPx;
    from = to;
    if (to.action === DISPLACE_ACTION || !(Math.hypot(dx, dy) > 0)) continue;
    const last = segments.at(-1);
    const straight = last && Math.abs(last.dx * dy - last.dy * dx) < 1e-6 && last.dx * dx + last.dy * dy > 0;
    if (straight) {
      last.dx += dx;
      last.dy += dy;
    } else segments.push({ id: String(movement.id ?? ''), turn, dx, dy });
  }
  return segments.map((segment) => ({ ...segment, dx: round2(segment.dx), dy: round2(segment.dy) }));
}

/**
 * Speed of the target across the line of fire, m/s. Every segment counts by itself: a zigzag does not cancel out.
 * @param {{ dx: number, dy: number }[]} segments m
 * @param {{ x: number, y: number }} fire from the shooter to the target, any unit
 * @returns {number}
 */
export function crossSpeed(segments, fire) {
  const length = Math.hypot(fire.x, fire.y);
  if (!(length > 0)) return 0;
  const across = segments.reduce((sum, s) => sum + Math.abs(s.dx * fire.y - s.dy * fire.x) / length, 0);
  return across / TURN_SECONDS;
}

/**
 * How hard it is to keep the barrel on the target plus the lead the projectile needs, in bodies.
 * @param {{ speed: number, distance: number, projectileSpeed?: number }} args m/s, m, m/s (0 — hits at once)
 * @returns {number}
 */
export function movingDifficulty({ speed, distance, projectileSpeed = 0 }) {
  const metres = Math.max(MIN_FIRE_DISTANCE_M, Number(distance) || 0);
  const flight = projectileSpeed > 0 ? metres / projectileSpeed : 0;
  return speed / metres + (speed * flight) / BODY_WIDTH_M;
}

/**
 * @param {{ segments: { dx: number, dy: number }[], fire: { x: number, y: number }, projectileSpeed?: number }} args
 *   the path of the last turn and the line of fire (shooter → target), both in metres
 * @returns {number} 1–4
 */
export function movingResistance({ segments, fire, projectileSpeed = 0 }) {
  const difficulty = movingDifficulty({
    speed: crossSpeed(segments, fire),
    distance: Math.hypot(fire.x, fire.y),
    projectileSpeed,
  });
  return MOVING_RESISTANCE_STEPS.find((step) => difficulty < step.below).value;
}
