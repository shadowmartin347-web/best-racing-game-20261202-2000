// Keyboard + mouse, in the game's own 1280x720 space. Keys: arrows/WASD
// drive, Space handbrake, P pause, R restart, M mute, Enter confirm,
// Esc back to menu.
export class Controls {
  constructor(canvas) {
    this.keys = {};
    this.mouse = { x: 0, y: 0, clicked: false, down: false };
    this.pressed = {}; // edge-triggered, consumed by the game each frame
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!this.keys[e.key]) this.pressed[e.key] = true;
      this.keys[e.key] = true;
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.key] = false;
    });
    const toGame = (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (1280 / r.width);
      this.mouse.y = (e.clientY - r.top) * (720 / r.height);
    };
    canvas.addEventListener('mousemove', toGame);
    canvas.addEventListener('mousedown', (e) => {
      toGame(e);
      this.mouse.down = true;
      this.mouse.clicked = true;
    });
    window.addEventListener('mouseup', () => {
      this.mouse.down = false;
    });
  }

  // Driving input: steer -1..1, throttle 0..1.
  drive() {
    const k = this.keys;
    const left = k.ArrowLeft || k.a || k.A;
    const right = k.ArrowRight || k.d || k.D;
    const up = k.ArrowUp || k.w || k.W;
    const down = k.ArrowDown || k.s || k.S;
    return {
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      throttle: up ? 1 : 0,
      brake: !!down,
      handbrake: !!k[' '],
    };
  }

  was(key) {
    const v = !!this.pressed[key];
    if (v) this.pressed[key] = false;
    return v;
  }

  click() {
    const v = this.mouse.clicked;
    this.mouse.clicked = false;
    return v;
  }

  inRect(x, y, w, h) {
    return this.mouse.x >= x && this.mouse.x <= x + w && this.mouse.y >= y && this.mouse.y <= y + h;
  }
}
