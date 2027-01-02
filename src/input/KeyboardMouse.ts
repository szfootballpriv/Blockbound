import { InputState, type PressAction } from './InputState';
import { WheelSteps } from './wheel';
import { keyMap, type BindId, type Keys } from './bindings';
import { degreesPerPixel, type Settings } from '../game/settings';

/** Things done as a key goes down; the others last for as long as it is held. */
const PRESSES: Partial<Record<BindId, PressAction>> = { inventory: 'inventory', swapHands: 'swapHands', perspective: 'perspective', hideHud: 'hideHud', screenshot: 'screenshot', clip: 'clip', waypoints: 'waypoints', hunt: 'hunt', chat: 'chat', command: 'command', attack: 'attack', use: 'use', pick: 'pick' };

/**
 * Keyboard + mouse controller with pointer lock. What each key and button
 * does is the player's choice (see bindings.ts). Beyond that: jump twice to
 * fly in creative, forwards twice to sprint, the wheel goes along the hotbar,
 * Ctrl with the drop key throws the whole stack, and Escape pauses.
 */
export class KeyboardMouse {
  /** Keys and mouse buttons that are down. */
  private keys = new Set<string>();
  private lastForward = -1e9;
  private sprintLatch = false;
  enabled = false;
  private handlers: [EventTarget, string, EventListener, AddEventListenerOptions?][] = [];

  /** Opens the chat at once, if this is the time for it: waiting for the next picture would lose what is typed until then. */
  onChat: ((command: boolean) => boolean) | null = null;

  constructor(private canvas: HTMLCanvasElement, private input: InputState, private settings: () => Settings, private onPointerLockLost: () => void) {
    this.on(window, 'keydown', (e) => this.keyDown(e as KeyboardEvent));
    this.on(window, 'keyup', (e) => this.keyUp(e as KeyboardEvent));
    this.on(window, 'blur', () => this.letGo());
    this.on(document, 'mousemove', (e) => this.mouseMove(e as MouseEvent));
    this.on(canvas, 'mousedown', (e) => this.mouseDown(e as MouseEvent));
    // The other buttons work over the inventory too.
    this.on(window, 'mousedown', (e) => { const m = e as MouseEvent; if (this.enabled && m.button > 0 && m.button !== 2 && m.target !== canvas && this.onScreen?.(this.map.get(`Mouse${m.button}`) ?? [], m.ctrlKey || m.metaKey)) m.preventDefault(); });
    this.on(window, 'mouseup', (e) => this.mouseUp(e as MouseEvent));
    this.on(canvas, 'wheel', (e) => this.wheel(e as WheelEvent), { passive: false });
    this.on(document, 'fullscreenchange', () => this.keepKeys());
    this.on(canvas, 'contextmenu', (e) => e.preventDefault());
    this.on(document, 'pointerlockchange', () => {
      this.grabbed = this.locked;
      this.firstMove = true;
      if (!this.locked) {
        this.letGo();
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

  /** What every key does, made anew when the player changes one. */
  private get map(): Map<string, BindId[]> {
    const k = this.settings().keys;
    if (k !== this.mapped) { this.mapped = k; this.made = keyMap(k); }
    return this.made;
  }
  private mapped: Keys | null = null;
  private made = new Map<string, BindId[]>();
  /** An open screen that takes keys of the game for itself: true if it has taken this one. */
  onScreen: ((acts: readonly BindId[], ctrl: boolean) => boolean) | null = null;

  private letGo(): void {
    this.keys.clear();
    this.sprintLatch = false;
    this.sync();
    this.input.attack = this.input.use = false;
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
    if (document.fullscreenElement && kb?.lock) void kb.lock([...[...this.map.keys()].filter((k) => !k.startsWith('Mouse')), 'Escape', 'F11']).catch(() => undefined);
  }

  unlock(): void {
    this.regrab = false;
    if (this.locked) { this.letting = true; document.exitPointerLock(); }
  }

  private keyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const code = e.code, acts = this.map.get(code) ?? [], ctrl = e.ctrlKey || e.metaKey;
    // (A slash is a slash wherever it is on the keyboard, unless that key does something else.)
    const slash = acts.includes('command') || (e.key === '/' && !acts.length);
    if (!e.repeat && (slash || acts.includes('chat')) && this.onChat?.(slash)) { e.preventDefault(); return; }
    // A key of the game does nothing else: not Ctrl+S or Ctrl+D while sprinting, no scrolling, no other focus.
    if (code === 'Escape' || code === 'Space' || code === 'Tab' || acts.some((a) => a !== 'chat' && a !== 'command') || (acts.length && this.locked)) e.preventDefault(); // (or the chat key would be the first letter of the line)
    if (code === 'Escape') { if (!e.repeat) this.input.press('pause'); return; }
    if (!e.repeat || acts.includes('drop')) this.down(code, acts, ctrl, e.timeStamp, e.repeat);
  }

  private keyUp(e: KeyboardEvent): void { this.up(e.code); }

  private down(code: string, acts: readonly BindId[], ctrl: boolean, at: number, repeat = false): void {
    if (this.onScreen?.(acts, ctrl)) return;
    // With F3 held, a key does something else, and F3 itself counts when it is let go of (vanilla KeyboardHandler.handleDebugKeys).
    if (!repeat && !acts.includes('debug') && this.holds('debug') && (this.onDebug?.(code) ?? false)) { this.chorded = true; return; }
    // The drop key goes on while it is held, like vanilla (one item each time).
    if (acts.includes('drop')) this.input.press(ctrl ? 'dropAll' : 'drop');
    if (repeat) return;
    this.keys.add(code);
    for (const a of acts) {
      const press = PRESSES[a];
      if (press) this.input.press(press === 'pick' && ctrl ? 'pickAll' : press);
      if (a === 'attack') this.input.attack = true;
      else if (a === 'use') this.input.use = true;
      else if (a === 'jump') this.input.press('jump', at);
      else if (a === 'sneak') this.input.sneakOn = this.settings().toggleSneak && !this.input.sneakOn;
      else if (a === 'sprint') this.input.sprintOn = this.settings().toggleSprint && !this.input.sprintOn;
      else if (a === 'forward') { if (at - this.lastForward < 300) this.sprintLatch = true; this.lastForward = at; }
      else if (a.startsWith('hotbar')) { this.input.hotbarSelect = Number(a.slice(6)) - 1; this.input.hotbarWith = this.holds('loadHotbar') ? 'load' : this.holds('saveHotbar') ? 'save' : null; }
    }
    this.sync();
  }

  /** Keys that do something with F3 held: true where this is one. */
  onDebug: ((code: string) => boolean) | null = null;
  onDebugUp: (() => void) | null = null;
  private chorded = false;

  private up(code: string): void {
    if (!this.keys.delete(code)) return;
    const acts = this.map.get(code) ?? [];
    if (acts.includes('debug')) { if (!this.chorded) this.input.press('debug'); this.chorded = false; this.onDebugUp?.(); }
    if (acts.includes('attack')) this.input.attack = this.holds('attack');
    if (acts.includes('use')) this.input.use = this.holds('use');
    if (acts.includes('forward') && !this.holds('forward')) this.sprintLatch = false;
    this.sync();
  }

  private holds(a: BindId): boolean {
    for (const k of this.keys) if (this.map.get(k)?.includes(a)) return true;
    return false;
  }

  private sync(): void {
    const h = (a: BindId) => this.holds(a);
    this.input.forward = (h('forward') ? 1 : 0) - (h('back') ? 1 : 0);
    this.input.strafe = (h('left') ? 1 : 0) - (h('right') ? 1 : 0);
    this.input.jump = h('jump');
    this.input.descend = h('flyDown');
    this.input.list = h('players');
    const { toggleSneak, toggleSprint } = this.settings();
    if (!toggleSneak) this.input.sneakOn = false;
    if (!toggleSprint) this.input.sprintOn = false;
    this.input.sneak = toggleSneak ? this.input.sneakOn : h('sneak');
    this.input.sprintHeldWithCtrl = this.keys.has('ControlLeft') || this.keys.has('ControlRight');
    this.input.sprint = (toggleSprint ? this.input.sprintOn : h('sprint')) || this.sprintLatch;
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
    const code = `Mouse${e.button}`;
    this.down(code, this.map.get(code) ?? [], e.ctrlKey || e.metaKey, e.timeStamp);
  }

  private mouseUp(e: MouseEvent): void {
    const code = `Mouse${e.button}`;
    // The buttons at the side would leave the page, and the game with it: not while playing, whether they do something here or not.
    if (this.enabled && e.button > 2) e.preventDefault();
    this.up(code);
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
