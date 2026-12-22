import { describe, expect, it } from 'vitest';
import { lootFor } from '../../src/interaction/breaking';
import { craftingResult } from '../../src/inventory/recipes';
import { AXE_DISABLE_TICKS, SHIELD_DELAY_TICKS, creativeItems, getItem } from '../../src/inventory/items';
import * as B from '../../src/world/blocks';
import { S, field } from './fighters';

/**
 * Shields to Java's numbers (26.4's own item data: blocks_attacks and weapon
 * components), and what thrown eggs and snowballs do and do not do.
 */

const DEG = Math.PI / 180;

describe('how far round a shield covers', () => {
  /** Hit b from an angle off where it looks; true when the shield took it. */
  const blocked = (deg: number, how: 'sword' | 'arrow') => {
    const { a, b, guard, server, shoot, run } = field();
    b.p.z = 0.5; b.p.yaw = 0; // looking to -z
    guard();
    const x = b.p.x - Math.sin(deg * DEG) * 2, z = b.p.z - Math.cos(deg * DEG) * 2;
    if (how === 'sword') {
      a.p.x = x; a.p.z = z; a.p.attackTicker = 100;
      server.attackEntity(a.p, b.p.entityId);
    } else { shoot(x, z, b.p.x - x, b.p.z - z); run(3); }
    return b.p.stats.health === 20;
  };
  it.each(['sword', 'arrow'] as const)('90 degrees to either side, and not one more (%s)', (how) => {
    for (const d of [0, 45, -45, 89, -89]) expect([d, blocked(d, how)]).toEqual([d, true]);
    for (const d of [91, -91, 135, -135, 180]) expect([d, blocked(d, how)]).toEqual([d, false]);
  });

  it('goes by where an arrow strikes, not by the way it flies', () => {
    // Flying straight at the look from ahead, but past the shoulder: it meets the box in front.
    const f = field();
    f.b.p.yaw = 0;
    f.guard();
    // From the side and a little behind, met by the box's front corner: covered.
    f.shoot(3.5, 0.1, -1, 0);
    f.run(3);
    expect(f.b.p.stats.health).toBe(20);
    // The same flight, met behind the middle: not.
    const g = field();
    g.b.p.yaw = 0;
    g.guard();
    g.shoot(3.5, 0.9, -1, 0);
    g.run(3);
    expect(g.b.p.stats.health).toBeLessThan(20);
  });

  it('looking up or down changes nothing', () => {
    const { a, b, guard, server } = field();
    guard();
    a.p.z = 2.5;
    for (const pitch of [-1.5, 1.5]) { b.p.pitch = pitch; b.p.stats.invulnerable = 0; a.p.attackTicker = 100; server.attackEntity(a.p, b.p.entityId); }
    expect(b.p.stats.health).toBe(20);
  });
});

describe('what a shield costs', () => {
  it('nothing under 3 damage, 1 + the whole damage from there (threshold 3, base 1, factor 1)', () => {
    for (const [hit, cost] of [[1, 0], [2.9, 0], [3, 4], [6.7, 7], [9, 10]]) {
      const { b, guard, server } = field();
      guard();
      server.strike(b.p, hit, 'mob', { x: 0.5, z: 4 });
      expect([hit, b.inv.offhand!.damage ?? 0]).toEqual([hit, cost]);
      expect(b.p.stats.health).toBe(20);
    }
  });

  it('every hit it takes wears it, also those within the half second after the last; only the first is heard', () => {
    const { b, guard, server } = field();
    guard();
    for (let i = 0; i < 3; i++) server.strike(b.p, 6, 'player', { x: 0.5, z: 4 });
    expect(b.inv.offhand!.damage).toBe(21);
    expect(b.fx('shieldBlock')).toBe(1);
  });

  it('breaks at 336 and lets the next hit through', () => {
    const { b, guard, server } = field();
    guard();
    b.inv.offhand!.damage = 330;
    server.strike(b.p, 6, 'player', { x: 0.5, z: 4 });
    expect(b.inv.offhand).toBeNull();
    b.p.stats.invulnerable = 0;
    server.strike(b.p, 6, 'player', { x: 0.5, z: 4 });
    expect(b.p.stats.health).toBe(14);
  });

  it('counts after a quarter of a second, and does not stop what comes from nowhere', () => {
    const { b, server, run } = field();
    b.off(S('shield'));
    b.send({ t: 'startUse', hand: 'off' });
    run(SHIELD_DELAY_TICKS - 1);
    server.strike(b.p, 4, 'player', { x: 0.5, z: 4 });
    expect(b.p.stats.health).toBe(16);
    run(25);
    server.strike(b.p, 4, 'magic');
    expect(b.p.stats.health).toBeLessThan(16.5);
  });
});

describe('an axe against a shield', () => {
  it('any axe, however weak the blow, puts it away for exactly five seconds', () => {
    for (const axe of ['wooden_axe', 'diamond_axe']) {
      const { a, b, guard, server, run } = field();
      a.p.z = 2.5;
      guard();
      a.hold(S(axe));
      a.p.attackTicker = 0;
      run(1);
      server.attackEntity(a.p, b.p.entityId);
      expect(b.p.stats.health).toBe(20); // this one it still took
      expect(b.p.using).toBeNull();
      expect(b.of('cooldown').at(-1)).toMatchObject({ item: 'blockbound:shield', ticks: AXE_DISABLE_TICKS });
      run(AXE_DISABLE_TICKS - 1);
      b.send({ t: 'startUse', hand: 'off' });
      expect(b.p.using).toBeNull();
      run(1);
      b.send({ t: 'startUse', hand: 'off' });
      expect(b.p.using).not.toBeNull();
    }
  });

  it('swords, and axes from behind, do not', () => {
    const { a, b, guard, server } = field();
    guard();
    a.p.z = 2.5;
    a.hold(S('diamond_sword'));
    server.attackEntity(a.p, b.p.entityId);
    expect(b.p.using).not.toBeNull();
    a.p.z = -1.5; a.p.yaw = Math.PI; a.p.attackTicker = 100; b.p.stats.invulnerable = 0;
    a.hold(S('diamond_axe'));
    server.attackEntity(a.p, b.p.entityId);
    expect(b.p.stats.health).toBeLessThan(20);
    expect(b.p.using).not.toBeNull();
  });
});

describe('arrows against a shield', () => {
  it('bolts and arrows glance off, wear it and can be picked up', () => {
    const { a, b, guard, run, server } = field();
    guard();
    a.p.z = 5.5;
    a.hold({ ...S('crossbow'), loaded: 'arrow' });
    a.send({ t: 'useItem', yaw: 0, pitch: -0.05 });
    run(4);
    expect(b.p.stats.health).toBe(20);
    const worn = b.inv.offhand!.damage!;
    expect(worn).toBeGreaterThanOrEqual(8);
    expect(worn).toBeLessThanOrEqual(12);
    const [w] = server.entities.arrows.values();
    expect(Math.hypot(w.vx, w.vz)).toBeLessThan(0.4);
    expect(b.of('knockback')).toHaveLength(0);
    // It drops in front of them and does not strike again on the way.
    run(40);
    expect(b.inv.offhand!.damage).toBe(worn);
    expect(w.pickup).toBe('allowed');
    expect(w.inGround || w.removed).toBe(true);
  });
});

describe('snowballs', () => {
  const throwAt = (f: ReturnType<typeof field>, item: string, pitch = 0) => {
    f.a.p.z = 4.5;
    f.a.hold(S(item, 4));
    f.a.send({ t: 'useItem', yaw: 0, pitch });
    f.run(6);
  };

  it('come one from a layer and four from a block, with a shovel, and pack back into blocks and layers', () => {
    const r = () => 0.5;
    expect(lootFor(B.SNOW, 'blockbound:wooden_shovel', r)).toEqual([S('snowball')]);
    expect(lootFor(B.SNOW_BLOCK, 'blockbound:wooden_shovel', r)).toEqual([S('snowball', 4)]);
    expect(lootFor(B.SNOW, null, r)).toEqual([]);
    expect(craftingResult([S('snowball'), S('snowball'), S('snowball'), S('snowball')], 2)).toMatchObject(S('snow_block'));
    expect(craftingResult([null, null, null, S('snow_block'), S('snow_block'), S('snow_block'), null, null, null], 3)).toMatchObject(S('snow', 6));
    expect(getItem('blockbound:snowball')!.maxStack).toBe(16);
    expect(creativeItems().map((i) => i.id)).toContain('blockbound:snowball');
  });

  it('fly at 1.5 blocks a tick, slowed by a hundredth and falling 0.03 a tick', () => {
    const { a, server, run } = field();
    a.p.pitch = 0;
    a.hold(S('snowball', 2));
    a.send({ t: 'useItem', yaw: Math.PI, pitch: 0.4 });
    const [t] = server.entities.thrown.values();
    expect(Math.hypot(t.vx, t.vy, t.vz)).toBeCloseTo(1.5);
    const { vx, vy, vz } = t;
    run(1);
    expect(t.vx).toBeCloseTo(vx * 0.99); expect(t.vz).toBeCloseTo(vz * 0.99);
    expect(t.vy).toBeCloseTo(vy * 0.99 - 0.03);
    expect(a.held()!.count).toBe(1);
  });

  it('push a player without hurting them (26.4), and flash', () => {
    const f = field();
    throwAt(f, 'snowball');
    expect(f.b.p.stats.health).toBe(20);
    const [k] = f.b.of('knockback');
    expect(k.vz).toBeCloseTo(-0.4, 1);
    expect(k.vy).toBeGreaterThan(0.3);
    expect(f.b.of('hurt')).toMatchObject([{ amount: 0, cause: 'thrown' }]);
    expect(f.a.fx('thrownBreak')).toBe(1);
    expect(f.b.p.foe?.name).toBe('a'); // a push into the void is theirs
  });

  it('do not push again within the half second after a hit, nor take anything off the next blow', () => {
    const f = field();
    throwAt(f, 'snowball');
    f.a.send({ t: 'useItem', yaw: 0, pitch: 0 });
    f.run(3);
    expect(f.b.of('knockback')).toHaveLength(1);
    f.server.strike(f.b.p, 5, 'player', { x: 0.5, z: 4 });
    expect(f.b.p.stats.health).toBe(15);
  });

  it('are stopped by a shield without wearing it, and pass over creative players', () => {
    const f = field();
    f.guard();
    throwAt(f, 'snowball');
    expect(f.b.of('knockback')).toHaveLength(0);
    expect(f.b.inv.offhand!.damage ?? 0).toBe(0);
    const c = field();
    c.b.p.gameMode = 'creative';
    throwAt(c, 'snowball');
    expect(c.b.of('knockback')).toHaveLength(0);
    expect(c.server.entities.thrown.size).toBe(0);
  });

  it('push mobs and make them angry, and hurt none of them', () => {
    const { a, server, run } = field();
    const z = server.mobs.spawn('zombie', 0.5, 64, 4.5, 0), full = z.health;
    z.noAi = true;
    a.hold(S('snowball', 3));
    a.send({ t: 'useItem', yaw: 0, pitch: -0.05 });
    run(4);
    expect(z.health).toBe(full);
    expect(z.z).toBeLessThan(4.45);
    expect(z.lastHurtBy).toBe('a');
  });

  it('are not used up in creative', () => {
    const { a } = field();
    a.p.gameMode = 'creative';
    a.hold(S('snowball', 3));
    a.send({ t: 'useItem', yaw: 0, pitch: 0 });
    expect(a.held()!.count).toBe(3);
  });

  it('eggs break on a player and do nothing else to them (Java: only snowballs push)', () => {
    const f = field();
    throwAt(f, 'egg');
    expect(f.b.of('knockback')).toHaveLength(0);
    expect(f.b.of('hurt')).toHaveLength(0);
    expect(f.b.p.stats.health).toBe(20);
    expect(f.a.fx('thrownBreak')).toBe(1);
  });
});
