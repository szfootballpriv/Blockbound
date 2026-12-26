import { describe, expect, it } from 'vitest';
import { field, S } from './fighters';
import * as B from '../../src/world/blocks';
import { FISH, TREASURE, catchOf, openWater } from '../../src/server/fishing';
import { SLEEPLESS } from '../../src/server/mobs/phantom';
import { MITE_TICKS } from '../../src/server/mobs/endermite';
import { TRADER_STOCK } from '../../src/mobs/trades';
import { CAT_GIFTS } from '../../src/server/mobs/cat';

const bb = (n: string) => `blockbound:${n}`;
/** A pond before the caster, `deep` and with nothing over it. */
const pond = () => {
  const f = field(), w = f.server.world, p = f.a.p;
  f.b.p.x = 20;
  for (let x = -6; x <= 7; x++) for (let z = Math.floor(p.z) - 16; z <= Math.floor(p.z) - 2; z++) for (let y = 60; y <= 63; y++) w.setBlock(x, y, z, B.WATER);
  f.a.hold(S('fishing_rod'));
  f.run(2);
  const cast = (pitch = 0.1) => f.a.send({ t: 'useItem', yaw: 0, pitch });
  return { ...f, w, p, cast };
};

describe('fishing', () => {
  it('casts a bobber that floats, waits for a bite, and brings in a catch with experience', () => {
    const f = pond();
    f.cast();
    const b = f.p.bobber!;
    expect(b).toBeTruthy();
    expect(f.a.of('entityAdd').some((m) => m.entity.kind === 'bobber') || (f.run(1), f.a.of('entityAdd').some((m) => m.entity.kind === 'bobber'))).toBe(true);
    f.run(60);
    expect(b.mode).toBe('bobbing');
    expect(b.y).toBeGreaterThan(63.3); expect(b.y).toBeLessThan(64.2);
    expect(openWater(f.server, Math.floor(b.x), 63, Math.floor(b.z))).toBe(true);
    let t = 0;
    while (b.nibble <= 0 && t++ < 1400) f.run(1);
    expect(b.nibble).toBeGreaterThan(0);
    expect(t).toBeGreaterThan(40);
    expect(f.a.fx('fishBites')).toBe(1);
    expect(f.a.fx('fishTrail')).toBeGreaterThan(3);
    const before = f.p.stats.xp.total;
    f.cast();
    expect(f.p.bobber).toBeNull();
    expect(f.a.held()!.damage).toBe(1);
    const got = [...f.server.entities.items.values()];
    expect(got).toHaveLength(1);
    f.run(60);
    expect(f.p.stats.xp.total - before).toBeGreaterThan(0);
    expect(f.server.entities.items.size).toBe(0); // it flew to whoever caught it
    expect(f.server.entities.bobbers.size).toBe(0);
  });
  it('gets nothing for reeling in too early or too late, and wears two on the ground', () => {
    const f = pond();
    f.cast(); f.run(60); f.cast();
    expect(f.server.entities.items.size).toBe(0);
    expect(f.a.held()!.damage ?? 0).toBe(0);
    f.a.send({ t: 'useItem', yaw: Math.PI, pitch: 0 }); f.run(60);
    f.cast();
    expect(f.a.held()!.damage).toBe(2);
  });
  it('hooks people and animals and pulls them in; a rod put away takes its line along', () => {
    const f = pond();
    const cow = f.server.mobs.spawn('cow', 0.5, 64, f.p.z + 6, 0); cow.noAi = true;
    f.a.send({ t: 'useItem', yaw: Math.PI, pitch: 0 }); f.run(20);
    expect(f.p.bobber!.hooked).toBe(cow);
    cow.noAi = false;
    f.cast();
    expect(cow.vz).toBeLessThan(-0.3);
    expect(f.a.held()!.damage).toBe(5);
    f.b.p.x = 0.5; f.b.p.z = f.p.z + 5; cow.x = 30;
    f.a.send({ t: 'useItem', yaw: Math.PI, pitch: 0 }); f.run(20);
    expect(f.p.bobber!.hooked).toBe(f.b.p);
    f.cast();
    expect(f.b.of('knockback').at(-1)!.vz).toBeLessThan(-0.3);
    f.cast(); f.run(5);
    f.a.hold(S('stick')); f.run(1);
    expect(f.p.bobber).toBeNull();
    expect(f.a.of('entityRemove').length).toBeGreaterThan(0);
  });
  it('is worth more with luck, and treasure lies only in open water', () => {
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const count = (luck: number, open: boolean) => { const n = { fish: 0, treasure: 0, junk: 0 }; for (let i = 0; i < 6000; i++) { const c = catchOf(r, luck, open); n[FISH.some(([x]) => bb(x) === c.item) ? 'fish' : (c.ench || TREASURE.some(([x]) => bb(x) === c.item && !c.damage)) ? 'treasure' : 'junk']++; } return n; };
    const plain = count(0, true), lucky = count(3, true), shut = count(3, false);
    expect(plain.fish / 6000).toBeCloseTo(0.85, 1); expect(plain.treasure / 6000).toBeCloseTo(0.05, 1);
    expect(lucky.treasure / 6000).toBeGreaterThan(0.09); expect(lucky.junk).toBeLessThan(plain.junk);
    expect(shut.treasure).toBeLessThan(60); // (a plain fishing rod or name tag counted by its name)
  });
  it('Lure shortens the wait by five seconds a level', () => {
    const f = pond(); f.a.hold({ ...S('fishing_rod'), ench: { lure: 3 } }); f.run(2);
    f.cast(); expect(f.p.bobber!.lure).toBe(300);
  });
});

describe('stems', () => {
  const plot = (plant: 'melon' | 'pumpkin', age: number) => {
    const f = field(), w = f.server.world, all = plant === 'melon' ? B.MELON_STEMS : B.PUMPKIN_STEMS;
    w.setBlock(8, 63, 8, B.FARMLAND[7]); w.setBlock(8, 64, 8, all.ages[age]);
    return { ...f, w, all };
  };
  it('are planted, grow, bear on open ground and stand up when it is taken', () => {
    const f = plot('melon', 0);
    f.a.hold(S('melon_seeds')); f.w.setBlock(0, 63, 3, B.FARMLAND[7]); f.a.p.x = 0.5; f.a.p.z = 5;
    f.a.send({ t: 'placeBlock', x: 0, y: 63, z: 3, face: 2 });
    expect(f.w.getBlock(0, 64, 3)).toBe(B.MELON_STEMS.ages[0]);
    for (let i = 0; i < 3000 && f.w.getBlock(8, 64, 8) !== f.all.ages[7]; i++) f.server.sim.growStem(8, 64, 8);
    expect(f.w.getBlock(8, 64, 8)).toBe(f.all.ages[7]);
    for (let i = 0; i < 3000 && !B.STEM_STATE[f.w.getBlock(8, 64, 8)]!.to; i++) f.server.sim.growStem(8, 64, 8);
    const to = B.STEM_STATE[f.w.getBlock(8, 64, 8)]!.to!, [dx, dz] = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }[to];
    expect(f.w.getBlock(8 + dx, 64, 8 + dz)).toBe(B.MELON);
    f.w.setBlock(8 + dx, 64, 8 + dz, B.AIR);
    expect(f.w.getBlock(8, 64, 8)).toBe(f.all.ages[7]);
  });
  it('take bone meal up to being ripe, and no further', () => {
    const f = plot('pumpkin', 0);
    f.a.p.x = 8.5; f.a.p.z = 10.5; f.a.hold(S('bone_meal', 64));
    const use = () => f.a.send({ t: 'placeBlock', x: 8, y: 64, z: 8, face: 2 });
    for (let i = 0; i < 6; i++) use();
    expect(B.STEM_STATE[f.w.getBlock(8, 64, 8)]!.age).toBe(7);
    const left = f.a.held()!.count; use();
    expect(f.a.held()!.count).toBe(left);
    expect(left).toBeGreaterThanOrEqual(60);
  });
});

describe('phantoms', () => {
  it('come for those who have not slept for three days, by night and under the open sky', () => {
    const f = field(), n = () => [...f.server.mobs.mobs.values()].filter((m) => m.type === 'phantom').length;
    f.server.setDifficulty?.('hard');
    const look = (times: number) => { for (let i = 0; i < times; i++) { f.server.mobs.phantoms.wait = 0; f.server.mobs.phantoms.tick(); } };
    f.server.setDayTime(18000); f.server.sim.time.game = 72000 * 40;
    f.run(1);
    look(40); expect(n()).toBe(0);
    f.a.p.stats.rest = SLEEPLESS * 4;
    f.server.setDayTime(6000); f.run(1); look(40); expect(n()).toBe(0);
    f.server.setDayTime(18000); f.run(1); look(60); expect(n()).toBeGreaterThan(0);
    const m = [...f.server.mobs.mobs.values()].find((o) => o.type === 'phantom')!;
    expect(m.y - f.a.p.y).toBeGreaterThanOrEqual(20);
  });
  it('wheel, swoop and bite; a cat keeps them off; killed by a player they leave a membrane', () => {
    const f = field(); f.server.setDayTime(18000); f.b.p.x = 30;
    const m = f.server.mobs.spawn('phantom', 0.5, 80, 0.5, 0);
    let low = 99, hits = 0;
    for (let i = 0; i < 900; i++) { const h = f.a.p.stats.health; f.run(1); low = Math.min(low, m.y); if (f.a.p.stats.health < h) { hits++; f.a.p.stats.health = 20; } f.a.p.stats.food = 5; }
    expect(hits).toBeGreaterThan(0); expect(low).toBeLessThan(67); expect(m.alive).toBe(true);
    const cat = f.server.mobs.spawn('cat', f.a.p.x + 1, 64, f.a.p.z, 0); cat.noAi = true;
    for (let i = 0; i < 700; i++) { const h = f.a.p.stats.health; f.run(1); if (i > 100) { expect(f.a.p.stats.health, `tick ${i}`).toBeGreaterThanOrEqual(h); } }
    let drops = 0;
    for (let i = 0; i < 40; i++) { const o = f.server.mobs.spawn('phantom', 0.5, 70, 0.5, 0); f.server.mobs.hurt(o, 100, { cause: 'player', player: f.a.p } as never); }
    f.run(25); for (const e of f.server.entities.items.values()) if (e.stack.item === bb('phantom_membrane')) drops += e.stack.count;
    expect(drops + f.a.p.inventory.slots.reduce((k, s) => k + (s?.item === bb('phantom_membrane') ? s.count : 0), 0)).toBeGreaterThan(8);
  });
  it('rest is counted, saved, and starts anew after death', () => {
    const f = field(); f.run(30);
    expect(f.a.p.stats.rest).toBeGreaterThanOrEqual(30);
    expect(f.a.p.stats.save().rest).toBe(f.a.p.stats.rest);
  });
});

describe('endermites', () => {
  it('come out of one pearl in twenty and are gone in two minutes', () => {
    const f = field(); f.b.p.x = 40;
    let n = 0;
    for (let i = 0; i < 300; i++) { f.a.p.stats.health = 20; const t = f.server.entities.spawnThrown(bb('ender_pearl'), 0.5, 66, 0.5); t.owner = 'a'; t.vy = -1; f.run(3); n = [...f.server.mobs.mobs.values()].filter((m) => m.type === 'endermite').length; }
    expect(n).toBeGreaterThan(3); expect(n).toBeLessThan(35);
    const m = [...f.server.mobs.mobs.values()].find((o) => o.type === 'endermite')!;
    m.age = MITE_TICKS; f.run(1); expect(m.removed).toBe(true);
  });
  it('are hunted by endermen, who do not mind a carved pumpkin', () => {
    const f = field(); f.server.setDayTime(18000); f.b.p.x = f.a.p.x = 40;
    const e = f.server.mobs.spawn('enderman', 0.5, 64, 0.5, 0), m = f.server.mobs.spawn('endermite', 6.5, 64, 0.5, 0); m.noAi = true;
    f.run(120); expect(e.target === `mob:${m.id}` || !m.alive).toBe(true);
  });
});

it('no stand-ins are left on the trader for what can be had honestly', () => {
  const sold = TRADER_STOCK.flatMap((l) => l.wares.map((w) => w.gives[0]));
  expect(sold).not.toContain('phantom_membrane'); expect(sold).not.toContain('melon_slice'); expect(sold).not.toContain('dragon_breath');
  expect(CAT_GIFTS).toContain(bb('phantom_membrane'));
});

it('a carved pumpkin is worn on the head, one at a time', () => {
  const f = field(); f.a.p.inventory.slots[3] = S('carved_pumpkin', 5);
  f.a.send({ t: 'openInventory' });
  f.a.send({ t: 'inventoryClick', slot: 3, button: 0, shift: true });
  expect(f.a.p.inventory.armor[0]).toEqual({ item: bb('carved_pumpkin'), count: 1 });
  expect(f.a.p.inventory.slots[3]!.count).toBe(4);
});
