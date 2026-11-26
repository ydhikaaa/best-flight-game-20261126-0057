// world.js — builds the Kestrel valley: coast, river, fields, town, forest,
// the strip at Kestrel Field and the eight sky rings of the circuit.
// Deterministic (seeded) so every sortie flies the same valley.

import { WORLD_SIZE, RUNWAY, RING_COUNT } from './config.js';

// Small seeded RNG (mulberry32) — the valley never changes between visits.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The coastline: sea lies west of this x for a given northing y.
export function coastX(y) {
  return 760 + 300 * Math.sin(y * 0.00085) + 120 * Math.sin(y * 0.0021 + 1.7);
}

// The river: a curving centreline from the north hills to the south marsh.
export function riverX(y) {
  return 2050 + 420 * Math.sin(y * 0.0006 + 0.4) + 160 * Math.sin(y * 0.0017);
}

export function buildWorld() {
  const rng = makeRng(20261126);
  const S = WORLD_SIZE;

  // --- fields: a patchwork of rectangles over the dry land ---------------
  const fields = [];
  const cell = 600;
  for (let gy = 0; gy < S / cell; gy++) {
    for (let gx = 0; gx < S / cell; gx++) {
      const x = gx * cell + (rng() - 0.5) * 60;
      const y = gy * cell + (rng() - 0.5) * 60;
      const w = cell - 26 - rng() * 40;
      const h = cell - 26 - rng() * 40;
      const cx = x + w / 2, cy = y + h / 2;
      if (cx < coastX(cy) + 90) continue;              // in the sea
      if (Math.abs(cx - riverX(cy)) < 190) continue;   // in the river
      if (Math.hypot(cx - 4750, cy - 4350) < 780) continue; // the town plot
      if (Math.abs(cx - RUNWAY.cx) < 185 && Math.abs(cy - RUNWAY.cy) < 730) continue; // the airfield
      fields.push({
        x, y, w, h,
        tone: rng(),
        cropRows: rng() < 0.45,
        fallow: rng() < 0.11,
      });
    }
  }

  // --- river as a ribbon of quads ----------------------------------------
  const river = [];
  for (let y = 0; y < S; y += 300) {
    river.push({ x: riverX(y), y, half: 68 + 22 * Math.sin(y * 0.0013 + 2.0) });
  }

  // --- the town of Alderport: streets and rooftops ------------------------
  const town = { cx: 4750, cy: 4350, buildings: [], roads: [] };
  for (let i = 0; i < 5; i++) {
    town.roads.push({ x: town.cx - 560 + i * 280, y: town.cy - 560, w: 34, h: 1120 });
    town.roads.push({ x: town.cx - 560, y: town.cy - 560 + i * 280, w: 1120, h: 34 });
  }
  for (let bx = 0; bx < 4; bx++) {
    for (let by = 0; by < 4; by++) {
      const blockX = town.cx - 560 + bx * 280 + 44;
      const blockY = town.cy - 560 + by * 280 + 44;
      const n = 3 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        town.buildings.push({
          x: blockX + rng() * 120,
          y: blockY + rng() * 120,
          w: 52 + rng() * 55,
          d: 52 + rng() * 55,
          h: 13 + rng() * rng() * 46,
          tone: rng(),
        });
      }
    }
  }

  // --- forests: clumps of trees on the hills and along the river ---------
  const trees = [];
  const groves = [
    { x: 5600, y: 6100, r: 620 }, { x: 1250, y: 5900, r: 520 },
    { x: 6100, y: 1750, r: 560 }, { x: 3300, y: 5650, r: 430 },
  ];
  for (const g of groves) {
    const n = 130;
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * g.r;
      trees.push({ x: g.x + Math.cos(a) * rr, y: g.y + Math.sin(a) * rr, s: 0.7 + rng() * 0.8 });
    }
  }
  for (let i = 0; i < 160; i++) {
    const y = rng() * S;
    trees.push({ x: riverX(y) + (rng() < 0.5 ? -1 : 1) * (110 + rng() * 130), y, s: 0.7 + rng() * 0.8 });
  }

  // --- clouds: slow puffs high over the valley ----------------------------
  const clouds = [];
  for (let i = 0; i < 34; i++) {
    clouds.push({
      x: rng() * S, y: rng() * S, z: 470 + rng() * 260,
      s: 130 + rng() * 240, drift: 1.2 + rng() * 1.6,
    });
  }

  // --- the circuit: eight rings out over the valley and home -------------
  const rings = [
    { x: 3600, y: 2450, z: 150 },
    { x: 2500, y: 3600, z: 230 },
    { x: 1500, y: 4900, z: 300 },
    { x: 2900, y: 5750, z: 260 },
    { x: 4750, y: 5050, z: 210 },
    { x: 5900, y: 3900, z: 320 },
    { x: 5650, y: 2350, z: 190 },
    { x: 4350, y: 1500, z: 140 },
  ].slice(0, RING_COUNT);
  // Each ring faces the pilot arriving from the previous point of the course.
  let px = RUNWAY.cx, py = RUNWAY.cy - 500;
  for (const r of rings) {
    r.face = Math.atan2(r.x - px, r.y - py); // heading of travel, radians
    px = r.x; py = r.y;
  }

  // --- Kestrel Field's hangars: low prisms flanking the strip -------------
  const hangars = [
    { x: 3395, y: 980, w: 118, d: 64, h: 17, tone: 0.15 },
    { x: 3415, y: 1085, w: 84, d: 52, h: 13, tone: 0.55 },
    { x: 3705, y: 1420, w: 104, d: 58, h: 15, tone: 0.85 },
    { x: 3730, y: 830, w: 66, d: 44, h: 10, tone: 0.35 },
  ];

  return { fields, river, town, trees, clouds, rings, hangars, size: S };
}

// Is a world point over the runway strip (with a small grass margin)?
export function overRunway(world, x, y, margin = 6) {
  const dx = x - RUNWAY.cx, dy = y - RUNWAY.cy;
  return Math.abs(dx) <= RUNWAY.width / 2 + margin && Math.abs(dy) <= RUNWAY.length / 2 + margin;
}

// Smallest angle between two headings, in degrees (0..180).
export function headingDiff(a, b) {
  let d = Math.abs(((a - b) % 360 + 360) % 360);
  return d > 180 ? 360 - d : d;
}
