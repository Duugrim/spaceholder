/**
 * What the skill with a weapon changes: the AP price of everything done with it and the sway of the aim. Pure rules,
 * no Foundry globals (`node module/helpers/weapon/weapon-skill.test.mjs`). See `docs/code/reference/SKILLS.md`.
 *
 * The scale is 0–10 with 5 for an average trained person; a weapon too hard for the actor takes it below zero, and
 * the same formulas go on there. `null` means «not judged» (loot, a thing without a skill branch): nothing changes.
 */

import { ABILITY_NORM, applyActionSpeedToCost } from '../derived-stats.mjs';
import { computeSkillEffectFromPath, getSkillParentId } from '../skills/skills-tree.mjs';
import { SKILL_CUSTOM_WEIGHT, SKILL_UNTRAINED_LEVEL } from '../skills/skills-const.mjs';
import { getSkillEffectPath, getSkillLevel, readActorSkills } from '../skills/skills-data.mjs';

/** The level at which everything is as the weapon says. */
export const AVERAGE_SKILL = 5;

/** The price doubles (or halves) over this many levels. */
const LEVELS_PER_DOUBLE_COST = 5;

/** Radius of the sway: at skill 0 and what a level takes off. */
const SWAY_RADIUS_UNTRAINED = 1.5;
const SWAY_RADIUS_PER_LEVEL = 0.1;

/** How many times longer the sway takes from point to point over {@link AVERAGE_SKILL} levels. */
const SWAY_TIME_PER_FIVE_LEVELS = 1.45;

/** The part of the sway that good enough skill, accuracy and aiming take away altogether. */
const SWAY_FREE = 0.15;

const words = (text) => ` ${String(text ?? '').toLocaleLowerCase().replace(/ё/g, 'е').split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ')}`;

/**
 * The record of the actor about this very model («Глок» under «Пистолеты»): its name begins the name of the weapon
 * or stands in it at the start of a word. The best one when several fit.
 * @param {Actor|object} actor
 * @param {Item|object} item
 * @returns {{ id: string, name: string, level: number }|null}
 */
export function modelSkillOf(actor, item) {
  const branch = item?.system?.weapon?.skill;
  const name = words(item?.name);
  const known = readActorSkills(actor).extras
    .filter((extra) => extra.parentId === branch && words(extra.name).trim() && name.includes(words(extra.name)));
  return known.sort((a, b) => b.level - a.level)[0] ?? null;
}

/**
 * The skill of an actor with a weapon: the whole branch from «Combat» to the model. A model never held counts as 0,
 * its weight is small on purpose: a master of pistols takes an unfamiliar one almost as well as his own.
 * @param {Actor|object|null|undefined} actor
 * @param {Item|object|null|undefined} item
 * @returns {number|null} below zero when the weapon is too hard; `null`: not judged
 */
export function weaponSkillOf(actor, item) {
  const branch = item?.system?.weapon?.skill;
  if (actor?.type !== 'character' || !branch) return null;
  const path = getSkillEffectPath(actor, branch);
  if (!path.length) return null;
  const level = modelSkillOf(actor, item)?.level ?? SKILL_UNTRAINED_LEVEL;
  const skill = computeSkillEffectFromPath([...path, { weight: SKILL_CUSTOM_WEIGHT, level }]);
  const difficulty = Number(item.system.weapon.ergonomics?.difficulty) || 0;
  return skill - Math.max(0, difficulty - skill);
}

/**
 * The levels the skill with a weapon is made of, each apart.
 * @param {Actor|object|null|undefined} actor
 * @param {Item|object|null|undefined} item
 * @returns {{ category: number, type: number, model: number, skill: number }|null} category: firearms, lasers;
 *   type: pistols, rifles; `skill`: {@link weaponSkillOf}; `null`: not judged
 */
export function weaponSkillLevels(actor, item) {
  const skill = weaponSkillOf(actor, item);
  if (skill === null) return null;
  const { skill: branch } = item.system.weapon;
  return {
    category: getSkillLevel(actor, getSkillParentId(branch)),
    type: getSkillLevel(actor, branch),
    model: modelSkillOf(actor, item)?.level ?? SKILL_UNTRAINED_LEVEL,
    skill,
  };
}

/**
 * @param {number|null} skill
 * @returns {number} what the price is multiplied by: 2 at 0, 1 at 5, 0.5 at 10
 */
export const skillCostFactor = (skill) => (skill === null ? 1 : 2 ** ((AVERAGE_SKILL - skill) / LEVELS_PER_DOUBLE_COST));

/**
 * @param {number|null} skill
 * @returns {{ radius: number, time: number }} what the radius of the sway and its time are multiplied by
 */
export function skillSway(skill) {
  if (skill === null) return { radius: 1, time: 1 };
  return {
    radius: Math.max(0, SWAY_RADIUS_UNTRAINED - SWAY_RADIUS_PER_LEVEL * skill),
    time: SWAY_TIME_PER_FIVE_LEVELS ** ((skill - AVERAGE_SKILL) / AVERAGE_SKILL),
  };
}

/**
 * Radius of the sway in cells out of everything that changes it. One for an average person; a true master, or a
 * robot, has none at all.
 * @param {number} product of all the multipliers
 * @returns {number}
 */
export const swayRadius = (product) => Math.max(0, (product - SWAY_FREE) / (1 - SWAY_FREE));

/**
 * AP an action costs this actor: its action speed (COR) and, when a weapon is used, the skill with it. They multiply:
 * a talented novice is still slower than a veteran.
 * @param {Actor|object|null|undefined} actor
 * @param {number} baseCost
 * @param {Item|object|null} [item] what the action is made with
 * @returns {number} whole AP, at least 1 for a positive base; a base that is not positive stays as it is
 */
export function actorActionCost(actor, baseCost, item = null) {
  const cor = Number(actor?.system?.abilities?.cor?.value ?? ABILITY_NORM);
  return applyActionSpeedToCost(baseCost * skillCostFactor(weaponSkillOf(actor, item)), Number.isFinite(cor) ? cor : ABILITY_NORM);
}
