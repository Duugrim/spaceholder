/**
 * «Каргодроп: площадка распиловки», план в метрах: корабль, что достают его турели, что стоит вокруг.
 * Общий для схем (`sketch-cargodrop-sawyard.mjs`) и для рисунка (`generate-cargodrop-sawyard.mjs`).
 *
 * Север сверху. Корабль задан своими координатами: u — от носа к корме, v — поперёк, плюс на юг.
 * Две карты: региональная (1000×700 м, остов в центре) и тактическая (110×75 м, сам остов, три уровня).
 */

/* ---------- the ship ---------- */

/** It came down at an angle to everything around it. `u` 33 is the middle of the hull. */
export const TILT = (6 * Math.PI) / 180;
export const shipAt = ([cx, cy]) => (u, v) => [cx + (u - 33) * Math.cos(TILT) + v * Math.sin(TILT), cy - (u - 33) * Math.sin(TILT) + v * Math.cos(TILT)];

export const COMMAND = [[2, -10], [13, -10], [15, -8], [15, 8], [13, 10], [2, 10], [2, 5], [0, 5], [0, -5], [2, -5]];
export const NECK = [[15, -5], [21, -5], [21, 5], [15, 5]];
export const MID = [[21, -8], [40, -8], [40, 8], [21, 8]];
export const PYLON = [[27, 8], [32, 8], [32, 11], [27, 11]];
export const SPONSON = [[22, 11], [35, 11], [37, 13.5], [35, 16], [22, 16], [20, 13.5]];
export const STUMP = [[27, -8], [27, -10], [28.5, -9.2], [30, -10.6], [32, -9.4], [32, -8]];
export const ENGINE = [[47, -11], [60, -11], [63, -8], [63, 8], [60, 11], [47, 11]];
export const RADIATOR_N = [[50, -11], [56, -11], [56, -19], [50, -19]];
export const RADIATOR_S = [[50, 11], [56, 11], [60, 17], [54, 18]];
export const NOZZLES = [[65, -6], [65, 0], [65, 6]];
export const CUT = { u: [40, 47], v: [-11, 11] };
export const SCAFFOLD = { u: [40.5, 46.5], v: [-8, -4] };

/** Hull as it stands: one outline from the blocks the ship is made of, the cut leaves it in two. */
export const FORE_OUTLINE = [
  [2, -10], [13, -10], [15, -8], [15, -5], [21, -5], [21, -8], [27, -8], [27, -10], [28.5, -9.2], [30, -10.6], [32, -9.4], [32, -8], [40, -8],
  [40, 8], [32, 8], [32, 11], [35, 11], [37, 13.5], [35, 16], [22, 16], [20, 13.5], [22, 11], [27, 11], [27, 8], [21, 8], [21, 5], [15, 5], [15, 8],
  [13, 10], [2, 10], [2, 5], [0, 5], [0, -5], [2, -5],
];
export const HOLD_OUTLINE = [
  [2, -10], [13, -10], [15, -8], [15, -5], [21, -5], [21, -8], [40, -8], [40, 8], [21, 8], [21, 5], [15, 5], [15, 8], [13, 10], [2, 10], [2, 5], [0, 5], [0, -5], [2, -5],
];

/* ---------- what the turrets can reach ---------- */

export const ROOF = 5;
export const SPONSON_ROOF = 3;
export const MOUNT = 2;
export const TARGET = 1;
export const DORSAL = [30, 0];
export const SIDE_S = { at: [26, 16], outward: 1, from: -80, to: 80 };
export const SIDE_N = { at: [8, -10], outward: -1, from: -70, to: 30 };
export const REGION_RANGE = 350;

/** Where a ray from inside the hull finally leaves a block. */
export function exitDistance([u0, v0], [du, dv], pts) {
  let far = 0;
  pts.forEach(([au, av], i) => {
    const [bu, bv] = pts[(i + 1) % pts.length];
    const [eu, ev] = [bu - au, bv - av];
    const det = du * ev - dv * eu;
    if (Math.abs(det) < 1e-9) return;
    const t = ((au - u0) * ev - (av - v0) * eu) / det;
    const s = ((au - u0) * dv - (av - v0) * du) / det;
    if (t > 0 && s >= 0 && s <= 1) far = Math.max(far, t);
  });
  return far;
}

/**
 * How far from the turret the shot first reaches a target on the ground, along a direction: the line of fire has to
 * clear every roof it passes over, the flattest of those limits decides. Blocks the engine room has lost don't count.
 */
export function reachAt(deg, muzzle, roofOf) {
  const dir = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  let slope = Infinity;
  for (const [pts, roof] of roofOf) {
    const d = exitDistance(DORSAL, dir, pts);
    if (d > 0) slope = Math.min(slope, (muzzle - roof) / d);
  }
  return (muzzle - TARGET) / slope;
}

export const blocks = (roof, sponsonRoof) => [[COMMAND, roof], [NECK, roof], [MID, roof], [SPONSON, sponsonRoof]];
export const reachBuried = (deg) => reachAt(deg, ROOF + MOUNT, blocks(ROOF, SPONSON_ROOF));
export const reachOnGround = (deg) => reachAt(deg, 10 + MOUNT, blocks(10, 8));

export function deadZone(P) {
  const pts = [];
  for (let deg = 0; deg < 360; deg += 2) {
    const d = reachBuried(deg);
    const a = (deg * Math.PI) / 180;
    pts.push(P(DORSAL[0] + Math.cos(a) * d, DORSAL[1] + Math.sin(a) * d));
  }
  return pts;
}

export function sector(P, { at, outward, from, to }, R) {
  const pts = [P(...at)];
  for (let phi = from; phi <= to; phi += 5) {
    const a = (phi * Math.PI) / 180;
    pts.push(P(at[0] + Math.sin(a) * R, at[1] + outward * Math.cos(a) * R));
  }
  return pts;
}

/* ---------- region map ---------- */

export const RW = 1000;
export const RH = 700;
export const HULK = [500, 350];
export const RP = shipAt(HULK);
export const TACTICAL = { x: 445, y: 312.5, w: 110, h: 75 };

export const RIDGE_NW = [[250, 190], [330, 130], [430, 110], [470, 140], [400, 180], [300, 220]];
export const RIDGE_S = [[390, 500], [470, 520], [600, 510], [690, 540], [640, 570], [480, 570], [400, 550]];
export const WRECK_W = [[270, 310], [335, 290], [345, 315], [280, 338]];
export const WRECK_NE = [[640, 170], [720, 150], [730, 185], [650, 205]];
export const SPONSON_LOST = [[628, 282], [662, 276], [665, 292], [632, 298]];
export const CRATER = [730, 490, 78, 58];
export const ellipsePts = ([cx, cy, rx, ry]) => Array.from({ length: 24 }, (_, i) => [cx + Math.cos((i / 24) * 2 * Math.PI) * rx, cy + Math.sin((i / 24) * 2 * Math.PI) * ry]);
export const OLD_HULK = [[60, 540], [190, 520], [200, 560], [75, 600]];

/** What the gang set up round the hulk: a minefield on the road, posts, a patrol going round. */
export const MINES = [[345, 345], [430, 322], [440, 362], [352, 392]];
export const GANG_POSTS = [[310, 430], [380, 138], [690, 150]];
export const PATROL_R = 230;

/** The ground a blocker hides from the dorsal turret: everything behind it out to the end of the range. Region metres. */
export function turretShadow(pts) {
  const [cx, cy] = HULK;
  const mid = Math.atan2(pts.reduce((s, p) => s + p[1], 0) / pts.length - cy, pts.reduce((s, p) => s + p[0], 0) / pts.length - cx);
  const rel = (p) => {
    let a = Math.atan2(p[1] - cy, p[0] - cx) - mid;
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  };
  const sorted = [...pts].sort((p, q) => rel(p) - rel(q));
  const [lo, hi] = [sorted[0], sorted[sorted.length - 1]];
  const out = [lo];
  for (let i = 0; i <= 16; i++) {
    const a = mid + rel(lo) + ((rel(hi) - rel(lo)) * i) / 16;
    out.push([cx + Math.cos(a) * REGION_RANGE, cy + Math.sin(a) * REGION_RANGE]);
  }
  out.push(hi);
  return out;
}

/* ---------- tactical map ---------- */

export const TW = 110;
export const TH = 75;
/** Where the middle of the hull lies on the tactical map. */
export const SHIP_CENTRE = [55, 36];
export const TP = shipAt(SHIP_CENTRE);
export const CONTAINERS = [[84, 57.5, 6, 2.44], [84, 67, 6, 2.44], [94, 59, 2.44, 6]];
export const HEAP = [[36, 60], [41, 58], [47, 60], [49, 64], [44, 67], [38, 66]];
