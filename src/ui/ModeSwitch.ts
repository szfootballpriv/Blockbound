import type { GameMode } from '../game/protocol';
import { itemIcon } from './icons';

const MODES: [GameMode, string, string][] = [['creative', 'Creative Mode', 'blockbound:grass_block'], ['survival', 'Survival Mode', 'blockbound:iron_sword'], ['adventure', 'Adventure Mode', 'blockbound:map'], ['spectator', 'Spectator Mode', 'blockbound:ender_eye']];

/**
 * F3 held and F4: four pictures, the next one with each press, and letting go
 * of F3 takes it (vanilla GameModeSwitcherScreen).
 */
export class ModeSwitch {
  private readonly root = document.createElement('div');
  private at = -1;
  private was: GameMode | null = null;
  constructor(parent: HTMLElement, private readonly pick: (mode: GameMode) => void) { this.root.className = 'mode-switch hidden'; parent.append(this.root); }
  get open(): boolean { return this.at >= 0; }

  /** `mode`: the one there is. The first press offers the one before it (vanilla getDefaultSelected). */
  next(mode: GameMode): void {
    if (this.at < 0) {
      const first = this.was && this.was !== mode ? this.was : mode === 'creative' ? 'survival' : 'creative';
      this.at = MODES.findIndex((m) => m[0] === first);
      this.root.innerHTML = `<div class="mode-row">${MODES.map(([, , item]) => `<div class="slot"><img src="${itemIcon(item)}" alt=""></div>`).join('')}</div><div class="mode-name"></div><div class="mode-hint">[ F4 ] Next</div>`;
      this.was = mode;
    } else this.at = (this.at + 1) % MODES.length;
    this.root.classList.remove('hidden');
    [...this.root.querySelectorAll('.slot')].forEach((e, i) => e.classList.toggle('selected', i === this.at));
    this.root.querySelector('.mode-name')!.textContent = MODES[this.at][1];
  }
  take(mode: GameMode): void {
    if (this.at < 0) return;
    const m = MODES[this.at][0];
    this.at = -1;
    this.root.classList.add('hidden');
    if (m !== mode) this.pick(m);
  }
}
