/**
 * The action «Aim» / «Wait» and what takes the aim away (rules — `aim-steps.mjs`, `docs/code/reference/AIMING.md`).
 *
 * One target of the user — the shooter aims at it and picks a body part; none or several — he waits, and the next
 * token taken as the target gets all the steps gathered. What the shooter does himself ends the «aiming» status by
 * its `endOn`; here is the rest: another target, weapon or line, recoil, a target that dodges or is out of sight.
 */

import { isHipFireChosen } from './hip-fire.mjs';
import { AIM_FLAG, aimEffectOf, aimOf, spendRecoil, unheldRecoil } from './aim-steps.mjs';
import { resolveInnerDisplayName } from '../anatomy-manager.mjs';
import { INNER_STATUS, isPartAlive, isVisibleInner } from './anatomy-groups.mjs';
import { askChoice, askHitPart } from './hit-part-picker.mjs';
import { getSelectedItemIds } from './hud-selection.mjs';
import { stabilityOfActor } from './push.mjs';
import { STATUS_EVENTS, STATUS_IDS, activeBlockers } from './status-effects.mjs';
import { activeStatusIds, endStatuses } from './status-lifecycle.mjs';
import { getWeaponData } from './weapon/weapon-ammo-runtime.mjs';
import { AVERAGE_SKILL, weaponSkillOf } from './weapon/weapon-skill.mjs';
import { resolveActiveWeaponAttack, resolveEffectiveAttackParams } from './weapon/weapon-model.mjs';

const FLAG_SCOPE = 'spaceholder';
const I18N = 'SPACEHOLDER.Aim';

/** Statuses of a target that throw off everyone who aims at it. */
const EVASIVE_STATUSES = [STATUS_IDS.DODGING, STATUS_IDS.HIDDEN];

/** Where on the token the shooter looks for a target, shares of its size from the centre. */
const SIGHT_POINTS = [[0, 0], [-0.4, 0], [0.4, 0], [0, -0.4], [0, 0.4]];

const L = (key, data) => (data ? game.i18n.format(`${I18N}.${key}`, data) : game.i18n.localize(`${I18N}.${key}`));

/**
 * The weapon the actor would aim: the one it attacks with now, else the first selected one it holds.
 * @param {Actor} actor
 * @returns {{ weaponUuid: string, lineId: string, limit: number }|null} `null`: nothing in hands to aim with
 */
export function weaponToAim(actor) {
  const manager = game.spaceholder?.aimingManager;
  const session = manager?.isAiming && manager.currentToken?.actor === actor ? manager.currentOptions?.weaponV3 : null;
  const items = session
    ? [...actor.items].filter((item) => item.uuid === session.weaponItemUuid)
    : getSelectedItemIds(actor).map((id) => actor.items.get(id));
  for (const item of items) {
    if (!item?.canAttack || !item.system?.held) continue;
    const weapon = getWeaponData(item);
    const { lineId, modeId } = session ?? resolveActiveWeaponAttack(weapon);
    const limit = resolveEffectiveAttackParams(weapon, lineId, modeId)?.ergonomics.aimSteps ?? 0;
    if (limit > 0) return { weaponUuid: item.uuid, lineId, limit };
  }
  return null;
}

/** The only target of the user, the shooter himself aside. */
function soleTarget(actor) {
  const targets = [...(game.user?.targets ?? [])].filter((token) => token.actor && token.actor !== actor);
  return targets.length === 1 ? targets[0] : null;
}

const fits = (aim, weapon) => !!aim && !!weapon && aim.weaponUuid === weapon.weaponUuid && aim.lineId === weapon.lineId;

/**
 * What the action would do now.
 * @param {Actor} actor
 * @returns {{ weapon: ReturnType<typeof weaponToAim>, aim: import('./aim-steps.mjs').Aim|null, target: Token|null,
 *   steps: number, limit: number, label: string, reason: string }} `aim`: the one the step is added to; `reason`:
 *   why it cannot be done, empty when it can
 */
export function aimPlan(actor) {
  const weapon = weaponToAim(actor);
  const current = aimOf(actor);
  const targets = [...(game.user?.targets ?? [])].map((token) => token.document.uuid);
  let target = soleTarget(actor);
  let aim = fits(current, weapon) ? current : null;
  if (aim?.targetUuid && targets.length && !targets.includes(aim.targetUuid)) aim = null;
  // Aiming at a token goes on whatever else is marked.
  if (aim?.targetUuid) target = canvas.tokens?.get(aim.targetUuid.split('.').pop()) ?? target;
  const steps = aim?.steps ?? 0;
  const limit = weapon?.limit ?? 0;
  const blockers = activeBlockers(STATUS_IDS.AIMING, activeStatusIds(actor), CONFIG.statusEffects);
  let reason = '';
  if (!weapon) reason = L('NoWeapon');
  else if (blockers.length) reason = L('Blocked');
  else if (isHipFireChosen(actor)) reason = L('HipFire');
  else if (steps >= limit) reason = L('Full');
  return { weapon, aim, target, steps, limit, label: L(target ? 'Take' : 'Wait'), reason };
}

/** Choice of the window about organs: the part as a whole. */
const WHOLE_PART = 'whole';

/**
 * The shooter picks an organ of the part among those seen from outside, if it has any left.
 * @param {object} part
 * @param {string} partName
 * @returns {Promise<{organ: string, organName: string}|null>} `null`: the window was closed
 */
async function chooseOrgan(part, partName) {
  const organs = (part?.inners ?? []).filter((organ) => organ.id && isVisibleInner(organ) && organ.status !== INNER_STATUS.DESTROYED)
    .map((organ) => ({ id: organ.id, label: resolveInnerDisplayName(organ.id, organ.name) }));
  if (!organs.length) return { organ: '', organName: '' };
  const choice = await askChoice({
    title: L('OrganDialog', { name: partName }),
    hint: L('OrganDialogHint'),
    choices: [{ id: WHOLE_PART, label: L('WholePart') }, ...organs],
  });
  if (!choice) return null;
  const organ = organs.find(({ id }) => id === choice);
  return { organ: organ?.id ?? '', organName: organ?.label ?? '' };
}

/**
 * The shooter picks the body part to aim at.
 * @param {Token} token
 * @returns {Promise<object|null>} the target half of an {@link Aim}; `null`: the window was closed
 */
async function chooseTarget(token) {
  const bodyParts = token.actor?.system?.health?.bodyParts ?? {};
  const slots = Object.keys(bodyParts).filter((slot) => isPartAlive(bodyParts[slot]));
  const part = slots.length ? await askHitPart(token.actor, slots, { reason: 'aim' }) : '';
  if (part === null) return null;
  const partName = part ? bodyParts[part].displayName || bodyParts[part].name || part : '';
  const organ = await chooseOrgan(bodyParts[part], partName);
  return organ && {
    targetUuid: token.document.uuid,
    targetName: token.name,
    part,
    partName,
    ...organ,
  };
}

/** Name of the effect: how far the aim has got and what it is at. */
function aimName({ steps, limit, targetUuid, targetName, partName, organName }) {
  const at = [targetName, partName, organName].filter(Boolean).join(', ');
  return `${L(targetUuid ? 'Aiming' : 'Waiting')} ${steps}/${limit}${at ? `: ${at}` : ''}`;
}

/** Put the aim on the actor, or change the one it has. */
async function writeAim(actor, aim) {
  const data = { name: aimName(aim), [`flags.${FLAG_SCOPE}.${AIM_FLAG}`]: aim };
  const effect = aimEffectOf(actor);
  if (effect) return effect.update(data);
  const created = await ActiveEffect.implementation.fromStatusEffect(STATUS_IDS.AIMING);
  created.updateSource(data);
  return actor.createEmbeddedDocuments('ActiveEffect', [created.toObject()]);
}

/** @param {Actor} actor */
export async function dropAim(actor) {
  const effect = aimEffectOf(actor);
  if (effect) await actor.deleteEmbeddedDocuments('ActiveEffect', [effect.id]);
}

/**
 * Before the action is paid for: pick the body part when there is a new target.
 * @param {Actor} actor
 * @returns {Promise<object|null>} the aim to put on; `null`: the shooter changed his mind
 */
export async function prepareAim(actor) {
  const { weapon, aim, target, steps, limit, reason } = aimPlan(actor);
  if (reason) return null;
  let at = { targetUuid: '', targetName: '', part: '', partName: '', organ: '', organName: '' };
  if (aim?.targetUuid) at = aim;
  else if (target) at = await chooseTarget(target);
  return at && { ...at, ...weapon, steps: steps + 1, limit };
}

/**
 * @param {Actor} actor
 * @param {object} aim what {@link prepareAim} returned
 */
export async function takeAim(actor, aim) {
  // One who aims looks out, like one who shoots.
  await endStatuses(actor, STATUS_EVENTS.AIM);
  await writeAim(actor, aim);
  // The scale is one: deliberate aiming starts from zero.
  game.spaceholder?.aimingManager?.calmRecoil(actor);
}

/**
 * The actor is about to shoot with this weapon and line: an aim taken with another one is lost.
 * @param {Actor|null|undefined} actor
 * @param {{ weaponUuid: string, lineId: string }} weapon
 */
export async function keepAimFor(actor, weapon) {
  const aim = aimOf(actor);
  if (aim && !fits(aim, weapon)) await dropAim(actor);
}

/**
 * What the recoil of one shot would do to the aim of the shooter now.
 * @param {Actor} actor
 * @param {Item|null} weaponItem
 * @param {{ enabled?: boolean, value?: number }} recoil
 * @param {number} wear as in `spendRecoil`
 * @returns {{ stepsLost: number, wear: number, recoil: number }} as in `spendRecoil`
 */
export function shotRecoil(actor, weaponItem, recoil, wear) {
  const unheld = unheldRecoil(recoil, {
    str: actor.system?.abilities?.str?.value,
    skill: weaponSkillOf(actor, weaponItem) ?? AVERAGE_SKILL,
    stability: stabilityOfActor(actor),
  });
  return spendRecoil(unheld, aimOf(actor)?.steps ?? 0, wear);
}

/**
 * A shot was fired: the recoil the shooter could not hold takes steps of aiming away.
 * @param {Actor|null|undefined} actor
 * @param {Item|null} weaponItem
 * @param {{ enabled?: boolean, value?: number }} recoil
 * @param {number} wear as in `spendRecoil`
 * @returns {Promise<{ wear: number, recoil: number }>} what the attack keeps, as in `spendRecoil`
 */
export async function kickAim(actor, weaponItem, recoil, wear) {
  if (!actor) return { wear: 0, recoil: 0 };
  const aim = aimOf(actor);
  const kick = shotRecoil(actor, weaponItem, recoil, wear);
  if (aim && kick.stepsLost >= aim.steps) await dropAim(actor);
  else if (kick.stepsLost) await writeAim(actor, { ...aim, steps: aim.steps - kick.stepsLost });
  return kick;
}

/** Tokens of an actor on the scene that is open. */
function tokensOf(actor) {
  if (actor.isToken) return [actor.token];
  return (canvas.scene?.tokens.contents ?? []).filter((doc) => doc.actorLink && doc.actorId === actor.id);
}

/** Shooters on the scene that aim at one of the tokens (at any token when there is no list). */
function shootersAt(scene, uuids = null) {
  return (scene?.tokens.contents ?? []).filter((doc) => {
    const aim = aimOf(doc.actor);
    return !!aim?.targetUuid && (!uuids || uuids.includes(aim.targetUuid));
  });
}

/** @returns {boolean} at least a piece of the target is not behind walls */
export function isInSight(shooter, target) {
  if (target.hidden) return false;
  const eye = shooter.getCenterPoint();
  const centre = target.getCenterPoint();
  const size = target.parent.grid.size;
  const level = target.parent.levels?.get(shooter.level);
  return SIGHT_POINTS.some(([dx, dy]) => {
    const point = { ...centre, x: centre.x + dx * target.width * size, y: centre.y + dy * target.height * size };
    return !CONFIG.Canvas.polygonBackends.sight.testCollision(eye, point, { type: 'sight', mode: 'any', level });
  });
}

/** The aim at targets that went out of sight is lost. */
async function dropUnseen(scene, uuids = null) {
  if (!canvas.ready || scene !== canvas.scene) return;
  for (const shooter of shootersAt(scene, uuids)) {
    const target = scene.tokens.get(aimOf(shooter.actor).targetUuid.split('.').pop());
    if (!target || !isInSight(shooter, target)) await dropAim(shooter.actor);
  }
}

/** The user took a token as the target: one who waited aims at it, one who aimed at another loses the aim. */
async function followTarget(token) {
  const manager = game.spaceholder?.aimingManager;
  const shooters = [manager?.isAiming ? manager.currentToken : null, ...(canvas.tokens?.controlled ?? [])];
  const actor = shooters.find((shooter) => shooter?.actor?.isOwner && aimOf(shooter.actor))?.actor;
  if (!actor || soleTarget(actor) !== token) return;
  const aim = aimOf(actor);
  if (aim.targetUuid === token.document.uuid) return;
  if (aim.targetUuid) return dropAim(actor);
  const at = await chooseTarget(token);
  // While the window was open the aim could be lost.
  const now = aimOf(actor);
  if (at && now && !now.targetUuid) await writeAim(actor, { ...now, ...at });
}

let _installed = false;

/** Subscribe to what takes the aim away. Call once, on `ready`. */
export function installAimHooks() {
  if (_installed) return;
  _installed = true;
  const isActiveGm = () => game.users?.activeGM?.id === game.user?.id;
  const failed = (error) => console.error('SpaceHolder | updating the aim failed', error);

  Hooks.on('targetToken', (user, token, targeted) => {
    // Foundry reports a change of targets one token at a time: look at the outcome.
    if (user === game.user && targeted) setTimeout(() => followTarget(token).catch(failed), 0);
  });

  Hooks.on('createActiveEffect', (effect) => {
    if (!isActiveGm() || !effect.actor || !EVASIVE_STATUSES.some((id) => effect.statuses.has(id))) return;
    const uuids = tokensOf(effect.actor).map((doc) => doc.uuid);
    Promise.all(shootersAt(canvas.scene, uuids).map((doc) => dropAim(doc.actor))).catch(failed);
  });

  Hooks.on('updateToken', (doc, changes) => {
    if (!isActiveGm() || !['x', 'y', 'elevation', 'level', 'hidden'].some((key) => key in changes)) return;
    dropUnseen(doc.parent, [doc.uuid]).catch(failed);
  });
  Hooks.on('deleteToken', (doc) => {
    if (isActiveGm()) dropUnseen(doc.parent, [doc.uuid]).catch(failed);
  });
  for (const hook of ['createWall', 'updateWall']) {
    Hooks.on(hook, (wall) => {
      if (isActiveGm()) dropUnseen(wall.parent).catch(failed);
    });
  }
}
