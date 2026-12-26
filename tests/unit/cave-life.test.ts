import { describe, expect, it } from 'vitest';
import { GameServer } from '../../src/server/GameServer';
import { BIOME_MONSTERS, monstersOf, waterLife } from '../../src/server/mobs/spawner';
import { BIOME_ANIMALS } from '../../src/server/mobs/manager';
import { DEEP_DARK, ICE_CAVES, LUSH_CAVES, SULFUR_CAVES, biomeById, BIOMES } from '../../src/world/biomes';
import * as B from '../../src/world/blocks';
import { Chunk } from '../../src/world/Chunk';
import { World } from '../../src/world/World';
import { JavaLand } from '../../src/world/gen/java/land';
import { MIN_Y } from '../../src/world/constants';
import { MOBS, type MobType } from '../../src/mobs/defs';
import { flatWorld } from './helpers';

const SEED = 2026, land = new JavaLand(SEED, 6000);
/** A chunk whose middle lies in a biome of the caves: its place, and how high. */
function find(biome: number): [cx: number, cz: number, y: number] {
  for (let r = 0; r < 400; r++) for (let i = -r; i <= r; i++) for (const [cx, cz] of [[i, -r], [i, r], [-r, i], [r, i]]) {
    const u = land.layers(land.near(cx * 16 + 8, cz * 16 + 8));
    if (!u) continue;
    for (let k = 4; k < 20; k++) if ([-2, -1, 0, 1, 2].every((d) => u[k + d] === biome) && [[0, 0], [15, 0], [0, 15], [15, 15]].every(([x, z]) => land.below(cx * 16 + x, MIN_Y + k * 4, cz * 16 + z) === biome)) return [cx, cz, MIN_Y + k * 4];
  }
  throw new Error('none near');
}
/** A dark hall in the rock there (its floor of `floor`, `water` deep), and who comes up in it. */
function hall(biome: number, floor: number, water = 0, n = 4000, category: 'monster' | 'axolotls' | 'water_ambient' | 'ambient' = 'monster') {
  const [cx, cz, y] = find(biome), w = new World();
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const c = new Chunk(cx + dx, cz + dz);
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) for (let h = MIN_Y; h < 40; h++) if (h < y || h > y + 5) c.set(x, h, z, h === y - 1 || h === y - 2 ? floor : B.STONE); else if (h < y + water) c.set(x, h, z, B.WATER);
    c.relight(); w.addChunk(c);
  }
  const server = new GameServer(w, { seed: SEED, land: 6 }), seen = new Map<MobType, number>();
  const s = (server.mobs as unknown as { spawner: { host: { spawn(t: MobType, ...a: number[]): unknown }; spawnInChunk(c: string, x: number, z: number, p: unknown[]): number } }).spawner, made = s.host.spawn.bind(s.host);
  s.host.spawn = (t, ...a) => { seen.set(t, (seen.get(t) ?? 0) + 1); const m = made(t, ...a) as { removed?: boolean }; server.mobs.remove(m as never); return m; };
  for (let i = 0; i < n; i++) s.spawnInChunk(category, cx, cz, [{ x: cx * 16 + 60, y, z: cz * 16 + 60 }]);
  return { server, seen, at: [cx * 16 + 8, y, cz * 16 + 8] as const };
}

describe('who lives in the caves', () => {
  it('sulfur cubes and their neighbours in sulfur caves', () => {
    const { seen, server, at } = hall(SULFUR_CAVES, B.SULFUR);
    expect(biomeById(server.biomeAt(...at)).name).toBe('blockbound:sulfur_caves');
    expect(seen.get('sulfur_cube') ?? 0).toBeGreaterThan(20);
    expect([...seen.keys()].filter((t) => !BIOME_MONSTERS.sulfur_caves.some((e) => e[0] === t))).toEqual([]);
    expect(seen.has('cave_spider')).toBe(true); expect(seen.has('spider')).toBe(false);
  }, 30_000);
  it('frostbites and strays in ice caves', () => {
    const { seen } = hall(ICE_CAVES, B.PACKED_ICE, 0, 14000);
    expect(seen.get('frostbite') ?? 0).toBeGreaterThan(10); expect(seen.get('stray') ?? 0).toBeGreaterThan(0);
  }, 30_000);
  it('nobody in the deep dark, not even bats', () => {
    expect(hall(DEEP_DARK, B.STONE, 0, 1500).seen.size).toBe(0);
    expect(hall(DEEP_DARK, B.STONE, 0, 1500, 'ambient').seen.size).toBe(0);
    expect(hall(LUSH_CAVES, B.STONE, 0, 1500, 'ambient').seen.get('bat') ?? 0).toBeGreaterThan(5);
  }, 30_000);
  it('axolotls over clay and tropical fish in the pools of lush caves', () => {
    expect(hall(LUSH_CAVES, B.CLAY, 3, 1500, 'axolotls').seen.get('axolotl') ?? 0).toBeGreaterThan(10);
    expect(hall(LUSH_CAVES, B.STONE, 3, 1500, 'axolotls').seen.size).toBe(0);
    expect(hall(LUSH_CAVES, B.CLAY, 3, 1500, 'water_ambient').seen.get('tropical_fish') ?? 0).toBeGreaterThan(10);
  }, 30_000);
  it('older worlds have no biomes of the caves', () => {
    const [cx, cz, y] = find(SULFUR_CAVES), s = new GameServer(flatWorld(0), { seed: SEED, land: 5 });
    expect(s.below(cx * 16 + 8, y, cz * 16 + 8)).toBe(0);
  });
});

describe('the lists of creatures', () => {
  it('every land has its own, and all in them are in the game', () => {
    const lands = BIOMES.map((b) => b.name.slice(11));
    for (const n of Object.keys(BIOME_ANIMALS)) expect(lands, n).toContain(n);
    for (const l of [...Object.values(BIOME_ANIMALS), ...Object.values(BIOME_MONSTERS)]) for (const [t] of l) expect(MOBS[t], t).toBeDefined();
    const none = BIOMES.filter((b) => b.category !== 'cave' && !/ocean|river|^blockbound:(the_end|end_|small_end|stony|snowy_beach)/.test(b.name) && !BIOME_ANIMALS[b.name.slice(11)]).map((b) => b.name);
    expect(none).toEqual(['blockbound:pale_garden', 'blockbound:the_void']); // (as in vanilla)
  });
  it('as in Java', () => {
    expect(monstersOf('mushroom_fields')).toEqual([]);
    expect(monstersOf('ice_spikes').find((e) => e[0] === 'frostbite')?.[1]).toBe(25);
    expect(monstersOf('mangrove_swamp').some((e) => e[0] === 'bogged')).toBe(true);
    expect(waterLife('underground_water', 'deep_dark')).toBeNull();
    expect(BIOME_ANIMALS.mushroom_fields).toEqual([['mooshroom', 8, 4, 8]]);
  });
});
