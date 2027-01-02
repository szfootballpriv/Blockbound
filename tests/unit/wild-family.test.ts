import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import type { Difficulty } from '../../src/game/protocol';
import { MOBS, WILD_TYPES, type WildType } from '../../src/mobs/defs';
import * as B from '../../src/world/blocks';
import { BABY_START_AGE, type Mob } from '../../src/server/mobs/Mob';
import { bond, childOf, court, guardianOf, isParent, settle } from '../../src/server/mobs/family';
import { babyInGroup } from '../../src/server/mobs/spawner';
import { wildVariant } from '../../src/server/mobs/wild';
import { flatWorld } from './helpers';

/** The families of the wildlife: young, who they belong to, how they come about, and who stands up for them. */
function setup(o: { x?: number; z?: number; difficulty?: Difficulty; seed?: number } = {}) {
  const world = flatWorld(4, 64), server = new GameServer(world, { seed: o.seed ?? 21, spawn: { x: 60, y: 64, z: 60 } });
  server.mobs.spawning = false;
  server.setDifficulty(o.difficulty ?? 'normal');
  server.setDayTime(6000);
  const p = createServerPlayer({ id: 'p', x: o.x ?? 50.5, y: 64, z: o.z ?? 50.5, gameMode: 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  p.stats.addEffect('resistance', 1e6, 4);
  const add = (t: string, x: number, z = 0.5): Mob => { const m = server.mobs.spawn(t as 'lion', x, 64, z, 0); m.huntWait = 1e6; m.jumpWait = 1e6; m.calm = 0; if (t === 'lion') m.variant = 'female'; if (t === 'gorilla') m.variant = 'black'; if (t === 'elephant') m.variant = 'cow'; return m; };
  const family = (t: string, x = 0.5, z = 0.5) => { const mother = add(t, x, z), child = add(t, x + MOBS[t as 'lion'].width + 0.6, z); child.setGrowAge(BABY_START_AGE); bond(child, mother, null); return { mother, child }; };
  /** For a shark: a sea seven deep where the ground is, and everybody in it. */
  const flood = (...all: Mob[]) => {
    for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) for (let y = 57; y < 64; y++) world.setBlock(x, y, z, B.WATER);
    for (const m of all) { m.y = 60; m.persistent = true; }
    if (p.x < 20) { p.y = 61; p.onGround = false; p.stats.addEffect('water_breathing', 1e6, 0); }
  };
  return { world, server, p, add, family, flood };
}
/** Those that live in the sea. */
const SEA: readonly string[] = ['shark', 'orca', 'blue_whale'];
type S = ReturnType<typeof setup>;
/** Those one can tell apart: how the male looks. */
const MALE: Partial<Record<string, string>> = { lion: 'male', elephant: 'bull', gorilla: 'silverback' };
const ticks = (s: S, n: number, each?: () => void | boolean) => { for (let i = 0; i < n; i++) { s.server.tick(); if (each?.()) return i; } return -1; };
const strike = (s: S, m: Mob) => s.server.mobs.hurt(m, 1, { cause: 'player', player: { id: 'p', x: s.p.x, z: s.p.z } });

describe('whose young they are', () => {
  it.each(WILD_TYPES)('%s: fed two have young of their own, half as big, and rest; it grows up; the family is known again after loading', (t) => {
    const s = setup(), a = s.add(t, 0.5), b = s.add(t, 3.5);
    a.variant = MALE[t] ?? a.variant;
    s.server.mobs.feed(a, 'p'); s.server.mobs.feed(b, 'p');
    const child = s.server.mobs.breed(a, b)!;
    expect(child.baby).toBe(true);
    expect(child.width).toBeCloseTo(MOBS[t].width / 2);
    expect([isParent(a, child), isParent(b, child), isParent(child, a)]).toEqual([true, true, false]);
    expect(a.growAge).toBeGreaterThan(0);
    const saved = JSON.parse(JSON.stringify([a.save(), b.save(), child.save()]));
    for (const m of [...s.server.mobs.mobs.values()]) s.server.mobs.remove(m);
    const [a2, b2, c2] = saved.map((m: never) => s.server.mobs.load(m)!);
    expect([isParent(a2, c2), isParent(b2, c2), childOf(a2, s.server.mobs)?.id]).toEqual([true, true, c2.id]);
    c2.setGrowAge(-1); s.server.tick();
    expect(c2.baby).toBe(false);
    expect(s.server.mobs.feed(c2, 'p')).toBe(true);
  });

  it('litters: up to three cubs at once for the cats, one calf for the big ones', () => {
    const s = setup(), most = (t: WildType) => {
      let n = 0;
      for (let i = 0; i < 25; i++) {
        const a = s.add(t, 0.5), b = s.add(t, 3.5);
        a.variant = MALE[t] ?? a.variant;
        s.server.mobs.feed(a, 'p'); s.server.mobs.feed(b, 'p'); s.server.mobs.breed(a, b);
        n = Math.max(n, [...s.server.mobs.mobs.values()].filter((m) => m.baby).length);
        for (const m of [...s.server.mobs.mobs.values()]) s.server.mobs.remove(m);
      }
      return n;
    };
    expect([most('lion'), most('tiger'), most('hyena'), most('elephant'), most('giraffe')]).toEqual([3, 3, 2, 1, 1]);
  });

  it('young come up with a mother: of those that live alone only she has company, and every young one of a group is hers', () => {
    for (const t of ['tiger', 'leopard', 'bear'] as const) { expect(babyInGroup(t, 0, () => 0)).toBe(false); expect(babyInGroup(t, 1, () => 0.99), t).toBe(true); }
    const s = setup(), group: Mob[] = [];
    for (let i = 0; i < 6; i++) { const m = s.add('lion', i * 2); m.variant = i ? 'female' : 'male'; if (i > 2) m.setGrowAge(BABY_START_AGE); group.push(m); }
    settle(group);
    for (const c of group.slice(3)) expect([c.mother, c.father]).toEqual([group[1].tag, group[0].tag]);
    expect(wildVariant('lion', 0, () => 0.9)).toBe('male');
  });

  it.each([['lion', 'male', 'female'], ['elephant', 'bull', 'cow'], ['gorilla', 'silverback', 'black'], ['gorilla', 'blackback', 'black']] as const)('%s: two males (%s), or two females (%s), have no young however well they are fed; one of each has', (t, he, she) => {
    for (const [one, two, young] of [[he, he, false], [she, she, false], [he, she, true], [she, he, true]] as const) {
      const s = setup(), a = s.add(t, 0.5), b = s.add(t, 5.5);
      a.variant = one; b.variant = two;
      s.server.mobs.feed(a, 'p'); s.server.mobs.feed(b, 'p');
      expect([a.inLove > 0, b.inLove > 0]).toEqual([true, true]);
      ticks(s, 300, () => [...s.server.mobs.mobs.values()].some((m) => m.baby));
      const born = [...s.server.mobs.mobs.values()].filter((m) => m.baby);
      expect(born.length > 0, `${one} and ${two}`).toBe(young);
      // The mother is the mother, whoever was fed first.
      if (young) expect(born[0].mother).toBe((one === she ? a : b).tag);
    }
  });

  it('every pride has a male and a female', () => {
    for (const roll of [0, 0.5, 0.99]) expect([wildVariant('lion', 0, () => roll), wildVariant('lion', 1, () => roll)]).toEqual(['male', 'female']);
    expect([wildVariant('lion', 2, () => 0.1), wildVariant('lion', 2, () => 0.5)]).toEqual(['male', 'female']);
  });

  it('an orphan is taken in by another of the herd; a tiger cub that has lost its mother is nobody\'s', () => {
    for (const [t, taken] of [['elephant', true], ['tiger', false]] as const) {
      const s = setup(), { mother, child } = s.family(t), aunt = s.add(t, -4.5);
      s.server.mobs.remove(mother);
      ticks(s, 90);
      expect(isParent(aunt, child), t).toBe(taken);
    }
  });
});

describe('young of their own accord', () => {
  it('two that are fed and at peace find each other, and have young that nobody bred', () => {
    const s = setup(), lion = s.add('lion', 0.5), lioness = s.add('lion', 6.5);
    lion.variant = 'male';
    let met = false;
    for (let i = 0; i < 400 && !met; i++) { lion.age++; met = court(lion, s.server.mobs, 1); }
    expect(met).toBe(true);
    ticks(s, 400, () => [...s.server.mobs.mobs.values()].some((m) => m.baby));
    const cubs = [...s.server.mobs.mobs.values()].filter((m) => m.baby);
    expect(cubs.length).toBeGreaterThan(0);
    expect(cubs[0].mother).toBe(lioness.tag);
    expect(lioness.growAge).toBeGreaterThan(24000);
  });

  it('not two of one sex, nor kin, nor where there are many already, nor with young at heel', () => {
    const tries = (s: S, m: Mob) => { for (let i = 0; i < 400; i++) { m.age++; if (court(m, s.server.mobs, 1)) return true; } return false; };
    let s = setup(); const a = s.add('lion', 0.5); s.add('lion', 3.5); expect(tries(s, a)).toBe(false);
    s = setup(); const f = s.family('bear'); f.child.setGrowAge(0); expect(tries(s, f.child)).toBe(false);
    s = setup(); const c = s.add('bison', 0.5); for (let i = 1; i < 10; i++) s.add('bison', i * 2.5 - 12); expect(tries(s, c)).toBe(false);
    s = setup(); const g = s.family('bear', 4.5); s.add('bear', 0.5); expect(tries(s, g.mother)).toBe(false);
  });
});

describe('keeping together', () => {
  it.each(WILD_TYPES)('%s: the young one catches up with its mother', (t) => {
    const s = setup({ difficulty: 'peaceful' }), { mother, child } = s.family(t);
    if (SEA.includes(t)) s.flood(mother, child);
    mother.noAi = true;
    child.x = 13.5;
    expect(guardianOf(child, s.server.mobs)?.id).toBe(mother.id);
    expect(ticks(s, 400, () => Math.hypot(child.x - mother.x, child.z - mother.z) < mother.width + 3.2), t).toBeGreaterThan(0);
  });
});

describe('protecting them', () => {
  it.each(WILD_TYPES)('%s: whoever hurts a young one has its mother to deal with', (t) => {
    const s = setup({ x: 3.5, z: 4.5 }), { mother, child } = s.family(t);
    if (SEA.includes(t)) s.flood(mother, child);
    let hits = 0;
    const attack = s.server.mobs.attack.bind(s.server.mobs);
    s.server.mobs.attack = (m, p) => { if (m === mother && p.id === 'p') hits++; return attack(m, p); };
    strike(s, child);
    expect(mother.target, t).toBe('p');
    ticks(s, 400, () => hits > 0);
    expect(hits, t).toBeGreaterThan(0);
  });

  it.each(WILD_TYPES)('%s: a young one has half the health and strikes back half as hard, and grows into the whole of both', (t) => {
    const s = setup({ x: 1.6, z: 0.5 }), m = s.add(t, 0.5), d = MOBS[t];
    m.health = d.maxHealth * 0.6;
    m.setGrowAge(BABY_START_AGE);
    expect([m.maxHealth, m.health, m.attackDamage]).toEqual([d.maxHealth / 2, expect.closeTo(d.maxHealth * 0.3), d.attack / 2]);
    expect(m.extra()).toMatchObject({ health: Math.ceil(m.health), maxHealth: Math.ceil(d.maxHealth / 2) });
    const back = s.server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect([back.health, back.maxHealth]).toEqual([expect.closeTo(m.health), d.maxHealth / 2]);
    s.server.mobs.remove(back);
    m.setGrowAge(0);
    expect([m.maxHealth, m.health, m.attackDamage]).toEqual([d.maxHealth, expect.closeTo(d.maxHealth * 0.6), d.attack]);
    m.setGrowAge(BABY_START_AGE);
    // It strikes back once at whoever hurt it.
    let hits = 0;
    const attack = s.server.mobs.attack.bind(s.server.mobs);
    s.server.mobs.attack = (o, p) => { hits++; return attack(o, p); };
    s.p.stats.removeEffect?.('resistance');
    strike(s, m); ticks(s, 6);
    expect(hits, t).toBe(1);
  });

  it.each(WILD_TYPES)('%s: on Peaceful she harms nobody, and goes away with it', (t) => {
    const s = setup({ x: 3.5, z: 4.5, difficulty: 'peaceful' }), { mother, child } = s.family(t);
    s.server.mobs.attack = () => { throw new Error('attacked'); };
    strike(s, child);
    ticks(s, 200, () => { expect(mother.target).toBeNull(); });
    expect(s.p.stats.health).toBe(20);
  });

  it('the whole herd comes for a calf, but a tiger does not come for another\'s cub', () => {
    let s = setup({ x: 3.5, z: 4.5 }); const h = s.family('elephant'), aunt = s.add('elephant', -5.5);
    strike(s, h.child); expect([h.mother.target, aunt.target]).toEqual(['p', 'p']);
    s = setup({ x: 3.5, z: 4.5 }); const f = s.family('tiger'), other = s.add('tiger', -5.5); other.calm = 1000;
    strike(s, f.child); expect([f.mother.target, other.target]).toEqual(['p', null]);
  });

  it('a mother hears it behind a wall and comes, but does not strike through it', () => {
    const s = setup({ x: 6.5, z: 0.5 }), { mother, child } = s.family('bear', -2.5);
    child.x = 5; child.noAi = true;
    for (let z = -30; z <= 30; z++) for (let y = 64; y < 68; y++) s.world.setBlock(2, y, z, B.STONE);
    s.server.mobs.attack = () => { throw new Error('through the wall'); };
    strike(s, child);
    expect(mother.target).toBe('p');
    ticks(s, 100, () => { if (mother.x > 2) throw new Error('through'); });
  });

  it('a hunter that is after a young one finds the mother in its way, a giraffe\'s and a bison\'s', () => {
    for (const t of ['giraffe', 'bison'] as const) {
      const s = setup(), { mother, child } = s.family(t), lion = s.add('lion', 9.5);
      lion.target = `mob:${child.id}`;
      ticks(s, 200, () => mother.target === `mob:${lion.id}`);
      expect(mother.target, t).toBe(`mob:${lion.id}`);
      expect(ticks(s, 400, () => lion.health < lion.maxHealth), t).toBeGreaterThanOrEqual(0);
    }
  });

  it('a mother warns whoever comes near her young, then drives them off: a giraffe only warns', () => {
    for (const [t, fights] of [['bear', true], ['leopard', true], ['elephant', true], ['bison', true], ['gorilla', true], ['cheetah', true], ['rhino', true], ['jaguar', true], ['giraffe', false]] as const) {
      const s = setup(), { mother, child } = s.family(t);
      child.noAi = true;
      s.p.x = child.x + 2.4; s.p.z = child.z;
      let warned = false;
      ticks(s, 160, () => { warned ||= mother.standing; return mother.target === 'p'; });
      expect(warned, `${t} warns`).toBe(true);
      expect(mother.target === 'p', `${t} fights`).toBe(fights);
    }
  });

  it('once they are far from her young she lets them be and goes back', () => {
    const s = setup({ x: 3.5, z: 4.5 }), { mother, child } = s.family('elephant');
    child.noAi = true;
    strike(s, child);
    s.p.x = 23.5;
    ticks(s, 60);
    expect(mother.target).toBeNull();
    expect(ticks(s, 600, () => Math.hypot(mother.x - child.x, mother.z - child.z) < 7)).toBeGreaterThanOrEqual(0);
  });

  it('the young one runs to its mother and stays behind her', () => {
    const s = setup({ x: 12.5 }), { mother, child } = s.family('elephant');
    mother.noAi = true; child.x = 7.5;
    strike(s, child);
    ticks(s, 100, () => child.x < mother.x);
    expect(child.x).toBeLessThan(mother.x);
  });
});

describe('experience', () => {
  it('the stronger the animal, the more; nothing for its young', () => {
    const s = setup(), xp = (t: WildType) => s.server.mobs.xpReward(s.add(t, 0.5));
    expect(Object.fromEntries(WILD_TYPES.map((t) => [t, xp(t)]))).toEqual({ lion: 15, tiger: 16, leopard: 9, cheetah: 8, bear: 21, elephant: 28, giraffe: 11, gorilla: 16, hyena: 4, bison: 19, hippo: 20, crocodile: 18, shark: 18, rhino: 25, jaguar: 13, anaconda: 13, orca: 30, eagle: 6, blue_whale: 63, snow_leopard: 13, elephant_seal: 22 });
    expect(s.server.mobs.xpReward(s.family('lion').child)).toBe(0);
    for (let i = 0; i < 40; i++) expect(s.server.mobs.xpReward(s.add('cow', 9.5))).toBeLessThanOrEqual(3);
  });
});
