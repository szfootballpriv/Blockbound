import { it } from 'vitest';
import { appendFileSync, writeFileSync } from 'node:fs';
import { rig, type Rig } from '../tests/unit/circuits';
import { rsBlock } from '../src/world/blocks';

/**
 * What redstone costs a server: milliseconds for one tick with many machines
 * at work at the same time (a tick may take 50).
 *   npx vitest run -c tools/vitest.config.ts measure-redstone
 */
const OUT = process.env.OUT ?? '/tmp/redstone.txt', Y = 64;
const measure = (what: string, g: Rig, ticks = 400, works?: () => string): void => {
  g.run(60);
  const each: number[] = [], told = g.r.stats.told;
  for (let i = 0; i < ticks; i++) { const t = performance.now(); g.server.tick(); each.push(performance.now() - t); }
  each.sort((a, b) => a - b);
  const mean = each.reduce((a, b) => a + b, 0) / ticks;
  appendFileSync(OUT, `${what}: mean ${mean.toFixed(2)} ms, 95 % under ${each[Math.floor(ticks * 0.95)].toFixed(2)} ms, worst ${each.at(-1)!.toFixed(2)} ms, ${Math.round((g.r.stats.told - told) / ticks)} updates a tick${works ? `; at work: ${works()}` : ''}\n`);
};
/** A comparator that takes from itself, `delay` later: on and off for ever. What it drives stands at x + 3. */
const clock = (g: Rig, x: number, z: number, delay = 1, lamp = true) => {
  g.comparator(x, Y, z, 'east', true);
  for (const [dx, dz] of [[1, 0], [2, 0], [1, 1], [1, 2], [0, 2]]) g.wire(x + dx, Y, z + dz);
  g.repeater(x, Y, z + 1, 'north', delay);
  if (lamp) g.lamp(x + 3, Y, z);
  g.set(x - 1, Y, z, 'redstone_block');
};
/** How many of the things it drives are at work: measured, so that nothing is timed that stands still. */
const alive = (g: Rig, at: [number, number][], is: (x: number, z: number) => string): number => {
  const seen = at.map(() => new Set<string>());
  for (let i = 0; i < 40; i++) { g.run(1); at.forEach(([x, z], k) => seen[k].add(is(x, z))); }
  return seen.filter((s) => s.size > 1).length;
};
it('measures', { timeout: 300_000 }, () => {
  writeFileSync(OUT, '');
  measure('a flat world with nothing in it', rig(5));
  { const g = rig(5), at: [number, number][] = []; for (let i = 0; i < 100; i++) { const x = -60 + (i % 20) * 6, z = -40 + Math.floor(i / 20) * 5; clock(g, x, z, 1, false); at.push([x + 1, z]); } measure('100 fast clocks', g, 400, () => `${alive(g, at, (x, z) => String(g.power(x, Y, z)))} of 100`); }
  for (const n of [1, 10, 100]) { const g = rig(5), at: [number, number][] = []; for (let i = 0; i < n; i++) { const x = -60 + (i % 20) * 6, z = -40 + Math.floor(i / 20) * 5; clock(g, x, z, 3); at.push([x + 3, z]); } measure(`${n} lamp${n > 1 ? 's, each on a clock of its own,' : ''} going on and off`, g, 400, () => `${alive(g, at, (x, z) => String(g.lit(x, Y, z)))} of ${n}`); }
  { const g = rig(5), at: [number, number][] = []; for (let i = 0; i < 50; i++) { const x = -60 + (i % 10) * 11, z = -40 + Math.floor(i / 10) * 5; clock(g, x, z, 3, false); g.set(x + 3, Y, z, rsBlock({ kind: 'piston', sticky: true, facing: 'east', extended: false })); g.set(x + 4, Y, z, 'stone'); at.push([x + 4, z]); } measure('50 sticky pistons moving a block to and fro without a pause', g, 400, () => `${alive(g, at, (x, z) => g.name(x, Y, z))} of 50`); }
  { const g = rig(5); let n = 0; for (let z = -30; z < 30; z += 3) for (let x = -40; x < 40; x++) { if (n >= 1000) break; n++; g.set(x, Y, z, rsBlock({ kind: 'hopper', facing: 'east', enabled: true })); if (x % 8 === 0) g.server.blockEntities.chestAt(x, Y, z)!.items[0] = { item: 'blockbound:cobblestone', count: 64 }; } measure('1000 hoppers passing things on', g); }
  { const g = rig(5), at: [number, number][] = []; for (let i = 0; i < 16; i++) { const x0 = -60 + (i % 4) * 26, z0 = -50 + Math.floor(i / 4) * 18; for (let x = 0; x < 15; x++) for (let z = 0; z < 15; z++) g.wire(x0 + x, Y, z0 + z); clock(g, x0 - 3, z0 + 7, 4, false); at.push([x0 + 5, z0 + 7]); } measure('16 fields of 225 dust each, going on and off', g, 400, () => `${alive(g, at, (x, z) => String(g.power(x, Y, z)))} of 16`); }
  { const g = rig(5); for (let i = 0; i < 40; i++) { const z = -50 + i * 2; for (let x = -40; x <= 40; x++) { const gold = x % 8 === 0; if (gold) g.set(x, Y - 1, z, 'redstone_block'); g.set(x, Y, z, rsBlock({ kind: 'rail', rail: gold ? 'powered_rail' : 'rail', shape: 'east_west', powered: false })); } g.set(-41, Y, z, 'stone'); g.set(41, Y, z, 'stone'); const m = g.server.addCart('minecart', -38.5, Y + 0.0625, z + 0.5); m.vx = 0.4; } measure('40 minecarts running to and fro', g, 400, () => { const was = [...g.server.mobs.mobs.values()].map((c) => c.x); g.run(10); return `${[...g.server.mobs.mobs.values()].filter((c, i) => Math.abs(c.x - was[i]) > 0.5).length} of 40`; }); }
  { const g = rig(5); for (let i = 0; i < 100; i++) { const x = -40 + (i % 10) * 4, z = -40 + Math.floor(i / 10) * 4; g.set(x, Y, z, 'repeating_command_block'); const c = g.server.blockEntities.commandAt(x, Y, z)!; c.command = `execute if block ~ ~1 ~ air run setblock ~ ~2 ~ stone`; c.auto = true; g.server.commandBlocks.woken(x, Y, z); } measure('100 repeating command blocks, every tick', g, 400, () => { for (let i = 0; i < 100; i++) g.set(-40 + (i % 10) * 4, Y + 2, -40 + Math.floor(i / 10) * 4, 0); g.run(2); let n = 0; for (let i = 0; i < 100; i++) if (g.name(-40 + (i % 10) * 4, Y + 2, -40 + Math.floor(i / 10) * 4) === 'stone') n++; return `${n} of 100`; }); }
  {
    const g = rig(5);
    for (let i = 0; i < 40; i++) clock(g, -60 + (i % 20) * 6, -60 + Math.floor(i / 20) * 5);
    for (let i = 0; i < 20; i++) { const x = -60 + (i % 10) * 11, z = -40 + Math.floor(i / 10) * 5; clock(g, x, z, 3, false); g.set(x + 3, Y, z, rsBlock({ kind: 'piston', sticky: true, facing: 'east', extended: false })); g.set(x + 4, Y, z, 'stone'); }
    for (let x = -40; x < 40; x++) for (const z of [0, 3, 6, 9]) { g.set(x, Y, z, rsBlock({ kind: 'hopper', facing: 'east', enabled: true })); if (x % 8 === 0) g.server.blockEntities.chestAt(x, Y, z)!.items[0] = { item: 'blockbound:cobblestone', count: 64 }; }
    for (let i = 0; i < 10; i++) { const z = 20 + i * 2; for (let x = -40; x <= 40; x++) { const gold = x % 8 === 0; if (gold) g.set(x, Y - 1, z, 'redstone_block'); g.set(x, Y, z, rsBlock({ kind: 'rail', rail: gold ? 'powered_rail' : 'rail', shape: 'east_west', powered: false })); } g.set(-41, Y, z, 'stone'); g.set(41, Y, z, 'stone'); const m = g.server.addCart('minecart', -38.5, Y + 0.0625, z + 0.5); m.vx = 0.4; }
    measure('a busy server: 40 clocks, 20 pistons, 320 hoppers and 10 carts at once', g);
  }
});
