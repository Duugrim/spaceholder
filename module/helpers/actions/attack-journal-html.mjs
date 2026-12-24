/**
 * HTML of an attack row for the chat action journal (`action-chat-journal.mjs`): the attack as one entry.
 * It shows the summary and, under it, a row for every hit, grouped by the token that was hit (walls are not
 * counted), then a row for every shot that hit nothing. Nothing in it unfolds: a row is the way into the
 * penetration view of its shot (a click opens `game.spaceholder.openPenetrationView`), and the AP of a shot is
 * written in the row of its first hit (a shot that hit nothing has a row of its own), in the column of the AP.
 *
 * A hit row says the body part the blow landed in and is painted with what the hit was
 * (`weapon/hit-result.mjs` `hitLook`): the frame is the zone of the aiming arc the shot was taken in, the left
 * half of the background where on the token it landed (the bullseye, the full zone, or a glancing hit), the
 * right half what it did to the body (stopped, pierced, wounded, disabled, destroyed). The colours live in the
 * styles; here the row only says which states it is in (`data-zone` / `data-aim` / `data-result`) and where on
 * a ramp. The facts behind the colours (the side of the blow, the centrality, the damage…) and the math of the
 * penetration are in the view.
 *
 * Only a long list is cut: the rest of the rows of more than `MAX_HITS_SHOWN` wait behind a button that opens
 * them in the DOM (`sh-journal-toggle-panel`, see the journal's click handler); nothing is written to the message.
 */

import {
  attackApTotals,
  attackTotals,
  isHitImpact,
  summarizeTargets,
} from '../weapon/attack-log.mjs';
import { hitLook } from '../weapon/hit-result.mjs';
import { entryRays } from '../damage/penetration-track.mjs';

const I18N = 'SPACEHOLDER.AttackLog';

/** Rows of one list shown at once; the rest wait behind a button. */
export const MAX_HITS_SHOWN = 6;

function _esc(value) {
  return foundry.utils.escapeHTML(String(value ?? ''));
}

function _safeId(id) {
  return String(id ?? '').replace(/[^a-zA-Z0-9_-]/g, '_');
}

/** Localized string, or `fallback` when the key is missing. */
function _L(key, fallback = '') {
  const value = game?.i18n?.localize?.(key);
  return value && value !== key ? value : fallback;
}

/** Formatted string, or `fallback` when the key is missing. */
function _F(key, data, fallback = '') {
  const value = game?.i18n?.format?.(key, data);
  return value && value !== key ? value : fallback;
}

/** Number for a style variable: short, no exponent. */
function _ramp(value) {
  return String(Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 1000) / 1000);
}

function _percent(value) {
  return String(Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 100));
}

/**
 * What a click on a row of a shot does: open the penetration view of the shot, named by its first ray (the
 * view lists the others). A shot with no ray to open has a plain row.
 * @param {object} shot ShotEntry
 * @returns {string} attributes for the row
 */
function _openAttrs(shot) {
  const shotId = entryRays(shot)[0]?.id;
  if (!shotId) return '';
  return ` role="button" tabindex="0" data-action="sh-journal-open-penetration" data-shot-id="${_esc(shotId)}"`;
}

/**
 * What the colours of a hit row mean, in words: the zone, the aim, the result. The row is painted, so the
 * words are the way to read it without the colours (and the legend of the colours).
 * @param {ReturnType<typeof hitLook>} look
 * @param {object} impact
 * @returns {string}
 */
function _hitTitle(look, impact) {
  const bits = [];
  if (look.zone) bits.push(_L(`${I18N}.Hit.Zone.${look.zone}`, look.zone));
  if (look.aim === 'crit') bits.push(_L(`${I18N}.Hit.Aim.crit`, 'Bullseye'));
  else if (look.aim === 'full') bits.push(_L(`${I18N}.Hit.Aim.full`, 'Full hit'));
  else if (look.aim === 'ramp') bits.push(_F(`${I18N}.Hit.Aim.ramp`, { percent: _percent(look.aimT) }, 'Glancing'));
  if (impact.hard) bits.push(_F(`${I18N}.Hit.Hard`, { why: impact.hard }, `Penalty: ${impact.hard}`));
  if (impact.aim) bits.push(_F(`${I18N}.Hit.AimedAt`, { target: impact.aimedPart || _L(`SPACEHOLDER.AimTarget.${impact.aim}`, impact.aim) }, impact.aim));
  switch (look.result) {
    case 'wound':
      bits.push(impact.body?.share === undefined
        ? _L(`${I18N}.Hit.Result.woundUnknown`, 'Wounded')
        : _F(`${I18N}.Hit.Result.wound`, { percent: _percent(look.resultT) }, 'Wounded'));
      break;
    case null:
      break;
    default:
      bits.push(_L(`${I18N}.Hit.Result.${look.result}`, look.result));
  }
  if (impact.push?.outcome) bits.push(_L(`SPACEHOLDER.PenetrationView.Hit.PushOutcome.${impact.push.outcome}`, impact.push.outcome));
  return bits.join(' · ');
}

/** One row: the painted block and the AP column (empty when the shot's AP is written in another row). */
function _renderRow({ attrs, vars = '', title = '', open = '', part, ap = 0, miss = false }) {
  const style = vars ? ` style="${vars}"` : '';
  const hint = title ? ` title="${_esc(title)}"` : '';
  return `<li class="spaceholder-action-journal__hit${miss ? ' spaceholder-action-journal__hit--miss' : ''}"${open}${attrs ? ` ${attrs}` : ''}${style}${hint}>
          <span class="spaceholder-action-journal__hit-block">
            <span class="spaceholder-action-journal__hit-fill spaceholder-action-journal__hit-fill--aim" aria-hidden="true"></span>
            <span class="spaceholder-action-journal__hit-fill spaceholder-action-journal__hit-fill--result" aria-hidden="true"></span>
            <span class="spaceholder-action-journal__hit-part">${_esc(part)}</span>
          </span>
          <span class="spaceholder-action-journal__hit-ap">${ap > 0 ? _esc(ap) : ''}</span>
        </li>`;
}

/** One hit: the body part it landed in, painted with what the hit was. */
function _renderHit({ impact, shot, ap }) {
  const look = hitLook(impact);
  const attrs = [
    look.zone ? `data-zone="${look.zone}"` : '',
    look.aim ? `data-aim="${look.aim}"` : '',
    look.result ? `data-result="${_esc(look.result)}"` : '',
  ].filter(Boolean).join(' ');
  const vars = [
    look.aim === 'ramp' ? `--aim-t:${_ramp(look.aimT)}` : '',
    look.result === 'wound' ? `--result-t:${_ramp(look.resultT)}` : '',
  ].filter(Boolean).join(';');
  return _renderRow({
    attrs,
    vars,
    title: _hitTitle(look, impact),
    open: _openAttrs(shot),
    part: String(impact.partName ?? '').trim() || '—',
    ap,
  });
}

/** A shot that hit nothing: framed by its zone, no halves. */
function _renderMiss({ shot, ap }) {
  const zone = hitLook({ zone: shot.luck?.zone }).zone;
  const word = _F(`${I18N}.MissShot`, { n: String(shot.n) }, `#${shot.n}`);
  const title = [zone ? _L(`${I18N}.Hit.Zone.${zone}`, zone) : '', _L(`${I18N}.Missed`, 'Missed')].filter(Boolean).join(' · ');
  return _renderRow({ attrs: zone ? `data-zone="${zone}"` : '', title, open: _openAttrs(shot), part: word, ap, miss: true });
}

/**
 * A list of rows: the first ones open, the rest behind a button when the list is long.
 * @param {string[]} rows
 * @param {string} panelId id of the panel of the rest
 */
function _renderRowList(rows, panelId) {
  const shown = rows.slice(0, MAX_HITS_SHOWN).join('');
  const rest = rows.slice(MAX_HITS_SHOWN);
  if (!rest.length) return `<ul class="spaceholder-action-journal__hits">${shown}</ul>`;
  const label = _L(`${I18N}.ShowMoreHits`, 'Show the rest of the hits');
  return `<ul class="spaceholder-action-journal__hits">${shown}</ul>
        <ul class="spaceholder-action-journal__hits spaceholder-action-journal__attack-panel" id="${panelId}" data-collapsed="1">${rest.join('')}</ul>
        <button type="button" class="spaceholder-action-journal__more" data-action="sh-journal-toggle-panel" data-target="${panelId}" aria-expanded="false" title="${_esc(label)}">${_esc(_F(`${I18N}.MoreHits`, { count: String(rest.length) }, `+${rest.length}`))}</button>`;
}

/**
 * The attack's AP, spread over its rows: a shot's AP stands once, in the first row that shows a hit of it.
 * A row waiting behind the "more" button counts last, so the AP of a shot is on screen whenever a hit of
 * it is.
 * @param {Array<Array<{ shot: object|undefined }>>} lists the rows of every target, in the order they are drawn
 * @returns {Map<object, number>} the row (an element of `lists`) → AP written in it
 */
function _spreadAp(lists) {
  const written = new Set();
  const ap = new Map();
  const place = (row) => {
    if (!row.shot || written.has(row.shot)) return;
    written.add(row.shot);
    ap.set(row, Math.max(0, Number(row.shot.apCost) || 0));
  };
  for (const list of lists) list.slice(0, MAX_HITS_SHOWN).forEach(place);
  for (const list of lists) list.slice(MAX_HITS_SHOWN).forEach(place);
  return ap;
}

function _renderTargets(log, idBase) {
  const shotsByN = new Map((log.shots ?? []).map((shot) => [shot.n, shot]));
  const summary = summarizeTargets(log);
  const lists = summary.map((target) => target.entries.map(({ shot: n, impact }) => ({ impact, shot: shotsByN.get(n) })));
  const ap = _spreadAp(lists);

  const targets = summary.map((target, index) => {
    const rows = lists[index].map((row) => _renderHit({ ...row, ap: ap.get(row) ?? 0 }));
    return `<li class="spaceholder-action-journal__attack-target">
        <div class="spaceholder-action-journal__attack-target-head">
          <span class="spaceholder-action-journal__attack-target-name">${_esc(target.name || '?')}</span>
          <span class="spaceholder-action-journal__attack-target-hits">×${target.hits}</span>
        </div>
        ${_renderRowList(rows, `${idBase}-more-${index}`)}
      </li>`;
  });

  const misses = (log.shots ?? [])
    .filter((shot) => !(shot.impacts ?? []).some(isHitImpact))
    .map((shot) => _renderMiss({ shot, ap: Math.max(0, Number(shot.apCost) || 0) }));
  if (misses.length) {
    targets.push(`<li class="spaceholder-action-journal__attack-target spaceholder-action-journal__attack-target--missed">
        ${_renderRowList(misses, `${idBase}-more-missed`)}
      </li>`);
  }

  if (!targets.length) {
    return `<div class="spaceholder-action-journal__attack-nohits">${_esc(_L(`${I18N}.NoHits`, 'No hits'))}</div>`;
  }
  return `<ul class="spaceholder-action-journal__attack-targets">${targets.join('')}</ul>`;
}

/**
 * The journal row of an attack.
 * @param {object} line journal line: `{ id, kind: 'attack', label, attack: AttackLog, ... }`
 * @param {object} ctx
 * @param {boolean} [ctx.nested]
 * @param {{ rowClass: string, gutter: string, who: string }} [ctx.reaction] marks of an attack made as a reaction
 * @param {(ap: number) => string} ctx.renderApChip
 * @returns {string} an `<li>`
 */
export function renderAttackRowHtml(line, ctx) {
  const log = line.attack ?? {};
  const idBase = `sh-attack-${_safeId(line.id || log.id)}`;
  const { ap } = attackApTotals(log);
  const totals = attackTotals(log);
  const modeLabel = [log.lineName, log.modeName].filter(Boolean).join(' / ');
  const meta = [
    modeLabel,
    _F(`${I18N}.Summary`, { shots: String(totals.shots), hits: String(totals.hits) }, `${totals.shots} / ${totals.hits}`),
  ].filter(Boolean).join(' · ');
  const nestedClass = ctx.nested ? ' spaceholder-action-journal__row--nested' : '';
  const { rowClass = '', gutter = '', who = '' } = ctx.reaction ?? {};

  return `<li class="spaceholder-action-journal__row spaceholder-action-journal__row--attack${rowClass}${nestedClass}" data-line-id="${_esc(line.id || '')}" data-event-id="${_esc(line.combatEventId || '')}">
      ${gutter}
      <span class="spaceholder-action-journal__main">
        <span class="spaceholder-action-journal__kind"><i class="fa-solid fa-crosshairs" aria-hidden="true"></i></span>
        <span class="spaceholder-action-journal__text">${who}${_esc(line.label || '')}</span>
      </span>
      ${ctx.renderApChip(ap)}
      <div class="spaceholder-action-journal__attack-body">
        <div class="spaceholder-action-journal__attack-meta">${_esc(meta)}</div>
        ${_renderTargets(log, idBase)}
      </div>
    </li>`;
}
