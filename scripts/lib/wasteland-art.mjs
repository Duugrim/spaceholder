/**
 * Open ground for maps outside the settlement: red regolith, stones and boulders, thrown-up banks, gouges, tyre tracks.
 * Works on top of `createArt`: positions are in metres of the art's own map, every painter returns SVG strings.
 * The light comes from the upper left, as everywhere in the kit.
 */
import { M, blobPath, circle, g, linePath, makeRng, mix, path, polyPath, rect } from './map-art.mjs';

const round = (n) => Math.round(n * 100) / 100;

const STONE = ['#5b3a2a', '#6d4733', '#4b3027', '#7b5540', '#57402f'];
const ROCK = ['#5f4334', '#6b4c3a', '#54392c', '#74553f'];
const ROUND_STROKE = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };

const blur = (id, sd) => `<filter id="${id}" filterUnits="objectBoundingBox" x="-120%" y="-120%" width="340%" height="340%"><feGaussianBlur stdDeviation="${sd}"/></filter>`;

/** Regolith: broad stains, paler dust, mottling and grit, laid over whatever the group holds. */
function regolithFilter(W, H) {
  return `<filter id="regolith" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.0021 0.0029" numOctaves="5" seed="71" result="n1"/>
    <feColorMatrix in="n1" type="matrix" values="0 0 0 0 0.3  0 0 0 0 0.15  0 0 0 0 0.09  1.5 0 0 0 -0.72" result="stain"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.0034 0.0026" numOctaves="5" seed="72" result="n2"/>
    <feColorMatrix in="n2" type="matrix" values="0 0 0 0 0.8  0 0 0 0 0.52  0 0 0 0 0.34  0 1.6 0 0 -0.78" result="pale"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.021 0.027" numOctaves="4" seed="73" result="n3"/>
    <feColorMatrix in="n3" type="matrix" values="0 0 0 0 0.24  0 0 0 0 0.12  0 0 0 0 0.07  1.9 0 0 0 -0.9" result="mottle"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.3" numOctaves="3" seed="74" result="n4"/>
    <feColorMatrix in="n4" type="matrix" values="0 0 0 0 0.16  0 0 0 0 0.08  0 0 0 0 0.05  0 0 2 0 -0.92" result="grit"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.62" numOctaves="2" seed="75" result="n5"/>
    <feColorMatrix in="n5" type="matrix" values="0 0 0 0 0.86  0 0 0 0 0.62  0 0 0 0 0.44  0 1.6 0 0 -0.86" result="sand"/>
    <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="stain"/><feMergeNode in="pale"/><feMergeNode in="mottle"/><feMergeNode in="grit"/><feMergeNode in="sand"/></feMerge></filter>`;
}

/** Bare rock under the ground: dark, with long cracks. */
function basaltFilter(W, H) {
  return `<filter id="basalt" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.006 0.009" numOctaves="5" seed="81" result="n1"/>
    <feColorMatrix in="n1" type="matrix" values="0 0 0 0 0.03  0 0 0 0 0.025  0 0 0 0 0.03  1.2 0 0 0 -0.5" result="deep"/>
    <feTurbulence type="turbulence" baseFrequency="0.03 0.05" numOctaves="3" seed="82" result="n2"/>
    <feColorMatrix in="n2" type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.36  0 0 0 0 0.34  1.1 0 0 0 -0.34" result="vein"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.4" numOctaves="2" seed="83" result="n3"/>
    <feColorMatrix in="n3" type="matrix" values="0 0 0 0 0.02  0 0 0 0 0.02  0 0 0 0 0.02  0 0 1.8 0 -0.8" result="grit"/>
    <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="vein"/><feMergeNode in="deep"/><feMergeNode in="grit"/></feMerge></filter>`;
}

/** Breaks straight lines of lifted ground: banks and gouges wander a little. */
function raggedFilter(W, H) {
  return `<filter id="ragged" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.0034" numOctaves="4" seed="77" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="150" xChannelSelector="R" yChannelSelector="G"/></filter>`;
}

/** A polyline through the same points, rounded (Catmull-Rom), metres. */
export function smoothLine(pts, steps = 10) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const at = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([at(p0[0], p1[0], p2[0], p3[0]), at(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * @param {object} art  the kit from `createArt`
 * @param {object} [options]
 * @param {number} [options.seed]
 */
export function createWasteland(art, { seed = 1 } = {}) {
  const rng = makeRng(seed);
  art.defs.push(regolithFilter(art.W, art.H), basaltFilter(art.W, art.H), raggedFilter(art.W, art.H), blur('w12', 12), blur('w24', 24), blur('w48', 48), blur('w90', 90));

  /** The ground itself, opaque, across the whole map. Lay what is pressed into it inside `inner`. */
  const regolith = (inner = '', tone = '#8c5636') => g(rect(0, 0, art.W, art.H, { fill: tone }) + inner, { filter: 'url(#regolith)' });

  /** A faceted polygon round a point, px. */
  function outline(x, y, r, { points = 7, squash = 1, rot = rng.range(0, 6.28), wobble = 0.3 } = {}) {
    const pts = [];
    for (let i = 0; i < points; i++) {
      const a = (i / points) * Math.PI * 2 + rng.jitter(0.25);
      const rad = r * (1 + rng.jitter(wobble));
      const [lx, ly] = [Math.cos(a) * rad, Math.sin(a) * rad * squash];
      pts.push([x + lx * Math.cos(rot) - ly * Math.sin(rot), y + lx * Math.sin(rot) + ly * Math.cos(rot)]);
    }
    return pts;
  }
  const dOf = (pts) => `M${pts.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}Z`;

  /**
   * Scattered stones. `keep([x, y])` in metres says where they may lie. One path for the shadows, a few for the stones.
   * @returns {{ shadow: string, body: string }}
   */
  function stones(count, keep, { min = 5, max = 16, area = [0, 0, art.W / M, art.H / M], tones = STONE } = {}) {
    const shadows = [];
    const bodies = new Map(tones.map((t) => [t, []]));
    const lights = [];
    for (let tries = 0, made = 0; made < count && tries < count * 20; tries++) {
      const p = [rng.range(area[0], area[2]), rng.range(area[1], area[3])];
      if (!keep(p)) continue;
      made++;
      const r = min + (max - min) * rng.next() ** 2.4;
      const pts = outline(p[0] * M, p[1] * M, r, { points: 5 + Math.floor(rng.next() * 3), squash: rng.range(0.6, 1) });
      shadows.push(dOf(pts.map(([x, y]) => [x + r * 0.45, y + r * 0.6])));
      bodies.get(rng.pick(tones)).push(dOf(pts));
      lights.push(dOf(pts.map(([x, y]) => [p[0] * M + (x - p[0] * M) * 0.5 - r * 0.2, p[1] * M + (y - p[1] * M) * 0.5 - r * 0.24])));
    }
    return {
      shadow: path(shadows.join(''), { fill: '#120b08', opacity: 0.6 }),
      body: [...bodies].map(([tone, ds]) => path(ds.join(''), { fill: tone, stroke: '#1d120d', 'stroke-width': 1.4 })).join('')
        + path(lights.join(''), { fill: '#b98a68', opacity: 0.32 }),
    };
  }

  /**
   * A boulder or rock outcrop in px: facets lit from the upper left, a long shadow.
   * @returns {{ shadow: string, body: string }}
   */
  function boulder(x, y, r, { squash = 0.8, rot, tones = ROCK } = {}) {
    const rim = outline(x, y, r, { points: 9, squash, rot, wobble: 0.22 });
    const peak = [x - r * 0.16 + rng.jitter(r * 0.12), y - r * 0.2 + rng.jitter(r * 0.12)];
    const tone = rng.pick(tones);
    let body = path(dOf(rim), { fill: tone, stroke: '#150d09', 'stroke-width': 2.6 });
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % rim.length];
      const [nx, ny] = [(a[0] + b[0]) / 2 - peak[0], (a[1] + b[1]) / 2 - peak[1]];
      const lit = -(nx * 0.6 + ny * 0.8) / (Math.hypot(nx, ny) || 1);
      body += path(dOf([peak, a, b]), { fill: lit > 0 ? mix(tone, '#d3a585', lit * 0.5) : mix(tone, '#120b08', -lit * 0.45), stroke: '#1b110c', 'stroke-width': 0.8, 'stroke-opacity': 0.5 });
    });
    const reach = r * 0.9;
    const cast = rim.map(([px, py]) => [px + reach * 0.62, py + reach * 0.82]);
    return { shadow: path(dOf(cast), { fill: '#100a07', opacity: 0.55, filter: 'url(#b4)' }) + path(dOf(rim.map(([px, py]) => [px + reach * 0.3, py + reach * 0.4])), { fill: '#100a07', opacity: 0.55, filter: 'url(#b4)' }), body, rim };
  }

  /** Ground lifted along a line, metres: a pale face to the light, a dark one away from it. */
  function bank(pts, width, { lift = '#d0a67e', fall = '#62392a', strength = 0.5 } = {}) {
    const w = width * M;
    const d = linePath(pts);
    const stroke = (color, sw, shift, o) => path(d, { ...ROUND_STROKE, stroke: color, 'stroke-width': sw, transform: `translate(${round(shift * 0.6)} ${round(shift * 0.8)})`, ...o });
    const soft = w > 2000 ? 'url(#w90)' : 'url(#w24)';
    return stroke('#a06a44', w, 0, { opacity: 0.55, filter: soft })
      + stroke(lift, w * 0.5, -w * 0.28, { opacity: strength, filter: soft })
      + stroke(fall, w * 0.5, w * 0.3, { opacity: strength * 1.25, filter: soft });
  }

  /** A sunken shape, metres: dark floor, shade under the wall towards the light, lit wall opposite. */
  function trench(pts, { floor = '#5f3a26', shadeWidth = 180, opacity = 0.9, lit = '#caa07a' } = {}) {
    const d = polyPath(pts);
    const id = art.uid('trench');
    art.defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`);
    const edge = (color, sw, dx, dy, o) => path(d, { fill: 'none', stroke: color, 'stroke-width': sw, 'stroke-linejoin': 'round', transform: `translate(${dx} ${dy})`, ...o });
    return g(path(d, { fill: floor, opacity })
      + edge('#120a06', shadeWidth, shadeWidth * 0.3, shadeWidth * 0.4, { opacity: 0.72, filter: 'url(#w48)' })
      + edge(lit, shadeWidth * 0.5, -shadeWidth * 0.15, -shadeWidth * 0.2, { opacity: 0.34, filter: 'url(#w24)' }), { 'clip-path': `url(#${id})` });
  }

  /** Long scratches beside a line, metres: something heavy went this way. */
  function gouges(pts, width, count, { color = '#23140c', edge = '#c49a78', w = [6, 18], opacity = 0.7 } = {}) {
    const [a, b] = [pts[0], pts[pts.length - 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    let out = '';
    for (let i = 0; i < count; i++) {
      const off = rng.jitter(width / 2);
      const from = rng.range(0, 0.7);
      const to = Math.min(1, from + rng.range(0.12, 0.5));
      const seg = sampleLine(pts, from, to, 6).map(([x, y]) => [x + nx * (off + rng.jitter(0.1)), y + ny * (off + rng.jitter(0.1))]);
      const sw = rng.range(...w);
      const d = linePath(seg);
      out += path(d, { ...ROUND_STROKE, stroke: edge, 'stroke-width': sw * 0.6, opacity: opacity * 0.4, transform: `translate(${round(sw * 0.3)} ${round(sw * 0.4)})` })
        + path(d, { ...ROUND_STROKE, stroke: color, 'stroke-width': sw, opacity });
    }
    return out;
  }

  /** The part of a polyline between two fractions of its length, `steps` points. */
  function sampleLine(pts, from, to, steps) {
    const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    const total = lens.reduce((s, l) => s + l, 0);
    const at = (t) => {
      let left = t * total;
      for (let i = 0; i < lens.length; i++) {
        if (left <= lens[i] || i === lens.length - 1) {
          const k = lens[i] ? left / lens[i] : 0;
          return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
        }
        left -= lens[i];
      }
      return pts[pts.length - 1];
    };
    return Array.from({ length: steps + 1 }, (_, i) => at(from + ((to - from) * i) / steps));
  }

  /** Two wheel tracks along a line, metres. */
  function tyreTracks(pts, { gauge = 1.7, w = 26, opacity = 0.42 } = {}) {
    const offset = (side) => pts.map((p, i) => {
      const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [p[0] - ((b[1] - a[1]) / len) * side * gauge / 2, p[1] + ((b[0] - a[0]) / len) * side * gauge / 2];
    });
    return [-1, 1].map((side) => {
      const d = linePath(offset(side));
      return path(d, { ...ROUND_STROKE, stroke: '#3a2114', 'stroke-width': w, opacity })
        + path(d, { fill: 'none', stroke: '#1d110a', 'stroke-width': w * 0.8, 'stroke-dasharray': '5 11', opacity: opacity * 0.4 });
    }).join('');
  }

  /** Soft dust banked round a shape: the `d` of its outline, px. */
  const drift = (d, width, { color = '#a8694a', opacity = 0.75, transform } = {}) => path(d, { fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linejoin': 'round', opacity, filter: 'url(#w24)', transform });

  /** A patch of paler or darker ground, px. */
  const patch = (x, y, r, color, opacity, { squash = 0.7, rot = 0, filter = 'url(#w48)' } = {}) => path(blobPath(x, y, r, rng, { points: 9, wobble: 0.3, squash, rot }), { fill: color, opacity, filter });

  /**
   * A dry channel along a line, metres: a floor, a dark edge, shade under the near bank and light on the far one.
   * `radius(t)` is its half-width at `t` from 0 to 1.
   */
  function channel(axis, radius, { floor = '#6d4329', edge = '#3f2617' } = {}) {
    const length = axis.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - axis[i][0], p[1] - axis[i][1]), 0);
    const line2 = sampleLine(axis, 0, 1, Math.ceil(length / 0.1));
    const blobs = (grow, fill, shift = [0, 0]) => g(line2.map(([x, y], i) => {
      const r = radius(i / (line2.length - 1)) * M + grow;
      return r > 0 ? circle(x * M + shift[0], y * M + shift[1], r, { fill }) : '';
    }).join(''), { filter: 'url(#ragged)' });
    const id = art.uid('channel');
    art.defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${art.W}" height="${art.H}">${blobs(0, '#fff')}</mask>`);
    return blobs(26, '#caa07a', [12, 16]) + blobs(14, edge)
      + g(blobs(0, floor) + blobs(-20, '#1a0f09', [24, 32]) + blobs(-20, floor, [-6, -8]), { mask: `url(#${id})` });
  }

  return { rng, channel, regolith, stones, boulder, bank, trench, gouges, sampleLine, tyreTracks, drift, patch, outline, dOf };
}

/** Bare rock, opaque, across the map. */
export const basalt = (art, inner = '', tone = '#2a2422') => g(rect(0, 0, art.W, art.H, { fill: tone }) + inner, { filter: 'url(#basalt)' });
