// main.js — Kestrel Run's game loop and state machine.
// Title (a slow aerial tour of the valley) → flying the circuit → paused,
// landed or crashed, with the score kept honestly: rings, arrival quality,
// time and fuel left in the tank.

import { GAME_TITLE, GAME_SUBTITLE, PLANE_NAME, FIELD_NAME, COLORS } from './config.js';
import { Input } from './input.js';
import { buildWorld } from './world.js';
import { FlightModel } from './flight.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { SoundEngine } from './audio.js';

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.world = buildWorld();
    this.plane = new FlightModel(this.world);
    this.renderer = new Renderer(canvas);
    this.hud = new Hud(canvas);
    this.input = new Input(canvas);
    this.sound = new SoundEngine();

    this.state = 'title';           // title | flying | paused | landed | crashed
    this.time = 0;                  // wall clock for animation
    this.elapsed = 0;               // sortie timer
    this.score = 0;
    this.ringIndex = 0;
    this.totalRings = this.world.rings.length;
    this.ringPoints = 0;
    this.landingPoints = 0;
    this.endInfo = null;            // {title, reason, lines[]} on end screens
    this.pendingEnd = null;         // touchdown roll-out before the panel
    this.buttons = [];
    this.last = performance.now();

    // A staging handle: lets a browser test (or a screenshot session) put
    // the aeroplane somewhere and look at her. Harmless in play.
    window.__kestrel = this;
  }

  reset() {
    this.plane.reset();
    this.elapsed = 0;
    this.score = 0;
    this.ringIndex = 0;
    this.ringPoints = 0;
    this.landingPoints = 0;
    this.endInfo = null;
    this.pendingEnd = null;
  }

  startSortie() {
    this.reset();
    this.state = 'flying';
    this.sound.ensure();
    this.sound.click();
    this.hud.announce('KESTREL FIELD', 'Full throttle — ease her up at 50 knots', 3);
  }

  frame(now) {
    const dt = Math.min((now - this.last) / 1000, 0.033);
    this.last = now;
    this.time += dt;
    const ctx = this.canvas.getContext('2d');

    this.handleKeys();
    if (this.state === 'flying') this.stepSortie(dt);

    // What the renderer sees as "the aeroplane": in the title state it is a
    // slow aerial camera touring the valley instead.
    const view = this.state === 'title' ? this.titleCamera() : this.plane;
    this.renderer.render(this.world, view, this);
    if (this.state !== 'title') this.hud.draw(this.world, this.plane, this, dt);
    if (this.state === 'title') this.drawTitle(ctx);
    if (this.state === 'paused') this.drawPaused(ctx);
    if (this.state === 'landed' || this.state === 'crashed') this.drawEnd(ctx);

    this.sound.update(this.plane, dt, this.state === 'flying');
    this.input.endFrame();
    requestAnimationFrame((t) => this.frame(t));
  }

  // A slow dolly up the strip's line: the field, its hangars, the river and
  // the hills compose themselves behind the title.
  titleCamera() {
    const sway = Math.sin(this.time * 0.11);
    const drift = 0.5 + 0.5 * Math.sin(this.time * 0.021);
    return {
      x: 3600 + sway * 150,
      y: 260 + drift * 1250,
      z: 148,
      heading: 2.2 * Math.sin(this.time * 0.07),
      pitch: -4.5, roll: 0, speed: 0, throttle: 0, onGround: false,
    };
  }

  handleKeys() {
    const inp = this.input;
    if (inp.wasPressed('KeyM')) this.sound.toggleMute();
    if (this.state === 'title') {
      if (inp.wasPressed('Enter') || inp.wasPressed('Space') || this.clickedButton('fly')) this.startSortie();
      return;
    }
    if (this.state === 'flying') {
      if (inp.wasPressed('KeyP') || inp.wasPressed('Escape')) this.state = 'paused';
      if (inp.wasPressed('KeyF')) {
        this.plane.flaps = !this.plane.flaps;
        this.sound.click();
      }
      if (inp.wasPressed('KeyR')) this.startSortie();
      return;
    }
    if (this.state === 'paused') {
      if (inp.wasPressed('KeyP') || inp.wasPressed('Escape') || inp.wasPressed('Enter')) this.state = 'flying';
      if (inp.wasPressed('KeyR')) this.startSortie();
      return;
    }
    // landed / crashed
    if (inp.wasPressed('KeyR') || inp.wasPressed('Enter') || this.clickedButton('again')) this.startSortie();
  }

  clickedButton(id) {
    if (!this.input.mouse.clicked) return false;
    const b = this.buttons.find((bb) => bb.id === id);
    if (!b) return false;
    const { cx, cy } = this.input.mouse;
    return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h;
  }

  stepSortie(dt) {
    this.elapsed += dt;
    const axes = this.input.axes();
    const ma = this.input.mouseAxes(this.canvas.width, this.canvas.height);
    if (ma.pitch !== 0 || ma.roll !== 0) {
      axes.pitch = ma.pitch;
      axes.roll = ma.roll;
    }
    const events = [];
    this.plane.update(dt, axes, events);
    for (const ev of events) this.onEvent(ev);

    // Ring gate.
    if (this.ringIndex < this.totalRings && !this.plane.onGround) {
      const ring = this.world.rings[this.ringIndex];
      if (this.plane.throughRing(ring)) {
        const dist = this.plane.ringDistance(ring);
        const pts = 200 + Math.round((1 - dist / 27) * 150);
        this.ringPoints += pts;
        this.score += pts;
        this.ringIndex++;
        this.sound.chime();
        if (this.ringIndex < this.totalRings) {
          this.hud.announce(`RING ${this.ringIndex} CLEAR · +${pts}`, `Next ring is lit amber — follow the beacon`);
        } else {
          this.hud.announce('ALL RINGS FLOWN', `Now land at ${FIELD_NAME} — flaps with F, gentle on the sink`);
        }
      }
    }

    if (this.pendingEnd && this.time >= this.pendingEnd.at) {
      this.finishSortie(this.pendingEnd.kind, this.pendingEnd.info);
      this.pendingEnd = null;
    }
  }

  onEvent(ev) {
    if (ev.type === 'liftoff') {
      this.hud.announce('AIRBORNE', 'Climb to the first ring — it burns amber ahead', 2.4);
    } else if (ev.type === 'engineOut') {
      this.hud.announce('ENGINE OUT', 'No fuel — glide her to the strip if you can', 3.4);
      this.sound.tone(196, 0.5, 'sawtooth', 0.1, 0, 98);
    } else if (ev.type === 'touchdown') {
      this.landingPoints = ev.points;
      this.score += ev.points;
      this.sound.thud(ev.quality === 'Silky' ? 0.35 : 0.7);
      this.pendingEnd = { kind: 'landed', at: this.time + 1.5, info: ev };
    } else if (ev.type === 'crash') {
      this.sound.crashSound();
      this.finishSortie('crashed', ev);
    }
  }

  finishSortie(kind, info) {
    this.state = kind;
    if (kind === 'landed') {
      const timeBonus = Math.max(0, 420 - Math.round(this.elapsed));
      const fuelBonus = Math.round(this.plane.fuel) * 3;
      this.score += timeBonus + fuelBonus;
      this.sound.jingle();
      this.endInfo = {
        title: 'DOWN AND SAFE',
        reason: `${info.quality} arrival at ${FIELD_NAME}.`,
        lines: [
          ['Rings', `${this.ringIndex}/${this.totalRings} · ${this.ringPoints} pts`],
          ['Arrival', `${info.quality} · ${this.landingPoints} pts`],
          ['Time bonus', `${timeBonus} pts`],
          ['Fuel bonus', `${fuelBonus} pts`],
          ['Time', `${Math.floor(this.elapsed / 60)}:${String(Math.floor(this.elapsed % 60)).padStart(2, '0')}`],
          ['SCORE', `${this.score}`],
        ],
      };
    } else {
      this.endInfo = {
        title: 'THE VALLEY WINS',
        reason: info.reason || 'The sortie ended in the scenery.',
        lines: [
          ['Rings', `${this.ringIndex}/${this.totalRings} · ${this.ringPoints} pts`],
          ['Time', `${Math.floor(this.elapsed / 60)}:${String(Math.floor(this.elapsed % 60)).padStart(2, '0')}`],
          ['SCORE', `${this.score}`],
        ],
      };
    }
  }

  // --- screens -------------------------------------------------------------
  veil(ctx, alpha) {
    ctx.fillStyle = `rgba(5,12,20,${alpha})`;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  button(ctx, id, x, y, w, h, label) {
    this.buttons = this.buttons.filter((b) => b.id !== id);
    this.buttons.push({ id, x, y, w, h });
    const hot = this.input.mouse.x >= x && this.input.mouse.x <= x + w
      && this.input.mouse.y >= y && this.input.mouse.y <= y + h;
    ctx.fillStyle = hot ? '#ffb52e' : 'rgba(255,181,46,0.85)';
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.fillStyle = '#1a1206';
    ctx.font = '800 19px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + h / 2 + 7);
  }

  drawTitle(ctx) {
    const w = this.canvas.width, h = this.canvas.height;
    this.veil(ctx, 0.26);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 64px ui-monospace, Menlo, Consolas, monospace';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 16;
    ctx.fillText(GAME_TITLE, w / 2, h * 0.30);
    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.hudAmber;
    ctx.font = '600 19px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(GAME_SUBTITLE, w / 2, h * 0.30 + 36);
    ctx.fillStyle = 'rgba(230,244,255,0.92)';
    ctx.font = '500 15.5px ui-monospace, Menlo, Consolas, monospace';
    const lines = [
      `Fly the ${PLANE_NAME} out of ${FIELD_NAME}, thread all eight sky rings`,
      'over the river, the coast and Alderport town — then land her back on the strip.',
      'She stalls if you haul her slow, the tank burns as you climb,',
      'and the valley keeps whatever arrives too steep or too fast.',
    ];
    lines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.42 + i * 23));
    ctx.font = '600 14px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = 'rgba(207,238,255,0.85)';
    const controls = 'W/S throttle · Arrows pitch & bank · A/D rudder · F flaps · P pause · M mute · Hold mouse to steer';
    ctx.fillText(controls, w / 2, h * 0.42 + lines.length * 23 + 16);
    this.button(ctx, 'fly', w / 2 - 130, h * 0.66, 260, 54, 'FLY THE CIRCUIT');
    ctx.font = '600 13px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = 'rgba(207,238,255,0.7)';
    ctx.fillText('or press Enter', w / 2, h * 0.66 + 84);
  }

  drawPaused(ctx) {
    this.veil(ctx, 0.45);
    const w = this.canvas.width, h = this.canvas.height;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 40px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('PAUSED', w / 2, h * 0.46);
    ctx.fillStyle = COLORS.hudText;
    ctx.font = '600 15px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('P to resume · R to restart the sortie', w / 2, h * 0.46 + 32);
  }

  drawEnd(ctx) {
    const w = this.canvas.width, h = this.canvas.height;
    this.veil(ctx, 0.52);
    const info = this.endInfo;
    if (!info) return;
    const pw = 430, ph = 120 + info.lines.length * 27 + 92;
    const px = w / 2 - pw / 2, py = h / 2 - ph / 2;
    ctx.fillStyle = 'rgba(7,14,20,0.88)';
    ctx.strokeStyle = COLORS.hudEdge;
    roundRect(ctx, px, py, pw, ph, 14);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = this.state === 'landed' ? COLORS.hudGreen : COLORS.hudRed;
    ctx.font = '800 30px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(info.title, w / 2, py + 46);
    ctx.fillStyle = COLORS.hudText;
    ctx.font = '500 14px ui-monospace, Menlo, Consolas, monospace';
    wrapText(ctx, info.reason, w / 2, py + 74, pw - 48, 18);
    ctx.font = '600 14.5px ui-monospace, Menlo, Consolas, monospace';
    info.lines.forEach((ln, i) => {
      const y = py + 116 + i * 27;
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(207,238,255,0.75)';
      ctx.fillText(ln[0], px + 36, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(ln[1], px + pw - 36, y);
    });
    this.button(ctx, 'again', w / 2 - 105, py + ph - 62, 210, 44, 'FLY AGAIN');
  }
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

function wrapText(ctx, text, cx, y, maxW, lh) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      ctx.fillText(line, cx, yy);
      line = word;
      yy += lh;
    } else line = trial;
  }
  if (line) ctx.fillText(line, cx, yy);
}

// Fit the canvas to the window and start.
const canvas = document.getElementById('sky');
function fit() {
  canvas.width = innerWidth;
  canvas.height = innerHeight;
}
addEventListener('resize', fit);
fit();

const game = new Game(canvas);
requestAnimationFrame((t) => game.frame(t));
