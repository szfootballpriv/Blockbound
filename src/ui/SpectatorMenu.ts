import { itemIcon } from './icons';

const PER_PAGE = 6;
interface Entry { label: string; html: string; does: (() => void) | null }

/**
 * The bar a number key opens for a spectator (vanilla SpectatorGui): who there
 * is to go to. One press marks a place, the next one takes it; the last place
 * closes the bar again.
 */
export class SpectatorMenu {
  private readonly root = document.createElement('div');
  private entries: (Entry | null)[] = [];
  private players: { id: string; name: string }[] | null = null;
  private page = 0;
  private at = -1;
  private since = 0;
  constructor(parent: HTMLElement, private readonly act: { ask: () => void; go: (id: string) => void; heading: () => string }) {
    this.root.className = 'spectator-menu hidden';
    this.root.dataset.testid = 'spectator-menu';
    parent.append(this.root);
  }
  get open(): boolean { return !this.root.classList.contains('hidden'); }

  show(): void { this.players = null; this.page = 0; this.at = -1; this.act.ask(); this.root.classList.remove('hidden'); this.draw(); }
  hide(): void { this.root.classList.add('hidden'); }
  receive(players: { id: string; name: string }[]): void { this.players = players; if (this.open) this.draw(); }

  /** A number key, or a tap on a place. */
  press(slot: number): void {
    if (!this.open) { this.show(); return; }
    this.since = performance.now();
    const e = this.entries[slot];
    if (!e) return;
    if (this.at !== slot) { this.at = slot; this.mark(); return; }
    e.does?.();
  }
  /** The wheel goes along the places. */
  scroll(by: number): void {
    if (!this.open || !by) return;
    let i = this.at < 0 ? (by > 0 ? -1 : 9) : this.at;
    for (let n = 0; n < 9; n++) { i = (i + Math.sign(by) + 9) % 9; if (this.entries[i]) break; }
    this.at = i; this.since = performance.now();
    this.mark();
  }
  take(): void { if (this.open && this.at >= 0) this.press(this.at); }
  /** (vanilla: gone five seconds after the last key.) */
  frame(): void { if (this.open && performance.now() - this.since > 5000) this.hide(); }

  private draw(): void {
    this.since = performance.now();
    const all = this.players ?? [], from = this.page * PER_PAGE;
    this.entries = Array<Entry | null>(9).fill(null);
    all.slice(from, from + PER_PAGE).forEach((p, i) => { this.entries[i] = { label: `Teleport to ${p.name}`, html: `<img src="${itemIcon('blockbound:player_head')}" alt=""><span class="who"></span>`, does: () => { this.act.go(p.id); this.hide(); } }; });
    if (this.page > 0) this.entries[6] = { label: 'Previous Page', html: '<b>&lt;</b>', does: () => this.turn(-1) };
    if (from + PER_PAGE < all.length) this.entries[7] = { label: 'Next Page', html: '<b>&gt;</b>', does: () => this.turn(1) };
    this.entries[8] = { label: 'Close Menu', html: '<b>&times;</b>', does: () => this.hide() };
    this.root.innerHTML = '<div class="tip mc-text"></div><div class="places"></div>';
    const row = this.root.querySelector('.places')!;
    this.entries.forEach((e, i) => {
      const b = document.createElement('button');
      b.className = 'slot'; b.type = 'button';
      if (e) { b.innerHTML = e.html; b.title = e.label; b.setAttribute('aria-label', e.label); } else b.disabled = true;
      const who = b.querySelector('.who');
      if (who) who.textContent = all[from + i].name.slice(0, 8);
      b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); this.at = i; this.mark(); this.press(i); });
      row.append(b);
    });
    this.mark();
  }
  private turn(by: number): void { this.page += by; this.at = -1; this.draw(); }
  private mark(): void {
    [...this.root.querySelectorAll('.slot')].forEach((el, i) => el.classList.toggle('selected', i === this.at));
    const e = this.at >= 0 ? this.entries[this.at] : null;
    this.root.querySelector('.tip')!.textContent = e ? `${e.label} (press again)` : !this.players ? this.act.heading() : this.players.length ? 'Teleport to Player: press a number' : 'Nobody else is here';
  }
}
