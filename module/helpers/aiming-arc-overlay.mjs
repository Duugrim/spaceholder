import { applyErgonomicsToArcs } from './weapon/weapon-model.mjs';
import { ARC_STYLE, arcSegments, fadeSlices } from './aiming-arc-style.mjs';
import { screenUnit } from '../canvas/tag-plate.mjs';

const MODULE_NS = 'spaceholder';
const OVERLAY_KEY = 'aimingArcOverlay';
/** Under the effect strip and the name of the token (zIndex 0), above its frame while it is not hovered (−1). */
const OVERLAY_Z_INDEX = -0.6;
let _installed = false;
const _forcedTokenKeys = new Set();
/** tokenKey → normalized weapon ergonomics applied while force-shown. */
const _forcedErgonomics = new Map();

function _tokenKey(token) {
  return String(token?.document?.uuid ?? token?.document?.id ?? token?.id ?? '');
}

function _degToRad(v) {
  return (Number(v) * Math.PI) / 180;
}

function _normalizeHalfZones(actor, ergo = null) {
  const cfg = CONFIG?.SPACEHOLDER?.aimingArc ?? {};
  const standardZoneCount = Math.max(1, Number(cfg.standardZoneCount) || 4);
  const defaults = Array.isArray(cfg.defaultZoneWeights) ? cfg.defaultZoneWeights : [5, 15, 25, 30];
  const aimingArc = actor?.system?.aimingArc ?? {};
  const legacyZones = Array.isArray(aimingArc.zoneHalfDegrees) ? aimingArc.zoneHalfDegrees : [];
  const rawWeights = Array.isArray(aimingArc.zoneWeights) ? aimingArc.zoneWeights : [];
  const purpleRaw = Number(aimingArc.purpleZoneDeg);
  const defaultPurple = Math.max(0, Number(cfg.defaultPurpleZoneDeg) || 1);
  const legacyPurple = Number(legacyZones[0]);
  const purpleZoneDeg = Number.isFinite(purpleRaw)
    ? Math.max(0, purpleRaw)
    : (Number.isFinite(legacyPurple) ? Math.max(0, legacyPurple) : defaultPurple);
  const totalRaw = Number(aimingArc.totalArcDeg);
  const defaultTotalArc = Math.max(0, Number(cfg.defaultTotalArcDeg) || 90);
  const legacyTotalArc = legacyZones.slice(1).reduce((sum, val) => sum + Math.max(0, Number(val) || 0), 0);
  const totalArcDeg = Number.isFinite(totalRaw)
    ? Math.max(0, totalRaw)
    : (legacyTotalArc > 0 ? legacyTotalArc : defaultTotalArc);
  const deadRaw = Number(aimingArc.deadZoneDeg);
  const defaultDeadZone = Math.max(0, Number(cfg.defaultDeadZoneDeg) || 0);
  const deadZoneDeg = Number.isFinite(deadRaw) ? Math.max(0, deadRaw) : defaultDeadZone;
  const weights = [];
  const weightOffset = rawWeights.length >= standardZoneCount + 1 ? 1 : 0;
  for (let i = 0; i < standardZoneCount; i += 1) {
    const n = Number(rawWeights[i + weightOffset] ?? legacyZones[i + 1] ?? defaults[i] ?? 0);
    weights.push(Number.isFinite(n) ? Math.max(0, n) : 0);
  }

  // Weapon ergonomics modify the character's base arcs (v3 refactor).
  const arcs = applyErgonomicsToArcs(
    { purpleZoneDeg, totalArcDeg, weights, deadZoneDeg },
    ergo
  );

  const visiblePerSideDeg = Math.max(0, 180 - arcs.deadZoneDeg);
  const weightSum = arcs.weights.reduce((sum, w) => sum + w, 0);
  const standardZones = [];
  for (let i = 0; i < standardZoneCount; i += 1) {
    const zoneDeg = weightSum > 0 ? (arcs.totalArcDeg * (arcs.weights[i] ?? 0)) / weightSum : 0;
    standardZones.push(Math.max(0, Number(zoneDeg) || 0));
  }
  const zones = [arcs.purpleZoneDeg, ...standardZones];
  return { zones, visiblePerSideDeg };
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

function _renderOverlay(token) {
  const container = _ensureOverlay(token);
  if (!container?.graphics) return;
  const g = container.graphics;
  g.clear();

  const cfg = CONFIG?.SPACEHOLDER?.aimingArc ?? {};
  const colors = Array.isArray(cfg.overlayColors) ? cfg.overlayColors : [0x9b59ff, 0x46d36a, 0xf0d04a, 0xf39c3d, 0xe05252];
  const direction = Number(token.document?.getFlag(MODULE_NS, 'tokenpointerDirection') ?? 90);
  const forcedErgo = _forcedErgonomics.get(_tokenKey(token)) ?? null;
  const { zones, visiblePerSideDeg } = _normalizeHalfZones(token.actor, forcedErgo);

  // The size is the size on screen: a band of the same width at the same distance from the token at any zoom
  const unit = screenUnit();
  const radiusInner = (Math.max(token.w, token.h) / 2) + (ARC_STYLE.GAP * unit);
  const radiusOuter = radiusInner + (ARC_STYLE.THICKNESS * unit);

  container.x = token.w / 2;
  container.y = token.h / 2;
  container.angle = direction;
  container.visible = true;

  // Local forward axis is +X. Both shoulders up/down around it, the zones edge to edge; the outermost zone of each
  // shoulder (the red one) fades out into transparency.
  for (const segment of arcSegments({ zones, visiblePerSideDeg })) {
    const color = Number(colors[segment.zone] ?? 0xffffff);
    if (segment.outer) {
      for (const slice of fadeSlices(segment)) {
        _fillSector(g, slice.from, slice.to, radiusInner, radiusOuter, color, ARC_STYLE.ALPHA * slice.alpha);
      }
    } else {
      _fillSector(g, segment.from, segment.to, radiusInner, radiusOuter, color, ARC_STYLE.ALPHA);
    }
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
 * @param {object|null} [ergonomics] weapon ergonomics to apply to the arcs
 *   while the overlay is force-shown (v3 aiming).
 */
export function setForcedAimingArcOverlay(token, forced, ergonomics = null) {
  const key = _tokenKey(token);
  if (!key) return;
  if (forced) {
    _forcedTokenKeys.add(key);
    if (ergonomics) _forcedErgonomics.set(key, ergonomics);
    else _forcedErgonomics.delete(key);
  } else {
    _forcedTokenKeys.delete(key);
    _forcedErgonomics.delete(key);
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
      _forcedErgonomics.delete(_tokenKey(tokenDoc.object));
      _destroyOverlay(tokenDoc.object);
    }
  });

  // Combat membership affects whether selected tokens show their arc when the
  // setting is off, so refresh overlays whenever combatants change.
  const combatHooks = ['createCombatant', 'deleteCombatant', 'updateCombatant', 'createCombat', 'deleteCombat', 'updateCombat'];
  for (const hookName of combatHooks) {
    Hooks.on(hookName, () => refreshAimingArcOverlays());
  }
}
