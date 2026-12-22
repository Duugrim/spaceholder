/**
 * Streets and buildings of a plain, weathered Cargodrop town, over `createArt`: paving, kerbs, road paint, lamp posts,
 * awnings, balconies, roofs and what stands on them, vehicles, interiors' fixtures. Positions are metres of the art's
 * own map unless a name says `px`. Painters return SVG strings; the map script decides the layer order.
 *
 * The light comes from the upper left, as everywhere in the kit: a thing `hm` metres tall throws its shadow
 * `hm * SUN.x` metres east and `hm * SUN.y` metres south. Shadows of roof gear are collected (`takeRoofShadows`) so
 * the map can blur them in one go.
 */
import {
  M, blobPath, circle, ellipse, g, line, linePath, makeRng, mix, path, place, pointInPoly, polyPath, rect, shade, textPath,
} from './map-art.mjs';

const round = (n) => Math.round(n * 100) / 100;
const DEG = Math.PI / 180;

/** Metres of shadow per metre of height, east and south. */
export const SUN = { x: 0.085, y: 0.115 };
export const shadowVec = (hm) => [hm * SUN.x, hm * SUN.y];

/** `[x0, y0, x1, y1]` of a polygon. */
export function bboxOf(pts) {
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export const shifted = (poly, dx, dy) => poly.map(([x, y]) => [x + dx, y + dy]);

/** Corners of a box centred at (cx, cy), `w` × `h`, turned `rot` degrees. */
export function boxPoly(cx, cy, w, h, rot = 0) {
  const a = rot * DEG;
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    .map(([u, v]) => [cx + u * Math.cos(a) - v * Math.sin(a), cy + u * Math.sin(a) + v * Math.cos(a)]);
}

export function ngon(cx, cy, r, n = 18) {
  return Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r]);
}

/** A polygon swept along a vector: path data of the polygon, its copy, and a quad for each edge. Fill them in one group. */
export function sweptPaths(poly, [dx, dy]) {
  const out = [polyPath(poly), polyPath(shifted(poly, dx, dy))];
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
    out.push(polyPath([a, b, [b[0] + dx, b[1] + dy], [a[0] + dx, a[1] + dy]]));
  }
  return out;
}

const noise = (id, W, H, inner) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">${inner}</filter>`;

/** Fonts of weathering the kit does not have: grit on tar, rain streaks down walls, sun-bleached paint. */
function cityDefs(W, H) {
  return [
    noise('gravel', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="61" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.62  0 0 0 0 0.6  0 0 0 0 0.56  0 0 2.4 0 -1.28" result="speck"/>
      <feComposite in="speck" in2="SourceGraphic" operator="in" result="on"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="on"/></feMerge>`),
    noise('streaks', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.07 0.0035" numOctaves="3" seed="63" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.16  0 0 0 0 0.12  0 0 0 0 0.09  2.6 0 0 0 -1.2" result="stain"/>
      <feComposite in="stain" in2="SourceGraphic" operator="in" result="on"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="on"/></feMerge>`),
    noise('bleach', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.01 0.014" numOctaves="3" seed="65" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.86  0 0 0 0 0.78  0 0 0 0 0.66  1.5 0 0 0 -0.62" result="chalk"/>
      <feComposite in="chalk" in2="SourceGraphic" operator="in" result="on"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="on"/></feMerge>`),
    noise('asphalt', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="67" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.62  0 0 0 0 0.6  0 0 0 0 0.58  0 0 1.8 0 -0.98" result="grain"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.011 0.016" numOctaves="4" seed="68" result="m"/>
      <feColorMatrix in="m" type="matrix" values="0 0 0 0 0.02  0 0 0 0 0.02  0 0 0 0 0.02  1.1 0 0 0 -0.56" result="oil"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="grain"/><feMergeNode in="oil"/></feMerge>`),
  ].join('');
}

/**
 * @param {object} art  the kit from `createArt`
 * @param {object} [options]
 * @param {number} [options.seed]
 */
export function createCity(art, { seed = 1 } = {}) {
  const rng = makeRng(seed);
  const { W, H } = art;
  art.defs.push(cityDefs(W, H));

  const px = (m) => m * M;
  const clipOf = (...polys) => {
    const id = art.uid('cc');
    art.defs.push(`<clipPath id="${id}">${polys.map((p) => `<path d="${polyPath(p)}"/>`).join('')}</clipPath>`);
    return `url(#${id})`;
  };
  const toWorld = (cx, cy, rot, [u, v]) => {
    const a = rot * DEG;
    return [cx + u * Math.cos(a) - v * Math.sin(a), cy + u * Math.sin(a) + v * Math.cos(a)];
  };

  /** Shadows of things standing on roofs, as path elements: the map blurs and lays them in one group. */
  const roofShades = [];
  const castOf = (poly, hm) => roofShades.push(...sweptPaths(poly, shadowVec(hm)).map((d) => path(d)));
  const takeRoofShadows = () => g(roofShades.splice(0).join(''), { fill: '#000', opacity: 0.5, filter: 'url(#b4)' });

  /* ------------------------------------------------------------------ *
   *  Paving                                                              *
   * ------------------------------------------------------------------ */

  /** Concrete slabs laid in bond over `poly`: some cracked, a few gone, red dust in the joints. */
  function slabs(poly, { size = 1.5, tones = ['#7c776e', '#847f76', '#736e66', '#8a857c'], missing = 0.025, cracks = 0, joint = '#2e2a26', bond = true } = {}) {
    const [x0, y0, x1, y1] = bboxOf(poly);
    let s = rect(px(x0) - 40, px(y0) - 40, px(x1 - x0) + 80, px(y1 - y0) + 80, { fill: joint });
    let row = 0;
    for (let y = y0 - size; y < y1; y += size, row++) {
      for (let x = x0 - size * (bond && row % 2 ? 1.5 : 1); x < x1; x += size) {
        if (rng.chance(missing)) {
          s += rect(px(x) + 3, px(y) + 3, px(size) - 6, px(size) - 6, { fill: shade('#6a4a36', rng.jitter(0.08)) });
          continue;
        }
        const tone = shade(rng.pick(tones), rng.jitter(0.045));
        s += rect(px(x) + 3, px(y) + 3, px(size) - 6, px(size) - 6, { fill: tone });
        s += line(px(x) + 4, px(y) + 4.5, px(x + size) - 4, px(y) + 4.5, { stroke: '#fff', 'stroke-opacity': 0.07, 'stroke-width': 2 });
      }
    }
    for (let i = 0; i < cracks; i++) {
      const [cx, cy] = [rng.range(x0, x1), rng.range(y0, y1)];
      if (pointInPoly([cx, cy], poly)) s += art.crackPx(px(cx), px(cy), rng.range(0, 360), rng.range(60, 190), '#25221e', 2.2);
    }
    return g(s, { 'clip-path': clipOf(poly) });
  }

  /**
   * Asphalt over `poly`: repair patches, cracks, oil, potholes. `lanes` are polylines (metres) the wheels wear smooth.
   */
  function asphalt(poly, { tone = '#3a3a3c', lanes = [], patches = 14, cracks = 12, potholes = [] } = {}) {
    const [x0, y0, x1, y1] = bboxOf(poly);
    let s = rect(px(x0) - 40, px(y0) - 40, px(x1 - x0) + 80, px(y1 - y0) + 80, { fill: tone });
    for (const lane of lanes) {
      for (const offset of [-0.62, 0.62]) {
        const d = linePath(lane.map(([x, y]) => [x, y + offset]));
        s += path(d, { fill: 'none', stroke: shade(tone, -0.22), 'stroke-width': 54, opacity: 0.55, filter: 'url(#b16)', 'stroke-linecap': 'round' });
        s += path(d, { fill: 'none', stroke: shade(tone, 0.1), 'stroke-width': 8, opacity: 0.35, filter: 'url(#b4)' });
      }
    }
    for (let i = 0; i < patches; i++) {
      const [w, h] = [rng.range(0.9, 3.2), rng.range(0.7, 2.2)];
      const [cx, cy] = [rng.range(x0, x1), rng.range(y0, y1)];
      if (!pointInPoly([cx, cy], poly)) continue;
      const dark = rng.chance(0.65);
      const fill = shade(tone, dark ? -0.1 : 0.09);
      s += rect(px(cx - w / 2), px(cy - h / 2), px(w), px(h), { fill, stroke: '#151516', 'stroke-width': 3, 'stroke-opacity': 0.6 });
      s += rect(px(cx - w / 2) + 5, px(cy - h / 2) + 5, px(w) - 10, px(h) - 10, { fill: 'none', stroke: '#0c0c0d', 'stroke-opacity': 0.4, 'stroke-width': 2, 'stroke-dasharray': '10 7' });
    }
    for (let i = 0; i < cracks; i++) {
      const [cx, cy] = [rng.range(x0, x1), rng.range(y0, y1)];
      if (pointInPoly([cx, cy], poly)) s += art.crackPx(px(cx), px(cy), rng.range(0, 360), rng.range(90, 300), '#131314', rng.range(1.8, 3.2));
    }
    for (let i = 0; i < 7; i++) {
      const [cx, cy] = [rng.range(x0, x1), rng.range(y0, y1)];
      if (pointInPoly([cx, cy], poly)) s += path(blobPath(px(cx), px(cy), rng.range(14, 36), rng, { squash: 0.7, rot: rng.range(0, 3) }), { fill: '#0b0b0c', opacity: 0.45, filter: 'url(#b4)' });
    }
    for (const [cx, cy, r] of potholes) {
      s += path(blobPath(px(cx), px(cy), px(r) + 10, rng, { points: 9, wobble: 0.2 }), { fill: '#6f6a62', opacity: 0.5, filter: 'url(#b2)' });
      s += path(blobPath(px(cx), px(cy), px(r), rng, { points: 9, wobble: 0.2 }), { fill: '#241f1b', stroke: '#0a0908', 'stroke-width': 3 });
      s += path(blobPath(px(cx) + 3, px(cy) + 4, px(r) * 0.6, rng, { points: 8, wobble: 0.2 }), { fill: '#7a5238', opacity: 0.45 });
    }
    return g(g(s, { filter: 'url(#asphalt)' }), { 'clip-path': clipOf(poly) });
  }

  /** A kerb along a polyline: a pale stone top, its dark foot, joints every few metres, dust gathered against it. */
  function kerb(pts, { joints = 3 } = {}) {
    const d = linePath(pts);
    const edge = { fill: 'none', 'stroke-linecap': 'butt', 'stroke-linejoin': 'round' };
    return path(d, { ...edge, stroke: '#a8694a', 'stroke-width': 34, opacity: 0.32, filter: 'url(#b8)' })
      + path(d, { ...edge, stroke: '#12100e', 'stroke-width': 20 })
      + path(d, { ...edge, stroke: '#9b958b', 'stroke-width': 13 })
      + path(d, { ...edge, stroke: '#2a2622', 'stroke-width': 13, 'stroke-dasharray': `2.4 ${joints * M - 2.4}`, opacity: 0.7 })
      + path(d, { ...edge, stroke: '#e0dad0', 'stroke-width': 2.6, opacity: 0.55, transform: 'translate(-1.6 -2.2)' });
  }

  /** Road paint, faded: a dashed or solid line along a polyline. */
  function paint(pts, { color = '#d6cfa8', w = 12, dash = null, opacity = 0.62 } = {}) {
    return path(linePath(pts), { fill: 'none', stroke: color, 'stroke-width': w, 'stroke-dasharray': dash ? dash.map((v) => v * M).join(' ') : undefined, opacity, filter: 'url(#wear)' });
  }

  /**
   * Zebra crossing: `n` bars side by side along `a`→`b` (across the walkers' way), each `length` m long, at right angles
   * to that line: for a crossing over an east-west street `a`→`b` runs east-west and the bars run north-south.
   */
  function zebra(a, b, length, { n = 9, color = '#d8d2c0', opacity = 0.6 } = {}) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const step = len / n;
    let s = '';
    for (let i = 0; i < n; i++) {
      const c = [a[0] + ux * (i + 0.5) * step, a[1] + uy * (i + 0.5) * step];
      s += place(px(c[0]), px(c[1]), Math.atan2(uy, ux) / DEG, rect(-step * M * 0.3, -length * M / 2, step * M * 0.6, length * M, { fill: color }));
    }
    return g(s, { opacity, filter: 'url(#wear)' });
  }

  function manhole(x, y, r = 0.34) {
    const R = px(r);
    return circle(px(x) + 3, px(y) + 4, R + 3, { fill: '#000', opacity: 0.35 })
      + circle(px(x), px(y), R + 4, { fill: '#171615' })
      + circle(px(x), px(y), R, { fill: '#575450', stroke: '#1d1b19', 'stroke-width': 3 })
      + circle(px(x), px(y), R * 0.62, { fill: 'none', stroke: '#1d1b19', 'stroke-width': 2.6 })
      + line(px(x) - R * 0.62, px(y), px(x) + R * 0.62, px(y), { stroke: '#1d1b19', 'stroke-width': 2.6 })
      + line(px(x), px(y) - R * 0.62, px(x), px(y) + R * 0.62, { stroke: '#1d1b19', 'stroke-width': 2.6 })
      + circle(px(x) - R * 0.3, px(y) - R * 0.34, R * 0.22, { fill: '#fff', opacity: 0.1 });
  }

  /** A storm drain grate set in the kerb: `len` m long, turned `rot`. */
  function drain(x, y, len = 0.9, rot = 0) {
    return place(px(x), px(y), rot, rect(-px(len) / 2, -14, px(len), 28, { fill: '#0d0d0e', stroke: '#2b2927', 'stroke-width': 3 })
      + rect(-px(len) / 2 + 4, -10, px(len) - 8, 20, { fill: 'url(#grate)' }));
  }

  /* ------------------------------------------------------------------ *
   *  Street furniture                                                    *
   * ------------------------------------------------------------------ */

  /**
   * A lamp post at (x, y) whose arm reaches `to`. `ground`: its foot and shadow; `over`: arm and housing, overhead.
   * The lamp registers its own light.
   */
  function lampPost(x, y, to, { color = '#ffc27a', height = 5.6, reach = 6, strength = 0.78 } = {}) {
    const [dx, dy] = shadowVec(height);
    const foot = circle(px(x) + 4, px(y) + 5, 12, { fill: '#000', opacity: 0.4 })
      + circle(px(x), px(y), 11, { fill: '#2c2e30', stroke: '#0b0b0c', 'stroke-width': 3 })
      + circle(px(x), px(y), 5.5, { fill: '#5a5f62', stroke: '#0b0b0c', 'stroke-width': 2 })
      + circle(px(x) - 2, px(y) - 2.4, 2, { fill: '#fff', opacity: 0.4 });
    const shadow = line(px(x), px(y), px(x + dx), px(y + dy), { stroke: '#000', 'stroke-width': 7, 'stroke-linecap': 'round' })
      + line(px(x + dx), px(y + dy), px(to[0] + dx), px(to[1] + dy), { stroke: '#000', 'stroke-width': 6, 'stroke-linecap': 'round' });
    const arm = line(px(x), px(y), px(to[0]), px(to[1]), { stroke: '#0b0b0c', 'stroke-width': 8, 'stroke-linecap': 'round' })
      + line(px(x), px(y), px(to[0]), px(to[1]), { stroke: '#4a4f52', 'stroke-width': 5, 'stroke-linecap': 'round' })
      + line(px(x), px(y), px(to[0]), px(to[1]), { stroke: '#fff', 'stroke-width': 1.4, opacity: 0.3, transform: 'translate(-1 -1.6)' });
    const ang = Math.atan2(to[1] - y, to[0] - x) / DEG;
    const head = place(px(to[0]), px(to[1]), ang, rect(-13, -9, 26, 18, { fill: '#33383a', stroke: '#0b0b0c', 'stroke-width': 2.4, rx: 4 }) + rect(-8, -6, 14, 12, { fill: '#6a6e6c', rx: 2 }));
    art.bulb(to[0], to[1], color, { r: 4.5, reach, strength, tint: 0.28, layer: 'roofs' });
    return { ground: foot, shadow, over: arm + head };
  }

  /** A utility pole: a foot, a cross-arm overhead. */
  function pole(x, y, { rot = 0, height = 7.5, arm = 0.9 } = {}) {
    const [dx, dy] = shadowVec(height);
    const ends = [-1, 1].map((k) => toWorld(x, y, rot, [0, k * arm]));
    return {
      ground: circle(px(x) + 3, px(y) + 4, 9, { fill: '#000', opacity: 0.4 }) + circle(px(x), px(y), 8, { fill: '#4a3a2c', stroke: '#0b0b0c', 'stroke-width': 3 }),
      shadow: line(px(x), px(y), px(x + dx), px(y + dy), { stroke: '#000', 'stroke-width': 6, 'stroke-linecap': 'round' })
        + line(px(ends[0][0] + dx), px(ends[0][1] + dy), px(ends[1][0] + dx), px(ends[1][1] + dy), { stroke: '#000', 'stroke-width': 5, 'stroke-linecap': 'round' }),
      over: line(px(ends[0][0]), px(ends[0][1]), px(ends[1][0]), px(ends[1][1]), { stroke: '#0b0b0c', 'stroke-width': 8, 'stroke-linecap': 'round' })
        + line(px(ends[0][0]), px(ends[0][1]), px(ends[1][0]), px(ends[1][1]), { stroke: '#5a4634', 'stroke-width': 5, 'stroke-linecap': 'round' })
        + ends.map(([ex, ey]) => circle(px(ex), px(ey), 5, { fill: '#8aa0a8', stroke: '#0b0b0c', 'stroke-width': 1.6 })).join(''),
      ends,
    };
  }

  /** A bench on the pavement: two slats on stub legs, `len` m long, along `rot`. */
  function bench(x, y, rot = 0, len = 1.6) {
    const L = px(len);
    let s = rect(-L / 2 + 6, -17 + 8, L, 34, { fill: '#000', opacity: 0.4 });
    s += rect(-L / 2 + 3, -18, 8, 36, { fill: '#26292b' }) + rect(L / 2 - 11, -18, 8, 36, { fill: '#26292b' });
    for (const v of [-13, -2, 9]) s += rect(-L / 2, v, L, 9, { fill: shade(rng.pick(['#6a4c32', '#5e4630', '#75583a']), rng.jitter(0.06)), stroke: '#120e0a', 'stroke-width': 1.8 });
    return place(px(x), px(y), rot, s);
  }

  /** A concrete planter box with whatever is still alive in it. */
  function planter(x, y, w, h, { rot = 0, plants = 'dead' } = {}) {
    const [pw, ph] = [px(w), px(h)];
    let s = rect(-pw / 2 + 7, -ph / 2 + 10, pw, ph, { fill: '#000', opacity: 0.42, rx: 6 });
    s += rect(-pw / 2, -ph / 2, pw, ph, { fill: '#8a857b', stroke: '#14120f', 'stroke-width': 4, rx: 6 });
    s += rect(-pw / 2 + 9, -ph / 2 + 9, pw - 18, ph - 18, { fill: '#4a3424', stroke: '#1a120c', 'stroke-width': 3, rx: 3 });
    for (let i = 0, n = Math.round(w * h * 5); i < n; i++) {
      const [u, v] = [rng.range(-pw / 2 + 16, pw / 2 - 16), rng.range(-ph / 2 + 16, ph / 2 - 16)];
      if (plants === 'dead') {
        for (let k = 0; k < 3; k++) {
          const a = rng.range(0, 6.28);
          s += line(u, v, u + Math.cos(a) * rng.range(8, 16), v + Math.sin(a) * rng.range(8, 16), { stroke: rng.pick(['#4e3a22', '#6a5230', '#3c2c1a']), 'stroke-width': 1.8, 'stroke-linecap': 'round' });
        }
      } else s += circle(u, v, rng.range(6, 11), { fill: rng.pick(['#4a5a35', '#3e4c2c', '#586a3c']), opacity: 0.9 });
    }
    s += line(-pw / 2 + 2, -ph / 2 + 2, pw / 2 - 2, -ph / 2 + 2, { stroke: '#fff', opacity: 0.16, 'stroke-width': 3 });
    return place(px(x), px(y), rot, s);
  }

  /** A bare tree from above: branches, a few leaves, its shadow. `body` is overhead, `shadow` is for the ground. */
  function deadTree(x, y, { reach = 1.6, height = 4.5 } = {}) {
    const [dx, dy] = shadowVec(height);
    const strokes = [];
    const grow = (cx, cy, len, ang, depth) => {
      const [nx, ny] = [cx + Math.cos(ang) * len, cy + Math.sin(ang) * len];
      strokes.push([cx, cy, nx, ny, depth]);
      if (depth > 3) return;
      for (let i = 0, n = rng.int(2, 3); i < n; i++) grow(nx, ny, len * rng.range(0.55, 0.78), ang + rng.jitter(0.95), depth + 1);
    };
    const roots = rng.int(4, 6);
    for (let i = 0; i < roots; i++) grow(px(x), px(y), px(reach) * 0.4, (i / roots) * 6.28 + rng.jitter(0.4), 0);
    let body = circle(px(x), px(y), 9, { fill: '#2a2018', stroke: '#0b0907', 'stroke-width': 2.6 });
    let shadow = '';
    for (const [a, b, c, d, depth] of strokes) {
      const sw = Math.max(1.6, 8 - depth * 2);
      body += line(a, b, c, d, { stroke: '#0b0907', 'stroke-width': sw + 2, 'stroke-linecap': 'round' }) + line(a, b, c, d, { stroke: depth < 2 ? '#3a2c20' : '#4a3828', 'stroke-width': sw, 'stroke-linecap': 'round' });
      shadow += line(a + dx * M, b + dy * M, c + dx * M, d + dy * M, { stroke: '#000', 'stroke-width': sw, 'stroke-linecap': 'round' });
      if (depth >= 3 && rng.chance(0.5)) body += circle(c, d, rng.range(4, 8), { fill: rng.pick(['#6a5a36', '#5a4c2c', '#76643a']), opacity: 0.7 });
    }
    return { body, shadow: g(shadow, { opacity: 0.5, filter: 'url(#b2)' }) };
  }

  /** A short monument on a stepped plinth: an obelisk, standing in a ring of planter. Ground layer. */
  function monument(x, y, r = 2.3, { height = 6.5, label = '' } = {}) {
    const [dx, dy] = shadowVec(height);
    const ring = (rr, fill, stroke, sw = 3) => circle(px(x), px(y), px(rr), { fill, stroke, 'stroke-width': sw });
    const oct = (rr, fill) => path(polyPath(ngon(x, y, rr, 8).map(([ox, oy]) => [ox, oy])), { fill, stroke: '#14120f', 'stroke-width': 3 });
    const obelisk = [[x - 0.34, y - 0.34], [x + 0.34, y - 0.34], [x + 0.34, y + 0.34], [x - 0.34, y + 0.34]];
    let s = ring(r, '#6a6a68', '#101010', 4);
    s += ring(r - 0.22, '#4a3424', '#1a120c');
    for (let i = 0; i < 14; i++) {
      const a = rng.range(0, 6.28);
      const d = rng.range(r * 0.62, r - 0.42);
      for (let k = 0; k < 3; k++) {
        const b = a + rng.jitter(0.5);
        s += line(px(x + Math.cos(a) * d), px(y + Math.sin(a) * d), px(x + Math.cos(a) * d + Math.cos(b) * 0.2 * (k + 1)), px(y + Math.sin(a) * d + Math.sin(b) * 0.2 * (k + 1)), { stroke: rng.pick(['#4e3a22', '#6a5230']), 'stroke-width': 1.8, 'stroke-linecap': 'round' });
      }
    }
    s += ring(1.18, '#8a857b', '#14120f') + oct(0.98, '#9a958b') + oct(0.72, '#7c776e');
    s += g(sweptPaths(obelisk, [dx, dy]).map((d) => path(d)).join(''), { fill: '#000', opacity: 0.55, filter: 'url(#b2)' });
    const [x0, y0, x1, y1] = [x - 0.34, y - 0.34, x + 0.34, y + 0.34].map(px);
    const mid = [px(x) - 4, px(y) - 5];
    const face = (pts, fill) => path(`M${pts.map(([a, b]) => `${round(a)} ${round(b)}`).join('L')}Z`, { fill, stroke: '#0c0b0a', 'stroke-width': 1.6 });
    s += face([[x0, y0], [x1, y0], mid], '#bdb7ab') + face([[x0, y0], [x0, y1], mid], '#a8a296') + face([[x1, y0], [x1, y1], mid], '#6a665e') + face([[x0, y1], [x1, y1], mid], '#58544d');
    if (label) {
      const { d, width } = textPath(label, 0, 0, px(0.14));
      s += place(px(x) - width / 2, px(y + 1.22), 0, path(d, { fill: 'none', stroke: '#14120f', 'stroke-width': 2.2, opacity: 0.7 }));
    }
    return s;
  }

  /** Jersey barriers: concrete blocks laid end to end from `a` to `b`, each `len` m, with small shifts. */
  function jerseyRow(a, b, { len = 2, w = 0.62, gap = 0.06 } = {}) {
    const total = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) / DEG;
    const n = Math.max(1, Math.round(total / (len + gap)));
    let s = '';
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const c = [a[0] + (b[0] - a[0]) * t + rng.jitter(0.03), a[1] + (b[1] - a[1]) * t + rng.jitter(0.03)];
      s += jersey(c[0], c[1], ang + rng.jitter(1.6), { len, w });
    }
    return s;
  }

  function jersey(x, y, rot = 0, { len = 2, w = 0.62 } = {}) {
    const [L, D] = [px(len), px(w)];
    const tone = shade(rng.pick(['#8a857b', '#7c776e', '#928d82']), rng.jitter(0.04));
    const stripe = rng.chance(0.6);
    let s = rect(-L / 2 + 7, -D / 2 + 9, L, D, { fill: '#000', opacity: 0.45, rx: 4 });
    s += rect(-L / 2, -D / 2, L, D, { fill: tone, stroke: '#14120f', 'stroke-width': 3, rx: 4 });
    s += rect(-L / 2 + 5, -D * 0.22, L - 10, D * 0.44, { fill: shade(tone, 0.08), stroke: '#14120f', 'stroke-opacity': 0.5, 'stroke-width': 1.8, rx: 2 });
    if (stripe) {
      for (let i = 0; i < 4; i++) s += rect(-L / 2 + 14 + i * (L - 28) / 4, -D * 0.2, (L - 28) / 8, D * 0.4, { fill: i % 2 ? '#a02a24' : '#d6cfc0', opacity: 0.58, filter: 'url(#wearSmall)' });
    }
    s += line(-L / 2 + 5, -D / 2 + 3, L / 2 - 5, -D / 2 + 3, { stroke: '#fff', opacity: 0.18, 'stroke-width': 2.4 });
    return place(px(x), px(y), rot, s);
  }

  /** A wheelie bin or waste bin, on its own or knocked about. */
  function bin(x, y, rot = 0, { color } = {}) {
    const tone = color ?? rng.pick(['#3a4a3e', '#2f4150', '#54443a', '#4a4f52']);
    return place(px(x), px(y), rot, rect(-24 + 7, -20 + 9, 48, 40, { fill: '#000', opacity: 0.45, rx: 6 })
      + rect(-24, -20, 48, 40, { fill: tone, stroke: '#0b0b0c', 'stroke-width': 3, rx: 6 })
      + rect(-20, -16, 40, 32, { fill: shade(tone, -0.18), stroke: '#0b0b0c', 'stroke-width': 1.6, rx: 4 })
      + rect(-22, -23, 44, 8, { fill: shade(tone, 0.12), stroke: '#0b0b0c', 'stroke-width': 2, rx: 3 })
      + line(-18, -18, 18, -18, { stroke: '#fff', opacity: 0.2, 'stroke-width': 2 }));
  }

  /* ------------------------------------------------------------------ *
   *  Over the street: awnings, balconies, signs, shelters                 *
   * ------------------------------------------------------------------ */

  /** A frame in which `at(u, v)` is metres along `a`→`b` and outward (the right of that direction going east is south). */
  function wallFrame(a, b) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    return { len, ang: Math.atan2(uy, ux) / DEG, at: (u, v) => [a[0] + ux * u - uy * v, a[1] + uy * u + ux * v] };
  }

  /**
   * A striped awning over the pavement, `depth` m out from the wall. `shadow` falls on the ground, `body` is overhead.
   * `quad` is its footprint for a region over it.
   */
  function awning(a, b, depth, { colors = ['#8a3b2e', '#cfc7b4'], stripe = 0.5, height = 2.8 } = {}) {
    const f = wallFrame(a, b);
    const [dx, dy] = shadowVec(height);
    const quad = [f.at(0, 0), f.at(f.len, 0), f.at(f.len, depth), f.at(0, depth)];
    const shadow = path(polyPath(shifted(quad, dx, dy)), { fill: '#000', opacity: 0.4 });
    let s = '';
    const n = Math.max(2, Math.round(f.len / stripe));
    const [c0, c1] = colors;
    for (let i = 0; i < n; i++) {
      const [u0, u1] = [(f.len * i) / n, (f.len * (i + 1)) / n];
      s += path(polyPath([f.at(u0, 0), f.at(u1, 0), f.at(u1, depth), f.at(u0, depth)]), { fill: shade(i % 2 ? c1 : c0, rng.jitter(0.06)) });
      s += path(`M${f.at(u1, 0).map((v) => round(v * M)).join(' ')}L${f.at(u1, depth).map((v) => round(v * M)).join(' ')}`, { fill: 'none', stroke: '#000', 'stroke-opacity': 0.35, 'stroke-width': 2 });
    }
    s += path(polyPath([f.at(0, depth - 0.14), f.at(f.len, depth - 0.14), f.at(f.len, depth), f.at(0, depth)]), { fill: '#000', opacity: 0.22 });
    for (let i = 0; i < 2; i++) {
      const [u, v] = [rng.range(0.1, f.len - 0.6), rng.range(0.1, depth - 0.5)];
      s += path(polyPath([f.at(u, v), f.at(u + rng.range(0.2, 0.5), v + rng.range(0.05, 0.2)), f.at(u + rng.range(0.1, 0.3), v + rng.range(0.25, 0.4))]), { fill: '#150f0a', opacity: 0.7 });
    }
    s += path(polyPath(quad), { fill: 'none', stroke: '#0b0a09', 'stroke-width': 3.4 });
    for (const u of [0.04, f.len - 0.04]) s += path(`M${f.at(u, 0).map((v) => round(v * M)).join(' ')}L${f.at(u, depth).map((v) => round(v * M)).join(' ')}`, { fill: 'none', stroke: '#26292b', 'stroke-width': 5 });
    s += path(`M${f.at(0, depth).map((v) => round(v * M)).join(' ')}L${f.at(f.len, depth).map((v) => round(v * M)).join(' ')}`, { fill: 'none', stroke: '#fff', opacity: 0.12, 'stroke-width': 2.4, transform: 'translate(-1 -2)' });
    return { shadow, body: s, quad };
  }

  /**
   * A row of balconies on a wall: slab, railing, and the things people put out. `shadow` for the ground, `body` over it.
   */
  function balconies(a, b, { count = 4, depth = 1.2, w = 2.2, height = 6, from = 0.7, to } = {}) {
    const f = wallFrame(a, b);
    const end = to ?? f.len - 0.7;
    const [dx, dy] = shadowVec(height);
    const step = (end - from) / count;
    let [body, shadow] = ['', ''];
    const quads = [];
    for (let i = 0; i < count; i++) {
      const u0 = from + step * i + (step - w) / 2 + rng.jitter(0.1);
      const quad = [f.at(u0, 0), f.at(u0 + w, 0), f.at(u0 + w, depth), f.at(u0, depth)];
      quads.push(quad);
      shadow += path(polyPath(shifted(quad, dx, dy)), { fill: '#000', opacity: 0.4 });
      let s = path(polyPath(quad), { fill: shade('#8e897f', rng.jitter(0.05)), stroke: '#0f0d0b', 'stroke-width': 3.4 });
      s += path(polyPath([f.at(u0 + 0.06, 0.06), f.at(u0 + w - 0.06, 0.06), f.at(u0 + w - 0.06, depth - 0.06), f.at(u0 + 0.06, depth - 0.06)]), { fill: 'none', stroke: '#000', opacity: 0.15, 'stroke-width': 2 });
      const rail = `M${f.at(u0, 0).map((v) => round(v * M)).join(' ')}L${f.at(u0, depth).map((v) => round(v * M)).join(' ')}L${f.at(u0 + w, depth).map((v) => round(v * M)).join(' ')}L${f.at(u0 + w, 0).map((v) => round(v * M)).join(' ')}`;
      s += path(rail, { fill: 'none', stroke: '#0f0d0b', 'stroke-width': 6.6, 'stroke-linejoin': 'round' }) + path(rail, { fill: 'none', stroke: '#5c6266', 'stroke-width': 3.6, 'stroke-linejoin': 'round' });
      const kind = rng.weighted({ ac: 3, pots: 2.4, rack: 2, junk: 2, dish: 1.4, chair: 1.2, bare: 1.6 });
      const at = (u, v) => f.at(u0 + u, v).map((val) => val * M);
      if (kind === 'ac') s += place(...at(w * 0.7, depth * 0.45), f.ang, rect(-26, -18, 52, 36, { fill: '#6f7472', stroke: '#0d0d0e', 'stroke-width': 2.4, rx: 3 }) + circle(0, 0, 13, { fill: '#1b1d1e', stroke: '#0a0a0a', 'stroke-width': 1.6 }) + line(-8, 0, 8, 0, { stroke: '#5a5f60', 'stroke-width': 3 }) + line(0, -8, 0, 8, { stroke: '#5a5f60', 'stroke-width': 3 }));
      else if (kind === 'pots') for (let k = 0; k < 4; k++) s += circle(...at(0.3 + k * 0.42, depth * rng.range(0.3, 0.7)), rng.range(7, 11), { fill: '#6a4a32', stroke: '#14100c', 'stroke-width': 1.8 }) + circle(...at(0.3 + k * 0.42, depth * 0.5), 4.5, { fill: rng.chance(0.5) ? '#4a5a35' : '#4a3a22' });
      else if (kind === 'rack') {
        for (let k = 0; k < 3; k++) {
          const [ux, uy] = at(0.35, 0.18 + k * 0.28);
          s += place(ux, uy, f.ang, line(0, 0, w * M * 0.6, 0, { stroke: '#2b2e30', 'stroke-width': 3 }) + rect(w * M * 0.08, 2, rng.range(26, 46), rng.range(12, 20), { fill: rng.pick(['#57524a', '#3b4750', '#532a26', '#6e5f3a']), opacity: 0.9 }));
        }
      } else if (kind === 'junk') for (let k = 0; k < 3; k++) s += place(...at(rng.range(0.3, w - 0.3), rng.range(0.25, depth - 0.2)), rng.range(0, 90), rect(-14, -11, 28, 22, { fill: rng.pick(['#7a6547', '#6b583e', '#4e5a5c']), stroke: '#0e0b08', 'stroke-width': 1.8 }));
      else if (kind === 'dish') s += circle(...at(w * 0.6, depth * 0.5), 17, { fill: '#9aa09e', stroke: '#0d0f10', 'stroke-width': 2.4 }) + circle(...at(w * 0.6, depth * 0.5), 17, { fill: 'url(#domeShade)' });
      else if (kind === 'chair') s += place(...at(w * 0.5, depth * 0.5), rng.range(-30, 30), rect(-13, -13, 26, 26, { fill: '#5a4632', stroke: '#0b0b0c', 'stroke-width': 2, rx: 3 }) + rect(-13, -17, 26, 6, { fill: '#3c2e20', stroke: '#0b0b0c', 'stroke-width': 1.6 }));
      body += s;
    }
    return { shadow, body, quads };
  }

  /**
   * A projecting sign board, perpendicular to the wall at (x, y); `facing` as in `doorFrame`, so the board juts out
   * that way. The board is as long as its `text` needs. Returns the board, the neon registers itself.
   */
  function signBoard(x, y, facing, { h = 0.42, text, color = '#ffb35c', tone = '#26292b' } = {}) {
    const rot = facing + 90;
    const th = h * 0.62;
    const len = textPath(text, 0, 0, px(th)).width / M + 0.34;
    const [dx, dy] = shadowVec(3);
    let s = rect(7 + dx * M * 0.6, 9 + dy * M * 0.6, px(len), px(h), { fill: '#000', opacity: 0.4 });
    s += rect(0, 0, px(len), px(h), { fill: tone, stroke: '#0b0b0c', 'stroke-width': 3 });
    s += rect(4, 4, px(len) - 8, px(h) - 8, { fill: 'none', stroke: '#fff', opacity: 0.1, 'stroke-width': 2 });
    const [tx, ty] = toWorld(x, y, rot, [0.17, (h - th) / 2]);
    art.neonText(text, tx, ty, th, color, rot);
    return place(px(x), px(y), rot, s);
  }

  /** A glazed bus-stop roof on four posts, `w` × `d` m: a bench and timetable under it (`ground`), the glass over it (`over`). */
  function shelter(x, y, w, d, { height = 2.6, label = '' } = {}) {
    const [dx, dy] = shadowVec(height);
    const quad = boxPoly(x, y, w, d, 0);
    const ground = bench(x, y + d * 0.2, 0, w * 0.7);
    const shadow = path(polyPath(shifted(quad, dx, dy)), { fill: '#000', opacity: 0.32 });
    let over = rect(px(x - w / 2), px(y - d / 2), px(w), px(d), { fill: '#6a9aa0', opacity: 0.38, stroke: '#0b0b0c', 'stroke-width': 3 });
    for (let i = 1; i < 4; i++) over += line(px(x - w / 2 + (w * i) / 4), px(y - d / 2), px(x - w / 2 + (w * i) / 4), px(y + d / 2), { stroke: '#161a1c', 'stroke-width': 2.6, opacity: 0.8 });
    over += art.crackPx(px(x - w * 0.18), px(y - d * 0.1), 30, 120, '#d8e6e8', 1.4);
    over += rect(px(x - w / 2) + 6, px(y - d / 2) + 6, px(w) - 12, 10, { fill: '#fff', opacity: 0.1 });
    for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) over += rect(px(x + (cx * w) / 2) - 6, px(y + (cy * d) / 2) - 6, 12, 12, { fill: '#33383a', stroke: '#0b0b0c', 'stroke-width': 2 });
    if (label) {
      const { d: td, width } = textPath(label, 0, 0, px(0.2));
      over += place(px(x) - width / 2, px(y - d / 2) + 12, 0, path(td, { fill: 'none', stroke: '#d6e0e0', 'stroke-width': 3, opacity: 0.55 }));
    }
    return { ground, shadow, over };
  }

  /** A chain-link fence from `a` to `b`: posts, mesh, wire along the top. `gap`: `[from, to]` m left open. */
  function chainFence(a, b, { gap, height = 2.4 } = {}) {
    const f = wallFrame(a, b);
    const [dx, dy] = shadowVec(height);
    const pieces = gap ? [[0, gap[0]], [gap[1], f.len]] : [[0, f.len]];
    let [body, shadow] = ['', ''];
    for (const [u0, u1] of pieces) {
      if (u1 - u0 < 0.1) continue;
      const [p, q] = [f.at(u0, 0), f.at(u1, 0)];
      shadow += line(px(p[0]), px(p[1]), px(q[0]), px(q[1]), { stroke: '#000', 'stroke-width': 3, opacity: 0.3, transform: `translate(${round(dx * M)} ${round(dy * M)})` });
      body += line(px(p[0]), px(p[1]), px(q[0]), px(q[1]), { stroke: '#0b0b0c', 'stroke-width': 4.6, 'stroke-linecap': 'butt' });
      body += line(px(p[0]), px(p[1]), px(q[0]), px(q[1]), { stroke: '#8a9094', 'stroke-width': 2.2, 'stroke-linecap': 'butt', opacity: 0.8 });
      for (let u = u0; u <= u1 + 0.01; u += Math.max(1, (u1 - u0) / Math.max(1, Math.round((u1 - u0) / 2.4)))) {
        const c = f.at(u, 0);
        body += circle(px(c[0]), px(c[1]), 5.2, { fill: '#4a4f52', stroke: '#0b0b0c', 'stroke-width': 1.8 });
      }
    }
    return { body, shadow };
  }

  /* ------------------------------------------------------------------ *
   *  Roofs                                                               *
   * ------------------------------------------------------------------ */

  /** Concrete panel roof: large slabs, tar in the seams, patches, rain streaks. Clipped to `poly`. */
  function roofSlab(poly, { tones = ['#7d7a72', '#85817a', '#76736c', '#8a867d'], panel = [3, 2.2], patches = 3, stains = 4 } = {}) {
    const [x0, y0, x1, y1] = bboxOf(poly);
    let s = rect(px(x0), px(y0), px(x1 - x0), px(y1 - y0), { fill: '#262320' });
    let row = 0;
    for (let y = y0 - panel[1]; y < y1; y += panel[1], row++) {
      for (let x = x0 - panel[0] * (row % 2 ? 1.5 : 1); x < x1; x += panel[0]) {
        s += rect(px(x) + 2.5, px(y) + 2.5, px(panel[0]) - 5, px(panel[1]) - 5, { fill: shade(rng.pick(tones), rng.jitter(0.05)) });
      }
    }
    for (let i = 0; i < patches; i++) {
      const [w, h] = [rng.range(1.1, 2.4), rng.range(0.8, 1.6)];
      s += rect(px(rng.range(x0, x1 - w)), px(rng.range(y0, y1 - h)), px(w), px(h), { fill: '#2e2d2b', stroke: '#14110d', 'stroke-width': 3, 'stroke-dasharray': '9 6' });
    }
    for (let i = 0; i < stains; i++) s += path(blobPath(px(rng.range(x0, x1)), px(rng.range(y0, y1)), px(rng.range(0.7, 1.7)), rng, { squash: 0.55, rot: rng.range(0, 3) }), { fill: '#3a342c', opacity: 0.4, filter: 'url(#b16)' });
    for (let i = 0; i < 3; i++) s += art.crackPx(px(rng.range(x0, x1)), px(rng.range(y0, y1)), rng.range(0, 360), rng.range(90, 220), '#1c1916', 2);
    return g(g(s, { filter: 'url(#streaks)' }), { 'clip-path': clipOf(poly) });
  }

  /** Tar-paper roof with gravel ballast: overlapped strips along `dir` ('x' or 'y'). */
  function roofTar(poly, { tone = '#3c3c3e', strip = 1, dir = 'x' } = {}) {
    const [x0, y0, x1, y1] = bboxOf(poly);
    let s = rect(px(x0), px(y0), px(x1 - x0), px(y1 - y0), { fill: tone });
    const [from, to] = dir === 'x' ? [y0, y1] : [x0, x1];
    for (let t = from; t < to; t += strip) {
      const tint = shade(tone, rng.jitter(0.06));
      s += dir === 'x'
        ? rect(px(x0), px(t), px(x1 - x0), px(strip) - 2, { fill: tint }) + line(px(x0), px(t) + px(strip) - 1, px(x1), px(t) + px(strip) - 1, { stroke: '#0a0a0b', 'stroke-width': 3, opacity: 0.55 })
        : rect(px(t), px(y0), px(strip) - 2, px(y1 - y0), { fill: tint }) + line(px(t) + px(strip) - 1, px(y0), px(t) + px(strip) - 1, px(y1), { stroke: '#0a0a0b', 'stroke-width': 3, opacity: 0.55 });
    }
    for (let i = 0; i < 3; i++) s += path(blobPath(px(rng.range(x0, x1)), px(rng.range(y0, y1)), px(rng.range(0.6, 1.5)), rng, { squash: 0.6, rot: rng.range(0, 3) }), { fill: '#1a1a1c', opacity: 0.4, filter: 'url(#b16)' });
    return g(g(s, { filter: 'url(#gravel)' }), { 'clip-path': clipOf(poly) });
  }

  /**
   * Sawtooth factory roof over `[x0, y0, x1, y1]` (m): ridges along x, a glazed strip at the north foot of each tooth.
   * Returns the picture; the glass strips come out in `strips` for a region or a light.
   */
  function roofSawtooth(poly, { pitch = 3.4, glass = 0.9, broken = 2 } = {}) {
    const [x0, y0, x1, y1] = bboxOf(poly);
    let s = rect(px(x0), px(y0), px(x1 - x0), px(y1 - y0), { fill: '#1c1a18' });
    const strips = [];
    const palette = [...['#5d3a26', '#6a4029', '#74482c', '#523423'], '#4d5351', '#565c59'];
    let tooth = 0;
    for (let y = y0 - 0.6; y < y1; y += pitch, tooth++) {
      const sheetTop = y + glass;
      const sheetH = pitch - glass;
      const base = rng.pick(palette);
      s += rect(px(x0), px(sheetTop), px(x1 - x0), px(sheetH), { fill: shade(base, rng.jitter(0.1)) });
      s += rect(px(x0), px(sheetTop), px(x1 - x0), px(sheetH), { fill: 'url(#corr)' });
      s += rect(px(x0), px(sheetTop + sheetH * 0.55), px(x1 - x0), px(sheetH * 0.45), { fill: 'url(#sheetRust)' });
      s += rect(px(x0), px(sheetTop), px(x1 - x0), 5, { fill: '#000', opacity: 0.45 });
      for (let u = x0 - rng.range(0, 1); u < x1; u += rng.range(1.7, 2.6)) s += line(px(u), px(sheetTop), px(u), px(sheetTop + sheetH), { stroke: '#0c0a08', 'stroke-width': 2.4, opacity: 0.55 });
      s += rect(px(x0), px(y), px(x1 - x0), px(glass), { fill: '#27373d' });
      s += rect(px(x0), px(y), px(x1 - x0), px(glass), { fill: 'url(#chain)', opacity: 0.4 });
      s += rect(px(x0), px(y), px(x1 - x0), px(glass) * 0.34, { fill: '#9ab8bf', opacity: 0.12 });
      for (let u = x0 - rng.range(0, 1.4); u < x1; u += 1.6) s += line(px(u), px(y), px(u), px(y + glass), { stroke: '#0f1315', 'stroke-width': 3.6 });
      s += line(px(x0), px(y), px(x1), px(y), { stroke: '#0b0b0c', 'stroke-width': 4 }) + line(px(x0), px(y + glass), px(x1), px(y + glass), { stroke: '#0b0b0c', 'stroke-width': 4 });
      strips.push([x0, y, x1, y + glass]);
    }
    for (let i = 0; i < broken; i++) {
      const by = strips[rng.int(0, strips.length - 1)][1];
      const u = rng.range(x0 + 1, x1 - 3);
      s += path(`M${round(px(u))} ${round(px(by) + 3)}l${round(px(rng.range(0.5, 0.9)))} ${round(rng.range(4, 12))}l${round(px(rng.range(0.3, 0.7)))} ${round(px(glass) - 8)}l${round(-px(rng.range(0.6, 1.1)))} 2z`, { fill: '#050607', stroke: '#c8d6da', 'stroke-width': 1, 'stroke-opacity': 0.5 });
    }
    return { svg: g(g(s, { filter: 'url(#streaks)' }), { 'clip-path': clipOf(poly) }), strips };
  }

  /**
   * The edge of a roof: coping, dark inner foot, scuppers. Clipped to the roof. `band`: a faded stripe of paint along it.
   */
  function parapet(poly, { w = 0.4, tone = '#8c877d', band = null } = {}) {
    const d = polyPath(poly);
    const round_ = { fill: 'none', 'stroke-linejoin': 'round' };
    let s = path(d, { ...round_, stroke: '#000', 'stroke-width': px(w) * 2 + 14, opacity: 0.42, filter: 'url(#b4)', transform: 'translate(6 8)' });
    s += path(d, { ...round_, stroke: '#14120f', 'stroke-width': px(w) * 2 + 5 });
    s += path(d, { ...round_, stroke: tone, 'stroke-width': px(w) * 2 - 1 });
    s += path(d, { ...round_, stroke: '#fff', 'stroke-width': px(w) * 2 - 18, opacity: 0.1, transform: 'translate(-2 -3)' });
    s += path(d, { ...round_, stroke: '#2a2622', 'stroke-width': 3, opacity: 0.8, 'stroke-dasharray': '2 148' });
    if (band) s += path(d, { ...round_, stroke: band, 'stroke-width': px(w) * 0.8, opacity: 0.75, filter: 'url(#bleach)' });
    let scuppers = '';
    for (let i = 0; i < poly.length; i++) {
      const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 5) continue;
      for (let k = 0; k < Math.floor(len / 6); k++) {
        const t = (k + rng.range(0.25, 0.75)) / Math.floor(len / 6);
        const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) / DEG;
        const n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
        const inward = pointInPoly([p[0] + n[0] * 0.5, p[1] + n[1] * 0.5], poly) ? 1 : -1;
        scuppers += place(px(p[0]), px(p[1]), ang, rect(-12, -px(w), 24, px(w) * 2, { fill: '#0a0908' }))
          + place(px(p[0]) + inward * n[0] * 50, px(p[1]) + inward * n[1] * 50, ang, ellipse(0, 0, 14, 46, { fill: '#5a3a26', opacity: 0.38, filter: 'url(#b8)' }));
      }
    }
    return g(s + scuppers, { 'clip-path': clipOf(poly) });
  }

  /** Faded numerals or a name painted on a roof, `h` m tall, top left at (x, y), turned `rot`. */
  function roofText(text, x, y, h, { rot = 0, color = '#d6cfb8', opacity = 0.5, w = 12 } = {}) {
    const { d } = textPath(text, 0, 0, px(h));
    return place(px(x), px(y), rot, path(d, { fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linecap': 'square', 'stroke-linejoin': 'round', opacity, filter: 'url(#wear)' }));
  }

  /** A stair house or lift housing. The door is on the local south side; turn the whole box with `rot`. */
  function bulkhead(cx, cy, w, h, { rot = 0, height = 2.8, tone = '#8a867d' } = {}) {
    castOf(boxPoly(cx, cy, w, h, rot), height);
    const [pw, ph] = [px(w), px(h)];
    let s = rect(-pw / 2, -ph / 2, pw, ph, { fill: tone, stroke: '#0c0b0a', 'stroke-width': 4 });
    for (let u = -pw / 2 + 24; u < pw / 2 - 10; u += 24) s += line(u, -ph / 2 + 6, u, ph / 2 - 6, { stroke: '#000', opacity: 0.16, 'stroke-width': 2 });
    s += rect(-pw / 2 + 9, -ph / 2 + 9, pw - 18, ph - 18, { fill: 'none', stroke: '#000', opacity: 0.18, 'stroke-width': 3 });
    s += rect(-pw / 2 + 10, -ph / 2 + 10, pw * 0.34, ph * 0.3, { fill: '#2e2d2b', stroke: '#14110d', 'stroke-width': 2.4, 'stroke-dasharray': '7 5' });
    s += rect(-30, ph / 2 - 2, 60, 15, { fill: shade(tone, -0.28), stroke: '#0c0b0a', 'stroke-width': 3 });
    s += rect(-22, ph / 2 + 2, 44, 7, { fill: '#17140f' });
    s += line(-pw / 2 + 2, -ph / 2 + 2.5, pw / 2 - 2, -ph / 2 + 2.5, { stroke: '#fff', opacity: 0.2, 'stroke-width': 3 }) + line(-pw / 2 + 2.5, -ph / 2 + 2, -pw / 2 + 2.5, ph / 2 - 2, { stroke: '#fff', opacity: 0.12, 'stroke-width': 3 });
    return place(px(cx), px(cy), rot, s);
  }

  /** A water tank on a steel stand. */
  function waterTank(cx, cy, r, { height = 3.2, color } = {}) {
    castOf(ngon(cx, cy, r, 20), height);
    const R = px(r);
    const tone = color ?? rng.pick(['#5f7078', '#6f7572', '#7a6a58', '#4f6068']);
    let s = '';
    for (const a of [0.8, 2.4, 3.9, 5.5]) s += rect(Math.cos(a) * R - 8, Math.sin(a) * R - 8, 16, 16, { fill: '#2e3234', stroke: '#0b0b0c', 'stroke-width': 2 });
    s += circle(0, 0, R, { fill: tone, stroke: '#0a0b0c', 'stroke-width': 4 });
    s += circle(0, 0, R * 0.82, { fill: 'none', stroke: '#000', 'stroke-width': 3, opacity: 0.3 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      s += line(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2, Math.cos(a) * R * 0.97, Math.sin(a) * R * 0.97, { stroke: '#000', opacity: 0.22, 'stroke-width': 2 });
    }
    s += circle(0, 0, R, { fill: 'url(#domeShade)' });
    s += circle(R * 0.18, -R * 0.12, R * 0.2, { fill: '#2c3032', stroke: '#0a0a0a', 'stroke-width': 2.4 }) + circle(R * 0.18, -R * 0.12, R * 0.09, { fill: '#8a6a2c' });
    s += path(blobPath(-R * 0.3, R * 0.2, R * 0.34, rng, { squash: 0.6, rot: 0.8 }), { fill: '#3a2414', opacity: 0.4, filter: 'url(#b8)' });
    s += line(R * 0.9, 0, R * 1.5, R * 0.12, { stroke: '#0a0b0c', 'stroke-width': 7 }) + line(R * 0.9, 0, R * 1.5, R * 0.12, { stroke: '#6a6e70', 'stroke-width': 4 });
    return place(px(cx), px(cy), 0, s);
  }

  /** A raised glazed light in a roof. `state`: whole, broken, boarded. */
  function skylight(cx, cy, w, h, { rot = 0, state = 'whole' } = {}) {
    castOf(boxPoly(cx, cy, w, h, rot), 0.5);
    const [pw, ph] = [px(w), px(h)];
    let s = rect(-pw / 2, -ph / 2, pw, ph, { fill: '#706c64', stroke: '#0c0b0a', 'stroke-width': 3.4 });
    s += rect(-pw / 2 + 8, -ph / 2 + 8, pw - 16, ph - 16, { fill: state === 'boarded' ? '#4a3a28' : '#26363c' });
    if (state === 'whole') {
      s += rect(-pw / 2 + 8, -ph / 2 + 8, pw - 16, ph - 16, { fill: 'url(#chain)', opacity: 0.45 });
      s += path(`M${round(-pw / 2 + 14)} ${round(ph / 2 - 14)}L${round(-pw / 2 + 14 + ph * 0.5)} ${round(-ph / 2 + 12)}`, { stroke: '#fff', 'stroke-width': 7, opacity: 0.1 });
    } else if (state === 'broken') {
      s += path(`M${round(-pw * 0.1)} ${round(-ph * 0.3)}L${round(pw * 0.22)} ${round(-ph * 0.05)}L${round(pw * 0.05)} ${round(ph * 0.34)}L${round(-pw * 0.26)} ${round(ph * 0.12)}Z`, { fill: '#050607', stroke: '#c8d6da', 'stroke-width': 1.4, 'stroke-opacity': 0.55 });
      s += art.crackPx(0, 0, 40, 90, '#d4e2e6', 1.2);
    } else {
      for (let t = -ph / 2 + 14; t < ph / 2 - 8; t += 17) s += rect(-pw / 2 + 8, t, pw - 16, 14, { fill: shade('#6a4c2c', rng.jitter(0.1)), stroke: '#120d08', 'stroke-width': 1.6 });
    }
    return place(px(cx), px(cy), rot, s);
  }

  /** A field of solar panels in `cols` × `rows`, turned `rot`; a few cracked, a few stolen. */
  function solarArray(cx, cy, cols, rows, { rot = 0, pw = 1, ph = 1.6, gap = 0.14, height = 0.8 } = {}) {
    const [totalW, totalH] = [cols * (pw + gap) - gap, rows * (ph + gap) - gap];
    let s = '';
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const [u, v] = [-totalW / 2 + c * (pw + gap) + pw / 2, -totalH / 2 + r * (ph + gap) + ph / 2];
        const [wx, wy] = toWorld(cx, cy, rot, [u, v]);
        castOf(boxPoly(wx, wy, pw, ph, rot), height);
        if (rng.chance(0.08)) {
          s += rect(px(u - pw / 2), px(v - ph / 2), px(pw), px(ph), { fill: 'none', stroke: '#2e3234', 'stroke-width': 4 });
          continue;
        }
        s += rect(px(u - pw / 2), px(v - ph / 2), px(pw), px(ph), { fill: 'url(#solar)', stroke: '#6f7478', 'stroke-width': 3 });
        s += rect(px(u - pw / 2), px(v - ph / 2), px(pw), px(ph), { fill: '#7fb4d8', opacity: rng.range(0.03, 0.14) });
        if (rng.chance(0.2)) s += art.crackPx(px(u) + rng.range(-20, 20), px(v) + rng.range(-40, 40), rng.range(0, 360), rng.range(50, 110), '#c9d5df', 1.3);
        s += line(px(u - pw / 2) + 2, px(v - ph / 2) + 2, px(u + pw / 2) - 2, px(v - ph / 2) + 2, { stroke: '#fff', opacity: 0.2, 'stroke-width': 2 });
      }
    }
    return place(px(cx), px(cy), rot, s);
  }

  /** A round flue or vent stack. */
  function stack(cx, cy, r = 0.3, { height = 3.4, tone = '#5c615f' } = {}) {
    castOf(ngon(cx, cy, r, 14), height);
    const R = px(r);
    return place(px(cx), px(cy), 0, circle(0, 0, R, { fill: tone, stroke: '#0b0b0c', 'stroke-width': 3.4 })
      + circle(0, 0, R * 0.66, { fill: '#121212', stroke: '#0b0b0c', 'stroke-width': 2 })
      + line(-R * 0.66, 0, R * 0.66, 0, { stroke: '#2c2f30', 'stroke-width': 3 }) + line(0, -R * 0.66, 0, R * 0.66, { stroke: '#2c2f30', 'stroke-width': 3 })
      + circle(-R * 0.3, -R * 0.34, R * 0.2, { fill: '#fff', opacity: 0.16 }));
  }

  /** A square extractor housing with a fan under it. */
  function extractor(cx, cy, s0 = 1, { rot = 0, height = 1.2 } = {}) {
    castOf(boxPoly(cx, cy, s0, s0, rot), height);
    const S = px(s0);
    let s = rect(-S / 2, -S / 2, S, S, { fill: '#6a6f6c', stroke: '#0b0b0c', 'stroke-width': 3.4, rx: 3 });
    s += circle(0, 0, S * 0.38, { fill: '#111314', stroke: '#2a2d2e', 'stroke-width': 3 });
    for (let i = 0; i < 6; i++) s += line(0, 0, Math.cos(i * 1.047 + 0.5) * S * 0.34, Math.sin(i * 1.047 + 0.5) * S * 0.34, { stroke: '#555a5c', 'stroke-width': 4 });
    s += line(-S / 2 + 3, -S / 2 + 3, S / 2 - 3, -S / 2 + 3, { stroke: '#fff', opacity: 0.2, 'stroke-width': 2.4 });
    return place(px(cx), px(cy), rot, s);
  }

  /** A hut put up on a roof by whoever lives under it: sheets, a tarp, tyres to hold them down. */
  function roofShack(cx, cy, w, h, { rot = 0, tarp = '#66624f' } = {}) {
    castOf(boxPoly(cx, cy, w, h, rot), 2.1);
    let s = place(px(cx), px(cy), rot, art.roofBlock({ x: -w / 2, y: -h / 2, w, h, style: 'corrugated' }));
    const [wx, wy] = toWorld(cx, cy, rot, [w * 0.18, 0]);
    s += place(px(wx), px(wy), rot, rect(-px(w) * 0.24, -px(h) / 2 + 3, px(w) * 0.48, px(h) - 6, { fill: tarp, opacity: 0.94 })
      + [-0.34, 0, 0.34].map((k) => line(px(w) * k * 0.7, -px(h) / 2 + 3, px(w) * k * 0.7 + rng.jitter(10), px(h) / 2 - 3, { stroke: '#000', opacity: 0.25, 'stroke-width': rng.range(8, 14) })).join(''));
    for (let i = 0; i < 3; i++) {
      const [tx, ty] = toWorld(cx, cy, rot, [rng.range(-w / 2 + 0.2, w / 2 - 0.2), rng.range(-h / 2 + 0.2, h / 2 - 0.2)]);
      s += art.tireShape(px(tx), px(ty), rng.range(22, 28));
    }
    return s;
  }

  /** Tyre planters on a roof: a few tyres with something scraggy growing in them. */
  function tyreGarden(cx, cy, count = 6, spread = 1.6) {
    let s = '';
    for (let i = 0; i < count; i++) {
      const [x, y] = [cx + rng.jitter(spread), cy + rng.jitter(spread * 0.6)];
      castOf(ngon(x, y, 0.3, 10), 0.4);
      s += art.tireShape(px(x), px(y), rng.range(26, 32));
      s += circle(px(x), px(y), 12, { fill: '#4a3424' });
      for (let k = 0; k < 6; k++) s += circle(px(x) + rng.jitter(8), px(y) + rng.jitter(8), rng.range(3, 6), { fill: rng.pick(['#4a5a35', '#586a3c', '#3e4c2c']) });
    }
    return s;
  }

  /** A ladder up a roof edge or a wall: rails along `a`→`b`, rungs between them. */
  function ladder(a, b, { w = 0.46 } = {}) {
    const f = wallFrame(a, b);
    let s = '';
    for (const v of [-w / 2, w / 2]) s += path(`M${f.at(0, v).map((k) => round(k * M)).join(' ')}L${f.at(f.len, v).map((k) => round(k * M)).join(' ')}`, { fill: 'none', stroke: '#0b0b0c', 'stroke-width': 6 }) + path(`M${f.at(0, v).map((k) => round(k * M)).join(' ')}L${f.at(f.len, v).map((k) => round(k * M)).join(' ')}`, { fill: 'none', stroke: '#6a5a46', 'stroke-width': 3 });
    for (let u = 0.15; u < f.len; u += 0.3) s += path(`M${f.at(u, -w / 2).map((k) => round(k * M)).join(' ')}L${f.at(u, w / 2).map((k) => round(k * M)).join(' ')}`, { fill: 'none', stroke: '#2c241c', 'stroke-width': 3 });
    return s;
  }

  /* ------------------------------------------------------------------ *
   *  Doors                                                               *
   * ------------------------------------------------------------------ */

  /**
   * The rectangle cut through a wall for a door at (x, y) on the wall's outer face, `facing` as in `doorFrame`
   * (0 = the street lies south of the wall, 90 west, 180 north, 270 east). `back` m into the building, `front` m out.
   */
  function doorway(x, y, facing, { width = 1.1, back = 0.5, front = 0.24 } = {}) {
    const a = facing * DEG;
    const map = ([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)];
    // local +v points outward (to the street); u runs along the wall
    return [[-width / 2, -back], [width / 2, -back], [width / 2, front], [-width / 2, front]].map(map);
  }

  /** The step in front of a door: concrete treads out into the street. */
  function stoop(x, y, facing, { width = 1.7, depth = 0.7, steps = 2 } = {}) {
    const a = facing * DEG;
    let s = '';
    for (let i = 0; i < steps; i++) {
      const d = depth * ((i + 1) / steps);
      const quad = [[-width / 2, 0], [width / 2, 0], [width / 2, d], [-width / 2, d]].map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]);
      s = path(polyPath(quad), { fill: shade('#8a857b', -0.08 * (steps - i - 1)), stroke: '#14120f', 'stroke-width': 3 }) + s;
    }
    return s;
  }

  /* ------------------------------------------------------------------ *
   *  Vehicles (loose pieces: their shadow is part of them)                *
   * ------------------------------------------------------------------ */

  /** A cargo van seen from above, nose to +x. */
  function van(x, y, rot = 0, { len = 4.8, wid = 2.1, color = '#6a7a80', stripe } = {}) {
    const [L, D] = [px(len), px(wid)];
    const [hl, hd] = [L / 2, D / 2];
    let s = rect(-hl + 8, -hd + 12, L, D, { fill: '#000', opacity: 0.5, rx: 18, filter: 'url(#b4)' });
    for (const ux of [-hl * 0.62, hl * 0.52]) for (const side of [-1, 1]) s += rect(ux - 26, side * hd - (side > 0 ? 6 : 14), 52, 20, { fill: '#0e0e0f', stroke: '#050505', 'stroke-width': 2, rx: 6 });
    s += rect(-hl, -hd, L, D, { fill: color, stroke: '#0b0b0c', 'stroke-width': 4, rx: 18 });
    s += rect(-hl + 8, -hd + 8, L - 16, D - 16, { fill: 'none', stroke: '#fff', opacity: 0.1, 'stroke-width': 5, rx: 14 });
    s += rect(hl * 0.18, -hd + 10, hl * 0.74, D - 20, { fill: '#1d272b', stroke: '#0b0b0c', 'stroke-width': 3, rx: 12 });
    s += path(`M${round(hl * 0.22)} ${round(-hd + 16)}L${round(hl * 0.7)} ${round(-hd + 26)}`, { stroke: '#fff', opacity: 0.18, 'stroke-width': 5 });
    for (let u = -hl + 28; u < hl * 0.1; u += 38) s += line(u, -hd + 10, u, hd - 10, { stroke: '#000', opacity: 0.28, 'stroke-width': 3 });
    s += line(hl * 0.1, -hd + 6, hl * 0.1, hd - 6, { stroke: '#0b0b0c', 'stroke-width': 3 });
    if (stripe) s += rect(-hl + 14, -9, hl * 1.1, 18, { fill: stripe, opacity: 0.7, filter: 'url(#wearLight)' });
    s += path(blobPath(-hl * 0.4, hd * 0.2, 40, rng, { squash: 0.55, rot: 0.3 }), { fill: '#5a2c1a', opacity: 0.45, filter: 'url(#b8)' });
    s += rect(hl - 7, -hd + 12, 7, 18, { fill: '#e8dcb0', opacity: 0.7, rx: 2 }) + rect(hl - 7, hd - 30, 7, 18, { fill: '#e8dcb0', opacity: 0.7, rx: 2 });
    s += rect(-hl, -hd + 12, 6, 16, { fill: '#8a2a24', rx: 2 }) + rect(-hl, hd - 28, 6, 16, { fill: '#8a2a24', rx: 2 });
    s += rect(-hl + 6, -hd + 24, 32, D - 48, { fill: '#000', opacity: 0.1 });
    return place(px(x), px(y), rot, s);
  }

  /** A flatbed pickup: cab ahead, an open bed behind with whatever it was carrying. */
  function pickup(x, y, rot = 0, { len = 4.7, wid = 2, color = '#7a5a2c', load = 'scrap' } = {}) {
    const [L, D] = [px(len), px(wid)];
    const [hl, hd] = [L / 2, D / 2];
    let s = rect(-hl + 8, -hd + 12, L, D, { fill: '#000', opacity: 0.5, rx: 14, filter: 'url(#b4)' });
    for (const ux of [-hl * 0.6, hl * 0.55]) for (const side of [-1, 1]) s += rect(ux - 26, side * hd - (side > 0 ? 6 : 14), 52, 20, { fill: '#0e0e0f', stroke: '#050505', 'stroke-width': 2, rx: 6 });
    s += rect(-hl, -hd, L, D, { fill: color, stroke: '#0b0b0c', 'stroke-width': 4, rx: 14 });
    s += rect(-hl + 8, -hd + 8, hl * 1.1, D - 16, { fill: '#1b1612', stroke: '#0b0b0c', 'stroke-width': 3, rx: 4 });
    const pieces = [];
    for (let i = 0; i < 9; i++) {
      const [u, v] = [rng.range(-hl + 22, hl * 0.02), rng.range(-hd + 22, hd - 22)];
      pieces.push(load === 'scrap'
        ? place(u, v, rng.range(0, 180), rect(-rng.range(14, 26), -rng.range(8, 16), rng.range(28, 50), rng.range(16, 30), { fill: rng.pick(['#5d3a26', '#4d5351', '#565c59', '#6a4029']), stroke: '#0a0908', 'stroke-width': 2 }))
        : place(u, v, rng.range(0, 90), rect(-18, -14, 36, 28, { fill: rng.pick(['#7a6547', '#6b583e', '#83745c']), stroke: '#0e0b08', 'stroke-width': 2 })));
    }
    s += pieces.join('');
    s += rect(hl * 0.22, -hd + 6, hl * 0.72, D - 12, { fill: shade(color, -0.1), stroke: '#0b0b0c', 'stroke-width': 3, rx: 14 });
    s += rect(hl * 0.48, -hd + 14, hl * 0.4, D - 28, { fill: '#1d272b', stroke: '#0b0b0c', 'stroke-width': 3, rx: 8 });
    s += rect(hl * 0.22 + 10, -hd + 16, 26, D - 32, { fill: '#000', opacity: 0.22, rx: 6 });
    s += rect(hl - 7, -hd + 10, 7, 18, { fill: '#e8dcb0', opacity: 0.7, rx: 2 }) + rect(hl - 7, hd - 28, 7, 18, { fill: '#e8dcb0', opacity: 0.7, rx: 2 });
    return place(px(x), px(y), rot, s);
  }

  /** A low three-wheeled cargo trike, the town's workhorse. */
  function trike(x, y, rot = 0, { color = '#7a2c28' } = {}) {
    const [L, D] = [px(2.9), px(1.5)];
    const [hl, hd] = [L / 2, D / 2];
    let s = rect(-hl + 7, -hd + 10, L, D, { fill: '#000', opacity: 0.45, rx: 10, filter: 'url(#b4)' });
    s += rect(-hl + 8, -hd, 50, 22, { fill: '#0e0e0f', rx: 6 }) + rect(-hl + 8, hd - 22, 50, 22, { fill: '#0e0e0f', rx: 6 }) + rect(hl - 46, -11, 40, 22, { fill: '#0e0e0f', rx: 6 });
    s += rect(-hl + 10, -hd + 8, L * 0.56, D - 16, { fill: '#2a2622', stroke: '#0b0b0c', 'stroke-width': 3, rx: 4 });
    for (let i = 0; i < 4; i++) s += rect(-hl + 18 + rng.range(0, 60), -hd + 16 + rng.range(0, D - 52), rng.range(26, 44), rng.range(22, 34), { fill: rng.pick(['#7a6547', '#4e5a5c', '#6b583e']), stroke: '#0e0b08', 'stroke-width': 2 });
    s += rect(hl - L * 0.38, -hd + 14, L * 0.34, D - 28, { fill: color, stroke: '#0b0b0c', 'stroke-width': 3, rx: 12 });
    s += rect(hl - L * 0.2, -hd + 24, L * 0.1, D - 48, { fill: '#1d272b', rx: 4 });
    return place(px(x), px(y), rot, s);
  }

  /* ------------------------------------------------------------------ *
   *  Inside: fixtures that stay put                                      *
   * ------------------------------------------------------------------ */

  /** Pallet racking `x0,y0`–`x1,y1` (m): steel uprights, beams, boxes on the shelves seen from above. */
  function rack(x0, y0, x1, y1, { along = 'y', beam = '#b8602a', load = 0.82 } = {}) {
    const [w, h] = [px(x1 - x0), px(y1 - y0)];
    let s = rect(px(x0) + 8, px(y0) + 10, w, h, { fill: '#000', opacity: 0.42 });
    s += rect(px(x0), px(y0), w, h, { fill: '#26262a', stroke: '#0b0b0c', 'stroke-width': 3 });
    const bay = 1.15;
    const long = along === 'y' ? y1 - y0 : x1 - x0;
    const cells = Math.max(1, Math.round(long / bay));
    for (let i = 0; i < cells; i++) {
      const [a, b] = [(long * i) / cells, (long * (i + 1)) / cells];
      const [cx0, cy0, cw, ch] = along === 'y' ? [px(x0) + 5, px(y0 + a) + 4, w - 10, px(b - a) - 8] : [px(x0 + a) + 4, px(y0) + 5, px(b - a) - 8, h - 10];
      if (!rng.chance(load)) continue;
      const tone = rng.pick(['#7a6547', '#6b583e', '#83745c', '#4e5a5c', '#7a5a2c', '#5a4a3a']);
      s += rect(cx0, cy0, cw, ch, { fill: tone, stroke: '#0e0b08', 'stroke-width': 2.4 });
      s += rect(cx0 + 5, cy0 + 5, cw - 10, ch - 10, { fill: 'none', stroke: '#000', opacity: 0.25, 'stroke-width': 2 });
      s += along === 'y' ? line(cx0 + cw / 2, cy0 + 2, cx0 + cw / 2, cy0 + ch - 2, { stroke: '#d8c9a0', opacity: 0.4, 'stroke-width': 5 }) : line(cx0 + 2, cy0 + ch / 2, cx0 + cw - 2, cy0 + ch / 2, { stroke: '#d8c9a0', opacity: 0.4, 'stroke-width': 5 });
    }
    const rails = along === 'y' ? [[px(x0) + 1, px(y0), px(x0) + 1, px(y1)], [px(x1) - 1, px(y0), px(x1) - 1, px(y1)]] : [[px(x0), px(y0) + 1, px(x1), px(y0) + 1], [px(x0), px(y1) - 1, px(x1), px(y1) - 1]];
    for (const [a, b, c, d] of rails) s += line(a, b, c, d, { stroke: beam, 'stroke-width': 5 });
    for (let i = 0; i <= cells; i++) {
      const t = (long * i) / cells;
      s += along === 'y' ? rect(px(x0) - 2, px(y0 + t) - 4, w + 4, 8, { fill: '#2a2a2e', stroke: '#0b0b0c', 'stroke-width': 1.6 }) : rect(px(x0 + t) - 4, px(y0) - 2, 8, h + 4, { fill: '#2a2a2e', stroke: '#0b0b0c', 'stroke-width': 1.6 });
    }
    return s;
  }

  /** A flight of stairs in `x0,y0`–`x1,y1` going up towards `dir` ('n', 's', 'e', 'w'), rails both sides. */
  function stairsRun(x0, y0, x1, y1, dir = 'n') {
    const [w, h] = [px(x1 - x0), px(y1 - y0)];
    const vertical = dir === 'n' || dir === 's';
    let s = rect(px(x0), px(y0), w, h, { fill: '#5e5b56' });
    const steps = Math.round((vertical ? y1 - y0 : x1 - x0) / 0.3);
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * (vertical ? h : w);
      const tone = shade('#6c6862', ((dir === 'n' || dir === 'w' ? i : steps - i) / steps) * 0.16 - 0.06);
      s += vertical ? rect(px(x0), px(y0) + t, w, h / steps - 1.6, { fill: tone }) + line(px(x0), px(y0) + t + h / steps - 1, px(x1), px(y0) + t + h / steps - 1, { stroke: '#2a2724', 'stroke-width': 2 })
        : rect(px(x0) + t, px(y0), w / steps - 1.6, h, { fill: tone }) + line(px(x0) + t + w / steps - 1, px(y0), px(x0) + t + w / steps - 1, px(y1), { stroke: '#2a2724', 'stroke-width': 2 });
    }
    const rails = vertical ? [[px(x0) + 1, px(y0), px(x0) + 1, px(y1)], [px(x1) - 1, px(y0), px(x1) - 1, px(y1)]] : [[px(x0), px(y0) + 1, px(x1), px(y0) + 1], [px(x0), px(y1) - 1, px(x1), px(y1) - 1]];
    for (const [a, b, c, d] of rails) s += line(a, b, c, d, { stroke: '#0b0b0c', 'stroke-width': 6 }) + line(a, b, c, d, { stroke: '#8a9094', 'stroke-width': 3 });
    const arrow = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[dir];
    const [cx, cy] = [px((x0 + x1) / 2), px((y0 + y1) / 2)];
    s += path(`M${round(cx + arrow[0] * 26)} ${round(cy + arrow[1] * 26)}L${round(cx - arrow[1] * 14 - arrow[0] * 12)} ${round(cy + arrow[0] * 14 - arrow[1] * 12)}L${round(cx + arrow[1] * 14 - arrow[0] * 12)} ${round(cy - arrow[0] * 14 - arrow[1] * 12)}Z`, { fill: '#d8d2b8', opacity: 0.3 });
    return s;
  }

  /** A strip of letterboxes along a wall, `a` to `b`. */
  function mailboxes(a, b) {
    const f = wallFrame(a, b);
    let s = '';
    for (let u = 0.1; u < f.len - 0.2; u += 0.4) {
      const quad = [f.at(u, 0), f.at(u + 0.34, 0), f.at(u + 0.34, 0.2), f.at(u, 0.2)];
      s += path(polyPath(quad), { fill: shade(rng.pick(['#6a6e70', '#5a5f62', '#7a6a48', '#4a5a5c']), rng.jitter(0.06)), stroke: '#0b0b0c', 'stroke-width': 2 });
      const [mx, my] = f.at(u + 0.17, 0.1);
      s += circle(px(mx), px(my), 2, { fill: '#c0b48a' });
    }
    return s;
  }

  /** A fridge, cabinet or stove-sized box against a wall, `rot` turns it. */
  function appliance(x, y, w, h, { rot = 0, tone = '#c9ccc6', detail = 'fridge' } = {}) {
    const [pw, ph] = [px(w), px(h)];
    let s = rect(-pw / 2 + 7, -ph / 2 + 9, pw, ph, { fill: '#000', opacity: 0.42, rx: 4 });
    s += rect(-pw / 2, -ph / 2, pw, ph, { fill: tone, stroke: '#0b0b0c', 'stroke-width': 3, rx: 4 });
    s += rect(-pw / 2 + 5, -ph / 2 + 5, pw - 10, ph - 10, { fill: 'none', stroke: '#000', opacity: 0.16, 'stroke-width': 2.4, rx: 3 });
    if (detail === 'fridge') s += line(-pw / 2 + 6, 0, pw / 2 - 6, 0, { stroke: '#0b0b0c', opacity: 0.5, 'stroke-width': 2.4 }) + rect(pw / 2 - 16, -ph * 0.3, 6, ph * 0.2, { fill: '#5a5f62' });
    else if (detail === 'cabinet') for (let t = -ph / 2 + 12; t < ph / 2 - 6; t += 18) s += line(-pw / 2 + 5, t, pw / 2 - 5, t, { stroke: '#0b0b0c', opacity: 0.5, 'stroke-width': 2.4 });
    s += line(-pw / 2 + 3, -ph / 2 + 3, pw / 2 - 3, -ph / 2 + 3, { stroke: '#fff', opacity: 0.2, 'stroke-width': 2.4 });
    return place(px(x), px(y), rot, s);
  }

  /** An inspection pit `x0,y0`–`x1,y1`: dark depth, hazard rim, grating strips across a part of it, a ladder at one end. */
  function inspectionPit(x0, y0, x1, y1) {
    const [w, h] = [px(x1 - x0), px(y1 - y0)];
    let s = rect(px(x0) - 14, px(y0) - 14, w + 28, h + 28, { fill: 'url(#hazard)', opacity: 0.72, filter: 'url(#wearLight)' });
    s += rect(px(x0) - 6, px(y0) - 6, w + 12, h + 12, { fill: '#17171a', stroke: '#0b0b0c', 'stroke-width': 3 });
    s += rect(px(x0), px(y0), w, h, { fill: '#0a0a0b' });
    s += rect(px(x0), px(y0), w, h, { fill: '#000', opacity: 0.4, filter: 'url(#b8)' });
    s += rect(px(x0) + 4, px(y0) + 4, w - 8, 26, { fill: 'url(#grate)', opacity: 0.85 });
    for (let t = 0; t < 4; t++) s += line(px(x0) + 12 + t * (w - 24) / 3, px(y1) - 40, px(x0) + 12 + t * (w - 24) / 3, px(y1) - 4, { stroke: '#6a5a46', 'stroke-width': 3 });
    for (let t = 0; t < 4; t++) s += line(px(x0) + 12, px(y1) - 36 + t * 10, px(x1) - 12, px(y1) - 36 + t * 10, { stroke: '#6a5a46', 'stroke-width': 2.4 });
    s += path(blobPath(px((x0 + x1) / 2), px(y0 + (y1 - y0) * 0.45), 34, rng, { squash: 0.7 }), { fill: '#3a2a14', opacity: 0.4, filter: 'url(#b4)' });
    return s;
  }

  /** A pressed bale of scrap or plastic: strapped, rusty, loose pieces sticking out. */
  function bale(x, y, rot = 0, { tone } = {}) {
    const [w, h] = [px(rng.range(1.0, 1.25)), px(rng.range(0.75, 0.95))];
    const colour = tone ?? rng.pick(['#5d3a26', '#4d5351', '#6a4029', '#7a5a2c', '#3f5f66', '#66624f']);
    let s = rect(-w / 2 + 7, -h / 2 + 9, w, h, { fill: '#000', opacity: 0.45 });
    s += rect(-w / 2, -h / 2, w, h, { fill: colour, stroke: '#0a0908', 'stroke-width': 3 });
    for (let i = 0; i < 14; i++) {
      const [u, v] = [rng.range(-w / 2 + 6, w / 2 - 6), rng.range(-h / 2 + 6, h / 2 - 6)];
      s += line(u, v, u + rng.range(-22, 22), v + rng.range(-9, 9), { stroke: shade(colour, rng.jitter(0.25)), 'stroke-width': rng.range(2.4, 5), 'stroke-linecap': 'round' });
    }
    for (const k of [-0.28, 0.28]) s += line(-w / 2, h * k, w / 2, h * k, { stroke: '#101010', 'stroke-width': 4 }) + line(-w / 2, h * k, w / 2, h * k, { stroke: '#a8a094', 'stroke-width': 1.6, opacity: 0.6 });
    s += rect(-w / 2, -h / 2, w, h, { fill: 'url(#domeShade)', opacity: 0.5 });
    return place(px(x), px(y), rot, s);
  }

  /** A roll-up door leaf in a gap `a`→`b` (m): slats, a bottom bar, a handle. */
  function rollerLeaf(a, b, { color = '#7a8084' } = {}) {
    const [ax, ay, bx, by] = [px(a[0]), px(a[1]), px(b[0]), px(b[1])];
    const len = Math.hypot(bx - ax, by - ay);
    let s = rect(0, -9, len, 18, { fill: color, stroke: '#0b0b0c', 'stroke-width': 3 });
    for (let u = 12; u < len - 6; u += 14) s += line(u, -8, u, 8, { stroke: '#000', opacity: 0.42, 'stroke-width': 2.2 });
    s += rect(0, -9, len, 5, { fill: '#fff', opacity: 0.14 }) + rect(0, 5, len, 4, { fill: '#2a2e30' });
    s += rect(len / 2 - 14, -4, 28, 8, { fill: '#b7bcbe', stroke: '#0b0b0c', 'stroke-width': 1.6 });
    return place(ax, ay, Math.atan2(by - ay, bx - ax) / DEG, s);
  }

  return {
    takeRoofShadows, castOf, clipOf, toWorld,
    rack, stairsRun, mailboxes, appliance, inspectionPit, bale, rollerLeaf,
    slabs, asphalt, kerb, paint, zebra, manhole, drain,
    lampPost, pole, bench, planter, deadTree, monument, jerseyRow, jersey, bin,
    wallFrame, awning, balconies, signBoard, shelter, chainFence,
    roofSlab, roofTar, roofSawtooth, parapet, roofText, bulkhead, waterTank, skylight, solarArray, stack, extractor, roofShack, tyreGarden, ladder,
    doorway, stoop, van, pickup, trike,
  };
}
