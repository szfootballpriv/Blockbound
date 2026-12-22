import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOB_EATING, MOB_SITTING, PANDA_GENES, type PandaGene } from '../../src/mobs/defs';
import { inheritGenes, personality, randomGene, setGenes } from '../../src/server/mobs/panda';
import { Random } from '../../src/world/gen/random';
import { buildModel } from '../../src/engine/mobs/model';
import { pandaModel } from '../../src/engine/mobs/panda';
import { flatWorld } from './helpers';

function setup(o: { x?: number; z?: number } = {}) {
  const world = flatWorld(3, 64);
  const sent: { t: string; id?: number; ev?: string }[] = [];
  const server = new GameServer(world, { seed: 11, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  server.setDayTime(6000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 44.5, y: 64, z: o.z ?? 0.5, gameMode: 'survival', send: (m) => sent.push(m as never) });
  p.onGround = true;
  server.addPlayer(p);
  return { world, server, p, sent };
}
type S = ReturnType<typeof setup>;
const ticks = (s: GameServer, n: number, each?: () => void) => { for (let i = 0; i < n; i++) { s.tick(); each?.(); } };
const count = (s: GameServer, id: string) => [...s.entities.items.values()].map((e) => e.stack).filter((t) => t.item === `blockbound:${id}`).reduce((n, t) => n + t.count, 0);
const hold = (s: S, item: string, n = 1) => s.p.inventory.setSlot(s.p.inventory.selected, { item: `blockbound:${item}`, count: n });
const panda = (s: GameServer, main: PandaGene = 'normal', hidden: PandaGene = main, x = 0.5, z = 0.5) => { const m = s.mobs.spawn('panda', x, 64, z); setGenes(m, main, hidden); return m; };

describe('panda genes', () => {
  it('come out in vanilla proportions, weak and brown only as a pair', () => {
    const r = new Random(4), rand = () => r.next();
    const n: Record<string, number> = {};
    for (let i = 0; i < 16000; i++) { const g = randomGene(rand); n[g] = (n[g] ?? 0) + 1; }
    for (const [g, share] of [['lazy', 1], ['worried', 1], ['playful', 1], ['aggressive', 1], ['weak', 5], ['brown', 2], ['normal', 5]] as const) expect(n[g] / 1000, g).toBeCloseTo(share, 0);
    expect(personality('brown', 'normal')).toBe('normal');
    expect(personality('weak', 'weak')).toBe('weak');
    expect(personality('lazy', 'brown')).toBe('lazy');
  });

  it('pass from both parents, with a rare change; the weak have half the health', () => {
    const { server } = setup();
    const a = panda(server, 'brown'), b = panda(server, 'lazy', 'lazy', 3.5), c = panda(server, 'normal', 'normal', 6.5);
    const r = new Random(9);
    let odd = 0, both = 0;
    for (let i = 0; i < 1000; i++) {
      inheritGenes(c, a, b, () => r.next());
      const g = [...c.genes!].sort().join();
      if (g === 'brown,lazy') both++; else odd++;
    }
    expect(both).toBeGreaterThan(900);
    expect(odd).toBeGreaterThan(20);
    setGenes(c, 'weak', 'weak');
    expect([c.maxHealth, c.health]).toEqual([10, 10]);
    expect(b.moveSpeed).toBeCloseTo(0.07);
    expect(a.moveSpeed).toBeCloseTo(0.15);
  });
});

describe('bamboo', () => {
  it('fetches bamboo, sits down with it, eats it and gets up; nothing is lost or doubled', () => {
    const { server } = setup();
    const m = panda(server);
    server.entities.spawnItem(4.5, 64, 0.5, { item: 'blockbound:bamboo', count: 3 }, [0, 0, 0]);
    let ate = false, sat = false, worst = 3;
    ticks(server, 1500, () => {
      const have = count(server, 'bamboo') + (m.held ? 1 : 0);
      expect(have).toBeLessThanOrEqual(worst); worst = have;
      if (m.flags & MOB_SITTING && m.held) sat = true;
      if (m.flags & MOB_EATING) ate = true;
    });
    expect(sat).toBe(true);
    expect(ate).toBe(true);
    expect(worst).toBeLessThan(3);
  });

  it('is taken by hand: love first, then a meal; a cub grows', () => {
    const s = setup({ x: 2.5 });
    const { server, p } = s;
    const m = panda(server);
    hold(s, 'bamboo', 5);
    ticks(server, 2);
    expect(server.interactEntity(p, m.id)).toBe(true);
    expect(m.inLove).toBeGreaterThan(0);
    expect(server.interactEntity(p, m.id)).toBe(true);
    expect(m.sitting).toBe(true);
    expect(m.held).toBe('blockbound:bamboo');
    expect(p.inventory.count('blockbound:bamboo')).toBe(3);
    // Sitting already: it does not take more.
    server.interactEntity(p, m.id);
    expect(p.inventory.count('blockbound:bamboo')).toBe(3);
    const cub = server.mobs.spawn('panda', 1.5, 64, 2.5);
    cub.setGrowAge(-24000);
    server.interactEntity(p, cub.id);
    expect(cub.growAge).toBe(-21600);
  });

  it('must grow near for them to breed; without it they sulk', () => {
    for (const grown of [false, true]) {
      const { world, server, sent } = setup();
      if (grown) world.setBlock(3, 64, 3, B.bamboo(true));
      const a = panda(server, 'playful', 'playful'), b = panda(server, 'playful', 'playful', 2.5);
      a.inLove = b.inLove = 600;
      ticks(server, 200);
      const cubs = [...server.mobs.mobs.values()].filter((m) => m.baby);
      expect(cubs.length).toBe(grown ? 1 : 0);
      expect(JSON.stringify(sent).includes('"sulk"')).toBe(!grown);
      if (grown) expect(cubs[0].genes).toHaveLength(2);
    }
  });
});

describe('temper', () => {
  const fight = (gene: PandaGene) => {
    const { server, p } = setup({ x: 2 });
    const m = panda(server, gene);
    let bites = 0, last = p.stats.health;
    server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } });
    ticks(server, 160, () => { if (p.stats.health < last) bites++; last = p.stats.health; if (p.stats.health < 10) { p.stats.health = 20; last = 20; } });
    return bites;
  };
  it('one bite from most, a real fight from an aggressive one', () => {
    expect(fight('normal')).toBe(1);
    expect(fight('aggressive')).toBeGreaterThan(2);
  });

  it('only aggressive ones come to help', () => {
    const { server, p } = setup({ x: 2 });
    const m = panda(server), angry = panda(server, 'aggressive', 'aggressive', 0.5, 5.5), calm = panda(server, 'normal', 'normal', 0.5, -5.5);
    server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } });
    let joined = false, other = false;
    ticks(server, 10, () => { if (angry.target === 'p') joined = true; if (calm.target) other = true; });
    expect([joined, other]).toEqual([true, false]);
  });

  it('worried ones run from people and sit out a thunderstorm', () => {
    const { server, p } = setup({ x: 4 });
    const m = panda(server, 'worried');
    let far = 0;
    ticks(server, 120, () => { far = Math.max(far, Math.hypot(m.x - p.x, m.z - p.z)); });
    expect(far).toBeGreaterThan(7);
    server.sim.weather.thundering = true; server.sim.weather.raining = true;
    ticks(server, 5);
    expect(m.scared && m.sitting).toBe(true);
    server.sim.weather.thundering = false;
    ticks(server, 5);
    expect(m.scared || m.sitting).toBe(false);
  });

  it('lazy ones lie on their backs until a player rouses them', () => {
    const { server, p } = setup({ x: 2.5 });
    const m = panda(server, 'lazy');
    let lay = false;
    for (let i = 0; i < 6000 && !lay; i++) { server.tick(); lay = m.lying; }
    expect(lay).toBe(true);
    p.x = m.x + 2; p.z = m.z;
    expect(server.interactEntity(p, m.id)).toBe(true);
    expect(m.lying).toBe(false);
  });

  it('playful ones somersault forward', () => {
    const { server, sent } = setup();
    const m = panda(server, 'playful');
    for (let i = 0; i < 4000 && !m.rollTime; i++) server.tick();
    expect(m.rollTime).toBeGreaterThan(0);
    const x = m.x, z = m.z, dx = -Math.sin(m.yaw), dz = -Math.cos(m.yaw);
    let up = 0;
    ticks(server, 40, () => { up = Math.max(up, m.y - 64); });
    expect(JSON.stringify(sent)).toContain('"roll"');
    expect(m.rollTime).toBe(0);
    expect(up).toBeGreaterThan(0.2);
    expect((m.x - x) * dx + (m.z - z) * dz).toBeGreaterThan(0.8);
  });

  it('a sneezing cub makes the grown ones jump', () => {
    const { server } = setup();
    const cub = panda(server, 'weak'), big = panda(server, 'normal', 'normal', 4.5);
    cub.setGrowAge(-24000);
    for (let i = 0; i < 9000 && !cub.sneezeTime; i++) { server.tick(); big.sitWait = 100; }
    expect(cub.sneezeTime).toBeGreaterThan(0);
    big.x = cub.x + 3; big.z = cub.z;
    let up = 0;
    ticks(server, 40, () => { up = Math.max(up, big.y - 64); });
    expect(up).toBeGreaterThan(0.8);
  });
});

it('genes and the bamboo in its paws are saved; it drops bamboo', () => {
  const { server, p } = setup();
  const m = panda(server, 'brown', 'brown');
  m.setEquip('mainhand', { item: 'blockbound:bamboo', count: 1 });
  m.dropChances.mainhand = 2;
  const other = setup();
  const n = other.server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
  expect(n.genes).toEqual(['brown', 'brown']);
  expect(n.variant).toBe('brown');
  expect(n.held).toBe('blockbound:bamboo');
  server.mobs.hurt(m, 100, { cause: 'player', player: { id: 'p', x: p.x, z: p.z } });
  ticks(server, 25);
  expect(count(server, 'bamboo')).toBe(2);
});

it('every personality has its own face', () => {
  const seen = new Set<string>();
  for (const g of PANDA_GENES) seen.add((buildModel(pandaModel(g)).texture.image.data as Uint8Array).join());
  expect(seen.size).toBe(PANDA_GENES.length);
});
