/**
 * A small vector art kit for top-down battle maps in the salvaged-colony look: seeded randomness, polygons, SVG
 * filters and painters for corrugated roofs, dead colony modules, containers, junk, cables and neon.
 *
 * Layout is in metres, 1 m = `M` px (the system grid). Painters return SVG strings; the map script decides the
 * layer order. The light comes from the upper left, every cast shadow falls to the lower right.
 *
 * A map comes out as two layers: `ground`, opaque, under the tokens, and `roofs`, with transparency, over them. Light
 * fittings register on a layer through `fit`: how they glow at night, how they look switched off by day.
 */
export const M = 100;

const round = (n) => Math.round(n * 100) / 100;
const DEG = Math.PI / 180;

/* ------------------------------------------------------------------ *
 *  Randomness and colour                                              *
 * ------------------------------------------------------------------ */

/** Seeded generator (mulberry32) with the helpers the painters use. */
export function makeRng(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (a, b) => Math.floor(a + (b - a + 1) * next()),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (p) => next() < p,
    jitter: (v) => (next() * 2 - 1) * v,
    weighted(table) {
      const entries = Object.entries(table);
      let roll = next() * entries.reduce((sum, [, w]) => sum + w, 0);
      for (const [key, w] of entries) {
        roll -= w;
        if (roll <= 0) return key;
      }
      return entries[0][0];
    },
  };
}

const parseHex = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) => `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;

/** Blend two hex colours, `t` = 0 gives `a`. */
export function mix(a, b, t) {
  const [ca, cb] = [parseHex(a), parseHex(b)];
  return toHex(ca.map((c, i) => c + (cb[i] - c) * t));
}

/** Lighten (`amount` > 0) or darken a hex colour. */
export const shade = (hex, amount) => mix(hex, amount >= 0 ? '#ffffff' : '#000000', Math.abs(amount));

export const PALETTE = {
  rust: ['#5d3a26', '#6a4029', '#74482c', '#523423', '#7f4d2b', '#61392a'],
  zinc: ['#4d5351', '#565c59', '#464b4a', '#5f6460', '#515653'],
  paint: ['#3b5157', '#34504f', '#57322d', '#514e30', '#635732', '#434755', '#5a584f'],
  hull: ['#565d60', '#4c5457', '#5e6463', '#454d50'],
  tarp: ['#9c5a2e', '#66624f', '#4e5442', '#3a4c55', '#8f4c25'],
  container: ['#2f4753', '#6b3528', '#75602c', '#2f5046', '#50555a', '#5c3a26', '#373f4b'],
  bag: ['#101215', '#15181c', '#1b1f24', '#1a2528', '#201d1a'],
  crate: ['#7a5a36', '#6a4c2c', '#856340', '#5e4426'],
};

/* ------------------------------------------------------------------ *
 *  SVG strings                                                        *
 * ------------------------------------------------------------------ */

const attrs = (o = {}) => Object.entries(o)
  .filter(([, v]) => v !== undefined && v !== null)
  .map(([k, v]) => ` ${k}="${typeof v === 'number' ? round(v) : v}"`)
  .join('');

export const el = (tag, o, inner) => (inner === undefined ? `<${tag}${attrs(o)}/>` : `<${tag}${attrs(o)}>${inner}</${tag}>`);
export const rect = (x, y, width, height, o) => el('rect', { x, y, width, height, ...o });
export const circle = (cx, cy, r, o) => el('circle', { cx, cy, r, ...o });
export const ellipse = (cx, cy, rx, ry, o) => el('ellipse', { cx, cy, rx, ry, ...o });
export const line = (x1, y1, x2, y2, o) => el('line', { x1, y1, x2, y2, ...o });
export const path = (d, o) => el('path', { d, ...o });
export const g = (inner, o) => el('g', o ?? {}, inner);

/** Group placed at a point (px) and turned by `rot` degrees. */
export const place = (x, y, rot, inner, o) => g(inner, { transform: `translate(${round(x)} ${round(y)})${rot ? ` rotate(${round(rot)})` : ''}`, ...o });

/* ------------------------------------------------------------------ *
 *  Geometry (metres unless noted)                                     *
 * ------------------------------------------------------------------ */

/** Path data for a polygon given in metres. */
export const polyPath = (pts) => `M${pts.map(([x, y]) => `${round(x * M)} ${round(y * M)}`).join('L')}Z`;

/** Path data for an open polyline given in metres. */
export const linePath = (pts) => `M${pts.map(([x, y]) => `${round(x * M)} ${round(y * M)}`).join('L')}`;

export function pointInPoly([x, y], pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const closestOnSegment = ([x, y], [ax, ay], [bx, by]) => {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return [ax + t * dx, ay + t * dy];
};

/** The point of the polygon outline nearest to `p`. */
export function closestOnPoly(p, pts) {
  let best = null;
  let bestDist = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const q = closestOnSegment(p, pts[j], pts[i]);
    const dist = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (dist < bestDist) [best, bestDist] = [q, dist];
  }
  return best;
}

/** Distance from a point to the polygon outline. */
export function distToPoly(p, pts) {
  const [qx, qy] = closestOnPoly(p, pts);
  return Math.hypot(p[0] - qx, p[1] - qy);
}

/** A convex polygon cut in two along the line through `a` and `b`: the part on the line's left, the part on its right. */
export function splitPoly(pts, a, b) {
  const side = ([x, y]) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  const keep = (sign) => {
    const out = [];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const [sp, sq] = [side(p) * sign, side(q) * sign];
      if (sp >= 0) out.push(p);
      if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) {
        const t = sp / (sp - sq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    return out;
  };
  return [keep(-1), keep(1)];
}

/** A closed outline without the points that stray less than `tolerance` from the line past them (Douglas–Peucker). */
export function simplifyPoly(pts, tolerance) {
  const run = (list) => {
    const [first, last] = [list[0], list[list.length - 1]];
    let [worst, worstDist] = [0, 0];
    for (let i = 1; i < list.length - 1; i++) {
      const q = closestOnSegment(list[i], first, last);
      const dist = Math.hypot(list[i][0] - q[0], list[i][1] - q[1]);
      if (dist > worstDist) [worst, worstDist] = [i, dist];
    }
    if (worstDist <= tolerance) return [first];
    return [...run(list.slice(0, worst + 1)), ...run(list.slice(worst))];
  };
  const dists = pts.map((p) => Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]));
  const far = dists.indexOf(Math.max(...dists));
  return [...run(pts.slice(0, far + 1)), ...run([...pts.slice(far), pts[0]])];
}

/**
 * Outlines between filled and empty pixels of a bitmap: closed loops of pixel corners, empty side on the right. Pixels off
 * the bitmap count as filled.
 * @param {number} width
 * @param {number} height
 * @param {(x: number, y: number) => boolean} filled
 * @returns {number[][][]}
 */
export function traceOutlines(width, height, filled) {
  const at = (x, y) => x < 0 || y < 0 || x >= width || y >= height || filled(x, y);
  const key = (x, y) => y * (width + 1) + x;
  const leaving = new Map();
  const link = (ax, ay, bx, by) => {
    const from = key(ax, ay);
    if (!leaving.has(from)) leaving.set(from, []);
    leaving.get(from).push(key(bx, by));
  };
  for (let y = 0; y <= height; y++) {
    for (let x = 0; x <= width; x++) {
      const here = at(x, y);
      const [west, north] = [at(x - 1, y), at(x, y - 1)];
      if (y < height && here !== west) {
        if (here) link(x, y, x, y + 1);
        else link(x, y + 1, x, y);
      }
      if (x < width && here !== north) {
        if (here) link(x + 1, y, x, y);
        else link(x, y, x + 1, y);
      }
    }
  }
  const loops = [];
  for (const start of leaving.keys()) {
    while (leaving.get(start)?.length) {
      const loop = [];
      let corner = start;
      do {
        loop.push([corner % (width + 1), Math.floor(corner / (width + 1))]);
        corner = leaving.get(corner).pop();
      } while (corner !== start);
      loops.push(loop);
    }
  }
  return loops;
}

/** Break the polygon's edges into short runs shifted in and out, like sheets of different lengths. */
export function steppedEdge(pts, rng, { amp = 0.14, min = 0.8, max = 2.4 } = {}) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    const len = Math.hypot(bx - ax, by - ay);
    const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
    const [nx, ny] = [-uy, ux];
    let t = 0;
    while (t < len - 1e-6) {
      let run = Math.min(rng.range(min, max), len - t);
      if (len - t - run < min * 0.5) run = len - t;
      const off = t === 0 || t + run >= len - 1e-6 ? 0 : rng.jitter(amp);
      out.push([ax + ux * t + nx * off, ay + uy * t + ny * off], [ax + ux * (t + run) + nx * off, ay + uy * (t + run) + ny * off]);
      t += run;
    }
  }
  return out;
}

/** Closed smooth blob around a point (px), path data. */
export function blobPath(cx, cy, r, rng, { points = 8, wobble = 0.28, squash = 1, rot = 0 } = {}) {
  const pts = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const rad = r * (1 + rng.jitter(wobble));
    const [lx, ly] = [Math.cos(a) * rad, Math.sin(a) * rad * squash];
    pts.push([cx + lx * Math.cos(rot) - ly * Math.sin(rot), cy + lx * Math.sin(rot) + ly * Math.cos(rot)]);
  }
  let d = `M${round(pts[0][0])} ${round(pts[0][1])}`;
  for (let i = 0; i < points; i++) {
    const [p0, p1, p2, p3] = [pts[(i + points - 1) % points], pts[i], pts[(i + 1) % points], pts[(i + 2) % points]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${round(c1[0])} ${round(c1[1])} ${round(c2[0])} ${round(c2[1])} ${round(p2[0])} ${round(p2[1])}`;
  }
  return `${d}Z`;
}

/** Split a rectangle into jittered blocks (metres): the owners' patchwork of a slum roofscape. */
export function splitBlocks(x, y, w, h, rng, { min = 2.6, max = 6.5 } = {}, out = []) {
  if (w <= max && h <= max && (rng.chance(0.55) || (w < min * 2 && h < min * 2))) {
    out.push({ x, y, w, h });
    return out;
  }
  const vertical = w === h ? rng.chance(0.5) : w > h;
  const span = vertical ? w : h;
  const cut = span * rng.range(0.36, 0.64);
  if (vertical) {
    splitBlocks(x, y, cut, h, rng, { min, max }, out);
    splitBlocks(x + cut, y, w - cut, h, rng, { min, max }, out);
  } else {
    splitBlocks(x, y, w, cut, rng, { min, max }, out);
    splitBlocks(x, y + cut, w, h - cut, rng, { min, max }, out);
  }
  return out;
}

/* ------------------------------------------------------------------ *
 *  Stroke font: stencils, hull marks, neon tubes                      *
 * ------------------------------------------------------------------ */

const GLYPHS = {
  А: ['0,6 0,2 2,0 4,2 4,6', '0,4 4,4'],
  Б: ['4,0 0,0 0,6 3,6 4,5 4,4 3,3 0,3'],
  В: ['0,3 3,3 4,2 4,1 3,0 0,0 0,6 3,6 4,5 4,4 3,3'],
  Г: ['4,0 0,0 0,6'],
  Д: ['0,6.6 0,5 4,5 4,6.6', '0.6,5 1.6,0 3.4,0 3.4,5'],
  Е: ['4,0 0,0 0,6 4,6', '0,3 3,3'],
  З: ['0,0 3,0 4,1 4,2 3,3 1,3', '3,3 4,4 4,5 3,6 0,6'],
  И: ['0,0 0,6 4,0 4,6'],
  К: ['0,0 0,6', '4,0 0,3 4,6'],
  Л: ['0,6 1,5 1.6,0 4,0 4,6'],
  М: ['0,6 0,0 2,3 4,0 4,6'],
  Н: ['0,0 0,6', '4,0 4,6', '0,3 4,3'],
  О: ['1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0'],
  П: ['0,6 0,0 4,0 4,6'],
  Р: ['0,6 0,0 3,0 4,1 4,2 3,3 0,3'],
  С: ['4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5'],
  Т: ['0,0 4,0', '2,0 2,6'],
  У: ['0,0 2,3', '4,0 1,6'],
  Х: ['0,0 4,6', '4,0 0,6'],
  Ч: ['0,0 0,2 1,3 4,3', '4,0 4,6'],
  Ш: ['0,0 0,6 4,6 4,0', '2,0 2,6'],
  Я: ['4,6 4,0 1,0 0,1 0,2 1,3 4,3', '2,3 0,6'],
  Ж: ['2,0 2,6', '0,0 2,3 4,0', '0,6 2,3 4,6', '0,3 4,3'],
  Й: ['0,0 0,6 4,0 4,6', '1,-1.4 2,-0.6 3,-1.4'],
  Ф: ['2,0 2,6', '1,1 3,1 4,2 4,3 3,4 1,4 0,3 0,2 1,1'],
  Ц: ['0,0 0,5 4,5 4,0', '4,5 4,6.6'],
  Щ: ['0,0 0,5 4,5 4,0', '2,0 2,5', '4,5 4,6.6'],
  Ъ: ['0,0 1,0 1,6 3,6 4,5 4,4 3,3 1,3'],
  Ы: ['0,0 0,6 2.6,6 3.2,5.4 3.2,3.6 2.6,3 0,3', '4.2,0 4.2,6'],
  Ь: ['0,0 0,6 3,6 4,5 4,4 3,3 0,3'],
  Э: ['0,1 1,0 3,0 4,1 4,5 3,6 1,6 0,5', '1.4,3 4,3'],
  Ю: ['0,0 0,6', '0,3 1,3', '1.8,1 2.6,0 3.6,0 4.4,1 4.4,5 3.6,6 2.6,6 1.8,5 1.8,1'],
  Ё: ['4,0 0,0 0,6 4,6', '0,3 3,3', '1,-1.3 1.2,-1.3', '2.8,-1.3 3,-1.3'],
  0: ['1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0', '1,5 3,1'],
  1: ['1,1 2,0 2,6', '1,6 3,6'],
  2: ['0,1 1,0 3,0 4,1 4,2 0,6 4,6'],
  3: ['0,0 4,0 2,2 3,2 4,3 4,5 3,6 1,6 0,5'],
  4: ['3,6 3,0 0,4 4,4'],
  5: ['4,0 0,0 0,3 3,3 4,4 4,5 3,6 0,6'],
  6: ['3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,4 3,3 0,3'],
  7: ['0,0 4,0 1,6'],
  8: ['1,0 3,0 4,1 4,2 3,3 1,3 0,2 0,1 1,0', '1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3'],
  9: ['1,6 3,6 4,5 4,1 3,0 1,0 0,1 0,2 1,3 4,3'],
  '-': ['1,3 3,3'],
  '/': ['0,6 4,0'],
  '.': ['1.8,6 2.2,6'],
};
const LATIN_ALIAS = { A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х', Y: 'У' };
const GLYPH_ADVANCE = 5.4;

/** Path data for a line of stroke-font text, top left at (x, y) px, letter height `h` px; also its width. */
export function textPath(text, x, y, h) {
  const unit = h / 6;
  let cursor = x;
  let d = '';
  for (const raw of text.toUpperCase()) {
    const strokes = GLYPHS[LATIN_ALIAS[raw] ?? raw] ?? [];
    for (const stroke of strokes) {
      const pts = stroke.split(' ').map((p) => p.split(',').map(Number));
      d += `M${pts.map(([px, py]) => `${round(cursor + px * unit)} ${round(y + py * unit)}`).join('L')}`;
    }
    cursor += GLYPH_ADVANCE * unit;
  }
  return { d, width: cursor - x - (GLYPH_ADVANCE - 4) * unit };
}

/* ------------------------------------------------------------------ *
 *  Shared defs                                                        *
 * ------------------------------------------------------------------ */

const noiseFilter = (id, W, H, inner) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">${inner}</filter>`;
const blurFilter = (id, sd, pad = 40) => `<filter id="${id}" x="-${pad}%" y="-${pad}%" width="${100 + pad * 2}%" height="${100 + pad * 2}%"><feGaussianBlur stdDeviation="${sd}"/></filter>`;

function baseDefs(W, H) {
  return [
    // ground: broad damp stains, dirt and grit over the whole floor
    noiseFilter('groundWeather', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.0065" numOctaves="4" seed="31" result="n1"/>
      <feColorMatrix in="n1" type="matrix" values="0 0 0 0 0.08  0 0 0 0 0.07  0 0 0 0 0.07  1.7 0 0 0 -0.8" result="damp"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="4" seed="32" result="n2"/>
      <feColorMatrix in="n2" type="matrix" values="0 0 0 0 0.2  0 0 0 0 0.15  0 0 0 0 0.1  0 1.9 0 0 -0.92" result="dirt"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="33" result="n3"/>
      <feColorMatrix in="n3" type="matrix" values="0 0 0 0 0.03  0 0 0 0 0.03  0 0 0 0 0.03  0 0 1.0 0 -0.45" result="grit"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="damp"/><feMergeNode in="dirt"/><feMergeNode in="grit"/></feMerge>`),
    // props: same wobble, lighter ageing
    noiseFilter('propWeather', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="14" result="wob"/>
      <feDisplacementMap in="SourceGraphic" in2="wob" scale="4" xChannelSelector="R" yChannelSelector="G" result="src"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="4" seed="41" result="n1"/>
      <feColorMatrix in="n1" type="matrix" values="0 0 0 0 0.34  0 0 0 0 0.18  0 0 0 0 0.09  2.0 0 0 0 -1.05" result="rust"/>
      <feComposite in="rust" in2="src" operator="in" result="clipped"/>
      <feMerge><feMergeNode in="src"/><feMergeNode in="clipped"/></feMerge>`),
    // red dust, a patchy film over everything
    noiseFilter('dustVeil', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.013 0.02" numOctaves="4" seed="51" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.68  0 0 0 0 0.36  0 0 0 0 0.2  1.3 0 0 0 -0.38"/>`),
    // red dust lying thick: crisp-edged drifts with grain in them
    noiseFilter('dustBank', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.012 0.019" numOctaves="5" seed="52" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.72  0 0 0 0 0.41  0 0 0 0 0.24  6 0 0 0 -2.5" result="bank"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed="53" result="g"/>
      <feColorMatrix in="g" type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.2  0 0 0 0 0.11  0 0 1.3 0 -0.55" result="grain"/>
      <feComposite in="grain" in2="bank" operator="in" result="grit"/>
      <feMerge><feMergeNode in="bank"/><feMergeNode in="grit"/></feMerge>`),
    // the same film on whatever stands on the ground, only where it stands
    noiseFilter('propDust', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.013 0.02" numOctaves="4" seed="51" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.68  0 0 0 0 0.36  0 0 0 0 0.2  0.52 0 0 0 -0.15" result="film"/>
      <feComposite in="film" in2="SourceGraphic" operator="in" result="on"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="on"/></feMerge>`),
    // old paint on the ground, eaten away
    noiseFilter('wear', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.028 0.05" numOctaves="4" seed="9" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 4 0 -1.4" result="m"/>
      <feComposite in="SourceGraphic" in2="m" operator="in"/>`),
    `<filter id="wearSmall" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.07" numOctaves="3" seed="19" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 4 0 -1.5" result="m"/>
      <feComposite in="SourceGraphic" in2="m" operator="in"/></filter>`,
    `<filter id="wearLight" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="23" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 4 0 -0.9" result="m"/>
      <feComposite in="SourceGraphic" in2="m" operator="in"/></filter>`,
    blurFilter('b2', 2), blurFilter('b4', 4), blurFilter('b8', 8), blurFilter('b16', 16), blurFilter('b32', 32),
    noiseFilter('shadowBlur', W, H, '<feGaussianBlur stdDeviation="9"/>'),
    noiseFilter('aoBlur', W, H, '<feGaussianBlur stdDeviation="26"/>'),
    noiseFilter('wireBlur', W, H, '<feGaussianBlur stdDeviation="3"/>'),
    '<filter id="ds" x="-20%" y="-20%" width="150%" height="150%"><feDropShadow dx="7" dy="9" stdDeviation="5" flood-color="#000" flood-opacity=".6"/></filter>',
    `<pattern id="corr" width="13" height="40" patternUnits="userSpaceOnUse">
      <rect width="3" height="40" fill="#fff" opacity=".15"/><rect x="3" width="3" height="40" fill="#fff" opacity=".05"/>
      <rect x="7" width="3" height="40" fill="#000" opacity=".2"/><rect x="10" width="3" height="40" fill="#000" opacity=".34"/></pattern>`,
    `<pattern id="grate" width="15" height="15" patternUnits="userSpaceOnUse">
      <rect width="15" height="15" fill="#0e1012"/><path d="M0 0H15M0 0V15" stroke="#50565a" stroke-width="3.4"/></pattern>`,
    `<pattern id="tread" width="30" height="30" patternUnits="userSpaceOnUse">
      <rect width="30" height="30" fill="#3f4243"/><path d="M4 8l8 -4M18 8l8 4M4 22l8 4M18 22l8 -4" stroke="#6a6e6e" stroke-width="3" stroke-linecap="round"/></pattern>`,
    `<pattern id="hazard" width="48" height="48" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="48" height="48" fill="#b8932a"/><rect width="24" height="48" fill="#17171a"/></pattern>`,
    `<pattern id="solar" width="30" height="30" patternUnits="userSpaceOnUse">
      <rect width="30" height="30" fill="#14233c"/><path d="M0 0H30M0 0V30" stroke="#8fa3b5" stroke-width="1.3" opacity=".55"/></pattern>`,
    `<pattern id="chain" width="16" height="16" patternUnits="userSpaceOnUse">
      <path d="M0 8L8 0L16 8L8 16Z" fill="none" stroke="#7a8084" stroke-width="1.6"/></pattern>`,
    `<linearGradient id="sheetRust" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3b1c0c" stop-opacity="0"/><stop offset="1" stop-color="#2c1408" stop-opacity=".72"/></linearGradient>`,
    `<radialGradient id="bagShine" cx=".5" cy=".5" r=".6" fx=".32" fy=".26">
      <stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset=".4" stop-color="#fff" stop-opacity=".01"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient>`,
    `<radialGradient id="domeShade" cx=".5" cy=".5" r=".52" fx=".36" fy=".3">
      <stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".5" stop-color="#000" stop-opacity=".08"/><stop offset=".86" stop-color="#000" stop-opacity=".45"/><stop offset="1" stop-color="#000" stop-opacity=".82"/></radialGradient>`,
    `<linearGradient id="pipeShine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset=".32" stop-color="#fff" stop-opacity=".24"/><stop offset=".6" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".72"/></linearGradient>`,
  ].join('');
}

/** What depends on the sky: puddles show it, soot that disappears in the dark is too black in the sun. */
const SKY = {
  night: { water: ['#37454f', '#20292f', '#141a1f'], soot: '0 0 0 0 0.05  0 0 0 0 0.045  0 0 0 0 0.045  0 1.25 0 0 -0.58' },
  day: { water: ['#6e5546', '#4c3a30', '#382a23'], soot: '0 0 0 0 0.2  0 0 0 0 0.14  0 0 0 0 0.11  0 0.8 0 0 -0.4' },
};

function skyDefs(time, W, H) {
  const { water, soot } = SKY[time];
  return `<linearGradient id="water" x1="0" y1="0" x2="1" y2="1">${water.map((c, i) => `<stop offset="${i / 2}" stop-color="${c}"/>`).join('')}</linearGradient>`
    // structures: a wobble that kills ruler-straight edges, then rust blooms, soot and fine pitting
    + noiseFilter('roofWeather', W, H, `
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="11" result="wob"/>
      <feDisplacementMap in="SourceGraphic" in2="wob" scale="5" xChannelSelector="R" yChannelSelector="G" result="src"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.009 0.026" numOctaves="4" seed="4" result="n1"/>
      <feColorMatrix in="n1" type="matrix" values="0 0 0 0 0.37  0 0 0 0 0.18  0 0 0 0 0.09  2.2 0 0 0 -1.12" result="rust"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.013" numOctaves="4" seed="21" result="n2"/>
      <feColorMatrix in="n2" type="matrix" values="${soot}" result="soot"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="5" result="n3"/>
      <feColorMatrix in="n3" type="matrix" values="0 0 0 0 0.03  0 0 0 0 0.03  0 0 0 0 0.03  0 0 0.9 0 -0.4" result="pit"/>
      <feMerge result="over"><feMergeNode in="rust"/><feMergeNode in="soot"/><feMergeNode in="pit"/></feMerge>
      <feComposite in="over" in2="src" operator="in" result="clipped"/>
      <feMerge><feMergeNode in="src"/><feMergeNode in="clipped"/></feMerge>`);
}

/* ------------------------------------------------------------------ *
 *  The kit                                                            *
 * ------------------------------------------------------------------ */

/**
 * @param {object} options
 * @param {number} options.width   map width in metres
 * @param {number} options.height  map height in metres
 * @param {number} [options.seed]
 */
export function createArt({ width, height, seed = 1 }) {
  const W = width * M;
  const H = height * M;
  const rng = makeRng(seed);
  const defs = [baseDefs(W, H)];
  let idCounter = 0;
  const uid = (prefix) => `${prefix}${++idCounter}`;

  /** Overhead things (cables, laundry) collect here: their shadows land on everything under them. */
  const over = { shadow: [], body: [] };
  /** Light sources: `night` opens the darkness, `tint` colours the pool. Filled by the painters and the map. */
  const lights = [];
  /** Things that glow through the dark (neon, bulbs, fire), by layer, and the same hardware by day. */
  const glow = { ground: [], roofs: [] };
  const unlit = { ground: [], roofs: [] };
  const fit = (layer, lit, off) => {
    glow[layer].push(lit);
    unlit[layer].push(off);
  };

  const addLight = (x, y, r, color, { strength = 0.8, tint = 0.3 } = {}) => lights.push({ x, y, r, color, strength, tint });

  /* ---------- roofs ---------- */

  function sheet(u, v, sw, sl, color, rot) {
    const nails = line(7, sl - 9, sw - 7, sl - 9, { stroke: '#140c08', 'stroke-width': 3.2, 'stroke-dasharray': '0.1 15', 'stroke-linecap': 'round' });
    return place(u, v, rot, rect(5, 7, sw, sl, { fill: '#000', opacity: 0.42 })
      + rect(0, 0, sw, sl, { fill: color })
      + rect(0, 0, sw, sl, { fill: 'url(#corr)' })
      + rect(0, sl * 0.55, sw, sl * 0.45, { fill: 'url(#sheetRust)' })
      + nails);
  }

  function roofCorrugated(px, py, pw, ph) {
    const across = rng.chance(0.5);
    const palette = rng.pick([PALETTE.rust, PALETTE.rust, PALETTE.zinc, [...PALETTE.rust, ...PALETTE.zinc], [...PALETTE.rust, ...PALETTE.paint]]);
    const [ex, ey] = across ? [ph / 2 + 130, pw / 2 + 130] : [pw / 2 + 130, ph / 2 + 130];
    const sw = rng.range(92, 128);
    const sl = rng.range(190, 300);
    const sheets = [];
    for (let u = -ex; u < ex; u += sw - 9) {
      for (let v = -ey + rng.range(-sl, 0); v < ey; v += sl - 22) {
        sheets.push(sheet(u + rng.jitter(3), v, sw, sl + rng.jitter(26), shade(rng.pick(palette), rng.jitter(0.13)), rng.jitter(1.3)));
      }
    }
    return rect(px, py, pw, ph, { fill: shade(rng.pick(palette), -0.4) })
      + place(px + pw / 2, py + ph / 2, (across ? 90 : 0) + rng.jitter(2.4), sheets.join(''));
  }

  function roofPlates(px, py, pw, ph) {
    const base = rng.pick(PALETTE.hull);
    let inner = rect(px, py, pw, ph, { fill: shade(base, -0.55) });
    let y = py - rng.range(0, 60);
    while (y < py + ph) {
      const rowH = rng.range(110, 210);
      let x = px - rng.range(0, 90);
      while (x < px + pw) {
        const plateW = rng.range(130, 260);
        const tone = rng.chance(0.2) ? rng.pick(PALETTE.rust) : shade(base, rng.jitter(0.2) - 0.14);
        const [ix, iy, iw, ih] = [x + 2, y + 2, plateW - 4, rowH - 4];
        inner += rect(ix + 3, iy + 4, iw, ih, { fill: '#000', opacity: 0.4 });
        inner += rect(ix, iy, iw, ih, { fill: tone, rx: 3 });
        inner += rect(ix + 9, iy + 9, iw - 18, ih - 18, { fill: 'none', stroke: '#0c0a08', 'stroke-opacity': 0.7, 'stroke-width': 4, 'stroke-dasharray': '0.1 22', 'stroke-linecap': 'round' });
        if (rng.chance(0.14)) inner += rect(ix + 10, iy + ih - 34, iw - 20, 22, { fill: 'url(#hazard)', opacity: 0.6, filter: 'url(#wearSmall)' });
        x += plateW;
      }
      y += rowH;
    }
    return inner;
  }

  function roofTarp(px, py, pw, ph) {
    const color = rng.pick(PALETTE.tarp);
    let folds = '';
    for (let i = 0; i < 7; i++) {
      const [x1, y1] = [px + rng.range(0, pw), py];
      const [x2, y2] = [px + rng.range(0, pw), py + ph];
      folds += path(`M${round(x1)} ${round(y1)}Q${round(px + rng.range(0, pw))} ${round(py + ph / 2)} ${round(x2)} ${round(y2)}`, {
        fill: 'none', stroke: i % 2 ? '#000' : '#fff', 'stroke-opacity': i % 2 ? 0.34 : 0.12, 'stroke-width': rng.range(10, 28),
      });
    }
    let ropes = '';
    for (let i = 0; i < 3; i++) {
      const y = py + ph * rng.range(0.15, 0.85);
      ropes += line(px, y, px + pw, y + rng.jitter(50), { stroke: '#1a1610', 'stroke-width': 4, opacity: 0.8 });
    }
    let weights = '';
    for (let i = 0, n = rng.int(2, 4); i < n; i++) weights += tireShape(px + rng.range(40, pw - 40), py + rng.range(40, ph - 40), rng.range(30, 38));
    let cloth = rect(px, py, pw, ph, { fill: color });
    if (color === '#9c5a2e' || color === '#8f4c25') { // drop parachutes: the settlement's oldest fabric
      for (let x = px + 34; x < px + pw; x += 148) cloth += rect(x, py, 74, ph, { fill: '#6f6a5c' });
    }
    return cloth + g(folds, { filter: 'url(#b8)' }) + ropes + weights;
  }

  function roofSolar(px, py, pw, ph) {
    let inner = rect(px, py, pw, ph, { fill: '#2a2c2e' });
    for (let y = py + 10; y < py + ph; y += 172) {
      for (let x = px + 10; x < px + pw; x += 112) {
        if (rng.chance(0.14)) continue;
        inner += rect(x, y, 104, 164, { fill: 'url(#solar)', stroke: '#6f7478', 'stroke-width': 3 });
        inner += rect(x, y, 104, 164, { fill: '#7fb4d8', opacity: rng.range(0.02, 0.12) });
        if (rng.chance(0.35)) inner += crackPx(x + rng.range(10, 90), y + rng.range(10, 150), rng.range(0, 360), rng.range(50, 110), '#c9d5df', 1.3);
      }
    }
    return inner;
  }

  function roofSalvage(px, py, pw, ph) {
    const base = rng.pick(PALETTE.hull);
    const vertical = ph > pw;
    let inner = rect(px, py, pw, ph, { fill: shade(base, -0.12) });
    const step = rng.range(70, 120);
    const span = vertical ? ph : pw;
    for (let t = rng.range(10, 60); t < span; t += step) {
      inner += vertical
        ? line(px, py + t, px + pw, py + t, { stroke: '#101214', 'stroke-width': 4, opacity: 0.7 })
        : line(px + t, py, px + t, py + ph, { stroke: '#101214', 'stroke-width': 4, opacity: 0.7 });
    }
    const band = rng.pick(['#7a2c28', '#2b5f73', '#b8932a']);
    inner += vertical
      ? rect(px + pw * 0.3, py, pw * 0.16, ph, { fill: band, opacity: 0.65 })
      : rect(px, py + ph * 0.3, pw, ph * 0.16, { fill: band, opacity: 0.65 });
    if (rng.chance(0.5)) {
      const { d } = textPath(rng.pick(['СЕЛЕН-4', 'К-07', 'ГРУЗ', 'ОТСЕК 3', '2/7']), px + 26, py + ph * 0.62, 56);
      inner += path(d, { fill: 'none', stroke: '#14181b', 'stroke-width': 9, opacity: 0.6 });
    }
    return inner;
  }

  const ROOF_STYLES = { corrugated: roofCorrugated, plates: roofPlates, tarp: roofTarp, solar: roofSolar, salvage: roofSalvage };

  /** One owner's patch of roof, in metres. */
  function roofBlock({ x, y, w, h, style }) {
    const [px, py, pw, ph] = [x * M, y * M, w * M, h * M];
    const kind = style ?? rng.weighted({ corrugated: 6, plates: 2.6, tarp: 1.1, solar: 0.5, salvage: 1.3 });
    const clip = uid('rb');
    defs.push(`<clipPath id="${clip}"><rect x="${round(px + 3)}" y="${round(py + 3)}" width="${round(pw - 6)}" height="${round(ph - 6)}"/></clipPath>`);
    return rect(px + 12, py + 16, pw, ph, { fill: '#040405', opacity: 0.6 }) + g(ROOF_STYLES[kind](px, py, pw, ph), { 'clip-path': `url(#${clip})` });
  }

  /* ---------- big modules ---------- */

  /** A shipping container, centred at (x, y) m. */
  function container({ x, y, len = 6, rot = 0, color, label }) {
    const paint = color ?? rng.pick(PALETTE.container);
    const [L, D] = [len * M, 2.44 * M];
    const [hl, hd] = [L / 2, D / 2];
    let s = rect(-hl, -hd, L, D, { fill: paint, stroke: '#0c0c0d', 'stroke-width': 4 });
    s += rect(-hl + 12, -hd + 12, L - 24, D - 24, { fill: 'url(#corr)', transform: `rotate(0)` });
    for (let i = 0, n = rng.int(1, 3); i < n; i++) {
      s += path(blobPath(rng.range(-hl + 60, hl - 60), rng.jitter(hd - 50), rng.range(30, 70), rng, { squash: 0.6 }), { fill: '#000', opacity: 0.3, filter: 'url(#b8)' });
    }
    s += rect(-hl + 5, -hd + 5, L - 10, D - 10, { fill: 'none', stroke: shade(paint, 0.22), 'stroke-width': 7, opacity: 0.7 });
    s += rect(-hl + 12, -hd + 12, L - 24, D - 24, { fill: 'none', stroke: '#000', 'stroke-width': 3, opacity: 0.5 });
    for (const [cx, cy] of [[-hl, -hd], [hl - 22, -hd], [-hl, hd - 22], [hl - 22, hd - 22]]) s += rect(cx, cy, 22, 22, { fill: shade(paint, -0.45), stroke: '#0a0a0a', 'stroke-width': 2 });
    const mark = label ?? rng.pick(['CD-4471', 'ТК-209', 'СЕЛЕН', 'CD-1180', 'ТК-77', 'ГРУЗ 12']);
    const text = textPath(mark, -hl + 50, -36, 72);
    s += path(text.d, { fill: 'none', stroke: '#e6dfc8', 'stroke-width': 9, opacity: 0.5, filter: 'url(#wearSmall)' });
    return place(x * M, y * M, rot, s);
  }

  /** A long colony habitat lying on its side. */
  function habModule({ x, y, len, dia, rot = 0, paint = '#8e969a', stripe = '#2b5f73', label, labelAt, ribStep = 2.2, hatches = 2 }) {
    const [L, D] = [len * M, dia * M];
    const [hl, hd] = [L / 2, D / 2];
    const rad = rot * DEG;
    const facing = -Math.sin(rad) * -0.6 + Math.cos(rad) * -0.8; // > 0: local +y faces the light
    const hi = 0.5 + 0.24 * facing;
    const shadeId = uid('cyl');
    defs.push(`<linearGradient id="${shadeId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity=".8"/><stop offset="${round(hi - 0.22)}" stop-color="#000" stop-opacity=".24"/>
      <stop offset="${round(hi)}" stop-color="#fff" stop-opacity=".17"/><stop offset="${round(hi + 0.22)}" stop-color="#000" stop-opacity=".28"/>
      <stop offset="1" stop-color="#000" stop-opacity=".86"/></linearGradient>`);
    const clip = uid('hm');
    const capR = D * 0.3;
    defs.push(`<clipPath id="${clip}"><rect x="${round(-hl)}" y="${round(-hd)}" width="${round(L)}" height="${round(D)}" rx="${round(capR)}" ry="${round(hd)}"/></clipPath>`);

    let hull = rect(-hl, -hd, L, D, { fill: paint });
    const step = ribStep * M;
    const rows = [-hd, -hd * 0.62, -hd * 0.26, hd * 0.26, hd * 0.62, hd];
    for (let bx = -hl; bx < hl; bx += step) {
      for (let r = 0; r < rows.length - 1; r++) {
        const roll = rng.next();
        const [py, ph] = [rows[r], rows[r + 1] - rows[r]];
        if (roll < 0.05) hull += rect(bx + 6, py + 3, step - 12, ph - 6, { fill: rng.pick(PALETTE.rust) });
        else if (roll < 0.09) hull += rect(bx + 6, py + 3, step - 12, ph - 6, { fill: rng.pick(PALETTE.zinc) });
        else hull += rect(bx + 6, py + 3, step - 12, ph - 6, { fill: roll < 0.6 ? '#000' : '#fff', opacity: rng.range(0.02, 0.13) });
      }
    }
    if (stripe) {
      hull += rect(-hl, -hd * 0.13, L, hd * 0.26, { fill: stripe, opacity: 0.85 });
      hull += rect(-hl, -hd * 0.2, L, hd * 0.035, { fill: stripe, opacity: 0.7 });
      hull += rect(-hl, hd * 0.165, L, hd * 0.035, { fill: stripe, opacity: 0.7 });
    }
    for (const seam of rows.slice(1, -1)) hull += line(-hl, seam, hl, seam, { stroke: '#0e1012', 'stroke-width': 3.5, opacity: 0.75 });
    for (let bx = -hl + step; bx < hl - 10; bx += step) {
      hull += rect(bx - 11, -hd, 22, D, { fill: shade(paint, -0.34) });
      hull += line(bx - 8, -hd, bx - 8, hd, { stroke: '#fff', 'stroke-opacity': 0.26, 'stroke-width': 2.5 });
      hull += line(bx + 11, -hd, bx + 11, hd, { stroke: '#000', 'stroke-opacity': 0.75, 'stroke-width': 4 });
      hull += line(bx, -hd, bx, hd, { stroke: '#060606', 'stroke-opacity': 0.75, 'stroke-width': 4.4, 'stroke-dasharray': '0.1 19', 'stroke-linecap': 'round' });
    }
    if (label) { // on the flank that faces the light, the other one is too dark to read
      const size = hd * 0.5;
      const { width } = textPath(label, 0, 0, size);
      hull += path(textPath(label, -width / 2, hd * (labelAt ?? (facing > 0 ? 0.24 : -0.8)), size).d, { fill: 'none', stroke: '#14181c', 'stroke-width': 17, opacity: 0.72, filter: 'url(#wearLight)' });
    }
    hull += rect(hl - D * 0.72, -hd, 46, D, { fill: 'url(#hazard)', opacity: 0.7 });
    hull += rect(-hl, -hd, L, D, { fill: `url(#${shadeId})` });

    let details = '';
    for (let i = 0; i < hatches; i++) {
      const hx = -hl + (L * (i + 1)) / (hatches + 1);
      details += hatchShape(hx + rng.jitter(40), rng.jitter(hd * 0.1) + (facing > 0 ? -hd : hd) * 0.42, 48);
    }
    for (const railY of [-hd * 0.44, hd * 0.7]) {
      details += line(-hl + 80, railY, hl - 90, railY, { stroke: '#0d0f10', 'stroke-width': 6, opacity: 0.55 });
      details += line(-hl + 80, railY - 3, hl - 90, railY - 3, { stroke: '#c8ced0', 'stroke-width': 2.2, opacity: 0.35 });
    }
    return place(x * M, y * M, rot, g(hull + details, { 'clip-path': `url(#${clip})` })
      + rect(-hl, -hd, L, D, { rx: capR, ry: hd, fill: 'none', stroke: '#08090a', 'stroke-width': 7 }));
  }

  /** A pressure dome seen from above. */
  function dome({ x, y, r, paint = '#7c8589', crown = true }) {
    const R = r * M;
    let s = circle(0, 0, R, { fill: paint });
    const seg = 16;
    for (let i = 0; i < seg; i++) {
      const [a0, a1] = [(i / seg) * Math.PI * 2, ((i + 1) / seg) * Math.PI * 2];
      for (const [r0, r1] of [[0.2, 0.46], [0.46, 0.72], [0.72, 1]]) {
        const roll = rng.next();
        const fill = roll < 0.07 ? rng.pick(PALETTE.rust) : roll < 0.12 ? rng.pick(PALETTE.zinc) : roll < 0.6 ? '#000' : '#fff';
        const op = roll < 0.12 ? 1 : rng.range(0.02, 0.13);
        const pts = [[a0, r0], [a1, r0], [a1, r1], [a0, r1]].map(([a, rr]) => `${round(Math.cos(a) * rr * R)} ${round(Math.sin(a) * rr * R)}`);
        s += path(`M${pts.join('L')}Z`, { fill, opacity: op });
      }
      s += line(Math.cos(a0) * R * 0.2, Math.sin(a0) * R * 0.2, Math.cos(a0) * R, Math.sin(a0) * R, { stroke: '#0c0e10', 'stroke-width': 7, opacity: 0.7 });
      s += line(Math.cos(a0) * R * 0.2, Math.sin(a0) * R * 0.2, Math.cos(a0) * R, Math.sin(a0) * R, { stroke: '#000', 'stroke-width': 4.4, 'stroke-dasharray': '0.1 20', 'stroke-linecap': 'round', opacity: 0.7 });
    }
    for (const k of [0.46, 0.72]) s += circle(0, 0, R * k, { fill: 'none', stroke: '#0c0e10', 'stroke-width': 10, opacity: 0.7 });
    s += circle(0, 0, R, { fill: 'url(#domeShade)' });
    if (crown) s += hatchShape(0, 0, R * 0.2);
    return place(x * M, y * M, 0, s + circle(0, 0, R, { fill: 'none', stroke: '#08090a', 'stroke-width': 8 }));
  }

  /**
   * A pressure dome stripped for its plates. Returns `deck` and `footing` (ground layer: the footing stands out of
   * whatever settles on the deck), `frame` (ribs, hoops, the skin that is left, overhead), `shadow` (what the frame
   * throws on the ground) and `skinQuads` (where the skin lies, corners in px).
   * @param {object} options
   * @param {Object<number, number>} options.ribs     rib index → how far in it reaches (1 = rim, 0.2 = crown); a missing index is gone
   * @param {number[][]} options.skin                 per ring from the crown out: indexes of the segments still plated
   * @param {number[]} options.gaps                   footing segments that are gone
   */
  function domeRuin({ x, y, r, ribs, skin = [], gaps = [], paint = '#7c8589', seg = 16 }) {
    const R = r * M;
    const RINGS = [0.2, 0.46, 0.72, 1];
    const at = (i, k) => [Math.cos((i / seg) * Math.PI * 2) * k * R, Math.sin((i / seg) * Math.PI * 2) * k * R];
    const sector = (i, r0, r1) => `M${[at(i, r0), at(i + 1, r0), at(i + 1, r1), at(i, r1)].map(([u, v]) => `${round(u)} ${round(v)}`).join('L')}Z`;
    const lift = (k) => Math.sqrt(1 - k * k) * r; // height of the shell over the ground at radius k, metres
    const thrown = (u, v, k) => [u + lift(k) * 15, v + lift(k) * 20];

    let deck = circle(0, 0, R, { fill: '#2f2c27' });
    for (let i = 0; i < seg; i++) {
      for (let ring = 0; ring < 3; ring++) {
        if (rng.chance(0.14)) continue; // the deck went the way of the skin
        deck += path(sector(i, RINGS[ring], RINGS[ring + 1]), { fill: shade('#55524a', rng.jitter(0.08)), stroke: '#181613', 'stroke-width': 4 });
      }
    }
    deck += circle(0, 0, R * RINGS[0], { fill: '#46443d', stroke: '#181613', 'stroke-width': 5 });
    let footing = '';
    for (let i = 0; i < seg; i++) {
      if (gaps.includes(i)) continue;
      const [[ax, ay], [bx, by]] = [at(i, 1), at(i + 1, 1)];
      const d = `M${round(ax)} ${round(ay)}A${round(R)} ${round(R)} 0 0 1 ${round(bx)} ${round(by)}`;
      footing += path(d, { fill: 'none', stroke: '#0c0b0a', 'stroke-width': 42 })
        + path(d, { fill: 'none', stroke: shade('#6a665c', rng.jitter(0.08)), 'stroke-width': 33 })
        + path(d, { fill: 'none', stroke: '#fff', 'stroke-width': 5, opacity: 0.14, transform: 'translate(-3 -5)' });
    }

    let plates = '';
    let shadow = '';
    const skinQuads = [];
    skin.forEach((segments, ring) => {
      for (const i of segments) {
        const a = ((i + 0.5) / seg) * Math.PI * 2;
        const toLight = Math.cos(a) * -0.6 + Math.sin(a) * -0.8;
        const steep = (ring + 1) / 3;
        const base = rng.chance(0.14) ? rng.pick(PALETTE.rust) : paint;
        plates += path(sector(i, RINGS[ring], RINGS[ring + 1]), { fill: shade(base, 0.2 * toLight * steep - 0.1 - 0.16 * steep), stroke: '#0a0b0c', 'stroke-width': 5 });
        const quad = [[i, RINGS[ring]], [i + 1, RINGS[ring]], [i + 1, RINGS[ring + 1]], [i, RINGS[ring + 1]]];
        skinQuads.push(quad.map(([n, k]) => at(n, k)).map(([u, v]) => [x * M + u, y * M + v]));
        const corners = quad.map(([n, k]) => thrown(...at(n, k), k));
        shadow += path(`M${corners.map(([u, v]) => `${round(u)} ${round(v)}`).join('L')}Z`, { fill: '#000' });
      }
    });

    const iron = (d, w) => path(d, { fill: 'none', stroke: '#0a0908', 'stroke-width': w + 7, 'stroke-linecap': 'round' })
      + path(d, { fill: 'none', stroke: rng.pick(['#553a2a', '#4d3527', '#5e3f2c']), 'stroke-width': w, 'stroke-linecap': 'round' })
      + path(d, { fill: 'none', stroke: '#fff', 'stroke-width': 3, opacity: 0.16, transform: 'translate(-3 -3)' });
    let beams = '';
    for (const [key, tip] of Object.entries(ribs)) {
      const i = Number(key);
      const [ax, ay] = at(i, 1);
      const [bx, by] = at(i, tip);
      beams += iron(`M${round(ax)} ${round(ay)}L${round(bx)} ${round(by)}`, 18);
      const steps = [1, 0.9, 0.7, 0.5, 0.3, 0.2].filter((k) => k >= tip).concat(tip);
      shadow += path(`M${steps.map((k) => thrown(...at(i, k), k)).map(([u, v]) => `${round(u)} ${round(v)}`).join('L')}`, { fill: 'none', stroke: '#000', 'stroke-width': 17, 'stroke-linecap': 'round' });
    }
    for (const k of [0.72, 0.46]) { // hoops survive only between ribs that both still reach them
      for (let i = 0; i < seg; i++) {
        if (!(ribs[i] <= k && ribs[(i + 1) % seg] <= k) || rng.chance(0.18)) continue;
        const [[ax, ay], [bx, by]] = [at(i, k), at(i + 1, k)];
        beams += iron(`M${round(ax)} ${round(ay)}A${round(R * k)} ${round(R * k)} 0 0 1 ${round(bx)} ${round(by)}`, 12);
        const [[sx, sy], [ex, ey]] = [thrown(ax, ay, k), thrown(bx, by, k)];
        shadow += path(`M${round(sx)} ${round(sy)}L${round(ex)} ${round(ey)}`, { fill: 'none', stroke: '#000', 'stroke-width': 11 });
      }
    }
    const hub = R * RINGS[0];
    const crown = circle(0, 0, hub, { fill: 'none', stroke: '#0a0908', 'stroke-width': 27 }) + circle(0, 0, hub, { fill: 'none', stroke: '#5e3f2c', 'stroke-width': 20 });
    const [cx, cy] = thrown(0, 0, RINGS[0]);
    shadow += circle(cx, cy, hub, { fill: 'none', stroke: '#000', 'stroke-width': 20 });

    return {
      deck: place(x * M, y * M, 0, deck),
      footing: place(x * M, y * M, 0, g(footing, { filter: 'url(#ds)' })),
      frame: place(x * M, y * M, 0, plates + beams + crown),
      shadow: place(x * M, y * M, 0, shadow),
      skinQuads,
    };
  }

  function hatchShape(x, y, r) {
    let s = circle(x + 3, y + 4, r, { fill: '#000', opacity: 0.5 })
      + circle(x, y, r, { fill: '#50585c', stroke: '#0d0f10', 'stroke-width': 3.5 })
      + circle(x, y, r * 0.72, { fill: '#343a3e', stroke: '#0d0f10', 'stroke-width': 2.5 })
      + circle(x, y, r * 0.2, { fill: '#8a6a2c', stroke: '#0d0f10', 'stroke-width': 2 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.6;
      s += line(x + Math.cos(a) * r * 0.2, y + Math.sin(a) * r * 0.2, x + Math.cos(a) * r * 0.68, y + Math.sin(a) * r * 0.68, { stroke: '#7c8488', 'stroke-width': 4 });
    }
    return s;
  }

  /* ---------- roof clutter ---------- */

  function vent(x, y, r = 0.3) {
    const R = r * M;
    return place(x * M, y * M, 0, ellipse(10, 13, R, R, { fill: '#000', opacity: 0.5 })
      + circle(0, 0, R, { fill: rng.pick(PALETTE.zinc), stroke: '#0d0d0e', 'stroke-width': 3 })
      + circle(0, 0, R * 0.68, { fill: 'none', stroke: '#000', 'stroke-width': 3, opacity: 0.5 })
      + circle(-R * 0.2, -R * 0.2, R * 0.34, { fill: '#fff', opacity: 0.12 }));
  }

  function acUnit(x, y, rot = 0) {
    const fanR = 26;
    const body = rng.pick(['#6f7472', '#5c615f', '#7c7666']);
    let s = rect(-45 + 8, -36 + 11, 90, 72, { fill: '#000', opacity: 0.5 })
      + rect(-45, -36, 90, 72, { fill: body, stroke: '#0d0d0e', 'stroke-width': 3, rx: 3 })
      + circle(0, 0, fanR + 3, { fill: '#1b1d1e', stroke: '#0a0a0a', 'stroke-width': 2 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      s += line(0, 0, Math.cos(a) * fanR, Math.sin(a) * fanR, { stroke: '#5a5f60', 'stroke-width': 5 });
    }
    return place(x * M, y * M, rot, s);
  }

  function tank(x, y, r = 0.6) {
    const R = r * M;
    const color = rng.pick(['#27485c', '#1d2a33', '#3a4a44', '#54321f']);
    return place(x * M, y * M, 0, circle(13, 17, R, { fill: '#000', opacity: 0.5 })
      + circle(0, 0, R, { fill: color, stroke: '#08090a', 'stroke-width': 4 })
      + circle(0, 0, R * 0.8, { fill: 'none', stroke: '#fff', 'stroke-width': 2.5, opacity: 0.14 })
      + circle(0, 0, R * 0.26, { fill: shade(color, -0.4), stroke: '#08090a', 'stroke-width': 3 })
      + circle(0, 0, R, { fill: 'url(#domeShade)' }));
  }

  function dish(x, y, r = 0.7) {
    const R = r * M;
    const angle = rng.range(0, 360);
    let s = ellipse(16, 21, R, R * 0.9, { fill: '#000', opacity: 0.45 })
      + circle(0, 0, R, { fill: '#9aa09e', stroke: '#0d0f10', 'stroke-width': 3 })
      + circle(0, 0, R, { fill: 'url(#domeShade)' });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      s += line(0, 0, Math.cos(a) * R, Math.sin(a) * R, { stroke: '#1a1c1e', 'stroke-width': 2, opacity: 0.5 });
    }
    s += line(0, 0, R * 0.8, 0, { stroke: '#0f1012', 'stroke-width': 6, transform: `rotate(${round(angle)})` }) + circle(0, 0, 8, { fill: '#3a3f42', stroke: '#0a0a0a', 'stroke-width': 2 });
    return place(x * M, y * M, 0, s);
  }

  function mast(x, y, len = 1.8) {
    const [px, py] = [x * M, y * M];
    const tip = [px + len * 42, py + len * 58];
    let s = line(px, py, tip[0], tip[1], { stroke: '#000', 'stroke-width': 5, opacity: 0.4, filter: 'url(#b2)' });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      s += line(px, py, px + Math.cos(a) * len * 42, py + Math.sin(a) * len * 42, { stroke: '#0e1012', 'stroke-width': 1.6, opacity: 0.8 });
    }
    return s + circle(px, py, 8, { fill: '#7a7f80', stroke: '#0a0a0a', 'stroke-width': 2.4 });
  }

  /* ---------- ground props ---------- */

  function tireShape(x, y, r) {
    return circle(x + 5, y + 6, r, { fill: '#000', opacity: 0.45 })
      + circle(x, y, r * 0.76, { fill: 'none', stroke: '#141516', 'stroke-width': r * 0.5 })
      + circle(x, y, r * 0.76, { fill: 'none', stroke: '#2b2d2f', 'stroke-width': r * 0.34, 'stroke-dasharray': '4 5' });
  }

  function barrel(x, y, { r = 0.31, color, lid = true } = {}) {
    const R = r * M;
    const paint = color ?? rng.pick(['#35525a', '#6a3a22', '#5a5f63', '#7a6a2a', '#7a2c28', '#2c3b34']);
    let s = circle(9, 12, R, { fill: '#000', opacity: 0.5 })
      + circle(0, 0, R, { fill: paint, stroke: '#0b0b0c', 'stroke-width': 3 })
      + circle(0, 0, R * 0.82, { fill: lid ? shade(paint, -0.28) : '#0e0d0c', stroke: shade(paint, 0.2), 'stroke-width': 3 });
    if (lid) s += circle(R * 0.36, -R * 0.26, R * 0.13, { fill: '#17181a' }) + line(-R * 0.5, R * 0.36, R * 0.1, R * 0.5, { stroke: '#000', 'stroke-width': 3, opacity: 0.4 });
    s += path(`M${round(-R * 0.86)} ${round(-R * 0.22)}A${round(R * 0.9)} ${round(R * 0.9)} 0 0 1 ${round(-R * 0.1)} ${round(-R * 0.88)}`, { fill: 'none', stroke: '#fff', 'stroke-width': 3, opacity: 0.28 });
    return place(x * M, y * M, 0, s);
  }

  /** A barrel on its side. */
  function barrelDown(x, y, rot = 0) {
    const paint = rng.pick(['#35525a', '#6a3a22', '#5a5f63', '#7a6a2a']);
    return place(x * M, y * M, rot, rect(-42 + 7, -29 + 10, 84, 58, { fill: '#000', opacity: 0.45, rx: 12 })
      + rect(-42, -29, 84, 58, { fill: paint, stroke: '#0b0b0c', 'stroke-width': 3, rx: 10 })
      + line(-14, -29, -14, 29, { stroke: '#0b0b0c', 'stroke-width': 4, opacity: 0.6 })
      + line(14, -29, 14, 29, { stroke: '#0b0b0c', 'stroke-width': 4, opacity: 0.6 })
      + rect(-42, -29, 84, 58, { fill: 'url(#pipeShine)', rx: 10 }));
  }

  function crate(x, y, rot = 0, { s = 1, kind } = {}) {
    const S = s * M;
    const h = S / 2;
    const style = kind ?? rng.pick(['wood', 'wood', 'supply']);
    let body = rect(-h + 9, -h + 12, S, S, { fill: '#000', opacity: 0.5 });
    if (style === 'wood') {
      const color = rng.pick(PALETTE.crate);
      body += rect(-h, -h, S, S, { fill: color, stroke: '#120d08', 'stroke-width': 3 });
      for (let i = 1; i < 5; i++) body += line(-h, -h + (S * i) / 5, h, -h + (S * i) / 5, { stroke: '#1e150c', 'stroke-width': 2.4, opacity: 0.75 });
      body += rect(-h + 5, -h + 5, S - 10, S - 10, { fill: 'none', stroke: shade(color, 0.14), 'stroke-width': 9 });
      body += line(-h + 8, -h + 8, h - 8, h - 8, { stroke: shade(color, 0.1), 'stroke-width': 9 });
    } else {
      const color = rng.pick(['#39505c', '#6c6f6c', '#7a5a22', '#39483c']);
      body += rect(-h, -h, S, S, { fill: color, stroke: '#0c0c0d', 'stroke-width': 3, rx: 7 });
      body += rect(-h + 10, -h + 10, S - 20, S - 20, { fill: 'none', stroke: '#000', 'stroke-width': 3, opacity: 0.45, rx: 4 });
      for (const [cx, cy] of [[-h, -h], [h - 18, -h], [-h, h - 18], [h - 18, h - 18]]) body += rect(cx, cy, 18, 18, { fill: '#b8932a', opacity: 0.8 });
      body += path(textPath(rng.pick(['C7', 'К2', '04', '12']), -S * 0.25, -S * 0.12, S * 0.24).d, { fill: 'none', stroke: '#e6dfc8', 'stroke-width': S * 0.045, opacity: 0.55 });
    }
    return place(x * M, y * M, rot, body);
  }

  function dumpster(x, y, rot = 0, { color, open = true } = {}) {
    const paint = color ?? rng.pick(['#2e4a45', '#2f4150', '#54321f', '#3e4438']);
    const [hw, hh] = [100, 58];
    let s = rect(-hw + 10, -hh + 14, hw * 2, hh * 2, { fill: '#000', opacity: 0.55, rx: 8 })
      + rect(-hw, -hh, hw * 2, hh * 2, { fill: paint, stroke: '#0b0b0c', 'stroke-width': 4, rx: 8 });
    if (open) {
      s += rect(-hw + 11, -hh + 11, hw * 2 - 22, hh * 2 - 22, { fill: '#0f0e0d', rx: 4 });
      const inner = [];
      for (let i = 0; i < 9; i++) inner.push(bagShape(rng.range(-hw + 34, hw - 34), rng.range(-hh + 28, hh - 26), rng.range(24, 36)));
      for (let i = 0; i < 6; i++) inner.push(scrapShape(rng.range(-hw + 30, hw - 30), rng.range(-hh + 24, hh - 24), rng.range(16, 28)));
      s += inner.join('');
      s += rect(-hw - 2, -hh - 26, hw * 2 + 4, 30, { fill: shade(paint, -0.25), stroke: '#0b0b0c', 'stroke-width': 3, rx: 4 });
    } else {
      s += rect(-hw + 7, -hh + 7, hw - 10, hh * 2 - 14, { fill: shade(paint, 0.07), stroke: '#0b0b0c', 'stroke-width': 3 });
      s += rect(3, -hh + 7, hw - 10, hh * 2 - 14, { fill: shade(paint, -0.07), stroke: '#0b0b0c', 'stroke-width': 3 });
      for (const lx of [-70, -30, 30, 70]) s += line(lx, -hh + 12, lx, hh - 12, { stroke: '#000', 'stroke-width': 4, opacity: 0.35 });
    }
    s += rect(hw - 34, -hh + 4, 26, 16, { fill: 'url(#hazard)', opacity: 0.75 });
    return place(x * M, y * M, rot, s);
  }

  /** A ground crawler stripped to the frame: no tracks, no cab roof, nothing left worth carrying off. */
  function crawlerWreck(x, y, rot = 0) {
    const [hl, hw] = [235, 112];
    const frame = { fill: '#3c3a35', stroke: '#0b0b0c', 'stroke-width': 4 };
    let s = rect(-hl + 14, -hw + 18, hl * 2, hw * 2, { fill: '#000', opacity: 0.55, rx: 16, filter: 'url(#b8)' });
    for (const side of [-1, 1]) {
      s += rect(-hl, side * (hw - 19) - 19, hl * 2, 38, { fill: '#44301f', stroke: '#0b0b0c', 'stroke-width': 4, rx: 16 });
      for (let t = -hl + 46; t < hl - 20; t += 94) s += circle(t, side * (hw - 19), 25, { fill: '#2c2b28', stroke: '#0b0b0c', 'stroke-width': 4 }) + circle(t, side * (hw - 19), 8, { fill: '#6a5a44' });
    }
    s += rect(-hl + 12, -hw + 34, hl * 2 - 24, hw * 2 - 68, frame);
    for (let t = -hl + 60; t < 70; t += 52) s += line(t, -hw + 36, t, hw - 36, { stroke: '#6b4a33', 'stroke-width': 11 }) + line(t + 3, -hw + 36, t + 3, hw - 36, { stroke: '#000', 'stroke-width': 3, opacity: 0.5 });
    s += rect(84, -hw + 30, 128, hw * 2 - 60, { fill: '#17171a', stroke: '#6a6e6e', 'stroke-width': 9, rx: 8 })
      + rect(100, -38, 44, 34, { fill: '#39382f', stroke: '#0b0b0c', 'stroke-width': 3, rx: 5 }) + rect(100, 6, 44, 34, { fill: '#39382f', stroke: '#0b0b0c', 'stroke-width': 3, rx: 5 })
      + circle(172, 18, 15, { fill: 'none', stroke: '#6a6e6e', 'stroke-width': 5 });
    s += rect(hl - 26, -hw + 34, 26, hw * 2 - 68, { fill: 'url(#hazard)', opacity: 0.7 });
    return place(x * M, y * M, rot, s);
  }

  /* ---------- rooms ---------- */

  const clipTo = (...shapes) => {
    const id = uid('clip');
    defs.push(`<clipPath id="${id}">${shapes.map((d) => `<path d="${d}"/>`).join('')}</clipPath>`);
    return `url(#${id})`;
  };

  const FLOORS = {
    deck(x0, y0, x1, y1, tone) {
      let s = rect(x0, y0, x1 - x0, y1 - y0, { fill: shade(tone, -0.55) });
      for (let y = y0, row = 0; y < y1; y += 124, row++) {
        for (let x = x0 - (row % 2) * 84; x < x1; x += 168) {
          s += rect(x + 2, y + 2, 164, 120, { fill: shade(tone, rng.jitter(0.08)) });
          for (const [u, v] of [[11, 11], [155, 11], [11, 113], [155, 113]]) s += circle(x + u, y + v, 3, { fill: '#14120e' });
        }
      }
      return s;
    },
    planks(x0, y0, x1, y1, tone) {
      let s = rect(x0, y0, x1 - x0, y1 - y0, { fill: shade(tone, -0.6) });
      for (let y = y0; y < y1; y += 27) {
        for (let x = x0 - rng.range(0, 200); x < x1;) {
          const len = rng.range(130, 300);
          s += rect(x + 1, y + 1, len - 2, 25, { fill: shade(tone, rng.jitter(0.13)) });
          x += len;
        }
      }
      return s;
    },
    tiles(x0, y0, x1, y1, tone) {
      let s = rect(x0, y0, x1 - x0, y1 - y0, { fill: shade(tone, -0.5) });
      for (let y = y0, row = 0; y < y1; y += 52, row++) {
        for (let x = x0, col = 0; x < x1; x += 52, col++) s += rect(x + 2, y + 2, 48, 48, { fill: shade(tone, ((row + col) % 2 ? -0.16 : 0.04) + rng.jitter(0.05)) });
      }
      return s;
    },
    tread(x0, y0, x1, y1) {
      return rect(x0, y0, x1 - x0, y1 - y0, { fill: 'url(#tread)' });
    },
    carpet(x0, y0, x1, y1, tone) {
      let s = rect(x0, y0, x1 - x0, y1 - y0, { fill: tone });
      for (let y = y0; y < y1; y += 15) s += line(x0, y, x1, y, { stroke: '#000', 'stroke-width': 3, opacity: 0.1 });
      for (let i = 0; i < 5; i++) s += path(blobPath(rng.range(x0, x1), rng.range(y0, y1), rng.range(26, 60), rng, { squash: 0.7 }), { fill: '#000', opacity: 0.2, filter: 'url(#b8)' });
      return s;
    },
  };

  /** The dark a room gathers along its walls, `d` its outline. There are no walls at its `openings`: the dark stops short of them. */
  function wallDark(d, openings, [x0, y0, x1, y1]) {
    const dark = path(d, { fill: 'none', stroke: '#000', 'stroke-width': 80, opacity: 0.5, filter: 'url(#b16)' });
    if (!openings.length) return dark;
    const id = uid('openings');
    const holes = openings.map((poly) => path(polyPath(poly), { fill: '#000', stroke: '#000', 'stroke-width': 56 })).join('');
    defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="${x0 - 100}" y="${y0 - 100}" width="${x1 - x0 + 200}" height="${y1 - y0 + 200}"><rect x="${x0 - 100}" y="${y0 - 100}" width="${x1 - x0 + 200}" height="${y1 - y0 + 200}" fill="#fff"/><g filter="url(#shadowBlur)">${holes}</g></mask>`);
    return g(dark, { mask: `url(#${id})` });
  }

  /**
   * The floor of a room, polygon in metres. `kind`: deck, planks, tiles, carpet. `corners`: dark along its edges.
   * `also`: polygons the same floor runs on into, the doorways, one pattern with the room.
   */
  function roomFloor(pts, kind = 'deck', tone = '#4b4a44', { corners = true, also = [] } = {}) {
    const all = [pts, ...also].flat();
    const [xs, ys] = [all.map((p) => p[0] * M), all.map((p) => p[1] * M)];
    const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const d = polyPath(pts);
    let cracks = '';
    for (let i = 0; i < 2; i++) cracks += crackPx(rng.range(x0, x1), rng.range(y0, y1), rng.range(0, 360), rng.range(50, 120), '#100e0c', 2);
    return g(FLOORS[kind](x0, y0, x1, y1, tone) + (kind === 'carpet' ? '' : cracks) + (corners ? wallDark(d, also, [x0, y0, x1, y1]) : ''), { 'clip-path': clipTo(d, ...also.map(polyPath)) });
  }

  /** The wall round a room, seen from above: it runs outside the polygon's edge, the floor covers its inner half. */
  function roomWall(pts) {
    const d = polyPath(pts);
    const round = { fill: 'none', 'stroke-linejoin': 'round' };
    return path(d, { ...round, stroke: '#0a0908', 'stroke-width': 34 }) + path(d, { ...round, stroke: '#3e3832', 'stroke-width': 24 }) + path(d, { ...round, stroke: '#fff', 'stroke-width': 2, opacity: 0.14, transform: 'translate(-3 -4)' });
  }

  /** The posts a door hangs between, `a` to `b`, metres: for a doorway inside a building. */
  function doorJambs(a, b) {
    const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
    const len = Math.hypot(bx - ax, by - ay);
    const post = (u) => rect(u - 7, -15, 14, 30, { fill: '#3a3e40', stroke: '#0b0b0c', 'stroke-width': 3 });
    return place(ax, ay, Math.atan2(by - ay, bx - ax) / DEG, post(0) + post(len));
  }

  /** A door leaf standing in its gap, `a` to `b`, metres. `lock`: a padlock in the middle. `hazard`: striped ends. */
  function doorLeaf(a, b, { color = '#5d6264', lock = false, hazard = false } = {}) {
    const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
    const len = Math.hypot(bx - ax, by - ay);
    let s = rect(0, -7, len, 14, { fill: color, stroke: '#0b0b0c', 'stroke-width': 3 }) + rect(2, -5, len - 4, 3, { fill: '#fff', opacity: 0.16 }) + circle(len - 14, 0, 4, { fill: '#c0b48a' });
    if (hazard) s += rect(2, -5, 20, 10, { fill: 'url(#hazard)' }) + rect(len - 22, -5, 20, 10, { fill: 'url(#hazard)' });
    if (lock) s += rect(len / 2 - 11, -14, 22, 28, { fill: '#a8862e', stroke: '#0b0b0c', 'stroke-width': 3, rx: 4 }) + circle(len / 2, 0, 4, { fill: '#17140f' });
    return place(ax, ay, Math.atan2(by - ay, bx - ax) / DEG, s);
  }

  /** A fitted counter, `a` to `b`, metres. */
  function counter(a, b, w = 0.5, { top = '#6a4e34', edge = '#33261a' } = {}) {
    const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
    const len = Math.hypot(bx - ax, by - ay);
    const hw = (w * M) / 2;
    let s = rect(9, -hw + 12, len, hw * 2, { fill: '#000', opacity: 0.45 })
      + rect(0, -hw, len, hw * 2, { fill: edge, stroke: '#0b0b0c', 'stroke-width': 3, rx: 3 })
      + rect(5, -hw + 6, len - 10, hw * 2 - 12, { fill: top });
    for (let t = 30; t < len; t += rng.range(40, 90)) s += line(t, -hw + 6, t + rng.jitter(10), hw - 6, { stroke: '#000', 'stroke-width': 1.6, opacity: 0.22 });
    for (let i = 0, n = Math.round(len / 130); i < n; i++) s += circle(rng.range(20, len - 20), rng.jitter(hw - 14), rng.range(7, 11), { fill: 'none', stroke: '#000', 'stroke-width': 2, opacity: 0.2 });
    return place(ax, ay, Math.atan2(by - ay, bx - ax) / DEG, s);
  }

  /** A shelf along a wall, `a` to `b`, full of `goods`: colours of whatever stands on it. */
  function shelf(a, b, { depth = 0.3, goods = ['#8a6a2c', '#3f5f66', '#7a2c28', '#5e6463'], step = 19 } = {}) {
    const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
    const len = Math.hypot(bx - ax, by - ay);
    const hd = (depth * M) / 2;
    let s = rect(0, -hd, len, hd * 2, { fill: '#2b2622', stroke: '#0b0b0c', 'stroke-width': 3 });
    for (let t = 12; t < len - 8; t += step + rng.range(-3, 5)) {
      if (rng.chance(0.14)) continue;
      const r = rng.range(5, 8);
      const y = rng.jitter(hd - r - 3);
      s += circle(t, y, r, { fill: rng.pick(goods), stroke: '#0b0b0c', 'stroke-width': 1.6 }) + circle(t - r * 0.3, y - r * 0.3, r * 0.3, { fill: '#fff', opacity: 0.4 });
    }
    return place(ax, ay, Math.atan2(by - ay, bx - ax) / DEG, s);
  }

  /** A cooker with a big pot. The rings' glow is `lit`. */
  function stove(x, y, rot = 0) {
    const s = rect(-74, -36, 160, 90, { fill: '#000', opacity: 0.45 })
      + rect(-80, -45, 160, 90, { fill: '#5b5f60', stroke: '#0b0b0c', 'stroke-width': 3, rx: 4 })
      + circle(-38, 0, 30, { fill: '#1b1c1d', stroke: '#0b0b0c', 'stroke-width': 3 }) + circle(38, 0, 30, { fill: '#1b1c1d', stroke: '#0b0b0c', 'stroke-width': 3 })
      + circle(38, 0, 25, { fill: '#9aa0a0', stroke: '#0b0b0c', 'stroke-width': 3 }) + circle(38, 0, 20, { fill: '#b0894c' })
      + path('M26 -4q6 -6 12 0t12 0M28 6q6 -6 12 0t10 0', { fill: 'none', stroke: '#e6d7a8', 'stroke-width': 2.4 });
    const lit = place(x * M, y * M, rot, circle(-38, 0, 22, { fill: 'none', stroke: '#ff7a2a', 'stroke-width': 4 }) + circle(-38, 0, 34, { fill: '#ff7a2a', opacity: 0.25, filter: 'url(#b8)' }));
    return { body: place(x * M, y * M, rot, s), lit };
  }

  /** A workbench bolted to the floor: a vice at one end, tools left lying. */
  function workbench(x, y, rot = 0, len = 2.4) {
    const [hl, hw] = [(len * M) / 2, 38];
    let s = rect(-hl + 8, -hw + 11, hl * 2, hw * 2, { fill: '#000', opacity: 0.45 })
      + rect(-hl, -hw, hl * 2, hw * 2, { fill: '#5a4a36', stroke: '#0b0b0c', 'stroke-width': 3 });
    for (let t = -hl + 30; t < hl; t += 30) s += line(t, -hw, t, hw, { stroke: '#000', 'stroke-width': 1.6, opacity: 0.25 });
    s += rect(hl - 66, -26, 54, 52, { fill: '#46595c', stroke: '#0b0b0c', 'stroke-width': 3 }) + rect(hl - 56, -8, 34, 16, { fill: '#23292b' });
    for (let i = 0; i < 4; i++) {
      const [u, v, a] = [rng.range(-hl + 30, hl - 110), rng.jitter(hw - 12), rng.range(0, 180)];
      s += place(u, v, a, rect(-22, -3, 44, 6, { fill: '#8d9394', stroke: '#0b0b0c', 'stroke-width': 1.6, rx: 2 }) + circle(22, 0, 6, { fill: 'none', stroke: '#8d9394', 'stroke-width': 3 }));
    }
    s += circle(-hl + 60, 12, 24, { fill: '#000', opacity: 0.3, filter: 'url(#b4)' });
    return place(x * M, y * M, rot, s);
  }

  /** A lathe on its bed. */
  function lathe(x, y, rot = 0) {
    const s = rect(-104, -24, 220, 56, { fill: '#000', opacity: 0.45 })
      + rect(-110, -32, 220, 64, { fill: '#3f5a55', stroke: '#0b0b0c', 'stroke-width': 3, rx: 4 })
      + rect(-110, -32, 64, 64, { fill: '#32473f', stroke: '#0b0b0c', 'stroke-width': 3 })
      + circle(-34, 0, 24, { fill: '#8d9394', stroke: '#0b0b0c', 'stroke-width': 3 }) + circle(-34, 0, 8, { fill: '#23292b' })
      + rect(-34, -4, 110, 8, { fill: '#b7bcbe', stroke: '#0b0b0c', 'stroke-width': 1.6 })
      + rect(66, -20, 34, 40, { fill: '#32473f', stroke: '#0b0b0c', 'stroke-width': 3 });
    return place(x * M, y * M, rot, s);
  }

  /** A jukebox against a wall; its front is `lit`. */
  function jukebox(x, y, rot = 0) {
    const body = rect(-34, -26, 76, 62, { fill: '#000', opacity: 0.45 }) + rect(-38, -30, 76, 60, { fill: '#3a2e38', stroke: '#0b0b0c', 'stroke-width': 3, rx: 16 });
    const lit = place(x * M, y * M, rot, rect(-26, -8, 52, 20, { fill: '#ff5aa8', rx: 8 }) + rect(-46, -30, 92, 80, { fill: '#ff5aa8', opacity: 0.2, filter: 'url(#b16)' }));
    return { body: place(x * M, y * M, rot, body), lit };
  }

  /** A washbasin on a wall. */
  function basin(x, y, rot = 0) {
    return place(x * M, y * M, rot, rect(-30, -22, 60, 44, { fill: '#a9aca6', stroke: '#0b0b0c', 'stroke-width': 3, rx: 6 }) + rect(-20, -13, 40, 26, { fill: '#6c706c', rx: 10 }) + circle(0, -17, 4, { fill: '#3a3e40' }));
  }

  /** A bed: frame, pillow, blanket. `s` scales its width. */
  function bed(x, y, rot = 0, { frame = '#8c8672', pillow = '#b5ad96', blanket = '#5f6e5c', s = 1 } = {}) {
    const h = 46 * s;
    return place(x * M, y * M, rot, rect(-95 + 7, -h + 9, 190, h * 2, { fill: '#000', opacity: 0.45, rx: 8 })
      + rect(-95, -h, 190, h * 2, { fill: frame, stroke: '#14130f', 'stroke-width': 3, rx: 8 })
      + rect(-88, -h + 8, 56, h * 2 - 16, { fill: pillow, rx: 10 })
      + rect(-14, -h, 100, h * 2, { fill: blanket, stroke: '#14130f', 'stroke-width': 2 }));
  }

  /** A low round stool. */
  function stool(x, y, { seat = '#7a2c28' } = {}) {
    return place(x * M, y * M, 0, circle(5, 7, 17, { fill: '#000', opacity: 0.5 }) + circle(0, 0, 17, { fill: '#5a5f63', stroke: '#0b0b0c', 'stroke-width': 3 }) + circle(0, 0, 9, { fill: seat }));
  }

  /** A chair; `rot` 0 faces south. */
  function chair(x, y, rot = 0, { seat = '#5a4632' } = {}) {
    return place(x * M, y * M, rot, rect(-14, -11, 34, 34, { fill: '#000', opacity: 0.45, rx: 5 })
      + rect(-18, -16, 36, 34, { fill: seat, stroke: '#0b0b0c', 'stroke-width': 3, rx: 5 }) + rect(-18, -23, 36, 9, { fill: shade(seat, -0.3), stroke: '#0b0b0c', 'stroke-width': 3, rx: 3 }));
  }

  /** A round table with what was left on it. */
  function table(x, y, r = 0.42) {
    const R = r * M;
    let s = circle(8, 11, R, { fill: '#000', opacity: 0.45 }) + circle(0, 0, R, { fill: '#6b5238', stroke: '#0b0b0c', 'stroke-width': 3 }) + circle(0, 0, R - 7, { fill: 'none', stroke: '#000', 'stroke-width': 2, opacity: 0.25 });
    for (let i = 0, n = rng.int(1, 3); i < n; i++) {
      const [a, d] = [rng.range(0, 6.28), rng.range(0, R - 16)];
      s += circle(Math.cos(a) * d, Math.sin(a) * d, 9, { fill: rng.pick(['#b7bcbe', '#8a6a2c', '#3f5f66']), stroke: '#0b0b0c', 'stroke-width': 2 }) + circle(Math.cos(a) * d, Math.sin(a) * d, 5, { fill: '#2a1a12' });
    }
    return place(x * M, y * M, 0, s);
  }

  /** A sofa; its back is on the north side at `rot` 0. */
  function sofa(x, y, rot = 0, { len = 1.6, color = '#6e2840' } = {}) {
    const hl = (len * M) / 2;
    let s = rect(-hl + 8, -30, hl * 2, 74, { fill: '#000', opacity: 0.45, rx: 8 })
      + rect(-hl, -38, hl * 2, 74, { fill: shade(color, -0.3), stroke: '#0b0b0c', 'stroke-width': 3, rx: 10 });
    const seats = Math.max(1, Math.round(len / 0.7));
    for (let i = 0; i < seats; i++) s += rect(-hl + 12 + (i * (hl * 2 - 24)) / seats, -14, (hl * 2 - 24) / seats - 4, 44, { fill: color, stroke: '#0b0b0c', 'stroke-width': 2, rx: 6 });
    return place(x * M, y * M, rot, s);
  }

  /** A worn rug. */
  function rug(x, y, rot = 0, { w = 1.6, h = 1, color = '#4a2436' } = {}) {
    const [hw, hh] = [(w * M) / 2, (h * M) / 2];
    return place(x * M, y * M, rot, rect(-hw, -hh, hw * 2, hh * 2, { fill: color, stroke: '#0b0b0c', 'stroke-width': 2 })
      + rect(-hw + 9, -hh + 9, hw * 2 - 18, hh * 2 - 18, { fill: 'none', stroke: shade(color, 0.35), 'stroke-width': 4 }));
  }

  /** A pool table. */
  function poolTable(x, y, rot = 0) {
    const [hl, hw] = [112, 62];
    let s = rect(-hl + 9, -hw + 12, hl * 2, hw * 2, { fill: '#000', opacity: 0.45, rx: 8 })
      + rect(-hl, -hw, hl * 2, hw * 2, { fill: '#4a3020', stroke: '#0b0b0c', 'stroke-width': 3, rx: 8 })
      + rect(-hl + 13, -hw + 13, hl * 2 - 26, hw * 2 - 26, { fill: '#2c5a4c' });
    for (const [u, v] of [[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]]) s += circle(u * (hl - 13), v * (hw - 13), 9, { fill: '#0b0b0c' });
    for (let i = 0; i < 7; i++) s += circle(rng.jitter(hl - 34), rng.jitter(hw - 30), 5, { fill: rng.pick(['#d8d0b8', '#a8322a', '#2b5f73', '#b8932a']), stroke: '#0b0b0c', 'stroke-width': 1.4 });
    s += path(blobPath(-30, 10, 26, rng, { squash: 0.6 }), { fill: '#000', opacity: 0.2, filter: 'url(#b4)' });
    return place(x * M, y * M, rot, s);
  }

  /** A gas bottle stood on end. */
  function gasBottle(x, y, color = '#3f5f66') {
    return place(x * M, y * M, 0, circle(5, 7, 15, { fill: '#000', opacity: 0.5 }) + circle(0, 0, 15, { fill: color, stroke: '#0b0b0c', 'stroke-width': 3 })
      + circle(0, 0, 7, { fill: '#a8862e', stroke: '#0b0b0c', 'stroke-width': 2 }) + circle(-5, -5, 3, { fill: '#fff', opacity: 0.3 }));
  }

  /** An engine out of something, on a stand. */
  function engineBlock(x, y, rot = 0) {
    let s = rect(-62, -32, 136, 80, { fill: '#000', opacity: 0.45 }) + rect(-68, -46, 136, 92, { fill: 'none', stroke: '#6b4a33', 'stroke-width': 9 })
      + rect(-56, -30, 112, 60, { fill: '#4c5052', stroke: '#0b0b0c', 'stroke-width': 3, rx: 5 });
    for (const u of [-36, -12, 12, 36]) s += circle(u, 0, 10, { fill: '#26292b', stroke: '#0b0b0c', 'stroke-width': 2 });
    return place(x * M, y * M, rot, s);
  }

  /** A welding cart: two bottles and a coil of hose. */
  function weldCart(x, y, rot = 0) {
    return place(x * M, y * M, rot, rect(-34, -24, 76, 58, { fill: '#000', opacity: 0.45 }) + rect(-38, -28, 76, 56, { fill: '#59605f', stroke: '#0b0b0c', 'stroke-width': 3 })
      + circle(-16, -8, 14, { fill: '#3f5f66', stroke: '#0b0b0c', 'stroke-width': 3 }) + circle(16, -8, 14, { fill: '#7a2c28', stroke: '#0b0b0c', 'stroke-width': 3 })
      + circle(0, 14, 11, { fill: 'none', stroke: '#17181a', 'stroke-width': 6 }));
  }

  /** A sack of something dry. */
  function sack(x, y, rot = 0) {
    const d = blobPath(0, 0, 30, rng, { points: 8, wobble: 0.14, squash: 0.72 });
    return place(x * M, y * M, rot, path(d, { fill: '#000', opacity: 0.45, transform: 'translate(6 8)' }) + path(d, { fill: '#a39a80', stroke: '#0b0b0c', 'stroke-width': 3 })
      + line(-16, -6, 18, 4, { stroke: '#000', 'stroke-width': 2, opacity: 0.25 }) + circle(22, 0, 5, { fill: '#7a7158', stroke: '#0b0b0c', 'stroke-width': 2 }));
  }

  /** A power tap: the block's stolen current. */
  function generator(x, y, rot = 0) {
    const [hw, hh] = [125, 78];
    let s = rect(-hw + 12, -hh + 16, hw * 2, hh * 2, { fill: '#000', opacity: 0.55 })
      + rect(-hw - 16, -hh - 16, hw * 2 + 32, hh * 2 + 32, { fill: '#0d0d0e', opacity: 0.55, rx: 8 })
      + rect(-hw, -hh, hw * 2, hh * 2, { fill: '#4a4f4e', stroke: '#0b0b0c', 'stroke-width': 4, rx: 5 })
      + rect(-hw + 10, -hh + 10, 92, hh * 2 - 20, { fill: '#2b2e2f', stroke: '#0b0b0c', 'stroke-width': 3 })
      + circle(-hw + 56, 0, 44, { fill: '#17191a', stroke: '#5f6566', 'stroke-width': 5 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      s += line(-hw + 56, 0, -hw + 56 + Math.cos(a) * 40, Math.sin(a) * 40, { stroke: '#4a5052', 'stroke-width': 6 });
    }
    s += rect(-14, -hh + 12, 128, 44, { fill: '#33383a', stroke: '#0b0b0c', 'stroke-width': 3 })
      + rect(-14, 6, 128, 58, { fill: 'url(#grate)', stroke: '#0b0b0c', 'stroke-width': 3 })
      + rect(-hw, hh - 18, hw * 2, 18, { fill: 'url(#hazard)', opacity: 0.8 });
    return place(x * M, y * M, rot, s);
  }

  /**
   * The frame of a doorway in a wall, seen from above: jambs and a head round the notch cut out of the roofs. It belongs to
   * the roofs layer and is meant to be clipped to them: on the alley side it stops at the wall, however the wall wanders.
   * `facing`: 0 = the alley lies south of the wall, 90 west, 180 north, 270 east.
   */
  function doorFrame(x, y, facing, { width = 1.1, depth = 0.42, front = 0.24, kind = 'steel', lamp = '#ffb35c' } = {}) {
    const [hw, back, reach, t] = [(width * M) / 2, depth * M, front * M, 14];
    const strip = (u, v, w, h) => rect(u, v, w, h, { fill: '#3a3e40', stroke: '#0b0b0c', 'stroke-width': 3 }) + rect(u + 2, v + 2, w - 4, 3, { fill: '#fff', opacity: 0.12 });
    const long = back + t + reach;
    let s = strip(-hw - t, -back - t, t, long) + strip(hw, -back - t, t, long) + strip(-hw - t, -back - t, hw * 2 + t * 2, t);
    if (kind === 'hatch') s += rect(-hw - t + 2, -back, t - 4, long - t, { fill: 'url(#hazard)' }) + rect(hw + 2, -back, t - 4, long - t, { fill: 'url(#hazard)' });
    if (lamp) {
      const [rx, ry] = [Math.cos(facing * DEG), Math.sin(facing * DEG)];
      bulb(x + (width / 2 + 0.17) * rx + 0.05 * ry, y + (width / 2 + 0.17) * ry - 0.05 * rx, lamp, { r: 7, reach: 2.6 });
    }
    return place(x * M, y * M, facing, s);
  }

  function bulb(x, y, color, { r = 6, reach = 3, strength = 0.72, tint = 0.3, layer = 'roofs' } = {}) {
    fit(layer, circle(x * M, y * M, r * 5, { fill: color, opacity: 0.32, filter: 'url(#b8)' })
      + circle(x * M, y * M, r, { fill: mix(color, '#ffffff', 0.55) }),
    circle(x * M, y * M, r, { fill: mix(color, '#6e6a62', 0.72), stroke: '#0b0b0c', 'stroke-width': 1.6 }));
    addLight(x, y, reach, color, { strength, tint });
  }

  /** A pipe along a polyline in metres. */
  function pipe(pts, { w = 14, color = '#6b4a33', brackets = true } = {}) {
    const d = linePath(pts);
    let s = path(d, { fill: 'none', stroke: '#000', 'stroke-width': w + 5, opacity: 0.45, transform: 'translate(7 9)', 'stroke-linejoin': 'round' })
      + path(d, { fill: 'none', stroke: '#0a0a0b', 'stroke-width': w + 3.5, 'stroke-linejoin': 'round' })
      + path(d, { fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linejoin': 'round' })
      + path(d, { fill: 'none', stroke: '#fff', 'stroke-width': w * 0.2, opacity: 0.24, transform: `translate(${-w * 0.14} ${-w * 0.18})`, 'stroke-linejoin': 'round' });
    if (brackets) {
      for (let i = 0; i < pts.length - 1; i++) {
        const [[ax, ay], [bx, by]] = [pts[i], pts[i + 1]];
        const len = Math.hypot(bx - ax, by - ay);
        const ang = Math.atan2(by - ay, bx - ax) / DEG;
        for (let t = 0.9; t < len; t += 2.1) {
          const [cx, cy] = [ax + ((bx - ax) * t) / len, ay + ((by - ay) * t) / len];
          s += place(cx * M, cy * M, ang, rect(-5, -w / 2 - 4, 10, w + 8, { fill: '#2b2e30', stroke: '#0a0a0b', 'stroke-width': 2 }));
        }
      }
    }
    return s;
  }

  /** A wire overhead: `height` in metres sets how far its shadow falls. */
  function cable(a, b, { sag = 0.3, w = 3.4, color = '#0a0b0d', height = 4 } = {}) {
    const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
    const [mx, my] = [(ax + bx) / 2 + sag * 60, (ay + by) / 2 + sag * 80];
    const d = `M${round(ax)} ${round(ay)}Q${round(mx)} ${round(my)} ${round(bx)} ${round(by)}`;
    over.shadow.push(path(d, { fill: 'none', stroke: '#000', 'stroke-width': w + 1.5, opacity: 0.55, transform: `translate(${round(height * 9)} ${round(height * 12)})` }));
    over.body.push(path(d, { fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linecap': 'round' }));
    for (const [px, py] of [[ax, ay], [bx, by]]) over.body.push(circle(px, py, w + 3, { fill: '#33373a', stroke: '#0a0a0b', 'stroke-width': 1.8 }));
    return { mx, my };
  }

  /** A wire with lamps along it. */
  function lampLine(a, b, count, color = '#ffc27a', { sag = 0.3 } = {}) {
    cable(a, b, { sag, w: 3 });
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1);
      const u = 1 - t;
      const [mx, my] = [(a[0] + b[0]) / 2 + sag * 0.6, (a[1] + b[1]) / 2 + sag * 0.8];
      bulb(u * u * a[0] + 2 * u * t * mx + t * t * b[0], u * u * a[1] + 2 * u * t * my + t * t * b[1], color, { r: 5, reach: 2.6, strength: 0.6, tint: 0.24 });
    }
  }

  /** Washing on a line. */
  function laundry(a, b, { count = 5 } = {}) {
    cable(a, b, { sag: 0.25, w: 2.6, color: '#14151a', height: 3 });
    const clothes = ['#57524a', '#3b4750', '#532a26', '#625d52', '#343d33', '#6e5f3a'];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) / DEG;
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1) + rng.jitter(0.03);
      const [x, y] = [(a[0] + (b[0] - a[0]) * t + 0.1 * Math.sin(t * Math.PI)) * M, (a[1] + (b[1] - a[1]) * t + 0.14 * Math.sin(t * Math.PI)) * M];
      const [w, h] = [rng.range(44, 72), rng.range(36, 60)];
      const color = rng.pick(clothes);
      over.shadow.push(place(x + 27, y + 36, ang + 2, rect(-w / 2, 0, w, h, { fill: '#000', opacity: 0.5 })));
      over.body.push(place(x, y, ang + rng.jitter(3), rect(-w / 2, -5, w, 10, { fill: color, stroke: '#0c0c0e', 'stroke-width': 1.4, rx: 2 })));
    }
  }

  /** A neon tube along path data switched off: pale glass and its shadow. */
  const deadTube = (d, color, w) => {
    const tube = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    return path(d, { ...tube, stroke: '#000', 'stroke-width': w + 2, opacity: 0.4, transform: 'translate(3 4)' })
      + path(d, { ...tube, stroke: mix(color, '#a59f94', 0.7), 'stroke-width': w })
      + path(d, { ...tube, stroke: '#fff', 'stroke-width': w * 0.3, opacity: 0.4 });
  };

  /** Neon tube text, sitting flat on a roof or a board. */
  function neonText(text, x, y, h, color, rot = 0) {
    const { d, width } = textPath(text, 0, 0, h * M);
    const tube = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    fit('roofs', place(x * M, y * M, rot, path(d, { ...tube, stroke: color, 'stroke-width': 34, opacity: 0.26, filter: 'url(#b16)' })
      + path(d, { ...tube, stroke: color, 'stroke-width': 14, opacity: 0.7, filter: 'url(#b4)' })
      + path(d, { ...tube, stroke: color, 'stroke-width': 7 })
      + path(d, { ...tube, stroke: mix(color, '#ffffff', 0.78), 'stroke-width': 3 })),
    place(x * M, y * M, rot, deadTube(d, color, 7)));
    return width / M;
  }

  /** A neon strip along a polyline in metres. */
  function neonLine(pts, color, { w = 7 } = {}) {
    const d = linePath(pts);
    const tube = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    fit('roofs', path(d, { ...tube, stroke: color, 'stroke-width': w * 5, opacity: 0.3, filter: 'url(#b16)' })
      + path(d, { ...tube, stroke: color, 'stroke-width': w * 1.9, opacity: 0.7, filter: 'url(#b4)' })
      + path(d, { ...tube, stroke: color, 'stroke-width': w })
      + path(d, { ...tube, stroke: mix(color, '#ffffff', 0.78), 'stroke-width': w * 0.42 }),
    deadTube(d, color, w));
  }

  /** A grated walkway from roof to roof, in metres. */
  function catwalk(a, b, { w = 0.8, height = 1.4 } = {}) {
    const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
    const len = Math.hypot(bx - ax, by - ay);
    const ang = Math.atan2(by - ay, bx - ax) / DEG;
    const hw = (w * M) / 2;
    let s = rect(height * 11, -hw + height * 14, len, w * M, { fill: '#000', opacity: 0.5, filter: 'url(#b4)' })
      + rect(0, -hw, len, w * M, { fill: 'url(#grate)', stroke: '#0a0a0b', 'stroke-width': 3 })
      + line(0, -hw, len, -hw, { stroke: '#5e5a4e', 'stroke-width': 6 }) + line(0, hw, len, hw, { stroke: '#4a463c', 'stroke-width': 6 });
    for (let t = 30; t < len; t += 92) s += rect(t - 5, -hw - 5, 10, w * M + 10, { fill: '#2b2e30', stroke: '#0a0a0b', 'stroke-width': 2 });
    return place(ax, ay, ang, s);
  }

  /** Sheets nailed along a wall and sticking out over the floor. `a` → `b` runs along the wall with the floor on its right. */
  function eave(a, b, depth = 0.7) {
    const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
    const len = Math.hypot(bx - ax, by - ay);
    const ang = Math.atan2(by - ay, bx - ax) / DEG;
    const back = 34;
    const palette = rng.pick([PALETTE.rust, PALETTE.zinc, [...PALETTE.rust, ...PALETTE.zinc]]);
    let sheets = '';
    for (let u = 0; u < len - 30; u += 96) {
      sheets += sheet(u, -back, Math.min(106, len - u), back + depth * M + rng.jitter(10), shade(rng.pick(palette), rng.jitter(0.1)), rng.jitter(1.2));
    }
    const [nx, ny] = [(-(by - ay) / len) * depth * M, ((bx - ax) / len) * depth * M];
    return {
      shadow: g(place(ax, ay, ang, rect(0, 0, len, depth * M, { fill: '#000' })), { transform: 'translate(20 27)' }),
      body: place(ax, ay, ang, sheets),
      quad: [[ax, ay], [bx, by], [bx + nx, by + ny], [ax + nx, ay + ny]],
    };
  }

  /**
   * A solid fence of scrap sheets on steel posts, razor wire along the top, `a` to `b` in metres. `gap`: `[from, to]`,
   * metres along it, left for a door.
   */
  function scrapFence(a, b, { gap } = {}) {
    const [ax, ay, bx, by] = [a[0] * M, a[1] * M, b[0] * M, b[1] * M];
    const len = Math.hypot(bx - ax, by - ay);
    const ang = Math.atan2(by - ay, bx - ax) / DEG;
    const [gapFrom, gapTo] = gap ? gap.map((v) => v * M) : [len, len];
    const HALF = 14;
    let sheets = '';
    let posts = '';
    let razor = '';
    for (const [from, to] of [[0, gapFrom], [gapTo, len]]) {
      for (let u = from; u < to - 1;) {
        const w = Math.min(rng.range(52, 96), to - u);
        sheets += rect(u, -HALF + rng.jitter(2.5), w + 3, HALF * 2, { fill: shade(rng.pick([...PALETTE.rust, ...PALETTE.zinc]), rng.jitter(0.1)), stroke: '#0b0b0c', 'stroke-width': 2.6 })
          + rect(u, -HALF, w + 3, HALF * 2, { fill: 'url(#corr)', opacity: 0.7 });
        u += w;
      }
      for (let u = from; u <= to; u += (to - from) / Math.max(1, Math.round((to - from) / 100))) posts += rect(u - 11, -19, 22, 38, { fill: '#3a3e40', stroke: '#0a0a0b', 'stroke-width': 3 });
      let zigzag = `M${round(from)} 0`;
      for (let u = from + 9, side = 1; u < to; u += 9, side = -side) zigzag += `L${round(u)} ${side * 9}`;
      razor += path(zigzag, { fill: 'none', stroke: '#000', 'stroke-width': 3.4, opacity: 0.6 }) + path(zigzag, { fill: 'none', stroke: '#b7bcbe', 'stroke-width': 1.8 });
    }
    // it stands on the ground: the shadow starts at its foot and runs out to the shadow of its top
    const [dx, dy] = [30, 40];
    const top = g(place(ax, ay, ang, rect(0, -HALF, len, HALF * 2, { fill: '#000' })), { transform: `translate(${dx} ${dy})` });
    return {
      shadow: path(`M${round(ax)} ${round(ay)}L${round(bx)} ${round(by)}L${round(bx + dx)} ${round(by + dy)}L${round(ax + dx)} ${round(ay + dy)}Z`, { fill: '#000' }) + top,
      body: place(ax, ay, ang, sheets + razor + posts),
    };
  }

  /** A welded-on plate covering a joint, in metres. */
  function weldPlate(x, y, w, h, rot = 0) {
    const [pw, ph] = [w * M, h * M];
    const color = rng.pick([...PALETTE.rust, ...PALETTE.zinc]);
    return place(x * M, y * M, rot, rect(-pw / 2 + 4, -ph / 2 + 6, pw, ph, { fill: '#000', opacity: 0.5 })
      + rect(-pw / 2, -ph / 2, pw, ph, { fill: color, stroke: '#0b0a09', 'stroke-width': 3 })
      + rect(-pw / 2 + 3, -ph / 2 + 3, pw - 6, ph - 6, { fill: 'none', stroke: '#c08a50', 'stroke-width': 2.4, 'stroke-dasharray': '7 4', opacity: 0.5 }));
  }

  /** A ration dispenser still running on stolen current; the screen faces the alley. `facing` as in `door`. */
  function vendingMachine(x, y, facing, color = '#7dffe0') {
    const [rx, ry] = [-Math.sin(facing * DEG), Math.cos(facing * DEG)];
    fit('ground', place(x * M, y * M, facing, rect(-38, 30, 76, 8, { fill: mix(color, '#ffffff', 0.5) })
      + rect(-30, -20, 60, 32, { fill: color, opacity: 0.55 })
      + rect(-70, 30, 140, 90, { fill: color, opacity: 0.2, filter: 'url(#b16)' })),
    place(x * M, y * M, facing, rect(-30, -20, 60, 32, { fill: mix(color, '#2c3438', 0.7) })));
    addLight(x + rx * 1, y + ry * 1, 3, color, { strength: 0.85, tint: 0.2 });
    return place(x * M, y * M, facing, rect(-46 + 8, -36 + 10, 92, 72, { fill: '#000', opacity: 0.5 })
      + rect(-46, -36, 92, 72, { fill: '#39424a', stroke: '#0a0a0b', 'stroke-width': 3, rx: 3 })
      + rect(-36, -26, 72, 44, { fill: '#232a30', stroke: '#0a0a0b', 'stroke-width': 2 })
      + line(-30, -8, 30, -8, { stroke: '#596670', 'stroke-width': 3 }));
  }

  /* ---------- junk ---------- */

  function bagShape(x, y, r) {
    const color = rng.pick(PALETTE.bag);
    const d = blobPath(x, y, r, rng, { points: 7, wobble: 0.22, squash: rng.range(0.72, 1) });
    return path(d, { fill: color, stroke: '#060607', 'stroke-width': 2.2 }) + path(d, { fill: 'url(#bagShine)' })
      + path(`M${round(x - r * 0.5)} ${round(y - r * 0.05)}Q${round(x - r * 0.4)} ${round(y - r * 0.5)} ${round(x + r * 0.1)} ${round(y - r * 0.55)}`, { fill: 'none', stroke: '#dfe6ee', 'stroke-width': 2.4, 'stroke-linecap': 'round', opacity: 0.3 });
  }

  function scrapShape(x, y, r) {
    const color = rng.pick([...PALETTE.rust, ...PALETTE.zinc, ...PALETTE.paint]);
    const a0 = rng.range(0, 6.28);
    const pts = [0, 1, 2, 3].map((i) => {
      const a = a0 + i * 1.57 + rng.jitter(0.5);
      const rr = r * rng.range(0.7, 1.25);
      return `${round(x + Math.cos(a) * rr)} ${round(y + Math.sin(a) * rr * 0.7)}`;
    });
    return path(`M${pts.join('L')}Z`, { fill: color, stroke: '#0a0908', 'stroke-width': 2.2 });
  }

  function boxShape(x, y, r) {
    const color = rng.pick(['#7a6547', '#6b583e', '#83745c', '#55493a']);
    return place(x, y, rng.range(0, 90), rect(-r, -r * 0.8, r * 2, r * 1.6, { fill: color, stroke: '#0e0b08', 'stroke-width': 2 })
      + line(-r, 0, r, 0, { stroke: '#bfae8c', 'stroke-width': 4, opacity: 0.5 }));
  }

  function rebarShape(x, y, r) {
    const a = rng.range(0, 6.28);
    const [dx, dy] = [Math.cos(a) * r * 1.6, Math.sin(a) * r * 1.6];
    return line(x - dx, y - dy, x + dx, y + dy, { stroke: '#080807', 'stroke-width': 7, 'stroke-linecap': 'round' })
      + line(x - dx, y - dy, x + dx, y + dy, { stroke: rng.pick(PALETTE.rust), 'stroke-width': 4, 'stroke-linecap': 'round' });
  }

  /** A heap of bags, plates, boxes and tyres. */
  function junkPile(x, y, r, { mix: weights = { bag: 5, scrap: 4, box: 2, rebar: 1.4, tire: 0.5 }, squash = 1, rot = 0 } = {}) {
    const R = r * M;
    const painters = { bag: bagShape, scrap: scrapShape, box: boxShape, rebar: rebarShape, tire: tireShape };
    const items = [];
    const count = Math.round(r * r * 34 + 9);
    for (let i = 0; i < count; i++) {
      const dist = Math.sqrt(rng.next());
      const a = rng.range(0, 6.28);
      const [lx, ly] = [Math.cos(a) * dist * R, Math.sin(a) * dist * R * squash];
      const kind = rng.weighted(weights);
      items.push({ dist, draw: painters[kind](lx * Math.cos(rot * DEG) - ly * Math.sin(rot * DEG), lx * Math.sin(rot * DEG) + ly * Math.cos(rot * DEG), rng.range(16, 34)) });
    }
    items.sort((a, b) => b.dist - a.dist);
    const under = path(blobPath(0, 0, R * 1.14, rng, { points: 11, wobble: 0.16, squash, rot: rot * DEG }), { fill: '#100e0c', opacity: 0.86, filter: 'url(#b8)' });
    return place(x * M, y * M, 0, under + g(items.map((i) => i.draw).join(''), { filter: 'url(#ds)' }));
  }

  /** Small rubbish, thick along the walls and thin down the middle. */
  function litter(floors, count) {
    const painters = [
      (x, y) => place(x, y, rng.range(0, 180), rect(-4, -8, 8, 16, { fill: rng.pick(['#5e5e59', '#5a2c28', '#2f4a55', '#6d5a2a']), stroke: '#0a0a0a', 'stroke-width': 1.2, rx: 2 })),
      (x, y) => place(x, y, rng.range(0, 180), path('M-10 -7L8 -9L12 6L-8 8Z', { fill: rng.pick(['#6a665a', '#5a564c', '#747062']), stroke: '#201e19', 'stroke-width': 1, opacity: 0.75 })),
      (x, y) => scrapShape(x, y, rng.range(6, 12)),
      (x, y) => circle(x, y, rng.range(3, 6), { fill: rng.pick(['#1a1a1a', '#3a3a38', '#3b2a1c']), stroke: '#060606', 'stroke-width': 1 }),
      (x, y) => place(x, y, rng.range(0, 180), rect(-11, -2.5, 22, 5, { fill: rng.pick(['#4f5a5c', '#37514a', '#4e3e28']), stroke: '#0a0a0a', 'stroke-width': 1, rx: 2 })),
    ];
    const out = [];
    const xs = floors.flat().map((p) => p[0]);
    const ys = floors.flat().map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let tries = 0; out.length < count && tries < count * 60; tries++) {
      const p = [rng.range(minX, maxX), rng.range(minY, maxY)];
      const floor = floors.find((poly) => pointInPoly(p, poly));
      if (!floor || !rng.chance(Math.exp(-distToPoly(p, floor) / 0.55) + 0.03)) continue;
      out.push(rng.pick(painters)(p[0] * M, p[1] * M));
    }
    return out.join('');
  }

  function crackPx(x, y, angleDeg, len, color = '#100e0c', w = 2.6) {
    let a = angleDeg * DEG;
    let [cx, cy] = [x, y];
    let d = `M${round(cx)} ${round(cy)}`;
    let branch = '';
    for (let t = 0; t < len; t += 16) {
      a += rng.jitter(0.55);
      cx += Math.cos(a) * 16;
      cy += Math.sin(a) * 16;
      d += `L${round(cx)} ${round(cy)}`;
      if (rng.chance(0.09)) branch += crackPx(cx, cy, a / DEG + rng.pick([-50, 50]), len * 0.4, color, w * 0.7);
    }
    return path(d, { fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linejoin': 'round' }) + branch;
  }

  function puddle(x, y, r, { squash = 0.6, rot = 0 } = {}) {
    const axis = rot * DEG;
    const lobe = (t, side, size) => blobPath(
      (x + Math.cos(axis) * r * t - Math.sin(axis) * r * side) * M,
      (y + Math.sin(axis) * r * t + Math.cos(axis) * r * side) * M,
      r * size * M, rng, { points: 10, wobble: 0.2, squash: 0.8, rot: axis },
    );
    const d = blobPath(x * M, y * M, r * M, rng, { points: 12, wobble: 0.15, squash, rot: axis })
      + lobe(rng.range(0.5, 0.8), rng.jitter(0.3), rng.range(0.34, 0.46))
      + lobe(-rng.range(0.5, 0.8), rng.jitter(0.3), rng.range(0.3, 0.42));
    const lip = path(d, { fill: 'none', stroke: '#14110d', 'stroke-width': 10, opacity: 0.5, filter: 'url(#b4)' });
    return { d, draw: lip + path(d, { fill: 'url(#water)', opacity: 0.84 }) };
  }

  /* ---------- light ---------- */

  const glows = new Map();
  const glowId = (color) => {
    if (!glows.has(color)) {
      const id = uid('glow');
      glows.set(color, id);
      defs.push(`<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="1"/><stop offset=".45" stop-color="${color}" stop-opacity=".42"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`);
    }
    return glows.get(color);
  };
  defs.push('<radialGradient id="nightHole"><stop offset="0" stop-color="#000" stop-opacity="1"/><stop offset=".5" stop-color="#000" stop-opacity=".62"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>');

  /**
   * Light inside a room: dim all over, pools under the lamps. No sky gets in, so it is the same by night and by day.
   * Lay it inside a group clipped to the rooms: it covers the whole map otherwise.
   * @param {{ x: number, y: number, r: number, color: string, strength?: number, tint?: number }[]} lamps  metres
   */
  function roomLight(lamps, { dark = '#6d6874' } = {}) {
    const id = uid('roomLight');
    const holes = lamps.map((l) => circle(l.x * M, l.y * M, l.r * M, { fill: 'url(#nightHole)', opacity: l.strength ?? 1 })).join('');
    defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${holes}</mask>`);
    const tints = lamps.map((l) => circle(l.x * M, l.y * M, l.r * M, { fill: `url(#${glowId(l.color)})`, opacity: l.tint ?? 0.3 })).join('');
    return rect(0, 0, W, H, { fill: dark, mask: `url(#${id})`, style: 'mix-blend-mode:multiply' }) + g(tints, { style: 'mix-blend-mode:screen' });
  }

  /**
   * Night, for both layers: darkness with holes at the lights, colour in the pools. Open floors (`floors`: `{ d, ambient }`)
   * keep some sky.
   */
  function nightLight({ night = '#8a889e', roofShade = '#aca6a6', floors }) {
    const holes = lights.map((l) => circle(l.x * M, l.y * M, l.r * M, { fill: 'url(#nightHole)', opacity: l.strength })).join('');
    const sky = floors.map(({ d, ambient }) => path(d, { fill: '#000', opacity: ambient, filter: 'url(#shadowBlur)' })).join('');
    defs.push(`<mask id="nightMask" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${sky}${holes}</mask>`);
    const tints = lights.map((l) => circle(l.x * M, l.y * M, l.r * M, { fill: `url(#${glowId(l.color)})`, opacity: l.tint })).join('');
    defs.push(`<radialGradient id="vignette" cx=".46" cy=".44" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>`);
    const dark = rect(0, 0, W, H, { fill: night, mask: 'url(#nightMask)', style: 'mix-blend-mode:multiply' })
      + g(tints, { style: 'mix-blend-mode:screen' })
      + rect(0, 0, W, H, { fill: 'url(#vignette)' });
    return { ground: dark, roofs: rect(0, 0, W, H, { fill: roofShade, style: 'mix-blend-mode:multiply' }) + dark };
  }

  /**
   * Day under a dusty sun: `floor` goes straight over the bare floor (pale sunlit dust, the things standing on it keep
   * their contrast), `ground` and `roofs` over the finished layers (greyer roofs, so the walkable ground reads).
   */
  function dayLight({ sun = '#ffeedd', floorLift = '#4a372a', roofGrey = 0.34, roofSun = '#efe3d6', haze = '#c8743c', hazeOpacity = 0.06 } = {}) {
    const air = rect(0, 0, W, H, { fill: haze, opacity: hazeOpacity });
    return {
      floor: rect(0, 0, W, H, { fill: floorLift, style: 'mix-blend-mode:screen' }),
      ground: rect(0, 0, W, H, { fill: sun, style: 'mix-blend-mode:multiply' }) + air,
      roofs: rect(0, 0, W, H, { fill: '#808080', opacity: roofGrey, style: 'mix-blend-mode:saturation' }) + rect(0, 0, W, H, { fill: roofSun, style: 'mix-blend-mode:multiply' }) + air,
    };
  }

  /** A layer with transparency: whatever is laid `over` the art stays inside the art's own outline. */
  function cutOut(art, over) {
    const [artId, maskId] = [uid('art'), uid('cut')];
    const use = `<use href="#${artId}"/>`;
    return `<defs><g id="${artId}">${art}</g><mask id="${maskId}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">${use}</mask></defs>`
      + g(use + over, { mask: `url(#${maskId})`, style: 'isolation:isolate' });
  }

  /** Everything the art refers to, as it stands. */
  const allDefs = (time = 'night') => `${defs.join('\n')}${skyDefs(time, W, H)}`;

  /** Wrap the finished layers in the document. `scale`: file pixels per map pixel, for maps too large to bake in full. */
  function document(body, { time = 'night', scale = 1 } = {}) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W * scale}" height="${H * scale}" viewBox="0 0 ${W} ${H}">\n<defs>${allDefs(time)}</defs>\n${body}\n</svg>\n`;
  }

  return {
    W, H, rng, defs, uid, over, glow, unlit, fit, lights, addLight,
    roofBlock, container, habModule, dome, domeRuin, hatchShape,
    vent, acUnit, tank, dish, mast,
    barrel, barrelDown, crate, dumpster, crawlerWreck, generator, doorFrame, bulb, pipe, cable, lampLine, laundry, neonText, neonLine,
    catwalk, eave, scrapFence, weldPlate, vendingMachine,
    roomFloor, roomWall, doorJambs, doorLeaf, counter, shelf, stove, workbench, lathe, jukebox, basin,
    bed, stool, chair, table, sofa, rug, poolTable, gasBottle, engineBlock, weldCart, sack,
    tireShape, bagShape, scrapShape, junkPile, litter, crackPx, puddle,
    nightLight, dayLight, roomLight, cutOut, allDefs, document,
  };
}
