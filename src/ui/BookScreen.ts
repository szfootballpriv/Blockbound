import { MAX_PAGES, PAGE_LETTERS, TITLE_BOX, cleanPage, cleanTitle, pageText, type Page } from '../inventory/books';
import { esc } from './Menus';
import { richHtml } from './richText';

/** What the screen asks of the game. */
export interface BookHost {
  write(slot: number, at: number, pages: string[], total: number): void;
  sign(slot: number, title: string): void;
  lectern(what: 'page' | 'take' | 'close', page?: number): void;
  /** A command somebody clicked in a book. */
  run(text: string): void;
  turned(): void;
  closed(): void;
  me(): string;
}
type Showing =
  | { kind: 'write' | 'sign'; slot: number; pages: string[]; was: readonly string[] }
  | { kind: 'read'; pages: readonly Page[]; desk: boolean; take: boolean };

/** The book as it is drawn, in its own pixels; twice as large on the page, and then as large as there is room for. */
const WIDE = 146, HIGH = 180, TWICE = 2;
/** So much goes into one message: pages, and letters (of up to six bytes). */
const SEND_PAGES = 16, SEND_LETTERS = 8000;

/**
 * Books (vanilla BookViewScreen, BookEditScreen, BookSignScreen and
 * LecternScreen): reading one, writing in one, giving it a title, and turning
 * the pages of one that lies on a lectern together with whoever else is there.
 */
export class BookScreen {
  readonly root: HTMLDivElement;
  private now: Showing | null = null;
  private page = 0;
  /** What stood on the page before the last letter: what does not fit any more is not written. */
  private stood = { text: '', from: 0, to: 0 };

  constructor(parent: HTMLElement, private host: BookHost) {
    this.root = document.createElement('div');
    this.root.className = 'screen dim book-view hidden';
    this.root.dataset.screen = 'book';
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => this.clicked(e.target as HTMLElement));
    addEventListener('resize', () => this.fit());
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (this.now?.kind !== 'read') return;
      const by = e.key === 'PageDown' || e.key === 'ArrowRight' ? 1 : e.key === 'PageUp' || e.key === 'ArrowLeft' ? -1 : 0;
      if (by) { e.preventDefault(); e.stopPropagation(); this.leaf(by); }
    }, true);
  }

  get open(): boolean { return this.now !== null; }
  /** Does it lie on a lectern? */
  get desk(): boolean { return this.now?.kind === 'read' && this.now.desk; }

  write(slot: number, pages: readonly string[]): void {
    this.now = { kind: 'write', slot, pages: pages.length ? [...pages] : [''], was: [...pages] };
    this.page = 0;
    this.draw();
  }
  read(pages: readonly Page[], desk?: { page: number; take: boolean }): void {
    this.now = { kind: 'read', pages, desk: !!desk, take: !!desk?.take };
    this.page = desk ? Math.max(0, Math.min(pages.length - 1, desk.page)) : 0;
    this.draw();
  }
  /** Somebody turned the page on the lectern. */
  turnTo(page: number): void {
    if (this.now?.kind !== 'read' || page === this.page) return;
    this.page = page;
    this.draw();
  }

  // --- What is seen ---------------------------------------------------------------------------------------

  private draw(): void {
    const n = this.now;
    if (!n) return;
    const count = Math.max(1, n.pages.length), at = this.page, button = (does: string, text: string, off = false) => `<button class="btn" data-does="${does}" data-testid="book-${does}"${off ? ' disabled' : ''}>${text}</button>`;
    const arrow = (by: 'back' | 'on', shown: boolean) => (shown ? `<button class="book-leaf ${by}" data-does="${by}" data-testid="book-${by}" aria-label="${by === 'on' ? 'Next page' : 'Previous page'}"><i style="background-image:url(${art().leaf})"></i></button>` : '');
    const inside = n.kind === 'sign'
      ? `<div class="book-title"><p>Enter Book Title:</p><input type="text" maxlength="${TITLE_BOX}" spellcheck="false" autocomplete="off" enterkeyhint="done" aria-label="Title" data-testid="book-title">
        <p class="by">by ${esc(this.host.me())}</p><p class="note">Note! When you sign the book, it will no longer be editable.</p></div>`
      : `<div class="book-count" data-testid="book-count">Page ${at + 1} of ${count}</div>
        ${n.kind === 'write' ? `<textarea class="book-text" maxlength="${PAGE_LETTERS}" spellcheck="false" autocomplete="off" autocapitalize="sentences" aria-label="Page ${at + 1}" data-testid="book-text"></textarea>`
          : `<div class="book-text" data-testid="book-text">${n.pages.length ? richHtml(pageText(n.pages[at] ?? '')) : ''}</div>`}
        ${arrow('back', at > 0)}${arrow('on', n.kind === 'write' ? at < MAX_PAGES - 1 : at < count - 1)}`;
    this.root.innerHTML = `<div class="book-room"><div class="book" style="background-image:url(${art().book})">${inside}</div></div>
      <div class="btn-row">${n.kind === 'write' ? button('sign', 'Sign') + button('done', 'Done') : n.kind === 'sign' ? button('seal', 'Sign and Close', true) + button('cancel', 'Cancel') : button('done', 'Done') + (n.kind === 'read' && n.take ? button('take', 'Take Book') : '')}</div>`;
    this.root.classList.remove('hidden');
    this.fit();
    if (n.kind === 'write') this.pen(n.pages);
    if (n.kind === 'sign') this.title();
  }

  /** As large as the letters of other screens, and no larger than the window. */
  private fit(): void {
    const room = this.root.querySelector<HTMLElement>('.book-room'), book = room?.firstElementChild as HTMLElement | null, row = this.root.querySelector<HTMLElement>('.btn-row');
    if (!room || !book) return;
    const px = parseFloat(getComputedStyle(this.root).getPropertyValue('--ui-scale')) || 2, high = innerHeight - (row?.offsetHeight ?? 40) - 6 * px;
    const f = Math.max(0.35, Math.min(Math.max(1, px / TWICE), innerWidth * 0.97 / (WIDE * TWICE), high / (HIGH * TWICE)));
    book.style.transform = `scale(${f})`;
    room.style.width = `${WIDE * TWICE * f}px`;
    room.style.height = `${HIGH * TWICE * f}px`;
  }

  // --- Writing --------------------------------------------------------------------------------------------

  private pen(pages: string[]): void {
    const el = this.root.querySelector('textarea')!, keep = () => { this.stood = { text: el.value, from: el.selectionStart, to: el.selectionEnd }; };
    el.value = pages[this.page] ?? '';
    const full = () => el.scrollHeight > el.clientHeight + 1;
    el.addEventListener('beforeinput', keep);
    el.addEventListener('input', () => {
      const clean = cleanPage(el.value);
      if (clean !== el.value) { const c = Math.min(el.selectionStart, clean.length); el.value = clean; el.setSelectionRange(c, c); }
      if (full()) {
        const { text, from, to } = this.stood, added = el.value.length - (text.length - (to - from));
        // Of something long that is put in, as much as there is room for.
        if (added > 1) {
          const put = el.value.slice(from, from + added), head = text.slice(0, from), tail = text.slice(to);
          let lo = 0, hi = put.length;
          while (lo < hi) { const mid = (lo + hi + 1) >> 1; el.value = head + put.slice(0, mid) + tail; if (full()) hi = mid - 1; else lo = mid; }
          el.value = head + put.slice(0, lo) + tail;
          el.setSelectionRange(from + lo, from + lo);
        } else { el.value = text; el.setSelectionRange(from, to); }
      }
      pages[this.page] = el.value;
    });
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.finish(); }
      if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); this.leaf(e.key === 'PageDown' ? 1 : -1); }
    });
    el.addEventListener('keyup', (e) => e.stopPropagation());
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }
  private title(): void {
    const el = this.root.querySelector('input')!, seal = this.root.querySelector<HTMLButtonElement>('[data-does=seal]')!;
    el.addEventListener('input', () => { seal.disabled = !cleanTitle(el.value); });
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); this.seal(); }
      if (e.key === 'Escape') { e.preventDefault(); this.finish(); }
    });
    el.addEventListener('keyup', (e) => e.stopPropagation());
    el.focus({ preventScroll: true });
  }

  /** Send the pages that are not what they were. */
  private save(n: Extract<Showing, { slot: number }>): void {
    const { slot, was } = n, pages = [...n.pages];
    while (pages.length && pages[pages.length - 1] === '') pages.pop();
    const total = pages.length;
    let told = false;
    for (let i = 0; i < total; ) {
      if (pages[i] === was[i]) { i++; continue; }
      const at = i, some: string[] = [];
      for (let letters = 0; i < total && pages[i] !== was[i] && some.length < SEND_PAGES && (!some.length || letters + pages[i].length <= SEND_LETTERS); i++) { some.push(pages[i]); letters += pages[i].length; }
      this.host.write(slot, at, some, total);
      told = true;
    }
    if (!told && total < was.length) this.host.write(slot, 0, [], total);
    n.was = pages;
  }
  private seal(): void {
    const n = this.now, title = cleanTitle(this.root.querySelector('input')?.value);
    if (n?.kind !== 'sign' || !title) return;
    this.save(n);
    this.host.sign(n.slot, title);
    this.shut();
  }

  // --- Turning and closing --------------------------------------------------------------------------------

  private leaf(by: number): void {
    const n = this.now, to = this.page + by;
    if (!n || n.kind === 'sign' || to < 0 || to >= (n.kind === 'write' ? MAX_PAGES : Math.max(1, n.pages.length))) return;
    if (n.kind === 'write') while (n.pages.length <= to) n.pages.push('');
    this.host.turned();
    // (On a lectern it turns when the server says so, for everybody.)
    if (n.kind === 'read' && n.desk) { this.host.lectern('page', to); return; }
    this.page = to;
    this.draw();
  }
  private clicked(el: HTMLElement): void {
    const n = this.now, does = el.closest<HTMLElement>('[data-does]')?.dataset.does;
    if (!n) return;
    if (does === 'back' || does === 'on') this.leaf(does === 'on' ? 1 : -1);
    else if (does === 'done') this.finish();
    else if (does === 'take') { this.host.lectern('take'); this.shut(); }
    else if (does === 'sign' && n.kind === 'write') { this.now = { ...n, kind: 'sign' }; this.draw(); }
    else if (does === 'cancel' && n.kind === 'sign') { this.now = { ...n, kind: 'write' }; this.draw(); }
    else if (does === 'seal') this.seal();
    else if (n.kind === 'read') {
      const page = el.closest<HTMLElement>('[data-page]')?.dataset.page, run = el.closest<HTMLElement>('[data-run]')?.dataset.run;
      if (page !== undefined) { const to = Number(page) - 1; if (to !== this.page && to >= 0 && to < n.pages.length) this.leaf(to - this.page); } else if (run !== undefined) { this.finish(); this.host.run(run); }
    }
  }
  /** Close it; what was written is kept. */
  finish(): void {
    const n = this.now;
    if (!n) return;
    if (n.kind !== 'read') this.save(n); else if (n.desk) this.host.lectern('close');
    this.shut();
  }
  private shut(): void { this.hide(); this.host.closed(); }
  hide(): void {
    this.now = null;
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
  }
}

// --- How it looks ---------------------------------------------------------------------------------------------

let drawn: { book: string; leaf: string } | null = null;
function picture(w: number, h: number, at: (x: number, y: number) => [number, number, number, number?] | null): string {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!, d = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = at(x, y); if (p) d.data.set([p[0], p[1], p[2], p[3] ?? 255], (y * w + x) * 4); }
  g.putImageData(d, 0, 0);
  return c.toDataURL();
}
const noise = (x: number, y: number, seed: number): number => { let h = Math.imul(x * 374761393 + y * 668265263 + seed * 1274126177, 1103515245); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** A leaf of paper over the edges of those below it, in a leather cover with its spine on the left; and the corner one turns it by. */
function art(): { book: string; leaf: string } {
  return drawn ??= {
    book: picture(WIDE, HIGH, (x, y) => {
      const right = WIDE - 1 - x, low = HIGH - 1 - y, edge = Math.min(x, y, right, low), corner = Math.min(x, right) + Math.min(y, low);
      if (corner < 2) return null;
      const g = noise(x, y, 1) - 0.5;
      if (edge < 5 || x < 9) {
        // Leather: dark along its rim, a groove beside the spine, a seam all round.
        const seam = (edge === 2 && x > 8 && (x + y) % 5 < 3) || (x === 4 && y % 5 < 3 && edge > 1), k = edge === 0 ? 0.55 : x === 8 ? 0.62 : y === 1 || x === 1 ? 1.18 : seam ? 1.45 : 1;
        return [(104 + g * 16) * k, (62 + g * 12) * k, (32 + g * 8) * k];
      }
      // The edges of the leaves below, on three sides.
      const under = Math.min(right - 5, low - 5);
      if (under < 3) return under === 0 ? [150, 130, 96] : under === 1 ? [226, 212, 178] : [172, 152, 114];
      const px = x - 9, shade = (px < 7 ? 0.8 + px * 0.0285 : 1) * (y === 5 ? 0.9 : 1), blot = noise(x >> 3, y >> 3, 3) > 0.8 ? -3 : 0;
      return [(246 + g * 7 + blot) * shade, (236 + g * 7 + blot) * shade, (211 + g * 8 + blot * 2) * shade];
    }),
    leaf: picture(20, 12, (x, y) => {
      // A broad arrow with a dark rim.
      const inside = (i: number, j: number) => { const mid = Math.abs(j - 5.5); return i >= 1 && ((i <= 11 && mid < 2.5) || (i > 11 && i <= 18 && mid < (18.6 - i) * 0.78)); };
      if (!inside(x, y)) return null;
      const rim = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      return rim ? [92, 62, 34] : y < 5 ? [214, 178, 122] : [188, 148, 94];
    }),
  };
}
