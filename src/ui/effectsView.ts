import { EFFECTS, clock, effectName } from '../mobs/effects';
import type { ActiveEffect } from '../game/activeEffects';
import { effectIcon } from './effectIcons';

/**
 * Status effects on screen (vanilla Gui.renderEffects and
 * EffectsInInventory): icons in the top right corner, the good ones in the
 * first row and the bad ones under them, fading in and out for the last ten
 * seconds; and beside the inventory their names, levels and time left.
 */

/** The time under an icon: 0:07, 1:30, 12:00. */
export const shortClock = (ticks: number): string => clock(ticks).replace(/^0(?=\d:)/, '');

/** How solid an icon is with `left` ticks to go. */
export function iconAlpha(left: number): number {
  if (left < 0 || left > 200) return 1;
  const p = 10 - Math.floor(left / 20);
  return Math.max(0, Math.min(0.5, left / 100)) + Math.cos(left * Math.PI / 5) * Math.max(0, Math.min(0.25, p / 40));
}

export class EffectsHud {
  readonly root = document.createElement('div');
  private key = '';
  private icons = new Map<string, { img: HTMLElement; time: HTMLElement; said: string }>();
  /** How long each still lasts, under its picture. */
  set timed(on: boolean) { this.root.classList.toggle('timed', on); }

  constructor() {
    this.root.className = 'effects-hud hidden';
    this.root.dataset.testid = 'effects-hud';
    this.root.innerHTML = '<div></div><div></div>';
  }

  /** The number of rows in use. */
  get rows(): number { return [...this.root.children].filter((r) => r.childElementCount).length; }

  update(effects: readonly ActiveEffect[]): void {
    const key = effects.map((e) => `${e.id}${e.amplifier}`).join();
    if (key !== this.key) {
      this.key = key;
      this.icons.clear();
      this.root.classList.toggle('hidden', !effects.length);
      const [good, bad] = this.root.children;
      good.replaceChildren(); bad.replaceChildren();
      for (const e of effects) {
        const el = document.createElement('div');
        el.className = 'effect-icon';
        el.dataset.effect = e.id;
        el.innerHTML = `<img alt="${effectName(e.id, e.amplifier)}" src="${effectIcon(e.id)}"><span></span>`;
        (EFFECTS[e.id].bad ? bad : good).prepend(el);
        this.icons.set(e.id, { img: el.firstElementChild as HTMLElement, time: el.lastElementChild as HTMLElement, said: '' });
      }
    }
    for (const e of effects) {
      const el = this.icons.get(e.id)!, o = String(Math.round(iconAlpha(e.duration) * 50) / 50), left = shortClock(e.duration);
      if (el.img.style.opacity !== o) el.img.style.opacity = o;
      if (el.said !== left) { el.time.textContent = el.said = left; el.time.classList.toggle('soon', e.duration >= 0 && e.duration <= 200); }
    }
  }
}

/** The list beside the inventory. */
export class EffectsList {
  readonly root = document.createElement('div');
  private key = '';

  constructor() {
    this.root.className = 'effects-list';
    this.root.dataset.testid = 'effects-list';
  }

  update(effects: readonly ActiveEffect[]): void {
    const box = this.root.parentElement?.querySelector('.inventory-panel')?.getBoundingClientRect();
    if (!box) return;
    const room = window.innerWidth - box.right, key = `${effects.map((e) => `${e.id}${e.amplifier}`).join()}|${box.right}|${box.top}|${room}`;
    if (key !== this.key || (effects.length && !this.root.childElementCount)) {
      this.key = key;
      this.root.style.left = `${box.right}px`; this.root.style.top = `${box.top}px`;
      // More than five close up to fit beside the panel (vanilla: 132 pixels for them all).
      const gap = effects.length > 5 ? 132 / (effects.length - 1) : 33;
      this.root.innerHTML = effects.map((e, i) => `<div class="effect-line" style="top:calc(${Math.round(i * gap)} * var(--px))" data-effect="${e.id}"><img alt="" src="${effectIcon(e.id)}"><b>${effectName(e.id, e.amplifier)}</b><i></i></div>`).join('');
      // Room for the names, or only for pictures and times?
      this.root.classList.remove('tight');
      const line = this.root.firstElementChild as HTMLElement | null, tight = !!line && room < line.offsetWidth * 1.04;
      this.root.classList.toggle('tight', tight);
      // Narrow ones stand in columns, as many as there is room for, before they close up.
      if (tight) {
        const unit = line!.offsetHeight / 32, cols = Math.max(1, Math.floor(room / (33 * unit))), high = Math.floor(box.height / (33 * unit)), rows = Math.max(high, Math.ceil(effects.length / cols));
        [...this.root.children].forEach((el, i) => {
          (el as HTMLElement).style.top = `calc(${Math.round((i % rows) * Math.min(33, (33 * (high - 1)) / Math.max(1, rows - 1)))} * var(--px))`;
          (el as HTMLElement).style.left = `calc(${Math.floor(i / rows) * 33} * var(--px))`;
        });
      }
    }
    effects.forEach((e, i) => {
      const t = this.root.children[i].lastElementChild!, s = clock(e.duration);
      if (t.textContent !== s) t.textContent = s;
    });
  }
}
