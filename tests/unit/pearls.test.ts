import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, DEFAULT_SETUP, giveKit } from '../../src/pvp/kit';
import { Inventory } from '../../src/inventory/Inventory';
import { field } from './fighters';
import { duel, idle } from './duel';

const PEARL = 'blockbound:ender_pearl';

describe('ender pearls', () => {
  it('fly on with whoever throws them, and leave them the motion they had (vanilla shootFromRotation; since 1.21.2)', () => {
    const land = (run: number) => {
      const f = field();
      f.a.hold({ item: PEARL, count: 2 });
      f.a.p.onGround = run === 0;
      // (As a move of theirs has it: they go towards -z by so much a tick.)
      f.a.p.motion = { x: 0, y: 0, z: -run, tick: f.server.tickCount } as never;
      f.a.send({ t: 'useItem', yaw: 0, pitch: 0.2 });
      const t = [...f.server.entities.thrown.values()][0];
      const vz = t.vz;
      for (let i = 0; i < 60 && !f.a.of('teleport').length; i++) f.server.tick();
      const tp = f.a.of('teleport').at(-1)!;
      return { vz, z: tp.z, keeps: (tp as { keeps?: boolean }).keeps, health: f.a.p.stats.health, left: f.a.held()?.count };
    };
    const still = land(0), running = land(0.6);
    expect(still.keeps).toBe(true);
    expect(still.health).toBe(15);
    expect(still.left).toBe(1);
    expect(running.vz - still.vz).toBeLessThan(-0.45);
    expect(running.z).toBeLessThan(still.z - 4);
  });

  it('come sixteen to a slot in a kit, as many as were asked for', () => {
    for (const n of [0, 4, 16, 32, 64] as const) {
      const inv = new Inventory();
      giveKit(inv, { ...DEFAULT_SETUP, pearls: n }, DEFAULT_LAYOUT);
      const all = [...inv.slots, inv.offhand].filter((s) => s?.item === PEARL).map((s) => s!.count);
      expect(all.reduce((x, y) => x + y, 0), `${n} pearls`).toBe(n);
      expect(Math.max(0, ...all)).toBeLessThanOrEqual(16);
    }
  });

  it('bring an Expert bot across to a rival far off; without any it walks', () => {
    const bot = (pearls: 0 | 16) => {
      let thrown = 0, landed = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const d = duel({ arena: 'colosseum', rounds: 1, armor: 'netherite', sword: 'diamond', pearls }, idle, 'expert', seed);
        d.run(400, () => d.match.state.phase === 'fight');
        const tp = d.server.teleport.bind(d.server);
        d.server.teleport = ((p: typeof d.b.player, x: number, y: number, z: number, ...rest: []) => { if (p === d.b.player) landed = Math.max(landed, Math.hypot(x - d.a.player.x, z - d.a.player.z)); tp(p, x, y, z, ...rest); }) as never;
        d.run(160);
        thrown += d.brainB.habits.pearls;
      }
      return { thrown, landed };
    };
    const with16 = bot(16);
    expect(with16.thrown).toBeGreaterThan(1);
    expect(with16.landed).toBeLessThan(6);
    expect(bot(0).thrown).toBe(0);
  });
});
