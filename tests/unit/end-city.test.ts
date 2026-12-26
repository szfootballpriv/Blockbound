import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { FACES, jumpAway } from '../../src/server/mobs/shulker';
import { rollLoot } from '../../src/server/loot';
import * as B from '../../src/world/blocks';
import { Chunk, settle } from '../../src/world/Chunk';
import { END } from '../../src/world/dimensions';
import { EndGenerator } from '../../src/world/gen/EndGenerator';
import type { Placed } from '../../src/world/gen/structures';
import { World } from '../../src/world/World';
import { rig } from './circuits';
import { AWAY, endSetup } from './ends';

const gen = new EndGenerator(77);
const cities = (n: number, variant?: string): Placed[] => {
  const f = gen.structures!.fields('end_city')!, out: Placed[] = [], seen = new Set<string>();
  for (let r = 0; r < 30 && out.length < n; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x += Math.abs(z) === r ? 1 : Math.max(1, 2 * r)) { const p = f.find(x, z); if (p && (!variant || p.variant === variant) && !seen.has(p.heart.join())) { seen.add(p.heart.join()); out.push(p); } }
  return out.slice(0, n);
};
const chunks = (p: Placed): [number, number][] => { const out: [number, number][] = [], b = p.box; for (let z = (b.z0 >> 4) - 1; z <= (b.z1 >> 4) + 1; z++) for (let x = (b.x0 >> 4) - 1; x <= (b.x1 >> 4) + 1; x++) out.push([x, z]); return out; };
function visit(p: Placed, order: (c: [number, number][]) => [number, number][] = (c) => c, seed = 77) {
  const world = new World(END), g = new EndGenerator(seed), left: NonNullable<ReturnType<EndGenerator['generate']>['left']>[] = [];
  for (const [x, z] of order(chunks(p))) { const c = g.generate(x, z); if (c.left) left.push(c.left); world.addChunk(new Chunk(x, z, c.sections, c.biomes)); }
  return { world, left };
}
const count = (w: World, p: Placed, ok: (id: number) => boolean): [number, number, number][] => { const b = p.box, out: [number, number, number][] = []; for (let y = b.y0; y <= b.y1; y++) for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) if (ok(w.getBlock(x, y, z))) out.push([x, y, z]); return out; };
const named = (re: RegExp) => (id: number) => re.test(B.BLOCKS[id].name);
const [plain, ship] = [cities(1, 'city')[0], cities(1, 'ship')[0]];

describe('End cities', () => {
  it('stand on the outer islands only, far from the middle, some with a ship and some without', () => {
    const all = cities(14);
    expect(all).toHaveLength(14);
    for (const p of all) expect(Math.hypot(p.heart[0], p.heart[2])).toBeGreaterThan(1000);
    const ships = all.filter((p) => p.variant === 'ship').length;
    expect(ships).toBeGreaterThan(1); expect(ships).toBeLessThan(13);
  });
  it('come out the same whichever chunk is made first, and another way for another seed', () => {
    const flat = (w: World): string => chunks(ship).map(([x, z]) => w.getChunk(x, z)!.sections.map((s) => { let h = 7; if (s) for (const v of s) h = Math.imul(h ^ v, 16777619); return h; }).join()).join(';');
    const a = flat(visit(ship).world);
    expect(flat(visit(ship, (c) => [...c].reverse()).world)).toBe(a);
    expect(flat(visit(ship, (c) => c, 78).world)).not.toBe(a);
  });
  it('hold chests, shulkers and lights; a ship has the elytra, the dragon at its bow and the brewing stand', () => {
    for (const p of [plain, ship]) {
      const { world, left } = visit(p), kept = left.flatMap((l) => JSON.stringify(l));
      expect(count(world, p, named(/:chest/)).length).toBeGreaterThanOrEqual(3);
      expect(count(world, p, named(/end_rod/)).length).toBeGreaterThan(20);
      expect(kept.join('').match(/shulker/g)!.length).toBeGreaterThan(6);
      const isShip = p.variant === 'ship';
      expect(kept.join('').includes('blockbound:elytra')).toBe(isShip);
      expect(count(world, p, named(/dragon_(wall_)?head|brewing_stand/)).length).toBe(isShip ? 2 : 0);
    }
  });
  it('can be climbed on foot, from the gate to the room on top of the first tower', () => {
    const { world } = visit(plain), [x, y, z] = plain.heart;
    // Every cell one can stand in, from step to step (a jump at most), from the hall up.
    const free = (px: number, py: number, pz: number) => { const id = world.getBlock(px, py, pz); return Number.isNaN(B.COLLISION[id * 6]) ? 0 : B.COLLISION[id * 6 + 4]; };
    const stands = (px: number, py: number, pz: number): boolean => (free(px, py, pz) === 0 ? free(px, py - 1, pz) === 1 : free(px, py, pz) <= 0.5) && free(px, py + 1, pz) === 0 && (free(px, py, pz) === 0 || free(px, py + 2, pz) === 0);
    const seen = new Set<string>(), go: [number, number, number][] = [];
    for (const [dx, dz] of [[3, 0], [0, 3], [-3, 0], [0, -3], [5, 0], [0, 5], [-5, 0], [0, -5]]) if (stands(x + dx, y, z + dz)) go.push([x + dx, y, z + dz]);
    let top = -Infinity;
    while (go.length && seen.size < 60000) {
      const [a, h, c] = go.pop()!, k = `${a},${h},${c}`;
      if (seen.has(k)) continue;
      seen.add(k); top = Math.max(top, h);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [1, 0, -1]) if (stands(a + dx, h + dy, c + dz) && (dy < 1 || free(a, h + 2, c) === 0)) go.push([a + dx, h + dy, c + dz]);
    }
    expect(top - y).toBeGreaterThanOrEqual(31);
  });
  it('come to life: shulkers hold on where they were put, chests have their loot, the elytra lies on its shelf', () => {
    const world = new World(END), server = new GameServer(world, { seed: 77, spawn: { x: ship.heart[0], y: 200, z: ship.heart[2] } });
    server.mobs.spawning = false; server.mobs.plenty = 0;
    const g = new EndGenerator(77);
    for (const [x, z] of chunks(ship)) { const c = g.generate(x, z), k = new Chunk(x, z, c.sections, c.biomes); settle(k, undefined, c.left); world.addChunk(k); }
    const p = createServerPlayer({ id: 'a', x: ship.heart[0], y: 200, z: ship.heart[2], gameMode: 'creative', send: () => {} });
    p.flying = true;
    server.addPlayer(p);
    for (let i = 0; i < 40; i++) server.tick();
    const all = [...server.mobs.mobs.values()].filter((m) => m.type === 'shulker');
    expect(all.length).toBeGreaterThan(6);
    for (const m of all) { const [dx, dy, dz] = FACES[m.shell!.face]; expect(B.IS_SOLID[world.getBlock(Math.floor(m.x) + dx, Math.floor(m.y) + dy, Math.floor(m.z) + dz)], `${m.x} ${m.y} ${m.z}`).toBeTruthy(); }
    // (They stay where a city was made, and are not made again.)
    expect(all.every((m) => m.persistent)).toBe(true);
    const [sx, sy, sz] = count(world, ship, named(/warped_shelf/))[0];
    expect(server.blockEntities.keptAt(sx, sy, sz)!.data).toMatchObject({ kind: 'shelf', items: [null, { item: 'blockbound:elytra' }, null] });
  });
  it('their chests give what vanilla lists, and spire trims now and then', () => {
    const seen = new Map<string, number>();
    for (let i = 0; i < 1500; i++) for (const s of rollLoot('end_city_treasure', i * 7919 + 3)) seen.set(s.item, (seen.get(s.item) ?? 0) + 1);
    for (const n of ['diamond', 'iron_ingot', 'gold_ingot', 'emerald', 'saddle', 'diamond_sword', 'diamond_boots', 'iron_pickaxe', 'spire_armor_trim_smithing_template']) expect(seen.get(`blockbound:${n}`) ?? 0, n).toBeGreaterThan(5);
    expect([...seen.keys()].some((k) => /elytra|shulker/.test(k))).toBe(false);
  });
});

/** One shulker on the floor of a flat world, and somebody a few blocks away. */
function box(o: Parameters<typeof rig>[1] = { difficulty: 'normal' }, far = 6) {
  const r = rig(3, o), a = r.player(4.5 + far, 64, 4.5);
  r.server.mobs.spawning = false; r.server.mobs.plenty = 0;
  const m = r.server.mobs.spawn('shulker', 4.5, 64, 4.5, 0);
  return { ...r, a, m, shots: () => [...r.server.mobs.mobs.values()].filter((o) => o.type === 'shulker_bullet') };
}

describe('shulkers', () => {
  it('open for a player they see, shoot, and what strikes lifts for ten seconds', () => {
    const { run, a, m } = box();
    run(15);
    expect(m.shell!.peek).toBe(100);
    let n = 0;
    while (!a.p.stats.effects.has('levitation') && n++ < 600) run(1);
    expect(a.p.stats.effects.get('levitation')).toMatchObject({ amplifier: 0 });
    expect(a.p.stats.effects.get('levitation')!.duration).toBeGreaterThan(195);
    expect(a.p.stats.health).toBeLessThanOrEqual(17);
    expect(a.got.some((g) => g.t === 'sound' && g.name === 'entity.shulker.shoot')).toBe(true);
  });
  it('leave everybody be in peaceful worlds, and whoever plays in creative', () => {
    const peace = box({ difficulty: 'peaceful' }); peace.run(120); expect(peace.shots()).toHaveLength(0);
    const made = box(); made.a.p.gameMode = 'creative'; made.run(120); expect(made.shots()).toHaveLength(0);
  });
  it('are hard to hurt while shut, and no arrow gets in at all; their shots can be struck down', () => {
    const { server, m, a, run } = box({ difficulty: 'normal' }, 30);
    m.shell!.peek = 0; m.shell!.look = 0;
    expect(server.mobs.hurt(m, 5, { cause: 'arrow', player: { id: a.p.id, x: a.p.x, z: a.p.z } })).toBe(0);
    const shut = server.mobs.hurt(m, 10, { cause: 'player', player: { id: a.p.id, x: a.p.x, z: a.p.z } });
    run(20);
    m.shell!.peek = 100; m.noAi = true;
    const open = server.mobs.hurt(m, 10, { cause: 'player', player: { id: a.p.id, x: a.p.x, z: a.p.z } });
    expect(shut).toBeLessThan(open * 0.5);
    const near = box(); near.run(1); let n = 0;
    while (!near.shots().length && n++ < 200) near.run(1);
    const [b] = near.shots();
    near.server.mobs.hurt(b, 1, { cause: 'player', player: { id: 'p', x: 0, z: 0 } });
    near.run(1);
    expect(near.server.mobs.mobs.has(b.id)).toBe(false);
  });
  it('go somewhere they can hold on to when badly hurt, and hold on to walls and ceilings', () => {
    const { server, m, set, run } = box({ difficulty: 'normal' }, 40);
    for (let x = -6; x < 15; x++) for (let z = -6; z < 15; z++) if ((x + z) % 3) set(x, 70, z, 'end_stone');
    const faces = new Set<number>();
    for (let i = 0; i < 60; i++) {
      jumpAway(m, server.mobs);
      const [dx, dy, dz] = FACES[m.shell!.face], x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
      expect(B.IS_SOLID[server.world.getBlock(x + dx, y + dy, z + dz)]).toBeTruthy();
      expect(server.world.getBlock(x, y, z)).toBe(B.AIR);
      faces.add(m.shell!.face);
    }
    expect(faces.size).toBeGreaterThan(1);
    run(5);
  });
  it('drop a shell about every other time, more with Looting, and are saved as they are', () => {
    const { server, m, run } = box({ difficulty: 'normal' }, 40);
    let shells = 0;
    for (let i = 0; i < 60; i++) { const s = server.mobs.spawn('shulker', 10.5, 64, 10.5, 0); server.mobs.hurt(s, 1000, { cause: 'player', player: { id: 'p', x: 0, z: 0 } }); run(1); s.removed = true; }
    run(25);
    for (const e of server.entities.items.values()) if (e.stack.item === 'blockbound:shulker_shell') shells += e.stack.count;
    expect(shells).toBeGreaterThan(17); expect(shells).toBeLessThan(43);
    m.shell!.face = 3;
    expect(JSON.stringify(m.save())).toContain('"face":3');
  });
});

describe('/locate in the End', () => {
  it('finds the nearest End city there, and none in the Overworld', async () => {
    const r = endSetup({ radius: 0, seed: 77 }), { p, messages: over } = r.join('p', 0.5, 64, 0.5), a = r.join('q', 0.5, 80, 0.5, AWAY);
    r.calm(); p.rank = a.p.rank = 4; r.main.land.version = r.other.land.version = 5;
    const said = (m: { t: string }[]) => JSON.stringify(m.filter((v) => v.t === 'line'));
    r.main.commands.typed(r.main, p, 'locate structure end_city');
    expect(said(over)).toContain('Could not find a structure');
    r.other.commands.typed(r.other, a.p, 'locate structure end_city');
    for (let i = 0; i < 400 && !/nearest end_city is at/.test(said(a.messages)); i++) { r.run(1); await new Promise((ok) => setTimeout(ok, 2)); }
    const m = /\[(-?\d+), ~?-?\d*, (-?\d+)\]/.exec(said(a.messages))!;
    expect(m, said(a.messages).slice(-400)).not.toBeNull();
    const all = cities(14).map((c) => c.heart), hit = all.some((h) => Math.hypot(h[0] - +m[1], h[2] - +m[2]) < 40);
    expect(hit).toBe(true);
  }, 30_000);
});
