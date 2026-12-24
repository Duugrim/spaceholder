import { buildDamageTypeConfig, DEGRADATION_MODES, DAMAGE_TYPE_CATEGORIES } from './damage/damage-types.mjs';
import { INJURY_DESCRIPTORS } from './damage/injury-descriptors.mjs';
import { defaultDescriptor } from './damage/injury-description.mjs';

export const SPACEHOLDER = {};

/**
 * Damage-type registry. See module/helpers/damage/damage-types.mjs for the
 * authoritative source. The values here are deep-cloned so consumers may
 * safely mutate them (e.g. cache localized labels) without corrupting the
 * compile-time defaults.
 *
 * Materials override `transmission[T]` / `degradation[T]` per damage type;
 * see module/helpers/damage/materials-manager.mjs.
 * @type {Object<string, Object>}
 */
SPACEHOLDER.damageTypes = buildDamageTypeConfig();

/**
 * Available layer-degradation modes. Aligned with damage-resolver behaviour.
 * @type {Object<string, string>}
 */
SPACEHOLDER.degradationModes = { ...DEGRADATION_MODES };

/**
 * UI ordering for damage-type categories.
 * @type {string[]}
 */
SPACEHOLDER.damageTypeCategories = [...DAMAGE_TYPE_CATEGORIES];

/**
 * Registry of optional projectile builders. Each builder is a function
 *   `(ctx) => ApplicationsPackage`
 * where `ctx` includes `{ weapon, ammo, attacker, target, channel }` and the
 * returned package follows the structure defined in
 * `damage-resolver.normalizeApplications`.
 *
 * The resolver consults this registry only when an item declares
 * `projectile.builderId`; otherwise it uses the static `projectile.applications`.
 * @type {Object<string, Function>}
 */
SPACEHOLDER.applicationBuilders = {};

/**
 * Registry of injury descriptors keyed by damage-type id. Each entry is a
 * pure function `(ctx) => { segments, tooltipSegments }` that builds a
 * structured description of an injury for the actor sheet. `__default` is
 * the fallback used for unknown damage types and legacy data.
 * @type {Object<string, Function>}
 */
SPACEHOLDER.injuryDescriptors = {
  ...INJURY_DESCRIPTORS,
  __default: defaultDescriptor,
};

/**
 * The set of Ability Scores used within the system.
 * @type {Object}
 */
SPACEHOLDER.abilities = {
  end: 'SPACEHOLDER.Ability.End.long',
  str: 'SPACEHOLDER.Ability.Str.long',
  agi: 'SPACEHOLDER.Ability.Agi.long',
  cor: 'SPACEHOLDER.Ability.Cor.long',
  per: 'SPACEHOLDER.Ability.Per.long',
  int: 'SPACEHOLDER.Ability.Int.long',
  luc: 'SPACEHOLDER.Ability.Luc.long',
};

/**
 * ОД за фиксированный отрезок времени в бою (~1 с): за него считается «базовая» дистанция движения;
 * затем `system.speed` = этот отрезок / дистанция (ОД за 1 единицу дистанции для movement-manager).
 * @type {number}
 */
SPACEHOLDER.movementApTimeSlice = 10;

/**
 * Нижняя граница дистанции за отрезок (чтобы не делить на ноль при очень низкой подвижности).
 * @type {number}
 */
SPACEHOLDER.movementMinDistancePerSlice = 0.25;

/**
 * Нагрузка: до «переносимого веса» штрафа нет, от него до «поднимаемого» скорость падает до ×0.5,
 * выше — не нести (см. docs/code/reference/DERIVED_STATS.md). `enabled: false` отключает штраф.
 */
SPACEHOLDER.encumbrance = {
  enabled: true,
};

/**
 * Базовая цена (ОД) простых действий с предметом: взять в руки, убрать, надеть, снять, выбросить,
 * показать. Стартовые значения — подстраиваются здесь. Реальная цена = база с поправкой на скорость
 * действий (COR), см. `getEffectiveActionCost`. Тот же `hold` — цена шага «Взять в руки» в цепочке атаки.
 */
SPACEHOLDER.itemActionAp = {
  hold: 10,
  stow: 5,
  equip: 20,
  unequip: 10,
  drop: 5,
  show: 2,
};

/** Базовая цена в ОД общих действий персонажа (до поправки на скорость действий). */
SPACEHOLDER.actorActionAp = {
  dodge: 30,
  hide: 10,
  aim: 20, // one step of aiming
  recoverBalance: 10,
  lieDown: 5,
  standUp: 15,
};

/**
 * Конфигурация углов наводки персонажа и штрафов стандартного прицеливания.
 */
SPACEHOLDER.aimingArc = {
  segmentCount: 5,
  standardZoneCount: 4,
  defaultPurpleZoneDeg: 0, // the shooter's crit zone: nobody has it until something gives it
  defaultTotalArcDeg: 90,
  defaultZoneWeights: [5, 15, 25, 30],
  defaultDeadZoneDeg: 0,
  defaultDeviationBaseDeg: 1,
  deviationMultipliers: [0, 0, 1, 2, 4],
  // Colours of the zones in the order of the zones: crit, then the four standard ones. The look is in aiming-arc-style.mjs
  overlayColors: [0x9b59ff, 0x46d36a, 0xf0d04a, 0xf39c3d, 0xe05252],
};

/**
 * Standard aiming (wander reticle + turning laser). Luck is stamped on the
 * shot but does not yet change damage / hit location.
 */
SPACEHOLDER.aiming = {
  accuracyRefScore: 100,
  wanderDurationMs: 2000,
  turnRateDegPerSec: 180,
  turnRateMinDegPerSec: 30,
  laserLengthCells: 6,
  laserColor: 0xff4444,
  laserWidth: 2,
  laserSegments: 14,
  zoneDebugAlpha: 0.22,
  zoneDebugColor: 0x88c8ff,
  reticleRadiusPx: 5,
  reticleColor: 0xff6666,
  boardAimingClass: 'spaceholder-aiming-standard',
};

SPACEHOLDER.abilityAbbreviations = {
  end: 'SPACEHOLDER.Ability.End.abbr',
  str: 'SPACEHOLDER.Ability.Str.abbr',
  agi: 'SPACEHOLDER.Ability.Agi.abbr',
  cor: 'SPACEHOLDER.Ability.Cor.abbr',
  per: 'SPACEHOLDER.Ability.Per.abbr',
  int: 'SPACEHOLDER.Ability.Int.abbr',
  luc: 'SPACEHOLDER.Ability.Luc.abbr',
};

/**
 * Конфигурация целей модификаторов персонажа от надетых предметов.
 * Используется листом предмета и логикой актора.
 */
SPACEHOLDER.characterModifierTargets = {
  abilities: [
    { id: 'abilities.end', path: 'abilities.end.value', label: 'SPACEHOLDER.Modifiers.AbilitiesLong.End' },
    { id: 'abilities.str', path: 'abilities.str.value', label: 'SPACEHOLDER.Modifiers.AbilitiesLong.Str' },
    { id: 'abilities.agi', path: 'abilities.agi.value', label: 'SPACEHOLDER.Modifiers.AbilitiesLong.Agi' },
    { id: 'abilities.cor', path: 'abilities.cor.value', label: 'SPACEHOLDER.Modifiers.AbilitiesLong.Cor' },
    { id: 'abilities.per', path: 'abilities.per.value', label: 'SPACEHOLDER.Modifiers.AbilitiesLong.Per' },
    { id: 'abilities.int', path: 'abilities.int.value', label: 'SPACEHOLDER.Modifiers.AbilitiesLong.Int' },
    { id: 'abilities.luc', path: 'abilities.luc.value', label: 'SPACEHOLDER.Modifiers.AbilitiesLong.Luc' }
  ],
  derived: [],
  // Base values live in `system.params` (see DEFAULT_PARAMS in helpers/derived-stats.mjs);
  // modifiers add to them before the derived stats are computed.
  params: [
    { id: 'params.gravity', path: 'params.gravity', label: 'SPACEHOLDER.Modifiers.ParamTargets.Gravity' },
    { id: 'params.awarenessMult', path: 'params.awarenessMult', label: 'SPACEHOLDER.Modifiers.ParamTargets.AwarenessMult' },
    { id: 'params.willMult', path: 'params.willMult', label: 'SPACEHOLDER.Modifiers.ParamTargets.WillMult' },
    { id: 'params.turnStarts', path: 'params.turnStarts', label: 'SPACEHOLDER.Modifiers.ParamTargets.TurnStarts' }
  ]
};

/**
 * Canonical body-part IDs used by armor coverage and localization dictionary.
 * Keep in sync with SPACEHOLDER.BodyParts.* localization keys.
 */
SPACEHOLDER.bodyPartDictionary = [
  'head',
  'neck',
  'upperTorso',
  'lowerTorso',
  'leftShoulder',
  'rightShoulder',
  'leftArm',
  'rightArm',
  'leftHand',
  'rightHand',
  'leftThigh',
  'rightThigh',
  'leftShin',
  'rightShin',
  'leftFoot',
  'rightFoot',
  'torso',
  'cephalothorax',
  'abdomenSegment',
  'leftLeg',
  'rightLeg'
];

/**
 * Fallback anatomy for wearable coverage editor when item has no anatomy selected.
 */
SPACEHOLDER.wearableCoverageReferenceAnatomyId = 'humanoid';

