import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { STATUE_POSES } from '../../src/world/copperBlocks';
import type { MobType } from '../../src/mobs/defs';
import type { ServerMessage } from '../../src/game/protocol';
import { getItem } from '../../src/inventory/items';
import { lootFor } from '../../src/interaction/breaking';
import { reading } from '../../src/server/redstone/host';
import { flatWorld } from './helpers';

function setup(mode: 'survival' | 'creative' = 'creative') {
  const world = flatWorld(4, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 60, y: 64, z: 60 }, difficulty: 'normal' });
  server.setDayTime(6000);
  server.mobs.spawning = false;
  const got: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 3.5, gameMode: mode, send: (m) => { got.push(m); } });
  p.onGround = true;
  server.addPlayer(p);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const all = (t: MobType) => [...server.mobs.mobs.values()].filter((m) => m.type === t);
  const heard = (n: string) => got.some((m) => m.t === 'sound' && m.name === n);
  const hold = (item: string | null, count = 1, data?: number) => { p.inventory.slots[0] = item ? { item: `blockbound:${item}`, count, ...(data ? { data } : {}) } : null; p.inventory.selected = 0; };
  const put = (x: number, y: number, z: number) => { server.handle('p', { t: 'placeBlock', x, y, z, face: 2 }); server.tick(); };
  return { world, server, p, got, run, all, heard, hold, put };
}
const id = (n: string) => B.blockByName(`blockbound:${n}`)!.id;
const drops = (server: GameServer) => [...server.entities.items.values()].map((e) => [e.stack.item.slice(11), e.stack.count] as const);
const inside = (s: ReturnType<typeof setup>, x: number, z: number) => s.server.blockEntities.chestAt(x, 64, z)!.items.filter((i) => i).map((i) => [i!.item.slice(11), i!.count]);

describe('copper chests', () => {
  it('open, keep what is in them through every age, and clank', () => {
    const s = setup();
    s.world.setBlock(2, 64, 3, B.chestBlock('west', 'single', 'copper_chest'));
    s.server.blockEntities.chestAt(2, 64, 3)!.items[4] = { item: 'blockbound:apple', count: 5 };
    s.put(2, 64, 3);
    expect(s.p.menu).toBeTruthy();
    expect(s.heard('block.copper_chest.open')).toBe(true);
    s.world.setBlock(2, 64, 3, B.COPPER_NEXT.get(s.world.getBlock(2, 64, 3))!);
    expect(B.CHEST_STATE[s.world.getBlock(2, 64, 3)]!.base).toBe('exposed_copper_chest');
    expect(inside(s, 2, 3)).toEqual([['apple', 5]]);
  });
  it('one half of a double one takes the other along, and both keep what they hold', () => {
    const s = setup();
    s.world.setBlock(2, 64, 3, B.chestBlock('north', 'left', 'copper_chest'));
    const step = B.chestPartnerStep(B.CHEST_STATE[s.world.getBlock(2, 64, 3)]!)!;
    s.world.setBlock(2 + step[0], 64, 3 + step[1], B.chestBlock('north', 'right', 'copper_chest'));
    s.hold('honeycomb', 3);
    s.p.sneaking = true;
    s.put(2, 64, 3);
    expect(B.CHEST_STATE[s.world.getBlock(2, 64, 3)]).toMatchObject({ base: 'waxed_copper_chest', type: 'left' });
    expect(B.CHEST_STATE[s.world.getBlock(2 + step[0], 64, 3 + step[1])]).toMatchObject({ base: 'waxed_copper_chest', type: 'right' });
  });
});

describe('the statue of a copper golem', () => {
  it('strikes another pose at a touch, tells a comparator which, and keeps it when taken up and set down', () => {
    const s = setup();
    s.world.setBlock(2, 64, 3, B.stBlock({ kind: 'statue', pose: 'standing', facing: 'north', age: 3, waxed: false, wet: false }));
    for (const [i, pose] of ['sitting', 'running', 'star', 'standing'].entries()) {
      s.put(2, 64, 3);
      expect(B.stOf(s.world.getBlock(2, 64, 3), 'statue')!.pose).toBe(pose);
      expect(reading(s.server, 2, 64, 3, s.world.getBlock(2, 64, 3), 0)).toBe([2, 3, 4, 1][i]);
    }
    const star = B.stBlock({ kind: 'statue', pose: 'star', facing: 'east', age: 1, waxed: true, wet: false });
    const drop = lootFor(star, { item: 'blockbound:stone_pickaxe' }, () => 0.5)[0];
    expect(drop).toEqual({ item: 'blockbound:waxed_exposed_copper_golem_statue', count: 1, data: 3 });
    s.hold('waxed_exposed_copper_golem_statue', 1, 3);
    s.put(3, 63, 3);
    expect(B.stOf(s.world.getBlock(3, 64, 3), 'statue')).toMatchObject({ pose: 'star', age: 1, waxed: true });
  });
  it('is scraped by an axe, and comes alive when there is nothing left to scrape', () => {
    const s = setup();
    s.world.setBlock(2, 64, 3, B.stBlock({ kind: 'statue', pose: 'running', facing: 'north', age: 1, waxed: false, wet: false }));
    s.hold('iron_axe');
    s.put(2, 64, 3);
    expect(B.stOf(s.world.getBlock(2, 64, 3), 'statue')).toMatchObject({ pose: 'running', age: 0 });
    expect(s.all('copper_golem')).toHaveLength(0);
    s.put(2, 64, 3);
    expect(s.world.getBlock(2, 64, 3)).toBe(B.AIR);
    expect(s.all('copper_golem')).toHaveLength(1);
    expect(s.all('copper_golem')[0].copper!.age).toBe(0);
  });
});

describe('the copper golem', () => {
  it('keeps its name through being a statue', () => {
    const s = setup(), g = s.server.mobs.spawn('copper_golem', 2.5, 64, 3.5);
    g.customName = 'Rusty'; g.noAi = true;
    s.server.mobs.golemWork!.statue(g);
    expect(B.stOf(s.world.getBlock(2, 64, 3), 'statue')).toBeTruthy();
    s.put(2, 64, 3); // (it strikes another pose and is still the same one)
    const st = B.stOf(s.world.getBlock(2, 64, 3), 'statue')!;
    s.world.setBlock(2, 64, 3, B.stBlock({ ...st, age: 0 }));
    s.hold('iron_axe');
    s.put(2, 64, 3);
    expect(s.all('copper_golem').map((m) => m.customName)).toEqual(['Rusty']);
  });
  it('is made of a pumpkin on copper of any age, which becomes a chest', () => {
    for (const [block, age, chest] of [['copper_block', 0, 'copper_chest'], ['weathered_copper', 2, 'weathered_copper_chest'], ['waxed_oxidized_copper', 3, 'oxidized_copper_chest']] as const) {
      const s = setup();
      s.world.setBlock(2, 64, 3, id(block));
      s.hold('carved_pumpkin');
      s.put(2, 64, 3);
      const g = s.all('copper_golem')[0];
      expect(g.copper!.age, block).toBe(age);
      expect(g.maxHealth).toBe(12);
      expect(B.CHEST_STATE[s.world.getBlock(2, 64, 3)]!.base).toBe(chest);
    }
  });
  it('carries sixteen at a time from a copper chest to one that is empty or has the same in it', () => {
    const s = setup();
    s.world.setBlock(-3, 64, -3, B.chestBlock('south', 'single', 'copper_chest'));
    s.world.setBlock(4, 64, -3, B.chestBlock('south', 'single'));   // something else: not here
    s.world.setBlock(7, 64, -3, B.chestBlock('south', 'single'));   // the same: here
    s.server.blockEntities.chestAt(4, 64, -3)!.items[0] = { item: 'blockbound:dirt', count: 1 };
    s.server.blockEntities.chestAt(7, 64, -3)!.items[0] = { item: 'blockbound:apple', count: 60 };
    s.server.blockEntities.chestAt(-3, 64, -3)!.items[9] = { item: 'blockbound:apple', count: 40 };
    const g = s.server.mobs.spawn('copper_golem', 0.5, 64, -1.5);
    s.run(1200, () => !!g.equipment.mainhand);
    expect(g.equipment.mainhand).toEqual({ item: 'blockbound:apple', count: 16 });
    expect(inside(s, -3, -3)).toEqual([['apple', 24]]);
    s.run(2400, () => !g.equipment.mainhand);
    expect(inside(s, 4, -3)).toEqual([['dirt', 1]]);
    expect(inside(s, 7, -3)).toEqual([['apple', 64], ['apple', 12]]);
    s.run(6000, () => inside(s, -3, -3).length === 0 && !g.equipment.mainhand);
    expect(inside(s, 7, -3)).toEqual([['apple', 64], ['apple', 36]]);
    expect(s.heard('entity.copper_golem.item_get') && s.heard('entity.copper_golem.item_drop') && s.heard('block.copper_chest.close') && s.heard('block.chest.open')).toBe(true);
  });
  it('puts its load into an empty chest nobody has ever opened', () => {
    const s = setup();
    s.world.setBlock(3, 64, -3, B.chestBlock('south', 'single'));
    const g = s.server.mobs.spawn('copper_golem', 0.5, 64, -1.5);
    g.setEquip('mainhand', { item: 'blockbound:apple', count: 9 });
    s.run(1200, () => !g.equipment.mainhand);
    expect(inside(s, 3, -3)).toEqual([['apple', 9]]);
  });
  it('gives an empty hand what it carries; wax keeps it, an axe takes wax and green off', () => {
    const s = setup();
    const g = s.server.mobs.spawn('copper_golem', 0.5, 64, 1.5);
    g.noAi = true;
    g.setEquip('mainhand', { item: 'blockbound:apple', count: 9 });
    const use = (item: string | null) => { s.hold(item); s.server.handle('p', { t: 'interact', id: g.id }); s.server.tick(); };
    use(null);
    expect(g.equipment.mainhand).toBeUndefined();
    expect(drops(s.server)).toContainEqual(['apple', 9]);
    g.copper!.age = 2;
    use('honeycomb');
    expect(g.copper!.waxed).toBe(true);
    use('iron_axe');
    expect(g.copper).toMatchObject({ waxed: false, age: 2 });
    use('iron_axe');
    expect(g.copper!.age).toBe(1);
    g.copper!.flower = true;
    use('shears');
    expect(g.copper!.flower).toBe(false);
    expect(drops(s.server)).toContainEqual(['poppy', 1]);
    s.server.mobs.struck(g);
    expect(g.copper!.age).toBe(0);
  });
  it('goes green with time, never when waxed, and in the end stands still for good', () => {
    const s = setup();
    const g = s.server.mobs.spawn('copper_golem', 0.5, 64, -1.5), waxed = s.server.mobs.spawn('copper_golem', 5.5, 64, -1.5);
    waxed.copper!.waxed = true; waxed.copper!.age = 3;
    expect(g.copper!.left).toBeGreaterThanOrEqual(504000);
    g.copper!.left = 1;
    s.run(2);
    expect(g.copper!.age).toBe(1);
    g.copper!.age = 3;
    s.run(6000, () => g.removed);
    expect(g.removed).toBe(true);
    const at = [...Array(81)].map((_, i) => [i % 9 - 4, Math.floor(i / 9) - 6]);
    const statue = [...at, ...[...Array(4000)].map((_, i) => [i % 63 - 31, Math.floor(i / 63) - 31])].map(([x, z]) => B.stOf(s.world.getBlock(x, 64, z), 'statue')).find((q) => q);
    expect(statue).toMatchObject({ age: 3, waxed: false });
    expect(STATUE_POSES).toContain(statue!.pose);
    expect(waxed.removed).toBe(false);
  });
  it('drops copper and all it carries, and is the same after a save', () => {
    const s = setup();
    const g = s.server.mobs.spawn('copper_golem', 0.5, 64, -1.5);
    Object.assign(g.copper!, { age: 2, waxed: true, flower: true, left: 777 });
    const back = s.server.mobs.load(JSON.parse(JSON.stringify(g.save())))!;
    expect(back.copper).toMatchObject({ age: 2, waxed: true, flower: true, left: 777 });
    g.setEquip('mainhand', { item: 'blockbound:apple', count: 9 });
    g.dropChances.mainhand = 2;
    s.server.mobs.kill(g);
    s.run(25);
    const got = Object.fromEntries(drops(s.server));
    expect(got.copper_ingot).toBeGreaterThanOrEqual(1);
    expect(got.copper_ingot).toBeLessThanOrEqual(3);
    expect(got.apple).toBe(9);
  });
});

describe('the allay', () => {
  it('fetches more of what it was given and throws it to whoever gave it', () => {
    const s = setup('survival');
    const a = s.server.mobs.spawn('allay', 0.5, 65, 1.5);
    s.hold('emerald', 3);
    s.server.handle('p', { t: 'interact', id: a.id });
    s.server.tick();
    expect(a.held).toBe('blockbound:emerald');
    expect(s.p.inventory.slots[0]!.count).toBe(2);
    s.server.entities.spawnItem(-9.5, 64, -9.5, { item: 'blockbound:emerald', count: 4 }, [0, 0, 0]);
    s.server.entities.spawnItem(-9.5, 64, -5.5, { item: 'blockbound:dirt', count: 4 }, [0, 0, 0]);
    s.run(1200, () => a.pockets.length > 0);
    expect(a.pockets[0]).toMatchObject({ item: 'blockbound:emerald', count: 4 });
    s.run(2400, () => s.p.inventory.slots.reduce((n, st) => n + (st?.item === 'blockbound:emerald' ? st.count : 0), 0) === 6);
    expect(s.p.inventory.slots.reduce((n, st) => n + (st?.item === 'blockbound:emerald' ? st.count : 0), 0)).toBe(6);
    expect(drops(s.server)).toEqual([['dirt', 4]]);
    expect(s.server.mobs.hurt(a, 5, { cause: 'player', player: { id: 'p', x: 0, z: 0 } })).toBe(0);
    // An empty hand takes back what it holds.
    s.p.inventory.slots.fill(null);
    a.x = 0.5; a.y = 65; a.z = 1.5; a.noAi = true;
    s.server.handle('p', { t: 'interact', id: a.id });
    s.server.tick();
    expect(a.held).toBeNull();
    expect(s.p.inventory.slots[0]).toMatchObject({ item: 'blockbound:emerald', count: 1 });
  });
  it('takes things to a note block it heard', () => {
    const s = setup();
    const a = s.server.mobs.spawn('allay', 0.5, 65, 1.5);
    a.setEquip('mainhand', { item: 'blockbound:emerald', count: 1 });
    s.world.setBlock(-6, 64, 0, id('note_block'));
    s.server.redstone.play(-6, 64, 0, 5);
    expect(a.allay!.note).toMatchObject({ x: -6, y: 64, z: 0 });
    a.pockets.push({ item: 'blockbound:emerald', count: 2 });
    const near = () => [...s.server.entities.items.values()].filter((o) => o.stack.item === 'blockbound:emerald' && Math.hypot(o.x + 5.5, o.z - 0.5) < 5);
    s.run(580, () => near().length > 0);
    expect(near()).toHaveLength(1);
    expect(s.heard('entity.allay.item_thrown')).toBe(true);
  });
  it('dances where a disc plays, and an amethyst shard makes two of it, once in five minutes', () => {
    const s = setup();
    const a = s.server.mobs.spawn('allay', 0.5, 65, 1.5);
    a.noAi = true;
    s.world.setBlock(3, 64, 1, B.JUKEBOX);
    s.server.tick();
    s.hold('music_disc_cat');
    s.put(3, 64, 1);
    a.noAi = false;
    s.run(45);
    expect(a.allay!.dancing).toBe(true);
    a.noAi = true; a.x = 0.5; a.y = 65; a.z = 1.5;
    s.hold('amethyst_shard', 2);
    s.server.handle('p', { t: 'interact', id: a.id });
    s.server.tick();
    expect(s.all('allay')).toHaveLength(2);
    expect(a.held).toBeNull();
    s.server.handle('p', { t: 'interact', id: a.id });
    s.server.tick();
    expect(s.all('allay')).toHaveLength(2); // (it took the shard to hold)
    expect(a.held).toBe('blockbound:amethyst_shard');
  });
  it('mends itself and is the same after a save', () => {
    const s = setup();
    const a = s.server.mobs.spawn('allay', 0.5, 65, 1.5);
    a.health = 10;
    s.run(60);
    expect(a.health).toBeGreaterThan(14);
    a.allay!.liked = 'p'; a.allay!.twin = 99; a.pockets.push({ item: 'blockbound:apple', count: 3 });
    const b = s.server.mobs.load(JSON.parse(JSON.stringify(a.save())))!;
    expect(b.allay).toMatchObject({ liked: 'p', twin: 99 });
    expect(b.pockets).toEqual([{ item: 'blockbound:apple', count: 3 }]);
    expect(getItem('blockbound:allay_spawn_egg')).toBeTruthy();
  });
});
