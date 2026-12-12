import { InputState } from './InputState';
import { degreesPerPixel, type Settings } from '../game/settings';

/**
 * Keyboard + mouse controller with pointer lock.
 *   WASD move, Space jump (double-tap: fly in creative), Shift sprint
 *   (or double-tap W), C descend while flying, mouse look, left click break,
 *   right click place, middle click pick block, 1-9 / wheel hotbar,
 *   E inventory, Q drop one (Ctrl+Q the stack), Esc pause, F3 debug overlay.
 */
export class KeyboardMouse {
  private keys = new Set<string>();
  private lastWTap = -1e9;
  private sprintLatch = false;
  enabled = false;
  private handlers: [EventTarget, string, EventListener, AddEventListenerOptions?][] = [];

  constructor(private canvas: HTMLCanvasElement, private input: InputState, private settings: () => Settings, private onPointerLockLost: () => void) {
    this.on(window, 'keydown', (e) => this.keyDown(e as KeyboardEvent));
    this.on(window, 'keyup', (e) => this.keyUp(e as KeyboardEvent));
    this.on(window, 'blur', () => { this.keys.clear(); this.sync(); this.input.attack = this.input.use = false; });
    this.on(document, 'mousemove', (e) => this.mouseMove(e as MouseEvent));
    this.on(canvas, 'mousedown', (e) => this.mouseDown(e as MouseEvent));
    this.on(window, 'mouseup', (e) => this.mouseUp(e as MouseEvent));
    this.on(canvas, 'wheel', (e) => this.wheel(e as WheelEvent), { passive: false });
    this.on(canvas, 'contextmenu', (e) => e.preventDefault());
    this.on(document, 'pointerlockchange', () => {
      if (!this.locked) {
        this.keys.clear();
        this.sync();
        this.input.attack = this.input.use = false;
        if (this.enabled) this.onPointerLockLost();
      }
    });
  }

  private on(t: EventTarget, type: string, fn: EventListener, opts?: AddEventListenerOptions): void {
    t.addEventListener(type, fn, opts);
    this.handlers.push([t, type, fn, opts]);
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  async lock(): Promise<boolean> {
    if (this.locked) return true;
    try {
      await this.canvas.requestPointerLock();
      return this.locked;
    } catch {
      return false;
    }
  }

  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }

  private keyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const code = e.code;
    if (['Space', 'Tab', 'F3', 'Escape', 'KeyQ'].includes(code) || code.startsWith('Digit')) e.preventDefault();
    // Q repeats while held, like vanilla (drops one item per repeat).
    if (code === 'KeyQ') this.input.press(e.ctrlKey || e.metaKey ? 'dropAll' : 'drop');
    if (e.repeat) return;
    this.keys.add(code);
    if (code === 'KeyW') {
      const now = e.timeStamp;
      if (now - this.lastWTap < 300) this.sprintLatch = true;
      this.lastWTap = now;
    }
    if (code === 'Space') this.input.press('jump', e.timeStamp);
    if (code === 'KeyE') this.input.press('inventory');
    if (code === 'Escape') this.input.press('pause');
    if (code === 'F3') this.input.press('debug');
    if (code.startsWith('Digit')) {
      const n = Number(code.slice(5));
      if (n >= 1 && n <= 9) this.input.hotbarSelect = n - 1;
    }
    this.sync();
  }

  private keyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (e.code === 'KeyW') this.sprintLatch = false;
    this.sync();
  }

  private sync(): void {
    const k = this.keys;
    this.input.forward = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    this.input.strafe = (k.has('KeyA') ? 1 : 0) - (k.has('KeyD') ? 1 : 0);
    this.input.jump = k.has('Space');
    this.input.descend = k.has('KeyC');
    this.input.sprint = k.has('ShiftLeft') || k.has('ShiftRight') || this.sprintLatch;
  }

  private mouseMove(e: MouseEvent): void {
    if (!this.enabled || !this.locked) return;
    const s = this.settings();
    const d = degreesPerPixel(s.sensitivity);
    this.input.lookYaw += e.movementX * d;
    this.input.lookPitch += e.movementY * d * (s.invertY ? -1 : 1);
  }

  private mouseDown(e: MouseEvent): void {
    if (!this.enabled) return;
    if (!this.locked) {
      void this.lock();
      return;
    }
    e.preventDefault();
    if (e.button === 0) { this.input.attack = true; this.input.press('attack'); }
    else if (e.button === 2) { this.input.use = true; this.input.press('use'); }
    else if (e.button === 1) this.input.press('pick');
  }

  private mouseUp(e: MouseEvent): void {
    if (e.button === 0) this.input.attack = false;
    else if (e.button === 2) this.input.use = false;
  }

  private wheel(e: WheelEvent): void {
    if (!this.enabled) return;
    e.preventDefault();
    if (e.deltaY !== 0) this.input.hotbarScroll += Math.sign(e.deltaY);
  }

  dispose(): void {
    for (const [t, type, fn, opts] of this.handlers) t.removeEventListener(type, fn, opts);
    this.handlers = [];
  }
}
