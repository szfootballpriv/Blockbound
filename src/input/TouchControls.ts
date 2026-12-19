import { InputState } from './InputState';
import type { Settings } from '../game/settings';

const TAP_MS = 250;
const HOLD_MS = 300;
const TAP_SLOP = 12;
const JOY_RADIUS = 52;

/**
 * Touch controls for phones and tablets (landscape).
 *  - Left half: floating movement joystick (appears where the thumb lands).
 *  - Right half: drag to look; tap to place, open a crafting table or
 *    furnace (or punch with an empty hand); hold to break the targeted
 *    block, or to eat while holding food.
 *  - Buttons: jump (double-tap to fly in creative), sprint and sneak toggles,
 *    descend (only while flying), inventory and pause.
 * Everything is small and translucent to keep the view clear.
 */
export class TouchControls {
  readonly root: HTMLDivElement;
  private joyBase: HTMLDivElement;
  private joyKnob: HTMLDivElement;
  private sprintBtn: HTMLDivElement;
  private sneakBtn: HTMLDivElement;
  private sneakOn = false;
  private descendBtn: HTMLDivElement;
  private joyId: number | null = null;
  private joyX = 0;
  private joyY = 0;
  private lookId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;
  private lookStartX = 0;
  private lookStartY = 0;
  private lookStart = 0;
  private lookMoved = 0;
  private holdTimer: number | null = null;
  private sprintOn = false;
  enabled = false;

  /** What holding a finger still does: break (attack) or use the held item (eat). */
  holdAction: () => 'attack' | 'use' = () => 'attack';

  constructor(parent: HTMLElement, private input: InputState, private settings: () => Settings) {
    this.root = document.createElement('div');
    this.root.className = 'touch-controls hidden';
    this.root.innerHTML = `
      <div class="touch-zone" data-zone></div>
      <div class="joy-base hidden"><div class="joy-knob"></div></div>
      <div class="touch-btn btn-jump" data-btn="jump" aria-label="Jump">&#9650;</div>
      <div class="touch-btn btn-sprint" data-btn="sprint" aria-label="Sprint">&#187;</div>
      <div class="touch-btn btn-sneak" data-btn="sneak" aria-label="Sneak">&#8615;</div>
      <div class="touch-btn btn-descend hidden" data-btn="descend" aria-label="Descend">&#9660;</div>
      <div class="touch-btn btn-small btn-pause" data-btn="pause" aria-label="Pause">II</div>
      <div class="touch-btn btn-small btn-inventory" data-btn="inventory" aria-label="Inventory">&#8943;</div>`;
    parent.appendChild(this.root);
    this.joyBase = this.root.querySelector('.joy-base')!;
    this.joyKnob = this.root.querySelector('.joy-knob')!;
    this.sprintBtn = this.root.querySelector('.btn-sprint')!;
    this.sneakBtn = this.root.querySelector('.btn-sneak')!;
    this.descendBtn = this.root.querySelector('.btn-descend')!;

    const zone = this.root.querySelector<HTMLDivElement>('[data-zone]')!;
    zone.addEventListener('touchstart', (e) => this.zoneStart(e), { passive: false });
    zone.addEventListener('touchmove', (e) => this.zoneMove(e), { passive: false });
    zone.addEventListener('touchend', (e) => this.zoneEnd(e), { passive: false });
    zone.addEventListener('touchcancel', (e) => this.zoneEnd(e), { passive: false });

    for (const btn of this.root.querySelectorAll<HTMLDivElement>('[data-btn]')) {
      const name = btn.dataset.btn!;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.enabled) return;
        btn.classList.add('active');
        this.buttonDown(name, e.timeStamp);
      }, { passive: false });
      const up = (e: TouchEvent) => {
        e.preventDefault();
        btn.classList.toggle('active', (name === 'sprint' && this.sprintOn) || (name === 'sneak' && this.sneakOn));
        this.buttonUp(name);
      };
      btn.addEventListener('touchend', up, { passive: false });
      btn.addEventListener('touchcancel', up, { passive: false });
    }
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
  }

  setFlying(flying: boolean): void {
    this.descendBtn.classList.toggle('hidden', !flying);
    // Flying: the descend button takes the sneak button's role.
    this.sneakBtn.classList.toggle('hidden', flying);
    if (flying && this.sneakOn) this.toggleSneak();
  }

  /** Spectators have no inventory: its button goes. */
  setSpectator(on: boolean): void {
    this.root.querySelector('.btn-inventory')!.classList.toggle('hidden', on);
  }

  private buttonDown(name: string, at: number): void {
    switch (name) {
      case 'jump': this.input.jump = true; this.input.press('jump', at); break;
      case 'descend': this.input.descend = true; break;
      case 'sneak': this.toggleSneak(); break;
      case 'sprint':
        this.sprintOn = !this.sprintOn;
        this.input.sprint = this.sprintOn;
        this.sprintBtn.classList.toggle('active', this.sprintOn);
        break;
      case 'pause': this.input.press('pause'); break;
      case 'inventory': this.input.press('inventory'); break;
    }
  }

  private buttonUp(name: string): void {
    if (name === 'jump') this.input.jump = false;
    if (name === 'descend') this.input.descend = false;
  }

  private zoneStart(e: TouchEvent): void {
    e.preventDefault();
    if (!this.enabled) return;
    for (const t of Array.from(e.changedTouches)) {
      const leftSide = t.clientX < window.innerWidth * 0.45;
      if (leftSide && this.joyId === null) {
        this.joyId = t.identifier;
        this.joyX = t.clientX;
        this.joyY = t.clientY;
        this.joyBase.style.left = `${t.clientX}px`;
        this.joyBase.style.top = `${t.clientY}px`;
        this.joyKnob.style.transform = 'translate(-50%, -50%)';
        this.joyBase.classList.remove('hidden');
      } else if (!leftSide && this.lookId === null) {
        this.lookId = t.identifier;
        this.lookLastX = this.lookStartX = t.clientX;
        this.lookLastY = this.lookStartY = t.clientY;
        // The touch's own timestamp: a slow frame between touchstart and
        // touchend must not turn a quick tap into a long one.
        this.lookStart = e.timeStamp || performance.now();
        this.lookMoved = 0;
        this.holdTimer = window.setTimeout(() => {
          this.holdTimer = null;
          if (this.lookId !== null && this.lookMoved < TAP_SLOP * 2) {
            if (this.holdAction() === 'use') this.input.use = true;
            else this.input.attack = true;
          }
        }, HOLD_MS);
      }
    }
  }

  private zoneMove(e: TouchEvent): void {
    e.preventDefault();
    if (!this.enabled) return;
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.joyId) {
        let dx = t.clientX - this.joyX, dy = t.clientY - this.joyY;
        const len = Math.hypot(dx, dy);
        if (len > JOY_RADIUS) { dx *= JOY_RADIUS / len; dy *= JOY_RADIUS / len; }
        this.joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        const dead = 0.15;
        const nx = dx / JOY_RADIUS, ny = -dy / JOY_RADIUS;
        this.input.strafe = Math.abs(nx) < dead ? 0 : -nx;
        this.input.forward = Math.abs(ny) < dead ? 0 : ny;
      } else if (t.identifier === this.lookId) {
        const dx = t.clientX - this.lookLastX, dy = t.clientY - this.lookLastY;
        this.lookLastX = t.clientX;
        this.lookLastY = t.clientY;
        this.lookMoved = Math.max(this.lookMoved, Math.hypot(t.clientX - this.lookStartX, t.clientY - this.lookStartY));
        const s = this.settings();
        const k = 0.15 + s.touchSensitivity * 0.5; // degrees per pixel
        this.input.lookYaw += dx * k;
        this.input.lookPitch += dy * k * (s.invertY ? -1 : 1);
      }
    }
  }

  private zoneEnd(e: TouchEvent): void {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.joyId) {
        this.joyId = null;
        this.input.forward = 0;
        this.input.strafe = 0;
        this.joyBase.classList.add('hidden');
      } else if (t.identifier === this.lookId) {
        this.lookId = null;
        if (this.holdTimer !== null) { clearTimeout(this.holdTimer); this.holdTimer = null; }
        const quick = (e.timeStamp || performance.now()) - this.lookStart < TAP_MS;
        if (quick && this.lookMoved < TAP_SLOP && !this.input.attack && !this.input.use) this.input.press('tap');
        this.input.attack = false;
        this.input.use = false;
      }
    }
  }

  /** Sneak is a toggle on touch screens (like Bedrock), so one thumb stays free. */
  private toggleSneak(): void {
    this.sneakOn = !this.sneakOn;
    this.input.sneak = this.sneakOn;
    this.sneakBtn.classList.toggle('active', this.sneakOn);
  }

  reset(): void {
    this.joyId = this.lookId = null;
    this.joyBase.classList.add('hidden');
    if (this.holdTimer !== null) clearTimeout(this.holdTimer);
    this.holdTimer = null;
    this.sprintOn = false;
    this.sprintBtn.classList.remove('active');
    this.sneakOn = false;
    this.input.sneak = false;
    for (const b of this.root.querySelectorAll('.active')) b.classList.remove('active');
  }

  dispose(): void {
    this.root.remove();
  }
}
