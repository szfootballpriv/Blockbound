import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { MOBS, MOB_TYPES, type MobType } from '../../src/mobs/defs';
import { BIOME_ANIMALS, animalsOf, atHome, wildPlace } from '../../src/server/mobs/homes';
import { waterLife } from '../../src/server/mobs/spawner';
import { Chunk } from '../../src/world/Chunk';
import { World } from '../../src/world/World';
import { BIOMES, biomeById } from '../../src/world/biomes';
import { CURRENT_GENERATOR } from '../../src/world/gen/TerrainGenerator';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import * as B from '../../src/world/blocks';
import { flatWorld } from './helpers';

/** Animals live in their real lands. */
const landsOf = (type: string) => Object.keys(BIOME_ANIMALS).filter((b) => BIOME_ANIMALS[b].some(([t]) => t === type)).sort();
const idOf = (name: string) => BIOMES.find((b) => b.name === `blockbound:${name}`)!.id;
const LANDS = BIOMES.map((b) => b.name.slice(11));
const like = (re: RegExp) => LANDS.filter((b) => re.test(b)).sort();

describe('each of the wildlife has the land its kind has in the real world', () => {
  const SAVANNAS = like(/savanna/);
  it.each([
    ['lion', SAVANNAS], ['cheetah', SAVANNAS], ['hyena', SAVANNAS], ['giraffe', SAVANNAS], ['rhino', SAVANNAS],
    ['elephant', [...SAVANNAS, 'sparse_jungle']], ['leopard', [...SAVANNAS, 'bamboo_jungle', 'jungle', 'sparse_jungle']],
    ['gorilla', ['bamboo_jungle', 'jungle', 'sparse_jungle']], ['jaguar', ['jungle', 'mangrove_swamp', 'sparse_jungle', 'swamp']],
    ['tiger', ['bamboo_jungle', 'jungle', 'mangrove_swamp', 'old_growth_pine_taiga', 'old_growth_spruce_taiga', 'snowy_taiga', 'sparse_jungle', 'taiga']],
    ['hippo', [...SAVANNAS, 'river', 'swamp']], ['crocodile', [...SAVANNAS, 'jungle', 'mangrove_swamp', 'river', 'sparse_jungle', 'swamp']],
    ['anaconda', ['jungle', 'mangrove_swamp', 'river', 'sparse_jungle', 'swamp']],
    ['bison', ['meadow', 'plains', 'snowy_plains', 'sunflower_plains']],
    ['snow_leopard', ['frozen_peaks', 'grove', 'jagged_peaks', 'snowy_slopes', 'stony_peaks']],
    ['elephant_seal', ['beach', 'deep_frozen_ocean', 'frozen_ocean', 'snowy_beach', 'stony_shore']],
    ['polar_bear', ['deep_frozen_ocean', 'frozen_ocean', 'ice_spikes', 'snowy_beach', 'snowy_plains']],
  ] as const)('%s', (type, lands) => { expect(landsOf(type)).toEqual([...lands].sort()); });
  it('bears in woods, meadows and cool hills, eagles in mountains, by the sea and in cold woods; neither in hot or flat land', () => {
    for (const b of ['forest', 'birch_forest', 'dark_forest', 'taiga', 'meadow', 'windswept_hills', 'river']) expect(landsOf('bear'), b).toContain(b);
    for (const b of ['jagged_peaks', 'stony_peaks', 'windswept_hills', 'stony_shore', 'taiga']) expect(landsOf('eagle'), b).toContain(b);
    for (const b of ['desert', 'jungle', 'savanna', 'plains', 'swamp']) expect(landsOf('bear'), b).not.toContain(b);
    for (const b of ['desert', 'jungle', 'plains', 'swamp']) expect(landsOf('eagle'), b).not.toContain(b);
  });
  it('whales, orcas and sharks in the sea, orcas not in warm water, blue whales only where it is deep', () => {
    const seas = (t: string) => LANDS.filter((b) => waterLife('water_creature', b)?.some(([x]) => x === t));
    for (const t of ['shark', 'orca', 'blue_whale']) { expect(seas(t).length, t).toBeGreaterThan(2); expect(seas(t).every((b) => b.includes('ocean')), t).toBe(true); }
    expect(seas('orca').some((b) => /warm/.test(b))).toBe(false);
    expect(seas('blue_whale').every((b) => b.startsWith('deep_'))).toBe(true);
  });
  it('none of them is without a land', () => {
    for (const t of MOB_TYPES) if (MOBS[t].wild) expect(landsOf(t).length + LANDS.filter((b) => waterLife('water_creature', b)?.some(([x]) => x === t)).length, t).toBeGreaterThan(0);
  });
  it('farm animals are in the badlands too, as in the newest Java', () => {
    for (const b of ['badlands', 'eroded_badlands', 'wooded_badlands']) for (const t of ['sheep', 'pig', 'chicken', 'cow', 'armadillo']) expect(landsOf(t), `${t} ${b}`).toContain(b);
  });
});

describe('by the country round it', () => {
  const round = (here: string, far: string) => (x: number, z: number) => (Math.hypot(x, z) < 20 ? here : far);
  const names = (here: string, far: string) => animalsOf(here, 0, 0, round(here, far))!.map(([t]) => t).sort();
  it('a river has hippos and crocodiles in the savanna, anacondas in the jungle as well, bears in cool woods, and none of them in the plains', () => {
    expect(names('river', 'savanna')).toEqual(['crocodile', 'hippo']);
    expect(names('river', 'jungle')).toEqual(['anaconda', 'crocodile', 'hippo']);
    expect(names('river', 'taiga')).toEqual(['bear']);
    expect(names('river', 'plains')).toEqual([]);
  });
  it('a beach has seals where it is cool, and turtles anywhere', () => {
    expect(names('beach', 'plains')).toEqual(['elephant_seal', 'turtle']);
    expect(names('beach', 'savanna')).toEqual(['turtle']);
  });
  it('a step beyond its own land none of them comes up; those of Java are left as Java has them', () => {
    const w = flatWorld(1, 64), at = (b: string) => () => b;
    expect([wildPlace('lion', w, 0, 64, 0, at('savanna')), wildPlace('lion', w, 0, 64, 0, at('plains')), wildPlace('lion', w, 0, 64, 0, at('river'))]).toEqual([true, false, false]);
    expect(wildPlace('cow', w, 0, 64, 0, at('desert'))).toBe(true);
    expect(wildPlace('lion', w, 0, 64, 0, () => null)).toBe(true);
  });
});

describe('in the world', () => {
  it('in new land every one of them stands in a land of its own', { timeout: 60_000 }, () => {
    const g = new OverworldGenerator(2026, CURRENT_GENERATOR), R = 4, seen = new Set<string>();
    // Where savanna, jungle, taiga and high snow each meet other lands.
    for (const [x, z] of [[-576, 528], [-1104, 1248], [240, 240], [-384, -384], [-2064, 960]]) {
      const w = new World(), cx = x >> 4, cz = z >> 4, all: Chunk[] = [];
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) { const r = g.generate(cx + dx, cz + dz), c = new Chunk(cx + dx, cz + dz, r.sections, r.biomes); w.addChunk(c); all.push(c); }
      const s = new GameServer(w, { seed: 2026, spawn: { x: x + 5000, y: 80, z }, difficulty: 'normal' });
      for (const c of all) s.mobs.chunkGenerated(c);
      const lands = new Set<string>();
      for (const c of all) lands.add(biomeById(c.getBiome(8, 8)).name);
      expect(lands.size).toBeGreaterThan(1);
      let n = 0;
      for (const m of s.mobs.mobs.values()) if (MOBS[m.type].wild) {
        const c = w.getChunk(Math.floor(m.x) >> 4, Math.floor(m.z) >> 4)!, b = biomeById(c.getBiome(Math.floor(m.x) & 15, Math.floor(m.z) & 15)).name.slice(11);
        expect(landsOf(m.type), `${m.type} in ${b}`).toContain(b);
        seen.add(m.type); n++;
      }
      expect(n).toBeGreaterThan(2);
    }
    expect(seen.size).toBeGreaterThan(7);
  });
  it('and does not stroll out of it', { timeout: 30_000 }, () => {
    const w = flatWorld(4, 64), savanna = idOf('savanna'), plains = idOf('plains');
    for (let cz = -4; cz <= 4; cz++) for (let cx = -4; cx <= 4; cx++) w.getChunk(cx, cz)!.biomes.fill(cx < 0 ? savanna : plains);
    const s = new GameServer(w, { seed: 5, spawn: { x: 40, y: 64, z: 40 } });
    s.mobs.spawning = false; s.setDayTime(6000);
    const p = createServerPlayer({ id: 'p', x: 30.5, y: 64, z: 0.5, gameMode: 'spectator', send: () => {} }); s.addPlayer(p);
    const all = (['giraffe', 'elephant', 'rhino'] as MobType[]).flatMap((t, i) => [0, 1].map((k) => { const m = s.mobs.spawn(t, -6.5 - i * 4, 64, k * 16 - 20.5 + i * 3, 0); m.huntWait = m.rivalWait = 1e6; return m; }));
    let out = 0, far = 0, n = 0; const from = all.map((m) => [m.x, m.z]);
    for (let t = 0; t < 5000; t++) { s.tick(); if (t % 20 === 0) for (const m of all) { n++; if (m.x > 2.5) out++; } }
    all.forEach((m, i) => { far = Math.max(far, Math.hypot(m.x - from[i][0], m.z - from[i][1])); });
    expect(atHome('giraffe', 'plains')).toBe(false);
    expect(far).toBeGreaterThan(6); // they do walk about
    expect(out / n).toBeLessThan(0.03);
  });
  it('one that is put somewhere else walks there as it likes', () => {
    const w = flatWorld(3, 64), s = new GameServer(w, { seed: 6, spawn: { x: 40, y: 64, z: 40 } });
    s.mobs.spawning = false; s.setDayTime(6000);
    s.addPlayer(createServerPlayer({ id: 'p', x: 20.5, y: 64, z: 0.5, gameMode: 'spectator', send: () => {} }));
    const m = s.mobs.spawn('giraffe', 0.5, 64, 0.5, 0);
    let far = 0;
    for (let t = 0; t < 3000; t++) { s.tick(); far = Math.max(far, Math.hypot(m.x, m.z)); }
    expect(far).toBeGreaterThan(4);
    expect(w.getBlock(0, 63, 0)).toBe(B.GRASS_BLOCK);
  });
});
