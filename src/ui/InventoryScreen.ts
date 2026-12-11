import type { InventorySnapshot, ItemStack } from '../inventory/Inventory';
import { HOTBAR_SIZE, INVENTORY_SIZE } from '../inventory/Inventory';
import { creativeItems, getItem } from '../inventory/items';
import type { GameMode } from '../game/protocol';
import { itemIcon } from './icons';

export interface InventoryActions {
  click(slot: number, button: 0 | 1, shift: boolean): void;
  creativeTake(item: string, button: 0 | 1, shift: boolean): void;
  creativeTrash(): void;
  close(): void;
}

function slotHtml(s: ItemStack | null): string {
  return s ? `<img src="${itemIcon(s.item)}" alt=""><span class="count">${s.count > 1 ? s.count : ''}</span>` : '';
}

/**
 * Inventory screen. Survival shows the 27 main slots and the hotbar with
 * vanilla click semantics; creative shows a searchable palette of every block
 * plus the hotbar. All clicks are sent to the server, which replies with an
 * updated snapshot.
 */
export class InventoryScreen {
  readonly root: HTMLDivElement;
  private cursorEl: HTMLDivElement;
  private tooltip: HTMLDivElement;
  private snap: InventorySnapshot | null = null;
  private mode: GameMode = 'survival';
  private search = '';
  private mouseX = 0;
  private mouseY = 0;

  constructor(parent: HTMLElement, private actions: InventoryActions) {
    this.root = document.createElement('div');
    this.root.className = 'screen dim hidden';
    this.root.dataset.testid = 'inventory-screen';
    parent.appendChild(this.root);
    this.cursorEl = document.createElement('div');
    this.cursorEl.className = 'cursor-stack hidden';
    parent.appendChild(this.cursorEl);
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'tooltip hidden';
    parent.appendChild(this.tooltip);
    const track = (x: number, y: number) => {
      this.mouseX = x; this.mouseY = y;
      this.cursorEl.style.left = `${x}px`;
      this.cursorEl.style.top = `${y}px`;
      this.tooltip.style.left = `${x + 14}px`;
      this.tooltip.style.top = `${y - 20}px`;
    };
    this.root.addEventListener('pointermove', (e) => track(e.clientX, e.clientY));
    this.root.addEventListener('pointerdown', (e) => track(e.clientX, e.clientY));
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.root.addEventListener('mousedown', (e) => {
      // Click on the dim background (outside the panel) closes nothing; ignore.
      if (e.target === this.root) e.preventDefault();
    });
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  open(mode: GameMode, snap: InventorySnapshot): void {
    this.mode = mode;
    this.snap = snap;
    this.search = '';
    this.root.classList.remove('hidden');
    this.render();
  }

  close(): void {
    this.root.classList.add('hidden');
    this.cursorEl.classList.add('hidden');
    this.tooltip.classList.add('hidden');
  }

  update(snap: InventorySnapshot): void {
    this.snap = snap;
    if (this.isOpen) this.renderSlots();
  }

  private render(): void {
    const creative = this.mode === 'creative';
    this.root.innerHTML = `
      <div class="inventory-panel">
        ${creative ? `
          <div class="title">Creative Inventory</div>
          <input class="inv-search" type="text" placeholder="Search..." aria-label="Search items">
          <div class="grid palette" data-palette></div>
          <div class="title" style="margin-top:calc(5*var(--px))">Hotbar</div>
          <div class="grid" data-hotbar></div>
          <div class="grid" style="margin-top:calc(3*var(--px))"><div class="inv-slot trash" data-trash title="Destroy Item"></div></div>
        ` : `
          <div class="title">Inventory</div>
          <div class="grid" data-main></div>
          <div class="grid" data-hotbar></div>
        `}
        <div class="inv-hint">${creative ? 'Click an item to pick it up, click a hotbar slot to place it. Shift-click sends it to the hotbar.' : 'Left-click: take/place stack. Right-click: split/place one. Shift-click: move.'}</div>
        <button class="btn inv-close" data-close>Done</button>
      </div>`;
    this.root.querySelector('[data-close]')!.addEventListener('click', () => this.actions.close());
    const search = this.root.querySelector<HTMLInputElement>('.inv-search');
    if (search) {
      search.addEventListener('input', () => { this.search = search.value.toLowerCase(); this.renderPalette(); });
      search.addEventListener('keydown', (e) => {
        e.stopPropagation(); // typing "e" must not close the screen
        if (e.key === 'Escape') { search.blur(); this.actions.close(); }
      });
    }
    const trash = this.root.querySelector('[data-trash]');
    trash?.addEventListener('mousedown', (e) => { e.preventDefault(); this.actions.creativeTrash(); });
    if (creative) this.renderPalette();
    this.renderSlots();
  }

  private bindSlot(el: HTMLElement, onClick: (button: 0 | 1, shift: boolean) => void, name: () => string): void {
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (e.button === 0 || e.button === 2) onClick(e.button === 2 ? 1 : 0, e.shiftKey);
    });
    el.addEventListener('touchend', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      if (t) { this.mouseX = t.clientX; this.mouseY = t.clientY; this.cursorEl.style.left = `${t.clientX}px`; this.cursorEl.style.top = `${t.clientY}px`; }
      onClick(0, false);
    }, { passive: false });
    el.addEventListener('mouseenter', () => {
      const n = name();
      this.tooltip.textContent = n;
      this.tooltip.classList.toggle('hidden', !n);
    });
    el.addEventListener('mouseleave', () => this.tooltip.classList.add('hidden'));
  }

  private renderPalette(): void {
    const pal = this.root.querySelector<HTMLDivElement>('[data-palette]');
    if (!pal) return;
    pal.innerHTML = '';
    const items = creativeItems().filter((i) => !this.search || i.displayName.toLowerCase().includes(this.search));
    for (const item of items) {
      const el = document.createElement('div');
      el.className = 'inv-slot';
      el.dataset.item = item.id;
      el.innerHTML = `<img src="${itemIcon(item.id)}" alt="">`;
      this.bindSlot(el, (b, shift) => this.actions.creativeTake(item.id, b, shift), () => item.displayName);
      pal.appendChild(el);
    }
  }

  private renderSlots(): void {
    const snap = this.snap;
    if (!snap) return;
    const fill = (container: HTMLElement | null, from: number, to: number) => {
      if (!container) return;
      if (container.children.length !== to - from) {
        container.innerHTML = '';
        for (let i = from; i < to; i++) {
          const el = document.createElement('div');
          el.className = 'inv-slot';
          el.dataset.slot = String(i);
          this.bindSlot(el, (b, shift) => this.actions.click(i, b, shift), () => {
            const s = this.snap?.slots[i];
            return s ? getItem(s.item)?.displayName ?? s.item : '';
          });
          container.appendChild(el);
        }
      }
      for (let i = from; i < to; i++) (container.children[i - from] as HTMLElement).innerHTML = slotHtml(snap.slots[i]);
    };
    fill(this.root.querySelector('[data-main]'), HOTBAR_SIZE, INVENTORY_SIZE);
    fill(this.root.querySelector('[data-hotbar]'), 0, HOTBAR_SIZE);
    if (snap.cursor) {
      this.cursorEl.innerHTML = slotHtml(snap.cursor);
      this.cursorEl.style.left = `${this.mouseX}px`;
      this.cursorEl.style.top = `${this.mouseY}px`;
      this.cursorEl.classList.remove('hidden');
    } else this.cursorEl.classList.add('hidden');
  }
}
