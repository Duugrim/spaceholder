import {
  ACTION_DRAG_TYPE,
  AIM_ACTION_ID,
  ATTACK_DRAG_TYPE,
  collectActorActions,
  collectWeaponQuickActions,
  executeActorAction,
  findActorAction,
  actionApShown,
  getFavoriteActionIds,
  listableActions,
  openItemInteractMenu,
  toggleFavoriteAction,
} from './actions/action-service.mjs';
import { describeApCounter } from './actions/transaction-ledger.mjs';
import { getWeaponData, lineShotReadiness, syncExternalChargeHostedRuntime } from './weapon/weapon-ammo-runtime.mjs';
import { buildAmmoDisplay, listWeaponAttacks, resolveActiveWeaponAttack, resolveEffectiveAttackParams } from './weapon/weapon-model.mjs';
import { previewItemAttack, previewModeSwitchAp, switchWeaponMode } from './weapon/attack-chain.mjs';
import { openSimpleContextMenu } from './simple-context-menu.mjs';
import { AIMING_CHANGED_HOOK } from './aiming-manager.mjs';
import { getSelectedItemIds, setSelectedItemIds } from './hud-selection.mjs';
import { HUD_STATE_STATUS_IDS, buildStatusChips, isShownAsChip } from './hud-statuses.mjs';
import { hitResistanceRange } from './shot-confidence.mjs';
import { handsNote } from './held-hands.mjs';
import { canShootFromHip, chooseHipFire, isHipFireChosen } from './hip-fire.mjs';
import { isByCover, setShootsThroughCover, shootsThroughCover } from './cover-tiles.mjs';
import { STATUS_IDS } from './status-effects.mjs';
import { movePathOf } from './status-lifecycle.mjs';
import { aimPlan } from './aim-action.mjs';
import { AIM_TARGETS, getAimTarget, setAimTarget } from './hit-location.mjs';
import { activeCombat, combatantForActor } from './actions/combat-action-log.mjs';
import { listActorInventoryTree } from './item-container.mjs';
import {
  ALL_KINDS,
  applyInventoryRowVisibility,
  buildItemGlyph,
  buildKindFilterStrip,
  inventoryRowVisibility,
  itemKinds,
  normalizeInventoryKind,
  syncKindFilterStrip,
} from './inventory-kinds.mjs';

const UI_ID = 'spaceholder-token-quick-hud';
const TEMPLATE_PATH = 'systems/spaceholder/templates/hud/token-quick-hud.hbs';
const ANCHOR_GAP_PX = 6;
const VIEWPORT_MARGIN_PX = 12;
/** Effect icons next to the AP and resistance pills; the rest is the «+N» with a tooltip. */
const EFFECT_ICON_LIMIT = 3;
/** Inline icon buttons per selected card group; the rest stay reachable via the ⋯ menu. */
const SELECTED_TOOL_LIMIT = 4;
const FX_LAYER_ID = 'spaceholder-token-quick-hud-fx';
/** Tray ↔ loadout flight duration. */
const FLY_MS = 340;
export const HIDE_HELD_ACTIONS_SETTING = 'tokenQuickHud.hideActionsOfHeldItems';
/** Client UI state of the side panels (not in the settings window). */
const IDENTITY_COLLAPSED_SETTING = 'tokenQuickHud.identityCollapsed';
const INVENTORY_OPEN_SETTING = 'tokenQuickHud.inventoryOpen';
const INVENTORY_KIND_SETTING = 'tokenQuickHud.inventoryKind';

let _hooksInstalled = false;
let _uiInstance = null;

/** @type {{ sceneId: string, tokenId: string }} */
let _gmLastTokenRef = { sceneId: '', tokenId: '' };

function _t(key, data = undefined) {
  try {
    const i18n = game?.i18n;
    if (!i18n) return key;
    return data ? i18n.format(key, data) : i18n.localize(key);
  } catch (_) {
    return key;
  }
}

/**
 * @param {Token} token
 * @param {User} user
 * @returns {boolean}
 */
function _userOwnsToken(token, user) {
  if (!token || !user) return false;
  if (user.isGM) return true;

  const actor = token.actor;
  if (actor?.isOwner) return true;

  try {
    const level = CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
    return token.document?.testUserPermission?.(user, level) ?? false;
  } catch (_) {
    return false;
  }
}

/**
 * @param {Token} token
 */
function _rememberGmToken(token) {
  const user = game?.user;
  if (!user?.isGM || !token?.document) return;

  _gmLastTokenRef = {
    sceneId: String(token.document.parent?.id ?? canvas?.scene?.id ?? ''),
    tokenId: String(token.document.id ?? ''),
  };
}

/**
 * @returns {Token|null}
 */
function _resolveGmLastToken() {
  const { sceneId, tokenId } = _gmLastTokenRef;
  if (!sceneId || !tokenId) return null;
  if (String(canvas?.scene?.id ?? '') !== sceneId) return null;

  const doc = canvas?.scene?.tokens?.get?.(tokenId) ?? null;
  const token = doc?.object ?? null;
  return token?.actor ? token : null;
}

/**
 * @returns {Token|null}
 */
function _findCharacterFallbackToken(user) {
  const character = user?.character;
  if (!character) return null;

  // Canvas tokens (not documents) of the character on the current scene, linked or not.
  const active = character.getActiveTokens?.(false, false) || [];
  return active.find((token) => token?.actor && _userOwnsToken(token, user)) ?? null;
}

/**
 * @returns {{ token: Token, tokenDoc: TokenDocument, source: 'selected'|'fallback'|'lastSelected' }|null}
 */
function _resolveHudToken() {
  const user = game?.user;
  if (!user || !canvas?.ready) return null;

  const controlled = canvas.tokens?.controlled || [];
  for (let i = controlled.length - 1; i >= 0; i -= 1) {
    const token = controlled[i];
    if (!token?.actor) continue;
    if (_userOwnsToken(token, user)) {
      _rememberGmToken(token);
      return {
        token,
        tokenDoc: token.document,
        source: 'selected',
      };
    }
  }

  const characterToken = _findCharacterFallbackToken(user);
  if (characterToken) {
    return {
      token: characterToken,
      tokenDoc: characterToken.document,
      source: 'fallback',
    };
  }

  if (user.isGM) {
    const lastToken = _resolveGmLastToken();
    if (lastToken) {
      return {
        token: lastToken,
        tokenDoc: lastToken.document,
        source: 'lastSelected',
      };
    }
  }

  return null;
}

/**
 * @param {Actor|null|undefined} actor
 * @returns {boolean} whether the HUD currently shows this actor
 */
function _isHudActor(actor) {
  if (!actor) return false;
  const resolved = _resolveHudToken();
  const hudActor = resolved?.token?.actor;
  return !!hudActor && String(hudActor.id ?? '') === String(actor.id ?? '');
}

function _getApDisplay(actor) {
  const ap = describeApCounter(actor);
  return { text: ap.text, empty: ap.empty, spent: ap.isSpent, tooltip: ap.tooltip };
}

function _actionBelongsToItem(action, itemUuid) {
  const uuid = String(itemUuid ?? '').trim();
  if (!uuid) return false;
  return String(action?.id ?? '').startsWith(`item.${uuid}.`);
}

/**
 * Partition by a set of item UUIDs so a later multi-weapon fire path can pass
 * more than one selected UUID without rewriting HUD filters.
 * @param {object} action
 * @param {Iterable<string>|Set<string>|string[]|null} itemUuids
 */
function _actionBelongsToAnyItem(action, itemUuids) {
  const ids = itemUuids instanceof Set ? itemUuids : new Set(itemUuids ?? []);
  for (const uuid of ids) {
    if (_actionBelongsToItem(action, uuid)) return true;
  }
  return false;
}

function _getCompactActionLabel(action, selectedHeldUuids = null) {
  const label = String(action?.label ?? '').trim();
  const sourceItemName = String(action?.sourceItemName ?? '').trim();
  if (!label || !sourceItemName || !_actionBelongsToAnyItem(action, selectedHeldUuids)) {
    return label;
  }

  const sourcePrefix = `${sourceItemName}:`;
  if (!label.startsWith(sourcePrefix)) return label;
  return label.slice(sourcePrefix.length).trim() || label;
}

export function getHideActionsOfHeldItems() {
  try {
    return game.settings.get('spaceholder', HIDE_HELD_ACTIONS_SETTING) !== false;
  } catch (_) {
    return true;
  }
}

export function registerTokenQuickHudSettings() {
  game.settings.register('spaceholder', HIDE_HELD_ACTIONS_SETTING, {
    name: 'SPACEHOLDER.TokenQuickHud.Settings.HideActionsOfHeldItems.Name',
    hint: 'SPACEHOLDER.TokenQuickHud.Settings.HideActionsOfHeldItems.Hint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: true,
    requiresReload: false,
    onChange: () => _scheduleFromHotbar(),
  });

  for (const [key, type, value] of [
    [IDENTITY_COLLAPSED_SETTING, Boolean, false],
    [INVENTORY_OPEN_SETTING, Boolean, false],
    [INVENTORY_KIND_SETTING, String, ALL_KINDS],
  ]) {
    game.settings.register('spaceholder', key, { scope: 'client', config: false, type, default: value });
  }
}

/**
 * @param {string} key
 * @param {unknown} fallback
 */
function _readClientSetting(key, fallback) {
  try {
    return game.settings.get('spaceholder', key) ?? fallback;
  } catch (_) {
    return fallback;
  }
}

/**
 * @param {string} key
 * @param {unknown} value
 */
function _writeClientSetting(key, value) {
  try {
    game.settings.set('spaceholder', key, value)?.catch?.(() => {});
  } catch (_) {
    // ignore
  }
}

/**
 * @param {ActionDescriptor} action
 * @param {import('./actions/action-service.mjs').ActionContext} ctx
 * @param {{ isFavorite?: boolean, selectedHeldUuids?: Set<string>|null, dragImg?: string, iconOnly?: boolean }} [opts]
 */
function _enrichActionForHud(action, ctx, {
  isFavorite = false,
  selectedHeldUuids = null,
  dragImg = '',
  iconOnly = false,
} = {}) {
  let enabled = true;
  let disabledReason = null;
  try {
    enabled = action.enabled ? action.enabled(ctx) : true;
    if (!enabled && action.disabledReason) {
      disabledReason = String(action.disabledReason(ctx) ?? '').trim() || null;
    }
  } catch (_) {
    enabled = false;
  }

  const label = String(action.label ?? '').trim();
  const apCost = actionApShown(ctx?.actor, action);
  // Icon-only buttons have no visible label or cost text: keep both in the tooltip.
  const named = iconOnly && apCost > 0
    ? `${label} (${apCost} ${_t('SPACEHOLDER.WeaponV3.Chain.ApShort')})`
    : label;
  const tooltip = disabledReason || named;

  return {
    id: String(action.id ?? '').trim(),
    label,
    compactLabel: _getCompactActionLabel(action, selectedHeldUuids),
    icon: String(action.icon ?? 'fa-solid fa-bolt').trim(),
    apCost,
    enabled,
    tooltip,
    isFavorite: !!isFavorite,
    iconOnly: !!iconOnly,
    dragImg,
  };
}

/**
 * Favorites first (in favorite order), then the rest in collect order.
 * @param {ActionDescriptor[]} actions
 * @param {string[]} favoriteIdList
 * @param {object} ctx
 * @param {{ selectedHeldUuids?: Set<string>|null, dragImgFor?: (action: object) => string, iconOnly?: boolean }} [opts]
 */
function _buildHudActions(actions, favoriteIdList, ctx, {
  selectedHeldUuids = null,
  dragImgFor = () => '',
  iconOnly = false,
} = {}) {
  const favoriteSet = new Set(favoriteIdList);
  const actionById = new Map(
    (actions ?? []).map((a) => [String(a?.id ?? '').trim(), a])
  );
  const result = [];
  const enrich = (action, isFavorite) => _enrichActionForHud(action, ctx, {
    isFavorite,
    selectedHeldUuids,
    dragImg: dragImgFor(action),
    iconOnly,
  });

  for (const id of favoriteIdList) {
    const action = actionById.get(id);
    if (action) result.push(enrich(action, true));
  }

  for (const action of actions ?? []) {
    const id = String(action?.id ?? '').trim();
    if (!id || favoriteSet.has(id)) continue;
    result.push(enrich(action, false));
  }

  return result;
}

/**
 * HUD card for a held item or a quick-access item not in hands.
 * @param {Actor} actor
 * @param {Item} item
 * @param {{ isStowed: boolean }} opts
 */
function _buildItemCard(actor, item, { isStowed }) {
  const name = String(item.name ?? '').trim() || item.uuid;
  const isWeapon = !!item.system?.itemFunctions?.isWeapon;
  const card = {
    itemId: String(item.id ?? '').trim(),
    itemUuid: String(item.uuid ?? '').trim(),
    name,
    img: String(item.img ?? '').trim(),
    icon: isWeapon ? 'fa-solid fa-gun' : 'fa-solid fa-hand',
    isWeapon,
    canAttack: !!item.canAttack,
    isStowed,
    ready: true,
    modeLabel: '',
    ammo: [],
    tooltip: name,
    notReadyLabel: _t('SPACEHOLDER.TokenQuickHud.NotReady'),
  };

  if (isWeapon) {
    const weapon = getWeaponData(item);
    const attack = resolveActiveWeaponAttack(weapon);
    const line = attack.line;
    for (const block of line?.ammoBlocks ?? []) {
      syncExternalChargeHostedRuntime(actor, item, block);
    }
    const readiness = line ? lineShotReadiness(weapon, line.id, actor) : { ready: false };
    const ammo = (line?.ammoBlocks ?? [])
      .map((b) => buildAmmoDisplay(b, actor, item))
      .filter((d) => d.text)
      .map((d) => ({
        ...d,
        isBar: d.style === 'bar',
        isPips: d.style === 'pips',
      }));
    const lineName = String(line?.name ?? '').trim();
    const modeName = String(attack.mode?.name ?? '').trim();
    const modeParts = [];
    if (attack.hasMultipleLines && lineName) modeParts.push(lineName);
    if (attack.hasMultipleModes && modeName) modeParts.push(modeName);

    card.ready = !!readiness?.ready;
    card.modeLabel = modeParts.join(' · ');
    card.ammo = ammo;
  }

  if (isStowed) card.tooltip = `${name} — ${_t('SPACEHOLDER.TokenQuickHud.StowedHint')}`;
  return card;
}

/**
 * Held items first, then quick-access items not in hands.
 * @param {Actor} actor
 */
function _collectItemCards(actor) {
  const held = [];
  const stowed = [];
  const actorItems = actor?.items ? Array.from(actor.items) : [];

  for (const item of actorItems) {
    if (item?.type !== 'item') continue;
    if (item.system?.held) {
      held.push(_buildItemCard(actor, item, { isStowed: false }));
    } else if (item.system?.quickAccess) {
      stowed.push(_buildItemCard(actor, item, { isStowed: true }));
    }
  }

  return { held, stowed };
}

/**
 * Rows of the quick inventory: every item of the actor as a tree (containers and weapons list what they hold),
 * with the kind glyph instead of the picture. `kind` hides the rows of other kinds.
 * @param {Actor} actor
 * @param {string} kind
 */
function _buildInventoryRows(actor, kind) {
  const rows = listActorInventoryTree(actor).map(({ item, depth, parentId }) => {
    const quantity = Math.max(0, Number(item.system?.quantity) || 0);
    const kinds = itemKinds(item);
    return {
      key: String(item.id),
      parentKey: String(parentId ?? ''),
      depth,
      kinds,
      kindsText: kinds.join(' '),
      itemId: String(item.id),
      itemUuid: String(item.uuid ?? ''),
      name: String(item.name ?? '').trim() || String(item.id),
      qtyText: quantity === 1 ? '' : `×${quantity}`,
      glyph: buildItemGlyph(item, _t),
      isHeld: !!item.system?.held,
      quickAccess: !!item.system?.quickAccess,
    };
  });
  const visibility = inventoryRowVisibility(rows, { kind });
  for (const row of rows) {
    const state = visibility.get(row.key);
    row.isHidden = state === 'hidden';
    row.isContext = state === 'context';
  }
  return rows;
}

/**
 * The quick inventory panel: kind strip, rows, labels.
 * @param {Actor} actor
 * @param {string} kind
 */
function _buildInventoryContext(actor, kind) {
  const rows = _buildInventoryRows(actor, kind);
  return {
    inventoryRows: rows,
    inventoryCount: rows.length,
    inventoryKinds: buildKindFilterStrip(rows, kind, _t),
    inventoryNoMatch: rows.length > 0 && rows.every((r) => r.isHidden || r.isContext),
    inventoryLabel: _t('SPACEHOLDER.TokenQuickHud.Inventory'),
    inventoryKindLabel: _t('SPACEHOLDER.Inventory.KindFilter'),
    inventoryNoMatchLabel: _t('SPACEHOLDER.Inventory.NoMatch'),
    inventoryEmptyLabel: _t('SPACEHOLDER.Inventory.Empty'),
    heldMarkLabel: _t('SPACEHOLDER.Inventory.Held'),
    quickAccessLabel: _t('SPACEHOLDER.Inventory.QuickAccess'),
  };
}

/**
 * Fire line / fire mode switchers for a weapon with more than one attack.
 * Lines switch to their first mode; the mode switcher lists the active line's
 * modes. A button is draggable (pinned attack shortcut) when it identifies
 * one attack: any mode button, or a line button of a single-mode line.
 * @param {Item} item
 * @returns {{ lineSwitch: object[], modeSwitch: object[] }}
 */
function _buildFireSwitches(item) {
  const weapon = getWeaponData(item);
  const empty = { lineSwitch: [], modeSwitch: [] };
  if (listWeaponAttacks(weapon).length < 2) return empty;

  const active = resolveActiveWeaponAttack(weapon);
  const lines = (weapon.lines ?? []).filter((l) => (l.modes ?? []).length);
  const apShort = _t('SPACEHOLDER.WeaponV3.Chain.ApShort');
  const label = (name, cost) => (cost > 0 ? `${name} (${cost} ${apShort})` : name);

  const lineSwitch = lines.length > 1
    ? lines.map((line) => {
      const isActive = line.id === active.lineId;
      const target = line.modes[0];
      const name = String(line.name || _t('SPACEHOLDER.WeaponV3.Line.Default'));
      return {
        lineId: line.id,
        modeId: target.id,
        name,
        isActive,
        tooltip: label(name, isActive ? 0 : previewModeSwitchAp(item, line.id, target.id)),
        draggable: line.modes.length === 1,
      };
    })
    : [];

  const activeLine = lines.find((l) => l.id === active.lineId) ?? lines[0];
  const modeSwitch = (activeLine?.modes ?? []).length > 1
    ? activeLine.modes.map((mode) => {
      const isActive = mode.id === active.modeId;
      const name = String(mode.name || _t('SPACEHOLDER.WeaponV3.Mode.Default'));
      return {
        lineId: activeLine.id,
        modeId: mode.id,
        name,
        isActive,
        tooltip: label(name, isActive ? 0 : previewModeSwitchAp(item, activeLine.id, mode.id)),
        draggable: true,
      };
    })
    : [];

  return { lineSwitch, modeSwitch };
}

/**
 * One-click weapon buttons (reload, load N, bolt) for a selected weapon: all the weapon has, greyed out with the
 * reason while they cannot be used. With several ammo blocks the label keeps the line/block prefix.
 * @param {Actor} actor
 * @param {Item} item
 * @param {object} ctx action context
 * @param {(action: object) => string} dragImgFor
 */
function _buildWeaponTools(actor, item, ctx, dragImgFor) {
  const quick = collectWeaponQuickActions(actor, item, ctx);
  const multiBlock = new Set(quick.map((a) => a.blockPrefix).filter(Boolean)).size > 1;
  return quick.map((action) => ({
    ..._enrichActionForHud(action, ctx, { dragImg: dragImgFor(action), iconOnly: true }),
    compactLabel: String((multiBlock ? action.label : action.menuLabel) || action.label || '').trim(),
    noFavorite: true,
  }));
}

/** Icons of the aim targets, in the order of the switch. */
const AIM_TARGET_ICONS = Object.freeze({
  [AIM_TARGETS.CENTER]: 'fa-solid fa-person',
  [AIM_TARGETS.HEAD]: 'fa-solid fa-head-side',
  [AIM_TARGETS.MANIPULATION]: 'fa-solid fa-hand',
  [AIM_TARGETS.MOVEMENT]: 'fa-solid fa-shoe-prints',
});

/**
 * The switch «what the shooter aims at»: one for the actor, whatever weapon it attacks with.
 * @param {Actor} actor
 */
function _buildAimSwitch(actor) {
  const current = getAimTarget(actor);
  return Object.entries(AIM_TARGET_ICONS).map(([id, icon]) => ({
    id,
    icon,
    active: id === current,
    label: _t(`SPACEHOLDER.AimTarget.${id}`),
  }));
}

/**
 * The button of the action «Aim» / «Wait» with the steps gathered.
 * @param {Actor} actor
 * @param {object[]} actions the actions of the actor
 */
function _buildAimButton(actor, actions) {
  const action = actions.find(({ id }) => id === AIM_ACTION_ID);
  if (!action) return null;
  const { steps, limit, reason } = aimPlan(actor);
  const cost = `${actionApShown(actor, action)} ${_t('SPACEHOLDER.WeaponV3.Chain.ApShort')}`;
  return {
    id: AIM_ACTION_ID,
    icon: action.icon,
    steps: `${steps}/${limit}`,
    active: steps > 0,
    disabled: !!reason,
    label: `${action.label} · ${reason || cost}`,
  };
}

/**
 * The switch «from the hip», while a selected weapon can be shot so. Who aims deliberately cannot turn it on.
 * @param {Actor} actor
 * @param {object[]} groups the selected items
 * @returns {{ active: boolean, disabled: boolean, label: string }|null}
 */
function _buildHipFireSwitch(actor, groups) {
  const possible = groups.some(({ itemId, canAttack }) => {
    const item = canAttack ? actor.items.get(itemId) : null;
    const weapon = item && getWeaponData(item);
    const attack = weapon && resolveActiveWeaponAttack(weapon);
    return !!attack && canShootFromHip(resolveEffectiveAttackParams(weapon, attack.lineId, attack.modeId));
  });
  if (!possible) return null;
  const active = isHipFireChosen(actor);
  return { active, disabled: !active && aimPlan(actor).steps > 0, label: _t('SPACEHOLDER.Aim.FromHip') };
}

/**
 * «Attack» button of a row of the selected-items block: every attack-capable item has its own. While the actor
 * aims with that item (or with no item at all, a debug aim) it turns into «Cancel attack» (`isAiming`).
 * @param {Actor} actor
 * @param {object} card the selected item
 */
function _buildAttackContext(actor, card) {
  const base = {
    show: !!card.canAttack,
    enabled: false,
    canDrag: false,
    isBlocked: false,
    isAiming: false,
    label: _t('SPACEHOLDER.TokenQuickHud.Attack'),
    itemId: card.itemId,
    itemUuid: card.itemUuid,
    unaffordable: false,
    prepText: '',
    shotText: '',
    tooltip: '',
  };
  if (!base.show) return base;

  const aiming = game.spaceholder?.aimingManager;
  const aimedUuid = aiming?.currentOptions?.weaponV3?.weaponItemUuid;
  if (aiming?.isAimingActor?.(actor) && (!aimedUuid || aimedUuid === card.itemUuid)) {
    return {
      ...base,
      enabled: true,
      isAiming: true,
      label: _t('SPACEHOLDER.TokenQuickHud.AttackCancel'),
      tooltip: _t('SPACEHOLDER.TokenQuickHud.AttackCancelTooltip'),
    };
  }

  const item = actor.items.get(card.itemId);
  const preview = previewItemAttack({ actor, item });
  const weapon = getWeaponData(item);
  const modeText = (weapon.lines ?? []).length > 1
    ? `${preview.lineName} / ${preview.modeName}`
    : preview.modeName;
  const target = [card.name, modeText].filter(Boolean).join(' · ');
  if (!preview.ok) {
    const reason = _t(`SPACEHOLDER.WeaponV3.Chain.Blocked.${preview.reason ?? 'unknown'}`);
    return { ...base, isBlocked: true, tooltip: reason };
  }

  // The price on the button: what it takes to start shooting (dim) + the first shot (red). The tooltip
  // spells out the same numbers, and the cost of each following shot of a burst / auto series.
  const apShort = _t('SPACEHOLDER.WeaponV3.Chain.ApShort');
  const costParts = [];
  if (preview.prepAp > 0) costParts.push(_t('SPACEHOLDER.TokenQuickHud.AttackCostPrep', { ap: `${preview.prepAp} ${apShort}` }));
  costParts.push(_t('SPACEHOLDER.TokenQuickHud.AttackCostShot', { ap: `${preview.shotAp} ${apShort}` }));
  if (preview.nextShotAp > 0) costParts.push(_t('SPACEHOLDER.TokenQuickHud.AttackCostNext', { ap: `${preview.nextShotAp} ${apShort}` }));
  // In combat the pool must cover the preparation and the first shot: the button stays clickable (it
  // explains itself) but reads as unavailable.
  const unaffordable = preview.affordable === false;
  const tooltip = _t('SPACEHOLDER.TokenQuickHud.AttackTooltip', { item: target, ap: costParts.join(', ') });
  return {
    ...base,
    enabled: true,
    canDrag: true,
    unaffordable,
    prepText: preview.prepAp > 0 ? String(preview.prepAp) : '',
    shotText: String(preview.shotAp),
    tooltip: unaffordable
      ? `${tooltip} — ${_t('SPACEHOLDER.ActionsSystem.Errors.NotEnoughAP', { need: preview.totalAp, have: preview.apLeft ?? 0 })}`
      : tooltip,
  };
}

/**
 * Icons of the effects the actor is under: temporary ones and those that carry a status (bleeding, poison…).
 * The four statuses of the state switches are not repeated here.
 * @param {Actor} actor
 * @param {Iterable<string>} [switchIds] ids of the statuses shown as switches
 */
function _collectEffectIcons(actor, switchIds = HUD_STATE_STATUS_IDS) {
  let effects = [];
  try {
    effects = Array.from(actor?.appliedEffects ?? []);
  } catch (_) {
    effects = [];
  }
  const icons = effects
    .filter((e) => e && !e.disabled && !e.isSuppressed)
    .filter((e) => e.isTemporary || e.statuses?.size)
    .filter((e) => !isShownAsChip(e.statuses, switchIds))
    .map((e) => ({ img: String(e.img ?? '').trim(), name: String(e.name ?? '').trim() }))
    .filter((e) => e.img);
  return {
    effects: icons.slice(0, EFFECT_ICON_LIMIT),
    effectsOverflow: Math.max(0, icons.length - EFFECT_ICON_LIMIT),
    effectsOverflowTooltip: icons.slice(EFFECT_ICON_LIMIT).map((e) => e.name).join(', '),
  };
}

/**
 * The state switches (statuses the rules read) and the hit resistance they add up to. What a run gives depends
 * on the shot, so it shows as a range («1–4»).
 * @param {Actor} actor
 */
function _buildStateContext(actor, tokenDoc = null) {
  const registry = CONFIG.statusEffects;
  const chips = buildStatusChips({ registry, actorType: actor.type, activeIds: actor.statuses ?? [] });
  const rangeText = ({ min, max }) => (max > min ? `${min}–${max}` : String(min));
  const path = movePathOf(actor, tokenDoc);
  const stateChips = chips.map((chip) => {
    const name = _t(chip.nameKey);
    const blockers = chip.blockedBy.map((id) => _t(registry[id]?.name ?? id)).join(', ');
    return {
      id: chip.id,
      img: chip.img,
      name,
      active: chip.active,
      disabled: chip.disabled,
      tooltip: chip.disabled
        ? _t('SPACEHOLDER.Effect.Blocked', { status: name, blockers })
        : chip.resistance == null ? name : _t('SPACEHOLDER.TokenQuickHud.StatusTooltip', {
          name,
          value: path && chip.id === STATUS_IDS.MOVING
            ? rangeText(hitResistanceRange({ statuses: [chip.id] }, path.length > 0))
            : chip.resistance,
        }),
    };
  });
  const range = hitResistanceRange(actor, !!path?.length, isByCover(tokenDoc));
  const resistance = range.max > 0 ? rangeText(range) : 0;
  const resistanceLabel = _t('SPACEHOLDER.TokenQuickHud.HitResistance');
  return {
    stateChips,
    hasStateChips: stateChips.length > 0,
    resistance,
    resistanceTooltip: resistanceLabel,
    resistanceAria: `${resistanceLabel}: ${resistance}`,
    statesLabel: _t('SPACEHOLDER.TokenQuickHud.States'),
  };
}

/**
 * «End turn» for the token whose turn it is in the running combat; nothing otherwise.
 * @param {Actor} actor
 * @param {TokenDocument|null} tokenDoc
 * @returns {{ combatId: string, label: string }|null}
 */
function _buildEndTurn(actor, tokenDoc) {
  const combat = activeCombat();
  if (!combat) return null;
  const combatant = combatantForActor(actor, tokenDoc, combat);
  const activeId = String(combat.getFlag('spaceholder', 'combatState')?.activeTurn?.combatantId ?? '').trim();
  if (!combatant || !activeId || combatant.id !== activeId) return null;
  return { combatId: combat.id, label: _t('SPACEHOLDER.Combat.EndTurn') };
}

/**
 * Mark chips that wrapped past the visible height of a fixed-height chip list
 * as clipped (hidden + inert) so only whole chips are ever shown.
 * @param {HTMLElement} list
 * @returns {number} number of clipped chips
 */
function _markClippedChips(list) {
  const chips = Array.from(list.querySelectorAll(':scope > .sh-action-chip'));
  const listTop = list.getBoundingClientRect().top;
  const visibleBottom = list.clientHeight + 1;
  let clipped = 0;
  for (const chip of chips) {
    const isClipped = chip.getBoundingClientRect().bottom - listTop > visibleBottom;
    chip.classList.toggle('is-clipped', isClipped);
    chip.toggleAttribute('inert', isClipped);
    if (isClipped) clipped += 1;
  }
  return clipped;
}

/**
 * Positions of the item cards by zone (`tray` = middle block, `selected` = loadout).
 * @param {HTMLElement} root
 * @returns {Map<string, { zone: string, rect: DOMRect, node: HTMLElement }>}
 */
function _captureZones(root) {
  const zones = new Map();
  for (const node of root.querySelectorAll('[data-zone][data-item-id]')) {
    zones.set(String(node.dataset.itemId), {
      zone: String(node.dataset.zone),
      rect: node.getBoundingClientRect(),
      node,
    });
  }
  return zones;
}

/**
 * `clip-path` that shows only the top-left `w × h` part of a `W × H` box.
 * @param {{ width: number, height: number }} full
 * @param {{ width: number, height: number }} part
 * @returns {string}
 */
function _clipToPart(full, part) {
  const right = Math.max(0, full.width - part.width);
  const bottom = Math.max(0, full.height - part.height);
  return `inset(0px ${right}px ${bottom}px 0px)`;
}

function _emptyContext() {
  return {
    isEmpty: true,
    isExpanded: false,
    actorName: _t('SPACEHOLDER.TokenQuickHud.NoToken'),
    tokenImg: '',
    showAp: false,
    apText: '',
    apTooltip: _t('SPACEHOLDER.ActionsSystem.UI.CurrentAP'),
    ariaLabel: _t('SPACEHOLDER.TokenQuickHud.AriaLabelEmpty'),
  };
}

/**
 * @param {Element|null} el
 * @returns {{ action: string, actionId: string, itemId: string, modeId: string, scope: string }}
 */
function _focusKeyOf(el) {
  return {
    action: String(el?.dataset?.action ?? ''),
    actionId: String(el?.dataset?.actionId ?? ''),
    itemId: String(el?.dataset?.itemId ?? ''),
    modeId: String(el?.dataset?.modeId ?? ''),
    scope: String(el?.dataset?.focusScope ?? ''),
    statusId: String(el?.dataset?.statusId ?? ''),
    kind: String(el?.dataset?.kind ?? ''),
  };
}

class TokenQuickHud {
  constructor() {
    this._renderSeq = 0;
    this._scheduled = null;
    this._isExpanded = false;
    /** Side panel state; read from the client settings on first use. */
    this._identityCollapsed = null;
    this._inventoryOpen = null;
    this._inventoryKind = null;
    this._anchorResizeObserver = null;
    this._onRootClick = this._onRootClick.bind(this);
    this._onRootContextMenu = this._onRootContextMenu.bind(this);
    this._onRootKeydown = this._onRootKeydown.bind(this);
    this._onRootDragStart = this._onRootDragStart.bind(this);
    this._onWindowResize = this._onWindowResize.bind(this);
  }

  get element() {
    return document.getElementById(UI_ID);
  }

  get identityCollapsed() {
    this._identityCollapsed ??= !!_readClientSetting(IDENTITY_COLLAPSED_SETTING, false);
    return this._identityCollapsed;
  }

  get inventoryOpen() {
    this._inventoryOpen ??= !!_readClientSetting(INVENTORY_OPEN_SETTING, false);
    return this._inventoryOpen;
  }

  get inventoryKind() {
    this._inventoryKind ??= normalizeInventoryKind(_readClientSetting(INVENTORY_KIND_SETTING, ALL_KINDS));
    return this._inventoryKind;
  }

  async _buildContext() {
    const resolved = _resolveHudToken();
    if (!resolved?.token?.actor) return _emptyContext();

    const { token, tokenDoc } = resolved;
    const actor = token.actor;
    const user = game?.user;
    const editable = !!actor?.isOwner || !!user?.isGM;

    const { context, actions } = collectActorActions(actor, { tokenDoc, editable });
    const favoriteIdList = getFavoriteActionIds(actor);
    const { held, stowed } = _collectItemCards(actor);
    const cards = [...held, ...stowed];
    const cardById = new Map(cards.map((c) => [c.itemId, c]));

    const selectedIds = getSelectedItemIds(actor).filter((id) => cardById.has(id));
    const selectedSet = new Set(selectedIds);
    const selectedCards = selectedIds.map((id) => cardById.get(id));
    // Selected items move from the tray (middle block) to the loadout (top block).
    const trayHeld = held.filter((c) => !selectedSet.has(c.itemId));
    const trayStowed = stowed.filter((c) => !selectedSet.has(c.itemId));

    const actorImg = String(actor.img ?? '').trim();
    const itemImgByUuid = new Map(
      Array.from(actor.items ?? []).map((i) => [String(i.uuid ?? ''), String(i.img ?? '').trim()])
    );
    const dragImgFor = (action) => {
      const id = String(action?.id ?? '');
      if (action?.source === 'item') {
        for (const [uuid, img] of itemImgByUuid) {
          if (img && id.startsWith(`item.${uuid}.`)) return img;
        }
      }
      return actorImg;
    };

    // Simple item actions (take off, drop…) show up only when favorited; a favorite is pinned to the HUD
    // even where the action is not a quickbar action by default.
    const favoriteSet = new Set(favoriteIdList);
    const quickbarActions = listableActions(actions, favoriteSet)
      .filter((a) => a?.showInQuickbar !== false || favoriteSet.has(a.id));
    const cardUuids = new Set(cards.map((c) => c.itemUuid).filter(Boolean));
    const generalSource = getHideActionsOfHeldItems()
      ? quickbarActions.filter((a) => !_actionBelongsToAnyItem(a, cardUuids))
      : quickbarActions;
    const generalActions = _buildHudActions(generalSource, favoriteIdList, context, { dragImgFor });

    const selectedGroups = selectedCards.map((card) => {
      const item = actor.items.get(card.itemId);
      const uuids = new Set([card.itemUuid]);
      const itemActions = _buildHudActions(
        quickbarActions.filter((a) => _actionBelongsToAnyItem(a, uuids)),
        favoriteIdList,
        context,
        { selectedHeldUuids: uuids, dragImgFor, iconOnly: true },
      );
      const canAttack = card.canAttack && !!item;
      const { lineSwitch, modeSwitch } = canAttack ? _buildFireSwitches(item) : { lineSwitch: [], modeSwitch: [] };
      const weaponTools = canAttack
        ? _buildWeaponTools(actor, item, context, () => card.img).slice(0, SELECTED_TOOL_LIMIT)
        : [];
      const notReady = canAttack && !card.ready;
      return {
        itemId: card.itemId,
        itemUuid: card.itemUuid,
        name: card.name,
        img: card.img,
        icon: card.icon,
        isStowed: card.isStowed,
        deselectLabel: _t('SPACEHOLDER.TokenQuickHud.DeselectItem'),
        toolsLabel: _t('SPACEHOLDER.TokenQuickHud.SelectedWeaponTools', { name: card.name }),
        menuLabel: _t(canAttack ? 'SPACEHOLDER.TokenQuickHud.WeaponMenu' : 'SPACEHOLDER.TokenQuickHud.ItemMenu'),
        canAttack,
        attack: _buildAttackContext(actor, card),
        notReady,
        notReadyLabel: card.notReadyLabel,
        ammo: card.ammo,
        lineSwitch,
        modeSwitch,
        hasModes: modeSwitch.length > 0,
        weaponTools,
        itemTools: itemActions.slice(0, SELECTED_TOOL_LIMIT),
        // Line-bound block: fire selectors, ammo counter and reload/load buttons.
        hasLoadout: canAttack
          && (lineSwitch.length > 0 || modeSwitch.length > 0 || card.ammo.length > 0 || weaponTools.length > 0 || notReady),
      };
    });

    const tokenImg = String(tokenDoc?.texture?.src ?? actor.img ?? '').trim();
    const actorName = String(actor.name ?? tokenDoc?.name ?? '').trim();
    const ap = _getApDisplay(actor);
    if (!generalActions.length) this._isExpanded = false;

    return {
      isEmpty: false,
      isExpanded: this._isExpanded,
      identityCollapsed: this.identityCollapsed,
      identityToggleLabel: _t(this.identityCollapsed
        ? 'SPACEHOLDER.TokenQuickHud.ExpandPanel'
        : 'SPACEHOLDER.TokenQuickHud.CollapsePanel'),
      inventoryOpen: this.inventoryOpen,
      ..._buildInventoryContext(actor, this.inventoryKind),
      canEditItems: editable,
      actorId: String(actor.id ?? ''),
      actorName,
      tokenImg,
      isCharacter: actor.type === 'character',
      showAp: actor.type === 'character',
      apText: ap.text,
      apEmpty: ap.empty,
      apSpent: ap.spent,
      apTooltip: ap.tooltip,
      ..._buildStateContext(actor, tokenDoc),
      ..._collectEffectIcons(actor),
      endTurn: editable ? _buildEndTurn(actor, tokenDoc) : null,
      canConfigureToken: !!tokenDoc?.isOwner,
      generalActions,
      hasActions: generalActions.length > 0,
      actionCount: generalActions.length,
      handsNote: handsNote(actor),
      heldCards: trayHeld,
      stowedCards: trayStowed,
      hasCards: trayHeld.length + trayStowed.length > 0,
      hasStowedCards: trayStowed.length > 0,
      selectedGroups,
      aimSwitch: editable && selectedGroups.some((g) => g.canAttack) ? _buildAimSwitch(actor) : null,
      aimButton: _buildAimButton(actor, actions),
      aimSwitchLabel: _t('SPACEHOLDER.AimTarget.Title'),
      hipFire: _buildHipFireSwitch(actor, selectedGroups),
      throughCover: shootsThroughCover(actor),
      throughCoverLabel: _t('SPACEHOLDER.Cover.Through'),
      hasSelection: selectedGroups.length > 0,
      noActionsLabel: _t('SPACEHOLDER.ActionsSystem.UI.NoActions'),
      heldLabel: _t('SPACEHOLDER.TokenQuickHud.HeldItems'),
      selectedLabel: _t('SPACEHOLDER.TokenQuickHud.SelectedItems'),
      quickActionsLabel: _t('SPACEHOLDER.TokenQuickHud.QuickActions'),
      expandLabel: _t('SPACEHOLDER.TokenQuickHud.ExpandActions'),
      collapseLabel: _t('SPACEHOLDER.TokenQuickHud.CollapseActions'),
      viewPortraitLabel: _t('SPACEHOLDER.TokenQuickHud.ViewPortrait'),
      panToTokenLabel: _t('SPACEHOLDER.TokenQuickHud.PanToToken'),
      openSheetLabel: _t('SPACEHOLDER.TokenQuickHud.OpenSheet'),
      openTokenConfigLabel: _t('SPACEHOLDER.TokenQuickHud.OpenTokenConfig'),
      fireLineLabel: _t('SPACEHOLDER.TokenQuickHud.FireLine'),
      fireModeLabel: _t('SPACEHOLDER.TokenQuickHud.FireMode'),
      healthLabel: _t('SPACEHOLDER.TokenQuickHud.Health'),
      ariaLabel: _t('SPACEHOLDER.TokenQuickHud.AriaLabel', { name: actorName }),
    };
  }

  _cancelScheduledRender() {
    if (!this._scheduled) return;
    try { clearTimeout(this._scheduled); } catch (_) {}
    this._scheduled = null;
  }

  _disconnectAnchorObserver() {
    if (!this._anchorResizeObserver) return;
    try { this._anchorResizeObserver.disconnect(); } catch (_) {}
    this._anchorResizeObserver = null;
  }

  /**
   * @param {HTMLElement|null} hotbarEl
   * @param {HTMLElement} panelEl
   */
  _bindAnchorObserver(hotbarEl, panelEl) {
    this._disconnectAnchorObserver();
    if (typeof ResizeObserver !== 'function' || !panelEl) return;

    const hotbar = hotbarEl instanceof HTMLElement
      ? hotbarEl
      : document.getElementById('hotbar');
    const actionBar = hotbar?.querySelector?.('#action-bar') ?? document.getElementById('action-bar');
    const preview = panelEl.querySelector('.sh-token-quick-hud__preview');

    const observer = new ResizeObserver(() => {
      if (!panelEl.isConnected) return;
      this._syncAnchorPosition(hotbar, panelEl);
      this._syncActionOverflow(panelEl);
    });

    if (hotbar instanceof HTMLElement) observer.observe(hotbar);
    if (actionBar instanceof HTMLElement && actionBar !== hotbar) observer.observe(actionBar);
    if (preview instanceof HTMLElement) observer.observe(preview);
    // Side panels fold and unfold: the center column has to stay over the hotbar.
    observer.observe(panelEl);
    this._anchorResizeObserver = observer;
  }

  /**
   * @param {HTMLElement|null} root
   * @returns {ReturnType<typeof _focusKeyOf>|null}
   */
  _captureFocusKey(root) {
    const active = document.activeElement;
    if (!(root instanceof HTMLElement) || !(active instanceof HTMLElement) || !root.contains(active)) {
      return null;
    }

    const control = active.closest('[data-action]');
    if (!(control instanceof HTMLElement) || !root.contains(control)) return null;
    return _focusKeyOf(control);
  }

  /**
   * @param {HTMLElement} root
   * @param {Partial<ReturnType<typeof _focusKeyOf>>|null} key
   */
  _restoreFocus(root, key) {
    if (!key?.action || !(root instanceof HTMLElement)) return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement
      && active !== document.body
      && !root.contains(active)
    ) {
      return;
    }

    const controls = Array.from(root.querySelectorAll('[data-action]'));
    const matches = (control, includeScope) => (
      control instanceof HTMLElement
      && !control.matches(':disabled')
      && !control.closest('[inert]')
      && String(control.dataset.action ?? '') === String(key.action ?? '')
      && (!key.actionId || String(control.dataset.actionId ?? '') === String(key.actionId))
      && (!key.itemId || String(control.dataset.itemId ?? '') === String(key.itemId))
      && (!key.modeId || String(control.dataset.modeId ?? '') === String(key.modeId))
      && (!key.statusId || String(control.dataset.statusId ?? '') === String(key.statusId))
      && (!key.kind || String(control.dataset.kind ?? '') === String(key.kind))
      && (!includeScope || !key.scope || String(control.dataset.focusScope ?? '') === String(key.scope))
    );

    const target = controls.find((control) => matches(control, true))
      ?? controls.find((control) => matches(control, false))
      ?? root.querySelector('[data-action="select-held-item"]');

    if (target instanceof HTMLElement) {
      try { target.focus({ preventScroll: true }); } catch (_) { target.focus(); }
    }
  }

  /**
   * Mark selected-card tool buttons and general action chips that do not fit
   * as clipped (inert) and show the overflow count on the drawer toggle.
   * @param {HTMLElement} root
   */
  _syncActionOverflow(root) {
    for (const tools of root?.querySelectorAll?.('.sh-token-quick-hud__selected-tools') ?? []) {
      _markClippedChips(tools);
    }

    const list = root?.querySelector?.('.sh-token-quick-hud__preview');
    const toggle = root?.querySelector?.('[data-action="toggle-drawer"]');
    if (!(list instanceof HTMLElement)) return;

    const clipped = _markClippedChips(list);

    if (!(toggle instanceof HTMLElement)) return;
    const count = toggle.querySelector('.sh-token-quick-hud__overflow-count');
    if (count) count.textContent = clipped > 0 ? `+${clipped}` : '';
    const canExpand = clipped > 0 || this._isExpanded;
    toggle.hidden = !canExpand;
  }

  /**
   * @param {HTMLElement} root
   * @param {boolean} expanded
   * @param {{ focusToggle?: boolean }} [options]
   */
  _setDrawerExpanded(root, expanded, { focusToggle = false } = {}) {
    if (!(root instanceof HTMLElement)) return;

    const drawer = root.querySelector('.sh-token-quick-hud__drawer');
    const toggle = root.querySelector('[data-action="toggle-drawer"]');
    this._isExpanded = !!expanded && drawer instanceof HTMLElement && toggle instanceof HTMLElement;
    root.dataset.expanded = this._isExpanded ? 'true' : 'false';

    if (drawer instanceof HTMLElement) {
      drawer.setAttribute('aria-hidden', this._isExpanded ? 'false' : 'true');
      drawer.toggleAttribute('inert', !this._isExpanded);
      drawer.toggleAttribute('hidden', !this._isExpanded);
    }

    if (toggle instanceof HTMLElement) {
      const label = _t(this._isExpanded
        ? 'SPACEHOLDER.TokenQuickHud.CollapseActions'
        : 'SPACEHOLDER.TokenQuickHud.ExpandActions');
      toggle.setAttribute('aria-expanded', this._isExpanded ? 'true' : 'false');
      toggle.setAttribute('aria-label', label);
      toggle.dataset.tooltip = label;
      if (focusToggle) {
        try { toggle.focus({ preventScroll: true }); } catch (_) { toggle.focus(); }
      }
    }
  }

  /**
   * @param {HTMLElement|null} hotbarEl
   * @param {HTMLElement} panelEl
   */
  _syncAnchorPosition(hotbarEl, panelEl) {
    if (!panelEl) return;

    const hotbar = hotbarEl instanceof HTMLElement
      ? hotbarEl
      : document.getElementById('hotbar');
    const actionBar = hotbar?.querySelector?.('#action-bar') ?? document.getElementById('action-bar');
    const anchor = actionBar instanceof HTMLElement ? actionBar : hotbar;

    if (!hotbar?.getBoundingClientRect || !anchor?.getBoundingClientRect) {
      panelEl.style.left = '50%';
      panelEl.style.bottom = '72px';
      panelEl.style.transform = 'translateX(-50%)';
      return;
    }

    const hotbarRect = hotbar.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    if (!panelEl.classList.contains('is-empty') && anchorRect.width > 0) {
      panelEl.style.setProperty('--sh-token-quick-hud-anchor-width', `${Math.round(anchorRect.width)}px`);
    } else {
      panelEl.style.removeProperty('--sh-token-quick-hud-anchor-width');
    }
    const panelRect = panelEl.getBoundingClientRect();
    const panelWidth = Math.max(0, panelRect.width);
    // The center column (cards, actions) sits over the hotbar; the side panels hang off its sides.
    const stackRect = panelEl.querySelector('.sh-token-quick-hud__stack')?.getBoundingClientRect?.();
    const centerOffset = stackRect?.width > 0
      ? (stackRect.left - panelRect.left) + (stackRect.width / 2)
      : panelWidth / 2;
    const idealLeft = anchorRect.left + (anchorRect.width / 2) - centerOffset;
    const maxLeft = window.innerWidth - VIEWPORT_MARGIN_PX - panelWidth;
    const left = maxLeft >= VIEWPORT_MARGIN_PX
      ? Math.min(Math.max(idealLeft, VIEWPORT_MARGIN_PX), maxLeft)
      : (window.innerWidth - panelWidth) / 2;
    const bottom = Math.max(0, window.innerHeight - hotbarRect.top + ANCHOR_GAP_PX);

    panelEl.style.left = `${Math.round(left)}px`;
    panelEl.style.bottom = `${bottom}px`;
    panelEl.style.transform = 'none';
  }

  /**
   * Fold / unfold the identity panel (portrait, name, AP, states) down to the portrait and the name.
   * @param {HTMLElement} root
   * @param {boolean} collapsed
   */
  _setIdentityCollapsed(root, collapsed) {
    this._identityCollapsed = !!collapsed;
    _writeClientSetting(IDENTITY_COLLAPSED_SETTING, this._identityCollapsed);
    root.dataset.identity = this._identityCollapsed ? 'collapsed' : 'open';
    const toggle = root.querySelector('[data-action="toggle-identity"]');
    if (toggle instanceof HTMLElement) {
      const label = _t(this._identityCollapsed
        ? 'SPACEHOLDER.TokenQuickHud.ExpandPanel'
        : 'SPACEHOLDER.TokenQuickHud.CollapsePanel');
      toggle.setAttribute('aria-expanded', this._identityCollapsed ? 'false' : 'true');
      toggle.setAttribute('aria-label', label);
      toggle.dataset.tooltip = label;
    }
    this._syncAnchorPosition(document.getElementById('hotbar'), root);
  }

  /**
   * Open / close the quick inventory.
   * @param {HTMLElement} root
   * @param {boolean} open
   */
  _setInventoryOpen(root, open) {
    this._inventoryOpen = !!open;
    _writeClientSetting(INVENTORY_OPEN_SETTING, this._inventoryOpen);
    root.dataset.inventory = this._inventoryOpen ? 'open' : 'closed';
    root.querySelector('[data-action="toggle-inventory"]')
      ?.setAttribute('aria-expanded', this._inventoryOpen ? 'true' : 'false');
    this._syncAnchorPosition(document.getElementById('hotbar'), root);
  }

  /**
   * Filter the quick inventory by kind, in place (no re-render, the list keeps its scroll).
   * @param {HTMLElement} root
   * @param {string} kind
   */
  _setInventoryKind(root, kind) {
    this._inventoryKind = normalizeInventoryKind(kind);
    _writeClientSetting(INVENTORY_KIND_SETTING, this._inventoryKind);
    const body = root.querySelector('.sh-token-quick-hud__inventory-body');
    syncKindFilterStrip(body?.querySelector('.sh-kind-strip'), this._inventoryKind);
    applyInventoryRowVisibility(body, { kind: this._inventoryKind });
  }

  _onWindowResize() {
    const el = this.element;
    if (!el) return;
    this._syncAnchorPosition(document.getElementById('hotbar'), el);
    this._syncActionOverflow(el);
  }

  _detachRootListeners(el) {
    if (!el) return;
    try { el.removeEventListener('click', this._onRootClick); } catch (_) {}
    try { el.removeEventListener('contextmenu', this._onRootContextMenu); } catch (_) {}
    try { el.removeEventListener('keydown', this._onRootKeydown); } catch (_) {}
    try { el.removeEventListener('dragstart', this._onRootDragStart); } catch (_) {}
  }

  async render({ hotbarApp = null, focusKey = null } = {}) {
    const hotbarEl = (hotbarApp?.element instanceof HTMLElement)
      ? hotbarApp.element
      : (hotbarApp?.element?.[0] ?? document.getElementById('hotbar'));
    const initialExisting = this.element;
    const restoreFocusKey = focusKey ?? this._captureFocusKey(initialExisting);

    const seq = ++this._renderSeq;
    const ctx = await this._buildContext();

    if (seq !== this._renderSeq) return;

    const html = await foundry.applications.handlebars.renderTemplate(TEMPLATE_PATH, ctx);
    if (seq !== this._renderSeq) return;

    const wrap = document.createElement('div');
    wrap.innerHTML = String(html || '').trim();
    const nextEl = wrap.firstElementChild;
    if (!nextEl) return;

    this._disconnectAnchorObserver();

    const existing = this.element;
    const prevZones = existing ? _captureZones(existing) : null;
    const prevInventoryScroll = existing?.querySelector('[data-inventory-list]')?.scrollTop ?? 0;
    if (existing) {
      this._detachRootListeners(existing);
      try { existing.replaceWith(nextEl); } catch (_) {
        try { existing.remove(); } catch (_) {}
        document.body.appendChild(nextEl);
      }
    } else {
      document.body.appendChild(nextEl);
    }

    nextEl.addEventListener('click', this._onRootClick);
    nextEl.addEventListener('contextmenu', this._onRootContextMenu);
    nextEl.addEventListener('keydown', this._onRootKeydown);
    nextEl.addEventListener('dragstart', this._onRootDragStart);
    this._setDrawerExpanded(nextEl, this._isExpanded);
    this._syncAnchorPosition(hotbarEl, nextEl);
    this._syncActionOverflow(nextEl);
    this._bindAnchorObserver(hotbarEl, nextEl);
    if (prevZones && existing?.dataset.actorId === nextEl.dataset.actorId) {
      this._animateZoneChanges(prevZones, nextEl);
      const list = nextEl.querySelector('[data-inventory-list]');
      if (list) list.scrollTop = prevInventoryScroll;
    }

    requestAnimationFrame(() => {
      if (!nextEl.isConnected) return;
      this._syncAnchorPosition(hotbarEl, nextEl);
      this._syncActionOverflow(nextEl);
      this._restoreFocus(nextEl, restoreFocusKey);
    });
  }

  destroy() {
    this._cancelScheduledRender();
    this._disconnectAnchorObserver();
    document.getElementById(FX_LAYER_ID)?.remove();
    const el = this.element;
    if (!el) return;
    this._detachRootListeners(el);
    el.remove();
  }

  /**
   * Overlay for flying card ghosts. It reuses the HUD classes so ghosts keep
   * their styling, but sits outside the HUD root (which is replaced on render
   * and has a transform that would offset `position: fixed` children).
   * @returns {HTMLElement}
   */
  _ensureFxLayer() {
    let layer = document.getElementById(FX_LAYER_ID);
    if (!layer) {
      layer = document.createElement('div');
      layer.id = FX_LAYER_ID;
      layer.className = 'spaceholder sh-token-quick-hud sh-token-quick-hud__fx';
      layer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(layer);
    }
    return layer;
  }

  /**
   * Items that changed zone (tray ↔ loadout) fly to their new place: a ghost of
   * the old card travels and dissolves while the new card unfolds in place.
   * @param {ReturnType<typeof _captureZones>} prevZones
   * @param {HTMLElement} nextEl
   */
  _animateZoneChanges(prevZones, nextEl) {
    if (typeof Element.prototype.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;

    const moves = [];
    for (const el of nextEl.querySelectorAll('[data-zone][data-item-id]')) {
      const prev = prevZones.get(String(el.dataset.itemId));
      if (!prev || prev.zone === el.dataset.zone) continue;
      moves.push({ el, prev, to: el.getBoundingClientRect() });
    }
    if (!moves.length) return;

    const layer = this._ensureFxLayer();
    for (const { el, prev, to } of moves) {
      const from = prev.rect;
      const grows = to.width > from.width || to.height > from.height;
      const shrinks = to.width < from.width || to.height < from.height;

      // The card at its final place: unfolds from the old card's size.
      const hidden = { opacity: 0, clipPath: grows ? _clipToPart(to, from) : 'inset(0px)' };
      el.animate(
        [hidden, { ...hidden, offset: 0.45 }, { opacity: 1, clipPath: 'inset(0px)' }],
        { duration: FLY_MS, easing: 'ease-out', fill: 'backwards' },
      );
      // The attack button of the row comes in with the card.
      el.closest('.sh-token-quick-hud__selected-row')?.querySelector('.sh-token-quick-hud__attack')?.animate(
        [{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }],
        { duration: FLY_MS, easing: 'ease-out', fill: 'backwards' },
      );

      // Ghost of the old card: flies to the new place and dissolves.
      const ghost = prev.node.cloneNode(true);
      ghost.removeAttribute('draggable');
      ghost.setAttribute('inert', '');
      Object.assign(ghost.style, {
        position: 'fixed',
        left: `${from.left}px`,
        top: `${from.top}px`,
        width: `${from.width}px`,
        height: `${from.height}px`,
        minWidth: '0',
        maxWidth: 'none',
        margin: '0',
        pointerEvents: 'none',
        zIndex: '1',
      });
      layer.appendChild(ghost);
      const flight = ghost.animate(
        [
          { transform: 'translate(0px, 0px)', opacity: 1, clipPath: 'inset(0px)' },
          { opacity: 1, offset: 0.6 },
          {
            transform: `translate(${to.left - from.left}px, ${to.top - from.top}px)`,
            opacity: 0,
            clipPath: shrinks ? _clipToPart(from, to) : 'inset(0px)',
          },
        ],
        { duration: FLY_MS, easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)', fill: 'forwards' },
      );
      const cleanup = () => ghost.remove();
      flight.addEventListener('finish', cleanup);
      flight.addEventListener('cancel', cleanup);
      // Animation events wait for a rendered frame; never leave a ghost behind.
      setTimeout(cleanup, FLY_MS + 150);
    }
  }

  /**
   * @returns {{ token: Token, tokenDoc: TokenDocument, actor: Actor, editable: boolean }|null}
   */
  _resolveActorContext() {
    const resolved = _resolveHudToken();
    const actor = resolved?.token?.actor;
    if (!actor) return null;
    return {
      token: resolved.token,
      tokenDoc: resolved.tokenDoc,
      actor,
      editable: !!actor.isOwner || !!game.user?.isGM,
    };
  }

  /**
   * Item interact menu for a card, a selected-item row or a quick inventory row.
   * @param {HTMLElement} hostEl element carrying `data-item-id` / `data-item-uuid` (`data-item-host`)
   * @param {MouseEvent|KeyboardEvent|null} ev
   * @param {HTMLElement} [anchorElement]
   * @param {Partial<ReturnType<typeof _focusKeyOf>>|null} [focusKey] control to refocus afterwards
   */
  async _openItemMenu(hostEl, ev, anchorElement = hostEl, focusKey = null) {
    if (!(hostEl instanceof HTMLElement)) return;
    const resolved = this._resolveActorContext();
    if (!resolved) return;

    const { tokenDoc, actor, editable } = resolved;
    const itemUuid = String(hostEl.dataset.itemUuid ?? '').trim();
    const itemId = String(hostEl.dataset.itemId ?? '').trim();
    if (!itemUuid) return;

    let item = null;
    try {
      item = await fromUuid(itemUuid);
    } catch (_) {}
    if (!item) item = actor.items?.get?.(itemId) ?? null;
    if (!item) return;

    try {
      // Keyboard «menu» key has no pointer coordinates — anchor to the card.
      const menuEvent = (!ev?.clientX && !ev?.clientY) ? null : ev;
      await openItemInteractMenu(actor, item, {
        tokenDoc,
        editable,
        event: menuEvent,
        anchorElement,
      });
      await this._renderImmediately(focusKey ?? (hostEl.hasAttribute('data-inventory-row')
        ? { action: 'inventory-item', itemId, scope: 'inventory' }
        : { action: 'select-held-item', itemId, scope: 'held' }));
    } catch (e) {
      console.error('SpaceHolder | token quick HUD item interact failed', e);
    }
  }

  /**
   * RMB on an action chip: favorites toggle.
   * @param {HTMLElement} btn run-action button
   * @param {MouseEvent} ev
   */
  _openActionMenu(btn, ev) {
    if (btn.dataset.noFavorite === 'true') return;
    const resolved = this._resolveActorContext();
    if (!resolved?.editable) return;
    const { actor } = resolved;
    const actionId = String(btn.dataset.actionId ?? '').trim();
    if (!actionId) return;

    const isFavorite = getFavoriteActionIds(actor).includes(actionId);
    const focusKey = _focusKeyOf(btn);
    openSimpleContextMenu(ev, {
      title: String(btn.getAttribute('aria-label') ?? '').trim(),
      anchorElement: btn,
      items: [{
        id: 'favorite',
        label: _t(isFavorite ? 'SPACEHOLDER.ActionsSystem.UI.FavoriteRemove' : 'SPACEHOLDER.ActionsSystem.UI.FavoriteAdd'),
        icon: isFavorite ? 'fa-regular fa-star' : 'fa-solid fa-star',
        run: async () => {
          await toggleFavoriteAction(actor, actionId);
          await this._renderImmediately(focusKey);
        },
      }],
    });
  }

  async _onRootContextMenu(ev) {
    const actionBtn = ev.target?.closest?.('button[data-action="run-action"]');
    if (actionBtn) {
      ev.preventDefault();
      this._openActionMenu(actionBtn, ev);
      return;
    }

    const hostEl = ev.target?.closest?.('[data-item-host]');
    if (!hostEl) return;
    ev.preventDefault();
    await this._openItemMenu(hostEl, ev, hostEl);
  }

  _onRootKeydown(ev) {
    if (ev.key !== 'Escape' || !this._isExpanded) return;
    const root = ev.currentTarget;
    if (!(root instanceof HTMLElement)) return;
    ev.preventDefault();
    ev.stopPropagation();
    this._setDrawerExpanded(root, false, { focusToggle: true });
  }

  /**
   * Drag sources for the macro hotbar: action chips (`createActorActionMacro`)
   * and attack-capable weapons / mode buttons / the Attack button
   * (`createItemAttackMacro`).
   * @param {DragEvent} ev
   */
  _onRootDragStart(ev) {
    if (!ev.dataTransfer) return;

    // The nearest source wins: a reload chip sits inside a weapon card, and it is the reload that is dragged.
    const source = ev.target?.closest?.('[data-drag-attack-uuid], .sh-action-chip[data-drag-action-id]');
    const attackSource = source?.dataset?.dragAttackUuid !== undefined ? source : null;
    if (attackSource) {
      const data = {
        type: ATTACK_DRAG_TYPE,
        itemUuid: String(attackSource.dataset.dragAttackUuid ?? ''),
        lineId: String(attackSource.dataset.dragLineId ?? ''),
        modeId: String(attackSource.dataset.dragModeId ?? ''),
      };
      ev.dataTransfer.setData('text/plain', JSON.stringify(data));
      ev.dataTransfer.effectAllowed = 'copy';
      return;
    }

    const chip = ev.target?.closest?.('.sh-action-chip[data-drag-action-id]');
    if (!chip) return;
    const resolved = this._resolveActorContext();
    if (!resolved) return;

    const data = {
      type: ACTION_DRAG_TYPE,
      actorUuid: resolved.actor.uuid,
      actionId: String(chip.dataset.dragActionId ?? ''),
      label: String(chip.dataset.dragLabel ?? ''),
      img: String(chip.dataset.dragImg ?? ''),
    };
    ev.dataTransfer.setData('text/plain', JSON.stringify(data));
    ev.dataTransfer.effectAllowed = 'copy';
  }

  async _renderImmediately(focusKey = null) {
    this._cancelScheduledRender();
    await this.render({ hotbarApp: ui?.hotbar, focusKey });
  }

  scheduleRender({ hotbarApp = null } = {}) {
    this._cancelScheduledRender();

    this._scheduled = setTimeout(() => {
      this._scheduled = null;
      this.render({ hotbarApp }).catch(() => {});
    }, 250);
  }

  /**
   * Toggle an item in the HUD selection (actor flag).
   * @param {Actor} actor
   * @param {string} itemId
   * @param {boolean|null} [force] true = add, false = remove, null = toggle
   */
  async _setItemSelected(actor, itemId, force = null) {
    const current = getSelectedItemIds(actor).filter((id) => actor.items?.has?.(id));
    const has = current.includes(itemId);
    const select = force === null ? !has : !!force;
    if (select === has) return;
    const next = select ? [...current, itemId] : current.filter((id) => id !== itemId);
    await setSelectedItemIds(actor, next);
  }

  async _onIdentityAction(action, resolved) {
    const { token, tokenDoc, actor } = resolved;
    switch (action) {
      case 'view-portrait': {
        const src = String(actor.img ?? '').trim() || String(tokenDoc?.texture?.src ?? '').trim();
        if (!src) return;
        const Popout = foundry.applications?.apps?.ImagePopout;
        if (Popout) {
          new Popout({ src, uuid: actor.uuid, window: { title: actor.name } }).render({ force: true });
        } else {
          new ImagePopout(src, { title: actor.name, uuid: actor.uuid }).render(true);
        }
        return;
      }
      case 'pan-to-token': {
        const center = token?.center;
        if (center) await canvas.animatePan({ x: center.x, y: center.y });
        return;
      }
      case 'open-sheet':
        actor.sheet?.render(true);
        return;
      case 'open-token-config':
        tokenDoc?.sheet?.render(true);
        return;
      default:
    }
  }

  async _onRootClick(ev) {
    const root = ev.currentTarget;
    if (!(root instanceof HTMLElement)) return;

    const control = ev.target?.closest?.('button[data-action]');
    if (!control || !root.contains(control) || control.disabled) return;
    if (control.getAttribute('aria-disabled') === 'true') return;
    const action = String(control.dataset.action ?? '');

    // Panel state of this client only: no actor needed, no re-render.
    switch (action) {
      case 'toggle-drawer':
        ev.preventDefault();
        this._setDrawerExpanded(root, !this._isExpanded);
        this._syncActionOverflow(root);
        return;
      case 'toggle-identity':
        ev.preventDefault();
        this._setIdentityCollapsed(root, !this.identityCollapsed);
        this._syncActionOverflow(root);
        return;
      case 'toggle-inventory':
        ev.preventDefault();
        this._setInventoryOpen(root, !this.inventoryOpen);
        return;
      case 'inventory-kind':
        ev.preventDefault();
        this._setInventoryKind(root, control.dataset.kind);
        return;
      default:
    }

    const resolved = this._resolveActorContext();
    if (!resolved) return;
    const { actor, tokenDoc, editable } = resolved;
    const itemId = String(control.dataset.itemId ?? '').trim();

    try {
      switch (action) {
        case 'view-portrait':
        case 'pan-to-token':
        case 'open-sheet':
        case 'open-token-config':
          ev.preventDefault();
          await this._onIdentityAction(action, resolved);
          return;

        case 'select-held-item':
        case 'deselect-item': {
          ev.preventDefault();
          if (!itemId || !editable) return;
          const deselect = action === 'deselect-item';
          await this._setItemSelected(actor, itemId, !deselect);
          // The card changes block: keep keyboard focus on its counterpart control.
          await this._renderImmediately(deselect
            ? { action: 'select-held-item', itemId, scope: 'held' }
            : { action: 'deselect-item', itemId, scope: 'selected' });
          return;
        }

        case 'switch-mode': {
          ev.preventDefault();
          const item = actor.items.get(itemId);
          if (!item || !editable) return;
          await switchWeaponMode({
            actor,
            weaponItem: item,
            lineId: String(control.dataset.lineId ?? ''),
            modeId: String(control.dataset.modeId ?? ''),
          });
          await this._renderImmediately(_focusKeyOf(control));
          return;
        }

        case 'attack': {
          ev.preventDefault();
          const item = actor.items.get(itemId);
          if (!item?.canAttack) return;
          await item.attack({ token: resolved.token });
          await this._renderImmediately(_focusKeyOf(control));
          return;
        }

        case 'aim-target': {
          ev.preventDefault();
          if (!editable) return;
          await setAimTarget(actor, String(control.dataset.aimTarget ?? ''));
          await this._renderImmediately(_focusKeyOf(control));
          return;
        }

        case 'hip-fire': {
          ev.preventDefault();
          if (!editable) return;
          await chooseHipFire(actor, control.getAttribute('aria-pressed') !== 'true');
          await this._renderImmediately(_focusKeyOf(control));
          return;
        }

        case 'through-cover': {
          ev.preventDefault();
          if (!editable) return;
          await setShootsThroughCover(actor, control.getAttribute('aria-pressed') !== 'true');
          await this._renderImmediately(_focusKeyOf(control));
          return;
        }

        case 'toggle-status': {
          ev.preventDefault();
          const statusId = String(control.dataset.statusId ?? '').trim();
          if (!statusId || !editable) return;
          await actor.toggleStatusEffect(statusId, { active: control.getAttribute('aria-pressed') !== 'true' });
          await this._renderImmediately(_focusKeyOf(control));
          return;
        }

        case 'end-turn': {
          ev.preventDefault();
          if (!editable) return;
          await game.spaceholder?.endCombatTurn?.({ combatId: String(control.dataset.combatId ?? '').trim() });
          await this._renderImmediately();
          return;
        }

        case 'cancel-aim': {
          ev.preventDefault();
          game.spaceholder?.aimingManager?.stopAiming?.();
          await this._renderImmediately({ action: 'attack', itemId, scope: 'attack' });
          return;
        }

        case 'item-menu':
        case 'inventory-item': {
          ev.preventDefault();
          const host = control.closest('[data-item-host]');
          await this._openItemMenu(host, ev, action === 'item-menu' ? control : host, _focusKeyOf(control));
          return;
        }

        case 'toggle-quick-access': {
          ev.preventDefault();
          const item = actor.items.get(itemId);
          if (!item || !editable) return;
          await item.update({ 'system.quickAccess': !item.system?.quickAccess });
          await this._renderImmediately(_focusKeyOf(control));
          return;
        }

        case 'run-action': {
          ev.preventDefault();
          const actionId = String(control.dataset.actionId ?? '').trim();
          if (!actionId) return;
          const found = findActorAction(actor, actionId, { tokenDoc, editable });
          if (!found) {
            ui.notifications?.warn?.(_t('SPACEHOLDER.ActionsSystem.Errors.ActionNotFound'));
            return;
          }
          await executeActorAction(actor, found, {
            tokenDoc,
            editable,
            event: ev,
            anchorElement: control,
          });
          await this._renderImmediately(_focusKeyOf(control));
          return;
        }

        default:
      }
    } catch (e) {
      console.error(`SpaceHolder | token quick HUD "${action}" failed`, e);
    }
  }
}

function _scheduleFromHotbar() {
  try {
    _uiInstance?.scheduleRender?.({ hotbarApp: ui?.hotbar });
  } catch (_) {
    // ignore
  }
}

/**
 * Schedule a render when the document belongs to the HUD actor.
 * @param {Actor|null|undefined} actor
 */
function _scheduleForActor(actor) {
  try {
    if (_isHudActor(actor)) _scheduleFromHotbar();
  } catch (_) {
    // ignore
  }
}

/**
 * Owning actor of an embedded Item or of an ActiveEffect (on actor or item).
 * @param {foundry.abstract.Document} doc
 * @returns {Actor|null}
 */
function _owningActor(doc) {
  let parent = doc?.parent ?? null;
  while (parent && !(parent instanceof Actor)) parent = parent.parent ?? null;
  return parent;
}

/**
 * Install hooks for the token quick HUD above the hotbar.
 */
export function installTokenQuickHudHooks() {
  if (_hooksInstalled) return;
  _hooksInstalled = true;

  if (!_uiInstance) _uiInstance = new TokenQuickHud();

  window.addEventListener('resize', () => _uiInstance._onWindowResize());

  Hooks.once('ready', () => {
    _scheduleFromHotbar();
  });

  Hooks.on('renderHotbar', async (app) => {
    try {
      await _uiInstance.render({ hotbarApp: app });
    } catch (_) {
      // ignore
    }
  });

  Hooks.on('controlToken', (token, controlled) => {
    try {
      if (controlled && token?.actor && game?.user?.isGM) {
        _rememberGmToken(token);
      }
    } catch (_) {
      // ignore
    }
    _scheduleFromHotbar();
  });

  Hooks.on('canvasReady', _scheduleFromHotbar);
  Hooks.on('createToken', _scheduleFromHotbar);

  Hooks.on('updateToken', (doc) => {
    try {
      if (doc?.parent?.id !== canvas?.scene?.id) return;
      _scheduleFromHotbar();
    } catch (_) {
      // ignore
    }
  });

  Hooks.on('deleteToken', (doc) => {
    try {
      if (doc?.parent?.id !== canvas?.scene?.id) return;
      if (
        String(_gmLastTokenRef.sceneId) === String(doc?.parent?.id ?? '')
        && String(_gmLastTokenRef.tokenId) === String(doc?.id ?? '')
      ) {
        _gmLastTokenRef = { sceneId: '', tokenId: '' };
      }
      _scheduleFromHotbar();
    } catch (_) {
      // ignore
    }
  });

  Hooks.on('updateActor', (actor) => _scheduleForActor(actor));

  // Embedded items: pickup/drop create/delete, any change (name, img, system, flags).
  for (const hook of ['createItem', 'updateItem', 'deleteItem']) {
    Hooks.on(hook, (item) => _scheduleForActor(_owningActor(item)));
  }

  // Status/effect icons.
  for (const hook of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) {
    Hooks.on(hook, (effect) => _scheduleForActor(_owningActor(effect)));
  }

  // The Attack button turns into «Cancel attack» while the actor is aiming.
  Hooks.on(AIMING_CHANGED_HOOK, _scheduleFromHotbar);

  // The aim button says «Aim» or «Wait» by the targets of the user.
  Hooks.on('targetToken', (user) => {
    if (user === game.user) _scheduleFromHotbar();
  });

  // A cover appeared by the token or went away.
  for (const hook of ['createTile', 'updateTile', 'deleteTile']) {
    Hooks.on(hook, (tile) => {
      if (tile.parent?.id === canvas?.scene?.id) _scheduleFromHotbar();
    });
  }

  // `showInCombat` filtering depends on whether a combat is running.
  Hooks.on('updateCombat', _scheduleFromHotbar);
  Hooks.on('deleteCombat', _scheduleFromHotbar);

  Hooks.on('updateUser', (user, changes) => {
    try {
      if (user?.id !== game?.user?.id) return;
      if (!changes || !('character' in changes)) return;
      _scheduleFromHotbar();
    } catch (_) {
      // ignore
    }
  });
}
