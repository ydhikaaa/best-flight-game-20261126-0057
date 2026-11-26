// audio.js — every sound is synthesised with WebAudio, no audio files:
// a two-oscillator engine whose note follows the throttle, wind that rises
// with speed, a chime for each ring, a thud for arrivals, a stall buzzer,
// and a small jingle when the sortie is flown clean.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.beepClock = 0;
  }

  // Browsers only let audio start after a gesture; call from any key/click.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: a sawtooth for the prop note and a sine an octave under it,
    // both through a low-pass that opens with the throttle.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 320;
    this.engineFilter.connect(this.master);
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineGain.connect(this.engineFilter);
    this.oscA = ctx.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscA.frequency.value = 52;
    this.oscA.connect(this.engineGain);
    this.oscB = ctx.createOscillator();
    this.oscB.type = 'sine';
    this.oscB.frequency.value = 26;
    this.oscB.connect(this.engineGain);
    this.oscA.start();
    this.oscB.start();

    // Wind: looped white noise through a band-pass, gain from airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = ctx.createBufferSource();
    this.noise.buffer = buf;
    this.noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 640;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.noise.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.noise.start();
  }

  // Called every frame with the flight state; keeps engine and wind honest.
  update(plane, dt, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 46 + plane.throttle * 58 + plane.speed * 0.12;
    this.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.oscB.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + plane.throttle * 950, t, 0.1);
    const engineLevel = this.muted || !running ? 0 : 0.05 + plane.throttle * 0.13;
    this.engineGain.gain.setTargetAtTime(engineLevel, t, 0.09);
    const windLevel = this.muted || !running ? 0 : Math.min(0.16, (plane.speed * plane.speed) / 30000);
    this.windGain.gain.setTargetAtTime(windLevel, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + plane.speed * 9, t, 0.2);

    // Stall buzzer: two short squares a second while the wing is stalled.
    this.beepClock -= dt;
    if (plane.stalled && running && this.beepClock <= 0) {
      this.beepClock = 0.34;
      this.tone(880, 0.09, 'square', 0.05);
    }
  }

  tone(freq, dur, type = 'sine', vol = 0.12, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  chime() {
    this.tone(1318, 0.16, 'sine', 0.14);
    this.tone(1760, 0.24, 'sine', 0.12, 0.07);
  }

  click() {
    this.tone(660, 0.06, 'triangle', 0.08);
  }

  thud(strength = 0.5) {
    if (!this.ctx || this.muted) return;
    this.tone(120, 0.22, 'sine', 0.22 * strength, 0, 42);
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise.buffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 300;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t, Math.random() * 1.2);
    src.stop(t + 0.2);
  }

  crashSound() {
    this.thud(1);
    this.tone(220, 0.5, 'sawtooth', 0.10, 0, 38);
    this.tone(98, 0.7, 'square', 0.07, 0.05, 30);
  }

  jingle() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((n, i) => this.tone(n, 0.22, 'triangle', 0.12, i * 0.11));
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
