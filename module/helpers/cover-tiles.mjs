/**
 * Covers on the scene: the tiles that have a height (`cover.mjs` keeps the rules), the fields for them in the tile
 * config, the action «take cover», which puts an invisible one where the map has none.
 */

import {
  COVER_FLAG_KEY,
  THROUGH_COVER_FLAG,
  coverBoxOfTile,
  crossBox,
  distanceToBox,
  normalizeCover,
} from './cover.mjs';
import { askChoice } from './hit-part-picker.mjs';
import { getPxPerThicknessUnit } from './walls/wall-data.mjs';
import { insertConfigPanel, materialOptions } from './walls/wall-config.mjs';

const FLAG_SCOPE = 'spaceholder';
const CONFIG_TEMPLATE = 'systems/spaceholder/templates/tile-cover-config.hbs';
const CONFIG_PANEL_CLASS = 'spaceholder-tile-cover-config';

/** A cover within this distance of the middle of a token is one it can use, m. */
const COVER_REACH_M = 1.5;

/** What «take cover» puts: a picture only the GM sees, m and px of the scene. */
const PLACED_COVER = Object.freeze({
  img: 'systems/spaceholder/assets/icons/cover-marker.svg',
  widthM: 1.2,
  depthM: 0.3,
  gapM: 0.1,
  heightM: 1,
});

/** What the cover may be made of: slugs of materials and thickness, mm. */
export const COVER_PRESETS = Object.freeze({
  wood: Object.freeze({ material: 'wood', thickness: 50 }),
  brick: Object.freeze({ material: 'brick', thickness: 120 }),
  concrete: Object.freeze({ material: 'concrete', thickness: 200 }),
  steel: Object.freeze({ material: 'steel-plate', thickness: 5 }),
  ground: Object.freeze({ material: 'rock', thickness: 500 }),
});

/** Metres in one pixel of the viewed scene. */
export const metresPerPixel = () => 1 / (getPxPerThicknessUnit() * 1000);

/** Metres in one unit of height of the viewed scene (the unit of distance). */
const metresPerUnit = () => metresPerPixel() * ((Number(canvas?.grid?.size) || 100) / (Number(canvas?.grid?.distance) || 1));

/** Height a token stands at, m. */
export const groundOf = (tokenDocument) => (Number(tokenDocument?.elevation) || 0) * metresPerUnit();

/**
 * The covers of the token's scene on its level. A tile the GM has hidden is not there, one put by «take cover» is
 * hidden on purpose.
 * @param {TokenDocument|null|undefined} tokenDocument
 * @returns {(import('./cover.mjs').CoverPiece & { tile: TileDocument, material: string, thickness: number })[]}
 */
export function coverPiecesFor(tokenDocument) {
  const pieces = [];
  for (const tile of tokenDocument?.parent?.tiles ?? []) {
    const cover = normalizeCover(tile.flags?.[FLAG_SCOPE]?.[COVER_FLAG_KEY]);
    if (!cover || (tile.hidden && !cover.placed)) continue;
    if (tokenDocument.level && !tile.includedInLevel(tokenDocument.level)) continue;
    const bottom = (Number(tile.elevation) || 0) * metresPerUnit();
    pieces.push({
      tile,
      box: coverBoxOfTile(tile, cover.inset),
      bottom,
      top: bottom + cover.height,
      material: cover.material,
      thickness: cover.thickness,
    });
  }
  return pieces;
}

/** Middle of a token, px. */
const centerOf = (tokenDocument) => tokenDocument.getCenterPoint();

/** Covers a token can use where it stands. */
function coversNear(tokenDocument) {
  if (!tokenDocument?.parent) return [];
  const center = centerOf(tokenDocument);
  const reach = COVER_REACH_M / metresPerPixel();
  return coverPiecesFor(tokenDocument).filter(({ box }) => {
    const distance = distanceToBox(center, box);
    return distance > 0 && distance <= reach;
  });
}

/**
 * @param {TokenDocument|null|undefined} tokenDocument
 * @returns {boolean} there is something by the token that may hide it from some side
 */
export const isByCover = (tokenDocument) => coversNear(tokenDocument).length > 0;

/** @param {Actor|null|undefined} actor @returns {boolean} the actor shoots at the hidden parts, through the cover */
export const shootsThroughCover = (actor) => actor?.getFlag?.(FLAG_SCOPE, THROUGH_COVER_FLAG) === true;

/** @param {Actor} actor @param {boolean} on */
export const setShootsThroughCover = (actor, on) => actor.setFlag(FLAG_SCOPE, THROUGH_COVER_FLAG, on === true);

/**
 * Take cover on the side the token looks to: a cover that is there already is used, otherwise an invisible one is
 * put (what it is made of is asked).
 * @param {TokenDocument} tokenDocument
 * @returns {Promise<boolean>} there is a cover now
 */
export async function takeCover(tokenDocument) {
  const center = centerOf(tokenDocument);
  const facing = Number(tokenDocument.getFlag(FLAG_SCOPE, 'tokenpointerDirection') ?? 90);
  const angle = (facing * Math.PI) / 180;
  const towards = (px) => ({ x: center.x + Math.cos(angle) * px, y: center.y + Math.sin(angle) * px });
  const reach = COVER_REACH_M / metresPerPixel();
  const there = coversNear(tokenDocument).find(({ box }) => crossBox(center, towards(reach), box));
  if (there) {
    ui.notifications?.info(game.i18n.format('SPACEHOLDER.Cover.AlreadyThere', { name: there.tile.name || '—' }));
    return true;
  }
  const choice = await askChoice({
    title: game.i18n.localize('SPACEHOLDER.Cover.Take.Label'),
    hint: game.i18n.localize('SPACEHOLDER.Cover.Take.Hint'),
    icon: 'fa-solid fa-shield-halved',
    cssClass: 'spaceholder-cover-picker',
    choices: Object.keys(COVER_PRESETS).map((id) => ({ id, label: game.i18n.localize(`SPACEHOLDER.Cover.Presets.${id}`) })),
  });
  if (!choice) return false;
  const result = await game.spaceholder.gmActions.request('cover.place', {
    tokenUuid: tokenDocument.uuid,
    facing,
    preset: choice,
  }, { label: game.i18n.localize('SPACEHOLDER.Cover.Take.Label') });
  return result?.status !== 'failed';
}

/**
 * Put the tile of «take cover» (GM side of the action `cover.place`).
 * @param {{ tokenUuid: string, facing: number, preset: string }} args
 * @returns {Promise<{ tileUuid: string }>}
 */
export async function placeCoverAsGm({ tokenUuid, facing, preset }) {
  const tokenDocument = await fromUuid(tokenUuid);
  const scene = tokenDocument?.parent;
  const made = COVER_PRESETS[preset];
  if (!scene || !made) throw new Error('cover: no token or unknown preset');
  // The scale is the token's scene's own: the GM may be looking at another one.
  const grid = scene.grid;
  const pxPerM = (grid.size / grid.distance) * (canvas.scene === scene ? metresPerUnit() ** -1 : 1);
  const angle = (Number(facing) * Math.PI) / 180;
  const size = tokenDocument.getSize();
  const away = Math.min(size.width, size.height) / 2 + (PLACED_COVER.gapM + PLACED_COVER.depthM / 2) * pxPerM;
  const center = centerOf(tokenDocument);
  const [tile] = await scene.createEmbeddedDocuments('Tile', [{
    name: game.i18n.localize('SPACEHOLDER.Cover.PlacedName'),
    texture: { src: PLACED_COVER.img, anchorX: 0.5, anchorY: 0.5, fit: 'fill' },
    x: Math.round(center.x + Math.cos(angle) * away),
    y: Math.round(center.y + Math.sin(angle) * away),
    width: Math.round(PLACED_COVER.widthM * pxPerM),
    height: Math.round(PLACED_COVER.depthM * pxPerM),
    rotation: (((Number(facing) + 90) % 360) + 360) % 360,
    elevation: tokenDocument.elevation,
    levels: tokenDocument.level ? [tokenDocument.level] : [],
    hidden: true,
    flags: { [FLAG_SCOPE]: { [COVER_FLAG_KEY]: { ...made, height: PLACED_COVER.heightM, placed: true } } },
  }]);
  return { tileUuid: tile.uuid };
}

let _installed = false;

/** Hook the Tile Config sheet (call from `init`). The core form saves the fields by their names. */
export function installCoverConfigHooks() {
  if (_installed) return;
  _installed = true;
  // The number over the tokens counts the covers near by.
  for (const hook of ['createTile', 'updateTile', 'deleteTile']) {
    Hooks.on(hook, (tile) => {
      if (tile.parent !== canvas?.scene) return;
      for (const token of canvas.tokens?.placeables ?? []) token.renderFlags.set({ refreshEffects: true });
    });
  }
  Hooks.on('renderTileConfig', async (app, element) => {
    try {
      const root = element instanceof HTMLElement ? element : element?.[0];
      if (!root) return;
      const raw = app.document?.flags?.[FLAG_SCOPE]?.[COVER_FLAG_KEY] ?? {};
      const html = await foundry.applications.handlebars.renderTemplate(CONFIG_TEMPLATE, {
        height: Number(raw.height) || 0,
        thickness: Number(raw.thickness) || 0,
        material: String(raw.material ?? ''),
        materials: materialOptions(String(raw.material ?? '').trim()),
      });
      insertConfigPanel(root, html, CONFIG_PANEL_CLASS);
    } catch (error) {
      console.error('SpaceHolder | TileConfig injection failed', error);
    }
  });
}
