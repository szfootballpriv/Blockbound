import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import type { ServerMessage } from '../../src/game/protocol';
import * as B from '../../src/world/blocks';
import { MOB_CROUCHING, MOB_STANDING, itemActsOnMob } from '../../src/mobs/defs';
import { babyInGroup, biomeAllows, spawnsOn } from '../../src/server/mobs/spawner';
import { GOAT_HORNS } from '../../src/server/mobs/goat';
import { getItem } from '../../src/inventory/items';
import { buildModel } from '../../src/engine/mobs/model';
import { goatModel } from '../../src/engine/mobs/goat';
import { flatWorld } from './helpers';

function setup(o: { x?: number; z?: number; seed?: number; gameMode?: 'survival' | 'creative' } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: o.seed ?? 11, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDayTime(6000);
  const msgs: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: o.x ?? 44.5, y: 64, z: o.z ?? 0.5, gameMode: o.gameMode ?? 'survival', send: (m) => { msgs.push(m); } });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p, msgs };
}
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { s.tick(); each?.(); } };
/** A goat that will not leap, ready to charge (or not). */
const goat = (s: GameServer, x: number, z = 0.5, ram = 0) => {
  const m = s.mobs.spawn('goat', x, 64, z);
  m.horns = 3; m.variant = 'normal'; m.instrument = 1; m.jumpWait = 1e6; m.ramWait = ram;
  return m;
};

describe('the charge', () => {
  it('backs off, lowers its head for a second and throws a standing player back', () => {
    const { server, p, msgs } = setup({ x: 5.5 });
    const m = goat(server, 0.5);
    let low = 0, hitAt = -1, least = 20;
    ticks(server, 400, () => {
      if (hitAt < 0 && m.flags & MOB_CROUCHING) low++;
      if (hitAt < 0 && p.stats.health < 20) hitAt = server.tickCount;
      least = Math.min(least, p.stats.health);
    });
    expect(hitAt).toBeGreaterThan(20);
    expect(low).toBeGreaterThanOrEqual(20);
    expect(least).toBe(18);
    const k = msgs.filter((x) => x.t === 'knockback') as { vx: number; vz: number }[];
    expect(k).toHaveLength(1);
    expect(Math.hypot(k[0].vx, k[0].vz)).toBeGreaterThan(2);
    // Now it waits before the next.
    expect(m.ramWait).toBeGreaterThan(200);
    expect(m.horns).toBe(3);
  });

  it('throws other animals too, starting no feud, but never another goat or a creative player', () => {
    const { server } = setup();
    const m = goat(server, 0.5);
    const w = server.mobs.spawn('polar_bear', 6.5, 64, 0.5);
    w.noAi = true;
    let least = 90;
    ticks(server, 400, () => { least = Math.min(least, w.health); });
    expect(least).toBe(88);
    expect(w.x).toBeGreaterThan(7.5);
    expect(w.lastHurtBy).toBeNull();
    for (const kind of ['goat', 'creative'] as const) {
      const s2 = setup({ x: kind === 'creative' ? 5.5 : 44, gameMode: 'creative' });
      const g = goat(s2.server, 0.5);
      if (kind === 'goat') goat(s2.server, 5.5, 0.5, 1e6).noAi = true;
      let low = false;
      ticks(s2.server, 200, () => { if (g.flags & MOB_CROUCHING) low = true; });
      expect(low).toBe(false);
    }
    expect(m.alive).toBe(true);
  });

  it('stops for a dodge, and loses a horn against a tree trunk, one at a time', () => {
    const { world, server, p } = setup({ x: 5.5 });
    // Someone stands in front of a tree; once the goat is under way they step aside.
    for (let y = 64; y < 67; y++) world.setBlock(6, y, 0, B.OAK_LOG);
    const m = goat(server, 0.5);
    let dodged = false;
    ticks(server, 300, () => { if (!dodged && m.sprinting) { dodged = true; p.x = 40; } });
    expect(dodged).toBe(true);
    expect(p.stats.health).toBe(20);
    expect([1, 2]).toContain(m.horns);
    const drops = [...server.entities.items.values()].map((e) => e.stack);
    expect(drops).toEqual([{ item: 'blockbound:sing_goat_horn', count: 1 }]);
    server.mobs.dropHorn(m);
    expect(m.horns).toBe(0);
    server.mobs.dropHorn(m);
    expect([...server.entities.items.values()].reduce((n, e) => n + e.stack.count, 0)).toBe(2);
    expect(GOAT_HORNS.every((t) => getItem(`blockbound:${t}_goat_horn`)?.maxStack === 1)).toBe(true);
  });
});

describe('the leap', () => {
  it('jumps to a ledge it cannot walk to, unhurt', () => {
    let up = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { world, server } = setup({ seed });
      // A pillar standing alone, with ledges three up all round.
      for (let x = -5; x <= 6; x++) for (let z = -5; z <= 6; z++) if (Math.max(Math.abs(x), Math.abs(z)) >= 3) for (let y = 64; y < 67; y++) world.setBlock(x, y, z, B.STONE);
      const m = goat(server, 0.5, 0.5, 1e6);
      m.jumpWait = 0;
      let top = 0;
      ticks(server, 400, () => { top = Math.max(top, m.onGround ? m.y : 0); });
      if (top >= 67) up++;
      expect(m.health).toBe(10);
      expect(m.jumpWait).toBeGreaterThan(0);
      expect(m.discardFriction).toBe(false);
    }
    expect(up).toBeGreaterThanOrEqual(5);
  });

  it('falls thirteen blocks unharmed', () => {
    const { server } = setup();
    const a = goat(server, 0.5, 0.5, 1e6), b = goat(server, 4.5, 0.5, 1e6);
    a.noAi = b.noAi = true;
    a.y = 76.5; b.y = 80;
    ticks(server, 80);
    expect(a.health).toBe(10);
    expect(b.health).toBeLessThan(10);
  });
});

describe('goats', () => {
  it('kids have no horns until they grow up; screaming runs in the family', () => {
    const { server } = setup();
    const a = goat(server, 0.5, 0.5, 1e6), b = goat(server, 1.5, 0.5, 1e6);
    a.variant = b.variant = 'screaming';
    expect(server.mobs.feed(a, 'p') && server.mobs.feed(b, 'p')).toBe(true);
    const kid = server.mobs.breed(a, b)!;
    expect(kid.variant).toBe('screaming');
    server.tick();
    expect(kid.horns).toBe(0);
    expect(kid.attackDamage).toBe(1);
    kid.setGrowAge(-1);
    ticks(server, 3);
    expect(kid.baby).toBe(false);
    expect(kid.horns).toBe(3);
  });

  it('one in fifty screams and one in ten is a horn short; saved with its horns', () => {
    const { server } = setup();
    let scream = 0, short = 0;
    for (let i = 0; i < 1500; i++) { const m = server.mobs.spawn('goat', 0.5, 64, 0.5); if (m.variant === 'screaming') scream++; if (m.horns !== 3) short++; server.mobs.remove(m); }
    expect(scream).toBeGreaterThan(12); expect(scream).toBeLessThan(55);
    expect(short).toBeGreaterThan(100); expect(short).toBeLessThan(210);
    const m = goat(server, 0.5);
    m.horns = 2; m.instrument = 3; m.ramWait = 77;
    const back = server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect([back.horns, back.instrument, back.ramWait]).toEqual([2, 3, 77]);
    expect(back.extra()!.horns).toBe(2);
    expect(server.mobs.loot(m, true)).toEqual([]);
  });

  it('give milk, and live on rock and snow', () => {
    const { server, p } = setup({ x: 1.5 });
    const m = goat(server, 0.5, 0.5, 1e6);
    p.inventory.setSlot(p.inventory.selected, { item: 'blockbound:bucket', count: 1 });
    expect(itemActsOnMob('blockbound:bucket', 'goat')).toBe(true);
    expect(server.interactEntity(p, m.id)).toBe(true);
    expect(p.inventory.selectedStack()?.item).toBe('blockbound:milk_bucket');
    expect(spawnsOn('goat', B.STONE) && spawnsOn('goat', B.GRAVEL)).toBe(true);
    expect(spawnsOn('goat', B.SAND)).toBe(false);
  });

  it('every set of horns shares one texture layout', () => {
    const uv = (h: number) => [...buildModel(goatModel(h)).geometry.getAttribute('uv').array];
    for (const h of [0, 1, 2]) expect(uv(h)).toEqual(uv(3));
  });
});

describe('polar bears', () => {
  const bear = (s: GameServer, x: number, z = 0.5) => s.mobs.spawn('polar_bear', x, 64, z);

  it('leave you be, until you strike one: then it rears up and hits like a rhino', () => {
    const { server, p } = setup({ x: 6.5 });
    server.setDifficulty('easy'); // 28 is half of that and one
    const m = bear(server, 0.5);
    ticks(server, 200);
    expect(m.target).toBeNull();
    server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } });
    let reared = false;
    for (let i = 0; i < 300 && p.stats.health === 20; i++) { server.tick(); if (m.flags & MOB_STANDING) reared = true; }
    expect(m.target).toBe('p');
    expect(m.angry).toBe(true);
    expect(p.stats.health).toBe(5);
    p.stats.health = 20;
    for (let i = 0; i < 40; i++) { server.tick(); if (m.flags & MOB_STANDING) reared = true; }
    expect(reared).toBe(true);
    expect(server.mobs.load(JSON.parse(JSON.stringify(m.save())))!.angryAt).toBe('p');
  });

  it('guard their cubs; a struck cub runs while the grown ones come for you', () => {
    const a = setup({ x: 7.5 });
    const mum = bear(a.server, 0.5), cub = bear(a.server, 0.5, 2.5);
    cub.setGrowAge(-24000);
    let came = false;
    ticks(a.server, 200, () => { if (mum.target === 'p') came = true; });
    expect(came).toBe(true);

    const b = setup({ x: 14.5 });
    const dam = bear(b.server, 0.5), kid = bear(b.server, 2.5, 2.5);
    kid.setGrowAge(-24000);
    b.server.mobs.hurt(kid, 1, { cause: 'player', player: { id: 'p', x: b.p.x, z: b.p.z } });
    ticks(b.server, 3);
    expect(kid.target).toBeNull();
    expect(dam.target).toBe('p');
  });

  it('hunt foxes, drop raw fish, and cannot be bred', () => {
    const { server } = setup();
    const m = bear(server, 0.5), f = server.mobs.spawn('fox', 6.5, 64, 0.5);
    f.noAi = true;
    ticks(server, 300);
    expect(f.dead || f.removed).toBe(true);
    const seen = new Map<string, number>();
    for (let i = 0; i < 400; i++) for (const s of server.mobs.loot(m, true)) { expect(s.count).toBeLessThanOrEqual(2); seen.set(s.item, (seen.get(s.item) ?? 0) + 1); }
    expect([...seen.keys()].sort()).toEqual(['blockbound:cod', 'blockbound:salmon']);
    expect(seen.get('blockbound:cod')!).toBeGreaterThan(seen.get('blockbound:salmon')! * 2);
    expect(itemActsOnMob('blockbound:cod', 'polar_bear')).toBe(false);
  });

  it('stand on ice only in frozen oceans, and bring cubs', () => {
    expect(biomeAllows('polar_bear', B.ICE, 'frozen_ocean')).toBe(true);
    expect(biomeAllows('polar_bear', B.ICE, 'snowy_plains')).toBe(false);
    expect(biomeAllows('polar_bear', B.GRASS_BLOCK, 'snowy_plains')).toBe(true);
    expect([0, 1].map((n) => babyInGroup('polar_bear', n, () => 0.9))).toEqual([false, true]);
  });
});
