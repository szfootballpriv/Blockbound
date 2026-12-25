import { describe, expect, it } from 'vitest';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import { createGenerator } from '../../src/world/gen/TerrainGenerator';
import { HAUNT_FIELD } from '../../src/world/gen/structures/haunts';
import { Haunts } from '../../src/server/mobs/haunts';
import { isCaptain } from '../../src/server/mobs/finalize';
import type { MobCategory } from '../../src/mobs/defs';
import * as B from '../../src/world/blocks';
import type { Mob } from '../../src/server/mobs/Mob';
import { field } from './fighters';

const land = createGenerator('blockbound:overworld', 77, 5) as OverworldGenerator;
const find = (name: string) => {
  const f = land.structures!.fields(name)!;
  for (let r = 0; r < 30; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (Math.max(Math.abs(x), Math.abs(z)) === r) { const p = f.find(x, z); if (p) return p; }
  throw new Error(`no ${name}`);
};
/** As the game asks: nobody comes while it is being found out. */
const ask = async (h: Haunts, c: MobCategory, x: number, y: number, z: number) => { if (h.at(c, x, y, z) !== null) await new Promise((r) => setTimeout(r)); return h.at(c, x, y, z); };

describe('who comes by itself where a structure stands', () => {
  it('pillagers, witches and guardians at home, nobody in the deep city or the trial chambers, and what always came anywhere else', async () => {
    const h = new Haunts(async (fx, fz) => land.haunts(fx, fz)), at = (name: string, c: MobCategory = 'monster') => { const p = find(name), q = p.parts.find((o) => !o.ground)!.box; return ask(h, c, q.x0, q.y0, q.z0); };
    expect(await at('pillager_outpost')).toEqual([['pillager', 1, 1]]);
    expect(await at('pillager_outpost', 'ambient')).toBeNull();
    expect(await at('witch_hut')).toEqual([['witch', 1, 1]]);
    expect(await at('ocean_monument')).toEqual([['guardian', 1, 2, 4]]);
    expect(await at('ocean_monument', 'water_creature')).toEqual([]);
    expect(await at('ancient_city')).toEqual([]);
    expect(await at('trial_chambers')).toEqual([]);
    const p = find('pillager_outpost');
    expect(await ask(h, 'monster', p.box.x0 - 1, p.box.y0, p.box.z0)).toBeNull();
    expect(await at('village')).toBeNull();
    // Far from anything known, and while it is not known yet: nobody.
    let answer: (v: never[]) => void = () => undefined;
    const slow = new Haunts(() => new Promise((r) => { answer = r; }));
    expect(slow.at('monster', 5 * HAUNT_FIELD, 64, 0)).toEqual([]);
    answer([]);
    await new Promise((r) => setTimeout(r));
    expect(slow.at('monster', 5 * HAUNT_FIELD, 64, 0)).toBeNull();
  });

  it('whoever comes into one is told so once, and once more on leaving; a village is no such place', () => {
    const f = field(), places: Record<string, { name: string; boxes: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }[] }[]> = { '0,0': [{ name: 'stronghold', boxes: [{ x0: 10, y0: 60, z0: 0, x1: 14, y1: 70, z1: 8 }] }] };
    f.server.mobs.haunts = new Haunts(async (fx, fz) => places[`${fx},${fz}`] ?? []);
    const told = () => (f.a.msgs as { t: string; name?: string | null }[]).filter((m) => m.t === 'place').map((m) => m.name);
    f.server.mobs.haunts.where(1, 64, 1);
    return new Promise((r) => setTimeout(r)).then(() => {
      f.run(41);
      expect(told()).toEqual([null]);
      f.a.p.x = 14.9; f.run(41);
      expect(told()).toEqual([null, 'stronghold']);
      f.a.p.x = 15.1; f.run(41);
      expect(told()).toEqual([null, 'stronghold', null]);
      const h = land.haunts(...([find('mansion').heart[0], find('mansion').heart[2]].map((v) => Math.floor(v / HAUNT_FIELD)) as [number, number]));
      expect(h.map((p) => p.name)).toContain('mansion');
      expect(h.map((p) => p.name)).not.toContain('village');
    });
  });

  it('a pillager comes by day on open ground, only not by a lamp; a guardian only in water', () => {
    const f = field(), s = f.server.mobs.spawner;
    f.server.sim.time.day = 6000;
    expect(s.canSpawnAt('pillager', 5, 64, 5)).toBe(true);
    expect(s.canSpawnAt('zombie', 5, 64, 5)).toBe(false);
    f.world.setBlock(6, 64, 5, B.TORCH);
    f.run(5);
    expect(s.canSpawnAt('pillager', 5, 64, 5)).toBe(false);
    expect(s.canSpawnAt('guardian', 5, 64, 9)).toBe(false);
  });

  it('a captain has the banner on its head, loses it with a bottle of ill omen, and is never set down with the building', () => {
    const f = field(), m = f.server.mobs;
    for (let i = 0; i < 120; i++) { const o = m.spawnFinalized('pillager', 3.5, 64, 3.5, 0, 'structure'); expect(isCaptain(o)).toBe(false); m.remove(o); }
    let c: Mob | null = null, n = 0;
    while (!c && n++ < 400) { const o = m.spawnFinalized('pillager', 3.5, 64, 3.5, 0, 'natural'); if (isCaptain(o)) c = o; else m.remove(o); }
    expect(c).not.toBeNull();
    f.server.setGameMode(f.a.p, 'creative'); f.server.setGameMode(f.b.p, 'creative');
    m.hurt(c!, 100, { cause: 'player', player: { id: 'a', x: 2.5, z: 3.5 } });
    f.run(30);
    const lies = [...f.server.entities.items.values()].map((e) => e.stack);
    expect(lies.find((st) => st.item === 'blockbound:ominous_bottle')?.data ?? 0).toBeLessThan(5);
    expect(lies.map((st) => st.item)).toContain('blockbound:ominous_bottle');
    expect(lies.find((st) => st.item === 'blockbound:gray_banner')).toMatchObject({ name: 'Ominous Banner', count: 1 });
  });
});
