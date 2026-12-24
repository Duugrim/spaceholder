/**
 * Wall config UI + settings for shot penetration.
 *
 * Injects a "Shot penetration" fieldset into the core Wall Config sheet (material, kind, thickness).
 * The inputs are named `flags.spaceholder.wall.*`, so the core form saves them — no custom save code.
 * Pattern: `global-map/global-map-scene-config.mjs` (render hook + template + insert).
 */

import { materialsManager } from '../damage/materials-manager.mjs';
import { WALL_FLAG_KEY, WALL_FLAG_SCOPE } from './wall-data.mjs';
import { WALL_KIND, WALL_SIDE } from './wall-spans.mjs';

const TEMPLATE = 'systems/spaceholder/templates/wall-shot-config.hbs';
const PANEL_CLASS = 'spaceholder-wall-shot-config';

/**
 * Choices for a material select.
 * @param {string} current slug that is set now; one the world does not know is kept and marked
 * @returns {{ id: string, name: string, selected: boolean }[]}
 */
export function materialOptions(current) {
  const ids = materialsManager.listMaterialIds();
  const options = ids.map((id) => ({
    id,
    name: materialsManager.getMaterial(id)?.name || id,
    selected: id === current,
  }));
  if (current && !ids.includes(current)) {
    options.push({ id: current, name: game.i18n.format('SPACEHOLDER.Walls.Config.MaterialMissing', { id: current }), selected: true });
  }
  return options;
}

/**
 * Put a panel into a core config sheet, after its first fieldset; a panel that is there already is replaced.
 * @param {HTMLElement} root
 * @param {string} html
 * @param {string} panelClass
 * @returns {HTMLElement|null} the panel
 */
export function insertConfigPanel(root, html, panelClass) {
  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  const panel = wrap.firstElementChild;
  if (!panel) return null;
  const existing = root.querySelector(`.${panelClass}`);
  const anchor = root.querySelector('fieldset');
  const footer = root.querySelector('footer') || root.querySelector('.form-footer');
  if (existing) existing.replaceWith(panel);
  else if (anchor) anchor.insertAdjacentElement('afterend', panel);
  else if (footer) footer.insertAdjacentElement('beforebegin', panel);
  else root.appendChild(panel);
  return panel;
}

let _installed = false;

/** Hook the Wall Config sheet (call from `init`). */
export function installWallConfigHooks() {
  if (_installed) return;
  _installed = true;
  Hooks.on('renderWallConfig', _onRenderWallConfig);
}

async function _onRenderWallConfig(app, formEl) {
  try {
    const root = formEl instanceof HTMLElement ? formEl : (formEl?.[0] ?? formEl);
    if (!root?.querySelector) return;

    const raw = app?.document?.flags?.[WALL_FLAG_SCOPE]?.[WALL_FLAG_KEY] ?? {};
    const material = String(raw.material ?? '').trim();
    const html = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
      material,
      materials: materialOptions(material),
      isSolid: raw.kind === WALL_KIND.SOLID,
      thickness: Number(raw.thickness) > 0 ? Number(raw.thickness) : 0,
    });
    const panel = insertConfigPanel(root, html, PANEL_CLASS);
    if (!panel) return;

    // A solid wall needs a direction (the open side); otherwise it is treated as thin.
    const kindSelect = panel.querySelector('select[name="flags.spaceholder.wall.kind"]');
    const dirSelect = root.querySelector('select[name="dir"]');
    const warning = panel.querySelector('.spaceholder-wall-solid-warning');
    const updateWarning = () => {
      if (!warning) return;
      const solid = kindSelect?.value === WALL_KIND.SOLID;
      const hasDirection = Number(dirSelect?.value ?? app.document?.dir) !== WALL_SIDE.BOTH;
      warning.hidden = !(solid && !hasDirection);
    };
    kindSelect?.addEventListener('change', updateWarning);
    dirSelect?.addEventListener('change', updateWarning);
    updateWarning();
  } catch (e) {
    console.error('SpaceHolder | WallConfig injection failed', e);
  }
}
