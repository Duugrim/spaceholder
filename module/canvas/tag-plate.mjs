import { NAMETAG_COLORS, NAMETAG_SCALE_SETTING, nameTagScale, nameTagUnit } from '../helpers/token-nametag.mjs';

/**
 * What the name tag of a token and the aiming arcs have in common: the size on screen. Everything drawn with these
 * is the same size on screen at any zoom. The name tag also follows the size setting of the tags and has a plate.
 */

/**
 * Canvas pixels in one screen pixel now (the zoom and the interface scale of Foundry): the scale of a thing that is
 * drawn in screen pixels, such as the aiming arcs.
 * @returns {number}
 */
export function screenUnit() {
  return nameTagUnit({
    zoom: canvas.stage.scale.x,
    interfaceScale: game.settings.get('core', 'uiConfig')?.uiScale,
  });
}

/**
 * Canvas pixels in one pixel of a tag now: the scale of a container whose contents are drawn in screen pixels.
 * @returns {number}
 */
export function tagUnit() {
  return nameTagUnit({
    zoom: canvas.stage.scale.x,
    interfaceScale: game.settings.get('core', 'uiConfig')?.uiScale,
    tagScale: nameTagScale(game.settings.get('spaceholder', NAMETAG_SCALE_SETTING)),
  });
}

/**
 * Draw the plate of a tag: dark, thin black rim, rounded, with an optional bar of an accent colour on the left.
 *
 * @param {PIXI.Graphics} graphics cleared first
 * @param {{ left: number, width: number, height: number, radius: number, accentWidth: number }} box
 *   `nameTagLayout`; the plate's top edge is y = 0
 * @param {number|null} [accent] `0xRRGGBB` of the bar; null — none
 * @returns {PIXI.Graphics}
 */
export function drawTagPlate(graphics, box, accent = null) {
  graphics.clear();
  graphics.beginFill(NAMETAG_COLORS.PLATE, NAMETAG_COLORS.PLATE_ALPHA).lineStyle(1, 0x000000, 1)
    .drawRoundedRect(box.left, 0, box.width, box.height, box.radius).endFill();
  if (accent !== null) {
    // Inset by a pixel so the bar stays inside the rounded corners of the plate
    graphics.lineStyle(0).beginFill(accent, 1)
      .drawRect(box.left + 1, 1, box.accentWidth - 1, box.height - 2).endFill();
  }
  return graphics;
}
