import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer, type ServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { ITEMS, getItem } from '../../src/inventory/items';
import { POTION_IDS, arrowItem, potionItem, type PotionId } from '../../src/inventory/potions';
import { allBrews, brew } from '../../src/inventory/brewing';
import { sanitize } from '../../src/inventory/Inventory';
import { craftingResult } from '../../src/inventory/recipes';
import { TRADES, TRADER_STOCK, offerOf } from '../../src/mobs/trades';
import { Arrow } from '../../src/server/arrows';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import { rollLoot } from '../../src/server/loot';
import type { MobType } from '../../src/mobs/defs';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup() {
  const world = flatWorld(4, 60);
  const server = new GameServer(world, { seed: 5, spawn: { x: 40, y: 64, z: 40 }, difficulty: 'normal' });
  server.setDayTime(18000);
  server.mobs.spawning = false;
  const got: ServerMessage[] = [];
  const join = (id: string, x: number, z: number) => { const p = createServerPlayer({ id, x, y: 60, z, gameMode: 'survival', send: (m) => { got.push(m); } }); server.addPlayer(p); return p; };
  const p = join('p', 0.5, 6.5);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const mob = (t: MobType, x = 0.5, z = 0.5) => { const m = server.mobs.spawn(t, x, 60, z); m.noAi = true; return m; };
  /** One arrow of this potion straight into someone. */
  const arrow = (tip: PotionId, at: { x: number; y: number; z: number }) => { const a = server.entities.spawnArrow(at.x, at.y + 1, at.z + 2); a.as(arrowItem(tip)); a.shoot(0, 0, -1, 1.5, 0, server.rand); return a; };
  const bow = (ammo: string, n = 1) => {
    p.yaw = 0; p.pitch = 0;
    p.inventory.slots[0] = { item: 'blockbound:bow', count: 1 }; p.inventory.slots[1] = { item: ammo, count: n }; p.inventory.selected = 0;
    server.handle('p', { t: 'useItem', yaw: 0, pitch: 0 }); server.handle('p', { t: 'startUse' }); run(25); server.handle('p', { t: 'stopUse' });
  };
  const all = (t: MobType) => [...server.mobs.mobs.values()].filter((m) => m.type === t && m.alive);
  return { world, server, p, got, run, mob, arrow, bow, join, all };
}

describe('tipped arrows', () => {
  it('come in every potion, eight from eight arrows round a lingering potion', () => {
    for (const id of POTION_IDS) {
      expect(getItem(arrowItem(id))?.tip).toBe(id);
      const a = { item: 'blockbound:arrow', count: 1 }, grid = [a, a, a, a, { item: potionItem(id, 'lingering'), count: 1 }, a, a, a, a];
      expect(craftingResult(grid, 3)).toEqual({ item: arrowItem(id), count: 8 });
      expect(craftingResult(grid.map((s, i) => (i === 4 ? { item: potionItem(id, 'splash'), count: 1 } : s)), 3)).toBeNull();
    }
    expect([getItem(arrowItem('long_poison'))!.displayName, getItem(arrowItem('water'))!.displayName, getItem(arrowItem('awkward'))!.displayName, getItem(arrowItem('turtle_master'))!.displayName])
      .toEqual(['Arrow of Poison', 'Arrow of Splashing', 'Tipped Arrow', 'Arrow of the Turtle Master']);
  });
  it('do what the potion does for an eighth of the time, and all at once what acts at once', () => {
    const s = setup(), cow = s.mob('cow');
    s.arrow('strong_slowness', cow); s.run(4);
    expect(cow.effects.get('slowness')?.amplifier).toBe(3);
    expect(cow.effects.get('slowness')!.duration).toBeGreaterThan(40); expect(cow.effects.get('slowness')!.duration).toBeLessThanOrEqual(50);
    const pig = s.mob('pig', 4.5);
    s.arrow('turtle_master', pig); s.run(4);
    expect([...pig.effects.keys()].sort()).toEqual(['resistance', 'slowness']);
    // Harming does more than the arrow; and it heals the dead.
    const golem = s.mob('iron_golem', -4.5), dry = s.mob('iron_golem', -8.5);
    s.arrow('strong_harming', golem); s.arrow('water', dry); s.run(4);
    expect(golem.maxHealth - golem.health).toBeGreaterThan(dry.maxHealth - dry.health + 5);
    const zombie = s.mob('zombie', 8.5); zombie.health = 10;
    s.arrow('strong_harming', zombie); s.run(4);
    expect(zombie.health).toBeGreaterThan(10);
  });
  it('fly from a bow and a crossbow, are used up even with Infinity, and come back when picked up', () => {
    const s = setup(), cow = s.mob('cow', 0.5, -2.5);
    s.bow(arrowItem('long_poison'), 2);
    expect(s.p.inventory.slots[1]?.count).toBe(1);
    s.run(12);
    expect(cow.effects.get('poison')?.duration).toBeGreaterThan(150);
    s.p.inventory.slots[0] = { item: 'blockbound:bow', count: 1, ench: { infinity: 1 } };
    s.server.handle('p', { t: 'useItem', yaw: 0, pitch: 0 }); s.server.handle('p', { t: 'startUse' }); s.run(25); s.server.handle('p', { t: 'stopUse' });
    expect(s.p.inventory.slots[1]).toBeNull();
    const a = [...s.server.entities.arrows.values()].at(-1)!;
    expect([a.item, a.pickup]).toEqual([arrowItem('long_poison'), 'allowed']);
    // Loaded into a crossbow it is the same arrow that comes out, also after saving.
    const t = setup();
    t.p.inventory.slots[0] = { item: 'blockbound:crossbow', count: 1 }; t.p.inventory.slots[1] = { item: arrowItem('weakness'), count: 1 }; t.p.inventory.selected = 0;
    t.server.handle('p', { t: 'useItem', yaw: 0, pitch: 0 }); t.server.handle('p', { t: 'startUse' }); t.run(30); t.server.handle('p', { t: 'stopUse' });
    expect(t.p.inventory.slots[0]?.loaded).toBe('arrow:weakness');
    expect(sanitize(JSON.parse(JSON.stringify(t.p.inventory.slots[0])))?.loaded).toBe('arrow:weakness');
    expect(sanitize({ item: 'blockbound:crossbow', count: 1, loaded: 'arrow:toString' as never })?.loaded).toBeUndefined();
    t.run(3); t.server.handle('p', { t: 'useItem', yaw: 0, pitch: 0 });
    expect([...t.server.entities.arrows.values()][0]?.tip).toBe('weakness');
  });
  it('are kept in a save, lose the potion after half a minute on the ground, and leave a dispenser whole', () => {
    const s = setup(), a = s.server.entities.spawnArrow(3.5, 62, 3.5);
    a.as(arrowItem('swiftness')); a.vy = -1;
    expect(Arrow.load(99, JSON.parse(JSON.stringify(a.save())))?.tip).toBe('swiftness');
    expect(Arrow.load(99, { ...a.save(), tip: 'nonsense' as never })?.tip).toBeNull();
    expect(a.state().colour).toBeDefined();
    s.run(400); expect(a.tip).toBe('swiftness');
    s.run(260); expect([a.tip, a.item, a.removed]).toEqual([null, 'blockbound:arrow', false]);
  });
  it('are what strays, bogged and parched leave now and then, and what fletchers and trials have', () => {
    const seen = new Map<string, number>();
    for (const [t, tip] of [['stray', 'slowness'], ['bogged', 'poison'], ['parched', 'weakness'], ['skeleton', null]] as const) {
      const s = setup();
      for (let i = 0; i < 40; i++) { const m = s.mob(t); s.server.mobs.hurt(m, 1000, { cause: 'player', player: { id: 'p', x: 0, z: 6 } }); }
      const got = [...s.server.entities.items.values()].map((e) => e.stack).filter((k) => /_arrow$/.test(k.item));
      if (tip) expect(got.every((k) => k.item === arrowItem(tip))).toBe(true);
      seen.set(t, got.reduce((n, k) => n + k.count, 0));
    }
    for (const t of ['stray', 'bogged', 'parched']) { expect(seen.get(t)).toBeGreaterThan(8); expect(seen.get(t)).toBeLessThan(32); }
    expect(seen.get('skeleton')).toBe(0);
    const w = TRADES.fletcher[4].find((x) => x.tipped)!, kinds = new Set(Array.from({ length: 200 }, (_, i) => offerOf(w, () => ((i * 7919) % 1000) / 1000).gives.item));
    expect(kinds.size).toBeGreaterThan(20);
    expect([...kinds].every((k) => getItem(k)?.tip && getItem(k)!.tip !== 'luck' && getItem(k)!.tip !== 'water')).toBe(true);
    const found = new Set<string>();
    for (let i = 0; i < 300; i++) for (const k of rollLoot('spawner_items_to_drop_when_ominous', i)) found.add(k.item);
    expect([...found].filter((k) => /_arrow$|lingering/.test(k)).length).toBe(9);
  });
  it('and traders have nothing the game does not know', () => {
    for (const w of [...Object.values(TRADES).flat(2), ...TRADER_STOCK.flatMap((l) => l.wares)]) for (const [i] of [w.a, ...(w.b ? [w.b] : []), w.gives]) expect(ITEMS.has(`blockbound:${i}`), i).toBe(true);
    expect(TRADER_STOCK.map((l) => l.wares.length)).toEqual([6, 16, 80]);
  });
});

describe('the newest potions', () => {
  it('are brewed as in Java', () => {
    const awkward = potionItem('awkward');
    for (const [i, id] of [['stone', 'infested'], ['slime_block', 'oozing'], ['cobweb', 'weaving'], ['breeze_rod', 'wind_charged'], ['ice_ball', 'freezing']] as const) {
      expect(brew(awkward, `blockbound:${i}`)).toBe(potionItem(id));
      expect(brew(potionItem('water'), `blockbound:${i}`)).toBe(potionItem('mundane'));
      expect(brew(potionItem(id), 'blockbound:gunpowder')).toBe(potionItem(id, 'splash'));
      expect(brew(potionItem(id), 'blockbound:redstone')).toBe(id === 'freezing' ? potionItem('long_freezing') : null);
    }
    expect(allBrews().every(([a, , b]) => ITEMS.has(a) && ITEMS.has(b))).toBe(true);
  });
  const give = (p: ServerPlayer, id: Parameters<ServerPlayer['stats']['addEffect']>[0]) => p.stats.addEffect(id, 4000, 0);
  it('Infested: silverfish come out one blow in ten, but never out of silverfish', () => {
    const s = setup(), g = s.mob('iron_golem');
    s.server.mobs.addEffect(g, 'infested', 4000);
    let blows = 0;
    for (; blows < 200; blows++) { g.health = g.maxHealth; g.invulnerable = 0; s.server.mobs.hurt(g, 1, { cause: 'magic' }); }
    expect(s.all('silverfish').length).toBeGreaterThan(12); expect(s.all('silverfish').length).toBeLessThan(55);
    expect(s.server.mobs.addEffect(s.mob('silverfish', 9.5), 'infested', 100)).toBe(false);
    const n = s.all('silverfish').length;
    give(s.p, 'infested');
    for (let i = 0; i < 100; i++) { s.p.stats.health = 20; s.p.stats.invulnerable = 0; s.server.damage(s.p, 1, 'magic'); }
    expect(s.all('silverfish').length).toBeGreaterThan(n);
  });
  it('Oozing leaves two slimes, Weaving webs, Wind Charged a burst', () => {
    const s = setup(), pig = s.mob('pig');
    s.server.mobs.addEffect(pig, 'oozing', 4000);
    s.server.mobs.hurt(pig, 100, { cause: 'magic' }); s.run(25);
    expect(s.all('slime').map((m) => m.variant)).toEqual(['2', '2']);
    expect(s.server.mobs.addEffect(s.all('slime')[0], 'oozing', 100)).toBe(false);
    const webs = () => { let n = 0; for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 59; y < 64; y++) if (s.world.getBlock(x, y, z) === B.COBWEB) n++; return n; };
    const cow = s.mob('cow', 8.5, -8.5);
    s.server.mobs.addEffect(cow, 'weaving', 4000); s.server.mobs.hurt(cow, 100, { cause: 'magic' }); s.run(25);
    expect(webs()).toBeGreaterThanOrEqual(1); expect(webs()).toBeLessThanOrEqual(3);
    const n = webs();
    s.server.gamerules.set('mob_griefing', false);
    const hen = s.mob('cow', -8.5, -8.5);
    s.server.mobs.addEffect(hen, 'weaving', 4000); s.server.mobs.hurt(hen, 100, { cause: 'magic' }); s.run(25);
    expect(webs()).toBe(n);
    const sheep = s.mob('sheep', -4.5, 6.5), near = s.mob('sheep', -4.5, 8.5);
    s.server.mobs.addEffect(sheep, 'wind_charged', 4000); s.server.mobs.hurt(sheep, 100, { cause: 'magic' });
    let up = 0; s.run(40, () => { up = Math.max(up, Math.hypot(near.vx, near.vz)); return false; });
    expect(up).toBeGreaterThan(0.1);
    // A player too, the moment they die.
    const q = s.join('q', 6.5, 6.5), before = s.all('slime').length;
    give(q, 'oozing'); s.server.damage(q, 100, 'magic');
    expect(s.all('slime').length).toBe(before + 2);
  });
  it('Weaving goes through webs with half the trouble', () => {
    const go = (weaves: boolean): number => {
      const w = flatWorld(2, 60);
      for (let z = 0; z < 8; z++) for (let y = 60; y < 63; y++) w.setBlock(0, y, z, B.COBWEB);
      const s = createPhysicsState(0.5, 60, 7.5);
      for (let i = 0; i < 40; i++) tickPhysics(s, { forward: 1, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0, descend: false, weaves } as never, w);
      return 7.5 - s.z;
    };
    expect(go(false)).toBeGreaterThan(0.2);
    expect(go(true) / go(false)).toBeCloseTo(2, 0);
  });
  it('Freezing is powder snow without the snow: seven seconds, then it hurts; leather keeps it out', () => {
    const s = setup();
    give(s.p, 'freezing');
    s.run(130); expect([s.p.stats.health, s.p.stats.cold > 0.8]).toEqual([20, true]);
    s.run(100); expect(s.p.stats.health).toBeLessThan(20);
    const q = s.join('q', 6.5, 6.5);
    q.inventory.armor[3] = { item: 'blockbound:leather_boots', count: 1 };
    give(q, 'freezing'); s.run(200);
    expect(q.stats.health).toBe(20);
    const blaze = s.mob('blaze', -4.5), cow = s.mob('cow', 4.5);
    s.server.mobs.addEffect(blaze, 'freezing', 4000); s.server.mobs.addEffect(cow, 'freezing', 4000);
    s.run(200);
    expect(blaze.maxHealth - blaze.health).toBeGreaterThanOrEqual(5); expect(cow.maxHealth - cow.health).toBeGreaterThanOrEqual(1);
    expect(blaze.maxHealth - blaze.health).toBe(5 * (cow.maxHealth - cow.health));
  });
});

describe('a creeper with something in it', () => {
  it('leaves a cloud of it, two and a half blocks wide and gone in fifteen seconds, that others feel for a quarter of the time', () => {
    const s = setup(), c = s.mob('creeper', 8.5, 0.5), sheep = s.mob('sheep', 8.5, 14.5);
    s.server.gamerules.set('mob_griefing', false); // (no hole for the sheep to fall into)
    c.addEffect('strength', 800, 1); c.addEffect('speed', 400);
    c.noAi = false; c.creeper!.lit = true;
    s.run(40, () => !c.alive || !s.server.mobs.mobs.has(c.id));
    const clouds = [...s.server.entities.clouds.values()];
    expect(clouds).toHaveLength(1);
    expect(clouds[0].radius).toBeCloseTo(2.5, 1);
    expect(clouds[0].mix!.map((e) => e.id).sort()).toEqual(['speed', 'strength']);
    expect(clouds[0].state().colour).not.toBe(0xc83cff);
    // As it was after being saved.
    const again = JSON.parse(JSON.stringify(clouds[0].save()));
    expect(again.mix).toHaveLength(2);
    sheep.x = clouds[0].x; sheep.z = clouds[0].z; sheep.y = clouds[0].y;
    s.run(20);
    expect(sheep.effects.get('strength')?.amplifier).toBe(1);
    expect(sheep.effects.get('strength')!.duration).toBeGreaterThan(150); expect(sheep.effects.get('strength')!.duration).toBeLessThanOrEqual(200);
    s.run(300);
    expect(s.server.entities.clouds.size).toBe(0);
  });
  it('one with nothing in it leaves none', () => {
    const s = setup(), c = s.mob('creeper', 8.5, 0.5);
    c.noAi = false; c.creeper!.lit = true;
    s.run(40);
    expect(c.alive && s.server.mobs.mobs.has(c.id)).toBe(false);
    expect(s.server.entities.clouds.size).toBe(0);
  });
});
