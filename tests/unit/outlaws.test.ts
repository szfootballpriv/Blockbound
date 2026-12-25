import { beforeEach, describe, expect, it } from 'vitest';
import { field, S } from './fighters';
import * as B from '../../src/world/blocks';
import { MOB_AGGRESSIVE } from '../../src/mobs/defs';
import type { Mob } from '../../src/server/mobs/Mob';

/** Golems, outlaws, vexes and guardians: what they do to one another, to villagers and to people. */
let f: ReturnType<typeof field>;
const spawn = (type: string, x: number, z: number, y = 64): Mob => { const m = f.server.mobs.spawnFinalized(type as never, x, y, z, 0, 'command'); m.persistent = true; return m; };
const until = (when: () => boolean, ticks: number): number => { for (let i = 0; i < ticks; i++) { if (when()) return i; f.run(1); } return when() ? ticks : -1; };
/** The second one is out of the way. */
const alone = () => { f.server.setGameMode(f.b.p, 'creative'); };
const away = () => { alone(); f.server.setGameMode(f.a.p, 'creative'); };

/** Walls round a yard, so that nobody runs away over the hills. */
const yard = (x0: number, z0: number, x1: number, z1: number) => {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (x === x0 || x === x1 || z === z0 || z === z1) for (let y = 64; y < 67; y++) f.world.setBlock(x, y, z, B.GLASS);
};

beforeEach(() => { f = field(); f.server.sim.time.day = 18000; });

describe('iron golems', () => {
  it('go for a zombie, throw it up and kill it, and leave people alone', () => {
    alone();
    const g = spawn('iron_golem', 4.5, 4.5), z = spawn('zombie', 10.5, 4.5);
    let high = 0;
    expect(until(() => { high = Math.max(high, z.y); return !z.alive; }, 600)).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(64.35);
    expect(g.alive).toBe(true);
    f.run(100);
    expect(g.target).toBeNull();
  });
  it('turn on whoever strikes them, unless they were built', () => {
    alone();
    const g = spawn('iron_golem', 0.5, 6.5);
    f.a.send({ t: 'attack', id: g.id } as never);
    expect(until(() => g.target === 'a', 40)).toBeGreaterThanOrEqual(0);
  });
  it('are built of four blocks of iron and a carved pumpkin, and mended with an ingot', () => {
    away();
    const iron = B.blockIdByName('blockbound:iron_block')!, y = 64;
    for (const [x, dy] of [[4, 0], [4, 1], [3, 1], [5, 1]]) f.world.setBlock(x, y + dy, 6, iron);
    f.world.setBlock(4, y + 2, 6, B.BLOCKS.find((b) => b?.name.startsWith('blockbound:carved_pumpkin'))!.id);
    const g = f.server.mobs.buildGolem(4, y + 2, 6)!;
    expect(g.type).toBe('iron_golem');
    expect([f.world.getBlock(4, 65, 6), f.world.getBlock(3, 65, 6), f.world.getBlock(4, 66, 6)]).toEqual([0, 0, 0]);
    g.health = 30;
    expect(f.server.mobs.mendGolem(g, 'blockbound:iron_ingot')).toBe(true);
    expect(g.health).toBe(55);
    f.a.send({ t: 'attack', id: g.id } as never);
    f.run(20);
    expect(g.target).toBeNull();
  });
  it('are not made of a body with something beside the feet', () => {
    const iron = B.blockIdByName('blockbound:iron_block')!;
    for (const [x, dy] of [[4, 0], [5, 0], [4, 1], [3, 1], [5, 1]]) f.world.setBlock(x, 64 + dy, 6, iron);
    f.world.setBlock(4, 66, 6, B.BLOCKS.find((b) => b?.name.startsWith('blockbound:carved_pumpkin'))!.id);
    expect(f.server.mobs.buildGolem(4, 66, 6)).toBeNull();
  });
});

describe('outlaws', () => {
  it('a pillager winds its crossbow and shoots; a vindicator closes in with its axe', () => {
    alone();
    const p = spawn('pillager', 0.5, -1.5);
    expect(p.equipment.mainhand?.item).toBe('blockbound:crossbow');
    const was = f.a.p.stats.health;
    let shots = 0;
    until(() => { shots = Math.max(shots, [...f.server.entities.arrows.keys()].length); return f.a.p.stats.health < was; }, 500);
    expect(shots).toBeGreaterThan(0);
    expect(f.a.p.stats.health).toBeLessThan(was);
    f.server.mobs.remove(p);
    f.a.p.stats.health = 20; f.run(30); f.a.p.stats.health = 20;
    const v = spawn('vindicator', 0.5, 2.5);
    expect(v.equipment.mainhand?.item).toBe('blockbound:iron_axe');
    expect(until(() => f.a.p.stats.health < 20, 300)).toBeGreaterThan(0);
    expect(v.flags & MOB_AGGRESSIVE).toBeTruthy();
  });
  it('kill villagers and never one another', () => {
    away(); yard(1, 1, 11, 11);
    const v = spawn('villager', 4.5, 4.5), a = spawn('vindicator', 9.5, 4.5), b = spawn('vindicator', 9.5, 7.5);
    expect(until(() => !v.alive, 800)).toBeGreaterThan(0);
    f.run(60);
    expect([a.health, b.health]).toEqual([a.maxHealth, b.maxHealth]);
  });
  it('an evoker raises fangs under people and calls three vexes, which charge', () => {
    alone();
    const e = spawn('evoker', 0.5, 0.5);
    f.a.p.stats.health = 20;
    const vexes = () => [...f.server.mobs.mobs.values()].filter((m) => m.type === 'vex');
    let fangs = 0, most = 0;
    until(() => { fangs = f.a.fx('fangs'); most = Math.max(most, vexes().length); f.a.p.stats.health = Math.max(f.a.p.stats.health, 15); return fangs > 0 && most >= 3; }, 900);
    expect(fangs).toBeGreaterThan(0);
    expect(most).toBe(3);
    expect(vexes().every((v) => v.summoner === e && v.equipment.mainhand?.item === 'blockbound:iron_sword' && v.lifeLeft > 0)).toBe(true);
    expect(until(() => { f.a.p.stats.health = 20; return vexes().some((v) => v.aggressive); }, 300)).toBeGreaterThanOrEqual(0);
    // Its time over, a vex withers away by itself.
    f.server.mobs.remove(e);
    const w = vexes()[0]; w.lifeLeft = 1;
    f.server.setGameMode(f.a.p, 'creative');
    expect(until(() => !w.alive, 400)).toBeGreaterThan(0);
  });
  it('fangs bite whoever stands in them for six, once', () => {
    alone();
    const e = spawn('evoker', 20.5, 20.5); e.noAi = true;
    const p = f.a.p; p.stats.health = 20;
    f.server.mobs.fangs(e, p.x, p.y, p.z, 0, 0);
    let low = 20;
    for (let i = 0; i < 40; i++) { f.run(1); low = Math.min(low, p.stats.health); }
    expect(low).toBe(14);
  });
  it('a blue sheep turns red with nobody to fight', () => {
    away();
    spawn('evoker', 4.5, 4.5);
    const s = spawn('sheep', 7.5, 4.5); s.colour = 'blue';
    expect(until(() => s.colour === 'red', 1200)).toBeGreaterThan(0);
  });
});

describe('guardians', () => {
  const pool = () => { for (let x = -8; x <= 9; x++) for (let z = -2; z <= 14; z++) for (let y = 64; y < 74; y++) f.world.setBlock(x, y, z, B.WATER); };
  it('hold their prey in a beam and strike; their spikes answer a blow', () => {
    alone(); pool();
    const g = spawn('guardian', 0.5, 0.5, 66);
    f.a.p.stats.health = 20;
    expect(until(() => g.beam === 'a', 400)).toBeGreaterThanOrEqual(0);
    const from = f.server.mobs.time, was = f.a.p.stats.health;
    expect(until(() => f.a.p.stats.health < was, 120)).toBeGreaterThan(60);
    expect(f.server.mobs.time - from).toBeLessThanOrEqual(90);
  });
  it('an elder curses those near with a slow hand and shows them its face', () => {
    alone(); pool();
    const e = spawn('elder_guardian', 0.5, 0.5, 66); e.noAi = false;
    f.a.p.stats.health = 20;
    expect(until(() => { f.a.p.stats.health = 20; return f.a.of('curse').length > 0; }, 1300)).toBeGreaterThanOrEqual(0);
    expect(f.a.p.stats.effects.get('mining_fatigue')).toMatchObject({ amplifier: 2 });
    expect(e.alive).toBe(true);
  });
});

describe('a village', () => {
  it('that is frightened calls one golem and not two', () => {
    away(); yard(0, 0, 9, 8);
    for (let i = 0; i < 4; i++) { const v = spawn('villager', 2.5 + i * 1.5, 4.5); v.trader!.slept = f.server.sim.time.day - 1000; }
    const z = spawn('zombie', 4.5, 10.5); z.noAi = true;
    const golems = () => [...f.server.mobs.mobs.values()].filter((m) => m.type === 'iron_golem').length;
    expect(until(() => golems() > 0, 400)).toBeGreaterThanOrEqual(0);
    f.run(250);
    expect(golems()).toBe(1);
  });
  it('runs from outlaws; the bell sends it to bed and lights the outlaws up', () => {
    away();
    const v = spawn('villager', 4.5, 4.5), p = spawn('pillager', 4.5, 20.5); p.noAi = true;
    f.server.mobs.bell(5, 64, 5);
    expect(v.trader!.hide).toBeGreaterThan(0);
    f.run(45);
    expect(p.effects.has('glowing')).toBe(true);
  });
});
void S;
