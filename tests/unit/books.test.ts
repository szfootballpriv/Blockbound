import { describe, expect, it } from 'vitest';
import { rig } from './circuits';
import { reading } from '../../src/server/redstone/host';
import { craftingResult } from '../../src/inventory/recipes';
import { Book, WRITABLE, WRITTEN, asCovers, pagesOf, rewrite } from '../../src/inventory/books';
import { copyStack, sameItem, sanitize, type ItemStack } from '../../src/inventory/Inventory';
import { blockIdByName, stOf } from '../../src/world/blocks';
import { blockWith as blockWith_ } from '../../src/world/props';
import { makeItem } from '../../src/server/commands/stackData';
import { readMessage } from '../../src/net/validate';
import { tooltipHtml } from '../../src/ui/itemText';

const quill = (): ItemStack => ({ item: WRITABLE, count: 1 });
const signed = (pages = ['one', 'two', 'three'], copy = 0): ItemStack => ({ item: WRITTEN, count: 1, book: Book.of(pages, { title: 'My Tale', author: 'Ann', copy }) });

describe('books', () => {
  it('are written in page by page, and lose empty pages at the end', () => {
    let s = rewrite(quill(), 0, ['a', 'b\nc', '', ''], 4);
    expect(pagesOf(s)).toEqual(['a', 'b\nc']);
    s = rewrite(s, 3, ['d'], 4);
    expect(pagesOf(s)).toEqual(['a', 'b\nc', '', 'd']);
    expect(pagesOf(rewrite(s, 0, [], 1))).toEqual(['a']);
    expect(rewrite(s, 0, [''], 1).book).toBeUndefined();
  });
  it('are the same when they say the same', () => {
    expect(sameItem(signed(), signed())).toBe(true);
    expect(sameItem(signed(), signed(['one']))).toBe(false);
    expect(sameItem(signed(), signed(undefined, 1))).toBe(false);
  });
  it('come out of a save whole, and go to clients as covers only', () => {
    const s = signed();
    expect(pagesOf(sanitize(JSON.parse(JSON.stringify(s))))).toEqual(['one', 'two', 'three']);
    expect(pagesOf(sanitize(structuredClone(s)))).toEqual(['one', 'two', 'three']);
    const wire = asCovers(() => JSON.stringify({ a: [s] }));
    expect(wire).not.toContain('three');
    expect(wire).toContain('My Tale');
    // A creative player puts it down again: the server knows which it was.
    expect(pagesOf(sanitize(JSON.parse(wire).a[0]))).toEqual(['one', 'two', 'three']);
  });
  it('can be copied twice over, and the one that is copied stays', () => {
    const a = craftingResult([signed(), quill(), quill(), null], 2)!;
    expect([a.item, a.count, a.book!.signed!.copy]).toEqual([WRITTEN, 2, 1]);
    const b = craftingResult([copyStack(a, 1), quill(), null, null], 2)!;
    expect(b.book!.signed!.copy).toBe(2);
    expect(craftingResult([copyStack(b, 1), quill(), null, null], 2)).toBeNull();
    expect(craftingResult([signed(), signed(), quill(), null], 2)).toBeNull();
    const r = rig(2), me = r.player(8.5, 64, 8.5), m = me.p;
    m.inventory.slots[0] = signed(); m.inventory.slots[1] = quill();
    me.send({ t: 'openInventory' });
    const grid = [101, 102];
    grid.forEach((g, i) => { me.send({ t: 'inventoryClick', slot: i, button: 0, shift: false }); me.send({ t: 'inventoryClick', slot: g, button: 0, shift: false }); });
    me.send({ t: 'inventoryClick', slot: 100, button: 0, shift: false });
    expect(m.inventory.cursor?.book?.signed?.copy).toBe(1);
    expect(m.menu!.slots[1]?.book?.signed?.copy).toBe(0);
    expect(m.menu!.slots[2]).toBeNull();
  });
  it('say by whom they are', () => {
    const t = tooltipHtml(signed(undefined, 1));
    expect(t).toContain('My Tale'); expect(t).toContain('by Ann'); expect(t).toContain('Copy of original');
  });
  it('can be given by command', () => {
    const s = makeItem('written_book', [['written_book_content', { title: 'T', author: 'A', generation: 3, pages: ['x', { text: 'go', click_event: { action: 'change_page', page: 1 } }] }]]);
    expect(s.book!.signed).toEqual({ title: 'T', author: 'A', copy: 3 });
    expect(pagesOf(s)).toEqual(['x', [{ s: 'go', page: 1 }]]);
  });
  it('are checked when they come over the network', () => {
    expect(readMessage({ t: 'bookPages', slot: 40, at: 0, pages: ['a'], total: 1 })).toBeTruthy();
    expect(readMessage({ t: 'bookPages', slot: 12, at: 0, pages: ['a'], total: 1 })).toBeNull();
    expect(readMessage({ t: 'bookPages', slot: 0, at: 0, pages: ['a'.repeat(5000)], total: 1 })).toBeNull();
  });
  it('are opened, written in and signed by whoever holds them, and nothing else is', () => {
    const r = rig(2), me = r.player(8.5, 64, 8.5), inv = me.p.inventory;
    inv.slots[0] = quill();
    me.send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(me.got.filter((m) => m.t === 'editBook').at(-1)).toMatchObject({ slot: 0, pages: [] });
    me.send({ t: 'bookPages', slot: 0, at: 0, pages: ['hello'], total: 1 });
    me.send({ t: 'signBook', slot: 0, title: '   ' });
    expect(inv.slots[0]!.item).toBe(WRITABLE);
    me.send({ t: 'signBook', slot: 0, title: 'Diary' });
    expect(inv.slots[0]).toMatchObject({ item: WRITTEN, book: { signed: { title: 'Diary', author: me.p.name, copy: 0 }, pages: ['hello'] } });
    me.send({ t: 'bookPages', slot: 0, at: 0, pages: ['other'], total: 1 });
    expect(pagesOf(inv.slots[0])).toEqual(['hello']);
    me.send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(me.got.filter((m) => m.t === 'openBook').at(-1)).toMatchObject({ pages: ['hello'] });
  });
});

describe('lecterns', () => {
  const desk = () => {
    const r = rig(2), w = r.server.world, me = r.player(8.5, 64, 10.5);
    w.setBlock(8, 64, 8, blockIdByName('blockbound:lectern'));
    me.p.inventory.slots[0] = signed();
    const click = (o = me) => o.send({ t: 'placeBlock', x: 8, y: 64, z: 8, face: 2, height: 1 });
    return { r, w, me, click, st: () => stOf(w.getBlock(8, 64, 8), 'lectern')! };
  };
  it('have every state Java has', () => {
    for (const facing of ['north', 'south', 'east', 'west']) for (const [has_book, powered] of [['false', 'false'], ['true', 'false'], ['true', 'true']]) expect(blockWith_('lectern', { facing, has_book, powered })).toBeGreaterThan(0);
  });
  it('take a book, show it to all, and give a signal with every page', () => {
    const { r, w, me, click, st } = desk(), you = r.player(9.5, 64, 10.5, 'survival', 'you');
    click();
    expect(me.p.inventory.slots[0]).toBeNull();
    expect(st()).toMatchObject({ book: true, powered: false });
    click(); click(you);
    expect(me.got.filter((m) => m.t === 'openBook').at(-1)).toMatchObject({ page: 0, take: true, at: { x: 8, y: 64, z: 8 } });
    me.send({ t: 'lectern', do: 'page', page: 2 });
    expect(you.got.filter((m) => m.t === 'bookPage').at(-1)).toEqual({ t: 'bookPage', page: 2 });
    expect(st().powered).toBe(true);
    r.run(3);
    expect(st().powered).toBe(false);
    you.send({ t: 'lectern', do: 'take' });
    expect(you.p.inventory.slots.some((s) => s?.item === WRITTEN)).toBe(true);
    expect(me.got.some((m) => m.t === 'closeBook')).toBe(true);
    expect(st().book).toBe(false);
    expect(w.getBlock(8, 64, 8)).toBe(blockIdByName('blockbound:lectern'));
  });
  it('power a lamp under what they stand on, and tell a comparator how far on they are open', () => {
    const { r, w, me, click } = desk();
    const lamp = blockIdByName('blockbound:redstone_lamp');
    w.setBlock(8, 64, 9, lamp);
    click(); click();
    r.run(5);
    const lit = () => w.getBlock(8, 64, 9) !== lamp;
    expect(lit()).toBe(false);
    me.send({ t: 'lectern', do: 'page', page: 1 });
    expect(lit()).toBe(true);
    const read = (page: number) => { me.send({ t: 'lectern', do: 'page', page }); return reading(r.server, 8, 64, 8, w.getBlock(8, 64, 8), 2); };
    expect([read(0), read(1), read(2)]).toEqual([1, 8, 15]);
  });
  it('drop the book when they are broken, and nobody takes it in Adventure', () => {
    const { r, w, me, click, st } = desk();
    click(); click();
    me.p.gameMode = 'adventure';
    me.send({ t: 'lectern', do: 'take' });
    expect(st().book).toBe(true);
    w.setBlock(8, 64, 8, 0);
    r.run(2);
    expect([...r.server.entities.items.values()].some((e) => e.stack.item === WRITTEN)).toBe(true);
    expect(me.got.some((m) => m.t === 'closeBook')).toBe(true);
  });
});
