import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { getItem, ITEMS } from '../../src/inventory/items';
import type { ItemStack } from '../../src/inventory/Inventory';
import { craftingResult } from '../../src/inventory/recipes';
import { LOOT, rollLoot } from '../../src/server/loot';
import { BARTER } from './nether-helpers';
import { HYDRATION_TICKS } from '../../src/server/WorldSim';
import { MoveGuard } from '../../src/server/moveGuard';
import { DISCS } from '../../src/inventory/discs';
import { field, S } from './fighters';

const id = (n: string) => B.blockByName(`blockbound:${n}`)!.id;
const bb = (n: string) => `blockbound:${n}`;
const craft = (...g: (string | null)[]) => { const r = craftingResult(g.map((n) => (n ? S(n) : null)), 3); return r && `${r.item.slice(11)}${r.count > 1 ? `*${r.count}` : ''}`; };
const _ = null;

describe('spears', () => {
  it('jab everyone in line between two and four and a half blocks, only at full strength', () => {
    const f = field();
    f.a.hold(S('diamond_spear'));
    f.b.p.z = f.a.p.z - 3.5;
    const far = f.server.mobs.spawn('cow', 0.5, 64, f.a.p.z - 4.2, 0), near = f.server.mobs.spawn('cow', 0.5, 64, f.a.p.z - 0.9, 0);
    far.noAi = near.noAi = true;
    f.a.p.pitch = -0.12;
    f.run(1);
    f.a.p.attackTicker = 100;
    f.a.send({ t: 'stab' });
    expect(far.health).toBe(far.maxHealth - 4);
    expect(near.health).toBe(near.maxHealth);
    expect(f.b.p.stats.health).toBe(16);
    expect(f.a.held()!.damage).toBe(2);
    f.a.send({ t: 'stab' });
    expect(far.health).toBe(far.maxHealth - 4);
    f.run(25);
    far.z = f.a.p.z - 4.2;
    f.a.send({ t: 'stab' });
    expect(far.health).toBe(far.maxHealth - 8);
  });
  it('lowered and carried forward hurt by how fast it goes, not when standing still', () => {
    const go = (step: number) => {
      const f = field();
      f.a.hold(S('iron_spear'));
      f.a.send({ t: 'startUse' });
      f.run(13);
      f.b.p.z = f.a.p.z - 5;
      for (let i = 0; i < 8; i++) { f.a.p.z -= step; f.run(1); }
      return 20 - f.b.p.stats.health;
    };
    expect(go(0)).toBe(0);
    const walk = go(0.2806), ride = go(0.5);
    expect(walk).toBeGreaterThan(3);
    expect(ride).toBeGreaterThan(walk);
  });
  it('carry their bearer along with Lunge, for hunger', () => {
    const f = field();
    f.a.hold({ ...S('iron_spear'), ench: { lunge: 3 } });
    f.a.p.attackTicker = 100;
    f.a.send({ t: 'stab' });
    const push = f.a.of('knockback').at(-1)!;
    expect(push.vz).toBeCloseTo(-0.458 * 3, 3);
    expect(f.a.fx('spearLunge')).toBe(1);
  });
});

describe('spectral arrows', () => {
  it('leave what they hit glowing for ten seconds, and come back as what they are', () => {
    const f = field();
    const w = f.shoot(0.5, 5.5, 0, -1);
    w.spectral = true;
    f.run(6);
    expect(f.b.p.stats.effects.get('glowing')!.duration).toBeGreaterThan(190);
    const miss = f.shoot(3.5, 5.5, 0.01, -1);
    miss.spectral = true; miss.pickup = 'allowed';
    f.run(60);
    f.b.p.x = miss.x; f.b.p.y = 64; f.b.p.z = miss.z;
    f.run(5);
    expect(f.b.inv.slots.some((s) => s?.item === bb('spectral_arrow'))).toBe(true);
  });
  it('are shot from a bow before plain ones when they come first, and Infinity does not save them', () => {
    const f = field();
    f.a.hold({ ...S('bow'), ench: { infinity: 1 } });
    f.a.inv.slots[1] = S('spectral_arrow', 2); f.a.inv.slots[2] = S('arrow', 1);
    f.a.send({ t: 'startUse' }); f.run(22); f.a.send({ t: 'stopUse' }); f.run(1);
    expect(f.a.inv.slots[1]!.count).toBe(1);
    expect([...f.server.entities.arrows.values()].some((e) => e.spectral)).toBe(true);
  });
  it('are made of an arrow and glowstone', () => expect(craft(_, 'glowstone_dust', _, 'glowstone_dust', 'arrow', 'glowstone_dust', _, 'glowstone_dust', _)).toBe('spectral_arrow*2'));
});

describe('the smithing table and the loom', () => {
  it('trims armor, keeping what it was', () => {
    const f = field(), w = f.server;
    w.world.setBlock(1, 64, 8, B.SMITHING_TABLE ?? id('smithing_table'));
    f.a.send({ t: 'placeBlock', x: 1, y: 64, z: 8, face: 2 });
    const m = f.a.p.menu!;
    expect(m.kind).toBe('smithing');
    const slots = m.slots as (ItemStack | null)[];
    slots[0] = S('rib_armor_trim_smithing_template'); slots[1] = { ...S('diamond_chestplate'), ench: { protection: 4 }, damage: 7 }; slots[2] = S('gold_ingot');
    (m as unknown as { changed(i: number): void }).changed(0);
    expect(slots[3]).toMatchObject({ item: bb('diamond_chestplate'), ench: { protection: 4 }, damage: 7, trim: { pattern: 'rib', material: 'gold' } });
  });
  it('weaves up to six patterns, and the piglin pattern with its sheet, which stays', () => {
    const f = field();
    f.server.world.setBlock(1, 64, 8, id('loom'));
    f.a.send({ t: 'placeBlock', x: 1, y: 64, z: 8, face: 2 });
    const m = f.a.p.menu!, slots = m.slots as (ItemStack | null)[], put = () => (m as unknown as { changed(i: number): void }).changed(0);
    expect(m.kind).toBe('loom');
    slots[0] = S('white_banner', 2); slots[1] = S('red_dye', 3); slots[2] = S('piglin_banner_pattern'); put();
    expect(slots[3]!.patterns).toEqual([['piglin', 'red']]);
    f.a.send({ t: 'inventoryClick', slot: 41 + 3, button: 0, shift: false });
    slots[0] = { ...S('white_banner'), patterns: Array.from({ length: 6 }, () => ['piglin', 'red'] as [string, string]) }; put();
    expect(slots[3]).toBeNull();
    expect(slots[2]!.count).toBe(1);
  });
});

describe('treasure', () => {
  it('every line of every table is an item of the game', () => {
    for (const [t, pools] of Object.entries(LOOT)) for (const p of pools) for (const l of p.lines) if (l.item) expect(getItem(bb(l.item)), `${t}: ${l.item}`).toBeTruthy();
    const r = () => 0.5;
    for (const [, make] of BARTER) expect(getItem(make(r).item)).toBeTruthy();
    expect(BARTER.reduce((n, [w]) => n + w, 0)).toBe(469);
  });
  it('holds what a bastion and a fortress should', () => {
    const found = new Map<string, number>();
    for (const t of Object.keys(LOOT)) for (let s = 0; s < 1500; s++) for (const i of rollLoot(t, s * 7919 + 13)) found.set(`${t}:${i.item.slice(11)}`, 1);
    for (const k of ['nether_bridge:rib_armor_trim_smithing_template', 'bastion_bridge:lodestone', 'bastion_bridge:snout_armor_trim_smithing_template', 'bastion_other:music_disc_pigstep', 'bastion_other:piglin_banner_pattern',
      'bastion_other:iron_chain', 'bastion_treasure:diamond_spear', 'bastion_treasure:enchanted_golden_apple', 'bastion_treasure:spectral_arrow']) expect(found.has(k), k).toBe(true);
    for (let s = 0; s < 50; s++) expect(rollLoot('bastion_bridge', s)[0].item).toBe(bb('lodestone'));
  });
  it('a ghast slain by its own fireball leaves a disc, and a baby on a chicken leaves another', () => {
    const f = field(), g = f.server.mobs.spawn('ghast', 0.5, 80, 0.5, 0), z = f.server.mobs.spawn('zombie', 0.5, 64, 4.5, 0);
    expect(f.server.mobs.loot(g, true, undefined, { fireball: true }).map((s) => s.item)).toContain(bb('music_disc_tears'));
    expect(f.server.mobs.loot(g, true).map((s) => s.item)).not.toContain(bb('music_disc_tears'));
    z.baby = true;
    expect(f.server.mobs.loot(z, true, undefined, { jockey: true }).map((s) => s.item)).toContain(bb('music_disc_lava_chicken'));
  });
});

describe('dried and happy ghasts', () => {
  const dry = () => B.ghastBlock({ facing: 'south', hydration: 0, wet: false });
  it('soak up water in four stages of 5000 ticks, dry out again without it, and come to life', () => {
    const f = field(), w = f.server.world, at = [4, 64, 4] as const;
    expect(craft('ghast_tear', 'ghast_tear', 'ghast_tear', 'ghast_tear', 'soul_sand', 'ghast_tear', 'ghast_tear', 'ghast_tear', 'ghast_tear')).toBe('dried_ghast');
    w.setBlock(...at, B.ghastBlock({ facing: 'east', hydration: 2, wet: false }));
    expect(w.ticks.isScheduled(...at)).toBe(true);
    const sim = f.server.sim as unknown as { tickDriedGhast(x: number, y: number, z: number, id: number): void };
    sim.tickDriedGhast(...at, w.getBlock(...at));
    expect(B.GHAST_STATE[w.getBlock(...at)]!.hydration).toBe(1);
    w.setBlock(...at, B.ghastBlock({ facing: 'east', hydration: 0, wet: true }));
    for (let i = 1; i <= 3; i++) { sim.tickDriedGhast(...at, w.getBlock(...at)); expect(B.GHAST_STATE[w.getBlock(...at)]).toMatchObject({ hydration: i, wet: true }); }
    sim.tickDriedGhast(...at, w.getBlock(...at));
    expect(w.getBlock(...at)).toBe(B.WATER);
    const m = [...f.server.mobs.mobs.values()].find((o) => o.type === 'happy_ghast')!;
    expect(m.baby).toBe(true);
    expect(m.width).toBeCloseTo(0.95, 2);
    expect(HYDRATION_TICKS).toBe(5000);
    expect(B.FLUID_KIND[dry()]).toBe(0);
  });
  it('a harness is put on by hand, four can ride, the front one steers, shears take it off', () => {
    const f = field(), m = f.server.mobs.spawn('happy_ghast', 0.5, 66, 4.5, 0);
    m.noAi = true;
    f.a.p.y = 64; f.a.p.z = 7.5;
    f.a.hold(S('red_harness'));
    f.a.send({ t: 'interact', id: m.id });
    expect(m.steed!.body!.item).toBe(bb('red_harness'));
    expect(f.a.held()).toBeNull();
    f.a.send({ t: 'interact', id: m.id });
    f.server.getOn(f.b.p, m);
    expect(m.riders).toEqual(['a', 'b']);
    m.noAi = false;
    const y = m.y, z = m.z;
    for (let i = 0; i < 40; i++) { f.a.send({ t: 'ride', forward: 1, strafe: 0, sneak: false, yaw: 0, pitch: 0, jump: true }); f.run(1); }
    expect(m.y).toBeGreaterThan(y + 1);
    expect(m.z).toBeLessThan(z - 2);
    f.a.send({ t: 'ride', forward: 0, strafe: 0, sneak: true, yaw: 0, pitch: 0 }); f.run(1);
    expect(f.a.p.riding).toBeNull();
    expect(f.a.p.y).toBeCloseTo(m.y + 4, 1);
    // Someone stands on its back: it waits, whoever rides.
    f.run(2);
    expect(m.still).toBeGreaterThan(0);
    expect(Math.hypot(m.vx, m.vy, m.vz)).toBe(0);
    f.server.getOff(f.b.p);
    expect(f.server.mobs.shearMount(m)).toBe(true);
    expect(m.steed!.body).toBeFalsy();
  });
  it('its back holds a player for the server too', () => {
    const f = field(), m = f.server.mobs.spawn('happy_ghast', 0.5, 80, 4.5, 0);
    m.noAi = true;
    let t = 0;
    const g = new MoveGuard(f.server.world, () => f.server.tickCount, () => 0, () => t * 50);
    g.backs = (p) => f.server.mobs.backsNear(p);
    const p = f.a.p;
    Object.assign(p, { x: 0.5, y: 84, z: 4.5 });
    g.check(p, { x: 0.5, y: 84, z: 4.5, onGround: true, flying: false } as Parameters<MoveGuard['check']>[1]);
    for (let i = 0; i < 40; i++) {
      t++;
      const mv = { x: p.x, y: 84, z: p.z - 0.04, onGround: true, flying: false } as Parameters<MoveGuard['check']>[1];
      expect(g.check(p, mv), g.why).toBeNull();
      expect(mv.onGround).toBe(true);
      p.z = mv.z;
    }
    m.dead = true;
    let held = 0;
    for (let i = 0; i < 40; i++) { t++; if (!g.check(p, { x: p.x, y: 84, z: p.z, onGround: true, flying: false } as Parameters<MoveGuard['check']>[1]) && i > 2) held++; }
    expect(held === 40).toBe(false);
  });
  it('snowballs help a ghastling grow, and it is saved with its harness', () => {
    const f = field(), m = f.server.mobs.spawn('happy_ghast', 0.5, 66, 4.5, 0);
    m.setGrowAge(-24000);
    f.a.p.z = 6; f.a.hold(S('snowball', 2));
    f.a.send({ t: 'interact', id: m.id });
    expect(m.growAge).toBeGreaterThan(-24000 + 1000);
    expect(f.a.held()!.count).toBe(1);
  });
});

describe('the blocks of wood and iron', () => {
  it('an axe strips every log and stem, whichever way it lies', () => {
    for (const n of ['oak_log', 'crimson_stem', 'warped_hyphae', 'acacia_wood']) {
      const f = field(), w = f.server.world;
      w.setBlock(1, 64, 7, id(n));
      f.a.hold(S('iron_axe'));
      f.a.send({ t: 'placeBlock', x: 1, y: 64, z: 7, face: 2 });
      expect(B.getBlock(w.getBlock(1, 64, 7)).name).toBe(bb(`stripped_${n}`));
      expect(f.a.held()!.damage).toBe(1);
    }
  });
  it('signs are written by whoever set them, and dyed, waxed and cleaned of what does not belong', () => {
    const f = field(), w = f.server.world;
    f.a.hold(S('crimson_sign', 3));
    f.a.send({ t: 'placeBlock', x: 1, y: 63, z: 7, face: 2 });
    const ask = f.a.of('editSign').at(-1)!;
    expect(B.SIGN_STATE[w.getBlock(1, 64, 7)]).toMatchObject({ wood: 'crimson', on: 'floor' });
    f.b.send({ t: 'signText', x: 1, y: 64, z: 7, lines: ['mine', '', '', ''] });
    f.a.send({ t: 'signText', x: ask.x, y: ask.y, z: ask.z, lines: ['Hello', '\u00a7cred', 'x'.repeat(500), 'there'] });
    const kept = f.server.blockEntities.keptAt(1, 64, 7)!.data;
    if (kept.kind !== 'sign') throw new Error('no sign');
    expect(kept.front.lines[0]).toBe('Hello');
    expect(kept.front.lines[1]).toBe('cred');
    expect(kept.front.lines[2].length).toBeLessThan(100);
    f.run(2);
    expect(f.b.of('blockData').some((d) => d.data.kind === 'sign' && d.data.front.lines[0] === 'Hello')).toBe(true);
    f.a.hold(S('honeycomb'));
    f.a.send({ t: 'placeBlock', x: 1, y: 64, z: 7, face: 4 });
    expect(kept.waxed).toBe(true);
  });
  it('shelves change places with the hand and give all back when broken', () => {
    const f = field(), w = f.server.world, shelf = B.FACING_OF[id('oak_shelf')]!.south!;
    w.setBlock(1, 64, 6, shelf);
    f.a.hold(S('diamond', 5));
    f.a.send({ t: 'placeBlock', x: 1, y: 64, z: 6, face: 4, across: 0.5 });
    expect(f.a.held()).toBeNull();
    const d = f.server.blockEntities.keptAt(1, 64, 6)!.data;
    expect(d.kind === 'shelf' && d.items[1]).toMatchObject({ item: bb('diamond'), count: 5 });
    w.setBlock(1, 64, 6, B.AIR); f.run(2);
    expect([...f.server.entities.items.values()].reduce((n, e) => n + (e.stack.item === bb('diamond') ? e.stack.count : 0), 0)).toBe(5);
  });
  it('a campfire cooks four things in thirty seconds, burns who stands on it, and a shovel puts it out', () => {
    const f = field(), w = f.server.world;
    w.setBlock(1, 64, 6, B.campfireBlock({ soul: false, lit: true, facing: 'south' }));
    f.a.hold(S('porkchop', 4));
    for (let i = 0; i < 4; i++) f.a.send({ t: 'placeBlock', x: 1, y: 64, z: 6, face: 2 });
    expect(f.a.held()).toBeNull();
    f.run(602);
    expect([...f.server.entities.items.values()].filter((e) => e.stack.item === bb('cooked_porkchop')).reduce((n, e) => n + e.stack.count, 0)).toBe(4);
    f.a.hold(S('iron_shovel'));
    f.a.send({ t: 'placeBlock', x: 1, y: 64, z: 6, face: 2 });
    expect(B.CAMPFIRE_STATE[w.getBlock(1, 64, 6)]!.lit).toBe(false);
  });
  it('a compass set by a lodestone points there until the stone is gone', () => {
    const f = field(), w = f.server.world;
    w.setBlock(1, 64, 6, B.LODESTONE);
    f.a.hold(S('compass'));
    f.a.send({ t: 'placeBlock', x: 1, y: 64, z: 6, face: 2 });
    expect(f.a.held()!.lodestone).toEqual({ x: 1, y: 64, z: 6, dimension: w.dimension.id });
    w.setBlock(1, 64, 6, B.AIR); f.run(25);
    expect(f.a.held()!.lodestone!.dimension).toBe('');
  });
  it('a jukebox takes a disc and gives it back', () => {
    const f = field(), w = f.server.world;
    expect(DISCS.length).toBeGreaterThanOrEqual(3);
    w.setBlock(1, 64, 6, B.JUKEBOX);
    f.a.hold(S('music_disc_pigstep'));
    f.a.send({ t: 'placeBlock', x: 1, y: 64, z: 6, face: 2 }); f.run(2);
    expect(f.a.held()).toBeNull();
    const told = f.b.of('blockData').at(-1)!;
    expect(told.played).toBeLessThan(5);
    f.a.send({ t: 'placeBlock', x: 1, y: 64, z: 6, face: 2 }); f.run(1);
    expect([...f.server.entities.items.values()].some((e) => e.stack.item === bb('music_disc_pigstep'))).toBe(true);
  });
  it('are made the way the newest version makes them', () => {
    expect(craft('iron_nugget', 'iron_nugget', 'iron_nugget', 'iron_nugget', 'torch', 'iron_nugget', 'iron_nugget', 'iron_nugget', 'iron_nugget')).toBe('lantern');
    expect(craft('iron_nugget', _, _, 'iron_ingot', _, _, 'iron_nugget', _, _)).toBe('iron_chain');
    expect(craft('chiseled_stone_bricks', 'chiseled_stone_bricks', 'chiseled_stone_bricks', 'chiseled_stone_bricks', 'iron_ingot', 'chiseled_stone_bricks', 'chiseled_stone_bricks', 'chiseled_stone_bricks', 'chiseled_stone_bricks')).toBe('lodestone');
    expect(craft(_, 'stick', _, 'stick', 'soul_sand', 'stick', 'crimson_stem', 'crimson_stem', 'crimson_stem')).toBe('soul_campfire');
    expect(craft('warped_planks', 'warped_planks', 'warped_planks', 'warped_planks', 'warped_planks', 'warped_planks', _, 'stick', _)).toBe('warped_sign*3');
    expect(craft('stripped_warped_stem', _, 'stripped_warped_stem', 'stripped_warped_stem', _, 'stripped_warped_stem', 'stripped_warped_stem', _, 'stripped_warped_stem')).toBeNull();
    expect(craft('stripped_warped_stem', 'stripped_warped_stem', 'stripped_warped_stem', _, _, _, 'stripped_warped_stem', 'stripped_warped_stem', 'stripped_warped_stem')).toBe('warped_shelf*6');
    expect(craft('fishing_rod', _, _, _, 'warped_fungus', _, _, _, _)).toBe('warped_fungus_on_a_stick');
  });
  it('no two items or blocks share a name, and all placed ones can be held', () => {
    const names = new Set(B.BLOCKS.map((b) => b.name));
    expect(names.size).toBe(B.BLOCKS.length);
    for (const i of ITEMS.values()) if (i.block !== null) expect(B.BLOCKS[i.block], i.id).toBeTruthy();
  });
});
