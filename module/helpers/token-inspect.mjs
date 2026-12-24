/**
 * A look at a token one has no rights on: a double click opens a window with what can be seen — the portrait, the name,
 * the tags, what is in the hands and worn, the wounds in brief, the description. Not an action: it costs nothing.
 */

import { visibleWounds } from './body-state.mjs';
import { tagRowContext } from './tag-row.mjs';

const TEMPLATE = 'systems/spaceholder/templates/hud/token-inspect.hbs';
const ID_PREFIX = 'spaceholder-inspect-';
const INSPECTED_TYPES = ['character'];

const L = (key, data) => (data ? game.i18n.format(`SPACEHOLDER.Inspect.${key}`, data) : game.i18n.localize(`SPACEHOLDER.Inspect.${key}`));

/** @returns {Array<{ text: string, bad: boolean }>} */
function woundLines(health) {
  const { dead, dying, bleeding, lost, disabled, wounded } = visibleWounds(health);
  const names = (key, list) => (list.length ? L(key, { parts: list.join(', ') }) : '');
  return [
    { text: dead ? L('Dead') : dying ? L('Dying') : '', bad: true },
    { text: bleeding && !dead ? L('Bleeding') : '', bad: true },
    { text: names('Lost', lost), bad: true },
    { text: names('Disabled', disabled), bad: true },
    { text: names('Wounded', wounded), bad: false },
  ].filter(({ text }) => text);
}

class TokenInspectApp extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ['spaceholder', 'spaceholder-inspect'],
    window: { icon: 'fa-solid fa-eye', resizable: true },
    position: { width: 480, height: 'auto' },
  };

  static PARTS = { main: { template: TEMPLATE, scrollable: [''] } };

  #token;

  #hooks = [];

  constructor({ token, ...options }) {
    super(options);
    this.#token = token;
  }

  get title() {
    return L('Title', { name: this.#token.name });
  }

  /** @override */
  async _prepareContext() {
    const token = this.#token;
    const actor = token.actor;
    const items = (actor?.items?.contents ?? []).filter((item) => !String(item.system?.containerHostId ?? '').trim());
    const rows = (flag) => items.filter((item) => item.system?.[flag])
      .map((item) => ({ name: item.name, img: item.img, tagRow: tagRowContext(item) }));
    return {
      name: token.name,
      img: actor?.img || token.texture?.src,
      tagRow: tagRowContext(actor),
      gear: [{ label: L('Held'), items: rows('held') }, { label: L('Worn'), items: rows('equipped') }],
      wounds: woundLines(actor?.system?.health),
      description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(actor?.system?.biography ?? '', {
        secrets: false,
        relativeTo: actor,
      }),
    };
  }

  /** @override The window follows what happens to the token. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const refresh = foundry.utils.debounce(() => this.rendered && this.render(), 100);
    const onChild = (doc) => (doc?.actor ?? doc?.parent)?.uuid === this.#token.actor?.uuid && refresh();
    const on = (hook, fn) => this.#hooks.push([hook, Hooks.on(hook, fn)]);
    on('updateActor', (actor) => actor.uuid === this.#token.actor?.uuid && refresh());
    for (const action of ['create', 'update', 'delete']) {
      on(`${action}Item`, onChild);
      on(`${action}ActiveEffect`, onChild);
    }
    on('deleteToken', (token) => token.uuid === this.#token.uuid && this.close());
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    for (const [hook, id] of this.#hooks) Hooks.off(hook, id);
    this.#hooks = [];
  }
}

/**
 * @param {Token} token
 * @param {User} [user]
 * @returns {boolean} a double click of the user looks at the token instead of opening its sheet
 */
export function isInspected(token, user = game.user) {
  return INSPECTED_TYPES.includes(token?.actor?.type) && !token.document.testUserPermission(user, 'LIMITED');
}

/**
 * @param {TokenDocument} token
 * @returns {Promise<ApplicationV2>}
 */
export function inspectToken(token) {
  const id = ID_PREFIX + token.id;
  const open = foundry.applications.instances.get(id);
  return (open ?? new TokenInspectApp({ id, token })).render({ force: true });
}
