import { describe, expect, it } from 'vitest';
import { rig, type Rig } from './circuits';
import * as B from '../../src/world/blocks';
import { stBlock, type Way } from '../../src/world/blocks';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST } from '../../src/engine/tiles';
import { MENU_SLOT_BASE } from '../../src/game/protocol';
import { fitsInBox, sanitize, type ItemStack } from '../../src/inventory/Inventory';
import { craftingResult } from '../../src/inventory/recipes';
import { tooltipHtml } from '../../src/ui/itemText';
import { screenOf } from '../../src/net/bag';

const item = (name: string, count = 1, more: Partial<ItemStack> = {}): ItemStack => ({ item: `blockbound:${name}`, count, ...more });
const full = (...items: (ItemStack | null)[]): (ItemStack | null)[] => Array.from({ length: 27 }, (_, i) => items[i] ?? null);
const lying = (r: Rig) => [...r.server.entities.items.values()].map((e) => e.stack);
const boxAt = (r: Rig, x: number, y: number, z: number) => B.stOf(r.get(x, y, z), 'shulker_box');
/** Somebody at (5.5, 64, 7.5) who looks north, with a box in hand. */
function holder(mode: 'survival' | 'creative' = 'survival', box = item('shulker_box', 1, { contents: full(item('diamond', 5), item('dirt', 64)) })) {
  const r = rig(), a = r.player(5.5, 64, 7.5, mode);
  a.p.inventory.setSlot(0, box);
  return { r, a, s: r.server, inv: a.p.inventory };
}

describe('shulker boxes', () => {
  it('point away from what was clicked, on all six sides', () => {
    for (const [face, way, x, y, z] of [[FACE_UP, 'up', 5, 66, 5], [FACE_DOWN, 'down', 5, 64, 5], [FACE_EAST, 'east', 6, 65, 5], [FACE_WEST, 'west', 4, 65, 5], [FACE_SOUTH, 'south', 5, 65, 6], [FACE_NORTH, 'north', 5, 65, 4]] as const) {
      const { r, a } = holder('creative', item('red_shulker_box'));
      r.set(5, 65, 5, 'stone');
      a.p.z = way === 'north' ? 2.5 : 7.5;
      if (way === 'north') a.p.yaw = Math.PI;
      if (way === 'west') a.p.x = 2.5;
      if (way === 'east') a.p.x = 8.5;
      if (way === 'down') a.p.y = 62.4;
      r.server.placeBlock(a.p, 5, 65, 5, face);
      if (way === 'down') continue; // (from the ground nobody sees that side: the ceiling has a check of its own)
      expect(boxAt(r, x, y, z), way).toMatchObject({ colour: 'red', facing: way });
    }
    const { r, a } = holder('creative', item('shulker_box'));
    r.set(5, 67, 6, 'stone');
    a.send({ t: 'placeBlock', x: 5, y: 67, z: 6, face: FACE_DOWN });
    expect(boxAt(r, 5, 66, 6)?.facing).toBe('down');
  });

  it('keep what is in them through being put down, opened, changed and taken up', () => {
    const { r, a, s, inv } = holder('survival', item('blue_shulker_box', 1, { name: 'Loot', contents: full(item('diamond', 5), item('dirt', 64)) }));
    a.send({ t: 'placeBlock', x: 5, y: 63, z: 5, face: FACE_UP });
    expect(boxAt(r, 5, 64, 5)).toMatchObject({ colour: 'blue', facing: 'up' });
    expect(inv.slots[0]).toBeNull();
    a.send({ t: 'placeBlock', x: 5, y: 64, z: 5, face: FACE_UP });
    expect(a.p.menu?.kind).toBe('chest');
    expect(a.p.menu!.snapshot()).toMatchObject({ title: 'Loot', picky: true });
    expect(a.got.filter((m) => m.t === 'sound').map((m) => (m as { name: string }).name)).toContain('block.shulker_box.open');
    // Five diamonds out, and something else in.
    inv.setSlot(4, item('emerald', 3));
    a.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: true });
    a.send({ t: 'inventoryClick', slot: 4, button: 0, shift: true });
    a.send({ t: 'closeInventory' });
    expect(a.got.filter((m) => m.t === 'sound').map((m) => (m as { name: string }).name)).toContain('block.shulker_box.close');
    a.p.gameMode = 'survival';
    inv.select(8);
    a.send({ t: 'startBreak', x: 5, y: 64, z: 5 });
    r.run(80);
    a.send({ t: 'breakBlock', x: 5, y: 64, z: 5 });
    expect(r.get(5, 64, 5)).toBe(B.AIR);
    const all = [...lying(r), ...inv.slots.filter((x): x is ItemStack => !!x)], box = all.filter((x) => x.item.endsWith('shulker_box'));
    expect(box).toHaveLength(1);
    expect(box[0].name).toBe('Loot');
    expect(box[0].contents!.filter((x) => x).map((x) => `${x!.count} ${x!.item.slice(11)}`).sort()).toEqual(['3 emerald', '64 dirt']);
    // Nothing of it lies about, and the diamonds are there once.
    expect(all.filter((x) => x.item.endsWith('dirt') || x.item.endsWith('emerald'))).toHaveLength(0);
    expect(all.filter((x) => x.item.endsWith('diamond')).reduce((n, x) => n + x.count, 0)).toBe(5);
    expect(s.blockEntities.chests.size).toBe(0);
  });

  it('take no other box: not by hand, not by keys, not from a hopper', () => {
    const { r, a, s, inv } = holder();
    a.send({ t: 'placeBlock', x: 5, y: 63, z: 5, face: FACE_UP });
    a.send({ t: 'placeBlock', x: 5, y: 64, z: 5, face: FACE_UP });
    inv.setSlot(3, item('green_shulker_box', 1, { contents: full(item('coal')) }));
    a.send({ t: 'inventoryClick', slot: 3, button: 0, shift: true });
    expect(inv.slots.filter((x) => x?.item.endsWith('green_shulker_box'))).toHaveLength(1);
    const at = inv.slots.findIndex((x) => x?.item.endsWith('green_shulker_box'));
    a.send({ t: 'inventoryClick', slot: at, button: 0, shift: false });
    a.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE + 9, button: 0, shift: false });
    expect(inv.cursor?.item).toBe('blockbound:green_shulker_box');
    const c = s.blockEntities.chestAt(5, 64, 5)!;
    expect(c.items[9]).toBeNull();
    // A hopper on top puts in what fits, and keeps the box.
    r.set(5, 65, 5, B.rsBlock({ kind: 'hopper', facing: 'down', enabled: true }));
    const h = s.blockEntities.chestAt(5, 65, 5)!;
    h.items[0] = item('green_shulker_box'); h.items[1] = item('gold_ingot', 2);
    r.run(40);
    expect(h.items[0]?.item).toBe('blockbound:green_shulker_box');
    expect(c.items.some((x) => x?.item === 'blockbound:gold_ingot' && x.count === 2)).toBe(true);
    // What says it is a box in a box is not believed.
    expect(sanitize(item('shulker_box', 1, { contents: full(item('shulker_box'), item('coal')) })).contents!.filter((x) => x)).toHaveLength(1);
  });

  it('stay shut under something solid, and the page knows', () => {
    const { r, a } = holder();
    a.send({ t: 'placeBlock', x: 5, y: 63, z: 5, face: FACE_UP });
    expect(screenOf(r.world, 5, 64, 5)?.menu).toMatchObject({ kind: 'chest', title: 'Shulker Box', picky: true });
    r.set(5, 65, 5, 'stone');
    a.send({ t: 'placeBlock', x: 5, y: 64, z: 5, face: FACE_SOUTH });
    expect(a.p.menu).toBeNull();
    expect(screenOf(r.world, 5, 64, 5)).toBeNull();
    // A torch is not in its way.
    r.set(5, 65, 5, 'torch');
    a.send({ t: 'placeBlock', x: 5, y: 64, z: 5, face: FACE_SOUTH });
    expect(a.p.menu?.kind).toBe('chest');
  });

  it('two people see the same things in it, and it closes for both when it goes', () => {
    const { r, a, s } = holder(), b = r.player(6.5, 64, 7.5, 'survival', 'q');
    a.send({ t: 'placeBlock', x: 5, y: 63, z: 5, face: FACE_UP });
    for (const one of [a, b]) one.send({ t: 'placeBlock', x: 5, y: 64, z: 5, face: FACE_UP });
    // Both reach for the diamonds in the same moment: one gets them.
    for (const one of [a, b]) one.send({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: true });
    const has = (p: typeof a.p) => p.inventory.slots.reduce((n, x) => n + (x?.item === 'blockbound:diamond' ? x.count : 0), 0);
    expect([has(a.p), has(b.p)]).toEqual([5, 0]);
    s.wreck(5, 64, 5);
    r.run(2);
    expect([a.p.menu, b.p.menu]).toEqual([null, null]);
    expect(lying(r).map((x) => x.contents?.filter((y) => y).length)).toEqual([1]);
  });

  it('broken in Creative Mode leave something only when something is in them', () => {
    for (const [box, n] of [[item('shulker_box'), 0], [item('shulker_box', 1, { contents: full(item('coal')) }), 1]] as const) {
      const { r, a } = holder('creative', box);
      a.send({ t: 'placeBlock', x: 5, y: 63, z: 5, face: FACE_UP });
      a.send({ t: 'breakBlock', x: 5, y: 64, z: 5 });
      expect(r.get(5, 64, 5)).toBe(B.AIR);
      expect(lying(r)).toHaveLength(n);
    }
  });

  it('go whole in a blast and before a piston, and are simply gone by a command', () => {
    const put = () => { const h = holder(); h.a.send({ t: 'placeBlock', x: 5, y: 63, z: 5, face: FACE_UP }); return h; };
    const one = put();
    one.s.explode({ x: 5.5, y: 65.5, z: 5.5, power: 3, cause: 'explosion' });
    expect(lying(one.r).filter((x) => x.item.endsWith('shulker_box')).map((x) => x.contents?.length)).toEqual([27]);
    const two = put();
    two.r.set(4, 64, 5, B.rsBlock({ kind: 'piston', sticky: false, facing: 'east', extended: false }));
    two.r.set(3, 64, 5, 'redstone_block');
    two.r.run(5);
    expect(boxAt(two.r, 5, 64, 5)).toBeFalsy();
    expect(lying(two.r).map((x) => x.contents?.filter((y) => y).length)).toEqual([2]);
    const three = put();
    three.a.p.rank = 4;
    three.s.commands.typed(three.s, three.a.p, '/setblock 5 64 5 stone');
    expect(three.r.name(5, 64, 5)).toBe('stone');
    expect(lying(three.r)).toHaveLength(0);
  });

  it('are saved with their chunk, name and all', () => {
    const { r, a, s } = holder('survival', item('lime_shulker_box', 1, { name: 'Mine', contents: full(null, item('coal', 9)) }));
    a.send({ t: 'placeBlock', x: 5, y: 63, z: 5, face: FACE_UP });
    const chunk = r.world.getChunk(0, 0)!;
    s.blockEntities.storeInChunk(chunk, true);
    expect(s.blockEntities.chests.size).toBe(0);
    chunk.blockEntities = JSON.parse(JSON.stringify(chunk.blockEntities)) as never;
    s.blockEntities.chunkLoaded(chunk);
    const c = s.blockEntities.chestAt(5, 64, 5)!;
    expect([c.name, c.items[1]]).toEqual(['Mine', item('coal', 9)]);
  });

  it('are dyed with all that is in them, and washed in a cauldron', () => {
    const contents = full(item('coal', 9)), out = craftingResult([item('shulker_box', 1, { contents }), item('pink_dye'), null, null], 2)!;
    expect(out).toMatchObject({ item: 'blockbound:pink_shulker_box', contents });
    const { r, a, inv } = holder('survival', item('pink_shulker_box', 1, { contents }));
    r.set(5, 64, 5, B.CAULDRONS[3]);
    a.send({ t: 'placeBlock', x: 5, y: 64, z: 5, face: FACE_UP });
    expect(inv.slots[0]).toMatchObject({ item: 'blockbound:shulker_box', contents });
    expect(r.get(5, 64, 5)).toBe(B.CAULDRONS[2]);
  });

  it('come out of a dispenser as blocks, and a comparator reads them', () => {
    const r = rig(), s = r.server, put = (facing: Way, y: number) => { r.set(5, y, 5, B.rsBlock({ kind: 'dispenser', facing, triggered: false })); s.blockEntities.chestAt(5, y, 5)!.items[0] = item('shulker_box', 1, { contents: full(item('coal', 64)) }); r.set(5, y + 1, 5, 'redstone_block'); r.run(5); };
    put('east', 70);
    expect(boxAt(r, 6, 70, 5)?.facing).toBe('east');
    expect(s.blockEntities.chestAt(6, 70, 5)!.items[0]).toEqual(item('coal', 64));
    put('east', 64); // on the ground
    expect(boxAt(r, 6, 64, 5)?.facing).toBe('up');
    r.set(6, 64, 6, 0);
    r.comparator(6, 64, 6, 'south');
    r.run(4);
    expect(B.RS_STATE[r.get(6, 64, 6)]).toMatchObject({ power: 1 });
  });

  it('burnt as an item let go of what they held', () => {
    const { r, s, inv } = holder();
    r.set(5, 64, 5, B.LAVA_LEVELS[0]);
    s.entities.spawnItem(5.5, 64.4, 5.5, item('shulker_box', 1, { contents: full(item('netherite_ingot', 2), item('stick', 3)) }));
    r.run(4);
    expect(lying(r).map((x) => x.item)).toContain('blockbound:netherite_ingot');
    r.run(20);
    // (It may have drifted to the feet of whoever stands there.)
    const left = [...lying(r), ...inv.slots.filter((x) => x && fitsInBox(x.item))].map((x) => x!.item);
    expect(left).toEqual(['blockbound:netherite_ingot']);
  });

  it('say what is in them', () => {
    const html = tooltipHtml(item('shulker_box', 1, { contents: full(...['coal', 'dirt', 'stone', 'stick', 'diamond', 'emerald', 'bone'].map((n, i) => item(n, i + 1))) }));
    expect(html).toContain('Diamond x5');
    expect(html).not.toContain('Emerald');
    expect(html).toContain('and 2 more...');
    expect(tooltipHtml(item('firework_rocket', 1, { rocket: { flight: 3 } }))).toContain('Flight Duration: 3');
    expect(tooltipHtml(item('firework_rocket'))).toContain('Flight Duration: 1');
  });
});

describe('end rods', () => {
  it('point out of the face, and the other way on the tip of another', () => {
    const r = rig(), a = r.player(5.5, 64, 7.5, 'creative');
    a.hold('end_rod');
    a.send({ t: 'placeBlock', x: 5, y: 63, z: 5, face: FACE_UP });
    a.send({ t: 'placeBlock', x: 5, y: 64, z: 5, face: FACE_UP });
    a.send({ t: 'placeBlock', x: 5, y: 65, z: 5, face: FACE_UP });
    expect([64, 65, 66].map((y) => B.stOf(r.get(5, y, 5), 'end_rod')?.facing)).toEqual(['up', 'down', 'up']);
  });
});

describe('chorus', () => {
  const garden = () => { const r = rig(); r.set(5, 63, 5, 'end_stone'); r.set(5, 64, 5, B.CHORUS_FLOWERS[0]); return r; };

  it('grows by itself into a plant that comes to an end', () => {
    const r = garden(), w = r.world, heard: string[] = [], s = r.server, was = s.sound.bind(s);
    s.sound = ((name: never, ...a: [number, number, number]) => { heard.push(name); was(name, ...a); }) as never;
    const tick = (s.sim as unknown as { randomTick(x: number, y: number, z: number, id: number): void });
    const all = () => { const out: [number, number, number, number][] = []; for (let y = 64; y < 100; y++) for (let z = -15; z < 26; z++) for (let x = -15; x < 26; x++) { const id = w.getBlock(x, y, z); if (id === B.CHORUS_PLANT || B.CHORUS_FLOWERS.includes(id)) out.push([x, y, z, id]); } return out; };
    for (let i = 0; i < 200; i++) for (const [x, y, z, id] of all()) if (id !== B.CHORUS_PLANT && id !== B.CHORUS_FLOWERS[5]) tick.randomTick(x, y, z, id);
    const now = all();
    expect(now.length).toBeGreaterThan(5);
    expect(now.filter(([, , , id]) => id !== B.CHORUS_PLANT).every(([, , , id]) => id === B.CHORUS_FLOWERS[5])).toBe(true);
    expect(heard).toContain('block.chorus_flower.grow');
    expect(heard).toContain('block.chorus_flower.death');
    // Cut off at the ground all of it comes down; fruit falls, but no flower.
    s.wreck(5, 64, 5);
    r.run(200);
    expect(all()).toHaveLength(0);
    expect(lying(r).every((x) => x.item === 'blockbound:chorus_fruit')).toBe(true);
    expect(lying(r).length).toBeGreaterThan(0);
  });

  it('gives its flower to whoever breaks it by hand or with an arrow', () => {
    const r = garden(), a = r.player(5.5, 64, 7.5);
    a.p.inventory.select(8);
    a.send({ t: 'startBreak', x: 5, y: 64, z: 5 });
    r.run(20);
    a.send({ t: 'breakBlock', x: 5, y: 64, z: 5 });
    expect(lying(r).map((x) => x.item)).toEqual(['blockbound:chorus_flower']);
    const q = garden(), arrow = q.server.entities.spawnArrow(8.5, 64.5, 5.5);
    arrow.shoot(-1, 0, 0, 2, 0, () => 0.5);
    q.run(5);
    expect(q.get(5, 64, 5)).toBe(B.AIR);
    expect(lying(q).map((x) => x.item)).toEqual(['blockbound:chorus_flower']);
  });

  it('fruit sets whoever eats it down close by, on dry ground, and rests a second', () => {
    let moved = 0;
    for (let k = 0; k < 6; k++) {
      const r = rig(2, { seed: 100 + k }), a = r.player(5.5, 64, 7.5);
      a.hold('chorus_fruit', 4);
      a.p.stats.fallDistance = 2;
      const from = { x: a.p.x, z: a.p.z };
      a.send({ t: 'startUse', hand: 'main' });
      r.run(34);
      expect(a.p.inventory.slots[0]!.count).toBe(3);
      expect(Math.floor(a.p.y)).toBe(64);
      expect(Math.max(Math.abs(a.p.x - from.x), Math.abs(a.p.z - from.z))).toBeLessThanOrEqual(8);
      if (a.p.x !== from.x) { moved++; expect(a.got.some((m) => m.t === 'teleport')).toBe(true); expect(a.got.filter((m) => m.t === 'sound' && m.name === 'item.chorus_fruit.teleport').length).toBeGreaterThan(0); }
      expect(a.got.some((m) => m.t === 'cooldown' && m.item === 'blockbound:chorus_fruit')).toBe(true);
    }
    expect(moved).toBe(6);
  });
});

describe('the dragon egg', () => {
  it('is somewhere else at a touch or a blow, and there is never more than one', () => {
    for (const how of ['use', 'hit'] as const) {
      const r = rig(), a = r.player(5.5, 64, 7.5);
      r.set(5, 64, 5, B.DRAGON_EGG);
      if (how === 'use') a.send({ t: 'placeBlock', x: 5, y: 64, z: 5, face: FACE_UP }); else a.send({ t: 'startBreak', x: 5, y: 64, z: 5 });
      expect(r.get(5, 64, 5)).toBe(B.AIR);
      const eggs = () => { let n = 0; for (let y = 50; y < 90; y++) for (let z = -32; z < 32; z++) for (let x = -32; x < 32; x++) if (r.get(x, y, z) === B.DRAGON_EGG) n++; return n + [...r.server.entities.falling.values()].length; };
      expect(eggs()).toBe(1);
      r.run(60);
      expect(eggs()).toBe(1); // it came down to the ground
      expect(r.server.entities.falling.size).toBe(0);
      expect(lying(r)).toHaveLength(0);
      expect(a.got.some((m) => m.t === 'fx' && m.kind === 'leap')).toBe(true);
    }
  });

  it('is an item once it falls onto a torch', () => {
    const r = rig();
    r.set(5, 64, 5, 'torch');
    r.set(5, 68, 5, B.DRAGON_EGG);
    r.run(60);
    expect(lying(r).map((x) => x.item)).toEqual(['blockbound:dragon_egg']);
  });
});

describe('skulls and heads', () => {
  it('the dragon looks at whoever puts it down, from the ground and off a wall', () => {
    const r = rig(), a = r.player(5.5, 64, 7.5, 'creative');
    a.hold('dragon_head');
    a.send({ t: 'placeBlock', x: 5, y: 63, z: 5, face: FACE_UP });
    expect(B.stOf(r.get(5, 64, 5), 'skull')).toMatchObject({ skull: 'dragon', on: 'floor' });
    r.set(4, 65, 5, 'stone');
    a.send({ t: 'placeBlock', x: 4, y: 65, z: 5, face: FACE_SOUTH });
    expect(r.get(4, 65, 6)).toBe(stBlock({ kind: 'skull', skull: 'dragon', on: 'wall', turn: B.TURN_OF.south }));
  });
});
