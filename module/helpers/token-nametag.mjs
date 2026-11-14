/**
 * The name above a token as a name tag: a dark plate in the style of the effect strip (`token-effect-strip.mjs`),
 * a thin accent bar in the faction colour on its left, light semibold text in the font of the HUD. Foundry's own
 * name is bare 24 px text with a hairline stroke: it drowns on a busy map and ignores the look of everything else.
 *
 * The tag is sized by the screen, not by the map: its sizes below are screen pixels at any zoom, so the text reads
 * the same close up and far away. The token class draws it in a container scaled by {@link nameTagUnit}.
 *
 * Pure rules, no Foundry globals: the token class (`canvas/token.mjs`) supplies text metrics and draws the plate.
 */

/** Look of the tag at 100% of the size setting, in screen pixels. */
export const NAMETAG = Object.freeze({
  FONT_SIZE: 15,
  FONT_WEIGHT: '600',
  /** Families tried in order: the font of the HUD first, then what every system has. */
  FONT_FAMILY: Object.freeze(['IBM Plex Sans', 'Segoe UI', 'Signika', 'sans-serif']),
  HEIGHT: 21,
  PAD_X: 8,
  RADIUS: 4,
  /** Width of the faction bar on the left of the plate. */
  ACCENT_WIDTH: 5,
  /** The tag is at most this share of the token's width on screen wide, within the two limits below. */
  MAX_WIDTH_SHARE: 1.8,
  MIN_MAX_WIDTH: 140,
  MAX_MAX_WIDTH: 360,
  /** Gap between what is below the tag (the frame, the effect strip) and the tag. */
  GAP: 4,
});

/** Client setting of the user: how big the tags are, % of {@link NAMETAG}. */
export const NAMETAG_SCALE_SETTING = 'nameTagScale';
export const NAMETAG_SCALE = Object.freeze({ MIN: 70, MAX: 200, STEP: 5, DEFAULT: 100 });

/** Colours: the plate is the strip's plate; a defeated token's name is dimmed. */
export const NAMETAG_COLORS = Object.freeze({
  PLATE: 0x15181d,
  PLATE_ALPHA: 0.88,
  TEXT: 0xe8eaed,
  TEXT_DEAD: 0x8b9199,
  ACCENT_DEAD: 0x5c6168,
});

const ELLIPSIS = '…';

/**
 * The size setting as a factor.
 * @param {unknown} percent value of the setting
 * @returns {number} 1 at 100%; a missing or broken value is the default, a value out of range is held to the limits
 */
export function nameTagScale(percent) {
  const n = Number(percent);
  const value = Number.isFinite(n) && n > 0 ? n : NAMETAG_SCALE.DEFAULT;
  return Math.min(NAMETAG_SCALE.MAX, Math.max(NAMETAG_SCALE.MIN, value)) / 100;
}

/**
 * Canvas pixels in one pixel of the tag: the scale of everything the tag draws. Zoomed in, a pixel of the tag
 * covers less of the map; a bigger interface scale or size setting makes it cover more.
 * @param {object} args
 * @param {number} args.zoom                canvas zoom (`canvas.stage.scale.x`), screen pixels per canvas pixel
 * @param {number} [args.interfaceScale]    the user's interface scale setting of Foundry
 * @param {number} [args.tagScale]          the size setting of the tags as a factor ({@link nameTagScale})
 * @returns {number}
 */
export function nameTagUnit({ zoom, interfaceScale = 1, tagScale = 1 }) {
  const z = Number(zoom);
  const positive = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 1);
  return (positive(interfaceScale) * positive(tagScale)) / (Number.isFinite(z) && z > 0 ? z : 1);
}

/**
 * Widest the tag may be.
 * @param {number} tokenWidth width of the token measured in pixels of the tag (its width on screen / the scale)
 * @returns {number} px of the tag
 */
export function nameTagMaxWidth(tokenWidth) {
  return Math.min(NAMETAG.MAX_MAX_WIDTH, Math.max(NAMETAG.MIN_MAX_WIDTH, tokenWidth * NAMETAG.MAX_WIDTH_SHARE));
}

/**
 * Where the tag starts, from the top of the token (negative: above it). The tag stands above the frame and above the
 * effect strip, whichever reaches higher, with a gap between.
 * @param {object} args
 * @param {number} args.clearance    how far beyond the token the frame reaches, canvas px (`frameClearance`)
 * @param {number|null} [args.stripTop] top edge of the effect strip from the token's top, canvas px; null — no strip
 * @param {number} args.unit         {@link nameTagUnit}
 * @returns {number} canvas px, the top edge of the tag
 */
export function nameTagTop({ clearance, stripTop = null, unit }) {
  return Math.min(-clearance, stripTop ?? Infinity) - ((NAMETAG.GAP + NAMETAG.HEIGHT) * unit);
}

/**
 * Cut a name that is too long to «Long na…». The longest prefix that fits together with the ellipsis wins.
 *
 * @param {string} text
 * @param {number} maxWidth px, in the units `measure` returns
 * @param {(text: string) => number} measure width of a string
 * @returns {string} `text` when it fits, otherwise a prefix and «…» (at least the ellipsis itself)
 */
export function ellipsize(text, maxWidth, measure) {
  const full = String(text ?? '');
  if (measure(full) <= maxWidth) return full;
  let low = 0;
  let high = full.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(full.slice(0, mid).trimEnd() + ELLIPSIS) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return full.slice(0, low).trimEnd() + ELLIPSIS;
}

/**
 * @param {object} args
 * @param {boolean} [args.dead]            the token's actor is defeated
 * @param {number|null} [args.factionColor] `0xRRGGBB`, null — no faction
 * @returns {{ text: number, accent: number|null }} `accent` null — no bar
 */
export function nameTagTone({ dead = false, factionColor = null } = {}) {
  if (dead) return { text: NAMETAG_COLORS.TEXT_DEAD, accent: factionColor === null ? null : NAMETAG_COLORS.ACCENT_DEAD };
  return { text: NAMETAG_COLORS.TEXT, accent: factionColor };
}

/**
 * Plate geometry around a text, in screen px, centred on x = 0 (the middle of the token).
 *
 * @param {object} args
 * @param {number} args.textWidth px
 * @param {boolean} [args.accent] there is a faction bar
 * @returns {{ left: number, width: number, height: number, radius: number, accentWidth: number, textCenter: number }}
 *   `left` from the centre (negative), `textCenter` from the plate's left edge
 */
export function nameTagLayout({ textWidth, accent = false }) {
  const accentWidth = accent ? NAMETAG.ACCENT_WIDTH : 0;
  const width = accentWidth + (2 * NAMETAG.PAD_X) + textWidth;
  return {
    left: -width / 2,
    width,
    height: NAMETAG.HEIGHT,
    radius: NAMETAG.RADIUS,
    accentWidth,
    textCenter: accentWidth + NAMETAG.PAD_X + (textWidth / 2),
  };
}
