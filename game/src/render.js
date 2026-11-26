// render.js — draws the valley from the chase camera: sky, sun and cloud,
// coast, fields, river, town, the strip, the rings, and the Kestrel herself.
// A small software projection: every world point is turned by the camera
// basis (forward / right / up, rolled with the aeroplane) and divided by
// its depth. Ground features paint far-to-near so the valley layers read.

import { COLORS, WORLD_SIZE, RUNWAY, RING_RADIUS } from './config.js';
import { coastX } from './world.js';

const DEG = Math.PI / 180;
const HAZE_RGB = [207, 230, 242];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  // Camera basis + projection for one frame of one flight state.
  frameCamera(p) {
    const hRad = p.heading * DEG, pRad = p.pitch * DEG;
    const F = {
      x: Math.cos(pRad) * Math.sin(hRad),
      y: Math.cos(pRad) * Math.cos(hRad),
      z: Math.sin(pRad),
    };
    // Camera sits behind and a little above the tail, looking along F.
    const cam = {
      x: p.x - F.x * 13,
      y: p.y - F.y * 13,
      z: Math.max(p.z + 3.4 - F.z * 13, 1.2),
    };
    let R = norm(cross(F, { x: 0, y: 0, z: 1 }));
    let U = cross(R, F);
    const roll = (p.roll || 0) * 0.8 * DEG;   // the camera banks with her, mostly
    const c = Math.cos(roll), s = Math.sin(roll);
    const R2 = { x: R.x * c + U.x * s, y: R.y * c + U.y * s, z: R.z * c + U.z * s };
    const U2 = { x: U.x * c - R.x * s, y: U.y * c - R.y * s, z: U.z * c - R.z * s };
    return { cam, F, R: R2, U: U2, focal: this.canvas.height * 1.02 };
  }

  project(cam, pt) {
    const dx = pt.x - cam.cam.x, dy = pt.y - cam.cam.y, dz = pt.z - cam.cam.z;
    const cz = dx * cam.F.x + dy * cam.F.y + dz * cam.F.z;
    if (cz < 6) return null;
    const cx = dx * cam.R.x + dy * cam.R.y + dz * cam.R.z;
    const cy = dx * cam.U.x + dy * cam.U.y + dz * cam.U.z;
    const w = this.canvas.width, h = this.canvas.height;
    return {
      x: w / 2 + (cx * cam.focal) / cz,
      y: h / 2 - (cy * cam.focal) / cz,
      depth: cz,
      scale: cam.focal / cz,
    };
  }

  render(world, plane, game) {
    const ctx = this.ctx, w = this.canvas.width, h = this.canvas.height;
    const cam = this.frameCamera(plane);
    this.drawSky(ctx, w, h, cam, plane, game.time);

    // ---- gather ground features, paint far to near ----------------------
    const items = [];
    const addPoly = (pts, fill, pri = 1) => {
      const sp = [];
      let depth = 0;
      for (const pt of pts) {
        const q = this.project(cam, pt);
        if (!q) return;
        sp.push(q);
        depth += q.depth;
      }
      items.push({ sp, fill, pri, depth: depth / pts.length });
    };

    // Sea: one big sheet west of the coastline.
    const seaPts = [{ x: -400, y: -400, z: 0 }];
    for (let y = -400; y <= WORLD_SIZE + 400; y += 400) seaPts.push({ x: coastX(Math.min(Math.max(y, 0), WORLD_SIZE)) - 30, y, z: 0 });
    seaPts.push({ x: -400, y: WORLD_SIZE + 400, z: 0 });
    addPoly(seaPts, COLORS.sea, 0);
    // Sandy shore just east of the waterline.
    const shore = [];
    for (let y = 0; y <= WORLD_SIZE; y += 400) shore.push({ x: coastX(y) - 30, y, z: 0 });
    for (let y = WORLD_SIZE; y >= 0; y -= 400) shore.push({ x: coastX(y) + 70, y, z: 0 });
    addPoly(shore, COLORS.sand, 0);

    // Mountain ridges on the north and east horizons.
    this.addRidge(items, cam, 'north');
    this.addRidge(items, cam, 'east');

    // Fields.
    for (const f of world.fields) {
      const base = f.fallow ? COLORS.ploughed : COLORS.fieldPalette[Math.floor(f.tone * COLORS.fieldPalette.length) % COLORS.fieldPalette.length];
      addPoly(rect(f.x, f.y, f.w, f.h), base, 1);
    }
    // River ribbon.
    const river = world.river;
    for (let i = 0; i < river.length - 1; i++) {
      const a = river[i], b = river[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L, ny = dx / L;
      addPoly([
        { x: a.x + nx * a.half, y: a.y + ny * a.half, z: 0 },
        { x: a.x - nx * a.half, y: a.y - ny * a.half, z: 0 },
        { x: b.x - nx * b.half, y: b.y - ny * b.half, z: 0 },
        { x: b.x + nx * b.half, y: b.y + ny * b.half, z: 0 },
      ], COLORS.river, 2);
    }
    // Town roads, then buildings as little prisms, then the field's hangars.
    for (const r of world.town.roads) addPoly(rect(r.x, r.y, r.w, r.h), COLORS.road, 3);
    for (const b of world.town.buildings) this.addBuilding(items, cam, b);
    for (const b of world.hangars) this.addBuilding(items, cam, b);

    // The strip at Kestrel Field.
    this.addRunway(items, cam);

    // The aeroplane's shadow, shrinking as she climbs (not on the title tour).
    if (game.state !== 'title') {
      const shQ = this.project(cam, { x: plane.x, y: plane.y, z: 0 });
      if (shQ) items.push({ shadow: true, q: shQ, alt: plane.z, pri: 5, depth: shQ.depth });
    }

    items.sort((a, b) => (b.depth - a.depth) || (a.pri - b.pri));
    for (const it of items) {
      if (it.shadow) {
        const r = Math.max(4, 26 * it.q.scale * 3.2) * clamp(1 - it.alt / 700, 0.25, 1);
        ctx.fillStyle = `rgba(10,20,10,${0.34 * clamp(1 - it.alt / 480, 0.1, 1)})`;
        ctx.beginPath();
        ctx.ellipse(it.q.x, it.q.y, r, r * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const fog = clamp((it.depth - 1000) / 6200, 0, 0.6);
      ctx.fillStyle = it.noFog ? it.fill : mixHex(it.fill, fog);
      ctx.beginPath();
      it.sp.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.closePath();
      ctx.fill();
      if (it.edge) {
        ctx.strokeStyle = it.edge;
        ctx.lineWidth = Math.max(1, it.q0 ? it.q0.scale * 2 : 1);
        ctx.stroke();
      }
    }

    this.drawTrees(ctx, cam, world);
    this.drawClouds(ctx, cam, world, game.time);
    this.drawRings(ctx, cam, world, game);
    if (game.state !== 'title') this.drawPlane(ctx, plane, game.time);
    this.drawSpeedFeel(ctx, plane);
  }

  // One jagged silhouette per side, peaks jittered by a fixed pattern so the
  // range reads as country, not as a row of paper pyramids. A farther, paler
  // row stands behind the nearer, darker one.
  addRidge(items, cam, side) {
    const S = WORLD_SIZE;
    const rows = [
      { off: 1250, base: 560, amp: 330, color: COLORS.mountainFar, seed: 3.1 },
      { off: 620, base: 400, amp: 260, color: COLORS.mountain, seed: 7.7 },
    ];
    for (const row of rows) {
      const pts = [];
      const peaks = 16;
      for (let i = 0; i <= peaks; i++) {
        const t = i / peaks;
        const along = t * (S + 2400) - 1200;
        const jitter = Math.sin(i * 12.9898 + row.seed) * 90;
        if (side === 'north') pts.push({ x: along, y: S + row.off, z: 0 });
        else pts.push({ x: S + row.off, y: along, z: 0 });
        if (i < peaks) {
          const lean = 0.5 + 0.34 * Math.sin(i * 5.13 + row.seed * 3.0);
          const mid = (t + lean / peaks) * (S + 2400) - 1200;
          const hgt = row.base + row.amp * (0.45 + 0.55 * Math.abs(Math.sin(i * 2.39 + row.seed * 2)));
          if (side === 'north') pts.push({ x: mid + jitter, y: S + row.off + 160, z: hgt });
          else pts.push({ x: S + row.off + 160, y: mid + jitter, z: hgt });
        }
      }
      const sp = [];
      let depth = 0, ok = true;
      for (const pt of pts) {
        const q = this.project(cam, pt);
        if (!q) { ok = false; break; }
        sp.push(q); depth += q.depth;
      }
      // Ridges carry their own haze in their colours; depth fog would wash
      // them white, so they are exempt from the mix in the paint loop.
      if (ok) items.push({ sp, fill: row.color, pri: 0, depth: depth / pts.length, noFog: true });
    }
  }

  addBuilding(items, cam, b) {
    // A soft shadow footprint first, so the prism sits ON the ground.
    const shPts = rect(b.x - 7, b.y - 7, b.w + 14, b.d + 14);
    const shSp = [];
    let shDepth = 0, shOk = true;
    for (const pt of shPts) {
      const q = this.project(cam, pt);
      if (!q) { shOk = false; break; }
      shSp.push(q); shDepth += q.depth;
    }
    if (shOk) items.push({ sp: shSp, fill: 'rgba(18,28,14,0.30)', pri: 2, depth: shDepth / 4 + 2 });
    const top = [
      { x: b.x, y: b.y, z: b.h }, { x: b.x + b.w, y: b.y, z: b.h },
      { x: b.x + b.w, y: b.y + b.d, z: b.h }, { x: b.x, y: b.y + b.d, z: b.h },
    ];
    const bot = top.map(p => ({ x: p.x, y: p.y, z: 0 }));
    const wall = COLORS.townWall[Math.floor(b.tone * COLORS.townWall.length) % COLORS.townWall.length];
    const roof = COLORS.townRoof[Math.floor(b.tone * 7.3) % COLORS.townRoof.length];
    const faces = [[0, 1], [1, 2], [2, 3], [3, 0]];
    const parts = [];
    for (const [i, j] of faces) {
      const mx = (bot[i].x + bot[j].x) / 2, my = (bot[i].y + bot[j].y) / 2;
      // Only draw faces turned toward the camera.
      const vx = cam.cam.x - mx, vy = cam.cam.y - my;
      const ex = bot[j].x - bot[i].x, ey = bot[j].y - bot[i].y;
      if (ex * vy - ey * vx < 0) continue;
      parts.push({ pts: [bot[i], bot[j], top[j], top[i]], fill: shade(wall, 0.82) });
    }
    parts.push({ pts: top, fill: roof });
    for (const part of parts) {
      const sp = [];
      let depth = 0, ok = true;
      for (const pt of part.pts) {
        const q = this.project(cam, pt);
        if (!q) { ok = false; break; }
        sp.push(q); depth += q.depth;
      }
      if (ok) items.push({ sp, fill: part.fill, pri: 2, depth: depth / 4 });
    }
  }

  addRunway(items, cam) {
    const { cx, cy, length, width } = RUNWAY;
    const hw = width / 2, hl = length / 2;
    const quad = (x0, y0, x1, y1, fill, pri) => {
      const pts = [
        { x: x0, y: y0, z: 0.4 }, { x: x1, y: y0, z: 0.4 },
        { x: x1, y: y1, z: 0.4 }, { x: x0, y: y1, z: 0.4 },
      ];
      const sp = [];
      let depth = 0;
      for (const pt of pts) {
        const q = this.project(cam, pt);
        if (!q) return;
        sp.push(q); depth += q.depth;
      }
      items.push({ sp, fill, pri, depth: depth / 4 });
    };
    quad(cx - hw - 26, cy - hl - 60, cx + hw + 26, cy + hl + 60, '#5d7a43', 3); // grass apron
    quad(cx - hw, cy - hl, cx + hw, cy + hl, COLORS.runway, 4);
    // Centreline dashes and threshold bars.
    for (let y = cy - hl + 90; y < cy + hl - 60; y += 78) quad(cx - 1.6, y, cx + 1.6, y + 34, COLORS.runwayMark, 5);
    for (const end of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const bx = cx - hw + 6 + i * ((width - 12) / 4);
        quad(bx, cy + end * (hl - 42), bx + (width - 12) / 4 - 4, cy + end * (hl - 8), COLORS.runwayMark, 5);
      }
    }
  }

  drawSky(ctx, w, h, cam, plane, time) {
    // Horizon from two far, level points either side of the nose.
    const lvl = { x: Math.sin(plane.heading * DEG), y: Math.cos(plane.heading * DEG), z: 0 };
    const c = cam.cam;
    const pL = this.project(cam, { x: c.x + lvl.x * 6000 - lvl.y * 6000, y: c.y + lvl.y * 6000 + lvl.x * 6000, z: c.z });
    const pR = this.project(cam, { x: c.x + lvl.x * 6000 + lvl.y * 6000, y: c.y + lvl.y * 6000 - lvl.x * 6000, z: c.z });
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, COLORS.skyTop);
    grad.addColorStop(0.55, COLORS.skyMid);
    grad.addColorStop(1, COLORS.skyLow);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    if (pL && pR) {
      // Ground base below the horizon line.
      ctx.fillStyle = COLORS.grassBase;
      ctx.beginPath();
      ctx.moveTo(-80, pL.y);
      ctx.lineTo(w + 80, pR.y);
      ctx.lineTo(w + 80, h + 80);
      ctx.lineTo(-80, h + 80);
      ctx.closePath();
      ctx.fill();
      // Haze band hugging the horizon.
      const hz = ctx.createLinearGradient(0, Math.min(pL.y, pR.y) - 30, 0, Math.max(pL.y, pR.y) + 90);
      hz.addColorStop(0, 'rgba(207,230,242,0)');
      hz.addColorStop(0.5, COLORS.haze);
      hz.addColorStop(1, 'rgba(207,230,242,0)');
      ctx.fillStyle = hz;
      ctx.fillRect(0, Math.min(pL.y, pR.y) - 30, w, 130);
    }
    // The sun, when the nose points anywhere near it.
    const sunDir = { x: 0.45, y: 0.75, z: 0.5 };
    const sq = this.project(cam, { x: c.x + sunDir.x * 5000, y: c.y + sunDir.y * 5000, z: c.z + sunDir.z * 5000 });
    if (sq && sq.x > -80 && sq.x < w + 80 && sq.y > -80 && sq.y < h + 80) {
      const g = ctx.createRadialGradient(sq.x, sq.y, 4, sq.x, sq.y, 90);
      g.addColorStop(0, 'rgba(255,246,200,0.95)');
      g.addColorStop(0.25, 'rgba(255,236,160,0.55)');
      g.addColorStop(1, 'rgba(255,236,160,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sq.x - 95, sq.y - 95, 190, 190);
    }
  }

  drawTrees(ctx, cam, world) {
    const list = [];
    for (const t of world.trees) {
      const q = this.project(cam, { x: t.x, y: t.y, z: 0 });
      if (q && q.depth < 1500) list.push({ q, s: t.s });
    }
    list.sort((a, b) => b.q.depth - a.q.depth);
    for (const { q, s } of list) {
      const r = clamp(1500 / q.depth, 0.14, 1) * 15 * s;
      if (r < 1.1) continue;
      ctx.fillStyle = 'rgba(70,50,30,0.9)';
      ctx.fillRect(q.x - r * 0.07, q.y - r * 0.9, r * 0.14, r * 0.9);
      ctx.fillStyle = COLORS.tree;
      ctx.beginPath();
      ctx.arc(q.x, q.y - r * 1.25, r * 0.75, 0, Math.PI * 2);
      ctx.arc(q.x - r * 0.5, q.y - r * 0.9, r * 0.5, 0, Math.PI * 2);
      ctx.arc(q.x + r * 0.5, q.y - r * 0.95, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawClouds(ctx, cam, world, time) {
    const list = [];
    for (const cl of world.clouds) {
      const x = cl.x + time * cl.drift;
      const q = this.project(cam, { x, y: cl.y, z: cl.z });
      if (q) list.push({ q, s: cl.s });
    }
    list.sort((a, b) => b.q.depth - a.q.depth);
    for (const { q, s } of list) {
      const r = s * q.scale;
      if (r < 3) continue;
      // A cloud you are inside of should wisp away, not fill the sky.
      ctx.globalAlpha = r > 400 ? Math.max(0.16, 400 / r) : 1;
      ctx.fillStyle = COLORS.cloud;
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, r, r * 0.34, 0, 0, Math.PI * 2);
      ctx.ellipse(q.x - r * 0.45, q.y + r * 0.06, r * 0.55, r * 0.24, 0, 0, Math.PI * 2);
      ctx.ellipse(q.x + r * 0.45, q.y + r * 0.05, r * 0.6, r * 0.26, 0, 0, Math.PI * 2);
      ctx.ellipse(q.x + r * 0.1, q.y - r * 0.16, r * 0.5, r * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawRings(ctx, cam, world, game) {
    const t = game.time;
    world.rings.forEach((ring, i) => {
      const state = i < game.ringIndex ? 'done' : i === game.ringIndex ? 'next' : 'todo';
      const color = state === 'done' ? COLORS.ringDone : state === 'next' ? COLORS.ringNext : COLORS.ringTodo;
      const A = { x: Math.cos(ring.face), y: -Math.sin(ring.face) };
      const pts = [];
      let behind = false;
      for (let k = 0; k <= 30; k++) {
        const a = (k / 30) * Math.PI * 2;
        const q = this.project(cam, {
          x: ring.x + A.x * Math.cos(a) * RING_RADIUS,
          y: ring.y + A.y * Math.cos(a) * RING_RADIUS,
          z: ring.z + Math.sin(a) * RING_RADIUS,
        });
        if (!q) { behind = true; break; }
        pts.push(q);
      }
      if (state === 'next') {
        // A beacon pillar so the next ring can be found across the valley.
        const top = this.project(cam, { x: ring.x, y: ring.y, z: ring.z + 300 });
        const bot = this.project(cam, { x: ring.x, y: ring.y, z: 0 });
        if (top && bot) {
          ctx.strokeStyle = `rgba(255,181,46,${0.35 + 0.25 * Math.sin(t * 4)})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(bot.x, bot.y);
          ctx.lineTo(top.x, top.y);
          ctx.stroke();
        }
      }
      if (behind || pts.length < 8) {
        if (state === 'next') this.drawOffscreenCue(ctx, cam, ring);
        return;
      }
      ctx.save();
      if (state === 'next') {
        ctx.shadowColor = color;
        ctx.shadowBlur = 18 + 8 * Math.sin(t * 4);
      }
      ctx.strokeStyle = color;
      ctx.globalAlpha = state === 'done' ? 0.45 : 0.95;
      ctx.lineWidth = clamp(pts[0].scale * 3.4, 2, 8);
      ctx.beginPath();
      pts.forEach((q, k) => (k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    });
  }

  // A chevron at the screen edge pointing toward an unseen next ring.
  drawOffscreenCue(ctx, cam, ring) {
    const w = this.canvas.width, h = this.canvas.height;
    const q = this.project(cam, { x: ring.x, y: ring.y, z: ring.z });
    let dx, dy;
    if (q) { dx = q.x - w / 2; dy = q.y - h / 2; }
    else {
      // Behind the camera: use the relative bearing on the compass instead.
      const rel = { x: ring.x - cam.cam.x, y: ring.y - cam.cam.y };
      dx = rel.x * cam.R.x + rel.y * cam.R.y;
      dy = -(rel.x * cam.U.x + rel.y * cam.U.y);
    }
    const len = Math.hypot(dx, dy) || 1;
    const ex = w / 2 + (dx / len) * (w / 2 - 60);
    const ey = h / 2 + (dy / len) * (h / 2 - 60);
    const ang = Math.atan2(dy, dx);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(ang);
    ctx.fillStyle = COLORS.ringNext;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-10, -11);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-10, 11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // The Kestrel from behind: high wing, cream and red, gear down, lit tips.
  drawPlane(ctx, p, time) {
    const w = this.canvas.width, h = this.canvas.height;
    const cx = w / 2;
    const cy = h * 0.585 + Math.sin(p.pitch * DEG) * h * 0.05 + Math.sin(time * 31) * (0.4 + p.throttle);
    const S = clamp(168 + p.speed * 0.35, 168, 196);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(p.roll * 0.5 * DEG);

    const body = COLORS.planeBody, trim = COLORS.planeTrim;
    // Tailplane (nearest the camera).
    rr(ctx, -S * 0.20, S * 0.085, S * 0.40, S * 0.052, S * 0.02);
    ctx.fillStyle = body; ctx.fill();
    ctx.fillStyle = trim;
    rr(ctx, -S * 0.20, S * 0.085, S * 0.045, S * 0.052, S * 0.02); ctx.fill();
    rr(ctx, S * 0.155, S * 0.085, S * 0.045, S * 0.052, S * 0.02); ctx.fill();
    // Fuselage: a rounded teardrop, tail low, cowling high.
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-S * 0.052, -S * 0.185);
    ctx.bezierCurveTo(-S * 0.105, -S * 0.12, -S * 0.105, S * 0.02, -S * 0.062, S * 0.155);
    ctx.quadraticCurveTo(0, S * 0.185, S * 0.062, S * 0.155);
    ctx.bezierCurveTo(S * 0.105, S * 0.02, S * 0.105, -S * 0.12, S * 0.052, -S * 0.185);
    ctx.quadraticCurveTo(0, -S * 0.205, -S * 0.052, -S * 0.185);
    ctx.fill();
    // Cheatlines.
    ctx.strokeStyle = trim;
    ctx.lineWidth = S * 0.016;
    ctx.beginPath();
    ctx.moveTo(-S * 0.088, S * 0.03);
    ctx.quadraticCurveTo(0, S * 0.055, S * 0.088, S * 0.03);
    ctx.stroke();
    // Fin and rudder above the fuselage.
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.moveTo(-S * 0.016, -S * 0.06);
    ctx.quadraticCurveTo(-S * 0.01, -S * 0.30, S * 0.045, -S * 0.315);
    ctx.quadraticCurveTo(S * 0.085, -S * 0.30, S * 0.07, -S * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-S * 0.014, -S * 0.10);
    ctx.quadraticCurveTo(-S * 0.008, -S * 0.27, S * 0.038, -S * 0.285);
    ctx.quadraticCurveTo(S * 0.055, -S * 0.27, S * 0.05, -S * 0.10);
    ctx.closePath();
    ctx.fill();
    // Main wing, high on the cabin, slight dihedral.
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-S * 0.5, -S * 0.085);
    ctx.quadraticCurveTo(-S * 0.25, -S * 0.115, 0, -S * 0.10);
    ctx.quadraticCurveTo(S * 0.25, -S * 0.115, S * 0.5, -S * 0.085);
    ctx.lineTo(S * 0.5, -S * 0.028);
    ctx.quadraticCurveTo(S * 0.25, -S * 0.05, 0, -S * 0.038);
    ctx.quadraticCurveTo(-S * 0.25, -S * 0.05, -S * 0.5, -S * 0.028);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = trim;
    rr(ctx, -S * 0.5, -S * 0.085, S * 0.05, S * 0.057, S * 0.02); ctx.fill();
    rr(ctx, S * 0.45, -S * 0.085, S * 0.05, S * 0.057, S * 0.02); ctx.fill();
    // Cabin glass under the wing.
    const glass = ctx.createLinearGradient(0, -S * 0.03, 0, S * 0.06);
    glass.addColorStop(0, '#3d5a74');
    glass.addColorStop(0.5, COLORS.planeGlass);
    glass.addColorStop(1, '#0c141c');
    ctx.fillStyle = glass;
    rr(ctx, -S * 0.058, -S * 0.028, S * 0.116, S * 0.088, S * 0.03);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    rr(ctx, -S * 0.045, -S * 0.018, S * 0.03, S * 0.05, S * 0.012);
    ctx.fill();
    // Fixed gear: struts and tundra tyres.
    ctx.strokeStyle = '#2c2c30';
    ctx.lineWidth = S * 0.02;
    ctx.beginPath();
    ctx.moveTo(-S * 0.05, S * 0.13); ctx.lineTo(-S * 0.105, S * 0.235);
    ctx.moveTo(S * 0.05, S * 0.13); ctx.lineTo(S * 0.105, S * 0.235);
    ctx.stroke();
    ctx.fillStyle = '#17181a';
    ctx.beginPath();
    ctx.ellipse(-S * 0.108, S * 0.245, S * 0.030, S * 0.042, 0, 0, Math.PI * 2);
    ctx.ellipse(S * 0.108, S * 0.245, S * 0.030, S * 0.042, 0, 0, Math.PI * 2);
    ctx.fill();
    // Navigation lights: port red, starboard green, tail white.
    dot(ctx, -S * 0.5, -S * 0.055, S * 0.012, '#ff4b3e');
    dot(ctx, S * 0.5, -S * 0.055, S * 0.012, '#3eff7a');
    dot(ctx, 0, S * 0.165, S * 0.010, '#ffffff');
    ctx.restore();
  }

  drawSpeedFeel(ctx, p) {
    if (p.speed < 52 || p.onGround) return;
    const w = this.canvas.width, h = this.canvas.height;
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${clamp((p.speed - 52) / 160, 0, 0.30)})`;
    ctx.lineWidth = 2;
    const seed = Math.floor(performance.now() / 90);
    for (let i = 0; i < 10; i++) {
      const a = ((i * 137 + seed * 61) % 360) * DEG;
      const r0 = Math.min(w, h) * 0.36, r1 = r0 + 26 + ((i * 53 + seed * 29) % 40);
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.cos(a) * r0, h / 2 + Math.sin(a) * r0);
      ctx.lineTo(w / 2 + Math.cos(a) * r1, h / 2 + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// --- helpers ---------------------------------------------------------------
function rect(x, y, w, h) {
  return [
    { x, y, z: 0 }, { x: x + w, y, z: 0 },
    { x: x + w, y: y + h, z: 0 }, { x, y: y + h, z: 0 },
  ];
}

function cross(a, b) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function norm(v) {
  const L = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / L, y: v.y / L, z: v.z / L };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function mixHex(hex, fog) {
  if (!hex || hex[0] !== '#') return hex;
  const [r, g, b] = hexRgb(hex);
  const m = (c, i) => Math.round(c + (HAZE_RGB[i] - c) * fog);
  return `rgb(${m(r, 0)},${m(g, 1)},${m(b, 2)})`;
}

function shade(hex, f) {
  const [r, g, b] = hexRgb(hex);
  return `rgb(${Math.round(r * f)},${Math.round(g * f)},${Math.round(b * f)})`;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function dot(ctx, x, y, r, color) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
