import { InputState } from './InputState';
import { WheelSteps } from './wheel';
import { degreesPerPixel, type Settings } from '../game/settings';

/**
 * Keyboard + mouse controller with pointer lock.
 *   WASD move, Space jump (double-tap: fly in creative), Shift sneak
 *   (descend while flying), Ctrl sprint (or double-tap W), C also descends
 *   while flying, mouse look, left click break,
 *   right click place, middle click pick block, 1-9 / wheel hotbar,
 *   E inventory, Q drop one (Ctrl+Q the stack), F swap hands, Esc pause, F3 debug overlay.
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
    this.on(document, 'fullscreenchange', () => this.keepKeys());
    this.on(canvas, 'contextmenu', (e) => e.preventDefault());
    this.on(document, 'pointerlockchange', () => {
      this.grabbed = this.locked;
      this.firstMove = true;
      if (!this.locked) {
        this.keys.clear();
        this.sync();
        this.input.attack = this.input.use = false;
        // Let go of by the game, not by the player with Escape. It may want the pointer back by now.
        const asked = this.letting, again = this.regrab;
        this.letting = this.regrab = false;
        if (again) void this.lock(); else if (this.enabled && !asked) this.onPointerLockLost();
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

  /** The pointer's capture has been announced. */
  private grabbed = false;
  private firstMove = true;
  /** The game has asked the browser to let go of the pointer, which takes a moment; and wants it back after that. */
  private letting = false;
  private regrab = false;

  /** Capture the pointer. Asking again while the browser is still at it waits for the same answer: a second request can drop the first. */
  lock(): Promise<boolean> {
    if (this.letting && this.locked) { this.regrab = true; return Promise.resolve(true); }
    return this.locking ??= this.capture().finally(() => { this.locking = null; });
  }
  private locking: Promise<boolean> | null = null;

  private async capture(): Promise<boolean> {
    if (this.locked) return true;
    try {
      await this.canvas.requestPointerLock();
      this.keepKeys();
      return this.locked;
    } catch {
      return false;
    }
  }

  /**
   * Where supported (fullscreen Chromium), capture Ctrl+W and friends so
   * sprinting with Ctrl cannot close the tab, and Esc so that it pauses
   * instead of leaving full screen (held down, it still leaves).
   */
  private keepKeys(): void {
    const kb = (navigator as Navigator & { keyboard?: { lock?: (codes?: string[]) => Promise<void> } }).keyboard;
    if (document.fullscreenElement && kb?.lock) void kb.lock(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'Escape', 'F11']).catch(() => undefined);
  }

  unlock(): void {
    this.regrab = false;
    if (this.locked) { this.letting = true; document.exitPointerLock(); }
  }

  private keyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const code = e.code;
    if (['Space', 'Tab', 'F3', 'Escape', 'KeyQ'].includes(code) || code.startsWith('Digit')) e.preventDefault();
    // Sprinting with Ctrl while moving must not trigger Ctrl+S (save page), Ctrl+D (bookmark) and the like.
    if ((e.ctrlKey || e.metaKey) && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'Space'].includes(code)) e.preventDefault();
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
    if (code === 'KeyF') this.input.press('swapHands');
    if (code === 'Escape') this.input.press('pause');
    if (code === 'F3') this.input.press('debug');
    if (code === 'KeyT' || code === 'Enter') { this.input.press('chat'); if (this.locked) e.preventDefault(); } // (or the letter would be the first of the line)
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
    this.input.list = k.has('Tab');
    // Java Edition defaults: Left Shift sneaks, Left Control sprints.
    this.input.sneak = k.has('ShiftLeft') || k.has('ShiftRight');
    this.input.sprintHeldWithCtrl = k.has('ControlLeft') || k.has('ControlRight');
    this.input.sprint = this.input.sprintHeldWithCtrl || this.sprintLatch;
  }

  private mouseMove(e: MouseEvent): void {
    if (!this.enabled || !this.locked || !this.grabbed) return;
    // Just before or after the capture is announced, browsers may report the pointer's jump from where it
    // was as movement (vanilla ignores the first move after grabbing the mouse for the same reason).
    if (this.firstMove && (e.movementX || e.movementY)) {
      this.firstMove = false;
      if (Math.abs(e.movementX) > 150 || Math.abs(e.movementY) > 150) return;
    }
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

  private wheelSteps = new WheelSteps();
  private wheel(e: WheelEvent): void {
    if (!this.enabled) return;
    e.preventDefault();
    this.input.hotbarScroll += this.wheelSteps.steps(e, this.settings().scrollSensitivity);
  }

  dispose(): void {
    for (const [t, type, fn, opts] of this.handlers) t.removeEventListener(type, fn, opts);
    this.handlers = [];
  }
}
