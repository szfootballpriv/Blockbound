import { cleanRich, plain, type Rich } from '../commands/rich';
import type { ItemStack } from './Inventory';

/**
 * Books one writes in, and those that were signed (vanilla WritableBookContent,
 * WrittenBookContent). What is in one never changes in place: whoever writes
 * in it has another book in the hand. Books that say the same are the same
 * book, known by a name made of what they say, so that stacks can be compared
 * (and told to clients) without going through all their pages.
 */
export const MAX_PAGES = 100;
/** Letters on a page, in a title as one writes it, and in a title at all. */
export const PAGE_LETTERS = 1024, TITLE_BOX = 15, TITLE_LETTERS = 32;
/** Lines on a page, and how wide they are in pixels (vanilla BookViewScreen). */
export const PAGE_LINES = 14, PAGE_WIDTH = 114;
/** How far from the one that was signed a book is (vanilla book.generation.*), and which can still be copied. */
export const COPIES = ['Original', 'Copy of original', 'Copy of a copy', 'Tattered'] as const;
export const LAST_COPIED = 1;

/** A page: as it was written, or with colours and things to click when a command made it. */
export type Page = string | Rich;
export const pageText = (p: Page): Rich => (typeof p === 'string' ? [{ s: p }] : p);
/** A page as it may be written: no control characters but the end of a line, no formatting codes. */
export const cleanPage = (s: unknown): string => (typeof s === 'string' ? s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u00a7]/g, '').slice(0, PAGE_LETTERS) : '');
export const cleanTitle = (s: unknown): string => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u00a7]/g, '').slice(0, TITLE_LETTERS).trim() : '');

/** What a signed book says of itself. */
export interface Signed { title: string; author: string; /** 0 for the one that was signed, up to 3 (see COPIES). */ copy: number }
/** A book without its pages, for clients: they get those when they open it. */
export interface Cover { id: string; n: number; signed?: Signed }

/** 106 bits out of a text (two runs of cyrb53). */
function nameFor(text: string): string {
  const run = (seed: number): string => {
    let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };
  return `${run(1)}-${run(2)}`;
}

/** All books there are in this process, by name: for as long as somebody has them. */
const known = new Map<string, WeakRef<Book>>();
let sweepAt = 256;
/** Only the covers are written down (see `asCovers`). */
let covers = false;

export class Book {
  /** `pages` is null for one of which only the cover is known. */
  private constructor(readonly id: string, readonly n: number, readonly pages: readonly Page[] | null, readonly signed?: Signed) {}

  static of(pages: readonly Page[], signed?: Signed): Book {
    const id = nameFor(JSON.stringify([pages, signed ? [signed.title, signed.author, signed.copy] : 0])), had = known.get(id)?.deref();
    if (had) return had;
    const book = new Book(id, pages.length, pages, signed);
    known.set(id, new WeakRef(book));
    if (known.size > sweepAt) {
      for (const [k, r] of known) if (!r.deref()) known.delete(k);
      sweepAt = Math.max(256, known.size * 2);
    }
    return book;
  }

  /** A book out of a save, a command or the network, put right; null for what is none. One of which only the cover came is looked up. */
  static read(v: unknown, signs: boolean): Book | null {
    if (v instanceof Book) return !!v.signed === signs ? v : null;
    if (!v || typeof v !== 'object') return null;
    const o = v as { id?: unknown; n?: unknown; pages?: unknown; signed?: Partial<Signed> }, s = o.signed;
    const signed: Signed | undefined = signs ? { title: cleanTitle(s?.title), author: cleanTitle(s?.author), copy: Number.isInteger(s?.copy) ? Math.max(0, Math.min(3, s!.copy!)) : 0 } : undefined;
    if (Array.isArray(o.pages)) return Book.of(o.pages.slice(0, MAX_PAGES).map((p) => (Array.isArray(p) && signs ? cleanRich(p) : cleanPage(typeof p === 'string' ? p : ''))), signed);
    if (typeof o.id !== 'string' || !/^[0-9a-z]{1,12}-[0-9a-z]{1,12}$/.test(o.id)) return null;
    const had = known.get(o.id)?.deref();
    if (had) return !!had.signed === signs ? had : null;
    return new Book(o.id, Number.isInteger(o.n) ? Math.max(0, Math.min(MAX_PAGES, o.n as number)) : 0, null, signed);
  }

  /** In saves with all its pages; on the wire only its cover. */
  toJSON(): Cover | { pages: readonly Page[]; signed?: Signed } {
    return covers || !this.pages ? { id: this.id, n: this.n, ...(this.signed ? { signed: this.signed } : {}) } : { pages: this.pages, ...(this.signed ? { signed: this.signed } : {}) };
  }
}

/** Write something down for clients: of books only the covers. */
export function asCovers<T>(write: () => T): T {
  const was = covers;
  covers = true;
  try { return write(); } finally { covers = was; }
}

const NOTHING: readonly Page[] = [];
export const pagesOf = (s: ItemStack | null | undefined): readonly Page[] => s?.book?.pages ?? NOTHING;
export const WRITABLE = 'blockbound:writable_book', WRITTEN = 'blockbound:written_book';
/** The book on or in a stack, put right (see Inventory.sanitize). */
export const cleanBook = (item: string, v: unknown): Book | undefined => (item === WRITABLE ? Book.read(v, false) : item === WRITTEN ? Book.read(v, true) : null) ?? undefined;

/** Some pages written anew, from the `at`th on, in a book that has `total` of them now. Empty ones at the end are torn out (vanilla eraseEmptyTrailingPages). */
export function rewrite(s: ItemStack, at: number, pages: readonly string[], total: number): ItemStack {
  const all = pagesOf(s).slice(0, total).map((p) => plain(p));
  while (all.length < Math.min(total, at + pages.length)) all.push('');
  pages.forEach((p, i) => { if (at + i < all.length) all[at + i] = cleanPage(p); });
  while (all.length && all[all.length - 1] === '') all.pop();
  const { book: _, ...rest } = s;
  return all.length ? { ...rest, book: Book.of(all) } : rest;
}
/** Signed, it is written in no more. */
export function sign(s: ItemStack, title: string, author: string): ItemStack {
  const { book: _, ...rest } = s;
  return { ...rest, item: WRITTEN, count: 1, book: Book.of(pagesOf(s), { title, author, copy: 0 }) };
}

/** Copying (vanilla BookCloningRecipe): one signed book and up to eight to write in. The one that is copied stays. */
export function copyResult(grid: readonly (ItemStack | null)[]): ItemStack | null {
  let from: ItemStack | null = null, n = 0;
  for (const s of grid) {
    if (!s) continue;
    if (s.item === WRITABLE) n++;
    else if (s.item === WRITTEN && !from) from = s;
    else return null;
  }
  const b = from?.book;
  if (!from || !n || !b?.signed || b.signed.copy > LAST_COPIED) return null;
  const signed = { ...b.signed, copy: b.signed.copy + 1 };
  return { ...from, count: n, book: b.pages ? Book.of(b.pages, signed) : Book.read({ id: '0-0', n: b.n, signed }, true)! };
}
/** Does this stay in the grid when the thing is made? */
export const staysInGrid = (made: ItemStack, s: ItemStack): boolean => made.item === WRITTEN && s.item === WRITTEN;

/** What a comparator reads at a lectern: how far on the book is open (vanilla LecternBlockEntity.getRedstoneSignal). */
export function leafReading(d: { book: ItemStack | null; page: number }): number {
  const n = d.book?.book?.n ?? 0;
  return d.book ? 1 + Math.floor(14 * (n > 1 ? d.page / (n - 1) : 1)) : 0;
}
