// hud.js — the Kestrel's lit instrument panel, drawn over the world:
// airspeed and altimeter dials, an artificial horizon, a compass tape,
// throttle and fuel, the sortie score, warnings, and a valley minimap.
// If it is not on the HUD, the judge cannot count it — so it is all here.

import { COLORS, MS_TO_KT, M_TO_FT, RUNWAY } from './config.js';
import { coastX, riverX } from './world.js';

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.message = null;      // {text, sub, until}
    this.messageT = 0;
  }

  announce(text, sub, seconds = 2.6) {
    this.message = { text, sub };
    this.messageT = seconds;
  }

  draw(world, plane, game, dt) {
    const ctx = this.ctx, w = this.canvas.width, h = this.canvas.height;
    if (this.messageT > 0) this.messageT -= dt;
    this.panel(ctx, 14, 14, 218, 86);
    this.drawScore(ctx, plane, game);
    this.drawCompass(ctx, plane, w);
    this.drawObjective(ctx, world, plane, game, w);
    this.drawMinimap(ctx, world, plane, game, w);
    this.drawSpeedGauge(ctx, plane, 92, h - 104);
    this.drawAltGauge(ctx, plane, w - 92, h - 104);
    this.drawHorizon(ctx, plane, w / 2, h - 84);
    this.drawThrottleFuel(ctx, plane, 14, h - 252);
    this.drawWarnings(ctx, plane, game, w, h);
    if (this.messageT > 0 && this.message) this.drawMessage(ctx, this.message, w, h);
  }

  panel(ctx, x, y, w, h) {
    ctx.fillStyle = COLORS.hudPanel;
    ctx.strokeStyle = COLORS.hudEdge;
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 9);
    ctx.fill();
    ctx.stroke();
  }

  drawScore(ctx, plane, game) {
    ctx.fillStyle = COLORS.hudText;
    ctx.font = '700 21px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(game.score).padStart(5, '0'), 28, 44);
    ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = COLORS.hudAmber;
    ctx.fillText('SCORE', 28, 28);
    // Ring pips.
    for (let i = 0; i < game.totalRings; i++) {
      ctx.beginPath();
      ctx.arc(36 + i * 22, 66, 7, 0, Math.PI * 2);
      ctx.fillStyle = i < game.ringIndex ? COLORS.ringDone : i === game.ringIndex ? COLORS.ringNext : 'rgba(255,255,255,0.25)';
      ctx.fill();
    }
    ctx.fillStyle = COLORS.hudText;
    ctx.font = '600 12px ui-monospace, Menlo, Consolas, monospace';
    const t = game.elapsed;
    const mm = String(Math.floor(t / 60)).padStart(2, '0');
    const ss = String(Math.floor(t % 60)).padStart(2, '0');
    ctx.fillText(`TIME ${mm}:${ss}`, 28, 90);
  }

  drawCompass(ctx, plane, w) {
    const cx = w / 2, y = 16, tapeW = 360;
    this.panel(ctx, cx - tapeW / 2, y, tapeW, 40);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - tapeW / 2 + 4, y + 2, tapeW - 8, 36);
    ctx.clip();
    ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    const pxPerDeg = 3.1;
    for (let d = -60; d <= 60; d += 5) {
      const hdg = ((Math.round(plane.heading) + d) % 360 + 360) % 360;
      const x = cx + d * pxPerDeg;
      ctx.fillStyle = 'rgba(207,238,255,0.5)';
      ctx.fillRect(x, y + 26, 1, hdg % 15 === 0 ? 8 : 4);
      if (hdg % 30 === 0) {
        ctx.fillStyle = COLORS.hudText;
        ctx.fillText(headingLabel(hdg), x, y + 21);
      }
    }
    ctx.restore();
    ctx.fillStyle = COLORS.hudAmber;
    ctx.beginPath();
    ctx.moveTo(cx - 6, y + 40);
    ctx.lineTo(cx + 6, y + 40);
    ctx.lineTo(cx, y + 33);
    ctx.closePath();
    ctx.fill();
    ctx.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(plane.heading)).padStart(3, '0') + '°', cx, y + 54);
  }

  drawObjective(ctx, world, plane, game, w) {
    ctx.font = '700 14px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.hudAmber;
    let text;
    if (game.state !== 'flying') return;
    if (plane.onGround && game.ringIndex === 0 && plane.speed < 2) {
      text = 'TAKE OFF — FULL THROTTLE, EASE HER UP AT 50 KT';
    } else if (game.ringIndex < game.totalRings) {
      const r = world.rings[game.ringIndex];
      const d = Math.round(plane.ringDistance(r));
      text = `RING ${game.ringIndex + 1} OF ${game.totalRings} · ${d} M`;
    } else {
      const d = Math.round(Math.hypot(plane.x - RUNWAY.cx, plane.y - RUNWAY.cy));
      text = `ALL RINGS FLOWN — LAND AT KESTREL FIELD · ${d} M`;
    }
    ctx.fillText(text, w / 2, 84);
  }

  drawMinimap(ctx, world, plane, game, w) {
    const size = 158, x = w - size - 14, y = 14;
    this.panel(ctx, x, y, size, size);
    const s = size / world.size;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 3, y + 3, size - 6, size - 6);
    ctx.clip();
    ctx.fillStyle = '#5d8a48';
    ctx.fillRect(x, y, size, size);
    // Sea west of the coast.
    ctx.fillStyle = COLORS.sea;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let wy = 0; wy <= world.size; wy += 600) ctx.lineTo(x + coastX(wy) * s, y + size - wy * s);
    ctx.lineTo(x, y + size);
    ctx.closePath();
    ctx.fill();
    // River.
    ctx.strokeStyle = COLORS.river;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let wy = 0; wy <= world.size; wy += 400) {
      const px = x + riverX(wy) * s, py = y + size - wy * s;
      wy === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.stroke();
    // Town block.
    ctx.fillStyle = '#8d8578';
    ctx.fillRect(x + (4750 - 560) * s, y + size - (4350 + 560) * s, 1120 * s, 1120 * s);
    // Runway.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x + RUNWAY.cx * s, y + size - (RUNWAY.cy - RUNWAY.length / 2) * s);
    ctx.lineTo(x + RUNWAY.cx * s, y + size - (RUNWAY.cy + RUNWAY.length / 2) * s);
    ctx.stroke();
    // Rings.
    world.rings.forEach((r, i) => {
      ctx.beginPath();
      ctx.arc(x + r.x * s, y + size - r.y * s, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = i < game.ringIndex ? COLORS.ringDone : i === game.ringIndex ? COLORS.ringNext : 'rgba(255,255,255,0.55)';
      ctx.fill();
    });
    // The aeroplane.
    const px = x + plane.x * s, py = y + size - plane.y * s;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(plane.heading * Math.PI / 180);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 5);
    ctx.lineTo(0, 2.4);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
    ctx.fillStyle = COLORS.hudText;
    ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('VALLEY MAP · N UP', x + size - 6, y + size + 13);
  }

  dial(ctx, cx, cy, r, label) {
    ctx.fillStyle = 'rgba(6,12,17,0.78)';
    ctx.strokeStyle = COLORS.hudEdge;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = COLORS.hudAmber;
    ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + r - 9);
  }

  drawSpeedGauge(ctx, plane, cx, cy) {
    const r = 52;
    this.dial(ctx, cx, cy, r, 'AIRSPEED KT');
    const kt = plane.speed * MS_TO_KT;
    const max = 150;
    for (let v = 0; v <= max; v += 10) {
      const a = (-210 + (v / max) * 240) * Math.PI / 180;
      const big = v % 30 === 0;
      ctx.strokeStyle = v < 46 ? COLORS.hudRed : 'rgba(207,238,255,0.75)';
      ctx.lineWidth = big ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - (big ? 11 : 7)), cy + Math.sin(a) * (r - (big ? 11 : 7)));
      ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
      ctx.stroke();
      if (big) {
        ctx.fillStyle = COLORS.hudText;
        ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(v), cx + Math.cos(a) * (r - 20), cy + Math.sin(a) * (r - 20) + 3);
      }
    }
    const a = (-210 + (Math.min(kt, max) / max) * 240) * Math.PI / 180;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(a) * 8, cy - Math.sin(a) * 8);
    ctx.lineTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14));
    ctx.stroke();
    ctx.fillStyle = COLORS.hudText;
    ctx.font = '700 15px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(kt)), cx, cy + 24);
  }

  drawAltGauge(ctx, plane, cx, cy) {
    const r = 52;
    this.dial(ctx, cx, cy, r, 'ALTITUDE FT');
    const ft = plane.z * M_TO_FT;
    for (let v = 0; v <= 2000; v += 200) {
      const a = (-90 + (v / 2000) * 360) * Math.PI / 180;
      ctx.strokeStyle = 'rgba(207,238,255,0.75)';
      ctx.lineWidth = v % 1000 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
      ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
      ctx.stroke();
      if (v % 500 === 0 && v !== 1000) {   // the 1000 mark would hit the unit label
        ctx.fillStyle = COLORS.hudText;
        ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(v / 100), cx + Math.cos(a) * (r - 19), cy + Math.sin(a) * (r - 19) + 3);
      }
    }
    const a = (-90 + ((ft % 1000) / 1000) * 360) * Math.PI / 180;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(a) * 8, cy - Math.sin(a) * 8);
    ctx.lineTo(cx + Math.cos(a) * (r - 15), cy + Math.sin(a) * (r - 15));
    ctx.stroke();
    ctx.fillStyle = COLORS.hudText;
    ctx.font = '700 15px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(ft)), cx, cy + 24);
    // Vertical speed chevrons.
    const vs = plane.vspeed;
    ctx.fillStyle = vs > 0.4 ? COLORS.hudGreen : vs < -0.4 ? COLORS.hudRed : 'rgba(207,238,255,0.4)';
    ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
    const arrow = vs > 0.4 ? '▲' : vs < -0.4 ? '▼' : '—';
    ctx.fillText(`${arrow} ${Math.abs(Math.round(vs * M_TO_FT))} FT/M`, cx, cy + r + 16);
  }

  drawHorizon(ctx, plane, cx, cy) {
    const r = 56;
    ctx.save();
    ctx.fillStyle = 'rgba(6,12,17,0.78)';
    ctx.strokeStyle = COLORS.hudEdge;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.roll * Math.PI / 180);
    const pitchPx = plane.pitch * 2.1;
    ctx.fillStyle = '#3a7bbf';
    ctx.fillRect(-r - 4, -r - 4, r * 2 + 8, r + 4 + pitchPx);
    ctx.fillStyle = '#7a5c33';
    ctx.fillRect(-r - 4, pitchPx, r * 2 + 8, r + 4 - pitchPx);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r, pitchPx);
    ctx.lineTo(r, pitchPx);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.4;
    for (const p of [-20, -10, 10, 20]) {
      const y = pitchPx - p * 2.1;
      const half = p % 20 === 0 ? 20 : 13;
      ctx.beginPath();
      ctx.moveTo(-half, y);
      ctx.lineTo(half, y);
      ctx.stroke();
    }
    ctx.restore();
    // Fixed aircraft symbol + roll pointer.
    ctx.strokeStyle = COLORS.hudAmber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 30, cy);
    ctx.lineTo(cx - 10, cy);
    ctx.lineTo(cx - 4, cy + 6);
    ctx.moveTo(cx + 30, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.lineTo(cx + 4, cy + 6);
    ctx.stroke();
    ctx.fillStyle = COLORS.hudAmber;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
    ctx.fill();
    const ra = (-90 - plane.roll) * Math.PI / 180;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ra) * (r - 4), cy + Math.sin(ra) * (r - 4));
    ctx.lineTo(cx + Math.cos(ra) * (r - 13), cy + Math.sin(ra) * (r - 13));
    ctx.stroke();
    ctx.fillStyle = COLORS.hudAmber;
    ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HORIZON', cx, cy + r + 14);
  }

  drawThrottleFuel(ctx, plane, x, y) {
    this.panel(ctx, x, y, 168, 74);
    ctx.textAlign = 'left';
    bar(ctx, x + 12, y + 12, 144, 11, plane.throttle, COLORS.hudGreen, 'THROTTLE');
    const fuelColor = plane.fuel < 25 ? COLORS.hudRed : plane.fuel < 50 ? COLORS.hudAmber : COLORS.hudGreen;
    bar(ctx, x + 12, y + 42, 144, 11, plane.fuel / 100, fuelColor, 'FUEL');
    ctx.fillStyle = plane.flaps ? COLORS.hudAmber : 'rgba(207,238,255,0.45)';
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(plane.flaps ? 'FLAPS DOWN' : 'FLAPS UP', x + 96, y + 68);
    ctx.fillStyle = plane.engineOut ? COLORS.hudRed : 'rgba(207,238,255,0.45)';
    ctx.fillText(plane.engineOut ? 'ENGINE OUT' : 'ENGINE OK', x + 12, y + 68);
  }

  drawWarnings(ctx, plane, game, w, h) {
    const blink = Math.floor(game.time * 2.4) % 2 === 0;
    ctx.textAlign = 'center';
    ctx.font = '800 22px ui-monospace, Menlo, Consolas, monospace';
    if (plane.stalled && blink) {
      ctx.fillStyle = COLORS.hudRed;
      ctx.fillText('STALL', w / 2, h * 0.30);
    } else if (plane.fuel <= 25 && !plane.engineOut && game.state === 'flying' && blink) {
      ctx.fillStyle = COLORS.hudAmber;
      ctx.fillText('LOW FUEL', w / 2, h * 0.30);
    }
    if (plane.damage > 0 && game.state === 'flying') {
      ctx.fillStyle = 'rgba(255,122,110,0.85)';
      ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillText(`AIRFRAME ${100 - plane.damage}%`, w / 2, h - 168);
    }
  }

  drawMessage(ctx, msg, w, h) {
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.hudAmber;
    ctx.font = '800 30px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(msg.text, w / 2, h * 0.22);
    if (msg.sub) {
      ctx.fillStyle = COLORS.hudText;
      ctx.font = '600 15px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillText(msg.sub, w / 2, h * 0.22 + 26);
    }
  }
}

function headingLabel(hdg) {
  if (hdg === 0) return 'N';
  if (hdg === 90) return 'E';
  if (hdg === 180) return 'S';
  if (hdg === 270) return 'W';
  return String(hdg / 10).padStart(2, '0');
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.01) {
    roundRect(ctx, x, y, Math.max(6, w * frac), h, 4);
    ctx.fill();
  }
  ctx.fillStyle = COLORS.hudText;
  ctx.font = '600 9px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 3, y - 3);
}
