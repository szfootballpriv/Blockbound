import { beforeEach, describe, expect, it } from 'vitest';
import { field, S } from './fighters';
import type { ItemStack } from '../../src/inventory/Inventory';
import { duel, idle } from './duel';
import { COUNTDOWN_TICKS } from '../../src/pvp/match';
import { FLOOR } from '../../src/pvp/arena';
import { DEFAULT_SETUP, PRESETS, kitPieces, type BotLevel, type MatchSetup } from '../../src/pvp/kit';
import type { Player } from '../../src/bot/BotClient';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';

/**
 * Changing weapons in the moment of a blow, as in Java: speed and damage are
 * those of what was held until then, enchantments and special moves those of
 * what is held now. And the mace, the spear and the wind in the bot's hands.
 */
let f: ReturnType<typeof field>;
const ench = (s: ItemStack, e: Record<string, number>): ItemStack => ({ ...s, ench: e as ItemStack['ench'] });
/** The one struck stands three blocks off, with all their health and maybe in armor. */
const ready = (armor = '') => {
  f = field(); f.server.pvp = true;
  f.b.p.z = 6; f.b.p.stats.health = 20;
  if (armor) for (const [i, s] of ['helmet', 'chestplate', 'leggings', 'boots'].entries()) f.b.inv.armor[i] = S(`${armor}_${s}`);
};
const lost = () => 20 - f.b.p.stats.health;
/** With `first` in hand until now: change to `then` and strike in the same tick. */
const swap = (first: ItemStack | null, then: ItemStack | null, ticks = 40) => {
  f.a.inv.slots[0] = first; f.a.inv.slots[1] = then;
  f.a.send({ t: 'selectSlot', slot: 0 });
  f.run(ticks);
  f.a.p.stats.food = 20;
  f.a.send({ t: 'selectSlot', slot: 1 });
};
beforeEach(() => ready());

describe('a blow in the moment of changing hands', () => {
  it('has the damage of the weapon before, and the next tick that of the new one', () => {
    swap(S('diamond_axe'), S('wooden_sword'));
    f.a.send({ t: 'attack', id: f.b.p.entityId });
    expect(lost()).toBeCloseTo(9, 1);
    ready();
    swap(S('diamond_axe'), S('wooden_sword'));
    f.run(30);
    f.a.send({ t: 'attack', id: f.b.p.entityId });
    expect(lost()).toBeCloseTo(4, 1);
    // One tick later the arm begins anew: a weak blow.
    ready();
    swap(S('diamond_axe'), S('wooden_sword'));
    f.run(1);
    f.a.send({ t: 'attack', id: f.b.p.entityId });
    expect(lost()).toBeLessThan(1.2);
  });
  it('has the enchantments of the new one: Breach on the blow of a sword', () => {
    const blow = (then: ItemStack | null) => { ready('netherite'); swap(S('netherite_sword'), then ?? S('netherite_sword')); f.a.send({ t: 'attack', id: f.b.p.entityId }); return lost(); };
    const plain = blow(null), breach = blow(ench(S('mace'), { breach: 4 }));
    expect(breach).toBeGreaterThan(plain * 2);
  });
  it('has the wear of the new one, and its power over shields', () => {
    f.b.p.yaw = Math.PI; f.guard();
    swap(S('diamond_sword'), S('wooden_axe'));
    f.a.send({ t: 'attack', id: f.b.p.entityId });
    expect(f.b.p.using).toBeNull();
    expect(f.server.tickCount).toBeLessThan(f.b.p.cooldowns.get('blockbound:shield') ?? 0);
  });
  it('from a fall: the axe\'s damage and the whole smash of the mace, with Density', () => {
    const smash = (first: string) => {
      ready();
      const golem = f.server.mobs.spawnFinalized('iron_golem', 0.5, 64, 6, 0, 'command'); golem.noAi = true; f.b.p.z = 0.5;
      swap(S(first), ench(S('mace'), { density: 5 }));
      Object.assign(f.a.p, { y: 66, onGround: false }); f.a.p.stats.fallDistance = 4;
      f.a.send({ t: 'attack', id: golem.id });
      return 100 - golem.health;
    };
    // (base + 12 + 2 + 0.5 * 5 * 4) and half as much again for a critical blow.
    expect(smash('mace')).toBeCloseTo((6 + 14 + 10) * 1.5, 0);
    expect(smash('netherite_axe')).toBeCloseTo((10 + 14 + 10) * 1.5, 0);
  });
  it('lets a spear jab and lunge at once after another weapon', () => {
    swap(S('diamond_sword'), ench(S('netherite_spear'), { lunge: 3 }));
    f.a.msgs.length = 0;
    f.a.send({ t: 'stab' });
    expect(f.a.fx('spearLunge')).toBe(1);
    const push = f.a.of('knockback').at(-1)!;
    expect(Math.hypot(push.vx, push.vz)).toBeCloseTo(0.458 * 3, 2);
    expect(lost()).toBeCloseTo(7, 1); // the sword's
    // Changed a tick earlier the spear has to recover first.
    ready();
    swap(S('diamond_sword'), ench(S('netherite_spear'), { lunge: 3 }));
    f.run(1); f.a.msgs.length = 0;
    f.a.send({ t: 'stab' });
    expect(f.a.fx('spearLunge')).toBe(0);
  });
});

it('Wind Burst throws one up with the force it has in Java (1.2, 1.75 and 2.2 blocks a tick)', () => {
  const height = (level: number): number => {
    ready();
    const pig = f.server.mobs.spawnFinalized('iron_golem', 0.5, 64, 6, 0, 'command'); pig.noAi = true; f.b.p.z = 0.5;
    f.a.hold(ench(S('mace'), { wind_burst: level }));
    Object.assign(f.a.p, { y: 66, onGround: false }); f.a.p.stats.fallDistance = 3; f.a.p.attackTicker = 100; f.a.msgs.length = 0;
    f.server.attackEntity(f.a.p, pig.id);
    const p = createPhysicsState(0.5, 66, 8.5);
    for (const k of f.a.of('knockback')) { const add = k.add ? 1 : 0; p.vy = p.vy * add + k.vy; }
    let top = 66;
    for (let i = 0; i < 80; i++) { tickPhysics(p, { forward: 0, strafe: 0, jump: false, descend: false, sneak: false, sprint: false, yaw: 0 }, f.world); top = Math.max(top, p.y); }
    return top - 66;
  };
  // (What those speeds come to under Java's gravity and drag.)
  const reach = (v: number): number => { let y = 0; for (; v > 0; v = (v - 0.08) * 0.98) y += v; return y; };
  const [one, two, three] = [1, 2, 3].map(height);
  for (const [h, v] of [[one, 1.2], [two, 1.75], [three, 2.2]]) { expect(h).toBeGreaterThan(reach(v) - 0.6); expect(h).toBeLessThan(reach(v) + 0.6); }
});

const gear = (name: string): Partial<MatchSetup> => PRESETS.find((p) => p.name === name)!.gear;
describe('in PvP', () => {
  it('kits have maces and wind charges', () => {
    const p = kitPieces({ ...DEFAULT_SETUP, ...gear('Mace') });
    expect(p.mace).toEqual({ item: 'blockbound:mace', count: 1, ench: { density: 5, wind_burst: 3, unbreaking: 3 } });
    expect(p.breach).toEqual({ item: 'blockbound:mace', count: 1, ench: { breach: 4, unbreaking: 3 } });
    expect(p.winds).toEqual({ item: 'blockbound:wind_charge', count: 64 });
    const full = kitPieces({ ...DEFAULT_SETUP, mace: 'both', ench: 'full' });
    expect(full.mace!.ench).toMatchObject({ density: 5, wind_burst: 3 }); expect(full.mace!.ench).not.toHaveProperty('breach');
    expect(full.breach!.ench).toMatchObject({ breach: 4 }); expect(full.breach!.ench).not.toHaveProperty('density');
    expect(kitPieces({ ...DEFAULT_SETUP, mace: 'both', ench: 'none' }).breach).toBeUndefined();
  });
  const fight = (level: BotLevel, setup: Partial<MatchSetup>, other: Player, seed: number, ticks = 1200) => {
    const d = duel({ arena: 'colosseum', rounds: 1, ...setup }, other, level, seed);
    d.run(COUNTDOWN_TICKS + 2, () => d.match.state.phase === 'fight');
    d.server.teleport(d.a.player, 0, FLOOR, 3, 0);
    let most = 0;
    const strike = d.server.strike.bind(d.server);
    // (Whoever is struck stands it all: one such dive would end the round.)
    d.server.strike = (p, amount, cause, ...rest) => { const him = p === d.a.player; if (him) { most = Math.max(most, amount); p.stats.health = 20; } return strike(p, him ? Math.min(amount, 1) : amount, cause, ...rest); };
    d.run(ticks);
    return { habits: d.brainB.habits, most };
  };
  it('the bot goes up on the wind and comes down with the mace, the better the higher its level', () => {
    const sum = { easy: 0, expert: 0 };
    let most = 0;
    for (const level of ['easy', 'expert'] as const) for (const seed of [3, 4]) {
      const r = fight(level, { ...gear('Mace'), armor: 'none', shield: false, food: 'none' }, idle, seed);
      sum[level] += r.habits.smashes;
      if (level === 'expert') { expect(r.habits.dives).toBeGreaterThan(1); expect(r.habits.swaps).toBeGreaterThan(0); most = Math.max(most, r.most); }
    }
    expect(sum.expert).toBeGreaterThan(3);
    expect(sum.expert).toBeGreaterThan(sum.easy);
    expect(most).toBeGreaterThan(30);
  }, 60_000);
  it('an expert lunges in with the spear', () => {
    const r = fight('expert', { ...gear('Spear'), ench: 'max' }, idle, 5);
    expect(r.habits.lunges).toBeGreaterThan(0);
  }, 60_000);
});
