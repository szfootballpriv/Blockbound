/**
 * What is behind the menus outside a world: views out of the game that glide slowly by, one
 * fading into the next. They are pictures taken in the game itself, so the menus
 * cost a slow computer or a phone no more than moving one picture, and no world has to be made for them.
 */
const files = import.meta.glob<string>('./scenes/*.webp', { eager: true, query: '?url', import: 'default' });
/** Every view there is, by name. */
export const SCENES: readonly { name: string; url: string }[] = Object.keys(files).sort().map((k) => ({ name: k.replace(/^.*\/|\.webp$/g, ''), url: files[k] }));

/** How long a view stays, and how long the next one takes to come up over it (also in styles.css: .backdrop .scene). */
export const STAY = 16_000, FADE = 1800;

/** All views in an order of chance, `last` not first. */
export function shuffled(n: number, last: number, random: () => number = Math.random): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; }
  if (n > 1 && a[0] === last) a.push(a.shift()!);
  return a;
}

export class Backdrop {
  readonly root = document.createElement('div');
  private order: number[] = [];
  private now = -1;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Goes up with every change, so that a picture that arrives late is not put over a newer one. */
  private turn = 0;

  constructor(parent: HTMLElement, private ground: () => string) {
    this.root.className = 'backdrop hidden';
    this.root.dataset.testid = 'backdrop';
    parent.appendChild(this.root);
  }

  get visible(): boolean { return !this.root.classList.contains('hidden'); }

  /** `deep`: darker, for screens with much to read. */
  show(deep: boolean): void {
    this.root.classList.toggle('deep', deep);
    if (this.visible) return;
    // Until the first view is there (and where none can be had) it is a wall of dirt.
    if (!this.root.style.backgroundImage) this.root.style.backgroundImage = `url(${this.ground()})`;
    this.root.classList.remove('hidden');
    if (this.root.firstElementChild) this.wait(); else void this.next();
  }

  hide(): void {
    if (!this.visible) return;
    this.root.classList.add('hidden');
    clearTimeout(this.timer); this.turn++;
    for (const e of [...this.root.children].slice(0, -1)) e.remove();
  }

  private wait(): void { clearTimeout(this.timer); this.timer = setTimeout(() => void this.next(), STAY); }

  private async next(): Promise<void> {
    if (!SCENES.length) return;
    if (!this.order.length) this.order = shuffled(SCENES.length, this.now);
    const turn = ++this.turn, i = this.order.shift()!, img = new Image();
    img.className = `scene${Math.random() < 0.5 ? ' back' : ''}`; img.alt = ''; img.draggable = false; img.dataset.scene = SCENES[i].name; img.src = SCENES[i].url;
    // Unpacked before it is put up, or the menu would stutter.
    try { await img.decode(); } catch { if (turn === this.turn) this.wait(); return; }
    if (turn !== this.turn) return;
    this.now = i; this.root.append(img); this.wait();
    setTimeout(() => { while (this.root.firstElementChild && this.root.firstElementChild !== img && img.isConnected) this.root.firstElementChild.remove(); }, FADE + 200);
  }
}
