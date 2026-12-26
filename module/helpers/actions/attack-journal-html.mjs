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
 * On the right of a row stand the confidence of the shot and the resistance of the target with the sign that decided
 * («3 > 2»), under the part what the resistance is made of and the cover in the way. A token the shot touched and did
 * not hit has a row too: the same numbers say why.
 *
 * A change of the mode of fire in the middle of the attack has a thin row between the shots before it and after it.
 *
 * Only a long list is cut: the rest of the rows of more than `MAX_HITS_SHOWN` wait behind a button that opens
 * them in the DOM (`sh-journal-toggle-panel`, see the journal's click handler); nothing is written to the message.
 */

import {
  attackApTotals,
  attackSegments,
  attackTotals,
  checkSign,
  formatNumber,
  isHitImpact,
  missedTargets,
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

/** «Confidence 3, resistance 2: a hit». */
function _checkTitle(check) {
  const outcome = check.byCover ? 'ByCover' : { '>': 'Hit', '=': 'Hard', '<': 'Miss' }[checkSign(check)];
  return _F(`${I18N}.Check.${outcome}`, { confidence: formatNumber(check.confidence), resistance: formatNumber(check.resistance) });
}

/** The numbers on the right of a row, empty when the shot was not judged. */
function _renderCheck(check) {
  if (!check) return '';
  return `<span class="spaceholder-action-journal__hit-check"><i class="fa-solid fa-crosshairs" aria-hidden="true"></i>${_esc(formatNumber(check.confidence))} ${_esc(checkSign(check))} <i class="fa-solid fa-shield-halved" aria-hidden="true"></i>${_esc(formatNumber(check.resistance))}</span>`;
}

const _coverName = (name) => name || _L('SPACEHOLDER.Cover.PlacedName', 'cover');

/** The second line of a hit: a hard one says so, what the resistance is made of, what the cover did. */
function _hitNote({ check, hard, cover }) {
  return [
    hard ? _L(`${I18N}.Check.HardNote`, 'only just') : '',
    check?.why ?? '',
    cover !== undefined ? _F(`${I18N}.Check.Through`, { cover: _coverName(cover) }) : '',
  ].filter(Boolean).join(' · ');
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
  if (impact.check) bits.push(_checkTitle(impact.check));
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
function _renderRow({ attrs, vars = '', title = '', open = '', part, note = '', check = null, ap = 0, kind = '' }) {
  const style = vars ? ` style="${vars}"` : '';
  const hint = title ? ` title="${_esc(title)}"` : '';
  return `<li class="spaceholder-action-journal__hit${kind ? ` spaceholder-action-journal__hit--${kind}` : ''}"${open}${attrs ? ` ${attrs}` : ''}${style}${hint}>
          <span class="spaceholder-action-journal__hit-block">
            <span class="spaceholder-action-journal__hit-fill spaceholder-action-journal__hit-fill--aim" aria-hidden="true"></span>
            <span class="spaceholder-action-journal__hit-fill spaceholder-action-journal__hit-fill--result" aria-hidden="true"></span>
            <span class="spaceholder-action-journal__hit-part">${_esc(part)}</span>
            ${_renderCheck(check)}
            ${note ? `<span class="spaceholder-action-journal__hit-note">${_esc(note)}</span>` : ''}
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
    note: _hitNote(impact),
    check: impact.check,
    ap,
  });
}

/**
 * The rows of what a shot did not hit, framed by its zone, no halves: one for each token it touched, or one for the
 * shot itself when it touched nobody.
 * @param {object} shot ShotEntry
 * @returns {string[]} none for a shot that hit somebody and flew past nobody
 */
function _renderMisses(shot) {
  const zone = hitLook({ zone: shot.luck?.zone }).zone;
  const zoneName = zone ? _L(`${I18N}.Hit.Zone.${zone}`, zone) : '';
  const hasHits = (shot.impacts ?? []).some(isHitImpact);
  const targets = missedTargets(shot);
  const common = { attrs: zone ? `data-zone="${zone}"` : '', open: _openAttrs(shot), kind: 'miss' };
  const ap = hasHits ? 0 : Math.max(0, Number(shot.apCost) || 0);
  if (!targets.length) {
    if (hasHits) return [];
    const title = [zoneName, _L(`${I18N}.Missed`, 'Missed')].filter(Boolean).join(' · ');
    return [_renderRow({ ...common, title, part: _F(`${I18N}.MissShot`, { n: String(shot.n) }, `#${shot.n}`), ap })];
  }
  return targets.map(({ name, cover, check }, index) => _renderRow({
    ...common,
    title: [zoneName, check && _checkTitle(check)].filter(Boolean).join(' · '),
    part: _F(`${I18N}.MissTarget`, { name }, name),
    note: [check?.why, cover !== undefined && _F(`${I18N}.Check.Stuck`, { cover: _coverName(cover) })].filter(Boolean).join(' · '),
    check,
    ap: index ? 0 : ap,
  }));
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

/** The row of a change of the mode of fire. */
function _renderModeSwitch({ lineName, modeName, apCost }) {
  const mode = [lineName, modeName].filter(Boolean).join(' / ');
  const row = _renderRow({ attrs: '', part: _F(`${I18N}.ModeSwitch`, { mode }, mode), ap: apCost, kind: 'switch' });
  return `<li class="spaceholder-action-journal__attack-target"><ul class="spaceholder-action-journal__hits">${row}</ul></li>`;
}

/** The targets and the misses of the shots between two changes of the mode. */
function _renderSegment(log, idBase) {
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

  const misses = (log.shots ?? []).flatMap(_renderMisses);
  if (misses.length) {
    targets.push(`<li class="spaceholder-action-journal__attack-target spaceholder-action-journal__attack-target--missed">
        ${_renderRowList(misses, `${idBase}-more-missed`)}
      </li>`);
  }

  return targets.join('');
}

function _renderTargets(log, idBase) {
  const rows = attackSegments(log).map(({ modeSwitch, shots }, index) => (
    (modeSwitch ? _renderModeSwitch(modeSwitch) : '') + _renderSegment({ shots }, index ? `${idBase}-${index}` : idBase)
  )).join('');
  if (!rows) {
    return `<div class="spaceholder-action-journal__attack-nohits">${_esc(_L(`${I18N}.NoHits`, 'No hits'))}</div>`;
  }
  return `<ul class="spaceholder-action-journal__attack-targets">${rows}</ul>`;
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
