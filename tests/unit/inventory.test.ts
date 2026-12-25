import { describe, expect, it } from 'vitest';
import { Inventory } from '../../src/inventory/Inventory';

describe('inventory', () => {
  it('adds items hotbar-first, merging stacks up to 64', () => {
    const inv = new Inventory();
    expect(inv.add('blockbound:dirt', 100)).toBe(0);
    expect(inv.get(0)).toEqual({ item: 'blockbound:dirt', count: 64 });
    expect(inv.get(1)).toEqual({ item: 'blockbound:dirt', count: 36 });
    inv.add('blockbound:dirt', 30);
    expect(inv.get(1)!.count).toBe(64);
    expect(inv.get(2)!.count).toBe(2);
    expect(inv.count('blockbound:dirt')).toBe(130);
  });

  it('rejects unknown items and reports overflow when full', () => {
    const inv = new Inventory();
    expect(inv.add('blockbound:nonsense', 5)).toBe(5);
    expect(inv.add('blockbound:stone', 64 * 36 + 10)).toBe(10);
  });

  it('selects only valid hotbar slots', () => {
    const inv = new Inventory();
    inv.select(4); expect(inv.selected).toBe(4);
    inv.select(9); expect(inv.selected).toBe(4);
    inv.select(-1); expect(inv.selected).toBe(4);
    inv.select(2.5); expect(inv.selected).toBe(4);
  });

  it('left click picks up, places, merges and swaps', () => {
    const inv = new Inventory();
    inv.setSlot(0, { item: 'blockbound:dirt', count: 10 });
    inv.setSlot(1, { item: 'blockbound:dirt', count: 60 });
    inv.setSlot(2, { item: 'blockbound:stone', count: 5 });
    inv.click(0, 0, false);
    expect(inv.cursor).toEqual({ item: 'blockbound:dirt', count: 10 });
    expect(inv.get(0)).toBeNull();
    inv.click(1, 0, false); // merge into 60 -> 64, 6 stay on cursor
    expect(inv.get(1)!.count).toBe(64);
    expect(inv.cursor!.count).toBe(6);
    inv.click(2, 0, false); // swap with stone
    expect(inv.get(2)).toEqual({ item: 'blockbound:dirt', count: 6 });
    expect(inv.cursor).toEqual({ item: 'blockbound:stone', count: 5 });
    inv.click(20, 0, false);
    expect(inv.get(20)).toEqual({ item: 'blockbound:stone', count: 5 });
    expect(inv.cursor).toBeNull();
  });

  it('right click splits half and places one at a time', () => {
    const inv = new Inventory();
    inv.setSlot(0, { item: 'blockbound:sand', count: 9 });
    inv.click(0, 1, false);
    expect(inv.cursor!.count).toBe(5);
    expect(inv.get(0)!.count).toBe(4);
    inv.click(10, 1, false);
    inv.click(11, 1, false);
    expect(inv.get(10)!.count).toBe(1);
    expect(inv.get(11)!.count).toBe(1);
    expect(inv.cursor!.count).toBe(3);
  });

  it('shift-click moves stacks between hotbar and main inventory', () => {
    const inv = new Inventory();
    inv.setSlot(15, { item: 'blockbound:glass', count: 7 });
    inv.click(15, 0, true);
    expect(inv.get(15)).toBeNull();
    expect(inv.get(0)).toEqual({ item: 'blockbound:glass', count: 7 });
    inv.click(0, 0, true);
    expect(inv.get(9)).toEqual({ item: 'blockbound:glass', count: 7 });
  });

  it('returns the cursor stack on close and survives snapshot round-trips', () => {
    const inv = new Inventory();
    inv.setSlot(3, { item: 'blockbound:oak_log', count: 12 });
    inv.click(3, 0, false);
    inv.returnCursor();
    expect(inv.cursor).toBeNull();
    expect(inv.count('blockbound:oak_log')).toBe(12);
    inv.select(6);
    const snap = JSON.parse(JSON.stringify(inv.snapshot()));
    const copy = new Inventory();
    copy.load(snap);
    expect(copy.snapshot()).toEqual(inv.snapshot());
  });

  it('keeps a carved pumpkin or a skull on the head it is worn on, and nothing where it does not go', () => {
    for (const item of ['blockbound:carved_pumpkin', 'blockbound:wither_skeleton_skull', 'blockbound:iron_helmet']) {
      const inv = new Inventory();
      inv.load({ slots: [], armor: [{ item, count: 1 }, { item, count: 1 }, null, null] });
      expect(inv.armor).toEqual([{ item, count: 1 }, null, null, null]);
    }
  });

  it('sanitises corrupt saved data', () => {
    const inv = new Inventory();
    inv.load({ slots: [{ item: 'bad:item', count: 3 }, { item: 'blockbound:dirt', count: 500 }, { item: 'blockbound:dirt', count: -1 }], selected: 42 });
    expect(inv.get(0)).toBeNull();
    expect(inv.get(1)!.count).toBe(64);
    expect(inv.get(2)).toBeNull();
    expect(inv.selected).toBe(8);
  });
});
