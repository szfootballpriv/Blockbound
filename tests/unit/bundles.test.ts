import { describe, expect, it } from 'vitest';
import { S, field } from './fighters';
import { Inventory, copyStack, sameItem, sanitize, type ItemStack } from '../../src/inventory/Inventory';
import { bundleClick, filled, nextChoice, putIn, roomIn, shownIn, takeOut, weightOf } from '../../src/inventory/bundles';
import { BUNDLE_COLOURS, bundleName } from '../../src/inventory/handItems';
import { ITEMS } from '../../src/inventory/items';
import { craftingResult } from '../../src/inventory/recipes';
import { creativeTabs } from '../../src/inventory/creativeTabs';
import { STRUCTURE_LOOT } from '../../src/server/structureLoot';
import { MENU_SLOT_BASE, type ClientMessage } from '../../src/game/protocol';
import { readMessage } from '../../src/net/validate';

const pouch = (...inside: ItemStack[]): ItemStack => { const b = S('bundle'); for (const s of inside) putIn(b, s); return b; };
const list = (b: ItemStack | null | undefined): string[] => (b?.bundle ?? []).map((s) => `${s.item.slice(11)} ${s.count}`);

describe('what goes into a bundle', () => {
  it('every stack size there is divides its sixty-four places', () => {
    for (const d of ITEMS.values()) expect([d.id, 64 % d.maxStack]).toEqual([d.id, 0]);
  });
  it('weighs as much as its share of a full stack, a bundle four and what is in it, a hive with bees all there is', () => {
    expect([S('dirt'), S('egg'), S('iron_sword')].map(weightOf)).toEqual([1, 4, 64]);
    expect(weightOf(pouch(S('dirt', 10)))).toBe(14);
    expect(weightOf({ ...S('bee_nest'), hive: { bees: [{}], honey: 0 } } as unknown as ItemStack)).toBe(64);
  });
  it('takes as many as fit, puts like to like and the latest on top; no shulker box goes in', () => {
    const b = pouch(S('dirt', 40), S('egg', 4));
    expect([filled(b), list(b)]).toEqual([56, ['egg 4', 'dirt 40']]);
    expect(putIn(b, S('dirt', 30))).toBe(8);
    expect(list(b)).toEqual(['dirt 48', 'egg 4']);
    expect([putIn(b, S('stick')), roomIn(pouch(), S('shulker_box')), roomIn(pouch(), S('iron_sword'))]).toEqual([0, 0, 1]);
  });
  it('gives out the last thing that went in, or the one that was chosen', () => {
    const b = pouch(S('dirt', 3), S('stick', 2), S('coal'));
    expect(takeOut(b)?.item).toBe('blockbound:coal');
    b.chosen = 1;
    expect([takeOut(b)?.count, list(b), b.chosen]).toEqual([3, ['stick 2'], undefined]);
    takeOut(b);
    expect([takeOut(b), 'bundle' in b]).toEqual([null, false]);
  });
  it('shows whole rows of four and no more than twelve places; the wheel goes round them', () => {
    expect([1, 4, 7, 12, 13, 16, 17].map(shownIn)).toEqual([1, 4, 7, 12, 8, 11, 8]);
    expect([nextChoice(undefined, 1, 3), nextChoice(2, 1, 3), nextChoice(undefined, -1, 3), nextChoice(0, -1, 3), nextChoice(1, 1, 0)]).toEqual([0, 0, 2, 2, -1]);
  });
});

describe('clicking with one', () => {
  it('left: what lies there goes in, and what one holds goes into the one that lies there', () => {
    const a = bundleClick(pouch(S('dirt', 60)), S('dirt', 10), 0)!;
    expect([list(a.c), a.s?.count, a.sound]).toEqual([['dirt 64'], 6, 'insert']);
    expect(bundleClick(a.c, a.s, 0)!.sound).toBe('insert_fail');
    const b = bundleClick(S('coal', 5), pouch(), 0)!;
    expect([b.c, list(b.s), b.sound]).toEqual([null, ['coal 5'], 'insert']);
  });
  it('right: into an empty slot, or into an empty hand', () => {
    const a = bundleClick(pouch(S('dirt', 5)), null, 1)!;
    expect([list(a.c), a.s?.count, a.sound]).toEqual([[], 5, 'remove_one']);
    const b = bundleClick(null, pouch(S('dirt', 5), S('coal')), 1)!;
    expect([list(b.s), b.c?.item, b.sound]).toEqual([['dirt 5'], 'blockbound:coal', 'remove_one']);
    expect([bundleClick(null, pouch(S('dirt')), 0), bundleClick(S('dirt'), S('dirt'), 0), bundleClick(S('coal'), pouch(), 1)]).toEqual([null, null, null]);
  });
  it('happens in the bag, the chest and the crafting grid alike, and nothing is lost or doubled', () => {
    const f = field(), inv = f.a.p.inventory, all = (): number => [...inv.slots, inv.cursor].reduce((n, s) => n + (s?.item === 'blockbound:dirt' ? s.count : 0) + (s?.bundle ?? []).reduce((k, o) => k + (o.item === 'blockbound:dirt' ? o.count : 0), 0), 0);
    inv.slots.fill(null);
    inv.slots[0] = S('bundle'); inv.slots[1] = S('dirt', 40); inv.slots[2] = S('dirt', 40);
    f.a.send({ t: 'openInventory' });
    const click = (slot: number, button: 0 | 1 = 0): void => f.a.send({ t: 'inventoryClick', slot, button, shift: false });
    click(0); click(1); click(2);
    expect([list(inv.cursor), inv.slots[1], inv.slots[2]?.count, all()]).toEqual([['dirt 64'], null, 16, 80]);
    click(MENU_SLOT_BASE + 1, 1);
    expect([list(inv.cursor), f.a.p.menu!.slots[1]?.count]).toEqual([[], 64]);
  });
  it('the thing pointed at comes out; a slot that is left is pointed at no more', () => {
    const f = field(), inv = f.a.p.inventory;
    inv.slots.fill(null);
    inv.slots[3] = pouch(S('dirt', 3), S('stick', 2), S('coal'));
    f.a.send({ t: 'openInventory' });
    f.a.send({ t: 'bundlePick', slot: 3, index: 2 });
    expect(inv.slots[3]!.chosen).toBe(2);
    f.a.send({ t: 'bundlePick', slot: 3, index: 40 });
    expect(inv.slots[3]!.chosen).toBeUndefined();
    f.a.send({ t: 'bundlePick', slot: 3, index: 1 });
    f.a.send({ t: 'inventoryClick', slot: 3, button: 1, shift: false });
    expect([inv.cursor?.item, list(inv.slots[3])]).toEqual(['blockbound:stick', ['coal 1', 'dirt 3']]);
    expect(readMessage({ t: 'bundlePick', slot: 3, index: 1 } satisfies ClientMessage)).toBeTruthy();
    expect(readMessage({ t: 'bundlePick', slot: 3, index: 900 })).toBeNull();
  });
  it('takes the whole of what is made, or nothing', () => {
    const f = field(), inv = f.a.p.inventory, m = () => f.a.p.menu!;
    inv.slots.fill(null);
    f.a.send({ t: 'openInventory' });
    inv.cursor = S('oak_log', 2);
    f.a.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 1, button: 0, shift: false });
    inv.cursor = pouch(S('dirt', 62));
    f.a.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: false });
    expect([list(inv.cursor), m().slots[1]?.count]).toEqual([['dirt 62'], 2]);
    inv.cursor = pouch(S('dirt', 60));
    f.a.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: false });
    expect([list(inv.cursor), m().slots[1]?.count]).toEqual([['oak_planks 4', 'dirt 60'], 1]);
  });
});

describe('a bundle by itself', () => {
  it('pours out, one stack at once and the rest after half a second, a stack every other tick', () => {
    const f = field(), b = pouch(...['dirt', 'stick', 'coal', 'flint'].map((i) => S(i, 2))), out = (): number => f.server.entities.items.size;
    f.server.entities.merging = false;
    f.a.hold(b);
    f.a.send({ t: 'startUse' });
    expect([out(), list(f.a.held())]).toEqual([1, ['coal 2', 'stick 2', 'dirt 2']]);
    f.run(10);
    expect(out()).toBe(1);
    f.run(4);
    expect(out()).toBe(3);
    f.run(4);
    expect([out(), f.a.held()?.bundle]).toEqual([4, undefined]);
    f.a.send({ t: 'stopUse' });
    expect(f.a.p.using).toBeNull();
  });
  it('lets go of what is in it when it burns', () => {
    const f = field(), e = f.server.entities.spawnItem(5, 65, 5, pouch(S('dirt', 3), S('coal')), [0, 0, 0], 10)!;
    f.server.entities.destroyed(e);
    expect([...f.server.entities.items.values()].map((i) => i.stack.item).sort()).toEqual(['blockbound:coal', 'blockbound:dirt']);
  });
  it('is kept with all that is in it, and nothing that does not belong there', () => {
    const b = pouch(S('dirt', 3), pouch(S('coal', 2)));
    b.chosen = 1;
    const back = sanitize(JSON.parse(JSON.stringify(b)) as ItemStack);
    expect(back).toEqual({ item: 'blockbound:bundle', count: 1, bundle: b.bundle });
    expect(sameItem(back, b)).toBe(true);
    expect(filled(sanitize({ ...S('bundle'), bundle: [S('dirt', 64), S('coal', 64), S('shulker_box')] }))).toBe(64);
    expect(sanitize({ ...S('dirt'), bundle: [S('dirt')] }).bundle).toBeUndefined();
    let deep = S('bundle');
    for (let i = 0; i < 40; i++) deep = { ...S('bundle'), bundle: [deep] };
    expect(() => sanitize(deep)).not.toThrow();
    expect(copyStack(b).bundle).toBe(b.bundle);
    const inv = Inventory.from({ slots: [back], selected: 0, cursor: null } as never);
    expect(list(inv.slots[0])).toEqual(['bundle 1', 'dirt 3']);
  });
  it('is made of string and leather, and dyed with what it holds', () => {
    expect(craftingResult([S('string'), null, null, S('leather'), null, null, null, null, null], 3)).toEqual(S('bundle'));
    const red = craftingResult([pouch(S('dirt', 3)), S('red_dye'), null, null], 2);
    expect([red?.item, list(red)]).toEqual(['blockbound:red_bundle', ['dirt 3']]);
    expect(craftingResult([red, S('red_dye'), null, null], 2)).toBeNull();
    for (const c of BUNDLE_COLOURS) expect(creativeTabs(`blockbound:${bundleName(c)}`)).toEqual(['tools']);
  });
  it('lies in the houses of villages and in camps', () => {
    for (const t of ['village_tannery', 'village_plains_house', 'village_weaponsmith', 'village_cartographer', 'abandoned_camp_barrel', 'abandoned_camp_common_chest']) expect([t, JSON.stringify(STRUCTURE_LOOT[t]).includes('"bundle"')]).toEqual([t, true]);
  });
});
