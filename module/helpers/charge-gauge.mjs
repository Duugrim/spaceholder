/**
 * Gauges of charges: how the charge of a weapon or a magazine is drawn, the same in the inventory of the sheet and in
 * the quick HUD (pure, no Foundry globals). Drawn by `templates/partials/sh-charge-gauge.hbs`, painted by
 * `_charge-gauge.scss`. Test: `charge-gauge.test.mjs`.
 *
 * The look is set by hand on the item (`system.gauge`: `style` and `color`, both may be empty).
 */

/** Ticks in one lane: more of them would be too thin to see. */
const LANE_SLOTS = 34;

/** Lanes a gauge may have; when the charge is larger, a tick is worth several units. */
const MAX_LANES = 4;

/** The whole charge is one bar. */
function solidLanes(current, max) {
  return [{ slots: 1, share: 1, percent: current / max }];
}

/** A tick for every unit; a large magazine takes several lanes of an equal pitch. */
function segmentLanes(current, max) {
  const unit = Math.max(1, max / (LANE_SLOTS * MAX_LANES));
  const slots = Math.ceil(max / unit);
  const filled = Math.ceil(current / unit);
  const count = Math.ceil(slots / LANE_SLOTS);
  const perLane = Math.ceil(slots / count);
  return Array.from({ length: count }, (_, index) => {
    const own = Math.min(perLane, slots - index * perLane);
    const lit = Math.min(own, Math.max(0, filled - index * perLane));
    return { slots: own, share: own / perLane, percent: lit / own };
  });
}

/**
 * The styles: a new one is an entry here (its id is also the class `spaceholder-gauge--<id>`).
 * `lanes(current, max)` cuts the charge into bars: `slots` marks in the bar, `share` of the full length, `percent` filled.
 */
export const GAUGE_STYLES = Object.freeze({
  solid: Object.freeze({ label: 'SPACEHOLDER.Gauge.Styles.solid', lanes: solidLanes }),
  segments: Object.freeze({ label: 'SPACEHOLDER.Gauge.Styles.segments', lanes: segmentLanes }),
});

export const DEFAULT_GAUGE_STYLE = 'solid';

const COLOR_RE = /^#[0-9a-f]{6}$/i;
const round = (value) => Math.round(value * 1000) / 1000;

/**
 * The look of a gauge out of the settings of the items it belongs to: the first that has a style (a colour) wins, so
 * the weapon goes before its magazine.
 * @param {...({ system?: { gauge?: { style?: string, color?: string } } }|null|undefined)} items
 * @returns {{ style: string, color: string }} `color` is empty for the ordinary one
 */
export function gaugeLookOf(...items) {
  const looks = items.map((item) => item?.system?.gauge ?? {});
  return {
    style: looks.map(({ style }) => style).find((style) => Object.hasOwn(GAUGE_STYLES, style ?? '')) ?? DEFAULT_GAUGE_STYLE,
    color: looks.map(({ color }) => color).find((color) => COLOR_RE.test(color ?? '')) ?? '',
  };
}

/**
 * @param {{ current: number, max: number, look?: { style: string, color: string } }} args
 * @returns {{ style: string, color: string, pitch: number, lanes: Array<{ slots: number, share: number, percent: number }> }|null}
 *   `pitch` the marks of the longest lane; `null` when there is nothing to fill
 */
export function buildGauge({ current, max, look = gaugeLookOf() }) {
  const top = Math.max(0, Number(max) || 0);
  if (!top) return null;
  const now = Math.min(top, Math.max(0, Number(current) || 0));
  const lanes = GAUGE_STYLES[look.style].lanes(now, top)
    .map(({ slots, share, percent }) => ({ slots, share: round(share), percent: round(percent) }));
  return { ...look, pitch: Math.max(...lanes.map(({ slots }) => slots)), lanes };
}
