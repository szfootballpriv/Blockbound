import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { rsBlock, stBlock, stOf } from '../../src/world/blocks';
import { rig, type Rig } from './circuits';
import { catchesWeather, cauldronHolds, restRandomTick } from '../../src/server/restLife';
import { canSurvive } from '../../src/world/rules';
import { growTree } from '../../src/world/gen/features/trees';
import { raycast } from '../../src/interaction/raycast';
import { cauldronTakes } from '../../src/world/uses';
import type { Random } from '../../src/world/gen/random';

const UP = 2, SOUTH = 4;
const dropped = (g: Rig) => [...g.server.entities.items.values()].map((e) => `${e.stack.count} ${e.stack.item.slice(11)}`).sort();
const always = { next: () => 0, nextInt: () => 0 } as unknown as Random;
const quiet = () => undefined;

describe('cocoa', () => {
  const pod = (g: Rig, age = 0) => { g.set(5, 64, 4, 'jungle_log'); g.set(5, 64, 5, stBlock({ kind: 'cocoa', age, facing: 'north' })); };
  it('ripens by itself, one time in five, and with bone meal a step at a time', () => {
    const g = rig(), { p, hold } = g.player(5.5, 64, 7.5);
    pod(g);
    expect(canSurvive(g.server.sim.reader, 5, 64, 5, g.get(5, 64, 5))).toBe(true);
    restRandomTick(g.world, 5, 64, 5, g.get(5, 64, 5), { nextInt: () => 3 } as unknown as Random, false, quiet);
    expect(stOf(g.get(5, 64, 5), 'cocoa')!.age).toBe(0);
    restRandomTick(g.world, 5, 64, 5, g.get(5, 64, 5), always, false, quiet);
    expect(stOf(g.get(5, 64, 5), 'cocoa')!.age).toBe(1);
    hold('bone_meal', 5);
    g.server.useOnBlock(p, 5, 64, 5, SOUTH);
    expect(stOf(g.get(5, 64, 5), 'cocoa')!.age).toBe(2);
    g.server.useOnBlock(p, 5, 64, 5, SOUTH);
    expect(p.inventory.slots[0]!.count).toBe(4);
  });
  it('hangs on one jungle tree in five, on the three lowest blocks, and always on its log', () => {
    let with_ = 0, pods = 0;
    for (let n = 0; n < 400; n++) {
      const logs = new Set<string>(), found: [number, number, number, number][] = [];
      growTree({ x: 0, y: 70, z: 0, kind: 'jungle', height: 7, salt: n * 7919 + 3 } as never, {
        log: (x, y, z) => { logs.add(`${x},${y},${z}`); }, leaf: quiet, vine: quiet, ground: quiet, cocoa: (...a) => { found.push(a); },
      });
      if (found.length) with_++;
      for (const [x, y, z, id] of found) {
        const [dx, dz] = B.FACING_STEP[stOf(id, 'cocoa')!.facing];
        pods++;
        expect(y).toBeLessThanOrEqual(72);
        expect(logs.has(`${x + dx},${y},${z + dz}`)).toBe(true);
      }
    }
    expect(with_).toBeGreaterThan(50); expect(with_).toBeLessThan(110);
    expect(pods / with_).toBeGreaterThan(2);
  });
});

describe('cauldrons', () => {
  it('fill with rain and with snow, and not one with the other', () => {
    const g = rig(), at = [5, 64, 5] as const;
    g.set(...at, 'cauldron');
    expect(catchesWeather(g.world, ...at, 'snow', always)).toBe(true);
    expect(stOf(g.get(...at), 'full_cauldron')).toMatchObject({ of: 'powder_snow', level: 1 });
    catchesWeather(g.world, ...at, 'rain', always);
    expect(stOf(g.get(...at), 'full_cauldron')!.level).toBe(1);
    for (let n = 0; n < 5; n++) catchesWeather(g.world, ...at, 'snow', always);
    expect(stOf(g.get(...at), 'full_cauldron')!.level).toBe(3);
    g.set(...at, B.CAULDRONS[0]);
    for (let n = 0; n < 5; n++) catchesWeather(g.world, ...at, 'rain', always);
    expect(B.CAULDRON_LEVEL[g.get(...at)]).toBe(3);
    expect(catchesWeather(g.world, 5, 63, 5, 'rain', always)).toBe(false);
  });
  it('of lava burn whoever stands in them; water and snow put them out and are used up', () => {
    const g = rig(), { p } = g.player(5.5, 64.3, 5.5);
    g.set(5, 64, 5, B.LAVA_CAULDRON);
    const was = p.stats.health;
    g.run(3);
    expect(p.stats.health).toBeLessThan(was);
    expect(p.stats.fire).toBeGreaterThan(0);
    g.set(5, 64, 5, B.SNOW_CAULDRONS[2]);
    g.run(1);
    expect(p.stats.fire).toBe(0);
    expect(B.CAULDRON_LEVEL[g.get(5, 64, 5)]).toBe(2);
    g.run(3);
    expect(B.CAULDRON_LEVEL[g.get(5, 64, 5)]).toBe(2);
    expect(cauldronHolds(B.CAULDRONS[1], 64, 64.6, 66)).toBeNull();
    expect(cauldronHolds(B.CAULDRONS[3], 64, 64.6, 66)).toBe('water');
  });
  it('take just what belongs in them', () => {
    const st = (n: string, more = {}) => ({ item: `blockbound:${n}`, count: 1, ...more });
    expect(cauldronTakes(B.CAULDRONS[0], st('lava_bucket'))).toBe(true);
    expect(cauldronTakes(B.LAVA_CAULDRON, st('bucket'))).toBe(true);
    expect(cauldronTakes(B.SNOW_CAULDRONS[0], st('bucket'))).toBe(false);
    expect(cauldronTakes(B.LAVA_CAULDRON, st('glass_bottle'))).toBe(false);
    expect(cauldronTakes(B.CAULDRONS[2], st('leather_boots', { dye: 255 }))).toBe(true);
    expect(cauldronTakes(B.CAULDRONS[2], st('leather_boots'))).toBe(false);
    expect(cauldronTakes(B.STONE, st('water_bucket'))).toBe(false);
  });
});

describe('a bed of straw', () => {
  const bed = (g: Rig) => { for (const [part, z] of [['head', 4], ['foot', 5]] as const) g.set(5, 64, z, stBlock({ kind: 'straw_bed', part, facing: 'north' })); };
  it('is slept in once, and nobody comes back to it', () => {
    const g = rig(), { p } = g.player(5.5, 64, 7);
    bed(g);
    g.server.setDayTime(14000);
    expect(g.server.useBed(p, 5, 64, 5)).toBe(true);
    expect(p.spawnPoint).toBeNull();
    expect(p.sleeping).not.toBeNull();
    g.server.wake(p, false);
    expect([g.get(5, 64, 4), g.get(5, 64, 5)]).toEqual([B.AIR, B.AIR]);
    expect(dropped(g)).toEqual([]);
  });
});

describe('scaffolding, light and glazed terracotta', () => {
  it('scaffolding too far from firm ground comes down as an item', () => {
    const g = rig();
    g.set(5, 64, 5, 'stone'); g.set(5, 65, 5, stBlock({ kind: 'scaffolding', distance: 0, bottom: false }));
    for (let x = 6; x < 9; x++) { g.set(x, 65, 5, stBlock({ kind: 'scaffolding', distance: x - 5, bottom: true })); }
    g.run(6);
    expect(stOf(g.get(8, 65, 5), 'scaffolding')!.distance).toBe(3);
    g.set(5, 65, 5, B.AIR);
    g.run(60);
    expect(g.get(8, 65, 5)).toBe(B.AIR);
    expect(dropped(g).join()).toContain('scaffolding');
  });
  it('light is aimed at only with light in hand, and goes round through its sixteen steps', () => {
    const g = rig(), { p, hold } = g.player(5.5, 64, 7.5, 'creative');
    g.set(5, 64, 5, stBlock({ kind: 'light', level: 14 }));
    expect(raycast(g.world, 5.5, 64.5, 7.5, 0, 0, -1, 2.4)).toBeNull();
    expect(raycast(g.world, 5.5, 64.5, 7.5, 0, 0, -1, 2.4, false, 'blockbound:light')!.block).toBe(g.get(5, 64, 5));
    hold('light');
    for (const level of [15, 0, 1]) { g.server.useOnBlock(p, 5, 64, 5, UP); expect(stOf(g.get(5, 64, 5), 'light')!.level).toBe(level); }
  });
  it('glazed terracotta is pushed, and not pulled back', () => {
    const g = rig();
    g.set(4, 64, 5, rsBlock({ kind: 'piston', sticky: true, facing: 'east', extended: false }));
    g.set(5, 64, 5, stBlock({ kind: 'glazed', colour: 'red', facing: 'north' }));
    g.set(4, 64, 6, 'redstone_block');
    g.run(8);
    expect(stOf(g.get(6, 64, 5), 'glazed')).toBeTruthy();
    g.set(4, 64, 6, B.AIR);
    g.run(8);
    expect(stOf(g.get(6, 64, 5), 'glazed')).toBeTruthy();
    expect(g.get(5, 64, 5)).toBe(B.AIR);
  });
});
