import { InputState } from './InputState';
import type { Settings } from '../game/settings';

const HOLD_MS = 300;
const TAP_SLOP = 12;
/** Two presses of forward this close together start sprinting (vanilla: within 7 ticks). */
export const SPRINT_DOUBLE_TAP_MS = 350;

/** D-pad cells, row by row (3 x 3): diagonals only show while walking forward. */
type Cell = 'upLeft' | 'up' | 'upRight' | 'left' | 'centre' | 'right' | null | 'down';
const GRID: Cell[] = ['upLeft', 'up', 'upRight', 'left', 'centre', 'right', null, 'down', null];

/**
 * Touch controls for phones and tablets (landscape), laid out like the
 * classic pocket controls:
 *  - Bottom left: a D-pad of forward, back, left and right buttons. The
 *    thumb can slide from button to button; while forward is held, two
 *    diagonal buttons appear above it for walking forward and to the side.
 *    Double-tap forward and keep holding it to sprint.
 *  - The middle of the D-pad toggles sneaking; while flying it is held to
 *    fly down.
 *  - Bottom right: jump (hold to fly up; double-tap to fly in creative).
 *  - Everywhere else ("split controls"): drag to look; actions aim at the
 *    crosshair. Tap to hit or place, hold to break, or to eat while holding
 *    food.
 *  - A use button above jump, whenever a hand holds something to hold on to
 *    (a shield, a bow, food): it works while the other thumb looks around.
 *  - Pause and inventory buttons.
 * Button size is a setting (Options > Mouse & Touch > Button Size).
 */
export class TouchControls {
  readonly root: HTMLDivElement;
  private dpad: HTMLDivElement;
  private cells = new Map<Exclude<Cell, null>, HTMLDivElement>();
  private sneakBtn: HTMLDivElement;
  private descendBtn: HTMLDivElement;
  private sneakOn = false;
  private flying = false;
  /** The finger on the D-pad and the button under it. */
  private padId: number | null = null;
  private padCell: Cell = null;
  /** When forward was last pressed (performance.now() clock), for double-tap sprinting. */
  private lastForward = -Infinity;
  private sprinting = false;
  private lookId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;
  private lookStartX = 0;
  private lookStartY = 0;
  /** The finger has rested long enough to mine or use; and a number for each touch. */
  private holding = false;
  private touchCount = 0;
  private lookMoved = 0;
  private holdTimer: number | null = null;
  enabled = false;

  /** What holding a finger still does: break (attack) or use the held item (eat). */
  holdAction: () => 'attack' | 'use' = () => 'attack';

  constructor(parent: HTMLElement, private input: InputState, private settings: () => Settings) {
    this.root = document.createElement('div');
    this.root.className = 'touch-controls hidden';
    const glyph: Record<Exclude<Cell, null>, string> = {
      upLeft: '&#9700;', up: '&#9650;', upRight: '&#9701;', left: '&#9664;', centre: '', right: '&#9654;', down: '&#9660;',
    };
    this.root.innerHTML = `
      <div class="touch-zone" data-zone></div>
      <div class="dpad" data-dpad>
        ${GRID.map((c) => (c === null ? '<div class="dpad-gap"></div>'
          : c === 'centre' ? '<div class="dpad-cell dpad-centre"><div class="touch-btn btn-sneak" aria-label="Sneak">&#9673;</div><div class="touch-btn btn-descend hidden" aria-label="Fly down">&#9660;</div><div class="touch-btn btn-leave hidden" aria-label="Get out">&#10005;</div></div>'
          : `<div class="touch-btn dpad-cell dpad-${c}${c === 'upLeft' || c === 'upRight' ? ' dpad-diagonal dpad-off' : ''}" data-cell="${c}" aria-label="${c}">${glyph[c]}</div>`)).join('')}
      </div>
      <div class="touch-btn btn-jump" data-btn="jump" aria-label="Jump">&#9651;</div>
      <div class="touch-btn btn-dive hidden" data-btn="dive" aria-label="Dive">&#9661;</div>
      <div class="touch-btn btn-use hidden" data-btn="use" aria-label="Use item"><img alt=""></div>
      <div class="touch-btn btn-small btn-pause" data-btn="pause" aria-label="Pause">II</div>
      <div class="touch-btn btn-small btn-chat hidden" data-btn="chat" aria-label="Chat"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M1 2h14v9H7l-4 3v-3H1z"/></svg></div>
      <div class="touch-btn btn-small btn-inventory" data-btn="inventory" aria-label="Inventory">&#8943;</div>`;
    parent.appendChild(this.root);
    this.dpad = this.root.querySelector('[data-dpad]')!;
    for (const el of this.dpad.querySelectorAll<HTMLDivElement>('[data-cell]')) this.cells.set(el.dataset.cell as Exclude<Cell, null>, el);
    this.sneakBtn = this.root.querySelector('.btn-sneak')!;
    this.descendBtn = this.root.querySelector('.btn-descend')!;
    this.cells.set('centre', this.root.querySelector('.dpad-centre')!);

    const zone = this.root.querySelector<HTMLDivElement>('[data-zone]')!;
    zone.addEventListener('touchstart', (e) => this.zoneStart(e), { passive: false });
    zone.addEventListener('touchmove', (e) => this.zoneMove(e), { passive: false });
    zone.addEventListener('touchend', (e) => this.zoneEnd(e), { passive: false });
    zone.addEventListener('touchcancel', (e) => this.zoneEnd(e), { passive: false });

    this.dpad.addEventListener('touchstart', (e) => this.padStart(e), { passive: false });
    this.dpad.addEventListener('touchmove', (e) => this.padMove(e), { passive: false });
    this.dpad.addEventListener('touchend', (e) => this.padEnd(e), { passive: false });
    this.dpad.addEventListener('touchcancel', (e) => this.padEnd(e), { passive: false });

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
        btn.classList.remove('active');
        this.buttonUp(name);
      };
      btn.addEventListener('touchend', up, { passive: false });
      btn.addEventListener('touchcancel', up, { passive: false });
    }
    this.applySize();
  }

  /** Scale the buttons by the Button Size setting. */
  applySize(): void {
    this.root.style.setProperty('--touch-scale', String(this.settings().touchButtonSize ?? 1));
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
    if (v) this.applySize();
  }

  /** There is someone to talk to. */
  setChat(on: boolean): void { this.root.querySelector('.btn-chat')!.classList.toggle('hidden', !on); }

  /** In a boat: the middle of the D-pad gets out, and a submarine has a button for up and one for down. */
  setCraft(kind: 'boat' | 'submarine' | null): void {
    if (kind === this.craft) return;
    this.craft = kind;
    if (!kind && this.sneakOn) this.toggleSneak(); // it was for getting out
    this.root.querySelector('.btn-leave')!.classList.toggle('hidden', !kind);
    this.root.querySelector('.btn-dive')!.classList.toggle('hidden', kind !== 'submarine');
    this.root.querySelector('.btn-jump')!.classList.toggle('hidden', kind === 'boat');
    this.input.descend = false;
    this.setFlying(this.flying);
  }
  private craft: 'boat' | 'submarine' | null = null;

  setFlying(flying: boolean): void {
    this.flying = flying;
    // Flying: the middle of the D-pad flies down instead of toggling sneak.
    this.descendBtn.classList.toggle('hidden', !flying || !!this.craft);
    this.sneakBtn.classList.toggle('hidden', flying || !!this.craft);
    if (flying && this.sneakOn) this.toggleSneak();
    if (!flying) this.input.descend = false;
  }

  /** Show the use button with this item's picture, or hide it (null). */
  setUseItem(icon: string | null): void {
    if (icon === this.useIcon) return;
    this.useIcon = icon;
    const btn = this.root.querySelector<HTMLElement>('.btn-use')!;
    btn.classList.toggle('hidden', !icon);
    if (icon) btn.querySelector('img')!.src = icon;
    else if (btn.classList.contains('active')) { btn.classList.remove('active'); this.input.use = false; }
  }
  private useIcon: string | null = null;

  /** Spectators have no inventory: its button shows where they could go (but not in a minigame). */
  setSpectator(on: boolean, menu = true): void {
    this.root.querySelector('.btn-inventory')!.classList.toggle('hidden', on && !menu);
  }

  private buttonDown(name: string, at: number): void {
    switch (name) {
      case 'jump': this.input.jump = true; this.input.press('jump', at); break;
      case 'use': this.input.use = true; this.input.press('use', at); break;
      case 'dive': this.input.descend = true; break;
      case 'pause': this.input.press('pause'); break;
      case 'inventory': this.input.press('inventory'); break;
      case 'chat': this.input.press('chat'); break;
    }
  }

  private buttonUp(name: string): void {
    if (name === 'jump') this.input.jump = false;
    if (name === 'use') this.input.use = false;
    if (name === 'dive') this.input.descend = false;
  }

  // --- D-pad -------------------------------------------------------------------

  /** The D-pad button under a point, or null (diagonals count only while shown). */
  private cellAt(x: number, y: number): Cell {
    const r = this.dpad.getBoundingClientRect();
    const col = Math.floor((x - r.left) / (r.width / 3)), row = Math.floor((y - r.top) / (r.height / 3));
    if (col < 0 || col > 2 || row < 0 || row > 2) return null;
    const c = GRID[row * 3 + col];
    if ((c === 'upLeft' || c === 'upRight') && !(this.padCell === 'up' || this.padCell === 'upLeft' || this.padCell === 'upRight')) return null;
    return c;
  }

  private padStart(e: TouchEvent): void {
    e.preventDefault();
    e.stopPropagation();
    if (!this.enabled || this.padId !== null) return;
    const t = e.changedTouches[0];
    this.padId = t.identifier;
    const c = this.cellAt(t.clientX, t.clientY);
    // A fresh press in the middle toggles sneaking (on the ground); set to Hold, it lasts as long as the thumb stays down, wherever it slides.
    if (c === 'centre' && !this.flying) this.toggleSneak();
    this.setCell(c, e.timeStamp || performance.now());
  }

  private padMove(e: TouchEvent): void {
    e.preventDefault();
    e.stopPropagation();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== this.padId) continue;
      const c = this.cellAt(t.clientX, t.clientY);
      // Sliding onto the middle does not toggle sneaking; it just stops walking.
      if (c !== this.padCell) this.setCell(c, e.timeStamp || performance.now());
    }
  }

  private padEnd(e: TouchEvent): void {
    e.preventDefault();
    e.stopPropagation();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== this.padId) continue;
      this.padId = null;
      if (this.sneakOn && !this.settings().toggleSneak) this.toggleSneak();
      this.setCell(null, e.timeStamp || performance.now());
    }
  }

  /** Move with the button under the thumb. */
  private setCell(c: Cell, at: number): void {
    const wasForward = this.padCell === 'up' || this.padCell === 'upLeft' || this.padCell === 'upRight';
    this.padCell = c;
    const forward = c === 'up' || c === 'upLeft' || c === 'upRight';
    this.input.forward = forward ? 1 : c === 'down' ? -1 : 0;
    this.input.strafe = c === 'left' || c === 'upLeft' ? 1 : c === 'right' || c === 'upRight' ? -1 : 0;
    if (!this.craft) this.input.descend = c === 'centre' && this.flying;
    if (forward && !wasForward) {
      // Double-tap forward and keep holding it: sprint (like double-tapping W).
      if (at - this.lastForward < SPRINT_DOUBLE_TAP_MS) this.sprinting = true;
      this.lastForward = at;
    }
    if (!forward) this.sprinting = false;
    this.input.sprint = this.sprinting;
    for (const [name, el] of this.cells) el.classList.toggle('active', name === c);
    this.sneakBtn.classList.toggle('active', this.sneakOn);
    for (const d of ['upLeft', 'upRight'] as const) this.cells.get(d)!.classList.toggle('dpad-off', !forward);
    this.dpad.classList.toggle('sprinting', this.sprinting);
  }

  // --- Look, tap and hold --------------------------------------------------------

  private zoneStart(e: TouchEvent): void {
    e.preventDefault();
    if (!this.enabled) return;
    for (const t of Array.from(e.changedTouches)) {
      if (this.lookId !== null) continue;
      this.lookId = t.identifier;
      this.lookLastX = this.lookStartX = t.clientX;
      this.lookLastY = this.lookStartY = t.clientY;
      this.lookMoved = 0;
      this.holding = false;
      const touch = ++this.touchCount;
      // On a slow device the timer can go off before the browser tells that the finger is long gone:
      // it tells before the next picture, so the hold begins there.
      this.holdTimer = window.setTimeout(() => {
        this.holdTimer = null;
        requestAnimationFrame(() => {
          if (touch !== this.touchCount || this.lookId === null || this.lookMoved >= TAP_SLOP * 2) return;
          this.holding = true;
          if (this.holdAction() === 'use') this.input.use = true;
          else this.input.attack = true;
        });
      }, HOLD_MS);
    }
  }

  private zoneMove(e: TouchEvent): void {
    e.preventDefault();
    if (!this.enabled) return;
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== this.lookId) continue;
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

  private zoneEnd(e: TouchEvent): void {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== this.lookId) continue;
      this.lookId = null;
      // Whatever has not become a hold is a tap: nothing in between is lost.
      const quick = !this.holding;
      this.holding = false;
      if (this.holdTimer !== null) { clearTimeout(this.holdTimer); this.holdTimer = null; }
      if (quick && this.lookMoved < TAP_SLOP && !this.input.attack) this.input.press('tap');
      this.input.attack = false;
      // The use button may still be held by the other thumb.
      if (!this.root.querySelector('.btn-use.active')) this.input.use = false;
    }
  }

  /** Sneak is a toggle on touch screens (classic pocket controls) unless the player wants to hold it, so the thumb stays free. */
  private toggleSneak(): void {
    this.sneakOn = !this.sneakOn;
    this.input.sneak = this.sneakOn;
    this.sneakBtn.classList.toggle('active', this.sneakOn);
  }

  reset(): void {
    this.lookId = this.padId = null;
    if (this.holdTimer !== null) clearTimeout(this.holdTimer);
    this.holdTimer = null;
    this.sprinting = false;
    this.lastForward = -Infinity;
    this.setCell(null, -Infinity);
    this.input.sprint = this.input.sprintOn;
    this.sneakOn = false;
    this.input.sneak = this.input.sneakOn; // (a key's doing, which lasts)
    for (const b of this.root.querySelectorAll('.active')) b.classList.remove('active');
  }

  dispose(): void {
    this.root.remove();
  }
}
