import { stBlock, stOf, type StOf } from '../world/blocks';
import { copyStack } from '../inventory/Inventory';
import { pagesOf } from '../inventory/books';
import type { GameServer, ServerPlayer } from './GameServer';
import type { Kept } from './blockEntities';

/** How far from a lectern one can still read there (vanilla Container.stillValidBlockEntity: four blocks more than one reaches). */
const SIGHT = 8;
interface Desk { x: number; y: number; z: number }

/**
 * Lecterns (vanilla LecternBlock, LecternBlockEntity, LecternMenu): a book is
 * laid on one, and whoever comes by reads it there. All who do turn its pages
 * together; every page turned is a short signal, and a comparator tells how
 * far on it is open.
 */
export class Lecterns {
  /** Who reads at which. */
  private readers = new Map<string, Desk>();
  constructor(private s: GameServer) {}

  private kept(x: number, y: number, z: number): (Kept & { data: { kind: 'lectern' } }) | null {
    const k = this.s.blockEntities.keptAt(x, y, z);
    return k?.data.kind === 'lectern' ? k as Kept & { data: { kind: 'lectern' } } : null;
  }

  use(p: ServerPlayer, x: number, y: number, z: number, st: StOf<'lectern'>): void {
    const k = this.kept(x, y, z), held = p.inventory.selectedStack();
    if (!k) return;
    if (st.book) { this.read(p, x, y, z); return; }
    if (!held || !/^blockbound:writ(able|ten)_book$/.test(held.item)) return;
    this.lay(k, copyStack(held, 1));
    if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.s.markInv(p); }
    this.s.sound('item.book.put', x + 0.5, y + 0.5, z + 0.5);
  }
  /** Put a book on it, open at its first page, or clear it. */
  lay(k: Kept, book: Extract<Kept['data'], { kind: 'lectern' }>['book']): void {
    const st = stOf(this.s.world.getBlock(k.x, k.y, k.z), 'lectern');
    if (k.data.kind !== 'lectern' || !st) return;
    k.data.book = book;
    k.data.page = 0;
    this.s.world.setBlock(k.x, k.y, k.z, stBlock({ ...st, book: !!book, powered: false }));
    this.s.blockEntities.changed(k);
  }

  read(p: ServerPlayer, x: number, y: number, z: number): void {
    const d = this.kept(x, y, z)?.data;
    if (!d?.book) return;
    this.readers.set(p.id, { x, y, z });
    p.send({ t: 'openBook', pages: pagesOf(d.book), signed: d.book.book?.signed, at: { x, y, z }, page: d.page, take: p.gameMode !== 'adventure' && p.gameMode !== 'spectator' });
  }

  handle(p: ServerPlayer, what: 'page' | 'take' | 'close', page = 0): void {
    const at = this.readers.get(p.id);
    if (!at || !this.open(p, at)) return;
    if (what === 'close') { this.leave(p.id); return; }
    const k = this.kept(at.x, at.y, at.z)!, d = k.data;
    if (what === 'page') { this.turn(k, page); return; }
    if (p.gameMode === 'adventure' || p.gameMode === 'spectator') { this.s.reject(p, 'lectern', 'may not take it'); return; }
    const book = d.book!;
    this.lay(k, null);
    this.tick();
    if (p.inventory.addStack(book) > 0) this.s.throwItem(p, book);
    this.s.markInv(p);
  }
  /** Open it at another page: everybody who reads there sees it. */
  private turn(k: Kept & { data: { kind: 'lectern' } }, page: number): void {
    const d = k.data, to = Math.max(0, Math.min((d.book?.book?.n ?? 0) - 1, page));
    if (to === d.page) return;
    d.page = to;
    this.s.blockEntities.changed(k);
    this.s.redstone.leafed(k.x, k.y, k.z);
    this.s.sound('item.book.page_turn', k.x + 0.5, k.y + 0.5, k.z + 0.5, 0.3, 0.9 + Math.random() * 0.1);
    for (const [id, a] of this.readers) if (a.x === k.x && a.y === k.y && a.z === k.z) this.s.players.get(id)?.send({ t: 'bookPage', page: to });
  }

  private open(p: ServerPlayer, a: Desk): boolean {
    return !p.stats.dead && Math.hypot(p.x - a.x - 0.5, p.y + 1.5 - a.y - 0.5, p.z - a.z - 0.5) <= SIGHT && stOf(this.s.world.getBlockOr(a.x, a.y, a.z, 0), 'lectern')?.book === true;
  }
  /** Whoever went away, or whose book was taken, reads no more. */
  tick(): void {
    for (const [id, a] of this.readers) {
      const p = this.s.players.get(id);
      if (p && this.open(p, a)) continue;
      this.readers.delete(id);
      p?.send({ t: 'closeBook' });
    }
  }
  leave(id: string): void { this.readers.delete(id); }
}
