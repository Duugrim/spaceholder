import {
  easeOutCubic,
  factionColorOf,
  frameArcs,
  frameClearance,
  frameDuration,
  frameGeometry,
  frameTarget,
  roundShapeOf,
  targetArrows,
} from '../helpers/token-frame.mjs';
import { layoutEffectStrip } from '../helpers/token-effect-strip.mjs';
import { hitResistanceRange } from '../helpers/shot-confidence.mjs';
import { movePathOf } from '../helpers/status-lifecycle.mjs';
import { inspectToken, isInspected } from '../helpers/token-inspect.mjs';
import { isByCover } from '../helpers/cover-tiles.mjs';
import {
  NAMETAG,
  NAMETAG_SCALE,
  NAMETAG_SCALE_SETTING,
  ellipsize,
  nameTagLayout,
  nameTagMaxWidth,
  nameTagTone,
  nameTagTop,
} from '../helpers/token-nametag.mjs';
import { drawTagPlate, tagUnit } from './tag-plate.mjs';
import { turnPickRingContains } from '../helpers/combat/turn-pick-overlay.mjs';

const SYSTEM_ID = 'spaceholder';

/** Plate of the effect strip and the colours of its parts. */
const STRIP_PLATE_COLOR = 0x15181d;
const STRIP_PLATE_ALPHA = 0.88;
const STRIP_SEPARATOR_ALPHA = 0.14;
const STRIP_TEXT_COLOR = 0xe8eaed;
const STRIP_DIM_COLOR = 0xaab0b8;
/** Share of a cell an icon takes. */
const STRIP_ICON_SHARE = 0.76;
/** Gap between the frame and the effect strip above it, px at the scale of the strip. */
const STRIP_GAP = 4;

/** Black rim of the frame brackets, px at UI scale 1 added to the bright line. */
const FRAME_RIM_SHARE = 0.5;
/** The bright line of the brackets, as a share of Foundry's object border thickness. */
const FRAME_LINE_SHARE = 0.75;

/** Text styles of the name tag by colour. Shared, so that a refresh does not render every name again. */
const nameTagStyles = new Map();
/** Bumped when the styles are forgotten; tells the tags to measure their text again. */
let nameTagEpoch = 0;

/**
 * @param {number} fill text colour, 0xRRGGBB
 * @returns {PIXI.TextStyle}
 */
function nameTagStyle(fill) {
  let style = nameTagStyles.get(fill);
  if (!style) {
    style = CONFIG.canvasTextStyle.clone();
    Object.assign(style, {
      fontFamily: [...NAMETAG.FONT_FAMILY],
      fontSize: NAMETAG.FONT_SIZE,
      fontWeight: NAMETAG.FONT_WEIGHT,
      fill,
      strokeThickness: 0,
      dropShadow: false,
      wordWrap: false,
    });
    nameTagStyles.set(fill, style);
  }
  return style;
}

/** Forget the text styles (the font of the tags has just loaded): every name is set and measured again. */
function resetNameTagStyles() {
  nameTagStyles.clear();
  nameTagEpoch += 1;
  PIXI.TextMetrics.clearMetrics?.();
}

/**
 * Token of the system. Foundry's own, with changes of look (`docs/code/reference/TOKEN_LOOK.md`):
 *
 *  - the effect icons stand in one dense strip above the token (with the hit-resistance number) instead of a
 *    column over the portrait (`token-effect-strip.mjs`); under the cursor the strip grows to the size of the name;
 *  - the selection frame is four corner brackets in the colour of the token's faction that fly in when the token
 *    is selected (`token-frame.mjs`);
 *  - the name is a name tag: a dark plate with a faction bar and semibold text, the same size on screen at any
 *    zoom, above the strip (`token-nametag.mjs`);
 *  - a double click on a token the user has no rights on looks at it (`token-inspect.mjs`);
 *  - the target arrows stand on the middles of the sides, in the gaps of the frame, in the colour of the user.
 *
 * @extends {foundry.canvas.placeables.Token}
 */
export class SpaceHolderToken extends foundry.canvas.placeables.Token {
  /**
   * The faction colour of this token's actor, `0xRRGGBB`; null when it has none (the pointer and the frame then
   * keep their usual colours).
   * @type {number|null}
   */
  get factionColor() {
    return factionColorOf({ actor: this.actor, resolveFaction: (uuid) => fromUuidSync(uuid, { strict: false }) });
  }

  /** @override Everyone may double-click a token: without rights on it that is a look at it. */
  _canView(user, event) {
    if (super._canView(user, event)) return true;
    // The same reasons as in the parent class: this click belongs to the ruler, a region or a dragged token
    const busy = canvas.regions._placementContext || this.layer._draggedToken || canvas.controls.ruler.active
      || (CONFIG.Canvas.rulerClass.canMeasure && event?.type === 'pointerdown');
    return this.layer.active && !busy && isInspected(this, user);
  }

  /** @override */
  _onClickLeft2(event) {
    if (isInspected(this)) void inspectToken(this.document);
    else super._onClickLeft2(event);
  }

  /** @override A faction colour wins over Foundry's «controlled» orange and the disposition colour. */
  _getBorderColor() {
    return this.factionColor ?? super._getBorderColor();
  }

  /* -------------------------------------------- */
  /*  Selection frame                             */
  /* -------------------------------------------- */

  /**
   * State of the frame: how open it is now, where it is headed and the animation that moves it.
   * Created on first use: the base constructor must not meet a field of ours.
   * @type {{ open: number|undefined, target: number|undefined, animation: symbol }}
   */
  get _selectionFrame() {
    this._selectionFrameState ??= { open: undefined, target: undefined, animation: Symbol('spaceholder.tokenFrame') };
    return this._selectionFrameState;
  }

  /** @override */
  _refreshState() {
    super._refreshState();
    this._muteDecorations();
    this._aimFrame(frameTarget({
      controlled: this.controlled,
      hover: this.hover || this.layer.highlightObjects,
      secret: this.document.isSecret,
    }));
    this._syncNameTag();
    if (this._stripGrown !== this._wantsGrownStrip) this._refreshEffects();
  }

  /** @override The frame holds the corners: the arrows of this user stand in its gaps, in the colour of the user. */
  _drawTargetArrows({ margin = 0, alpha = 1, size, color, border: { width = 2, color: lineColor = 0 } = {} } = {}) {
    this.targetArrows.clear();
    if (!this.targeted.size || !this.targeted.has(game.user)) return;
    const side = (size ?? CONFIG.Canvas.targeting.size) * 100 * canvas.dimensions.uiScale;
    const { w, h } = this;
    this.targetArrows
      .beginFill(color ?? game.user.color, alpha)
      .lineStyle({ color: lineColor, alpha, width, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.BEVEL });
    for (const arrow of targetArrows({ width: w, height: h, side, margin: margin * side })) {
      this.targetArrows.drawPolygon(arrow);
    }
    this.targetArrows.endFill();
  }

  /** @override The frame is the brackets, drawn from the state. */
  _refreshBorder() {
    this._drawFrame();
  }

  /** @override */
  _destroy(options) {
    foundry.canvas.animation.CanvasAnimation.terminateAnimation(this._selectionFrame.animation);
    super._destroy(options);
  }

  /**
   * Send the frame towards `target`: with an animation on a real token, at once for a drag preview and for
   * the first look at a token (a scene opens with its selected token already framed).
   * @param {number} target openness, see {@link frameTarget}
   * @protected
   */
  _aimFrame(target) {
    const frame = this._selectionFrame;
    if (frame.target === target) return;
    frame.target = target;
    const { CanvasAnimation } = foundry.canvas.animation;
    CanvasAnimation.terminateAnimation(frame.animation);
    if ((frame.open === undefined) || this.isPreview) {
      frame.open = target;
      this._drawFrame();
      return;
    }
    CanvasAnimation.animate([{ parent: frame, attribute: 'open', to: target }], {
      name: frame.animation,
      context: this,
      duration: frameDuration(frame.open, target),
      easing: easeOutCubic,
      ontick: () => this._drawFrame(),
    }).then(() => this._drawFrame());
  }

  /**
   * Widths of the bracket strokes, px.
   * @returns {{ uiScale: number, lineWidth: number, rim: number }} the bright line, and what the black rim adds to it
   * @protected
   */
  _frameStrokes() {
    const uiScale = canvas.dimensions.uiScale;
    const thickness = CONFIG.Canvas.objectBorderThickness * uiScale;
    return { uiScale, lineWidth: thickness * FRAME_LINE_SHARE, rim: thickness * FRAME_RIM_SHARE };
  }

  /**
   * Draw the four brackets (or arcs, for a round token) for the current openness into the border graphics. The graphics is white and Foundry
   * tints it with {@link SpaceHolderToken#_getBorderColor}; the rim stays black.
   * @protected
   */
  _drawFrame() {
    const border = this.border;
    if (!border || border.destroyed) return;
    border.clear();
    const open = this._selectionFrame.open ?? 0;
    border.visible = !this.document.isSecret && (open > 0.001);
    if (!border.visible) return;

    const { uiScale, lineWidth, rim } = this._frameStrokes();
    const { width, height } = this.document.getSize();
    // A round token (an ellipse on a scene without a grid) is framed with arcs along its outline, any other with corners
    const round = roundShapeOf(this.shape);
    const geometry = round
      ? frameArcs({ ...round, open, lineWidth, uiScale })
      : frameGeometry({ width, height, open, lineWidth, uiScale });
    border.alpha = geometry.alpha;

    const strokes = [
      { width: lineWidth + rim, color: 0x000000 },
      { width: lineWidth, color: 0xffffff },
    ];
    for (const stroke of strokes) {
      border.lineStyle({ ...stroke, join: round ? PIXI.LINE_JOIN.ROUND : PIXI.LINE_JOIN.MITER, cap: PIXI.LINE_CAP.SQUARE });
      for (const [first, ...rest] of round ? geometry.arcs : geometry.corners) {
        border.moveTo(...first);
        for (const point of rest) border.lineTo(...point);
      }
    }
  }

  /**
   * Everything drawn on the token (the pointer, the strip of effects, the tag, the tooltip) is a picture: a click on it
   * is a click on the token. PIXI stops at the first child under the mouse even if that child takes no events, and the
   * ring of the turn pick, which lies below them, would not get it.
   * @protected
   */
  _muteDecorations() {
    for (const child of this.children) if (child.eventMode === 'auto') child.eventMode = 'none';
  }

  /** @override The ring of the turn pick is outside the shape: the token answers for it too while it is there. */
  _refreshShape() {
    super._refreshShape();
    const { shape } = this;
    this.hitArea = { contains: (x, y) => shape.contains(x, y) || turnPickRingContains(this, x, y) };
  }

  /* -------------------------------------------- */
  /*  Name tag                                    */
  /* -------------------------------------------- */

  /** @override The text of the name is ours: restyled, cut to a width, laid on a plate. */
  _refreshNameplate() {
    super._refreshNameplate();
    this._layoutNameTag();
  }

  /** @override */
  _refreshSize() {
    super._refreshSize();
    this._layoutNameTag();
  }

  /**
   * The container that holds the plate and the text. It is scaled by the zoom so that its contents are screen
   * pixels; the text of the name is moved into it from the token.
   * @returns {PIXI.Container} with the plate graphics as `plate`
   * @protected
   */
  _ensureNameTag() {
    let tag = this.nameTag;
    if (!tag || tag.destroyed) {
      tag = this.nameTag = this.addChild(new PIXI.Container());
      tag.plate = tag.addChild(new PIXI.Graphics());
      this._nameTagPlateKey = null;
    }
    if (this.nameplate.parent !== tag) tag.addChild(this.nameplate);
    return tag;
  }

  /** The tag shows when Foundry shows the name, and not when there is nothing to show. */
  _syncNameTag() {
    const tag = this.nameTag;
    if (!tag || tag.destroyed || !this.nameplate || this.nameplate.destroyed) return;
    tag.visible = this.nameplate.visible && Boolean(String(this.document.name ?? '').trim());
  }

  /**
   * Style, cut, place and put the plate behind the name. The tag is the same size on screen at any zoom, and
   * stands above the frame (so the brackets never lie on it) and above the effect strip.
   * @param {number|null} [stripTop] top edge of the effect strip from the token's top, px; null — no strip;
   *   omitted — as it was
   * @protected
   */
  _layoutNameTag(stripTop) {
    const nameplate = this.nameplate;
    if (!nameplate || nameplate.destroyed) return;
    if (stripTop !== undefined) this._nameTagStripTop = stripTop;
    const { width, height } = this.document.getSize();
    const unit = this._tagUnit();
    const top = nameTagTop({ clearance: this._frameClearance(), stripTop: this._nameTagStripTop ?? null, unit });

    const defeated = CONFIG.specialStatusEffects?.DEFEATED ?? 'dead';
    const tone = nameTagTone({ dead: this.actor?.statuses?.has(defeated) === true, factionColor: this.factionColor });
    const style = nameTagStyle(tone.text);
    const name = String(this.document.name ?? '');
    const measure = (text) => PIXI.TextMetrics.measureText(text, style).width;

    // The full width of the name is measured once; the cut is looked for only when the name does not fit
    const key = `${nameTagEpoch}\n${tone.text}\n${name}`;
    if (this._nameTagFull?.key !== key) this._nameTagFull = { key, width: measure(name) };
    const limit = nameTagMaxWidth(width / unit);
    const shown = this._nameTagFull.width <= limit ? name : ellipsize(name, limit, measure);
    const textWidth = shown === name ? this._nameTagFull.width : measure(shown);

    const tag = this._ensureNameTag();
    if (nameplate.style !== style) nameplate.style = style;
    if (nameplate.text !== shown) nameplate.text = shown;
    nameplate.scale.set(1);
    nameplate.anchor.set(0.5, 0.5);
    const box = nameTagLayout({ textWidth, accent: tone.accent !== null });
    nameplate.position.set(box.left + box.textCenter, box.height / 2);
    tag.position.set(width / 2, top);
    tag.scale.set(unit);

    // The plate is in the tag's own pixels: it is redrawn only when its shape or colour changes, not with the zoom
    const plateKey = `${box.width}\n${tone.accent}`;
    if (this._nameTagPlateKey !== plateKey) {
      this._nameTagPlateKey = plateKey;
      drawTagPlate(tag.plate, box, tone.accent);
    }
    this._syncNameTag();
  }

  /**
   * Canvas pixels in one pixel of the name tag: its size on screen, but not smaller than the effect strip is on the
   * map, so that close up the two stay in proportion.
   * @returns {number}
   * @protected
   */
  _tagUnit() {
    return Math.max(tagUnit(), canvas.dimensions.uiScale);
  }

  /**
   * How far beyond the token the frame reaches at its widest, px.
   * @returns {number}
   * @protected
   */
  _frameClearance() {
    const { width, height } = this.document.getSize();
    const { uiScale, lineWidth, rim } = this._frameStrokes();
    return frameClearance({ width, height, lineWidth, rim, uiScale });
  }

  /* -------------------------------------------- */
  /*  Effect strip                                */
  /* -------------------------------------------- */

  /**
   * Under the cursor the strip is the size of the name tag, so that it can be read at any zoom.
   * @type {boolean}
   */
  get _wantsGrownStrip() {
    return Boolean(this.hover || this.layer?.highlightObjects);
  }

  /** @override Foundry empties the container on a redraw and destroys its children without theirs: the strip goes first. */
  async _drawEffects() {
    if (this.effects?.strip && !this.effects.strip.destroyed) this.effects.strip.destroy({ children: true });
    return super._drawEffects();
  }

  /**
   * @override Lay the icons Foundry drew (`_drawEffects`) out as a strip above the token.
   */
  _refreshEffects() {
    const effects = this.effects;
    if (!effects?.bg) return;
    const { width, height } = this.document.getSize();

    // The strip keeps its size on the map; under the cursor it is the size of the name
    const grown = this._stripGrown = this._wantsGrownStrip;
    const unit = this._tagUnit();
    const scale = grown ? unit : canvas.dimensions.uiScale;
    const roomWidth = grown ? Math.max(width, nameTagMaxWidth(width / unit) * unit) : width;

    // Pieces Foundry drew: the plate (bg), the big overlay (dead), the icons in the order of the effects.
    if (effects.strip && !effects.strip.destroyed) effects.strip.destroy({ children: true });
    const overlay = effects.overlay;
    const icons = effects.children
      .filter((child) => (child instanceof PIXI.Sprite) && (child !== overlay))
      .sort((a, b) => a.zIndex - b.zIndex);

    if (overlay) {
      const size = Math.min(width * 0.6, height * 0.6);
      overlay.width = overlay.height = size;
      overlay.position = this.document.getCenterPoint({ x: 0, y: 0 });
      overlay.anchor.set(0.5, 0.5);
    }

    const resistance = hitResistanceRange(this.actor, !!movePathOf(this.actor, this.document)?.length, isByCover(this.document));
    const layout = layoutEffectStrip({ count: icons.length, tokenWidth: roomWidth, uiScale: scale, badge: resistance.max > 0 });
    const plate = effects.bg.clear();
    for (const icon of icons) icon.visible = false;

    // The strip stands on the frame, the name on the strip (see _layoutNameTag)
    const stripY = -this._frameClearance() - (STRIP_GAP * scale) - layout.height;
    this._layoutNameTag(layout.height ? stripY : null);
    if (!layout.cells.length) return;

    const left = (width - layout.width) / 2;
    plate.beginFill(STRIP_PLATE_COLOR, STRIP_PLATE_ALPHA).lineStyle(scale, 0x000000, 1)
      .drawRoundedRect(left, stripY, layout.width, layout.height, 3 * scale).endFill();
    plate.lineStyle(scale, 0xffffff, STRIP_SEPARATOR_ALPHA);
    for (const cell of layout.cells.slice(1)) {
      plate.moveTo(left + cell.x, stripY + (3 * scale)).lineTo(left + cell.x, stripY + layout.height - (3 * scale));
    }

    const strip = effects.strip = effects.addChild(new PIXI.Container());
    strip.zIndex = 1000;
    for (const cell of layout.cells) {
      const centerX = left + cell.x + (cell.width / 2);
      const centerY = stripY + (layout.height / 2);
      if (cell.kind === 'icon') {
        const icon = icons[cell.index];
        icon.visible = true;
        icon.anchor.set(0.5, 0.5);
        icon.width = icon.height = layout.tile * STRIP_ICON_SHARE;
        icon.position.set(centerX, centerY);
      } else if (cell.kind === 'more') {
        strip.addChild(this._stripText(`+${cell.count}`, centerX, centerY, STRIP_DIM_COLOR, scale));
      } else {
        this._drawResistanceBadge(strip, plate, { x: left + cell.x, y: stripY, width: cell.width, height: layout.height },
          resistance.max > resistance.min ? `${resistance.min}+` : resistance.min, scale);
      }
    }
    effects.sortChildren();
  }

  /**
   * The hit-resistance cell: a small shield and the number.
   * @param {PIXI.Container} strip container the number goes into
   * @param {PIXI.Graphics} plate  graphics the shield is drawn on
   * @param {{ x: number, y: number, width: number, height: number }} box the cell
   * @param {number|string} value «2», or «1+» when it depends on who shoots
   * @param {number} s scale of the strip
   * @protected
   */
  _drawResistanceBadge(strip, plate, box, value, s) {
    const shieldW = 9 * s;
    const shieldH = 11 * s;
    const sx = box.x + (5 * s);
    const sy = box.y + ((box.height - shieldH) / 2);
    plate.lineStyle(1.2 * s, STRIP_DIM_COLOR, 1)
      .drawPolygon([sx, sy, sx + shieldW, sy, sx + shieldW, sy + (shieldH * 0.5), sx + (shieldW / 2), sy + shieldH, sx, sy + (shieldH * 0.5)]);
    strip.addChild(this._stripText(String(value), box.x + box.width - (10 * s), box.y + (box.height / 2), STRIP_TEXT_COLOR, s, '700'));
  }

  /**
   * @param {string} content
   * @param {number} x centre
   * @param {number} y centre
   * @param {number} fill
   * @param {number} scale scale of the strip
   * @param {string} [weight]
   * @returns {PreciseText}
   * @protected
   */
  _stripText(content, x, y, fill, scale, weight = '600') {
    const { PreciseText } = foundry.canvas.containers;
    const text = new PreciseText(content, PreciseText.getTextStyle({
      fontSize: 13, fontWeight: weight, fill, stroke: 0x000000, strokeThickness: 3, dropShadow: false,
    }));
    text.anchor.set(0.5, 0.5);
    text.scale.set(scale);
    text.position.set(x, y);
    return text;
  }
}

/**
 * The user's own client settings of how tokens look: the size of the name tags.
 */
export function registerTokenLookSettings() {
  game.settings.register(SYSTEM_ID, NAMETAG_SCALE_SETTING, {
    name: 'SPACEHOLDER.Settings.NameTagScale.Name',
    hint: 'SPACEHOLDER.Settings.NameTagScale.Hint',
    scope: 'client',
    config: true,
    type: Number,
    range: { min: NAMETAG_SCALE.MIN, max: NAMETAG_SCALE.MAX, step: NAMETAG_SCALE.STEP },
    default: NAMETAG_SCALE.DEFAULT,
    onChange: () => {
      for (const token of canvas?.tokens?.placeables ?? []) token._layoutNameTag?.();
    },
  });
}

/**
 * The frame and the pointer take their colour from the faction: when the faction (its colour) or an actor's
 * membership changes, the tokens concerned are redrawn.
 */
export function installTokenLookHooks() {
  // The name tag is set in the font of the HUD, which loads from the stylesheet: once it is there, redraw the names.
  Hooks.on('canvasReady', async () => {
    try {
      await document.fonts.load(`${NAMETAG.FONT_WEIGHT} ${NAMETAG.FONT_SIZE}px "${NAMETAG.FONT_FAMILY[0]}"`);
    } catch (_) {
      // offline: the fallback font stays
    }
    resetNameTagStyles();
    for (const token of canvas?.tokens?.placeables ?? []) token.renderFlags.set({ refreshNameplate: true });
  });

  // The name tags are the size of the screen, not of the map: on a zoom they are laid out again
  let lastZoom;
  Hooks.on('canvasPan', (_canvas, position) => {
    const zoom = position?.scale ?? canvas.stage.scale.x;
    if (zoom === lastZoom) return;
    lastZoom = zoom;
    for (const token of canvas.tokens?.placeables ?? []) {
      if (token._stripGrown) token._refreshEffects?.();
      else token._layoutNameTag?.();
    }
  });

  Hooks.on('updateActor', (actor, changes) => {
    const colorChanged = foundry.utils.hasProperty(changes, 'system.fColor');
    const factionChanged = foundry.utils.hasProperty(changes, 'system.gFaction');
    if (!colorChanged && !factionChanged) return;
    for (const token of canvas?.tokens?.placeables ?? []) {
      if ((actor.type === 'faction') || (token.actor?.id === actor.id)) token.renderFlags.set({ refreshState: true, refreshNameplate: true });
    }
    game.spaceholder?.tokenpointer?.drawAllVisible?.();
  });
}
