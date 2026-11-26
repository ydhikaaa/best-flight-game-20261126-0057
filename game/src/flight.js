// flight.js — the K-1 Kestrel's flight model: throttle, lift, stall, turns
// that cost height, fuel that burns, and arrivals judged by sink and speed.
// Deliberately simple physics, tuned so discipline is rewarded: keep speed
// in the climb, bank gently, flare over the strip.

import { PLANE, RUNWAY, START, RING_RADIUS } from './config.js';
import { overRunway, headingDiff } from './world.js';

const DEG = Math.PI / 180;

export class FlightModel {
  constructor(world) {
    this.world = world;
    this.reset();
  }

  reset() {
    this.x = START.x;
    this.y = START.y;
    this.z = 0;                       // altitude above the valley floor, m
    this.heading = START.heading;     // degrees, 0 = north
    this.pitch = 0;                   // degrees, + nose up
    this.roll = 0;                    // degrees, + right bank
    this.speed = 0;                   // m/s along the flight path
    this.vspeed = 0;                  // m/s, + climbing
    this.throttle = 0;
    this.flaps = false;
    this.fuel = PLANE.fuelStart;
    this.damage = 0;
    this.onGround = true;
    this.stalled = false;
    this.engineOut = false;
    this.time = 0;
    this.wind = { x: 2.6, gust: 0 };  // a steady westerly, gusting
  }

  get stallSpeed() {
    return this.flaps ? PLANE.stallFlaps : PLANE.stallClean;
  }

  // Advance the simulation. `input` is {axes, mouseAxes}; `events` collects
  // {type:'ring'|'touchdown'|'crash', ...} for the game to score and show.
  update(dt, axes, events) {
    this.time += dt;
    const P = PLANE;

    // --- throttle and engine ---------------------------------------------
    if (this.engineOut) {
      this.throttle = Math.max(0, this.throttle - dt * 0.8);
    } else {
      this.throttle = clamp(this.throttle + axes.throttleRate * dt * 0.55, 0, 1);
    }
    if (!this.onGround || this.speed > 1) {
      this.fuel -= dt * (P.fuelBurnBase + P.fuelBurnThrottle * this.throttle);
      if (this.fuel <= 0 && !this.engineOut) {
        this.fuel = 0;
        this.engineOut = true;
        events.push({ type: 'engineOut' });
      }
    }

    // --- stick: pitch and roll, authority grows with airspeed -------------
    const authority = clamp(this.speed / 26, 0, 1);
    if (this.onGround) {
      // On the strip the nose only lifts once she is rolling fast enough.
      const target = this.speed > 19 ? axes.pitch * 13 : 0;
      this.pitch += clamp(target - this.pitch, -30 * dt, 30 * dt);
      this.roll *= Math.max(0, 1 - 6 * dt);
    } else {
      const pitchRate = axes.pitch * 34 * (0.35 + 0.65 * authority);
      this.pitch = clamp(this.pitch + pitchRate * dt, P.minPitch, P.maxPitch);
      const rollTarget = axes.roll * P.maxRoll + (this.damage >= 50 ? 7 : 0);
      const rollRate = clamp(rollTarget - this.roll, -110 * dt, 110 * dt);
      this.roll += rollRate;
      if (axes.roll === 0) this.roll -= this.roll * 1.1 * dt; // gentle self-level
    }
    if (this.stalled) {
      // A stalled wing drops the nose until speed returns.
      this.pitch -= 26 * dt;
      if (this.pitch < -20) this.pitch = -20;
    }

    // --- heading: banked turns in the air, steering on the ground ---------
    if (this.onGround) {
      const steer = axes.rudder + axes.roll * 0.7;
      this.heading = wrapDeg(this.heading + steer * clamp(this.speed, 0, 14) * 0.9 * dt);
    } else {
      const turnRate = (9.81 * Math.tan(this.roll * DEG) / Math.max(this.speed, 14)) / DEG;
      this.heading = wrapDeg(this.heading + clamp(turnRate, -30, 30) * dt + axes.rudder * 5 * dt);
    }

    // --- speed: thrust against drag, gravity along the slope --------------
    const loadDrag = this.onGround ? 0 : (1 / Math.max(Math.cos(this.roll * DEG), 0.45) - 1) * 1.4;
    let accel = this.throttle * P.maxThrust
      - P.dragK * this.speed * this.speed
      - loadDrag
      - (this.flaps ? 0.85 : 0);
    if (this.onGround) {
      accel -= P.rollFriction + (this.pitch > 2 ? 0.4 : 0);
    } else {
      accel -= 9.81 * Math.sin(this.pitch * DEG) * 0.94;
    }
    this.speed = Math.max(0, this.speed + accel * dt);

    // --- vertical: climb from pitch, sink from stall and steep banks ------
    const stallNow = !this.onGround && this.speed < this.stallSpeed;
    if (stallNow && !this.stalled) events.push({ type: 'stallStart' });
    this.stalled = stallNow;
    let vs = this.speed * Math.sin(this.pitch * DEG);
    if (this.stalled) vs -= (this.stallSpeed - this.speed) * 0.62;
    vs -= (1 - Math.cos(this.roll * DEG)) * this.speed * 0.16;
    this.vspeed = vs;

    // --- move --------------------------------------------------------------
    const gs = this.speed * Math.cos(this.pitch * DEG);
    const hRad = this.heading * DEG;
    this.wind.gust = Math.sin(this.time * 0.5) * 0.9 + Math.sin(this.time * 1.37) * 0.5;
    const windX = this.onGround ? 0 : this.wind.x + this.wind.gust;
    this.x += (Math.sin(hRad) * gs + windX * 0.35) * dt;
    this.y += Math.cos(hRad) * gs * dt;
    this.x = clamp(this.x, 60, this.world.size - 60);
    this.y = clamp(this.y, 60, this.world.size - 60);

    if (this.onGround) {
      // Rolling: lift-off when fast and the nose is up; settle back if slow.
      if (this.speed > this.stallSpeed + 2.5 && this.pitch > 4) {
        this.onGround = false;
        this.z = 0.5;
        events.push({ type: 'liftoff' });
      }
    } else {
      this.z += vs * dt;
      if (this.z <= 0) {
        this.z = 0;
        this.touchGround(events);
      }
    }
  }

  // The moment the wheels meet the valley again: judge the arrival.
  touchGround(events) {
    const onStrip = overRunway(this.world, this.x, this.y);
    const aligned = headingDiff(this.heading, RUNWAY.heading) <= 22
      || headingDiff(this.heading, RUNWAY.heading + 180) <= 22;
    const sink = this.vspeed;

    if (onStrip && aligned && sink >= -5.6 && this.speed <= 42) {
      let quality, points;
      if (sink >= -1.9) { quality = 'Silky'; points = 300; }
      else if (sink >= -3.4) { quality = 'Firm'; points = 200; }
      else { quality = 'Hard — airframe bent'; points = 100; this.damage += 34; }
      if (this.speed > 34) { points -= 60; this.damage += 12; }
      this.onGround = true;
      this.pitch = 0;
      events.push({ type: 'touchdown', quality, points, sink, speed: this.speed });
    } else if (onStrip && !aligned) {
      events.push({ type: 'crash', reason: 'You came down across the strip, not along it.' });
    } else if (sink < -5.6) {
      events.push({ type: 'crash', reason: 'The arrival was steeper than the gear could take.' });
    } else if (this.speed > 42 && onStrip) {
      events.push({ type: 'crash', reason: 'Far too fast to land — the strip ran out.' });
    } else {
      events.push({ type: 'crash', reason: 'You put down away from the strip and the valley won.' });
    }
  }

  // Distance to a ring in 3D, metres.
  ringDistance(ring) {
    const dx = this.x - ring.x, dy = this.y - ring.y, dz = this.z - ring.z;
    return Math.hypot(dx, dy, dz);
  }

  throughRing(ring) {
    return this.ringDistance(ring) < RING_RADIUS * 0.95;
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapDeg(d) {
  return ((d % 360) + 360) % 360;
}
