/**
 * The row of tags under the name of a document (`templates/partials/sh-tag-row.hbs`): its context and its clicks.
 * What a tag is and where it comes from — `tags.mjs`.
 */

import { addTag, listTags, toggleTag } from './tags.mjs';

const L = (key) => game.i18n.localize(`SPACEHOLDER.Tags.${key}`);

/**
 * @param {Actor|Item} doc
 * @param {{ editable?: boolean }} [options] who can edit sees the tags switched off too
 * @returns {{ tags: object[], editable: boolean, title: string, addLabel: string, placeholder: string }}
 */
export function tagRowContext(doc, { editable = false } = {}) {
  const tags = listTags(doc)
    .filter(({ active }) => editable || active)
    .map((tag) => ({ ...tag, action: L(tag.own ? 'Remove' : tag.active ? 'Off' : 'On') }));
  return { tags, editable, title: L('Title'), addLabel: L('Add'), placeholder: L('Placeholder') };
}

/**
 * Wire the rows of a rendered sheet.
 * @param {HTMLElement|null} root
 * @param {Actor|Item} doc
 */
export function bindTagRow(root, doc) {
  const row = root?.querySelector?.('[data-sh-tag-row]');
  const input = row?.querySelector('[data-sh-tag-input]');
  if (!input || row.dataset.shBound) return;
  row.dataset.shBound = '1';

  const commit = async () => {
    const text = input.value;
    input.value = '';
    input.hidden = true;
    if (text.trim()) await addTag(doc, text);
  };
  // The field is not a part of the sheet's form: its events must not submit it.
  for (const type of ['change', 'input']) input.addEventListener(type, (event) => event.stopPropagation());
  input.addEventListener('blur', () => void commit());
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') input.value = '';
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    input.blur();
  });

  row.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    if (button.dataset.shTag) {
      void toggleTag(doc, button.dataset.shTag);
      return;
    }
    input.hidden = false;
    input.focus();
  });
}
