/**
 * A dead spaceship from above, on top of `createArt`: hull plating, the top of the fore hull, turrets, the engine end.
 *
 * Everything here is drawn in the ship's own frame: `u` runs from the nose to the stern, `v` across, plus to the south,
 * metres, 1 m = `M` px. `frame()` turns that into map pixels, so the same hull goes on the tactical map and, shrunk, on
 * the region. SVG filters with a user-space region work only outside the frame: apply them to the framed group.
 */
import { M, circle, ellipse, g, line, makeRng, mix, path, place, polyPath, rect, shade, textPath } from './map-art.mjs';
import {
  COMMAND, ENGINE, FORE_OUTLINE, MID, NECK, NOZZLES, PYLON, RADIATOR_N, RADIATOR_S, SPONSON, TILT,
} from './sawyard-plan.mjs';

const round = (n) => Math.round(n * 100) / 100;
const TILT_DEG = (TILT * 180) / Math.PI;

export const HULL_PAINT = { steel: '#7f8688', dark: '#5f676a', stripe: '#3f5966', warn: '#a8892f', red: '#74382a', scar: '#23201d' };

/** The transform that puts ship metres on a map. `at`: where `u` 33, `v` 0 lands, map metres. */
export const shipTransform = ([x, y], scale = 1) => `translate(${x * M} ${y * M}) rotate(${round(-TILT_DEG)}) scale(${scale}) translate(${-33 * M} 0)`;

/**
 * @param {object} art  the kit from `createArt`
 * @param {object} options
 * @param {number[]} options.at     where the middle of the hull lies, map metres
 * @param {number} [options.scale]  ship metres to map metres
 * @param {number} [options.seed]
 */
export function createHulk(art, { at, scale = 1, seed = 1 }) {
  const rng = makeRng(seed);
  const frame = (inner, o = {}) => g(inner, { transform: shipTransform(at, scale), ...o });

  art.defs.push(`<linearGradient id="bell" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#16181a"/><stop offset=".3" stop-color="#7a7f80"/><stop offset=".55" stop-color="#4a4f51"/><stop offset="1" stop-color="#0d0e0f"/></linearGradient>`);

  const clipTo = (pts) => {
    const id = art.uid('hull');
    art.defs.push(`<clipPath id="${id}"><path d="${polyPath(pts)}"/></clipPath>`);
    return `url(#${id})`;
  };

  const box = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const bounds = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];

  /** Plates across a polygon: rows along the hull, odd joints, a tone of their own, seams and rivets. */
  function plating(pts, { tone = HULL_PAINT.steel, row = [1.6, 2.8], len = [2.4, 5], rust = 0.1, rivets = true } = {}) {
    const [u0, v0, u1, v1] = bounds(pts);
    let plates = '';
    let seams = '';
    let dots = '';
    for (let v = v0 - 0.2; v < v1;) {
      const h = rng.range(...row);
      for (let u = u0 - rng.range(0, 2); u < u1;) {
        const w = rng.range(...len);
        const worn = rng.chance(rust);
        plates += rect(u * M, v * M, w * M, h * M, { fill: worn ? mix(shade(tone, rng.jitter(0.08)), rng.pick(['#6a4029', '#7f4d2b']), rng.range(0.3, 0.6)) : shade(tone, rng.jitter(0.1) - 0.02) });
        seams += `M${round(u * M)} ${round(v * M)}V${round((v + h) * M)}`;
        if (rivets) for (let k = 0.3; k < w; k += 0.6) dots += `M${round((u + k) * M)} ${round((v + 0.11) * M)}h.1`;
        u += w;
      }
      seams += `M${round(u0 * M)} ${round(v * M)}H${round(u1 * M)}`;
      v += h;
    }
    return g(plates + path(seams, { fill: 'none', stroke: '#14171a', 'stroke-width': 3.4, opacity: 0.85 })
      + path(seams, { fill: 'none', stroke: '#fff', 'stroke-width': 1.2, opacity: 0.12, transform: 'translate(2 2.5)' })
      + (dots ? path(dots, { fill: 'none', stroke: '#101214', 'stroke-width': 5, 'stroke-linecap': 'round', opacity: 0.65 }) : ''), { 'clip-path': clipTo(pts) });
  }

  /** The edge of a block: a chamfer lit towards the upper left, dark away from it. */
  function chamfer(pts, { width = 46 } = {}) {
    const d = polyPath(pts);
    return g(path(d, { fill: 'none', stroke: '#fff', 'stroke-width': width, opacity: 0.1, transform: 'translate(-5 -7)' })
      + path(d, { fill: 'none', stroke: '#000', 'stroke-width': width * 1.1, opacity: 0.32, transform: 'translate(7 9)' })
      + path(d, { fill: 'none', stroke: '#0c0e10', 'stroke-width': 3, opacity: 0.6, transform: 'translate(0 0)' }), { 'clip-path': clipTo(pts) })
      + path(d, { fill: 'none', stroke: '#08090a', 'stroke-width': 8, 'stroke-linejoin': 'round' });
  }

  /** Shadow a raised shape throws on what lies under it. */
  const castFrom = (pts, height) => path(polyPath(pts), { fill: '#000', opacity: 0.5, transform: `translate(${height * 16} ${height * 22})`, filter: 'url(#b8)' });

  /** A raised block on a roof: its shadow, its plates, its edge. */
  function raised(pts, height, o = {}) {
    return { shadow: castFrom(pts, height), body: plating(pts, { row: [1.1, 1.8], len: [1.6, 3.2], ...o }) + chamfer(pts, { width: 30 }) };
  }

  /** A heavy door in the hull, a square of plate with hazard corners. */
  function cargoDoor(u0, v0, u1, v1) {
    const [x, y, w, h] = [u0 * M, v0 * M, (u1 - u0) * M, (v1 - v0) * M];
    let s = rect(x, y, w, h, { fill: '#3c4245', stroke: '#0c0d0e', 'stroke-width': 6 });
    for (let i = 1; i < 6; i++) s += line(x + (w * i) / 6, y + 8, x + (w * i) / 6, y + h - 8, { stroke: '#000', 'stroke-width': 4, opacity: 0.4 });
    s += line(x, y + h / 2, x + w, y + h / 2, { stroke: '#050606', 'stroke-width': 9 })
      + line(x, y + h / 2 + 5, x + w, y + h / 2 + 5, { stroke: '#fff', 'stroke-width': 1.5, opacity: 0.15 });
    for (const [cx, cy] of [[x, y], [x + w - 70, y], [x, y + h - 70], [x + w - 70, y + h - 70]]) s += rect(cx, cy, 70, 70, { fill: 'url(#hazard)', opacity: 0.75, filter: 'url(#wearLight)' });
    return s;
  }

  /** Attitude thrusters: four small bells on a pod. */
  function rcsPod(u, v) {
    let s = rect(-55, -55, 110, 110, { fill: '#3a4043', stroke: '#0b0c0d', 'stroke-width': 4, rx: 10 });
    for (const [x, y] of [[-26, -26], [26, -26], [-26, 26], [26, 26]]) s += circle(x, y, 19, { fill: '#121314', stroke: '#6c7274', 'stroke-width': 3 }) + circle(x, y, 8, { fill: '#000' });
    return place(u * M, v * M, 0, rect(-49, -45, 110, 110, { fill: '#000', opacity: 0.45, rx: 10 }) + s);
  }

  /** A turret on its ring. `aim`: degrees in the ship's frame, 0 towards the stern. */
  function turret(u, v, r, aim, { barrels = 2 } = {}) {
    const R = r * M;
    let gun = '';
    const spread = barrels === 1 ? [0] : [-R * 0.2, R * 0.2];
    for (const off of spread) {
      gun += rect(R * 0.4, off - R * 0.075, R * 1.5, R * 0.15, { fill: '#2b2f31', stroke: '#090a0b', 'stroke-width': 3 })
        + rect(R * 1.74, off - R * 0.11, R * 0.2, R * 0.22, { fill: '#17191a', stroke: '#090a0b', 'stroke-width': 3 })
        + rect(R * 0.4, off - R * 0.075, R * 1.5, R * 0.05, { fill: '#fff', opacity: 0.18 });
    }
    const hexPts = Array.from({ length: 8 }, (_, i) => [Math.cos(((i + 0.5) / 8) * Math.PI * 2) * R * 0.66, Math.sin(((i + 0.5) / 8) * Math.PI * 2) * R * 0.66]);
    const hex = `M${hexPts.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}Z`;
    const head = rect(-R * 0.1, -R * 0.42, R * 0.6, R * 0.84, { fill: '#3b4144', stroke: '#090a0b', 'stroke-width': 3 });
    const body = path(hex, { fill: '#4a5154', stroke: '#090a0b', 'stroke-width': 5 })
      + path(hex, { fill: 'url(#domeShade)' })
      + rect(-R * 0.42, -R * 0.2, R * 0.3, R * 0.4, { fill: '#1b1f22', stroke: '#090a0b', 'stroke-width': 2.5 })
      + circle(-R * 0.27, 0, R * 0.09, { fill: '#587079' });
    const ring = circle(9, 12, R, { fill: '#000', opacity: 0.5 })
      + circle(0, 0, R, { fill: '#343a3d', stroke: '#090a0b', 'stroke-width': 6 })
      + circle(0, 0, R * 0.88, { fill: 'none', stroke: 'url(#hazard)', 'stroke-width': R * 0.12, opacity: 0.8 })
      + circle(0, 0, R * 0.78, { fill: '#25292b', stroke: '#090a0b', 'stroke-width': 3 });
    return place(u * M, v * M, 0, ring + g(gun + head + body, { transform: `rotate(${aim})` }));
  }

  /** A faded word painted on the hull, metres. */
  function hullText(text, u, v, h, { color = '#c8c2a8', rot = 0, opacity = 0.55, w = 0.15 } = {}) {
    const { d } = textPath(text, 0, 0, h * M);
    return place(u * M, v * M, rot, path(d, { fill: 'none', stroke: color, 'stroke-width': w * M, 'stroke-linecap': 'square', opacity, filter: 'url(#wearSmall)' }));
  }

  /** Soot and scratches of the fall, on a roof. */
  function scars(pts, count) {
    const [u0, v0, u1, v1] = bounds(pts);
    let s = '';
    for (let i = 0; i < count; i++) {
      const [u, v] = [rng.range(u0, u1), rng.range(v0, v1)];
      const len = rng.range(1.2, 5);
      const a = rng.range(-0.5, 0.5);
      s += line(u * M, v * M, (u + Math.cos(a) * len) * M, (v + Math.sin(a) * len) * M, { stroke: '#120f0d', 'stroke-width': rng.range(4, 13), opacity: rng.range(0.25, 0.6), 'stroke-linecap': 'round' })
        + line(u * M, v * M + 4, (u + Math.cos(a) * len) * M, (v + Math.sin(a) * len) * M + 4, { stroke: '#b9b6ac', 'stroke-width': 1.6, opacity: 0.2, 'stroke-linecap': 'round' });
    }
    return g(s, { 'clip-path': clipTo(pts) });
  }

  /** Burnt-on soot, thick at the leading faces. */
  function soot(pts, spots) {
    const s = spots.map(([u, v, r, squash = 0.6]) => ellipse(u * M, v * M, r * M, r * squash * M, { fill: '#0d0c0b', opacity: 0.4, filter: 'url(#b32)' })).join('');
    return g(s, { 'clip-path': clipTo(pts) });
  }

  /** The top of the fore hull, the whole thing. `turrets`: draw the guns too. */
  function foreTop({ detail = true } = {}) {
    const lower = plating([...PYLON], { tone: shade(HULL_PAINT.dark, 0.06), row: [1, 1.6], len: [1.4, 2.8] }) + plating(SPONSON, { tone: HULL_PAINT.dark, row: [1.3, 2], len: [2, 3.6] });
    const lowerEdge = chamfer(SPONSON, { width: 34 }) + chamfer(PYLON, { width: 22 });

    // what the taller blocks throw onto the gun gallery
    const onGallery = g(path(polyPath(MID), { fill: '#000', opacity: 0.7, transform: 'translate(55 75)', filter: 'url(#b16)' }), { 'clip-path': clipTo([...SPONSON, ...PYLON]) });

    const body = [
      plating(COMMAND, { tone: HULL_PAINT.steel }), plating(NECK, { tone: shade(HULL_PAINT.dark, -0.08), row: [1, 1.7], len: [1.5, 2.6] }),
      plating(MID, { tone: shade(HULL_PAINT.steel, -0.06) }),
      plating([[27, -8], [27, -10], [28.5, -9.2], [30, -10.6], [32, -9.4], [32, -7.6], [27, -7.6]], { tone: HULL_PAINT.dark, row: [0.9, 1.3], len: [1, 1.8] }),
    ].join('');

    // old colours: a band down the hull, a stripe round the neck
    const paint = g(
      rect(21 * M, -7.1 * M, 19 * M, 0.5 * M, { fill: HULL_PAINT.stripe }) + rect(21 * M, 6.6 * M, 19 * M, 0.5 * M, { fill: HULL_PAINT.stripe })
      + rect(2.4 * M, -9.2 * M, 10.5 * M, 0.5 * M, { fill: HULL_PAINT.stripe }) + rect(2.4 * M, 8.7 * M, 10.5 * M, 0.5 * M, { fill: HULL_PAINT.stripe })
      + rect(15.6 * M, -5 * M, 0.7 * M, 10 * M, { fill: HULL_PAINT.warn }) + rect(19.7 * M, -5 * M, 0.7 * M, 10 * M, { fill: HULL_PAINT.warn })
      + rect(0.5 * M, -4.6 * M, 1 * M, 9.2 * M, { fill: HULL_PAINT.red }),
      { filter: 'url(#wearLight)', opacity: 0.7 },
    );

    const outline = chamfer(COMMAND) + chamfer(NECK, { width: 30 }) + chamfer(MID);

    if (!detail) return { lower: lower + lowerEdge, body: body + paint + outline };

    // the bridge: a stepped block on the command section, the canopy in its nose
    const bridgePts = [[5, -5.5], [10.5, -5.5], [12, -4], [12, 4], [10.5, 5.5], [5, 5.5], [3.8, 3.6], [3.8, -3.6]];
    const bridge = raised(bridgePts, 3);
    const canopy = [[3.9, -3.3], [5.4, -3.8], [5.4, 3.8], [3.9, 3.3]];
    let glass = path(polyPath(canopy), { fill: '#16242c', stroke: '#090a0b', 'stroke-width': 7 })
      + path(polyPath([[4.1, -3], [4.7, -3.2], [4.7, 1], [4.1, 1.4]]), { fill: '#5d7a86', opacity: 0.22 });
    for (let v = -2.4; v <= 2.4; v += 1.2) glass += line(3.95 * M, v * M, 5.35 * M, v * 1.1 * M, { stroke: '#3a4145', 'stroke-width': 7 });

    // the spine: conduits over the mid body, broken by the turret ring
    const spinePts = box(21.4, -1.7, 38.2, 1.7);
    const spine = raised(spinePts, 1.4, { tone: HULL_PAINT.dark });
    let conduits = '';
    for (const v of [-1, 0, 1]) conduits += art.pipe([[21.6, v * 0.75], [38, v * 0.75]], { w: 15, color: v ? '#5c6062' : '#70553a' });
    for (let u = 22.5; u < 38; u += 2.5) conduits += rect(u * M, -1.5 * M, 18, 3 * M, { fill: '#2b2f31', stroke: '#0b0c0d', 'stroke-width': 2.5 });

    // the neck: the trunk of pipes in the open
    let trunk = '';
    for (const v of [-3.8, -2.9, 2.9, 3.8]) trunk += art.pipe([[15.2, v], [20.8, v]], { w: 22, color: v > 0 ? '#54595b' : '#6e4e36' });
    for (const u of [16.9, 18.9]) trunk += rect(u * M, -4.8 * M, 30, 9.6 * M, { fill: '#30363a', stroke: '#0b0c0d', 'stroke-width': 3 });
    trunk += rect(15.3 * M, -1.3 * M, 5.4 * M, 2.6 * M, { fill: 'url(#grate)', stroke: '#0c0d0e', 'stroke-width': 4, opacity: 0.85 });

    const fittings = [
      art.dish(6.9, -3.1, 1), art.mast(9, 0, 3), art.vent(8.2, 3.1, 0.34), art.vent(10.6, -2.2, 0.28), art.vent(7.2, 1.7, 0.24),
      rcsPod(3.2, -8.7), rcsPod(3.2, 8.7), rcsPod(12.2, 8.3), rcsPod(38.4, 6.6), rcsPod(22.3, -6.5),
      art.hatchShape(14 * M, 6 * M, 42), art.hatchShape(14 * M, -6 * M, 42), art.hatchShape(9.5 * M, 7 * M, 38),
      art.vent(23.8, 7.3, 0.22), art.vent(29.4, 6.9, 0.3), art.vent(38.8, 3.6, 0.22), art.vent(31.6, -6.9, 0.26), art.vent(34.6, -2.8, 0.22),
      art.weldPlate(10.8, 8, 2, 0.9, 8), art.weldPlate(34.6, 2.2, 1.6, 0.7, -3),
    ].join('');

    const decals = cargoDoor(22.6, 2.4, 27.5, 6.2) + cargoDoor(32.2, 2.4, 37.4, 6.2)
      + hullText('КТ-4417', 22.2, -6, 2.3, { w: 0.26, opacity: 0.8 })
      + hullText('4417', 24, 14.8, 1.5, { w: 0.13, opacity: 0.4 });

    const worn = scars(COMMAND, 9) + scars(MID, 16) + scars(SPONSON, 5)
      + soot(COMMAND, [[1, 0, 6, 1.5], [2.6, -8, 3], [2.6, 8, 3], [13, -9, 3], [13, 9, 3]])
      + soot(MID, [[21.5, -7, 4], [21.5, 7, 4], [40, 0, 5, 1.8], [28, -8, 3]]);

    return {
      lower: lower + onGallery + lowerEdge,
      body: body + paint + decals + worn + outline
        + spine.shadow + spine.body + conduits + trunk + bridge.shadow + bridge.body + glass + fittings,
    };
  }

  /** Where the hull roof ends at the cut: skin stripped back, frames showing, the sawn edge. */
  function sawnEdge() {
    const opened = box(38.7, -8, 40, 8);
    let s = rect(38.7 * M, -8 * M, 1.3 * M, 16 * M, { fill: '#0e1011' });
    for (let v = -7.6; v < 8; v += 1.2) s += rect(38.7 * M, v * M, 1.3 * M, 26, { fill: '#464c4f', stroke: '#0b0c0d', 'stroke-width': 3 });
    s += rect(39.76 * M, -8 * M, 24, 16 * M, { fill: '#a7adaf', stroke: '#0b0c0d', 'stroke-width': 3 }) + rect(38.62 * M, -8 * M, 16, 16 * M, { fill: '#8a7b5c', opacity: 0.6, filter: 'url(#wearSmall)' });
    return g(s, { 'clip-path': clipTo(opened) });
  }

  /** The bell of an engine, seen from above. */
  function nozzle(v, { half = 2.75 } = {}) {
    const pts = [[63, v - 1.5], [64.2, v - 1.7], [67.6, v - half], [67.6, v + half], [64.2, v + 1.7], [63, v + 1.5]];
    let s = path(polyPath(pts), { fill: 'url(#bell)', stroke: '#090a0b', 'stroke-width': 6 });
    for (let u = 64.4; u < 67.6; u += 0.55) {
      const h = 1.7 + ((u - 64.2) / 3.4) * (half - 1.7);
      s += line(u * M, (v - h) * M, u * M, (v + h) * M, { stroke: '#000', 'stroke-width': 4, opacity: 0.35 });
    }
    s += line(67.5 * M, (v - half) * M, 67.5 * M, (v + half) * M, { stroke: '#a0a6a8', 'stroke-width': 8, opacity: 0.5 });
    return { pts, s };
  }

  const nozzles = () => NOZZLES.map(([, v]) => nozzle(v));

  /** A radiator on its struts: fins along it, a frame round it. */
  function radiator(pts, { fins = 12 } = {}) {
    const [a, b, c, d] = pts;
    let s = path(polyPath(pts), { fill: '#3a4144', stroke: '#090a0b', 'stroke-width': 8 });
    for (let i = 1; i < fins; i++) {
      const t = i / fins;
      const [p, q] = [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], [d[0] + (c[0] - d[0]) * t, d[1] + (c[1] - d[1]) * t]];
      s += line(p[0] * M, p[1] * M, q[0] * M, q[1] * M, { stroke: '#9ca5a7', 'stroke-width': 11 })
        + line(p[0] * M + 4, p[1] * M + 2, q[0] * M + 4, q[1] * M + 2, { stroke: '#0c0e0f', 'stroke-width': 5 });
    }
    for (const t of [0.33, 0.66]) {
      const [p, q] = [[a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t], [b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t]];
      s += line(p[0] * M, p[1] * M, q[0] * M, q[1] * M, { stroke: '#3c4346', 'stroke-width': 16 });
    }
    return s;
  }

  const radiators = () => radiator(RADIATOR_N) + radiator(RADIATOR_S, { fins: 11 });

  /** One flat outline of the engine block, for the region and for shadows. */
  const silhouettes = { fore: polyPath(FORE_OUTLINE), engine: polyPath(ENGINE) };

  return { rng, frame, box, bounds, clipTo, plating, chamfer, raised, castFrom, turret, hullText, scars, foreTop, sawnEdge, nozzles, radiators, silhouettes, cargoDoor, rcsPod };
}

