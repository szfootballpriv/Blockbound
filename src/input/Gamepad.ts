import type { Settings } from '../game/settings';
import type { InputState } from './InputState';

/**
 * Controllers (the browser's "standard" layout: Xbox, PlayStation, Switch
 * Pro and their like). In the world the sticks walk and look; over a menu or
 * an inventory the left stick moves a pointer that clicks like a mouse, and
 * the direction pad jumps it from one button or slot to the next.
 */
export const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 } as const;
const DEAD = 0.18, PRESSED = 0.4, NAMES = { a: 'A', b: 'B', x: 'X', y: 'Y' } as const, SONY = { a: '\u2715', b: '\u25CB', x: '\u25A1', y: '\u25B3' } as const, NINTENDO = { a: 'B', b: 'A', x: 'Y', y: 'X' } as const;
const CLICKABLE = 'button:not(:disabled), input, .inv-slot, [data-click], .world-entry, .tab, [role=button], a[href]';
const LEAVE = ['back', 'cancel', 'done', 'no', 'close', 'ok'].map((a) => `[data-action=${a}]`).join(', ');

/** A stick with its slack taken out: nothing near the middle, all of it at the rim. */
export function stick(x: number, y: number): [number, number] {
  const r = Math.hypot(x, y);
  if (!(r > DEAD)) return [0, 0];
  const k = Math.min(1, (r - DEAD) / (0.95 - DEAD)) / r;
  return [x * k, y * k];
}

/** What the game is doing while the controller is read. */
export interface PadContext {
  /** Playing: the sticks move the player. Else a screen is open. */
  playing: boolean;
  craft: 'boat' | 'submarine' | null;
}

export class Gamepad {
  /** It was the last thing used, before the mouse, the keyboard or a finger. */
  active = false;
  private readonly cursor = document.createElement('div');
  private held = new Set<number>();
  /** Buttons that were down when the screen changed: they count again once let go of. */
  private muted = new Set<number>();
  private wasPlaying = false;
  private driving = false;
  private sneaking = false;
  private running = false;
  private x = innerWidth / 2;
  private y = innerHeight / 2;
  private over: Element | null = null;
  private pressed: Element | null = null;
  private id = '';

  constructor(parent: HTMLElement, private input: InputState, private settings: () => Settings) {
    this.cursor.className = 'pad-cursor hidden';
    parent.appendChild(this.cursor);
    const other = (e: Event) => { if (e.isTrusted && this.active && !(e instanceof MouseEvent && !e.movementX && !e.movementY && e.type === 'mousemove')) this.rest(); };
    for (const t of ['mousemove', 'mousedown', 'keydown', 'touchstart']) addEventListener(t, other, { capture: true, passive: true });
    addEventListener('gamepaddisconnected', () => { if (this.active && !this.read()) { this.rest(); if (this.wasPlaying) this.input.press('pause'); } });
  }

  /** What a button is called on the controller in hand. */
  name(k: keyof typeof NAMES): string { return (/054c|playstation|dualsense|dualshock|wireless controller/i.test(this.id) ? SONY : /057e|nintendo|joy-con|pro controller/i.test(this.id) ? NINTENDO : NAMES)[k]; }

  private read(): globalThis.Gamepad | null {
    let best: globalThis.Gamepad | null = null;
    for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.buttons.length >= 10 && (!best || p.timestamp > best.timestamp)) best = p;
    return best;
  }

  /** Something else is used now. */
  private rest(): void {
    this.active = false;
    this.letGo();
    this.hover(null);
    this.cursor.classList.add('hidden');
  }

  private letGo(): void {
    if (!this.driving) return;
    this.driving = this.sneaking = this.running = false;
    const i = this.input;
    i.forward = i.strafe = 0;
    i.jump = i.descend = i.sneak = i.sprint = i.attack = i.use = i.list = false;
  }

  /** Once a frame. */
  update(dt: number, at: PadContext): void {
    const p = this.read();
    if (!p || !document.hasFocus()) { if (this.active) this.rest(); this.held.clear(); return; }
    this.id = p.id;
    const down = new Set<number>();
    p.buttons.forEach((b, i) => { if (b.pressed || b.value > PRESSED) down.add(i); });
    const [lx, ly] = stick(p.axes[0] ?? 0, p.axes[1] ?? 0), [rx, ry] = stick(p.axes[2] ?? 0, p.axes[3] ?? 0);
    const fresh = [...down].filter((b) => !this.held.has(b)), freed = [...this.held].filter((b) => !down.has(b));
    this.held = down;
    if (!this.active) {
      if (!fresh.length && !lx && !ly && !rx && !ry) return;
      this.active = true;
    }
    if (at.playing !== this.wasPlaying) {
      this.wasPlaying = at.playing;
      this.muted = new Set([...down].filter((b) => !fresh.includes(b)));
      this.letGo();
      if (!at.playing) { this.x = innerWidth / 2; this.y = innerHeight / 2; }
    }
    for (const b of [...this.muted]) if (!down.has(b)) this.muted.delete(b);
    this.cursor.classList.toggle('hidden', at.playing);
    if (at.playing) { this.hover(null); this.play(dt, at, fresh, lx, ly, rx, ry); } else this.point(dt, fresh, freed, lx, ly, ry);
  }

  private is(b: number): boolean { return this.held.has(b) && !this.muted.has(b); }

  private play(dt: number, at: PadContext, fresh: number[], lx: number, ly: number, rx: number, ry: number): void {
    const i = this.input, s = this.settings(), now = performance.now();
    this.driving = true;
    i.forward = -ly; i.strafe = -lx;
    i.jump = this.is(PAD.a);
    i.attack = this.is(PAD.rt);
    i.use = this.is(PAD.lt);
    i.list = this.is(PAD.up);
    i.descend = at.craft === 'submarine' && this.is(PAD.x);
    // Slow near the middle, for aiming; up to a turn and a half a second at the rim.
    const reach = Math.hypot(rx, ry), pace = 270 * (0.25 + 1.5 * s.gamepadSensitivity) * reach * dt;
    i.lookYaw += rx * pace; i.lookPitch += ry * pace * 0.75 * (s.invertY ? -1 : 1);
    for (const b of fresh) {
      if (b === PAD.a) i.press('jump', now);
      else if (b === PAD.rt) i.press('attack');
      else if (b === PAD.lt) i.press('use');
      else if (b === PAD.lb) i.hotbarScroll--;
      else if (b === PAD.rb) i.hotbarScroll++;
      else if (b === PAD.y) i.press('inventory');
      else if (b === PAD.x && at.craft !== 'submarine') i.press('swapHands');
      else if (b === PAD.down) i.press('drop');
      else if (b === PAD.left) i.press('pick');
      else if (b === PAD.right || b === PAD.back) i.press('chat');
      else if (b === PAD.start) i.press('pause');
      else if (b === PAD.l3) this.running = !this.running;
      else if (b === PAD.r3) this.sneaking = !this.sneaking;
    }
    if (-ly < 0.3) this.running = false;
    if (at.craft) this.sneaking = false; // in a boat it would mean getting out
    i.sprint = this.running;
    i.sneak = this.is(PAD.b) || this.sneaking;
  }

  // ---- The pointer over menus ----

  private point(dt: number, fresh: number[], freed: number[], lx: number, ly: number, ry: number): void {
    const r = Math.hypot(lx, ly), pace = innerHeight * 1.35 * r * dt;
    if (r) this.moveTo(this.x + lx * pace, this.y + ly * pace);
    for (const b of fresh) {
      if (b === PAD.up) this.leap(0, -1); else if (b === PAD.down) this.leap(0, 1); else if (b === PAD.left) this.leap(-1, 0); else if (b === PAD.right) this.leap(1, 0);
      else if (b === PAD.a) this.press(0, false);
      else if (b === PAD.x) this.press(2, false);
      else if (b === PAD.y) { if (this.target()?.closest('.inv-slot')) this.press(0, true); else this.leave(); }
      else if (b === PAD.b || b === PAD.start) this.leave();
    }
    if (freed.includes(PAD.a) || freed.includes(PAD.x)) this.release(freed.includes(PAD.a) ? 0 : 2);
    if (this.is(PAD.a) && this.pressed instanceof HTMLInputElement && this.pressed.type === 'range') this.slide(this.pressed);
    if (ry) { const box = this.scrolled(this.target()); if (box) box.scrollTop += ry * innerHeight * 1.6 * dt; }
    // The page may have changed under the pointer.
    this.hover(this.target());
    this.cursor.style.transform = `translate(${this.x}px, ${this.y}px)`;
  }

  private target(): Element | null { return document.elementFromPoint(this.x, this.y); }

  private moveTo(x: number, y: number): void {
    this.x = Math.max(1, Math.min(innerWidth - 2, x));
    this.y = Math.max(1, Math.min(innerHeight - 2, y));
    this.send(this.target(), 'pointermove', 0);
    this.send(this.target(), 'mousemove', 0);
  }

  private send(el: Element | null, type: string, button: number, shift = false, bubbles = true): void {
    if (!el) return;
    const o = { bubbles, cancelable: true, view: window, clientX: this.x, clientY: this.y, button, shiftKey: shift };
    el.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, { ...o, pointerType: 'mouse' }) : new MouseEvent(type, o));
  }

  private hover(el: Element | null): void {
    if (el === this.over) return;
    const path = (e: Element | null) => { const out: Element[] = []; for (; e; e = e.parentElement) out.push(e); return out; };
    const was = path(this.over), now = path(el);
    for (const e of was) if (!now.includes(e)) { this.send(e, 'mouseleave', 0, false, false); e.classList.remove('pad-over'); }
    for (const e of now.reverse()) if (!was.includes(e)) this.send(e, 'mouseenter', 0, false, false);
    el?.closest(CLICKABLE)?.classList.add('pad-over');
    this.over = el;
  }

  private press(button: number, shift: boolean): void {
    const el = this.target();
    if (!el) return;
    this.pressed = el;
    this.send(el, 'pointerdown', button, shift);
    this.send(el, 'mousedown', button, shift);
    if (shift) { this.send(el, 'mouseup', button, shift); this.pressed = null; return; }
    if (el instanceof HTMLInputElement && el.type !== 'range') el.focus();
  }

  private release(button: number): void {
    const el = this.pressed;
    if (!el) return;
    this.pressed = null;
    this.send(el, 'pointerup', button);
    this.send(el, 'mouseup', button);
    if (button === 0 && el === this.target()) this.send(el, 'click', 0);
    if (el instanceof HTMLInputElement && el.type === 'range') el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** Pull a slider's handle to the pointer. */
  private slide(el: HTMLInputElement): void {
    const r = el.getBoundingClientRect(), lo = Number(el.min || 0), hi = Number(el.max || 100), step = Number(el.step) || 1;
    const v = lo + Math.round((Math.max(0, Math.min(1, (this.x - r.left) / r.width)) * (hi - lo)) / step) * step, was = el.value;
    el.value = String(v);
    if (el.value !== was) el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private scrolled(el: Element | null): Element | null {
    for (; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    return null;
  }

  /** To the next thing that can be clicked, that way. */
  private leap(dx: number, dy: number): void {
    let best: { x: number; y: number; el: Element } | null = null, least = Infinity;
    for (const el of document.querySelectorAll(CLICKABLE)) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.left > innerWidth || r.top > innerHeight) continue;
      // From a wide button to a narrow one below it: the nearest point across the way counts.
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, along = (cx - this.x) * dx + (cy - this.y) * dy;
      if (along < 3 || this.x >= r.left && this.x <= r.right && this.y >= r.top && this.y <= r.bottom) continue;
      const aside = dx ? Math.max(r.top - this.y, this.y - r.bottom, 0) : Math.max(r.left - this.x, this.x - r.right, 0);
      const d = along + aside * 3;
      if (d >= least) continue;
      const top = document.elementFromPoint(Math.max(1, Math.min(innerWidth - 2, cx)), Math.max(1, Math.min(innerHeight - 2, cy)));
      if (top && !el.contains(top) && !top.contains(el)) continue; // behind another screen
      if (top && top !== el && top.contains(el) && getComputedStyle(el).visibility === 'hidden') continue;
      least = d; best = { x: cx, y: cy, el };
    }
    if (best) this.moveTo(best.x, best.y);
  }

  /** One screen back: its own way out if it has one, else Escape. */
  private leave(): void {
    const seen = (el: HTMLElement) => el.offsetParent !== null && !(el as HTMLButtonElement).disabled;
    const out = [...document.querySelectorAll<HTMLElement>(LEAVE)].filter(seen).pop();
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (out && !out.closest('[data-screen=main]')) out.click(); else this.input.press('pause');
  }
}
