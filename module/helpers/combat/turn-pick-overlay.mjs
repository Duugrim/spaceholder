/**
 * PIXI overlay on tokens during `combatState.turnPick`: a thin segmented ring with rounded ends, one segment per start
 * of the fighter's round (the ones already spent stay in the ring, grey and nearly transparent), slow rotation,
 * click → pickTurn. The look is in `turn-pick-ring.mjs`, in the style of the selection frame.
 * On pick resolve (`turnPick` cleared + `activeTurn` set): picked token’s ring scales up and fades; others fade out.
 * Only tokens on the scene currently viewed on this client (`canvas.scene`).
 */

import { PICK_RING, parsePickColor, pickRingRadius, pickRingSegments } from "./turn-pick-ring.mjs";

/** Under the effect strip and the name of the token (zIndex 0), above its frame while it is not hovered (−1). */
const OVERLAY_Z_INDEX = -0.5;

const MODULE_NS = "spaceholder";

function _num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function combatManager() {
  return game?.spaceholder?.combatSessionManager ?? null;
}

function findCombatantForToken(token) {
  const combat = game.combat;
  if (!combat?.started || !token?.document) return null;
  const sceneId = token.document.parent?.id;
  if (!sceneId) return null;
  for (const c of combat.combatants.contents) {
    const td = c.token;
    if (!td || td.parent?.id !== sceneId) continue;
    if (td.id === token.document.id) return c;
  }
  return null;
}

function canUserPickCombatant(combatant) {
  if (game.user?.isGM) return true;
  const tokenDoc = combatant?.token?.document || combatant?.token;
  const owner = CONST.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
  return !!tokenDoc?.testUserPermission?.(game.user, owner);
}

const PICK_FADE_MS = 300;
const PICK_EXPAND_MS = 420;

function stopTurnPickRotationTicker(container) {
  if (container?._shTicker && canvas?.app?.ticker) {
    canvas.app.ticker.remove(container._shTicker);
    container._shTicker = null;
  }
}

function stopPickResolveTicker(container) {
  if (container?._shResolveTicker && canvas?.app?.ticker) {
    canvas.app.ticker.remove(container._shResolveTicker);
    container._shResolveTicker = null;
  }
}

function removeOverlay(token) {
  const c = token.spaceholderTurnPickOverlay;
  if (!c) return;
  try {
    stopPickResolveTicker(c);
    stopTurnPickRotationTicker(c);
    c._shPickResolvePhase = null;
    c._shTurnPickVisualKey = null;
    c.destroy?.({ children: true });
  } catch (_) {
    // ignore
  }
  token.spaceholderTurnPickOverlay = null;
}

/** Non-picked eligibles: fade out the same segmented ring (sync via `updateCombat` on all clients). */
function beginPickResolveFade(token) {
  const container = token.spaceholderTurnPickOverlay;
  if (!container || container.destroyed || !canvas?.app?.ticker) return;
  if (container._shPickResolvePhase) return;
  container._shPickResolvePhase = "fade";
  stopTurnPickRotationTicker(container);
  stopPickResolveTicker(container);
  container.eventMode = "none";
  container.cursor = "default";
  container.removeAllListeners?.("pointerdown");
  container.alpha = 1;
  let elapsed = 0;
  container._shResolveTicker = () => {
    if (container.destroyed) {
      stopPickResolveTicker(container);
      return;
    }
    elapsed += canvas.app.ticker.deltaMS;
    const u = Math.min(1, elapsed / PICK_FADE_MS);
    container.alpha = 1 - u;
    if (u >= 1) {
      stopPickResolveTicker(container);
      container._shPickResolvePhase = null;
      removeOverlay(token);
    }
  };
  canvas.app.ticker.add(container._shResolveTicker);
}

/** Picked token: same ring scales up and fades (no need to keep rotation phase). */
function beginPickResolveExpand(token) {
  const container = token.spaceholderTurnPickOverlay;
  if (!container || container.destroyed || !canvas?.app?.ticker) return;
  if (container._shPickResolvePhase) return;
  container._shPickResolvePhase = "expand";
  stopTurnPickRotationTicker(container);
  stopPickResolveTicker(container);
  container.eventMode = "none";
  container.cursor = "default";
  container.removeAllListeners?.("pointerdown");
  container.scale.set(1, 1);
  container.alpha = 1;
  const scaleEnd = 1.38;
  let elapsed = 0;
  container._shResolveTicker = () => {
    if (container.destroyed) {
      stopPickResolveTicker(container);
      return;
    }
    elapsed += canvas.app.ticker.deltaMS;
    const u = Math.min(1, elapsed / PICK_EXPAND_MS);
    const s = 1 + (scaleEnd - 1) * u;
    container.scale.set(s, s);
    container.alpha = 1 - 0.92 * u;
    if (u >= 1) {
      stopPickResolveTicker(container);
      container._shPickResolvePhase = null;
      removeOverlay(token);
    }
  };
  canvas.app.ticker.add(container._shResolveTicker);
}

/**
 * Draw the ring: the starts left in the colour of the side, with a black rim under the bright line as the selection
 * frame is drawn, and the starts already spent behind them, grey and nearly transparent. Ends are round.
 * @param {{ spent: PIXI.Graphics, left: PIXI.Graphics }} layers
 * @param {number} radius
 * @param {number} max        starts in a round
 * @param {number} remaining  starts left
 * @param {number} color      colour of the side, 0xRRGGBB
 * @param {boolean} hover     the mouse is on the ring: brighter and thicker
 */
function drawPickRing(layers, radius, max, remaining, color, hover) {
  const uiScale = canvas.dimensions.uiScale;
  const line = PICK_RING.LINE * uiScale * (hover ? PICK_RING.HOVER_LINE_BOOST : 1);
  const rim = PICK_RING.RIM * uiScale;
  const segments = pickRingSegments(max, remaining, { capRad: ((line + rim) / 2) / radius });

  const stroke = (g, list, layersOfLine) => {
    g.clear();
    for (const [width, strokeColor] of layersOfLine) {
      g.lineStyle({ width, color: strokeColor, alpha: 1, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
      for (const { start, end } of list) {
        g.moveTo(radius * Math.cos(start), radius * Math.sin(start));
        g.arc(0, 0, radius, start, end, false);
      }
    }
  };
  stroke(layers.spent, segments.filter((seg) => seg.spent), [[line, PICK_RING.SPENT_COLOR]]);
  stroke(layers.left, segments.filter((seg) => !seg.spent), [[line + rim, 0x000000], [line, color]]);
  layers.spent.alpha = PICK_RING.SPENT_ALPHA;
  layers.left.alpha = hover ? PICK_RING.ALPHA_HOVER : PICK_RING.ALPHA_IDLE;
}

/** Avoid full rebuild on every `refreshToken` (hover/highlight): keeps rotation + ticker smooth. */
function _turnPickOverlayVisualKey(combat, combatant, token, {
  sideId,
  color,
  segments,
  outerR,
  innerR,
  pickOk,
} = {}) {
  return [
    combat?.id,
    combatant?.id,
    sideId,
    color,
    segments,
    outerR.toFixed(2),
    innerR.toFixed(2),
    pickOk ? 1 : 0,
    Math.round(_num(token?.w, 0)),
    Math.round(_num(token?.h, 0)),
  ].join("|");
}

function ensureOverlay(token, combat, combatant) {
  const mgr = combatManager();
  if (!mgr || !canvas?.grid?.size || typeof token?.addChild !== "function") return;

  const st = combat.getFlag(MODULE_NS, "combatState") || {};
  const tp = st.turnPick;
  const inEligiblePick =
    tp?.active && Array.isArray(tp.eligibleCombatantIds) && tp.eligibleCombatantIds.includes(combatant.id);

  if (!inEligiblePick) {
    const ov = token.spaceholderTurnPickOverlay;
    if (ov && !ov.destroyed && ov._shPickResolvePhase) {
      return;
    }
    if (
      ov &&
      !ov.destroyed &&
      !tp?.active &&
      st.activeTurn?.combatantId &&
      canvas.scene?.id === token.document.parent?.id
    ) {
      const pickedId = st.activeTurn.combatantId;
      if (String(combatant.id) === String(pickedId)) beginPickResolveExpand(token);
      else beginPickResolveFade(token);
      return;
    }
    removeOverlay(token);
    return;
  }
  if (canvas.scene?.id !== token.document.parent?.id) {
    removeOverlay(token);
    return;
  }

  let containerPre = token.spaceholderTurnPickOverlay;
  if (containerPre && !containerPre.destroyed && containerPre._shPickResolvePhase) {
    stopPickResolveTicker(containerPre);
    containerPre._shPickResolvePhase = null;
    containerPre.alpha = 1;
    containerPre.scale.set(1, 1);
  }

  const sideId = String(st.currentSide || "");
  const color = parsePickColor(mgr.getCombatSideColor(sideId));
  const { maxStarts, remaining } = mgr.getTurnSegmentsForCombatant(combat, combatant.id);
  const segments = `${Math.max(1, maxStarts)}:${Math.max(0, remaining)}`;

  const outerR = pickRingRadius({
    widthGrid: _num(token.document.width, 1),
    heightGrid: _num(token.document.height, 1),
    gridPx: canvas.grid.size,
  });
  const innerR = outerR;
  const pickOk = canUserPickCombatant(combatant);

  const visualKey = _turnPickOverlayVisualKey(combat, combatant, token, {
    sideId,
    color,
    segments,
    outerR,
    innerR,
    pickOk,
  });

  let container = token.spaceholderTurnPickOverlay;
  if (container && !container.destroyed && container._shTurnPickVisualKey === visualKey && container.parent === token) {
    container.x = token.w / 2;
    container.y = token.h / 2;
    if (container.cursor !== (pickOk ? "pointer" : "default")) {
      container.cursor = pickOk ? "pointer" : "default";
    }
    return;
  }

  if (!container || container.destroyed) {
    container = new PIXI.Container();
    container.name = "spaceholderTurnPickOverlay";
    container.zIndex = OVERLAY_Z_INDEX;
    token.spaceholderTurnPickOverlay = container;
    token.addChild(container);
  }

  if (container._shTicker && canvas?.app?.ticker) {
    canvas.app.ticker.remove(container._shTicker);
    container._shTicker = null;
  }

  if (container.parent && container.parent !== token) {
    try {
      container.parent.removeChild(container);
    } catch (_) {
      // ignore
    }
  }
  if (!container.parent) {
    token.addChild(container);
  }

  container.x = token.w / 2;
  container.y = token.h / 2;
  container.rotation = 0;

  container.removeChildren().forEach((child) => child.destroy({ children: true }));
  // The ring turns as a whole: the spent starts behind, the starts left in front
  const ring = new PIXI.Container();
  ring.name = "ring";
  const layers = { spent: ring.addChild(new PIXI.Graphics()), left: ring.addChild(new PIXI.Graphics()) };
  container.addChild(ring);
  container.ring = ring;
  const total = Math.max(1, maxStarts);
  container._shPickDraw = () => drawPickRing(layers, outerR, total, Math.max(0, remaining), color, !!container._shHover);
  container._shPickDraw();

  container._shTurnPickVisualKey = visualKey;

  // The ring of a fighter this user may not pick is a picture: the token under it takes the clicks.
  container.eventMode = pickOk ? "static" : "none";
  container.cursor = pickOk ? "pointer" : "default";
  container.hitArea = new PIXI.Circle(0, 0, outerR + PICK_RING.LINE * canvas.dimensions.uiScale);

  container.removeAllListeners?.("pointerdown");
  container.removeAllListeners?.("pointerover");
  container.removeAllListeners?.("pointerout");
  if (pickOk) {
    container.on("pointerover", () => {
      container._shHover = true;
      container._shPickDraw?.();
    });
    container.on("pointerout", () => {
      container._shHover = false;
      container._shPickDraw?.();
    });
    container.on("pointerdown", (ev) => {
      try {
        ev.stopPropagation?.();
      } catch (_) {
        // ignore
      }
      mgr.pickTurn({ combatId: combat.id, combatantId: combatant.id });
    });
  }

  if (canvas?.app?.ticker) {
    container._shTicker = () => {
      if (container.ring && !container.ring.destroyed) {
        container.ring.rotation += ((PICK_RING.SPIN_DEG_PER_S * Math.PI) / 180) * (canvas.app.ticker.deltaMS / 1000);
      }
    };
    canvas.app.ticker.add(container._shTicker);
  }
}

/**
 * Whether a point is on the ring that takes the turn. The ring lies outside the shape of the token, and PIXI looks for
 * children only inside the hit area of the parent: the token asks this to let the clicks on the ring through.
 * @param {Token} token
 * @param {number} x in the coordinates of the token
 * @param {number} y
 * @returns {boolean}
 */
export function turnPickRingContains(token, x, y) {
  const ring = token.spaceholderTurnPickOverlay;
  if (!ring || ring.destroyed || ring.eventMode !== "static") return false;
  return !!ring.hitArea?.contains(x - ring.x, y - ring.y);
}

function refreshTokenOverlay(token) {
  if (!canvas?.ready) return;
  if (!game.combat?.started) {
    removeOverlay(token);
    return;
  }
  const c = findCombatantForToken(token);
  if (!c) {
    removeOverlay(token);
    return;
  }
  ensureOverlay(token, game.combat, c);
}

function clearAllOverlays() {
  if (!canvas?.tokens?.placeables) return;
  for (const t of canvas.tokens.placeables) removeOverlay(t);
}

function onCanvasReady() {
  if (!canvas?.tokens?.placeables) return;
  for (const t of canvas.tokens.placeables) refreshTokenOverlay(t);
}

function onRefreshToken(token) {
  refreshTokenOverlay(token);
}

function onUpdateToken(doc) {
  const t = canvas.tokens?.get(doc?.id);
  if (t) refreshTokenOverlay(t);
}

function onUpdateCombat(combat) {
  if (!canvas?.tokens?.placeables) return;
  if (game.combat?.id && combat?.id === game.combat.id && combat.started === false) {
    clearAllOverlays();
    return;
  }
  if (combat?.id === game.combat?.id) {
    for (const t of canvas.tokens.placeables) refreshTokenOverlay(t);
  }
}

function onDeleteCombat() {
  clearAllOverlays();
}

function onTurnPickMode(combat) {
  if (!canvas?.tokens?.placeables || !combat) return;
  if (game.combat?.id && combat.id !== game.combat.id) return;
  for (const t of canvas.tokens.placeables) refreshTokenOverlay(t);
}

/**
 * Install hooks once (call from `init` after `game.spaceholder` exists).
 */
export function installTurnPickOverlay() {
  if (installTurnPickOverlay._ok) return;
  installTurnPickOverlay._ok = true;
  Hooks.on("canvasReady", onCanvasReady);
  Hooks.on("refreshToken", onRefreshToken);
  Hooks.on("updateToken", onUpdateToken);
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.on("deleteCombat", onDeleteCombat);
  Hooks.on("spaceholder.combatTurnPickMode", onTurnPickMode);
}
