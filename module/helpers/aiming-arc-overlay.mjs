import { resolveAimingArcZones } from './aiming-arc-zones.mjs';
import { ARC_STYLE, arcSlices } from './aiming-arc-style.mjs';
import { aimSight } from './aim-sight.mjs';
import { weaponSkillLevels } from './weapon/weapon-skill.mjs';
import { screenUnit } from '../canvas/tag-plate.mjs';
import { STATUS_IDS } from './status-effects.mjs';

const MODULE_NS = 'spaceholder';
const OVERLAY_KEY = 'aimingArcOverlay';
/** Under the effect strip and the name of the token (zIndex 0), above its frame while it is not hovered (−1). */
const OVERLAY_Z_INDEX = -0.6;
let _installed = false;
const _forcedTokenKeys = new Set();
/** tokenKey → `{ ergonomics, weaponItem }` of the weapon aimed with, applied while force-shown. */
const _forcedWeapons = new Map();

function _tokenKey(token) {
  return String(token?.document?.uuid ?? token?.document?.id ?? token?.id ?? '');
}

function _degToRad(v) {
  return (Number(v) * Math.PI) / 180;
}

function _isEnabled() {
  try {
    return !!game.settings.get(MODULE_NS, 'aimingArc.showOnHover');
  } catch (_) {
    return false;
  }
}

function _isTokenInCombat(token) {
  try {
    if (token?.inCombat) return true;
    const tokenId = token?.id ?? token?.document?.id ?? null;
    if (!tokenId) return false;
    const combats = game?.combats;
    if (!combats || typeof combats[Symbol.iterator] !== 'function') return false;
    for (const combat of combats) {
      const combatants = combat?.combatants;
      if (!combatants) continue;
      for (const cm of combatants) {
        if (cm?.tokenId === tokenId) return true;
      }
    }
    return false;
  } catch (_) {
    return false;
  }
}

function _ensureOverlay(token) {
  if (!token) return null;
  let container = token[OVERLAY_KEY];
  if (!container || container._destroyed) {
    container = new PIXI.Container({ name: OVERLAY_KEY });
    const graphics = new PIXI.Graphics();
    container.addChild(graphics);
    container.graphics = graphics;
    container.zIndex = OVERLAY_Z_INDEX;
    token.addChild(container);
    token[OVERLAY_KEY] = container;
  }
  return container;
}

function _destroyOverlay(token) {
  const container = token?.[OVERLAY_KEY];
  if (container && !container._destroyed) container.destroy({ children: true });
  if (token) token[OVERLAY_KEY] = null;
}

/** One annular sector, filled. Sectors that share an edge share its points exactly, so they leave no seam. */
function _fillSector(graphics, fromDeg, toDeg, radiusInner, radiusOuter, color, alpha) {
  const a0 = _degToRad(fromDeg);
  const a1 = _degToRad(toDeg);
  graphics.beginFill(color, alpha);
  graphics.moveTo(Math.cos(a0) * radiusInner, Math.sin(a0) * radiusInner);
  graphics.arc(0, 0, radiusInner, a0, a1, false);
  graphics.lineTo(Math.cos(a1) * radiusOuter, Math.sin(a1) * radiusOuter);
  graphics.arc(0, 0, radiusOuter, a1, a0, true);
  graphics.closePath();
  graphics.endFill();
}

/** The weapon in hands that asks for a skill. */
function _heldWeapon(actor) {
  return actor?.items?.find((item) => item.system?.held && item.system.weapon?.skill) ?? null;
}

function _renderOverlay(token) {
  const container = _ensureOverlay(token);
  if (!container?.graphics) return;
  const g = container.graphics;
  g.clear();

  const cfg = CONFIG?.SPACEHOLDER?.aimingArc ?? {};
  const colors = Array.isArray(cfg.overlayColors) ? cfg.overlayColors : [0x9b59ff, 0x46d36a, 0xf0d04a, 0xf39c3d, 0xe05252];
  const direction = Number(token.document?.getFlag(MODULE_NS, 'tokenpointerDirection') ?? 90);
  const { ergonomics = null, weaponItem = _heldWeapon(token.actor) } = _forcedWeapons.get(_tokenKey(token)) ?? {};
  const { zones, visiblePerSideDeg } = resolveAimingArcZones(token.actor, ergonomics);
  const { arcLevel: level } = aimSight(weaponSkillLevels(token.actor, weaponItem));

  // The size is the size on screen: a band of the same width at the same distance from the token at any zoom
  const unit = screenUnit();
  const radiusInner = (Math.max(token.w, token.h) / 2) + (ARC_STYLE.GAP * unit);
  const radiusOuter = radiusInner + (ARC_STYLE.THICKNESS * unit);

  container.x = token.w / 2;
  container.y = token.h / 2;
  container.angle = direction;
  container.visible = true;

  // Local forward axis is +X. Both shoulders up/down around it, as well as the shooter tells the zones apart.
  for (const slice of arcSlices({ zones, visiblePerSideDeg, colors, level })) {
    _fillSector(g, slice.from, slice.to, radiusInner, radiusOuter, slice.color, ARC_STYLE.ALPHA * slice.alpha);
  }
}

export function clearAimingArcOverlays() {
  const tokens = canvas?.tokens?.placeables ?? [];
  for (const token of tokens) _destroyOverlay(token);
}

export function drawAimingArcOverlayForToken(token, hovered = token?.hover) {
  if (!token) return;
  const isCharacter = !!token.actor
    && token.actor.type === 'character';
  if (!isCharacter) {
    _destroyOverlay(token);
    return;
  }

  const forced = _forcedTokenKeys.has(_tokenKey(token));
  const enabled = _isEnabled();
  const controlled = !!token.controlled;

  let shouldShow = forced;
  if (enabled) {
    if (hovered) shouldShow = true;
    if (controlled) shouldShow = true;
  } else if (controlled && _isTokenInCombat(token)) {
    shouldShow = true;
  }

  if (!shouldShow) {
    _destroyOverlay(token);
    return;
  }
  _renderOverlay(token);
}

/**
 * @param {Token} token
 * @param {boolean} forced
 * @param {{ ergonomics: object|null, weaponItem: Item|null }} [weapon] what is aimed with: its ergonomics change the
 *   arcs, the skill with it tells their zones apart
 */
export function setForcedAimingArcOverlay(token, forced, weapon = null) {
  const key = _tokenKey(token);
  if (!key) return;
  if (forced) {
    _forcedTokenKeys.add(key);
    if (weapon) _forcedWeapons.set(key, weapon);
    else _forcedWeapons.delete(key);
  } else {
    _forcedTokenKeys.delete(key);
    _forcedWeapons.delete(key);
  }
  drawAimingArcOverlayForToken(token, token?.hover);
}

export function refreshAimingArcOverlays() {
  const tokens = canvas?.tokens?.placeables ?? [];
  for (const token of tokens) drawAimingArcOverlayForToken(token, token.hover);
}

export const refreshHoveredAimingArcOverlays = refreshAimingArcOverlays;

export function installAimingArcOverlayHooks() {
  if (_installed) return;
  _installed = true;

  Hooks.on('canvasReady', () => {
    refreshAimingArcOverlays();
  });

  // The arcs are the size of the screen, not of the map: on a zoom they are drawn again
  let lastZoom;
  Hooks.on('canvasPan', (_canvas, position) => {
    const zoom = position?.scale ?? canvas.stage.scale.x;
    if (zoom === lastZoom) return;
    lastZoom = zoom;
    refreshAimingArcOverlays();
  });

  Hooks.on('hoverToken', (token, hovered) => {
    drawAimingArcOverlayForToken(token, hovered);
  });

  Hooks.on('controlToken', (token) => {
    drawAimingArcOverlayForToken(token, token?.hover);
  });

  Hooks.on('refreshToken', (token) => {
    drawAimingArcOverlayForToken(token, token?.hover);
  });

  Hooks.on('updateToken', (tokenDoc) => {
    if (tokenDoc?.object) drawAimingArcOverlayForToken(tokenDoc.object, tokenDoc.object.hover);
  });

  Hooks.on('deleteToken', (tokenDoc) => {
    if (tokenDoc?.object) {
      _forcedTokenKeys.delete(_tokenKey(tokenDoc.object));
      _forcedWeapons.delete(_tokenKey(tokenDoc.object));
      _destroyOverlay(tokenDoc.object);
    }
  });

  // The zones are told apart by the skill with the weapon in hands.
  Hooks.on('updateActor', (_actor, changes) => {
    if (changes.system?.skills) refreshAimingArcOverlays();
  });
  Hooks.on('updateItem', (item, changes) => {
    if (item.actor && changes.system?.held !== undefined) refreshAimingArcOverlays();
  });

  // The steps of aiming narrow the arc.
  for (const hookName of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) {
    Hooks.on(hookName, (effect) => {
      if (effect.statuses?.has(STATUS_IDS.AIMING)) refreshAimingArcOverlays();
    });
  }

  // Combat membership affects whether selected tokens show their arc when the
  // setting is off, so refresh overlays whenever combatants change.
  const combatHooks = ['createCombatant', 'deleteCombatant', 'updateCombatant', 'createCombat', 'deleteCombat', 'updateCombat'];
  for (const hookName of combatHooks) {
    Hooks.on(hookName, () => refreshAimingArcOverlays());
  }
}
