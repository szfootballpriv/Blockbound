import { describe, expect, it, vi } from 'vitest';
import { find, land, visit } from './places';
import * as B from '../../src/world/blocks';
import { Page } from '../../src/world/gen/structures/page';
import { TickScheduler } from '../../src/world/ticks';

/** The water of structures: what can flow does so, and all the rest is left in peace. */
describe('water in structures', () => {
  it('an ocean monument is not looked at block by block when it is loaded', () => {
    const { box } = find('ocean_monument');
    let all = 0, wet = 0;
    for (let cz = box.z0 >> 4; cz <= box.z1 >> 4; cz++) for (let cx = box.x0 >> 4; cx <= box.x1 >> 4; cx++) {
      const g = land.generate(cx, cz);
      all += g.fluidTicks!.length;
      for (const s of g.sections) if (s) for (const id of s) if (B.FLUID_KIND[id]) wet++;
    }
    expect(wet).toBeGreaterThan(20000);
    expect(all).toBeLessThan(500);
  });
  for (const name of ['ocean_monument', 'shipwreck', 'ocean_ruin', 'village', 'igloo', 'trial_chambers', 'ancient_city', 'mansion', 'old_vault']) it(`what could flow in it does (${name})`, () => {
    // The same, once as it is and once with each and every block of its water looked at: in the end nothing is any different.
    const ends = [false, true].map((every) => {
      const spy = every ? vi.spyOn(Page.prototype, 'done').mockImplementation(function (this: Page) { const { wet } = this as unknown as { wet: Map<number, boolean> }; this.chunk.fluidTicks.push(...wet.keys()); }) : null;
      const v = visit(find(name));
      spy?.mockRestore();
      v.run(200);
      return new Map(v.all((id) => B.FLUID_KIND[id] > 0).map(([x, y, z]) => [`${x},${y},${z}`, v.world.getBlock(x, y, z)]));
    });
    const other = [...new Set([...ends[0].keys(), ...ends[1].keys()])].filter((k) => ends[0].get(k) !== ends[1].get(k)).map((k) => `${k}: ${ends.map((e) => B.BLOCKS[e.get(k) ?? 0].name)}`);
    expect(other).toEqual([]);
  }, 60000);
  it('more than can be done in one tick is done in the next ones', () => {
    const t = new TickScheduler(), n = 200_000;
    for (let i = 0; i < n; i++) t.schedule(i & 1023, 0, i >> 10, 1);
    for (let i = 0; i < 1000; i++) t.schedule(i, 5, 0, 2);
    const seen = new Set<string>();
    for (let k = 0; k < 60 && t.size; k++) { const a = t.advance(); expect(a.length).toBeLessThanOrEqual(4096 * 3); for (let i = 0; i < a.length; i += 3) seen.add(`${a[i]},${a[i + 1]},${a[i + 2]}`); }
    expect([t.size, seen.size]).toEqual([0, n + 1000]);
  });
});
