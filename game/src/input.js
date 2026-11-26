// input.js — keyboard and mouse state for the pilot.
// The game polls `axes` each frame for continuous controls (throttle, stick,
// rudder) and `pressed` for one-shot actions (pause, restart, confirm).

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, down: false, clicked: false, cx: 0, cy: 0 };

    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouse.down = true;
      this.mouse.clicked = true;
      this.mouse.cx = this.mouse.x;
      this.mouse.cy = this.mouse.y;
    });
    addEventListener('mouseup', () => { this.mouse.down = false; });
  }

  // Continuous flight axes, each -1..1 (throttle is a rate, not a position).
  axes() {
    const k = this.keys;
    return {
      throttleRate: (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0),
      pitch: (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0),
      roll: (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0),
      rudder: (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
    };
  }

  // Mouse steering: while the button is held, the stick follows the pointer's
  // offset from the screen centre, so a mouse-only pilot can still fly.
  mouseAxes(width, height) {
    if (!this.mouse.down) return { pitch: 0, roll: 0 };
    const dx = (this.mouse.x - width / 2) / (width / 2);
    const dy = (this.mouse.y - height / 2) / (height / 2);
    return {
      roll: clamp(dx * 1.4, -1, 1),
      pitch: clamp(-dy * 1.2, -1, 1),
    };
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  // Call once at the end of each frame: one-shot inputs live for one frame.
  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
