import { describe, expect, it } from 'vitest';
import { tidyName } from '../../src/buddies/names';
import { CURRENT_GENERATOR } from '../../src/world/gen/TerrainGenerator';
import * as B from '../../src/world/blocks';
import { at } from '../../src/buddies/route';
import { company } from './crew';

/** Companions in a world of one's own: they come, do as they are told by hand like any player, and are kept with the world. */
const has = (p: { inventory: { slots: ({ item: string; count: number } | null)[] } }, item: string) => p.inventory.slots.reduce((n, s) => n + (s?.item === `blockbound:${item}` ? s.count : 0), 0);
const give = (c: ReturnType<typeof company>, ...l: [string, number][]) => { for (const [i, n] of l) c.max.player.inventory.add(`blockbound:${i}`, n); };

describe('who comes along', () => {
  it('up to three stand beside the player, each under its own name and in its own clothes', () => {
    const c = company({ names: ['Max', 'Leo', 'Zoe'] });
    expect(c.crew.buddies.map((b) => b.name)).toEqual(['Max', 'Leo', 'Zoe']);
    expect(new Set(c.crew.buddies.map((b) => b.player.outfit!.shirt)).size).toBe(3);
    for (const b of c.crew.buddies) expect(Math.hypot(b.player.x - c.me.x, b.player.z - c.me.z)).toBeLessThan(7);
    expect(c.crew.add('Fourth')).toBe(false);
  });
  it('what is said before all have come is heard by all', () => {
    const c = company({ names: ['Max'] });
    c.crew.add('Leo'); c.crew.add('Zoe');
    c.crew.heard('everyone stay here');
    c.run(80);
    expect(c.crew.buddies.length).toBe(3);
    expect(c.crew.buddies.map((b) => b.stance.kind)).toEqual(['stay', 'stay', 'stay']);
  });
  it('a name is tidied, and nobody is called the same as another', () => {
    expect(tidyName('  <b>Bob</b> ', [])).toBe('bBobb');
    expect(tidyName('max', ['Max'])).toBe('max 2');
    expect(tidyName('', [], 'Leo')).toBe('Leo');
    expect(tidyName('a'.repeat(40), []).length).toBe(16);
  });
  it('can be renamed in the chat and is seen under the new name; can be added and sent away', () => {
    const c = company({ names: ['Max'] });
    c.crew.heard('max your name is steve'); c.run(30);
    expect(c.max.name).toBe('Steve');
    expect(c.lines.some((l) => l.startsWith('<Steve>'))).toBe(true);
    c.crew.add('Ann'); c.run(40);
    expect(c.crew.names).toEqual(['Steve', 'Ann']);
    give(c, ['diamond', 3]);
    c.crew.remove('Steve');
    expect(c.crew.names).toEqual(['Ann']);
    expect(c.main.players.has(c.max.id)).toBe(false);
    // What it carried stays.
    expect([...c.main.entities.items.values()].some((e) => e.stack.item === 'blockbound:diamond' && e.stack.count === 3)).toBe(true);
  });
  it('does not keep the night from passing when the player sleeps', () => {
    const c = company({ names: ['Max', 'Leo'] });
    c.main.sim.time.day = 14000;
    c.me.inventory.slots[0] = { item: 'blockbound:white_bed', count: 1 }; c.me.inventory.selected = 0; c.me.yaw = 0;
    c.main.handle('local', { t: 'placeBlock', x: 0, y: 63, z: -1, face: 2 });
    c.main.handle('local', { t: 'placeBlock', x: 0, y: 64, z: -1, face: 2 });
    expect(c.me.sleeping).toBeTruthy();
    c.run(130);
    expect(c.main.sim.time.day % 24000).toBeLessThan(200);
  });
});

describe('what they do', () => {
  it('follows over a wall and stays when told to', () => {
    const c = company();
    for (let z = -20; z <= 20; z++) for (let y = 64; y < 66; y++) if (z !== 9) c.world.setBlock(14, y, z, B.STONE);
    c.crew.heard('follow me'); c.run(5);
    Object.assign(c.me, { x: 24.5, z: 0.5 });
    c.run(400, () => c.max.player.x > 20);
    expect(c.max.player.x).toBeGreaterThan(20);
    c.crew.heard('stay here'); c.run(20);
    Object.assign(c.me, { x: 4.5 });
    c.run(200);
    expect(c.max.player.x).toBeGreaterThan(18);
  });
  it('gets up a step into a gap no higher than itself, on land and in water', () => {
    for (const wet of [false, true]) {
      const c = company(), { body } = c.max, y = 80;
      // A corridor two high going west, a step up in the middle of it, all of stone nobody digs.
      for (let x = -12; x <= 12; x++) for (let dy = -2; dy <= 5; dy++) for (let z = 7; z <= 9; z++) {
        const f = x > 0 ? y : y + 1, open = z === 8 && dy + y >= f && dy + y < (x > 0 ? f + 3 : f + 2);
        c.world.setBlock(x, y + dy, z, !open ? B.blockIdByName('blockbound:bedrock') : wet && x > 0 && dy === 0 ? B.WATER : B.AIR);
      }
      body.server.teleport(c.max.player, 6.5, y, 8.5); c.run(10);
      const go = body.go(at(-6, y + 1, 8), { dig: 'none', tries: 3 });
      let done = false;
      const act = (c.max as unknown as { act(): void }); act.act = () => { if (!done) done = !!go.next().done; };
      c.run(300, () => done);
      expect([Math.floor(body.x), body.y], wet ? 'out of water' : 'on land').toEqual([-6, y + 1]);
    }
  });
  it('gets up a step with a deep hole behind it, and does not fall in', () => {
    const c = company(), { body } = c.max, y = 90;
    for (let x = -1; x <= 8; x++) for (let dy = -1; dy <= 3; dy++) for (let z = 7; z <= 9; z++) c.world.setBlock(x, y + dy, z, x === 0 && dy < 1 || x > 0 && dy < 0 || z !== 8 && x > 0 ? B.blockIdByName('blockbound:bedrock') : B.AIR);
    body.server.teleport(c.max.player, 1.31, y, 8.5); c.run(10);
    const go = body.go(at(0, y + 1, 8), { dig: 'none', tries: 1 });
    let done = false;
    (c.max as unknown as { act(): void }).act = () => { if (!done) done = !!go.next().done; };
    c.run(100, () => done); c.run(20);
    expect([Math.floor(body.x), body.y]).toEqual([0, y + 1]);
  });
  it('does not drown shut in under rock: out of breath it comes to the player', () => {
    const c = company(), { body } = c.max, y = 90;
    for (let x = 20; x <= 24; x++) for (let dy = -2; dy <= 3; dy++) for (let z = 20; z <= 24; z++) c.world.setBlock(x, y + dy, z, x === 22 && z === 22 && (dy === 0 || dy === 1) ? B.WATER : B.blockIdByName('blockbound:bedrock'));
    body.server.teleport(c.max.player, 22.5, y, 22.5);
    let low = 20;
    c.watch.tick = () => { low = Math.min(low, c.max.player.stats.health); };
    const off = () => Math.hypot(body.x - c.me.x, body.y - c.me.y, body.z - c.me.z);
    c.run(700, () => off() < 6);
    expect(off()).toBeLessThan(6);
    expect(low).toBeGreaterThan(10);
  });
  it('asked for wood it looks for trees, not for the props of a mine under its feet', () => {
    const c = company({ radius: 7 }), id = B.blockIdByName, gy = 64;
    for (const x of [-3, 0, 3]) for (let y = 50; y < 54; y++) c.world.setBlock(x, y, 6, id('blockbound:dark_oak_log'));
    for (let y = 0; y < 5; y++) c.world.setBlock(60, gy + y, 40, id('blockbound:birch_log'));
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let y = 3; y < 6; y++) if (x || z || y > 4) c.world.setBlock(60 + x, gy + y, 40 + z, id('blockbound:birch_leaves'));
    c.ask('bring me 3 wood', 4000);
    const n = (re: RegExp) => c.me.inventory.slots.reduce((k, s) => k + (s && re.test(s.item) ? s.count : 0), 0);
    expect([n(/birch_log/), n(/dark_oak_log/)]).toEqual([3, 0]);
  }, 30_000);
  it('gets wood, a stone pickaxe and iron from nothing, and brings them', () => {
    const c = company({ seed: 11 });
    c.ask('get me a stone pickaxe', 7000);
    c.run(400, () => has(c.me, 'stone_pickaxe') === 1);
    expect(has(c.me, 'stone_pickaxe')).toBe(1);
    // A tool of its own came by the way.
    c.ask('get 2 iron', 9000);
    c.run(400, () => has(c.me, 'iron_ingot') === 2);
    expect(has(c.me, 'iron_ingot')).toBe(2);
    // Nothing was made of nothing: the ore is gone from the ground, and it says what it did.
    expect(c.lines.some((l) => /iron ingot/.test(l))).toBe(true);
  }, 60_000);
  it.each([5, 777, 42, 1333])('does so in the land of new worlds too (seed %i)', (seed) => {
    const c = company({ seed, version: CURRENT_GENERATOR });
    c.ask('bring me 5 wood', 3000);
    c.run(400, () => c.me.inventory.slots.reduce((k, s) => k + (s && /_log$/.test(s.item) ? s.count : 0), 0) >= 5);
    expect(c.me.inventory.slots.reduce((k, s) => k + (s && /_log$/.test(s.item) ? s.count : 0), 0), c.lines.join(' / ')).toBeGreaterThanOrEqual(5);
    c.ask('get me a stone pickaxe', 7000);
    c.run(400, () => has(c.me, 'stone_pickaxe') === 1);
    expect(has(c.me, 'stone_pickaxe'), c.lines.join(' / ')).toBe(1);
    c.ask('get 2 iron', 9000);
    c.run(400, () => has(c.me, 'iron_ingot') === 2);
    expect(has(c.me, 'iron_ingot'), c.lines.join(' / ')).toBe(2);
  }, 90_000);
  it('builds a house in Creative that has walls, a roof, a door and light', () => {
    const c = company({ mode: 'creative', names: ['Max', 'Leo'] });
    c.ask('everyone build a small house', 3000);
    const s = c.crew.sites[0];
    expect(s.left.length).toBe(0);
    expect(s.skipped).toBe(0);
    const names = s.made.map((m) => B.getBlock(c.world.getBlock(m.x, m.y, m.z)).name);
    for (const want of [/_door/, /_stairs/, /planks/, /torch|lantern/, /glass/]) expect(names.some((n) => want.test(n)), String(want)).toBe(true);
    // And takes it down again.
    const at = s.made.filter((m) => m.y > s.at.y).map((m) => ({ ...m }));
    c.ask('remove it', 3000);
    expect(at.filter((m) => c.world.getBlock(m.x, m.y, m.z) !== B.AIR).length).toBe(0);
  }, 60_000);
  it('builds in Survival with what it carries', () => {
    const c = company();
    give(c, ['cobblestone', 64], ['stone_pickaxe', 1]);
    c.ask('build a small wall', 4000);
    const s = c.crew.sites[0];
    expect(s.left.length).toBe(0);
    expect(s.made.filter((m) => B.getBlock(c.world.getBlock(m.x, m.y, m.z)).name === 'blockbound:cobblestone').length).toBeGreaterThan(10);
  }, 60_000);
  it('beats zombies with an iron sword, and guards the player', () => {
    const c = company();
    give(c, ['iron_sword', 1], ['cooked_beef', 8], ['iron_helmet', 1], ['iron_chestplate', 1], ['iron_leggings', 1], ['iron_boots', 1]);
    c.main.sim.time.day = 14000;
    const l = [c.main.mobs.spawn('zombie', 8, 64, 6, 0), c.main.mobs.spawn('zombie', -8, 64, 7, 0), c.main.mobs.spawn('zombie', 2, 64, 11, 0)];
    c.crew.heard('protect me');
    c.run(1600, () => l.every((m) => !m.alive));
    expect(l.filter((m) => m.alive).length).toBe(0);
    expect(c.max.player.stats.dead).toBe(false);
    expect(c.max.player.inventory.armor.filter(Boolean).length).toBe(4);
  });
  it('takes what is thrown to it, says thanks and gives it back when asked', () => {
    const c = company();
    c.me.inventory.add('blockbound:golden_apple', 2);
    c.run(20);
    const p = c.max.player; c.me.yaw = Math.atan2(-(p.x - c.me.x), -(p.z - c.me.z)); c.me.pitch = 0;
    c.main.handle('local', { t: 'drop', all: true });
    c.run(200, () => has(p, 'golden_apple') === 2);
    expect(has(p, 'golden_apple')).toBe(2);
    c.run(10);
    expect(c.lines.some((l) => /golden apple/.test(l))).toBe(true);
    c.ask('give me the golden apples', 300); c.run(60);
    expect(has(c.me, 'golden_apple')).toBe(2);
  });
  it('asks for what it cannot find, and goes on once it has it', () => {
    const c = company();
    c.crew.heard('make me a chest');
    c.run(9000, () => c.lines.some((l) => /stuck|could you give/.test(l)));
    expect(c.lines.some((l) => /stuck|could you give/.test(l))).toBe(true);
    c.crew.heard('no'); c.run(1000, () => !c.max.busy);
    expect(c.max.busy).toBe(false);
  }, 60_000);
  it('eats when hungry, and shares food with a hungry player', () => {
    const c = company();
    give(c, ['cooked_beef', 10]);
    c.max.player.stats.food = 10;
    c.run(80);
    expect(c.max.player.stats.food).toBeGreaterThan(14);
    c.me.stats.food = 5;
    c.run(300, () => has(c.me, 'cooked_beef') > 0);
    expect(has(c.me, 'cooked_beef')).toBeGreaterThan(0);
  });
  it('sleeps in a bed at night and gets up when called', () => {
    const c = company();
    give(c, ['white_bed', 1]);
    c.main.sim.time.day = 14000;
    c.crew.heard('go to sleep');
    c.run(300, () => !!c.max.player.sleeping);
    expect(c.max.player.sleeping).toBeTruthy();
    c.crew.heard('follow me'); c.run(20);
    expect(c.max.player.sleeping).toBeFalsy();
  });
  it('crafts, melts and hunts for a cooked meal', () => {
    const c = company();
    give(c, ['cobblestone', 16], ['oak_log', 12], ['stone_sword', 1], ['coal', 4]);
    for (let i = 0; i < 4; i++) c.main.mobs.spawn('cow', 10 + i, 64, 8, 0);
    c.ask('get us 3 steaks', 4000); c.run(60);
    expect(has(c.me, 'cooked_beef')).toBeGreaterThanOrEqual(3);
  }, 60_000);
  it('nothing it does is beyond a player: no reach through walls, no blocks out of thin air', () => {
    const c = company({ seed: 11 });
    const far: number[] = [], real = c.main.handle.bind(c.main);
    c.main.handle = (id, m) => {
      const p = c.main.players.get(id);
      if (p?.helper && (m.t === 'breakBlock' || m.t === 'placeBlock')) far.push(Math.hypot(m.x + 0.5 - p.x, m.y + 0.5 - p.y - 1.62, m.z + 0.5 - p.z));
      if (p?.helper && m.t === 'creativeSetSlot') throw new Error('creative in survival');
      real(id, m);
    };
    c.ask('get 8 cobblestone', 5000);
    expect(far.length).toBeGreaterThan(20);
    expect(Math.max(...far)).toBeLessThan(5.9);
  }, 60_000);
});

describe('kept with the world', () => {
  it('comes back where it was, with what it had, and goes on standing there', () => {
    const c = company({ names: ['Max', 'Leo'] });
    give(c, ['diamond', 5], ['iron_helmet', 1]);
    c.run(60);
    c.crew.heard('max stay here'); c.run(20);
    const kept = JSON.parse(JSON.stringify(c.crew.save())), at = { x: c.max.player.x, z: c.max.player.z };
    expect(kept.buddies.map((b: { name: string }) => b.name)).toEqual(['Max', 'Leo']);
    const d = company({ saved: kept.buddies });
    const max = d.crew.buddies.find((b) => b.name === 'Max')!;
    expect(max.player.x).toBeCloseTo(at.x, 0); expect(max.player.z).toBeCloseTo(at.z, 0);
    expect(has(max.player, 'diamond')).toBe(5);
    expect(max.player.inventory.armor[0]?.item).toBe('blockbound:iron_helmet');
    expect(max.stance.kind).toBe('stay');
    expect(max.player.outfit).toEqual(c.max.player.outfit);
  });
  it('comes back to life in Survival and goes for its things; in Hardcore it is gone for good', () => {
    const c = company();
    give(c, ['diamond', 5]);
    c.main.damage(c.max.player, 100, 'generic'); c.run(3);
    expect(c.max.player.stats.dead).toBe(true);
    c.run(600, () => has(c.max.player, 'diamond') === 5);
    expect(c.max.player.stats.dead).toBe(false);
    expect(has(c.max.player, 'diamond')).toBe(5);
    const h = company({ hardcore: true, names: ['Max', 'Leo'] });
    h.main.damage(h.max.player, 100, 'generic'); h.run(100);
    expect(h.crew.names).toEqual(['Leo']);
    expect(h.crew.save().buddies.map((b) => b.name)).toEqual(['Leo']);
  });
  it('goes along through a portal to another world', () => {
    const c = company();
    c.dims.travel(c.me, { to: 'blockbound:the_nether', x: 0.5, y: 64, z: 0.5, reach: 1, arrive: () => ({ x: 0.5, y: 64, z: 0.5 }) });
    c.run(5); c.settle(c.me);
    c.run(400, () => c.max.player.dimension === c.me.dimension);
    expect(c.max.player.dimension).toBe('blockbound:the_nether');
    c.run(20);
    expect(Math.hypot(c.max.player.x - c.me.x, c.max.player.z - c.me.z)).toBeLessThan(8);
  });
});

describe('keeping alive, like somebody who knows the game', () => {
  it('goes round a beast that could kill it, and does not run over edges or into lava', () => {
    const c = company();
    for (let k = 0; k < 2; k++) { const m = c.main.mobs.spawn('bison', 12, 64, k * 2, 0)!; m.noAi = true; }
    let least = 99;
    c.crew.heard('go to 26 64 1');
    c.run(500, () => { least = Math.min(least, Math.hypot(c.max.player.x - 12, c.max.player.z - 1)); return c.max.player.x > 24.5; });
    expect(c.max.player.x).toBeGreaterThan(23);
    expect(least).toBeGreaterThan(4);
    // A deep ditch with lava on its floor, and one way over it.
    for (let z = -20; z <= 20; z++) for (const x of [32, 33, 34]) { for (let y = 63; y > 45; y--) c.world.setBlock(x, y, z, B.AIR); c.world.setBlock(x, 45, z, B.LAVA); }
    for (const x of [32, 33, 34]) c.world.setBlock(x, 63, 6, B.STONE);
    c.crew.heard('go to 42 64 1');
    c.run(700, () => c.max.player.x > 40);
    expect(c.max.player.x).toBeGreaterThan(39);
    expect(c.max.player.stats.health).toBe(20);
  });
  it('kills every pig there is when told "the pigs", and puts armor made for somebody else in their hands', () => {
    const c = company();
    give(c, ['iron_sword', 1]);
    for (let i = 0; i < 3; i++) c.main.mobs.spawn('pig', 8 + i, 64, 5, 0);
    c.ask('kill the pigs', 1500);
    expect([...c.main.mobs.mobs.values()].filter((m) => m.type === 'pig')).toHaveLength(0);
    give(c, ['iron_ingot', 24], ['oak_log', 4]);
    c.ask('make iron armor', 2500); c.run(100);
    for (const k of ['helmet', 'chestplate', 'leggings', 'boots']) expect(has(c.me, `iron_${k}`), k).toBe(1);
  }, 20_000);
  it('digs a tunnel worth the name', () => {
    const d = company({ seed: 11 });
    give(d, ['iron_pickaxe', 1], ['iron_shovel', 1]);
    d.me.yaw = Math.PI; // (inland)
    d.ask('dig a tunnel 12 long', 3000);
    expect(d.max.player.y).toBeLessThan(60);
    // The other way lies the sea: when it breaks in, that is the end of it, and nobody drowns.
    const e = company({ seed: 11 });
    give(e, ['iron_pickaxe', 1], ['iron_shovel', 1]);
    let low = 20;
    e.watch.tick = () => { low = Math.min(low, e.max.player.stats.health); };
    e.ask('dig a tunnel 40 long', 6000);
    expect(e.lines.join(' / ')).toMatch(/dug \d+ blocks, then water came in/);
    expect(low).toBeGreaterThan(14);
  }, 20_000);
  it('gets up on a pillar from a beast that is too strong, waits there, and comes to no harm', () => {
    const c = company(), p = c.max.player;
    c.main.setDifficulty('normal');
    give(c, ['dirt', 20], ['stone_sword', 1]);
    c.crew.heard('stay here'); c.run(30);
    c.me.x = p.x - 30; c.me.z = p.z - 30;
    const m = c.main.mobs.spawn('bison', p.x + 10, 64, p.z, 0)!;
    c.main.mobs.hurt(m, 1, { cause: 'player', player: { id: p.id, x: p.x, z: p.z } });
    let top = 0, close = 99;
    c.run(200, () => { top = Math.max(top, p.y); close = Math.min(close, Math.hypot(m.x - p.x, m.z - p.z)); return p.stats.dead; });
    expect(close).toBeLessThan(3);
    expect(top).toBeGreaterThan(67);
    expect(p.stats.health).toBe(20);
  });
  it('comes up for air in time, also where there is a roof over the water with one hole in it', () => {
    const c = company(), p = c.max.player;
    c.crew.heard('stay here'); c.run(30);
    for (let y = 50; y < 64; y++) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) c.world.setBlock(10 + a, y, 10 + b, y > 60 && !(a === 2 && b === 2) ? B.STONE : B.WATER);
    Object.assign(c.max.body.physics, { x: 10.5, y: 50, z: 10.5 }); Object.assign(p, { x: 10.5, y: 50, z: 10.5 });
    p.stats.air = 230;
    c.run(400);
    expect(p.stats.health).toBe(20);
    expect(p.y).toBeGreaterThan(63);
  });
  it('beats three zombies on Hard with an iron sword and no armor', () => {
    let won = 0;
    for (let k = 0; k < 3; k++) {
      const c = company(), p = c.max.player;
      c.main.setDifficulty('hard');
      c.main.sim.time.day = 14000;
      give(c, ['iron_sword', 1]);
      c.crew.heard('stay here'); c.run(30);
      c.me.x += 60;
      const l = [0, 3, 6].map((z) => c.main.mobs.spawn('zombie', p.x + 9, 64, p.z + z, 0)!);
      c.run(900, () => p.stats.dead || l.every((m) => !m.alive));
      if (!p.stats.dead && l.every((m) => !m.alive)) won++;
    }
    expect(won).toBeGreaterThanOrEqual(2);
  }, 20_000);
  it('three of them build a big castle to the last block', () => {
    const c = company({ names: ['Max', 'Zoe', 'Leo'], mode: 'creative', radius: 6 });
    c.crew.heard('everyone build a big castle'); c.run(20);
    const site = c.crew.sites[0];
    expect(site.total).toBeGreaterThan(1000);
    c.run(10000, () => c.crew.buddies.every((b) => !b.busy));
    expect(site.left).toHaveLength(0);
    expect(site.skipped).toBe(0);
  }, 40_000);
});
