/**
 * What the «Skills» tab shows: the list of skills and the inspection of the one selected. Only reads the actor
 * (`node module/helpers/skills/skills-view.test.mjs`). See `docs/code/reference/SKILLS.md`.
 */

import { heldRecoil } from '../aim-steps.mjs';
import { modelSkillOf, skillCostFactor, skillSway, weaponSkillOf } from '../weapon/weapon-skill.mjs';
import { SKILL_COLUMNS, SKILL_CUSTOM_WEIGHT, SKILL_LEVEL_MAX, SKILL_UNTRAINED_LEVEL } from './skills-const.mjs';
import { getSkillEffectPath, getSkillLevel, readActorSkills } from './skills-data.mjs';
import { computeSkillEffectFromPath, getMixedSkillTrees, getPhysicalSkillTrees, getSkillNode, getSkillParentId } from './skills-tree.mjs';

/** Branches deeper than this are folded until they are opened. */
const OPEN_DEPTH = 2;
const RANGED = 'combat.ranged.';

const localize = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;
const format = (key, data) => globalThis.game?.i18n?.format?.(key, data) ?? key;
const number = (value, digits = 1) => value.toLocaleString(globalThis.game?.i18n?.lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const times = (value) => `×${number(value, 2)}`;
const nameOf = (extra) => extra.name.trim() || localize('SPACEHOLDER.Skills.Unnamed');

/** Records of single weapons hang on a class of weapons and are shown with it, not in the list. */
const isModel = (extra) => getSkillNode(extra.parentId)?.allowCustom === true;

const weaponsOf = (actor) => Array.from(actor?.items ?? []).filter((item) => item.system?.weapon?.skill);

/** The skill to open the tab with: of the weapon in hands. */
function firstSkill(actor) {
  return weaponsOf(actor).find((item) => item.system.held)?.system.weapon.skill ?? 'combat';
}

/**
 * @param {Actor|object} actor
 * @param {object} [view] what the user has chosen on the sheet
 * @param {boolean} [view.editable]
 * @param {string} [view.selected]  id of the skill inspected
 * @param {string} [view.category]  show only this one; empty: all
 * @param {boolean} [view.learned]  only skills above 0
 * @param {Record<string, boolean>} [view.fold] branches folded or opened by hand
 * @param {(item: Item) => { ap: number, recoil: number }} [view.shotOf] the shot of a weapon in the hands of the actor
 * @returns {object} context of `actor-skills.hbs`
 */
export function buildSkillsSheetContext(actor, { editable = true, selected = '', category = '', learned = false, fold = {}, shotOf = null } = {}) {
  const { extras } = readActorSkills(actor);
  const known = (id) => !!getSkillNode(id) || extras.some((extra) => extra.id === id && !isModel(extra));
  const selectedId = known(selected) ? selected : firstSkill(actor);
  const path = new Set(getSkillEffectPath(actor, selectedId).map((step) => step.id));
  const inHands = new Map(weaponsOf(actor).filter((item) => item.system.held).map((item) => [item.system.weapon.skill, item.name]));

  const row = (id, label, kids, depth) => {
    const level = getSkillLevel(actor, id);
    if (learned && !level) return null;
    const children = kids.map((kid) => kid(depth + 1)).filter(Boolean);
    const onPath = path.has(id);
    const open = fold[id] !== undefined ? !fold[id] : depth < OPEN_DEPTH || onPath;
    return {
      id,
      label,
      depth,
      level,
      effect: number(computeSkillEffectFromPath(getSkillEffectPath(actor, id))),
      inHands: inHands.get(id) ?? '',
      selected: id === selectedId,
      onPath,
      hasChildren: children.length > 0,
      collapsed: !open,
      children: open ? children : [],
    };
  };
  const extraRow = (extra) => (depth) => row(extra.id, nameOf(extra), extras.filter((kid) => kid.parentId === extra.id).map(extraRow), depth);
  const nodeRow = (node) => (depth) => row(node.id, localize(node.labelKey), [
    ...(node.children ?? []).map(nodeRow),
    ...extras.filter((extra) => extra.parentId === node.id && !isModel(extra)).map(extraRow),
  ], depth);

  const trees = { physical: getPhysicalSkillTrees(), mixed: getMixedSkillTrees(), knowledge: [] };
  const groups = SKILL_COLUMNS.filter(({ id }) => !category || id === category).map(({ id, icon, labelKey }) => ({
    id,
    icon,
    label: localize(labelKey),
    nodes: [
      ...trees[id].map(nodeRow),
      ...extras.filter((extra) => !extra.parentId && extra.category === id).map(extraRow),
    ].map((make) => make(0)).filter(Boolean),
  }));

  return {
    editable,
    learned,
    filters: [{ id: '', icon: '', labelKey: 'SPACEHOLDER.Skills.All' }, ...SKILL_COLUMNS]
      .map((filter) => ({ ...filter, active: filter.id === category })),
    groups,
    inspect: inspectSkill(actor, selectedId, { editable, shotOf }),
  };
}

/** The level with its scale: what can be set and why not more. */
function levelControl(id, level, parent) {
  const max = parent ? parent.level : SKILL_LEVEL_MAX;
  return {
    id,
    level,
    canLower: level > 0,
    canRaise: level < max,
    lower: level - 1,
    raise: level + 1,
    raiseHint: level >= max && max < SKILL_LEVEL_MAX ? format('SPACEHOLDER.Skills.RaiseFirst', { name: parent.label }) : '',
    pips: Array.from({ length: SKILL_LEVEL_MAX }, (_, i) => ({ value: i + 1, on: i < level, blocked: i >= max })),
  };
}

function inspectSkill(actor, id, { editable, shotOf }) {
  const steps = getSkillEffectPath(actor, id).map((step) => ({ ...step, label: step.labelKey ? localize(step.labelKey) : nameOf(step) }));
  const own = steps.at(-1);
  const total = computeSkillEffectFromPath(steps);
  const weight = steps.reduce((sum, step) => sum + step.weight, 0);
  const extra = readActorSkills(actor).extras.find((record) => record.id === id);
  return {
    id,
    label: own.label,
    // A record of the user's own has a name to change
    record: !!extra,
    name: extra?.name ?? '',
    editable,
    control: levelControl(id, own.level, steps.at(-2)),
    total: number(total),
    chain: steps.length > 1 ? steps.map((step) => ({
      id: step.id,
      label: step.label,
      level: step.level,
      gives: number((step.weight * step.level) / weight),
      // The bar is as long as the share of the step in the whole, filled by its level
      share: Math.round((step.weight / Math.max(...steps.map((s) => s.weight))) * 100),
      filled: step.level * (100 / SKILL_LEVEL_MAX),
    })) : [],
    weapons: getSkillNode(id)?.allowCustom ? inspectWeapons(actor, id, steps, { shotOf }) : null,
  };
}

/** Single weapons of a class: the ones the actor knows, the ones he only carries, and one he has never seen. */
function inspectWeapons(actor, branch, steps, { shotOf }) {
  const carried = weaponsOf(actor).filter((item) => item.system.weapon.skill === branch)
    .sort((a, b) => Number(!!b.system.held) - Number(!!a.system.held));
  const cls = steps.at(-1);
  const ranged = branch.startsWith(RANGED);

  const line = ({ id = '', label, name = label, level, item = null, unnamed = false }) => {
    const skill = item ? weaponSkillOf(actor, item) : computeSkillEffectFromPath([...steps, { weight: SKILL_CUSTOM_WEIGHT, level }]);
    const shot = item && shotOf ? shotOf(item) : null;
    return {
      id,
      name,
      label,
      unnamed,
      inHands: !!item?.system.held,
      control: levelControl(id, level, cls),
      total: number(skill),
      cost: times(skillCostFactor(skill)),
      sway: times(skillSway(skill).radius),
      held: ranged ? number(heldRecoil({
        str: actor.system?.abilities?.str?.value,
        skill,
        stability: actor.system?.derivedStats?.stability,
      })) : '',
      shot: shot && ranged ? format('SPACEHOLDER.Skills.Shot', shot) : '',
    };
  };

  const models = readActorSkills(actor).extras.filter((extra) => extra.parentId === branch);
  const rows = models.map((model) => line({
    id: model.id,
    label: nameOf(model),
    name: model.name,
    unnamed: !model.name.trim(),
    level: model.level,
    item: carried.find((item) => modelSkillOf(actor, item)?.id === model.id),
  }));
  const seen = new Set();
  for (const item of carried) {
    if (modelSkillOf(actor, item) || seen.has(item.name)) continue;
    seen.add(item.name);
    rows.push(line({ label: item.name, level: SKILL_UNTRAINED_LEVEL, item }));
  }
  return {
    ranged,
    unknown: line({ label: localize('SPACEHOLDER.Skills.Unfamiliar'), level: SKILL_UNTRAINED_LEVEL }),
    rows: rows.sort((a, b) => Number(b.inHands) - Number(a.inHands)),
  };
}
