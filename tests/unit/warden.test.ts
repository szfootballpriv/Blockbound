import { beforeEach, describe, expect, it } from 'vitest';
import { field, S } from './fighters';
import * as B from '../../src/world/blocks';
import type { Mob } from '../../src/server/mobs/Mob';
import { EMERGE } from '../../src/server/mobs/warden';
import { anger, mindOf, stir } from '../../src/server/mobs/wardenMind';

/** Sculk that hears, shriekers that warn, and what comes at the last warning. */
let f: ReturnType<typeof field>;
const until = (when: () => boolean, ticks: number): number => { for (let i = 0; i < ticks; i++) { if (when()) return i; f.run(1); } return when() ? ticks : -1; };
const sensor = (x: number, y: number, z: number) => { f.world.setBlock(x, y, z, B.stBlock({ kind: 'sensor', power: 0 })); return () => B.stOf(f.world.getBlock(x, y, z), 'sensor')!.power; };
const shrieker = (x: number, y: number, z: number, summons = true) => { f.world.setBlock(x, y, z, B.stBlock({ kind: 'shrieker', shrieking: false, summons })); return () => B.stOf(f.world.getBlock(x, y, z), 'shrieker')!.shrieking; };
/** Walk along x, a tenth of a block a tick. */
const walk = (who: typeof f.a, ticks: number, step = 0.1) => { for (let i = 0; i < ticks; i++) { who.p.x += step; f.run(1); } };
const wardens = () => [...f.server.mobs.mobs.values()].filter((m) => m.type === 'warden' && m.alive);
const warden = (x: number, z: number): Mob => { const m = f.server.mobs.spawnFinalized('warden', x, 64, z, 0, 'command'); m.persistent = true; return m; };

beforeEach(() => { f = field(); f.server.sim.time.day = 6000; f.b.p.x = 30; f.b.p.z = 30; f.server.setGameMode(f.b.p, 'creative'); f.a.p.x = 0.5; f.a.p.z = 4.5; });

describe('sculk sensors', () => {
  it('hear steps, not crouching ones, and rest between two', () => {
    const power = sensor(2, 64, 7);
    f.run(3);
    f.a.p.sneaking = true;
    walk(f.a, 25);
    expect(power()).toBe(0);
    f.a.p.sneaking = false;
    walk(f.a, 25, -0.1);
    expect(power()).toBeGreaterThan(0);
    expect(f.a.fx('vibration')).toBeGreaterThan(0);
    expect(until(() => power() === -1, 40)).toBeGreaterThan(0);
    expect(until(() => power() === 0, 12)).toBe(10);
  });
  it('give a signal that is stronger the nearer it was, and a comparator reads what it was', () => {
    sensor(0, 64, 0);
    f.world.setBlock(1, 64, 0, B.rsBlock({ kind: 'lamp', lit: false }));
    f.run(3);
    f.server.uses.sculk.hear(12, 0.5, 64.5, 4.5);
    f.run(6);
    expect(B.stOf(f.world.getBlock(0, 64, 0), 'sensor')!.power).toBe(15 - Math.floor(4 / 8 * 15));
    expect(B.RS_STATE[f.world.getBlock(1, 64, 0)]).toMatchObject({ kind: 'lamp', lit: true });
    expect(f.server.blockEntities.keptAt(0, 64, 0)!.data).toMatchObject({ kind: 'sculk', heard: 12 });
    f.run(50);
    expect(B.RS_STATE[f.world.getBlock(1, 64, 0)]).toMatchObject({ kind: 'lamp', lit: false });
  });
  it('hear nothing through wool, nor beyond eight blocks', () => {
    const power = sensor(0, 64, 0);
    f.run(3);
    f.server.uses.sculk.hear(12, 0.5, 64.5, 9.5);
    f.run(12);
    expect(power()).toBe(0);
    f.world.setBlock(0, 64, 2, B.WOOL.white);
    f.server.uses.sculk.hear(12, 0.5, 64.5, 4.5);
    f.run(12);
    expect(power()).toBe(0);
  });
});

describe('shriekers', () => {
  it('warn, make it dark, and at the fourth warning a warden climbs out of the ground, once', () => {
    const shrieks = shrieker(0, 64, 6);
    f.run(3);
    /** Onto it, and off again. */
    const tread = () => { f.a.p.x = 0.3; f.a.p.z = 6.5; f.a.p.y = 64.5; f.run(1); f.a.p.x = 0.6; f.run(2); f.a.p.z = 3.5; f.a.p.y = 64; };
    for (let n = 1; n <= 4; n++) {
      expect(wardens().length).toBe(0);
      tread();
      expect(shrieks()).toBe(true);
      expect(f.a.p.stats.warned.level).toBe(n);
      expect(until(() => !shrieks(), 95)).toBeGreaterThan(80);
      expect(f.a.p.stats.effects.has('darkness')).toBe(true);
      tread(); // too soon: it does not even shriek
      expect(shrieks()).toBe(false);
      f.run(200);
    }
    expect(wardens().length).toBe(1);
    tread();
    expect(shrieks()).toBe(false); // one is here already
    expect(wardens().length).toBe(1);
  });
  it('placed by hand call nothing, and nothing comes in Peaceful', () => {
    shrieker(0, 64, 6, false);
    f.a.p.x = 0.3; f.a.p.z = 6.5; f.a.p.y = 64.5; f.run(2); f.a.p.x = 0.6; f.run(100);
    expect(f.a.p.stats.warned.level).toBe(0);
    expect(f.a.fx('shriek')).toBe(1);
  });
  it('hear of whoever sets off a sensor near them', () => {
    const shrieks = shrieker(0, 64, 6);
    sensor(2, 64, 6);
    f.run(3);
    walk(f.a, 25);
    until(shrieks, 10);
    expect(shrieks()).toBe(true);
  });
});

describe('the warden', () => {
  it('takes its time to come out, and cannot be hurt meanwhile', () => {
    f.server.setGameMode(f.a.p, 'creative');
    const m = warden(0.5, 10.5);
    stir(m, 'emerge');
    f.run(5);
    expect(m.act).toBe('emerge');
    expect(f.server.mobs.hurt(m, 50, { cause: 'generic' })).toBe(0);
    f.run(EMERGE);
    expect(m.act).not.toBe('emerge');
    expect(f.server.mobs.hurt(m, 50, { cause: 'generic' })).toBeGreaterThan(0);
  });
  it('does not know of someone who stands still far off, but goes where it hears something', () => {
    const m = warden(0.5, -8.5);
    mindOf(m).sniffWait = 5000;
    f.run(60);
    expect(mindOf(m).anger.size).toBe(0);
    f.server.uses.sculk.hear(12, 0.5, 64.5, 3.5, { player: f.a.p });
    f.run(16);
    expect(mindOf(m).anger.get('a')).toBeGreaterThan(30);
    const z = m.z;
    f.run(60);
    expect(m.z).toBeGreaterThan(z + 2);
  });
  it('roars when it has had enough, comes, and strikes hard', () => {
    const m = warden(0.5, -2.5);
    anger(m, 'a', 100);
    expect(until(() => m.act === 'roar', 5)).toBeGreaterThanOrEqual(0);
    expect(m.target).toBeNull();
    f.a.p.stats.addEffect('resistance', 5000, 1);
    expect(until(() => m.target === 'a', 100)).toBeGreaterThan(60);
    expect(until(() => f.a.p.stats.health < 20, 200)).toBeGreaterThan(0);
    expect(f.a.p.stats.health).toBeLessThan(6); // 30, less two fifths
  });
  it('shouts through walls at whoever it cannot reach', () => {
    for (let x = -3; x <= 3; x++) for (let z = 1; z <= 7; z++) for (let y = 64; y < 68; y++) if (Math.abs(x) === 3 || z === 1 || z === 7 || y === 67) f.world.setBlock(x, y, z, B.BEDROCK);
    for (const [i, s] of ['helmet', 'chestplate', 'leggings', 'boots'].entries()) f.a.inv.armor[i] = { ...S(`netherite_${s}`), ench: { protection: 4 } };
    const m = warden(0.5, -4.5);
    anger(m, 'a', 150);
    until(() => m.act === 'boom', 400);
    expect(m.act).toBe('boom');
    const had = f.a.p.stats.health;
    until(() => f.a.p.stats.health < had, 60);
    expect(had - f.a.p.stats.health).toBeCloseTo(10, 5); // neither armor nor what is on it helps
    expect(f.a.fx('boom')).toBe(1);
    expect(f.a.of('knockback').length).toBeGreaterThan(0);
  });
  it('left in peace for a minute it digs itself in and is gone', () => {
    f.server.setGameMode(f.a.p, 'creative');
    const m = warden(0.5, -8.5);
    expect(until(() => m.act === 'dig', 1300)).toBeGreaterThan(1150);
    f.run(110);
    expect(wardens().length).toBe(0);
    void m;
  });
  it('fights whatever strikes it, mobs too', () => {
    f.server.setGameMode(f.a.p, 'creative');
    const m = warden(0.5, -8.5), g = f.server.mobs.spawnFinalized('iron_golem', 0.5, 64, -5.5, 0, 'command');
    expect(until(() => !g.alive, 1500)).toBeGreaterThan(0);
    expect(m.alive).toBe(true);
  });
});

describe('catalysts', () => {
  it('drink in what the dead knew: no orbs, a bloom, and sculk that spreads where they fell', () => {
    f.world.setBlock(0, 64, 0, B.stBlock({ kind: 'catalyst', bloom: false }));
    f.run(3);
    const orbs = () => [...f.server.entities.orbs.values()].length;
    const z = f.server.mobs.spawnFinalized('zombie', 3.5, 64, 0.5, 0, 'command');
    z.noAi = true;
    f.server.mobs.hurt(z, 1000, { cause: 'player', player: { id: 'a', x: 0.5, z: 4.5 } });
    expect(B.stOf(f.world.getBlock(0, 64, 0), 'catalyst')!.bloom).toBe(true);
    f.run(200);
    expect(orbs()).toBe(0);
    expect(B.stOf(f.world.getBlock(0, 64, 0), 'catalyst')!.bloom).toBe(false);
    let n = 0;
    for (let x = -4; x < 12; x++) for (let c = -8; c < 9; c++) if (f.world.getBlock(x, 63, c) === B.SCULK) n++;
    expect(n).toBeGreaterThan(2);
    expect(n).toBeLessThanOrEqual(6);
  });
});
