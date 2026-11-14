/**
 * The text that floats off a token when a status comes on or goes off (Foundry shows it for every effect
 * that carries statuses or changes: `ActiveEffect#_displayScrollingStatus`). The stock text is 28 px, black
 * outline, drifts through the portrait and piles up when several statuses change at once. Here it is small,
 * it appears at the edge of the token (a gained status above it, a lost one below it) and several at once
 * are stacked into lines.
 *
 * Pure rules, no Foundry globals: the document class (`documents/active-effect.mjs`) supplies the token
 * geometry and hands the result to `canvas.interface.createScrollingText`.
 */

/** Text height in px at UI scale 1 (the canvas multiplies it by its own UI scale). */
export const TOAST_FONT_SIZE = 20;
/** How long the text lives, ms (stock: 2000). */
export const TOAST_DURATION_MS = 1600;
/** Statuses that change within this window go into one stack, ms. */
export const TOAST_STACK_WINDOW_MS = 700;
/** Line height of a stack, in font sizes. */
const TOAST_LINE_HEIGHT = 1.3;
/** Gap between the token edge and the first line, px. */
const TOAST_EDGE_GAP = 4;
/** The text travels this share of the token height, but not less than {@link TOAST_MIN_TRAVEL} px. */
const TOAST_TRAVEL_SHARE = 0.5;
const TOAST_MIN_TRAVEL = 36;

/** Colours of the text: a gained status is bright, a lost one is dimmed. */
export const TOAST_FILL = Object.freeze({ gained: 0xf2f5f7, lost: 0xaab2bb });
const TOAST_STROKE = 0x0d1014;

/**
 * @param {boolean} enabled the status came on
 * @param {string} name     name of the effect
 * @returns {string}
 */
export function statusToastText(enabled, name) {
  return `${enabled ? '+' : '−'} ${String(name ?? '').trim()}`;
}

/**
 * Hands out line numbers so that statuses changing together do not land on one another.
 */
export class ToastStack {
  /**
   * @param {number} [windowMs]
   */
  constructor(windowMs = TOAST_STACK_WINDOW_MS) {
    this.windowMs = windowMs;
    /** @type {Map<string, number[]>} */
    this._claims = new Map();
  }

  /**
   * @param {string} key stack key (a token and a direction)
   * @param {number} [now] ms
   * @returns {number} line number in the stack, 0 for the first
   */
  claim(key, now = Date.now()) {
    const alive = (this._claims.get(key) ?? []).filter((t) => now - t < this.windowMs);
    alive.push(now);
    this._claims.set(key, alive);
    return alive.length - 1;
  }
}

/**
 * @param {object} args
 * @param {boolean} args.enabled       the status came on
 * @param {string} args.name           name of the effect
 * @param {{ x: number, y: number }} args.center centre of the token, canvas px
 * @param {number} args.height         height of the token, canvas px
 * @param {number} [args.above]        what stands on top of the token (the effect strip, the name), canvas px
 * @param {number} [args.line]         line number in the stack ({@link ToastStack#claim})
 * @param {number} [args.uiScale]      canvas UI scale
 * @param {{ TOP: number, BOTTOM: number }} args.anchors `CONST.TEXT_ANCHOR_POINTS`
 * @returns {{ origin: { x: number, y: number }, content: string, options: object }} arguments of
 *   `canvas.interface.createScrollingText(origin, content, options)`
 */
export function buildStatusToast({ enabled, name, center, height, above = 0, line = 0, uiScale = 1, anchors }) {
  const lineHeight = TOAST_FONT_SIZE * TOAST_LINE_HEIGHT * uiScale;
  const edge = (height / 2) + TOAST_EDGE_GAP * uiScale;
  const shift = edge + (enabled ? above : 0) + line * lineHeight;
  const travel = Math.max(TOAST_MIN_TRAVEL, height * TOAST_TRAVEL_SHARE);
  return {
    origin: { x: center.x, y: center.y + (enabled ? -shift : shift) },
    content: statusToastText(enabled, name),
    options: {
      anchor: enabled ? anchors.TOP : anchors.BOTTOM,
      direction: enabled ? anchors.TOP : anchors.BOTTOM,
      distance: travel,
      duration: TOAST_DURATION_MS,
      fontSize: TOAST_FONT_SIZE,
      fontWeight: '600',
      fill: enabled ? TOAST_FILL.gained : TOAST_FILL.lost,
      stroke: TOAST_STROKE,
      strokeThickness: 3,
    },
  };
}
