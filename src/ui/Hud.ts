import type { InventorySnapshot } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import { itemIcon } from './icons';

/** In-game heads-up display: crosshair, hotbar, item name, debug, toasts. */
export class Hud {
  readonly root: HTMLDivElement;
  private slots: HTMLDivElement[] = [];
  private itemName: HTMLDivElement;
  private modeLabel: HTMLDivElement;
  private debug: HTMLDivElement;
  private fps: HTMLDivElement;
  private toastEl: HTMLDivElement;
  private underwater: HTMLDivElement;
  private clickToPlay: HTMLDivElement;
  private nameTimer = 0;
  private toastTimer = 0;
  private lastSnap = '';

  constructor(parent: HTMLElement, private onSelect: (slot: number) => void) {
    this.root = document.createElement('div');
    this.root.className = 'hud hidden';
    this.root.innerHTML = `
      <div class="underwater hidden"></div>
      <div class="crosshair"></div>
      <div class="debug hidden"></div>
      <div class="fps hidden"></div>
      <div class="mode-label"></div>
      <div class="item-name" style="opacity:0"></div>
      <div class="hotbar" data-testid="hotbar"></div>
      <div class="toast" style="opacity:0"></div>
      <div class="click-to-play hidden mc-text">Click to play</div>`;
    parent.appendChild(this.root);
    const hotbar = this.root.querySelector<HTMLDivElement>('.hotbar')!;
    for (let i = 0; i < 9; i++) {
      const s = document.createElement('div');
      s.className = 'slot';
      s.dataset.slot = String(i);
      const select = (e: Event) => { e.preventDefault(); e.stopPropagation(); this.onSelect(i); };
      s.addEventListener('mousedown', select);
      s.addEventListener('touchstart', select, { passive: false });
      hotbar.appendChild(s);
      this.slots.push(s);
    }
    this.itemName = this.root.querySelector('.item-name')!;
    this.modeLabel = this.root.querySelector('.mode-label')!;
    this.debug = this.root.querySelector('.debug')!;
    this.fps = this.root.querySelector('.fps')!;
    this.toastEl = this.root.querySelector('.toast')!;
    this.underwater = this.root.querySelector('.underwater')!;
    this.clickToPlay = this.root.querySelector('.click-to-play')!;
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
  }

  setModeLabel(text: string): void {
    this.modeLabel.textContent = text;
  }

  setInventory(snap: InventorySnapshot, showName: boolean): void {
    const sig = JSON.stringify([snap.slots.slice(0, 9), snap.selected]);
    if (sig === this.lastSnap) return;
    const prevSelected = this.lastSnap ? JSON.parse(this.lastSnap)[1] : -1;
    this.lastSnap = sig;
    for (let i = 0; i < 9; i++) {
      const s = snap.slots[i];
      const el = this.slots[i];
      el.classList.toggle('selected', i === snap.selected);
      el.innerHTML = s ? `<img src="${itemIcon(s.item)}" alt=""><span class="count">${s.count > 1 ? s.count : ''}</span>` : '';
      el.title = s ? getItem(s.item)?.displayName ?? s.item : '';
    }
    if (showName && prevSelected !== snap.selected) {
      const s = snap.slots[snap.selected];
      this.showName(s ? getItem(s.item)?.displayName ?? s.item : '');
    }
  }

  showName(name: string): void {
    this.itemName.textContent = name;
    this.itemName.style.opacity = name ? '1' : '0';
    clearTimeout(this.nameTimer);
    this.nameTimer = window.setTimeout(() => { this.itemName.style.opacity = '0'; }, 1800);
  }

  toast(msg: string, ms = 1500): void {
    this.toastEl.textContent = msg;
    this.toastEl.style.opacity = '1';
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toastEl.style.opacity = '0'; }, ms);
  }

  setDebug(lines: string[] | null): void {
    this.debug.classList.toggle('hidden', !lines);
    if (lines) this.debug.innerHTML = lines.map((l) => `<span>${l}</span>`).join('\n');
  }

  setFps(text: string | null): void {
    this.fps.classList.toggle('hidden', text === null);
    if (text !== null) this.fps.textContent = text;
  }

  setUnderwater(v: boolean): void {
    this.underwater.classList.toggle('hidden', !v);
  }

  setClickToPlay(v: boolean): void {
    this.clickToPlay.classList.toggle('hidden', !v);
  }

  invalidate(): void {
    this.lastSnap = '';
  }
}
