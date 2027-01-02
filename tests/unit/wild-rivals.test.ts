import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { getItem } from '../../src/inventory/items';
import { SMELTING } from '../../src/inventory/recipes';
import { MEAT_ANIMALS, WILD_MEAT } from '../../src/inventory/wildMeat';
import { TILE_NAMES } from '../../src/engine/tiles';
import { MOBS, WOLF_FOOD, type MobType } from '../../src/mobs/defs';
import { dine, rivals } from '../../src/server/mobs/wild';
import { leads } from '../../src/server/mobs/family';
import type { Mob } from '../../src/server/mobs/Mob';
import * as B from '../../src/world/blocks';
import { flatWorld } from './helpers';

function setup(o: { seed?: number; x?: number; peaceful?: boolean } = {}) {
  const world = flatWorld(3, 64);
  const server = new GameServer(world, { seed: o.seed ?? 5, spawn: { x: 40, y: 64, z: 40 } });
  server.mobs.spawning = false;
  if (o.peaceful) server.setDifficulty('peaceful');
  server.setDayTime(6000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 34.5, y: 64, z: 0.5, gameMode: 'creative', send: () => {} });
  server.addPlayer(p);
  return { world, server, p };
}
const ticks = (s: GameServer, n: number, each?: () => boolean | void) => { for (let i = 0; i < n; i++) { s.tick(); if (each?.()) return i; } return n; };
/** Not hungry, and ready for a fight only when asked for. */
function wild(s: GameServer, type: MobType, x: number, z = 0.5, ready = false): Mob {
  const m = s.mobs.spawn(type, x, 64, z, 0);
  m.huntWait = 1e6; m.jumpWait = 1e6; m.rivalWait = ready ? 0 : 1e6;
  if (MOBS[type].wild) m.variant = type === 'lion' ? 'female' : m.variant;
  return m;
}
/** It keeps wanting that fight, however often it leaves it at a roar. */
const keen = (m: Mob): void => { if (m.rivalWait > 0 && m.target === null && m.roar === 0) m.rivalWait = 0; };
/** They do not lose each other while one of them makes up its mind. */
const together = (a: Mob, b: Mob): void => { if (Math.hypot(a.x - b.x, a.z - b.z) > 7 && a.target === null && b.target === null) { a.x = a.z = b.z = 0.5; b.x = 6.5; a.stopNavigation(); b.stopNavigation(); } };
const items = (s: GameServer, id: string) => [...s.entities.items.values()].filter((e) => e.stack.item === `blockbound:${id}`).reduce((n, e) => n + e.stack.count, 0);

describe('rivals', () => {
  it('a tiger goes for a leopard first, and lets it run once it has had enough', () => {
    let fled = 0, fights = 0, struck = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { server } = setup({ seed });
      const tiger = wild(server, 'tiger', 0.5, 0.5, true), leopard = wild(server, 'leopard', 9.5);
      leopard.noAi = false;
      let first: string | null = null;
      ticks(server, 1200, () => {
        if (!first && tiger.target === `mob:${leopard.id}`) first = 'tiger';
        if (!first && leopard.target === `mob:${tiger.id}`) first = 'leopard';
        return first !== null && tiger.target === null && leopard.target === null && tiger.roar === 0;
      });
      if (first) fights++;
      expect(first ?? 'tiger').toBe('tiger');
      expect(tiger.alive).toBe(true);
      if (leopard.health < leopard.maxHealth) struck++;
      if (leopard.alive && leopard.health < leopard.maxHealth) fled++;
      expect(tiger.rivalWait).toBeGreaterThan(first ? 1000 : -1);
    }
    expect(fights).toBeGreaterThanOrEqual(4);
    expect(struck).toBeGreaterThanOrEqual(3);
    expect(fled).toBeGreaterThanOrEqual(2);
  });

  it('two bears that are not kin find out who is the stronger, and seldom to the death; the winner roars', () => {
    let died = 0;
    for (const seed of [3, 4, 5, 6, 7, 8]) {
      const { server } = setup({ seed });
      const a = wild(server, 'bear', 0.5, 0.5, true), b = wild(server, 'bear', 6.5);
      let fought = false, roared = false;
      ticks(server, 3000, () => { fought ||= a.target === `mob:${b.id}`; if (!fought) { keen(a); together(a, b); } else roared ||= a.roar > 0 || b.roar > 0; return fought && roared && a.target === null && b.target === null; });
      expect(fought).toBe(true);
      ticks(server, 300);
      expect(roared).toBe(true);
      expect(a.alive || b.alive).toBe(true);
      if (!a.alive || !b.alive) died++;
      expect(Math.min(a.health / a.maxHealth, b.health / b.maxHealth)).toBeLessThan(0.55);
      for (const m of [a, b]) if (m.alive) expect([m.target, m.fleeing]).toEqual([null, null]);
    }
    expect(died).toBeLessThanOrEqual(3);
  });

  it('elephant bulls fight without the herd, which does not run from its own either', () => {
    const { server } = setup({ seed: 8 });
    const a = wild(server, 'elephant', 0.5, 0.5, true), b = wild(server, 'elephant', 8.5), cow = wild(server, 'elephant', 4.5, 7.5);
    a.variant = b.variant = 'bull'; cow.variant = 'cow';
    let fought = false, cowIn = false;
    ticks(server, 3000, () => { fought ||= a.target === `mob:${b.id}`; if (!fought) keen(a); cowIn ||= cow.target !== null || cow.fleeing !== null; });
    expect(fought).toBe(true);
    expect(cowIn).toBe(false);
    expect([a.alive, b.alive]).toEqual([true, true]);
  });

  it('nobody picks a fight with a pet, one with a name, a young one or its own kin; hyenas take on a lion only as a pack', () => {
    const { server } = setup();
    const lion = wild(server, 'lion', 0.5), h = wild(server, 'hyena', 5.5), env = server.mobs;
    expect(rivals(lion, h, env)).toBe(true);
    expect(rivals(h, lion, env)).toBe(false);
    for (let i = 0; i < 4; i++) wild(server, 'hyena', 5.5, 2.5 + i);
    expect(rivals(h, lion, env)).toBe(true);
    h.customName = 'Rex'; expect(rivals(lion, h, env)).toBe(false);
    h.customName = ''; h.setGrowAge(-1000); expect(rivals(lion, h, env)).toBe(false);
    h.setGrowAge(0); h.health = 3; expect(rivals(lion, h, env)).toBe(false);
    const a = wild(server, 'bear', 20.5), b = wild(server, 'bear', 23.5);
    expect(rivals(a, b, env)).toBe(true);
    a.tag = 'mum'; b.mother = 'mum';
    expect([rivals(a, b, env), rivals(b, a, env)]).toEqual([false, false]);
    expect(rivals(wild(server, 'giraffe', 30.5), lion, env)).toBe(false);
  });

  it('happens on Peaceful too, but only where there is somebody to see it', () => {
    const near = setup({ seed: 3, peaceful: true });
    const a = wild(near.server, 'bear', 0.5, 0.5, true); wild(near.server, 'bear', 6.5);
    expect(ticks(near.server, 3000, () => { keen(a); return a.target !== null; })).toBeLessThan(3000);
    const far = setup({ seed: 3 });
    far.p.z = far.p.x = 80;
    const c = wild(far.server, 'bear', 0.5, 0.5, true); wild(far.server, 'bear', 6.5);
    expect(ticks(far.server, 600, () => c.target !== null)).toBe(600);
  });

  it('set down side by side with eggs, a lion and a tiger are at it within half a minute, also in Peaceful', () => {
    let fought = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { server } = setup({ seed, x: 0.5, peaceful: seed % 2 === 0 });
      const lion = server.mobs.spawnFinalized('lion', -4, 64, 0.5, 0, 'egg'), tiger = server.mobs.spawnFinalized('tiger', 4, 64, 0.5, 0, 'egg');
      if (ticks(server, 600, () => lion.target === `mob:${tiger.id}` || tiger.target === `mob:${lion.id}`) < 600) fought++;
    }
    expect(fought).toBeGreaterThanOrEqual(7);
  });

  it('any two of the big ones set down together with eggs fight, whatever they are', () => {
    const big: MobType[] = ['lion', 'tiger', 'bear', 'elephant', 'gorilla', 'bison', 'hippo', 'crocodile'], shy: string[] = [];
    for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) {
      let fought = 0;
      for (const seed of [2, 3]) {
        const { server } = setup({ seed, x: 0.5 });
        const a = server.mobs.spawnFinalized(big[i], -3, 64, 0.5, 0, 'egg'), b = server.mobs.spawnFinalized(big[j], 3, 64, 0.5, 0, 'egg');
        if (ticks(server, 600, () => a.health < a.maxHealth || b.health < b.maxHealth) < 600) fought++;
      }
      if (!fought) shy.push(`${big[i]} and ${big[j]}`);
    }
    expect(shy).toEqual([]);
  }, 30_000);

  it('wounds of the wild ones close by themselves, slowly, so that they fight again some day', () => {
    const { server } = setup();
    const m = wild(server, 'tiger', 0.5);
    m.health = 20;
    ticks(server, 600);
    expect(m.health).toBeGreaterThanOrEqual(29);
    expect(m.health).toBeLessThanOrEqual(31);
  });

  it('they use their special moves on each other too, both sides', () => {
    let fought = 0, used = 0;
    const by = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) {
      const { server } = setup({ seed });
      wild(server, 'lion', -3, 0.5, true); wild(server, 'tiger', 3, 0.5);
      const attack = server.mobs.attack.bind(server.mobs);
      let special = false, last = 0, i = 0;
      server.mobs.attack = (m, t) => { const hit = attack(m, t); if (hit) { last = i; if (m.special) { special = true; by.add(m.type); } } return hit; };
      for (; i < 1200 && !(last && i - last > 200); i++) server.tick();
      if (last) fought++;
      if (special) used++;
    }
    expect(fought).toBeGreaterThanOrEqual(8);
    expect(used).toBeGreaterThanOrEqual(fought - 2);
    expect([...by].sort()).toEqual(['lion', 'tiger']);
  });

  it('only the one that is worse off runs, the winner stays and roars, and some fights end in death', () => {
    const pairs: [MobType, MobType][] = [['tiger', 'bear'], ['lion', 'tiger'], ['hippo', 'elephant'], ['crocodile', 'bison']];
    let over = 0, dead = 0, ran = 0, roared = 0;
    const wrong: string[] = [];
    for (const [one, two] of pairs) for (let seed = 1; seed <= 12; seed++) {
      const { server } = setup({ seed, x: 0.5 });
      const a = server.mobs.spawnFinalized(one, -3, 64, 0.5, 0, 'egg'), b = server.mobs.spawnFinalized(two, 3, 64, 0.5, 0, 'egg');
      const left = (m: Mob) => m.health / m.maxHealth, off = (m: Mob, o: Mob) => m.fleeing?.from === `mob:${o.id}`;
      if (ticks(server, 4000, () => !a.alive || !b.alive || off(a, b) || off(b, a)) === 4000) continue;
      over++;
      const winner = !a.alive || off(a, b) ? b : a, loser = winner === a ? b : a;
      if (!loser.alive) dead++; else { ran++; if (left(loser) > left(winner)) wrong.push(`${loser.type} ${seed} ran while better off`); }
      let roar = false;
      for (let i = 0; i < 100; i++) { server.tick(); roar ||= winner.roar > 0; if (winner.fleeing) { wrong.push(`${winner.type} ${seed} won and ran`); break; } }
      if (roar) roared++;
    }
    expect(wrong).toEqual([]);
    expect(over).toBeGreaterThanOrEqual(42);
    expect(roared).toBeGreaterThanOrEqual(over * 0.8);
    expect(dead / over).toBeGreaterThan(0.2);
    expect(dead / over).toBeLessThan(0.6);
    expect(ran).toBeGreaterThan(10);
  }, 40_000);

  it('two bears that meet mostly only roar at each other; a tiger always goes for a leopard', () => {
    const share = (one: MobType, two: MobType, n: number): number => {
      const { server } = setup({ seed: 11 });
      let fought = 0;
      for (let i = 0; i < n; i++) {
        const a = wild(server, one, 0.5, 0.5, true), b = wild(server, two, 6.5);
        a.noAi = false;
        ticks(server, 1200, () => { together(a, b); return a.target !== null || a.roar > 0; });
        expect(a.target !== null || a.roar > 0).toBe(true);
        if (a.target) fought++; else expect(a.rivalWait).toBeGreaterThan(one === 'bear' ? 1100 : 500);
        server.mobs.remove(a); server.mobs.remove(b);
      }
      return fought / n;
    };
    const bears = share('bear', 'bear', 60);
    expect(bears).toBeGreaterThan(0.15);
    expect(bears).toBeLessThan(0.52);
    expect(share('tiger', 'leopard', 15)).toBe(1);
  }, 30_000);
});

describe('a troop of gorillas', () => {
  const troop = (server: GameServer) => {
    const g = (variant: string, x: number, z: number) => { const m = wild(server, 'gorilla', x, z); m.variant = variant; m.calm = 0; return m; };
    return { boss: g('silverback', 0.5, 0.5), young: g('blackback', 6.5, 0.5), mothers: [g('black', 3.5, 3.5), g('black', 2.5, -3.5)] };
  };
  const away = (a: Mob, b: Mob) => Math.hypot(a.x - b.x, a.z - b.z);

  it('keeps to its silverback, wherever he goes', () => {
    const { server } = setup({ seed: 2 });
    const { boss, young, mothers } = troop(server);
    boss.x = 24.5; boss.noAi = true;
    ticks(server, 1500);
    for (const m of [young, ...mothers]) expect(away(m, boss)).toBeLessThan(16);
  });

  it('a young male challenges him now and then: whoever wins leads, and a beaten silverback lives apart', () => {
    let won = 0, lost = 0;
    for (let seed = 1; seed <= 14; seed++) {
      const { server } = setup({ seed, x: 20 });
      const { boss, young, mothers } = troop(server);
      expect(rivals(young, boss, server.mobs)).toBe(true);
      expect(rivals(boss, young, server.mobs)).toBe(false);
      expect(rivals(mothers[0], boss, server.mobs)).toBe(false);
      let fought = false;
      const n = ticks(server, 4000, () => { fought ||= young.target === `mob:${boss.id}`; if (!fought) { keen(young); together(boss, young); } return fought && young.target === null && boss.target === null; });
      expect(n, `seed ${seed}`).toBeLessThan(4000);
      expect(mothers.every((m) => m.target === null && m.health === m.maxHealth)).toBe(true);
      expect([boss.alive, young.alive]).toEqual([true, true]);
      expect([boss, young, ...mothers].filter(leads)).toHaveLength(1);
      if (!leads(young)) { lost++; expect(leads(boss)).toBe(true); expect(young.variant).toBe('blackback'); continue; }
      won++;
      expect([young.variant, boss.variant, boss.outcast]).toEqual(['silverback', 'silverback', true]);
      expect(boss.rivalWait).toBeGreaterThan(20000);
      // Beaten is beaten: he does not turn round and take it back while he still smarts.
      for (let i = 0; i < 12; i++) { ticks(server, 100); expect([boss.outcast, boss.target], `seed ${seed}`).toEqual([true, null]); }
      expect(away(boss, young)).toBeGreaterThan(9);
      const back = server.mobs.load(JSON.parse(JSON.stringify(boss.save())))!;
      expect([back.outcast, leads(back)]).toEqual([true, false]);
    }
    expect(won).toBeGreaterThanOrEqual(2);
    expect(lost).toBeGreaterThanOrEqual(2);
  }, 40_000);

  it('gets another leader when he dies: the young male near by; and one that was driven out finds a troop without', () => {
    const { server } = setup();
    const { boss, young } = troop(server);
    server.mobs.hurt(boss, 1000, { cause: 'fall' });
    expect(boss.alive).toBe(false);
    expect(leads(young)).toBe(true);
    const b = setup(), t = troop(b.server);
    b.server.mobs.remove(t.young); t.boss.outcast = true;
    ticks(b.server, 400);
    expect(leads(t.boss)).toBe(true);
  });
});

describe('meals', () => {
  it('mend wounds bit by bit, but not in the middle of a fight', () => {
    const { server } = setup();
    const m = wild(server, 'tiger', 0.5);
    m.health = 20;
    dine(m, server.mobs);
    expect(m.health).toBe(20);
    ticks(server, 200);
    expect(m.health).toBeGreaterThanOrEqual(29);
    expect(m.health).toBeLessThanOrEqual(31);
    ticks(server, 1200);
    expect(m.health).toBeGreaterThanOrEqual(20 + Math.ceil(54 * 0.6)); // and what closed by itself after that
    expect(m.healing).toBe(0);
  });

  it('farm animals too: fed by hand or grazing', () => {
    const { server } = setup();
    const cow = server.mobs.spawn('cow', 0.5, 64, 0.5, 0);
    cow.health = 3;
    expect(server.mobs.feed(cow, 'p')).toBe(true);
    ticks(server, 200);
    expect(cow.health).toBe(3 + Math.ceil(cow.maxHealth * 0.4));
    // In love already: only its wounds let it take more.
    expect(server.mobs.feed(cow, 'p')).toBe(true);
    ticks(server, 200);
    expect(cow.health).toBe(10);
    expect(server.mobs.feed(cow, 'p')).toBe(false);
  });

  it('are remembered when the world is saved', () => {
    const { server } = setup();
    const m = wild(server, 'lion', 0.5);
    m.health = 12; m.rivalWait = 1021; dine(m, server.mobs);
    const n = server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect([n.healing, n.rivalWait, n.canPickUpLoot]).toEqual([Math.ceil(52 * 0.6), 1021, true]);
    const old = JSON.parse(JSON.stringify(m.save())); delete old.rivalWait; delete old.healing; delete old.canPickUpLoot;
    const o = server.mobs.load(old)!;
    expect(o.rivalWait).toBeGreaterThan(1000);
    // One that waited for much longer, from before that was shortened, waits a minute at most.
    expect(server.mobs.load({ ...old, rivalWait: 7000 })!.rivalWait).toBe(1200);
    expect([o.healing, o.canPickUpLoot]).toEqual([0, true]);
  });
});

describe('meat', () => {
  it('each of the great animals has its own, raw and cooked, with a picture and a way over the fire', () => {
    for (const a of MEAT_ANIMALS) {
      const raw = getItem(`blockbound:${a}_meat`)!, cooked = getItem(`blockbound:cooked_${a}_meat`)!;
      expect(raw.food!.effects).toEqual(getItem('blockbound:chicken')!.food!.effects);
      expect(cooked.food!.effects).toBeUndefined();
      expect(cooked.food!.nutrition).toBeGreaterThan(raw.food!.nutrition);
      expect(TILE_NAMES).toContain(`${a}_meat`); expect(TILE_NAMES).toContain(`cooked_${a}_meat`);
      expect(SMELTING.some((s) => s.input === `blockbound:${a}_meat` && s.result === `blockbound:cooked_${a}_meat`)).toBe(true);
      expect(WOLF_FOOD).toContain(`blockbound:${a}_meat`);
    }
  });

  it('is left behind by them, cooked when they burn', () => {
    const { server } = setup();
    for (const a of MEAT_ANIMALS) {
      const m = wild(server, a, 0.5);
      const of = (id: string) => server.mobs.loot(m, true).filter((s) => s.item === `blockbound:${id}`).reduce((n, s) => n + s.count, 0);
      for (let i = 0; i < 20; i++) { const n = of(`${a}_meat`); expect(n, a).toBeGreaterThanOrEqual(WILD_MEAT[a].drops[0]); expect(n, a).toBeLessThanOrEqual(WILD_MEAT[a].drops[1]); }
      m.fire = 100;
      expect(of(`${a}_meat`)).toBe(0);
      expect(of(`cooked_${a}_meat`)).toBeGreaterThan(0);
      server.mobs.remove(m);
    }
  });

  it('hungry or hurt hunters come and eat it, but never their own kind; fed ones leave it', () => {
    for (const type of ['lion', 'tiger', 'leopard', 'cheetah', 'hyena', 'bear', 'crocodile'] as const) {
      const { server } = setup();
      const m = wild(server, type, 0.5);
      m.health = m.maxHealth * 0.5;
      const own = (MEAT_ANIMALS as string[]).includes(type) ? `${type}_meat` : null;
      server.entities.spawnItem(5.5, 64.2, 0.5, { item: 'blockbound:elephant_meat', count: 1 });
      if (own) server.entities.spawnItem(-4.5, 64.2, 0.5, { item: `blockbound:${own}`, count: 1 });
      ticks(server, 400);
      expect(items(server, 'elephant_meat'), type).toBe(0);
      if (own) expect(items(server, own), type).toBe(1);
      expect(m.health, type).toBeGreaterThan(m.maxHealth * 0.5);
    }
    const { server } = setup();
    const lion = wild(server, 'lion', 0.5);
    server.entities.spawnItem(3.5, 64.2, 0.5, { item: 'blockbound:beef', count: 1 });
    ticks(server, 400);
    expect(lion.alive).toBe(true);
    expect(items(server, 'beef')).toBe(1);
  });

  it('a hunter eats of its kill and leaves the rest', () => {
    const { server } = setup();
    const lion = wild(server, 'lion', 0.5), cow = server.mobs.spawn('cow', 2.5, 64, 0.5, 0);
    let dropped = 0, n = 0;
    for (let i = 0; i < 30; i++) {
      const c = i ? server.mobs.spawn('cow', 2.5, 64, 0.5, 0) : cow;
      lion.eating = false;
      server.mobs.hurt(c, 1000, { cause: 'mob', mob: lion });
      n++;
    }
    dropped = items(server, 'beef');
    // One to three a cow, less the piece it had.
    expect(dropped).toBeGreaterThan(n * 0.5);
    expect(dropped).toBeLessThan(n * 1.6);
  });

  it('a shark takes what is thrown into the water', () => {
    const { world, server } = setup({ x: 40 });
    for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) for (let y = 58; y < 64; y++) world.setBlock(x, y, z, B.WATER);
    const s = server.mobs.spawn('shark', 0.5, 60, 0.5, 0);
    s.huntWait = 0; s.rivalWait = 1e6;
    server.entities.spawnItem(5.5, 62.5, 0.5, { item: 'blockbound:beef', count: 1 });
    ticks(server, 900, () => items(server, 'beef') === 0);
    expect(items(server, 'beef')).toBe(0);
  });
});
