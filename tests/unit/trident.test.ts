import { describe, expect, it } from 'vitest';
import { S, field } from './fighters';
import * as B from '../../src/world/blocks';
import { ENCHANTMENTS, compatible } from '../../src/inventory/enchantments';
import type { Enchants } from '../../src/inventory/enchantments';
import type { ItemStack } from '../../src/inventory/Inventory';
import type { Arrow } from '../../src/server/arrows';
import { armDrowned } from '../../src/server/mobs/finalize';
import { getItem } from '../../src/inventory/items';
import { mayHurl } from '../../src/inventory/trident';
import { createPhysicsState, tickPhysics } from '../../src/player/physics';
import { flatWorld } from './helpers';
import { STRUCTURE_LOOT } from '../../src/server/structureLoot';

const trident = (ench?: Enchants): ItemStack => ({ ...S('trident'), ...(ench ? { ench } : {}) });
type Field = ReturnType<typeof field>;
const flying = (f: Field): Arrow[] => [...f.server.entities.arrows.values()];
const hurl = (f: Field, ticks = 12): void => { f.a.send({ t: 'startUse' }); f.run(ticks); f.a.send({ t: 'stopUse' }); };
const heard = (f: Field, name: string): number => f.a.msgs.filter((m) => m.t === 'sound' && m.name === name).length;
/** Until it lies still, at most so long. */
const settle = (f: Field, a: Arrow, most = 80): void => { for (let i = 0; i < most && !a.inGround && !a.removed; i++) f.run(1); };

describe('a trident', () => {
  it('leaves the hand once it was held back for half a second, and not before', () => {
    const f = field();
    f.a.hold(trident());
    hurl(f, 8);
    expect([flying(f).length, f.a.held()?.item]).toEqual([0, 'blockbound:trident']);
    hurl(f);
    const [a] = flying(f);
    expect(f.a.held()).toBeNull();
    expect(a.state().stack).toEqual({ item: 'blockbound:trident', count: 1 });
    expect(Math.hypot(a.vx, a.vy, a.vz)).toBeGreaterThan(2.3);
    expect(a.trident!.damage).toBe(1);
    expect(heard(f, 'item.trident.throw')).toBe(1);
  });
  it('cannot be thrown with its last bit of durability', () => {
    expect(mayHurl({ ...trident(), damage: 248 }, () => false)).toBe(true);
    expect(mayHurl({ ...trident(), damage: 249 }, () => false)).toBe(false);
    expect(mayHurl(trident({ riptide: 1 }), () => false)).toBe(false);
    expect(mayHurl(trident({ riptide: 1 }), () => true)).toBe(true);
  });
  it('takes eight health whatever the distance, falls down beside whom it struck, and can be picked up', () => {
    const f = field();
    f.a.hold(trident());
    hurl(f);
    const [a] = flying(f);
    for (let i = 0; i < 20 && f.b.p.stats.health === 20; i++) f.run(1);
    expect(f.b.p.stats.health).toBe(12);
    expect(heard(f, 'item.trident.hit')).toBe(1);
    expect(a.spent).toBe(true);
    settle(f, a);
    expect(Math.abs(a.z - f.b.p.z)).toBeLessThan(1.5);
    // Nobody else may take it while its owner is about.
    f.run(20);
    f.b.send({ t: 'move', x: a.x, y: 64, z: a.z, yaw: 0, pitch: 0, onGround: true, flying: false });
    f.run(3);
    expect(f.b.inv.slots.some((s) => s?.item === 'blockbound:trident')).toBe(false);
    f.a.p.x = a.x; f.a.p.z = a.z;
    f.run(3);
    expect(f.a.inv.slots.filter((s) => s?.item === 'blockbound:trident').map((s) => s!.damage)).toEqual([1]);
    expect(flying(f)).toEqual([]);
  });
  it('strikes nine in the hand and wears by one a blow, by two a block', () => {
    const f = field();
    f.a.hold(trident());
    const m = f.server.spawnMob('cow', 0.5, 64, 6);
    f.a.p.attackTicker = 100;
    f.a.send({ t: 'attack', id: m.id });
    expect(m.health).toBe(1);
    expect(f.a.held()!.damage).toBe(1);
  });
  it('goes through water as fast as through the air, and lies there for a minute', () => {
    const f = field();
    for (let z = -6; z < 8; z++) for (let y = 64; y < 68; y++) for (let x = -1; x < 3; x++) f.world.setBlock(x, y, z, B.WATER);
    const a = f.server.entities.spawnArrow(0.5, 66, 6.5);
    a.trident = trident(); a.pickup = 'allowed';
    a.shoot(0, 0, -1, 2.5, 0, () => 0.5);
    f.run(2);
    expect(a.vz).toBeCloseTo(-2.5 * 0.99 ** 2, 2);
    settle(f, a);
    a.life = 1199;
    f.run(2);
    expect(a.removed).toBe(true);
  });
  it('is kept with the world, struck or not', () => {
    const f = field(), a = f.server.entities.spawnArrow(0.5, 66, 6.5);
    a.trident = { ...trident({ loyalty: 2 }), damage: 7, name: 'Poseidon' }; a.spent = true; a.pickup = 'allowed';
    const saved = structuredClone(a.save()) as never, g = field();
    g.server.entities.load(saved);
    const [b] = flying(g);
    expect([b.trident, b.spent, b.pickup, b.loyal]).toEqual([{ item: 'blockbound:trident', count: 1, damage: 7, name: 'Poseidon', ench: { loyalty: 2 } }, true, 'allowed', 2]);
  });
});

describe('what is written on a trident', () => {
  it('Riptide goes with neither Loyalty nor Channeling; Impaling goes with all', () => {
    for (const other of ['loyalty', 'channeling'] as const) expect([compatible('riptide', other), compatible(other, 'riptide')]).toEqual([false, false]);
    expect([compatible('loyalty', 'channeling'), compatible('impaling', 'riptide'), compatible('impaling', 'loyalty')]).toEqual([true, true, true]);
    const all = ENCHANTMENTS.filter((e) => e.on(getItem('blockbound:trident')!)).map((e) => e.id);
    expect(all.sort()).toEqual(expect.arrayContaining(['channeling', 'impaling', 'loyalty', 'mending', 'riptide', 'unbreaking', 'vanishing_curse']));
  });
  it('Loyalty brings it back to the hand, tail first and through walls', () => {
    const f = field();
    f.a.hold(trident({ loyalty: 3 }));
    hurl(f);
    const [a] = flying(f);
    for (let x = -3; x < 4; x++) for (let y = 64; y < 70; y++) f.world.setBlock(x, y, 4, B.STONE);
    let homing = false;
    for (let i = 0; i < 200 && flying(f).length; i++) { f.run(1); homing ||= !!a.state().back; }
    expect(homing).toBe(true);
    expect(heard(f, 'item.trident.return')).toBe(1);
    expect(f.a.inv.slots.filter((s) => s?.item === 'blockbound:trident')).toHaveLength(1);
  });
  it('without an owner to go to it falls down as an item, and while they are away it waits', () => {
    const f = field();
    f.a.hold(trident({ loyalty: 1 }));
    f.a.p.yaw = Math.PI;
    hurl(f);
    const [a] = flying(f);
    settle(f, a);
    f.a.p.gameMode = 'spectator';
    f.run(8);
    expect(flying(f)).toEqual([]);
    expect([...f.server.entities.items.values()].map((e) => e.stack.item)).toEqual(['blockbound:trident']);
  });
  it('Impaling adds two and a half a level to creatures of the water only', () => {
    const f = field();
    for (const [type, health] of [['cow', 10 - 8], ['squid', 0]] as const) {
      const m = f.server.spawnMob(type, 0.5, 64, 5), a = f.server.entities.spawnArrow(0.5, 64.4, 7);
      a.trident = trident({ impaling: 5 }); a.owner = f.a.p.id;
      a.shoot(0, 0, -1, 2.5, 0, () => 0.5);
      f.run(2);
      expect(m.health, type).toBe(health);
      if (m.alive) f.server.mobs.remove(m);
    }
  });
  it('Channeling calls lightning on whom it strikes in a thunderstorm, and only then', () => {
    for (const storm of [false, true]) {
      const f = field(), struck: number[][] = [];
      f.server.sim.setWeather(storm ? 'thunder' : 'rain', 6000);
      f.server.lightning = ((x: number, y: number, z: number) => { struck.push([x, y, z]); }) as never;
      const m = f.server.spawnMob('pig', 0.5, 64, 5), a = f.server.entities.spawnArrow(0.5, 64.4, 7);
      a.trident = trident({ channeling: 1 }); a.owner = f.a.p.id;
      a.shoot(0, 0, -1, 2.5, 0, () => 0.5);
      f.run(3);
      expect(m.health).toBe(2);
      expect(struck).toEqual(storm ? [[0, 64, 5]] : []);
      expect(heard(f, 'item.trident.thunder')).toBe(storm ? 1 : 0);
    }
  });
  it('Riptide takes them along instead, in water or rain, and the trident stays', () => {
    const f = field();
    f.a.hold(trident({ riptide: 3 }));
    hurl(f);
    expect([f.a.p.spin, flying(f).length, f.a.held()!.damage]).toEqual([null, 0, undefined]);
    f.world.setBlock(0, 64, 8, B.WATER);
    f.run(1);
    f.a.p.pitch = Math.PI / 2;
    hurl(f);
    const [push] = f.a.of('knockback').slice(-1);
    expect(push).toMatchObject({ add: true, own: true, spin: true });
    expect([push.vx, push.vy, push.vz].map((v) => +v.toFixed(6) + 0)).toEqual([0, 3, 0]);
    expect([f.a.p.spin!.left, f.a.held()!.damage, heard(f, 'item.trident.riptide_3')]).toEqual([20, 1, 1]);
  });
  it('whoever spins lies flat for twenty ticks, and strikes with eight', () => {
    const f = field();
    f.a.hold(trident({ riptide: 1 }));
    f.world.setBlock(0, 64, 8, B.WATER);
    f.run(1);
    hurl(f);
    const step = (z: number, spinning: boolean) => f.a.send({ t: 'move', x: 0.5, y: 65, z, yaw: 0, pitch: 0, onGround: false, flying: false, ...(spinning ? { spinning: true } : {}) });
    step(7.5, true);
    f.run(1);
    expect([f.a.p.prone, f.b.msgs.some((m) => m.t === 'playerData' && !!(m.flags & 1024))]).toEqual([true, true]);
    const m = f.server.spawnMob('cow', 0.5, 64, 6);
    f.a.p.attackTicker = 100;
    f.a.send({ t: 'attack', id: m.id });
    step(7.4, false);
    expect([m.health, f.a.p.spin, f.a.p.prone]).toEqual([2, null, false]);
  });
});

describe('the body of whoever Riptide carries', () => {
  it('lies flat for a second, and stands up when it runs against something', () => {
    const w = flatWorld(2, 64), input = { forward: 0, strafe: 0, jump: false, descend: false, sneak: false, sprint: false, yaw: 0 };
    const p = createPhysicsState(0.5, 70, 0.5);
    p.spin = 20; p.vy = 1;
    let flat = 0;
    for (let i = 0; i < 30; i++) { tickPhysics(p, input, w); if (p.prone) flat++; }
    expect([flat, p.spin]).toEqual([20, 0]);
    for (let y = 64; y < 74; y++) for (let x = -2; x < 3; x++) w.setBlock(x, y, -3, B.STONE);
    const q = createPhysicsState(0.5, 68, 0.5);
    q.spin = 20; q.vz = -1.5;
    for (let i = 0; i < 4; i++) tickPhysics(q, input, w);
    expect(q.spin).toBe(0);
  });
});

describe('where tridents come from', () => {
  it('one drowned in sixteen has one, a few a fishing rod, and some a shell that is always left behind', () => {
    const f = field(), n = { trident: 0, fishing_rod: 0, nautilus_shell: 0 } as Record<string, number>;
    const rand = f.server.rand;
    for (let i = 0; i < 4000; i++) {
      const m = { equipment: {} as Record<string, unknown>, setEquip: (_: string, s: ItemStack) => { n[s.item.slice(11)]++; }, setOffhand: (s: ItemStack) => { n[s.item.slice(11)]++; } };
      armDrowned(m as never, rand);
    }
    expect(n.trident / 4000).toBeCloseTo(0.0625, 1);
    expect(n.fishing_rod).toBeGreaterThan(80);
    expect(n.nautilus_shell / 4000).toBeCloseTo(0.03, 1);
    const m = f.server.spawnMob('drowned', 0.5, 64, 6);
    m.setOffhand(S('nautilus_shell'));
    const back = f.server.mobs.load(structuredClone(m.save()))!;
    expect(back.offhand?.item).toBe('blockbound:nautilus_shell');
    f.server.mobs.hurt(back, 100, { cause: 'generic' });
    expect([...f.server.entities.items.values()].some((e) => e.stack.item === 'blockbound:nautilus_shell')).toBe(true);
  });
  it('a drowned with one throws it every two seconds and keeps it', () => {
    const f = field();
    f.server.setDayTime(14000);
    f.b.p.gameMode = 'creative';
    const m = f.server.spawnMob('drowned', 0.5, 64, 2);
    m.setEquip('mainhand', S('trident'));
    let thrown = 0, raised = false;
    const seen = new Set<number>();
    for (let i = 0; i < 130; i++) { f.run(1); raised ||= m.drawTicks >= 0; for (const a of flying(f)) if (!seen.has(a.id)) { seen.add(a.id); thrown++; expect(a.owner).toBe(m.id); } f.a.p.stats.health = 20; }
    expect([raised, m.held]).toEqual([true, 'blockbound:trident']);
    expect(thrown).toBeGreaterThanOrEqual(2);
    expect(thrown).toBeLessThanOrEqual(3);
  });
  it('the best vaults of the trial chambers may hold one', () => {
    expect(JSON.stringify(STRUCTURE_LOOT.trial_reward_unique)).toContain('trident');
  });
});
