import { describe, expect, it } from 'vitest';
import { BotClient, type Player } from '../../src/bot/BotClient';
import { GameServer } from '../../src/server/GameServer';
import { MoveGuard } from '../../src/server/moveGuard';
import type { Thrown } from '../../src/server/thrown';
import { S, field } from './fighters';
import { flatWorld } from './helpers';

const UP = Math.PI / 2 - 0.02;

describe('wind charges and ender pearls (vanilla: MC-268407, works as intended)', () => {
  const thrown = (f: ReturnType<typeof field>, item: string): Thrown | undefined => [...f.server.entities.thrown.values()].find((t) => t.item === `blockbound:${item}`);
  /** A pearl, and so many ticks later a charge of wind the same way. */
  const both = (pitch: number, later: number, seed = 0) => {
    const f = field();
    for (let i = 0; i < seed; i++) f.server.rand();
    f.a.hold(S('ender_pearl', 2));
    f.a.send({ t: 'useItem', yaw: 0, pitch });
    f.run(later);
    f.a.hold(S('wind_charge', 2));
    f.a.send({ t: 'useItem', yaw: 0, pitch });
    const n = f.a.of('teleport').length;
    let ticks = 0;
    while (ticks < 60 && f.a.of('teleport').length === n) { f.server.tick(); ticks++; }
    return { f, ticks, tp: f.a.of('teleport').at(-1)!, wind: thrown(f, 'wind_charge') };
  };

  it('a pearl breaks on a charge that catches up with it, high up in the air, and its thrower is there', () => {
    for (const later of [1, 2]) for (let seed = 0; seed < 6; seed++) {
      const { f, tp, ticks, wind } = both(UP, later, seed);
      expect(ticks, `${later} later`).toBeLessThan(30);
      expect(tp.y, `${later} later, throw ${seed}`).toBeGreaterThan(66);
      expect((tp as { keeps?: boolean }).keeps).toBe(true);
      // The charge flies on, or bursts on whoever just came into its way and flings them on.
      expect(!!wind || f.a.of('knockback').some((k) => k.vy > 0.1)).toBe(true);
    }
  });

  it('charges pass each other, and one far from a pearl leaves it alone', () => {
    const f = field();
    f.a.hold(S('wind_charge', 4));
    f.a.send({ t: 'useItem', yaw: 0, pitch: UP });
    f.run(11);
    f.a.send({ t: 'useItem', yaw: 0, pitch: UP });
    f.run(5);
    expect([...f.server.entities.thrown.values()].length).toBe(2);
    f.a.hold(S('ender_pearl', 1));
    f.a.send({ t: 'useItem', yaw: 0, pitch: 0.2 });
    f.run(3);
    expect(thrown(f, 'ender_pearl')).toBeTruthy();
  });

  it('a burst flings a pearl that is close by', () => {
    const f = field(), t = f.server.entities.spawnThrown('blockbound:ender_pearl', 10.5, 65.2, 5.5), c = f.server.entities.spawnThrown('blockbound:wind_charge', 11.7, 64.6, 5.5);
    t.owner = 'a'; c.owner = 'a'; c.fireball = 'wind'; c.strong = true; c.vy = -1.5;
    f.run(2);
    expect(t.vy).toBeGreaterThan(0.1);
    expect(t.vx).toBeLessThan(-0.2);
  });

  it('a pearl thrown straight up comes down on whoever flew up after it on a charge of wind', () => {
    const f = field();
    f.a.hold(S('ender_pearl', 1));
    f.a.send({ t: 'useItem', yaw: 0, pitch: UP });
    f.run(12);
    const p = f.a.p, y = thrown(f, 'ender_pearl')!.y;
    // (Up there by now, right under it.)
    p.x = thrown(f, 'ender_pearl')!.x; p.z = thrown(f, 'ender_pearl')!.z; p.y = y - 6; p.onGround = false;
    const n = f.a.of('teleport').length;
    for (let i = 0; i < 120 && f.a.of('teleport').length === n; i++) { const t = thrown(f, 'ender_pearl')!; p.x = t.x; p.z = t.z; f.server.tick(); }
    expect(f.a.of('teleport').at(-1)!.y).toBeGreaterThan(y - 7);
  });
});

describe('a charge of wind thrown down at one\'s own feet (higher than in Java: the user\'s wish)', () => {
  /** How high one comes up that looks straight down, throws in tick 30 and jumps so many ticks from then. */
  const climb = (jump: number | null, run = false) => {
    const world = flatWorld(3, 64), server = new GameServer(world, { seed: 3, spawn: { x: 0.5, y: 64, z: 0.5 }, difficulty: 'peaceful' });
    const guard = server.guard = new MoveGuard(world, () => server.tickCount, () => 0, () => server.tickCount * 50);
    let t = 0, top = 64;
    const who: Player = { play(me) {
      t++;
      me.pitch = -Math.PI / 2; me.yaw = 0;
      me.input.forward = run && t > 10 ? 1 : 0; me.input.sprint = run;
      me.input.jump = jump !== null && t === 30 + jump;
      if (t === 30) me.input.press('use');
    } };
    const c = new BotClient(server, 'a', 'A', who, { x: 0.5, y: 64, z: 30.5, yaw: 0 } as never);
    const send = c.player.send;
    c.player.send = (m) => { guard.told(c.player, m as never); send(m); };
    c.player.inventory.slots[0] = S('wind_charge', 9); c.player.inventory.selected = 0; server.markInv(c.player);
    for (let i = 0; i < 130; i++) { c.tick(); server.tick(); top = Math.max(top, c.physics.y); }
    expect(c.player.inventory.slots[0]!.count).toBe(8);
    expect(guard.total, `${guard.why}`).toBe(0);
    return top - 64;
  };

  it('lifts one over eight blocks from the ground, and well over five however the jump was timed', () => {
    expect(climb(null)).toBeGreaterThan(8.5);
    const jumped = [-6, -5, -4, -3, -2, -1, 0, 1, 2].map((j) => climb(j));
    for (const [i, h] of jumped.entries()) { expect(h, `jump ${i - 6}`).toBeGreaterThan(5.5); expect(h).toBeLessThan(16); }
    expect(Math.max(...jumped)).toBeGreaterThan(12);
    for (const j of [-3, 0]) expect(climb(j, true), `running, jump ${j}`).toBeGreaterThan(5.5);
  });

  it('does to others what it always did', () => {
    const f = field(), c = f.server.entities.spawnThrown('blockbound:wind_charge', 10.5, 64.3, 5.5);
    Object.assign(f.b.p, { x: 10.5, y: 64, z: 6.5 });
    c.owner = 'a'; c.fireball = 'wind'; c.strong = true; c.vy = -1.5;
    f.run(2);
    const k = f.b.of('knockback').at(-1)!;
    expect(Math.hypot(k.vx, k.vy, k.vz)).toBeLessThan(1.22);
    expect(k.own).toBeUndefined();
  });
});
