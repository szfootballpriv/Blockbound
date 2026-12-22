import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOBS, WOLF_VARIANTS, itemActsOnMob, wolfVariantFor } from '../../src/mobs/defs';
import { groupSize, spawnsOn } from '../../src/server/mobs/spawner';
import { buildModel } from '../../src/engine/mobs/model';
import { wolfModel } from '../../src/engine/mobs/wolf';
import type { Mob } from '../../src/server/mobs/Mob';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup(gameMode: 'survival' | 'creative' = 'survival') {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: 11, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  const sent: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode, send: (m) => sent.push(m) });
  p.onGround = true;
  server.addPlayer(p);
  const hold = (item: string | null, count = 1) => { p.inventory.setSlot(0, item ? { item: `blockbound:${item}`, count } : null); p.inventory.select(0); };
  const use = (m: Mob) => server.interactEntity(p, m.id);
  const pet = (x: number, z: number) => { const m = server.mobs.spawn('wolf', x, 64, z); server.mobs.tame(m, 'p'); return m; };
  return { world, server, p, sent, hold, use, pet };
}
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { each?.(); s.tick(); } };
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('taming', () => {
  it('a bone tames a wild wolf about one time in three, using up a bone each try', () => {
    let tamed = 0, bones = 0;
    const { server, p, hold, use } = setup();
    for (let i = 0; i < 300; i++) {
      const m = server.mobs.spawn('wolf', 1.5, 64, 0.5);
      hold('bone', 1);
      expect(use(m)).toBe(true);
      if (!p.inventory.slots[0]) bones++;
      if (m.tame) {
        tamed++;
        expect([m.owner, m.health, m.maxHealth, m.orderedToSit, m.collar]).toEqual(['p', 40, 40, true, 'red']);
      } else expect(m.maxHealth).toBe(8);
      server.mobs.remove(m);
    }
    expect(bones).toBe(300);
    expect(tamed / 300).toBeGreaterThan(0.24);
    expect(tamed / 300).toBeLessThan(0.43);
  });

  it('an angry wolf refuses bones; creative keeps the bone', () => {
    const { server, p, hold, use } = setup('creative');
    const m = server.mobs.spawn('wolf', 1.5, 64, 0.5);
    m.angerTime = 100; m.angryAt = 'p';
    hold('bone', 3);
    expect(use(m)).toBe(false);
    m.angerTime = 0;
    use(m);
    expect(p.inventory.slots[0]?.count).toBe(3);
  });

  it('only its owner makes it sit and stand, dyes its collar; meat heals it by twice its nutrition', () => {
    const { server, p, hold, use, pet } = setup();
    const m = pet(1.5, 0.5);
    ticks(server, 5);
    expect(m.sitting).toBe(true);
    hold(null);
    use(m); ticks(server, 2);
    expect([m.orderedToSit, m.sitting]).toEqual([false, false]);
    hold('blue_dye', 2);
    use(m);
    expect([m.collar, p.inventory.slots[0]?.count]).toEqual(['blue', 1]);
    use(m); // the same colour again: nothing to dye, so it sits
    expect([p.inventory.slots[0]?.count, m.orderedToSit]).toEqual([1, true]);
    m.health = 10;
    hold('beef', 2);
    use(m);
    expect([m.health, p.inventory.slots[0]?.count]).toEqual([16, 1]);
    m.owner = 'someone else';
    const was = m.orderedToSit;
    hold(null);
    expect(use(m)).toBe(false);
    expect(m.orderedToSit).toBe(was);
  });

  it('the client knows which clicks act on a wolf', () => {
    expect(itemActsOnMob('blockbound:bone', 'wolf', {})).toBe(true);
    expect(itemActsOnMob('blockbound:bone', 'wolf', { angry: true })).toBe(false);
    expect(itemActsOnMob(null, 'wolf', { tame: true, ownedByMe: true })).toBe(true);
    expect(itemActsOnMob(null, 'wolf', { tame: true, ownedByMe: false })).toBe(false);
    expect(itemActsOnMob('blockbound:stone', 'cow', {})).toBe(false);
  });
});

describe('a pet wolf', () => {
  it('follows its owner, stays when told to sit, and teleports when left far behind', () => {
    const { server, p, pet } = setup();
    const m = pet(1.5, 0.5), sitter = pet(-1.5, 0.5);
    m.orderedToSit = false;
    p.x = 11.5;
    ticks(server, 120);
    expect(dist(m, p)).toBeLessThan(5);
    expect(dist(sitter, { x: -1.5, z: 0.5 })).toBeLessThan(0.5);
    p.x = -30.5; p.z = -20.5;
    ticks(server, 15);
    expect(dist(m, p)).toBeLessThan(5);
    expect(m.y).toBe(64);
    expect(dist(sitter, { x: -1.5, z: 0.5 })).toBeLessThan(0.5);
  });

  it('joins its owner’s fights, but never against the owner or the owner’s other pets', () => {
    const { server, pet } = setup();
    const m = pet(2.5, 2.5), other = pet(3.5, 2.5);
    m.orderedToSit = other.orderedToSit = false;
    const cow = server.mobs.spawn('cow', 5.5, 64, 2.5);
    cow.noAi = true;
    server.mobs.hurt(cow, 1, { cause: 'player', player: { id: 'p', x: 0.5, z: 0.5 } });
    server.mobs.noteFight('p', 'hit', cow);
    ticks(server, 100);
    expect(cow.alive).toBe(false);
    // Hit by its owner, or by a housemate: no revenge.
    server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: 0.5, z: 0.5 } });
    ticks(server, 5);
    expect(m.target).toBeNull();
    server.mobs.hurt(m, 1, { cause: 'mob', mob: other });
    server.mobs.noteFight('p', 'hit', other);
    ticks(server, 5);
    expect([m.target, other.target]).toEqual([null, null]);
  });

  it('defends its owner from a mob that hurt them', () => {
    const { server, pet } = setup();
    const m = pet(2.5, 2.5);
    m.orderedToSit = false;
    const z = server.mobs.spawn('husk', 6.5, 64, 2.5);
    z.noAi = true;
    server.mobs.noteFight('p', 'hurtBy', z);
    ticks(server, 60);
    expect(z.health).toBeLessThan(20);
    expect(m.target).toBe(`mob:${z.id}`);
  });

  it('breeds only when both are tame; the pup has the owner, 40 health and a parent’s coat', () => {
    const { server, pet } = setup();
    const wildA = server.mobs.spawn('wolf', 1.5, 64, 0.5), wildB = server.mobs.spawn('wolf', 2.5, 64, 0.5);
    wildA.inLove = wildB.inLove = 600;
    expect(server.mobs.canMate(wildA, wildB)).toBe(false);
    const a = pet(1.5, 0.5), b = pet(2.5, 0.5);
    a.variant = 'rusty'; b.variant = 'ashen'; a.collar = 'red'; b.collar = 'yellow';
    a.inLove = b.inLove = 600;
    const pup = server.mobs.breed(a, b)!;
    expect([pup.owner, pup.baby, pup.health, pup.collar]).toEqual(['p', true, 40, 'orange']);
    expect(['rusty', 'ashen']).toContain(pup.variant);
  });

  it('keeps its owner, collar, coat, health and orders through a save', () => {
    const { server, pet } = setup();
    const m = pet(1.5, 0.5);
    m.collar = 'lime'; m.variant = 'striped'; m.health = 33;
    const l = server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect([l.owner, l.orderedToSit, l.collar, l.variant, l.health, l.maxHealth]).toEqual(['p', true, 'lime', 'striped', 33, 40]);
    const wild = server.mobs.load({ ...server.mobs.spawn('wolf', 1, 64, 1).save(), variant: 'nonsense', owner: 5 as never })!;
    expect([wild.owner, wild.variant, wild.maxHealth]).toEqual([null, 'pale', 8]);
  });
});

describe('a wild wolf', () => {
  it('hunts sheep but leaves cows and calm players alone', () => {
    const { server } = setup();
    server.mobs.spawn('wolf', 2.5, 64, 2.5);
    const sheep = server.mobs.spawn('sheep', 6.5, 64, 2.5), cow = server.mobs.spawn('cow', 2.5, 64, 5.5);
    ticks(server, 300);
    expect(sheep.alive).toBe(false);
    expect(cow.health).toBe(10);
    expect(server.players.get('p')!.stats.health).toBe(20);
  });

  it('turns on a player who hits it with its whole pack, growls, and calms down in the end', () => {
    const { server, p } = setup();
    const a = server.mobs.spawn('wolf', 3.5, 64, 0.5), b = server.mobs.spawn('wolf', 5.5, 64, 3.5);
    server.mobs.hurt(a, 1, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } });
    ticks(server, 3);
    expect([a.target, b.target]).toEqual(['p', 'p']);
    expect([a.angry, b.angry]).toEqual([true, true]);
    ticks(server, 60);
    expect(p.stats.health).toBeLessThan(20);
    p.gameMode = 'creative'; // out of reach
    ticks(server, 800);
    expect([a.angry, b.angry, a.target]).toEqual([false, false, null]);
  });

  it('chases skeletons, which run from it', () => {
    const { server } = setup();
    const s = server.mobs.spawn('skeleton', 6.5, 64, 6.5);
    s.setEquip('head', { item: 'blockbound:iron_helmet', count: 1 });
    const w = server.mobs.spawn('wolf', 2.5, 64, 6.5);
    let chased = false, fled = false;
    const x0 = s.x, z0 = s.z;
    ticks(server, 200, () => { if (w.target === `mob:${s.id}`) chased = true; if (dist(s, { x: x0, z: z0 }) > 3) fled = true; });
    expect([chased, fled]).toEqual([true, true]);
  });

  it('shakes itself dry after a swim', () => {
    const { server, sent } = setup();
    const m = server.mobs.spawn('wolf', 2.5, 64, 2.5);
    m.wet = true;
    ticks(server, 200);
    expect(sent.some((x) => x.t === 'mobEvent' && x.id === m.id && x.event === 'shake')).toBe(true);
    expect(m.wet).toBe(false);
  });
});

describe('wolf spawning and looks', () => {
  it('has a coat per biome, spawns on its own blocks and in its biome’s pack sizes', () => {
    expect(['forest', 'taiga', 'snowy_taiga', 'sparse_jungle', 'savanna_plateau', 'wooded_badlands', 'plains'].map(wolfVariantFor))
      .toEqual(['woods', 'pale', 'ashen', 'rusty', 'spotted', 'striped', 'pale']);
    for (const id of [B.GRASS_BLOCK, B.SNOW_BLOCK, B.PODZOL, B.COARSE_DIRT]) expect(spawnsOn('wolf', id)).toBe(true);
    expect(spawnsOn('wolf', B.STONE)).toBe(false);
    expect(spawnsOn('cow', B.PODZOL)).toBe(false);
    const sizes = new Set<number>();
    for (let i = 0; i < 200; i++) sizes.add(groupSize(['wolf', 8, 4, 8], Math.random));
    expect([...sizes].sort()).toEqual([4, 5, 6, 7, 8]);
    expect(groupSize(['pig', 10], Math.random)).toBe(4);
    expect(MOBS.wolf.maxHealth).toBe(8);
  });

  it('every coat and mood packs onto the same texture layout, so one shape fits all skins', () => {
    const base = buildModel(wolfModel('pale', false));
    const uv = [...base.geometry.getAttribute('uv').array];
    const seen = new Set<string>();
    for (const v of WOLF_VARIANTS) for (const angry of [false, true]) {
      const m = buildModel(wolfModel(v, angry));
      expect([...m.geometry.getAttribute('uv').array]).toEqual(uv);
      seen.add(Array.from(m.texture.image.data as Uint8Array).join());
    }
    expect(seen.size).toBe(18);
  });
});
