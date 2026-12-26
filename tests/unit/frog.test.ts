import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { BAT } from '../../src/engine/mobs/bat';
import { frogModel, TADPOLE } from '../../src/engine/mobs/frog';
import { buildModel } from '../../src/engine/mobs/model';
import { FROG_VARIANTS, MOB_SLEEPING, MOB_SWIMMING, frogVariantFor } from '../../src/mobs/defs';
import { TADPOLE_TICKS } from '../../src/server/mobs/frog';
import { findPath } from '../../src/server/mobs/pathfinding';
import { flatWorld } from './helpers';

function setup(o: { x?: number; z?: number } = {}) {
  const world = flatWorld(3, 64);
  const sent: { t: string }[] = [];
  const server = new GameServer(world, { seed: 5, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDayTime(6000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 44.5, y: 64, z: o.z ?? 44.5, gameMode: 'survival', send: (m) => sent.push(m as never) });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p, sent };
}
type S = ReturnType<typeof setup>;
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { s.tick(); each?.(); } };
const hold = (s: S, item: string, n = 1) => s.p.inventory.setSlot(s.p.inventory.selected, { item: `blockbound:${item}`, count: n });
/** Still water `deep` blocks down from the ground's surface. */
function pond(s: S, x0: number, z0: number, x1: number, z1: number, deep = 3) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = 64 - deep; y < 64; y++) s.world.setBlock(x, y, z, B.WATER);
}
const kinds = (s: GameServer, type: string) => [...s.mobs.mobs.values()].filter((m) => m.type === type && !m.removed);

describe('frogs', () => {
  it('come in three kinds by climate', () => {
    expect(['swamp', 'plains', 'desert', 'jungle', 'savanna_plateau', 'badlands', 'snowy_plains', 'frozen_river'].map(frogVariantFor))
      .toEqual(['temperate', 'temperate', 'warm', 'warm', 'warm', 'warm', 'cold', 'cold']);
  });

  it('swim without drowning and find their way out to land', () => {
    const s = setup();
    pond(s, -4, -4, 4, 4);
    const m = s.server.mobs.spawn('frog', 0.5, 61.5, 0.5);
    let swam = false, land = false;
    ticks(s.server, 1200, () => {
      if (m.flags & MOB_SWIMMING) swam = true;
      if (m.onGround && !m.inWater && m.y >= 64) land = true;
    });
    expect(swam).toBe(true);
    expect(land).toBe(true);
    expect(m.health).toBe(10);
  });

  it('leap onto lily pads, and are not hurt by it', () => {
    const s = setup();
    pond(s, 2, -6, 12, 6);
    for (const [x, z] of [[4, 0], [6, 2], [6, -2], [8, 0]]) s.world.setBlock(x, 64, z, B.LILY_PAD);
    // A frog on the bank with water ahead; four of them make it certain enough.
    const frogs = [0, 1, 2, 3].map((i) => s.server.mobs.spawn('frog', 1.5, 64, i - 1.5));
    let leapt = false, padded = false;
    ticks(s.server, 3000, () => {
      for (const m of frogs) {
        if (m.pouncing) leapt = true;
        if (m.onGround && s.world.getBlock(Math.floor(m.x), Math.floor(m.y + 0.01), Math.floor(m.z)) === B.LILY_PAD) padded = true;
      }
    });
    expect(leapt).toBe(true);
    expect(padded).toBe(true);
    expect(frogs.map((m) => m.health)).toEqual([10, 10, 10, 10]);
  });

  it('croak now and then', () => {
    const s = setup();
    s.server.mobs.spawn('frog', 0.5, 64, 0.5);
    let croaks = 0;
    const ev = s.server.mobs.event.bind(s.server.mobs);
    s.server.mobs.event = (m, e) => { if (e === 'croak') croaks++; ev(m, e); };
    ticks(s.server, 3000);
    expect(croaks).toBeGreaterThan(1);
  });

  it('have no young: one of a pair lays frogspawn on the water, once', () => {
    const s = setup({ x: 1.5, z: 3 });
    pond(s, 5, -3, 9, 3);
    const a = s.server.mobs.spawn('frog', 1, 64, 0.5), b = s.server.mobs.spawn('frog', 2.2, 64, 0.5);
    hold(s, 'slime_ball', 3);
    expect(s.server.interactEntity(s.p, a.id)).toBe(true);
    expect(s.server.interactEntity(s.p, b.id)).toBe(true);
    expect(s.p.inventory.selectedStack()!.count).toBe(1);
    s.p.x = 44; s.p.z = 44;
    let carried = 0, spots = 0;
    ticks(s.server, 3000, () => { carried = Math.max(carried, [a, b].filter((m) => m.pregnant).length); });
    for (let x = 4; x <= 10; x++) for (let z = -4; z <= 4; z++) if (s.world.getBlock(x, 64, z) === B.FROGSPAWN) spots++;
    expect(carried).toBe(1);
    expect(spots).toBe(1);
    expect(kinds(s.server, 'frog')).toHaveLength(2);
    expect(kinds(s.server, 'tadpole')).toHaveLength(0);
    expect(a.growAge + b.growAge).toBeGreaterThan(0);
  });

  it('eat the smallest slimes and magma cubes: a slimeball, or a froglight of their own kind', () => {
    for (const [kind, prey, left] of [['temperate', 'slime', 'slime_ball'], ['temperate', 'magma_cube', 'ochre_froglight'], ['warm', 'magma_cube', 'pearlescent_froglight'], ['cold', 'magma_cube', 'verdant_froglight']] as const) {
      const s = setup(), f = s.server.mobs.spawn('frog', 0.5, 64, 0.5);
      f.variant = kind;
      const m = s.server.mobs.spawn(prey, 1.5, 64, 0.5), big = s.server.mobs.spawn(prey, 0.5, 64, 2.5);
      s.server.mobs.setSlimeSize(m, 1); s.server.mobs.setSlimeSize(big, 2);
      m.noAi = big.noAi = true;
      ticks(s.server, 600, () => { m.x = 1.5; big.health = big.maxHealth; });
      expect(m.alive, `${kind} ${prey}`).toBe(false);
      expect(big.alive).toBe(true);
      expect([...s.server.entities.items.values()].map((i) => `${i.stack.item} ${i.stack.count}`)).toEqual([`blockbound:${left} 1`]);
    }
  });

  it('remember their kind and what they carry', () => {
    const s = setup();
    const m = s.server.mobs.spawn('frog', 0.5, 64, 0.5);
    m.variant = 'cold'; m.pregnant = true;
    const t = setup();
    const n = t.server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect([n.variant, n.pregnant]).toEqual(['cold', true]);
    expect(t.server.mobs.load({ ...m.save(), variant: 'nonsense' })!.variant).toBe('temperate');
  });
});

describe('frogspawn', () => {
  it('goes on still water only, falls apart without it, and drops nothing', () => {
    const s = setup({ x: 0.5, z: 4.5 });
    pond(s, -2, -2, 2, 2);
    hold(s, 'frogspawn', 4);
    expect(s.server.placeBlock(s.p, 0, 63, 5, 2)).toBe(false);
    expect(s.server.placeBlock(s.p, 0, 63, 2, 2)).toBe(true);
    expect(s.world.getBlock(0, 64, 2)).toBe(B.FROGSPAWN);
    expect(s.p.inventory.selectedStack()!.count).toBe(3);
    s.world.setBlock(0, 63, 2, B.STONE);
    ticks(s.server, 2);
    expect(s.world.getBlock(0, 64, 2)).toBe(B.AIR);
    expect(s.server.entities.items.size).toBe(0);
  });

  it('hatches into 2 to 5 tadpoles in 3 to 10 minutes', () => {
    const s = setup();
    pond(s, -4, -4, 4, 4);
    s.world.setBlock(0, 64, 0, B.FROGSPAWN);
    let at = 0;
    ticks(s.server, 12010, () => { at += s.world.getBlock(0, 64, 0) === B.FROGSPAWN ? 1 : 0; });
    expect(at).toBeGreaterThanOrEqual(3598);
    expect(at).toBeLessThanOrEqual(12001);
    const young = kinds(s.server, 'tadpole');
    expect(young.length).toBeGreaterThanOrEqual(2);
    expect(young.length).toBeLessThanOrEqual(5);
    expect(young.every((m) => m.persistent && m.health === 6)).toBe(true);
  });
});

describe('tadpoles', () => {
  it('path through water only', () => {
    const s = setup();
    pond(s, 0, 0, 8, 2);
    const m = s.server.mobs.spawn('tadpole', 0.5, 62, 0.5);
    const path = findPath(s.world, m, 8, 61, 2)!;
    expect(path.reached).toBe(true);
    expect(path.nodes.length).toBeGreaterThan(2);
    for (const n of path.nodes) expect(s.world.getBlock(n.x, n.y, n.z)).toBe(B.WATER);
  });

  it('swim about in a pond without leaving it', () => {
    const s = setup();
    pond(s, -4, -4, 4, 4);
    const m = s.server.mobs.spawn('tadpole', 0.5, 62, 0.5);
    let far = 0, dry = 0;
    ticks(s.server, 2000, () => { far = Math.max(far, Math.hypot(m.x - 0.5, m.y - 62, m.z - 0.5)); if (!m.inWater) dry++; });
    expect(far).toBeGreaterThan(2);
    expect(dry).toBe(0);
    expect(m.health).toBe(6);
  });

  it('flop on land and dry out after 15 seconds', () => {
    const s = setup();
    const m = s.server.mobs.spawn('tadpole', 0.5, 64, 0.5);
    let top = 0;
    ticks(s.server, 300, () => { top = Math.max(top, m.y); });
    expect(top).toBeGreaterThan(64.3);
    expect(m.health).toBe(6);
    ticks(s.server, 120);
    expect(m.alive).toBe(false);
    expect(s.server.entities.items.size).toBe(0);
  });

  it('grow into the frog of the place they are in; slimeballs hurry it', () => {
    const s = setup({ x: 0.5, z: 3.5 });
    pond(s, -1, -1, 1, 1);
    const m = s.server.mobs.spawn('tadpole', 0.5, 63, 0.5);
    hold(s, 'slime_ball', 2);
    expect(s.server.interactEntity(s.p, m.id)).toBe(true);
    expect(m.tadAge).toBe(2400);
    expect(s.p.inventory.selectedStack()!.count).toBe(1);
    m.tadAge = TADPOLE_TICKS - 2;
    ticks(s.server, 3);
    expect(kinds(s.server, 'tadpole')).toHaveLength(0);
    const f = kinds(s.server, 'frog');
    expect(f).toHaveLength(1);
    expect(FROG_VARIANTS).toContain(f[0].variant);
  });

  it('go into a water bucket and out again with their age, never doubled', () => {
    const s = setup({ x: 0.5, z: 3.5 });
    pond(s, -1, -1, 1, 1);
    const m = s.server.mobs.spawn('tadpole', 0.5, 63, 1.5);
    m.tadAge = 5000;
    hold(s, 'bucket');
    s.server.interactEntity(s.p, m.id);
    expect(m.removed).toBe(false);
    hold(s, 'water_bucket');
    expect(s.server.interactEntity(s.p, m.id)).toBe(true);
    expect(s.p.inventory.selectedStack()).toEqual({ item: 'blockbound:tadpole_bucket', count: 1, data: 5000 });
    expect(kinds(s.server, 'tadpole')).toHaveLength(0);
    // Saved and loaded with the player, the bucket still knows.
    const snap = JSON.parse(JSON.stringify(s.p.inventory.snapshot()));
    s.p.inventory.load(snap);
    expect(s.p.inventory.selectedStack()!.data).toBe(5000);
    // Straight down at the ground at the player's feet.
    expect(s.server.useItem(s.p, 0, -Math.PI / 2 + 0.3)).toBe(true);
    expect(s.p.inventory.selectedStack()).toEqual({ item: 'blockbound:bucket', count: 1 });
    const out = kinds(s.server, 'tadpole');
    expect(out).toHaveLength(1);
    expect(out[0].tadAge).toBe(5000);
    expect(s.world.getBlock(Math.floor(out[0].x), Math.floor(out[0].y), Math.floor(out[0].z))).toBe(B.WATER);
  });
});

describe('bats', () => {
  /** A dark stone room, 9 across and 5 high. */
  function cave() {
    const s = setup();
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) for (let y = 64; y <= 70; y++) {
      if (Math.abs(x) === 5 || Math.abs(z) === 5 || y === 64 || y === 70) s.world.setBlock(x, y, z, B.STONE);
    }
    return s;
  }

  it('flit about without a path and stay inside', () => {
    const s = cave();
    const m = s.server.mobs.spawn('bat', 0.5, 67, 0.5);
    let far = 0;
    ticks(s.server, 600, () => {
      far = Math.max(far, Math.hypot(m.x - 0.5, m.y - 67, m.z - 0.5));
      expect(Math.abs(m.x - 0.5)).toBeLessThan(4.51);
      expect(m.y).toBeGreaterThan(64.9);
    });
    expect(far).toBeGreaterThan(2);
    expect(m.health).toBe(6);
  });

  it('hang from the ceiling, and wake when someone comes near, or it is hit, or the block goes', () => {
    const s = cave();
    const m = s.server.mobs.spawn('bat', 0.5, 68.5, 0.5);
    m.persistent = true; // nobody is near enough to keep it
    let rest = 0;
    ticks(s.server, 6000, () => {
      if (!(m.flags & MOB_SLEEPING)) return;
      rest++;
      expect(m.y).toBeCloseTo(69.1);
    });
    expect(rest).toBeGreaterThan(20);
    const again = () => { m.x = 0.5; m.y = 69.1; m.z = 0.5; m.sleeping = true; ticks(s.server, 3); expect(m.sleeping).toBe(true); };
    again();
    s.p.x = 1.5; s.p.y = 67; s.p.z = 1.5;
    ticks(s.server, 1);
    expect(m.sleeping).toBe(false);
    s.p.x = 44; s.p.z = 44; s.p.y = 64;
    again();
    s.server.mobs.hurt(m, 1, { cause: 'mob' });
    expect(m.sleeping).toBe(false);
    again();
    s.world.setBlock(0, 70, 0, B.AIR);
    ticks(s.server, 1);
    expect(m.sleeping).toBe(false);
  });

  it('spawn in the dark under ground, within their own cap, also on Peaceful', () => {
    const s = setup({ x: 30.5, z: 0.5 });
    for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) for (let y = 50; y <= 62; y++) {
      if (s.world.isLoadedAt(x, z)) s.world.setBlock(x, y, z, y < 52 || y > 60 ? B.STONE : B.AIR);
    }
    s.server.setDifficulty('peaceful');
    s.server.mobs.spawning = true;
    ticks(s.server, 1500);
    const bats = kinds(s.server, 'bat');
    expect(bats.length).toBeGreaterThan(0);
    expect(bats.length).toBeLessThanOrEqual(15);
    for (const m of bats) expect(m.y).toBeLessThan(62);
    expect(kinds(s.server, 'zombie')).toHaveLength(0);
  });

  it('keep hanging through a save, and drop nothing', () => {
    const s = cave();
    const m = s.server.mobs.spawn('bat', 0.5, 69.1, 0.5);
    m.sleeping = true;
    const save = JSON.parse(JSON.stringify(m.save()));
    s.server.mobs.remove(m);
    const n = s.server.mobs.load(save)!;
    ticks(s.server, 3);
    expect(n.sleeping).toBe(true);
    s.server.mobs.hurt(n, 100, { cause: 'player', player: { id: 'p', x: 0, z: 0 } });
    ticks(s.server, 25);
    expect(n.removed).toBe(true);
    expect(s.server.entities.items.size).toBe(0);
  });
});

it('builds every model, each with the head that every mob turns', () => {
  for (const d of [...FROG_VARIANTS.map(frogModel), TADPOLE, BAT]) {
    expect(buildModel(d).geometry).toBeTruthy();
    expect(d.parts.some((q) => q.name === 'head')).toBe(true);
  }
});
