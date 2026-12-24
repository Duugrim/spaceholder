/**
 * What the scene compendiums share: wall, folder and scene documents in the v14 shape (scene levels), and writing an
 * Adventure in the CLI's expanded format (one file per embedded document, the Adventure holds their paths).
 */
import fs from 'node:fs';
import path from 'node:path';
import { writeJson } from './sh-actor-builder.mjs';

export const GRID = 100; // px per cell; the system grid is 1 m
export const LEVEL_ID = 'defaultLevel0000'; // BaseScene.metadata.defaultLevelId
export const SENSE = { NONE: 0, LIMITED: 10, NORMAL: 20 };
export const DOOR = { NONE: 0, DOOR: 1 };
export const DOOR_STATE = { CLOSED: 0, OPEN: 1, LOCKED: 2 };
export const FOG_MODE = { DISABLED: 0, INDIVIDUAL: 1 };
const GRIDLESS = 0;

/**
 * A wall that stops movement and shots.
 * @param {object} options
 * @param {string} options.id
 * @param {number[]} options.c       `[x1, y1, x2, y2]` in px
 * @param {object} options.shot      `flags.spaceholder.wall`
 * @param {boolean} [options.see]    see-through: passes sight and light
 * @param {number} [options.sound]   defaults by `see`
 * @param {boolean} [options.door]
 * @param {number} [options.ds]      door state
 * @param {string[]} [options.levels] the levels it stands in; none means every level
 */
export function wallDoc({ id, c, shot, see = false, sound, door = false, ds = DOOR_STATE.CLOSED, levels = [] }) {
  return {
    _id: id,
    c,
    levels,
    light: see ? SENSE.NONE : SENSE.NORMAL,
    move: SENSE.NORMAL,
    sight: see ? SENSE.NONE : SENSE.NORMAL,
    sound: sound ?? (see ? SENSE.LIMITED : SENSE.NORMAL),
    dir: 0,
    door: door ? DOOR.DOOR : DOOR.NONE,
    ds,
    threshold: { light: null, sight: null, sound: null, attenuation: false },
    flags: { spaceholder: { wall: { ...shot } } },
  };
}

export function folderDoc(id, name, type, { parent = null, color = null, sort = 0, stats }) {
  return { _id: id, name, type, folder: parent, description: '', sorting: 'm', sort, color, flags: {}, _stats: stats };
}

/**
 * A piece of the map a GM can move: one image, `x` and `y` at its centre.
 * @param {object} options
 * @param {string} options.id
 * @param {string} options.name
 * @param {string} options.src
 * @param {number} options.x
 * @param {number} options.y
 * @param {number} options.width
 * @param {number} options.height
 * @param {string} [options.tint]   how the place it stands in lights it
 * @param {number} [options.sort]
 * @param {number} [options.elevation]
 * @param {string[]} [options.levels]   the levels it is in; none means every level
 * @param {number[]} [options.modes]    `CONST.OCCLUSION_MODES`: how it gets out of a token's way
 * @param {boolean} [options.locked]
 * @param {object|null} [options.cover]  `flags.spaceholder.cover`: what the thing is as a cover from shots
 */
export function tileDoc({ id, name, src, x, y, width, height, tint = '#ffffff', sort = 0, elevation = 0, levels = [], modes = [], locked = false, cover = null }) {
  return {
    _id: id,
    name,
    texture: { src, anchorX: 0.5, anchorY: 0.5, offsetX: 0, offsetY: 0, fit: 'fill', scaleX: 1, scaleY: 1, rotation: 0, tint, alphaThreshold: 0.75 },
    width,
    height,
    x,
    y,
    elevation,
    levels,
    sort,
    rotation: 0,
    alpha: 1,
    hidden: false,
    locked,
    restrictions: { light: false, weather: false },
    occlusion: { modes, alpha: 0 },
    video: { loop: true, autoplay: true, volume: 0 },
    flags: cover ? { spaceholder: { cover } } : {},
  };
}

/**
 * A region: polygons in px, the levels it is in (none means every level), what it does.
 * @param {object} options
 * @param {string} options.id
 * @param {string} options.name
 * @param {number[][][]} options.quads   polygons, corners in px
 * @param {number[][][]} [options.holes] polygons cut out of them
 * @param {{ bottom: number|null, top: number|null }} [options.elevation]
 * @param {string[]} [options.levels]
 * @param {string} [options.color]
 * @param {boolean} [options.restrict]  its edges stop movement, like walls nobody sees
 * @param {object[]} [options.behaviors] `{ type, system }`
 */
export function regionDoc({ id, name, quads, holes = [], elevation = { bottom: null, top: null }, levels = [], color = '#b3703a', restrict = false, behaviors = [] }) {
  const shape = (hole) => (quad) => ({ type: 'polygon', points: quad.flat().map(Math.round), hole });
  return {
    _id: id,
    name,
    color,
    shapes: [...quads.map(shape(false)), ...holes.map(shape(true))],
    elevation: { ...elevation, topInclusive: false },
    levels,
    restriction: { enabled: restrict, type: 'move', priority: 0 },
    attachment: { token: null },
    behaviors: behaviors.map(({ type, system }, i) => ({ _id: `${id.slice(0, 15)}${'bcdefghijk'[i]}`, name: '', type, system, disabled: false, flags: {} })),
    visibility: 4, // CONST.REGION_VISIBILITY.LAYER_UNLOCKED
    highlightMode: 'shapes',
    displayMeasurements: false,
    hidden: false,
    locked: false,
    ownership: { default: 0 },
    flags: {},
  };
}

/**
 * An overhead surface with no other job than this: while a token is under it, the level above opens over it.
 * @param {object} options
 * @param {string} options.id
 * @param {string} options.name
 * @param {number[][][]} options.quads   polygons, corners in px
 * @param {number} options.elevation
 * @param {string[]} [options.levels]
 */
export function surfaceDoc({ id, name, quads, elevation, levels = [] }) {
  return regionDoc({
    id,
    name,
    quads,
    elevation: { bottom: elevation, top: elevation },
    levels,
    behaviors: [{ type: 'defineSurface', system: { placement: 'bottom', light: false, move: false, sight: false, sound: false, occlusion: true, exposure: false, culling: false } }],
  });
}

/**
 * A ladder, stairs or a ramp: a token that walks in is asked whether it goes to another of `levels` (Foundry's own
 * dialog). Lies in every level it joins.
 */
export const changeLevelDoc = ({ id, name, quads, levels }) => regionDoc({ id, name, quads, levels, color: '#3a8fb3', behaviors: [{ type: 'changeLevel', system: { movementActions: [] } }] });

/**
 * A level of a scene: what stands at that height. `bottom` is where its background lies, a `null` bound is open.
 * @param {object} options
 * @param {string} [options.id]
 * @param {string} options.name
 * @param {string} options.background
 * @param {number|null} [options.bottom]
 * @param {number|null} [options.top]
 * @param {string[]} [options.visible]   the levels seen from this one
 * @param {number} [options.sort]
 * @param {string|null} [options.fog]     what fills the map where a token sees nothing
 */
export function levelDoc({ id = LEVEL_ID, name, background, bottom = null, top = null, visible = [], sort = 0, fog = null }) {
  return {
    _id: id,
    name,
    elevation: { bottom, top },
    background: { color: '#000000', src: background, tint: '#ffffff', alphaThreshold: 0.75 },
    foreground: { src: null, tint: '#ffffff', alphaThreshold: 0.75 },
    fog: { src: fog, tint: '#ffffff' },
    textures: { anchorX: 0.5, anchorY: 0.5, offsetX: 0, offsetY: 0, fit: 'fill', scaleX: 1, scaleY: 1, rotation: 0 },
    visibility: { levels: visible },
    sort,
    flags: {},
  };
}

/**
 * A scene: black behind the map, no grid drawn (a cell of 100 px is still `distance` metres, 1 by default), `width` and
 * `height` in cells, `levels` from `levelDoc`, the first one is where it opens. The rest is optional and lands on the
 * scene as it is.
 */
export function sceneDoc({
  id, name, width, height, levels, thumb = null, folder, stats, sort = 0, distance = 1,
  tokenVision = false, fogMode = FOG_MODE.DISABLED, walls = [], tokens = [], notes = [], tiles = [], regions = [], journal = null, journalEntryPage = null,
}) {
  return {
    _id: id,
    name,
    active: false,
    navigation: true,
    navOrder: 0,
    navName: '',
    thumb,
    width: width * GRID,
    height: height * GRID,
    padding: 0,
    shiftX: 0,
    shiftY: 0,
    initialLevel: levels[0]._id,
    grid: { type: GRIDLESS, size: GRID, style: 'solidLines', thickness: 1, color: '#000000', alpha: 0.12, distance, units: 'm' },
    tokenVision,
    fog: { mode: fogMode },
    environment: { darknessLevel: 0, globalLight: { enabled: true } },
    levels,
    walls,
    tokens,
    notes,
    drawings: [],
    lights: [],
    sounds: [],
    regions,
    tiles,
    journal,
    journalEntryPage,
    weather: '',
    folder,
    sort,
    ownership: { default: 0 },
    flags: {},
    _stats: stats,
  };
}

function safeName(s) {
  return String(s).replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '');
}

/** Empty a pack's sources before writing them anew. */
export function wipe(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

/** Write an Adventure and its documents under `outDir`. */
export function writeAdventure(outDir, { adventure, docs }, slug) {
  const ADVENTURE_COLLECTIONS = ['actors', 'cards', 'combats', 'folders', 'items', 'journal', 'playlists', 'scenes', 'tables', 'macros'];
  for (const collection of ADVENTURE_COLLECTIONS) {
    adventure[collection] = (docs[collection] ?? []).map((doc) => {
      const rel = `${slug}/${collection}/${safeName(doc.name)}_${doc._id}.json`;
      writeJson(path.join(outDir, rel), doc);
      return rel;
    });
  }
  writeJson(path.join(outDir, `SH_Adventure_${slug}_${adventure._id}.json`), adventure);
}
