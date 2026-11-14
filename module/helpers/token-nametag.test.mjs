/**
 * Smoke tests for the token name tag. Plain Node, no Foundry globals needed:
 *   node module/helpers/token-nametag.test.mjs
 *
 * Each case prints a single PASS/FAIL line. Process exits with code 1 if any assertion fails.
 */

import { readFileSync } from 'node:fs';
import { STRIP_TILE_PX } from './token-effect-strip.mjs';
import {
  NAMETAG,
  NAMETAG_COLORS,
  NAMETAG_SCALE,
  NAMETAG_SCALE_SETTING,
  ellipsize,
  nameTagLayout,
  nameTagMaxWidth,
  nameTagScale,
  nameTagTone,
  nameTagTop,
  nameTagUnit,
} from './token-nametag.mjs';

let failed = 0;

function assert(label, cond, detail) {
  if (cond) {
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
}

/** Every character 7 px wide, the ellipsis too. */
const measure = (text) => text.length * 7;

// ---------------------------------------------------------------------------------------------
// Width limit
// ---------------------------------------------------------------------------------------------

assert('limit: 1.8 of a token on screen', nameTagMaxWidth(150) === 270);
assert('limit: never below the minimum, so a far-away token still holds a name', nameTagMaxWidth(20) === NAMETAG.MIN_MAX_WIDTH);
assert('limit: never above the maximum, so a close-up does not stretch the tag over the screen', nameTagMaxWidth(900) === NAMETAG.MAX_MAX_WIDTH);

// ---------------------------------------------------------------------------------------------
// Screen size
// ---------------------------------------------------------------------------------------------

assert('unit: at zoom 1 a screen pixel is a canvas pixel', nameTagUnit({ zoom: 1 }) === 1);
assert('unit: zoomed in, a screen pixel is less of the map', nameTagUnit({ zoom: 2 }) === 0.5);
assert('unit: zoomed out, a screen pixel is more of the map', nameTagUnit({ zoom: 0.25 }) === 4);
assert('unit: the tag always measures the same on screen', [0.1, 0.5, 1, 3].every((zoom) => Math.abs(nameTagUnit({ zoom }) * zoom - 1) < 1e-12));
assert('unit: the interface scale setting is respected', nameTagUnit({ zoom: 2, interfaceScale: 1.5 }) === 0.75);
assert('unit: the size setting scales the tag', nameTagUnit({ zoom: 1, tagScale: 1.5 }) === 1.5
  && nameTagUnit({ zoom: 2, interfaceScale: 1.5, tagScale: 2 }) === 1.5);
assert('unit: a broken size setting counts as 1', nameTagUnit({ zoom: 1, tagScale: 0 }) === 1 && nameTagUnit({ zoom: 1, tagScale: Number.NaN }) === 1);
assert('unit: a broken zoom or scale falls back to 1', nameTagUnit({ zoom: 0 }) === 1 && nameTagUnit({ zoom: Number.NaN }) === 1
  && nameTagUnit({ zoom: 1, interfaceScale: 0 }) === 1 && nameTagUnit({ zoom: undefined }) === 1);

// ---------------------------------------------------------------------------------------------
// The size setting
// ---------------------------------------------------------------------------------------------

assert('setting: the default is 100%, which is the look of NAMETAG as it is', NAMETAG_SCALE.DEFAULT === 100 && nameTagScale(NAMETAG_SCALE.DEFAULT) === 1);
assert('setting: percent to factor', nameTagScale(150) === 1.5 && nameTagScale(70) === 0.7 && nameTagScale(200) === 2);
assert('setting: out of range is held to the limits', nameTagScale(10) === NAMETAG_SCALE.MIN / 100 && nameTagScale(900) === NAMETAG_SCALE.MAX / 100);
assert('setting: a missing or broken value is the default', nameTagScale(undefined) === 1 && nameTagScale('x') === 1 && nameTagScale(null) === 1
  && nameTagScale(0) === 1 && nameTagScale(-50) === 1);
assert('setting: the limits bracket the default and the step divides the range',
  NAMETAG_SCALE.MIN < NAMETAG_SCALE.DEFAULT && NAMETAG_SCALE.DEFAULT < NAMETAG_SCALE.MAX
  && (NAMETAG_SCALE.MAX - NAMETAG_SCALE.MIN) % NAMETAG_SCALE.STEP === 0 && (NAMETAG_SCALE.DEFAULT - NAMETAG_SCALE.MIN) % NAMETAG_SCALE.STEP === 0);
assert('setting: the standard look is bigger than before (15 px text, was 13)', NAMETAG.FONT_SIZE === 15 && NAMETAG.HEIGHT === 21);

for (const code of ['en', 'ru']) {
  const lang = JSON.parse(readFileSync(new URL(`../../lang/${code}.json`, import.meta.url), 'utf8'));
  const entry = lang.SPACEHOLDER?.Settings?.NameTagScale;
  assert(`${code}: the setting has a name and a hint`, typeof entry?.Name === 'string' && entry.Name.length > 0
    && typeof entry?.Hint === 'string' && entry.Hint.length > 0, entry);
}
assert('setting: key', NAMETAG_SCALE_SETTING === 'nameTagScale');

// ---------------------------------------------------------------------------------------------
// Place
// ---------------------------------------------------------------------------------------------

const TAG_REACH = NAMETAG.GAP + NAMETAG.HEIGHT;
assert('top: above the frame, a gap between', nameTagTop({ clearance: 20, unit: 1 }) === -20 - TAG_REACH);
assert('top: the gap is screen pixels, so it grows with the map pixel when zoomed out',
  nameTagTop({ clearance: 20, unit: 4 }) === -20 - (TAG_REACH * 4));
assert('top: above the strip when the strip reaches higher than the frame', nameTagTop({ clearance: 20, stripTop: -45, unit: 1 }) === -45 - TAG_REACH);
assert('top: above the frame when the strip stays within its reach', nameTagTop({ clearance: 20, stripTop: -10, unit: 1 }) === -20 - TAG_REACH);
assert('top: no strip is no strip', nameTagTop({ clearance: 20, stripTop: null, unit: 1 }) === nameTagTop({ clearance: 20, unit: 1 }));

// ---------------------------------------------------------------------------------------------
// Ellipsis
// ---------------------------------------------------------------------------------------------

assert('ellipsis: a name that fits stays as it is', ellipsize('Сержант Вайс', 200, measure) === 'Сержант Вайс');
assert('ellipsis: exactly the limit still fits', ellipsize('abcdefghij', 70, measure) === 'abcdefghij');
assert('ellipsis: a long name is cut and ends with the ellipsis', (() => {
  const cut = ellipsize('Командор третьего ударного флота', 100, measure);
  return cut.endsWith('…') && measure(cut) <= 100 && cut.length > 1;
})());
assert('ellipsis: the cut keeps as much as fits', (() => {
  const cut = ellipsize('abcdefghijklmnopqrstuvwxyz', 70, measure);
  return cut === 'abcdefghi…'; // 9 letters + ellipsis = 70
})());
assert('ellipsis: no hanging space before the ellipsis', ellipsize('abc defghijklmnop', 35, measure) === 'abc…');
assert('ellipsis: when nothing fits it is just the ellipsis', ellipsize('abcdef', 3, measure) === '…');
assert('ellipsis: empty and missing names', ellipsize('', 50, measure) === '' && ellipsize(undefined, 50, measure) === '');

// ---------------------------------------------------------------------------------------------
// Tone
// ---------------------------------------------------------------------------------------------

assert('tone: a living token with a faction: light text, faction bar', (() => {
  const t = nameTagTone({ factionColor: 0x3fb68b });
  return t.text === NAMETAG_COLORS.TEXT && t.accent === 0x3fb68b;
})());
assert('tone: no faction, no bar', nameTagTone({}).accent === null && nameTagTone().accent === null);
assert('tone: a defeated token is dimmed, its bar too', (() => {
  const t = nameTagTone({ dead: true, factionColor: 0x3fb68b });
  return t.text === NAMETAG_COLORS.TEXT_DEAD && t.accent === NAMETAG_COLORS.ACCENT_DEAD;
})());
assert('tone: defeated without faction: still no bar', nameTagTone({ dead: true }).accent === null);

// ---------------------------------------------------------------------------------------------
// Plate
// ---------------------------------------------------------------------------------------------

const plain = nameTagLayout({ textWidth: 60 });
const barred = nameTagLayout({ textWidth: 60, accent: true });
assert('plate: text plus padding on both sides', plain.width === 60 + (2 * NAMETAG.PAD_X));
assert('plate: the faction bar adds its width', barred.width === plain.width + NAMETAG.ACCENT_WIDTH && barred.accentWidth === NAMETAG.ACCENT_WIDTH);
assert('plate: no bar, no width for it', plain.accentWidth === 0);
assert('plate: centred on x = 0, the middle of the token', plain.left === -plain.width / 2 && barred.left === -barred.width / 2);
assert('plate: a wide name hangs over both sides equally', (() => {
  const wide = nameTagLayout({ textWidth: 160 });
  return wide.left < 0 && Math.abs(wide.left + (wide.width / 2)) < 1e-9;
})());
assert('plate: the text sits right of the bar, centred in the rest', barred.textCenter === NAMETAG.ACCENT_WIDTH + NAMETAG.PAD_X + 30
  && plain.textCenter === NAMETAG.PAD_X + 30);
assert('plate: height and corner radius', plain.height === NAMETAG.HEIGHT && plain.radius === NAMETAG.RADIUS);
assert('plate is about as tall as the cells of the strip it hangs under', Math.abs(NAMETAG.HEIGHT - STRIP_TILE_PX) <= 2);
assert('font: the HUD font first, a generic family last', NAMETAG.FONT_FAMILY[0] === 'IBM Plex Sans' && NAMETAG.FONT_FAMILY.at(-1) === 'sans-serif');

if (failed) {
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nall passed');
