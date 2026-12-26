import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import type { MobType } from '../../src/mobs/defs';
import type { ServerMessage } from '../../src/game/protocol';
import { getItem } from '../../src/inventory/items';
import { growCropAt, isRipe } from '../../src/world/crops';
import { flatWorld } from './helpers';

function setup(mode: 'survival' | 'creative' = 'creative') {
  const world = flatWorld(4, 64);
  const server = new GameServer(world, { seed: 5, spawn: { x: 60, y: 64, z: 60 }, difficulty: 'normal' });
  server.setDayTime(6000);
  server.mobs.spawning = false;
  const got: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 3.5, gameMode: mode, send: (m) => { got.push(m); } });
  p.onGround = true;
  server.addPlayer(p);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const all = (t: MobType) => [...server.mobs.mobs.values()].filter((m) => m.type === t);
  const heard = (n: string) => got.some((m) => m.t === 'sound' && m.name === n);
  const hold = (item: string | null, count = 1) => { p.inventory.slots[0] = item ? { item: `blockbound:${item}`, count } : null; p.inventory.selected = 0; };
  const put = (x: number, y: number, z: number) => { server.handle('p', { t: 'placeBlock', x, y, z, face: 2 }); server.tick(); };
  return { world, server, p, got, run, all, heard, hold, put };
}
const drops = (server: GameServer) => [...server.entities.items.values()].map((e) => [e.stack.item.slice(11), e.stack.count] as const);
const farm = (s: ReturnType<typeof setup>, x: number, z: number) => s.world.setBlock(x, 63, z, B.FARMLAND[7]);

describe('the sniffer', () => {
  it('goes somewhere, digs out an old seed, is glad, and rests for eight minutes', () => {
    const s = setup();
    const m = s.server.mobs.spawn('sniffer', 0.5, 64, -3.5);
    const seen = new Set<number>();
    s.run(6000, () => { seen.add(m.sniffer!.does); return m.sniffer!.rest > 0 && m.sniffer!.does === 0; });
    expect([...seen].sort()).toEqual([0, 2, 3, 4, 5, 6]);
    const found = drops(s.server);
    expect(found).toHaveLength(1);
    expect(['torchflower_seeds', 'pitcher_pod']).toContain(found[0][0]);
    expect(m.sniffer!.been).toHaveLength(1);
    expect(m.sniffer!.rest).toBeGreaterThan(9000);
    for (const n of ['sniffing', 'searching', 'digging', 'drop_seed', 'happy']) expect(s.heard(`entity.sniffer.${n}`), n).toBe(true);
    const back = s.server.mobs.load(JSON.parse(JSON.stringify(m.save())))!;
    expect(back.sniffer).toMatchObject({ rest: m.sniffer!.rest, been: m.sniffer!.been });
  });
  it('does not dig in stone or sand, nor while it is small', () => {
    const s = setup();
    for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) s.world.setBlock(x, 63, z, B.SAND);
    s.server.mobs.spawn('sniffer', 0.5, 64, -3.5);
    const young = s.server.mobs.spawn('sniffer', 5.5, 64, -3.5);
    young.setGrowAge(-48000);
    s.run(3000);
    expect(drops(s.server)).toHaveLength(0);
    expect(young.sniffer!.does).toBe(0);
  });
  it('lays an egg when two of them have torchflower seeds; on moss it hatches in half the time, and the young take two days to grow', () => {
    const s = setup();
    const a = s.server.mobs.spawn('sniffer', 0.5, 64, 0.5), b = s.server.mobs.spawn('sniffer', 3, 64, 0.5);
    s.hold('torchflower_seeds', 2);
    for (const m of [a, b]) { s.server.handle('p', { t: 'interact', id: m.id }); s.server.tick(); }
    expect(a.inLove).toBeGreaterThan(0);
    s.run(600, () => drops(s.server).length > 0);
    expect(drops(s.server)).toEqual([['sniffer_egg', 1]]);
    expect(s.all('sniffer')).toHaveLength(2);
    expect(a.growAge).toBeGreaterThan(5000);
    s.server.mobs.remove(a); s.server.mobs.remove(b);
    s.world.setBlock(6, 63, 6, B.MOSS_BLOCK);
    s.world.setBlock(6, 64, 6, B.SNIFFER_EGG[0]);
    s.world.setBlock(-6, 64, 6, B.SNIFFER_EGG[0]);
    s.run(13200, () => s.all('sniffer').length > 0);
    const [young] = s.all('sniffer');
    expect(young.x).toBeCloseTo(6.5, 0);
    expect(young.baby).toBe(true);
    expect(young.growAge).toBeLessThan(-47000);
    expect(s.world.getBlock(6, 64, 6)).toBe(B.AIR);
    expect(B.stOf(s.world.getBlock(-6, 64, 6), 'sniffer_egg')!.hatch).toBe(1);
    expect(s.heard('block.sniffer_egg.crack') && s.heard('block.sniffer_egg.hatch')).toBe(true);
  }, 30000);
});

describe('old plants and beetroots', () => {
  it('a torchflower grows out of its crop in two steps, and gives itself', () => {
    const s = setup('survival');
    farm(s, 2, 3);
    s.hold('torchflower_seeds');
    s.put(2, 63, 3);
    expect(s.world.getBlock(2, 64, 3)).toBe(B.TORCHFLOWER_CROP[0]);
    s.hold('bone_meal', 3);
    s.put(2, 64, 3);
    expect(s.world.getBlock(2, 64, 3)).toBe(B.TORCHFLOWER_CROP[1]);
    s.put(2, 64, 3);
    expect(s.world.getBlock(2, 64, 3)).toBe(B.TORCHFLOWER);
    s.run(40);
    expect(s.world.getBlock(2, 64, 3)).toBe(B.TORCHFLOWER); // it stands on farmland
    expect(isRipe(B.TORCHFLOWER_CROP[1])).toBe(false);
  });
  it('a pitcher pod grows two blocks high, only where there is room, and gives a pitcher plant once from either half', () => {
    const s = setup('survival');
    farm(s, 2, 3); farm(s, 3, 3);
    s.hold('pitcher_pod', 2);
    s.put(2, 63, 3); s.run(6); s.put(3, 63, 3);
    s.world.setBlock(3, 65, 3, B.STONE);
    for (let i = 0; i < 2; i++) for (const x of [2, 3]) growCropAt(s.world, x, 64, 3, 1);
    expect(growCropAt(s.world, 3, 64, 3, 1)).toBe(false);
    expect(s.world.getBlock(3, 64, 3)).toBe(B.PITCHER[2]);
    expect(growCropAt(s.world, 2, 64, 3, 1)).toBe(true);
    s.run(5);
    expect(s.world.getBlock(2, 64, 3)).toBe(B.PITCHER[3]);
    expect(s.world.getBlock(2, 65, 3)).toBe(B.PITCHER_UPPER[3]);
    expect(growCropAt(s.world, 2, 65, 3, 1)).toBe(true); // bone meal on the upper half does it too
    expect(isRipe(s.world.getBlock(2, 64, 3))).toBe(true);
    s.server.handle('p', { t: 'breakBlock', x: 2, y: 65, z: 3 });
    s.run(5);
    expect(s.world.getBlock(2, 64, 3)).toBe(B.AIR);
    expect(s.world.getBlock(2, 65, 3)).toBe(B.AIR);
    const have = [...drops(s.server), ...s.p.inventory.slots.filter((i) => i && i.item === 'blockbound:pitcher_plant').map((i) => ['pitcher_plant', i!.count] as const)];
    expect(have.filter(([n]) => n === 'pitcher_plant')).toEqual([['pitcher_plant', 1]]);
    expect(have.some(([n]) => n === 'pitcher_pod')).toBe(false);
  });
  it('the pitcher plant stands two high, and both halves go together', () => {
    const s = setup();
    s.hold('pitcher_plant');
    s.put(2, 63, 3);
    expect([s.world.getBlock(2, 64, 3), s.world.getBlock(2, 65, 3)]).toEqual([B.PITCHER_PLANT, B.PITCHER_PLANT_UPPER]);
    s.world.setBlock(2, 64, 3, B.AIR);
    s.run(3);
    expect(s.world.getBlock(2, 65, 3)).toBe(B.AIR);
  });
  it('all of them grow by themselves in the light', () => {
    const s = setup();
    for (const [i, id] of [B.BEETROOTS[0], B.TORCHFLOWER_CROP[0], B.PITCHER[0]].entries()) for (let k = 0; k < 4; k++) { farm(s, -6 + k * 3, -6 + i * 3); s.world.setBlock(-6 + k * 3, 64, -6 + i * 3, id); }
    s.world.setBlock(-7, 63, -6, B.WATER);
    s.server.gamerules.set('random_tick_speed', 1000);
    const at = (i: number) => [0, 1, 2, 3].map((k) => s.world.getBlock(-6 + k * 3, 64, -6 + i * 3));
    const grown = () => [B.BEETROOTS[3], B.TORCHFLOWER, B.PITCHER[4]].every((ripe, i) => at(i).every((id) => id === ripe));
    s.run(1500, grown);
    expect(at(0)).toEqual(Array(4).fill(B.BEETROOTS[3]));
    expect(at(1)).toEqual(Array(4).fill(B.TORCHFLOWER));
    expect(at(2)).toEqual(Array(4).fill(B.PITCHER[4]));
  }, 30000);
  it('a ripe beetroot gives a root and seeds; six of them make soup', () => {
    const s = setup('survival');
    farm(s, 2, 3);
    s.world.setBlock(2, 64, 3, B.BEETROOTS[3]);
    s.server.handle('p', { t: 'breakBlock', x: 2, y: 64, z: 3 });
    const got = Object.fromEntries(drops(s.server));
    expect(got.beetroot).toBe(1);
    expect(got.beetroot_seeds).toBeGreaterThanOrEqual(1);
    expect(getItem('blockbound:beetroot_soup')!.food).toMatchObject({ nutrition: 6, remainder: 'blockbound:bowl' });
  });
});
