import { describe, expect, it } from 'vitest';
import { createGenerator, CURRENT_GENERATOR, OverworldGenerator } from '../../src/world/gen/TerrainGenerator';
import { FLAT_PRESETS, OWN_LAYERS, flatTop, landNumber, readLayers, variantOf, writeLayers, type WorldKind } from '../../src/world/gen/variants';
import { JavaLand } from '../../src/world/gen/java/land';
import { FACTOR, JAGGEDNESS, OFFSET, follow, turned } from '../../src/world/gen/java/curves';
import { isFlat, sectionIndex, SECTION_ZERO, seaLevelOf } from '../../src/world/constants';
import * as B from '../../src/world/blocks';
import * as BIO from '../../src/world/biomes';
import type { GeneratedChunk } from '../../src/world/gen/ChunkGenerator';
import { GameServer } from '../../src/server/GameServer';
import { debugBlock } from '../../src/world/gen/DebugGenerator';
import { flatWorld } from './helpers';

const OVER = 'blockbound:overworld';
const make = (kind: WorldKind, which = 0, bare = false, text?: string, seed = 1234) => createGenerator(OVER, seed, landNumber(CURRENT_GENERATOR, kind, which, bare), text);
const at = (c: GeneratedChunk, x: number, y: number, z: number) => c.sections[(y >> 4) + SECTION_ZERO]?.[sectionIndex(x, y & 15, z)] ?? B.AIR;
const column = (c: GeneratedChunk, x: number, z: number, lo: number, hi: number) => { const out: string[] = []; for (let y = lo; y <= hi; y++) out.push(B.BLOCKS[at(c, x, y, z)].name.slice(11)); return out; };

describe('kinds of worlds', () => {
  it('one number says which, and the numbers from before mean what they did', () => {
    for (const kind of ['default', 'flat', 'large', 'amplified', 'single', 'debug'] as const) expect(variantOf(landNumber(7, kind, 42, true))).toEqual({ version: 7, kind, which: 42, bare: true });
    expect([7, 107, 4, 1, undefined].map((n) => variantOf(n).kind)).toEqual(['default', 'flat', 'default', 'default', 'default']);
    expect([7, 107, landNumber(7, 'single', 3), landNumber(7, 'flat', 4)].map(isFlat)).toEqual([false, true, false, true]);
    expect(seaLevelOf(landNumber(7, 'amplified'))).toBe(62);
  });

  it('superflat presets have the layers of Java, and one may write layers of one\'s own', () => {
    const tops = FLAT_PRESETS.map(flatTop);
    expect(tops).toEqual([-61, 172, 15, -1, -1, -59, -1, 55, -65]);
    for (const [i, f] of FLAT_PRESETS.entries()) {
      const c = make('flat', i + 1, true).generate(20, 20);
      let y = -64;
      if (f.features) { expect([i, at(c, 3, -64, 3)]).toEqual([i, f.layers.length ? B.BEDROCK : B.AIR]); continue; }
      for (const [id, n] of f.layers) { expect([f.name, at(c, 5, y, 9), at(c, 5, y + n - 1, 9)]).toEqual([f.name, id, id]); y += n; }
      expect(at(c, 5, y, 9)).toBe(B.AIR);
      expect(new Set(c.biomes)).toEqual(new Set([f.biome]));
    }
    const own = 'minecraft:bedrock,3*stone,2*minecraft:honey_block;minecraft:desert', plan = readLayers(own)!;
    expect(writeLayers(plan)).toBe('minecraft:bedrock,3*minecraft:stone,2*minecraft:honey_block;minecraft:desert');
    expect(column(make('flat', OWN_LAYERS, true, own).generate(-3, 8), 1, 1, -64, -58)).toEqual(['bedrock', 'stone', 'stone', 'stone', 'honey_block', 'honey_block', 'air']);
    for (const bad of ['', 'nonsense_block', '0*stone', '400*stone', 'stone,,dirt', undefined]) expect(readLayers(bad)).toBeNull();
  });

  it('the Void has a platform to stand on and nothing else; worlds with features have ores, trees and grass', () => {
    const v = make('flat', 9), here = v.generate(0, 0), away = v.generate(5, 5);
    expect([at(here, 8, -61, 8), at(here, 0, -61, 0), at(here, 8, -60, 8)]).toEqual([B.COBBLESTONE, B.STONE, B.AIR]);
    expect(away.sections.every((s) => !s)).toBe(true);
    expect(v.findSpawnColumn()).toEqual({ x: 8, z: 8 });
    const count = (g: ReturnType<typeof make>, is: (name: string) => boolean) => { let n = 0; for (let cx = 30; cx < 34; cx++) for (let cz = 30; cz < 34; cz++) for (const s of g.generate(cx, cz).sections) if (s) for (const id of s) if (id && is(B.BLOCKS[id].name)) n++; return n; };
    const over = make('flat', 4);
    expect(count(over, (n) => /_ore$/.test(n))).toBeGreaterThan(40);
    expect(count(over, (n) => /short_grass$/.test(n))).toBeGreaterThan(20);
    expect(count(make('flat', 2), (n) => /coal_ore$/.test(n))).toBeGreaterThan(100);
  });

  it('structures stand in superflat worlds as the preset says, and nowhere when they are switched off', () => {
    const names = (which: number, r = 24) => { const g = make('flat', which) as OverworldGenerator, out = new Set<string>(); for (let cx = -r * 2; cx < r * 2; cx += 1) for (let cz = -r * 2; cz < r * 2; cz += 1) for (const p of g.structures!.near(cx, cz)) out.add(p.kind.name); return out; };
    expect([...names(1)]).toEqual(['village']);
    expect(names(3).has('ocean_monument') || names(3).has('shipwreck')).toBe(true);
    for (const kind of ['default', 'large', 'amplified'] as const) expect((make(kind, 0, true) as OverworldGenerator).structures).toBeNull();
    expect((make('flat', 1, true) as OverworldGenerator).structures).toBeNull();
    expect((createGenerator('blockbound:the_end', 1, landNumber(7, 'default', 0, true)) as unknown as { structures: { kinds: unknown[] } }).structures.kinds).toHaveLength(0);
  }, 60_000);

  it('amplified land is turned as Java turns its curves, and is far higher', () => {
    const a = new JavaLand(5, 4000, { amplified: true }), b = new JavaLand(5, 4000);
    const tops = (l: JavaLand) => { let hi = -99, sum = 0; for (let i = 0; i < 1600; i++) { const y = l.top((i % 40) * 64 - 1280, Math.floor(i / 40) * 64 - 1280); hi = Math.max(hi, y); sum += y; } return { hi, mean: sum / 1600 }; };
    const A = tops(a), N = tops(b);
    expect(A.hi).toBeGreaterThan(200);
    expect(A.hi).toBeLessThan(320);
    expect(A.mean).toBeGreaterThan(N.mean + 8);
    const by = [0.4, -0.3, 0.5, 0.2];
    expect(follow(turned(3, (v) => v * 2), by)).toBe(6);
    expect(follow(turned(JAGGEDNESS, (v) => v * 2), by)).not.toBe(follow(JAGGEDNESS, by) + 1);
    expect([OFFSET, FACTOR].every((c) => Number.isFinite(follow(c, by)))).toBe(true);
    const g = make('amplified');
    expect(g.generate(3, 3).sections).toHaveLength(24);
  });

  it('large biomes are four times as wide, and a single biome is all there is', () => {
    const borders = (l: JavaLand) => { let n = 0, was = -1; for (let i = 0; i < 4000; i++) { const b = l.spot(i, 77).biome; if (b !== was) n++; was = b; } return n; };
    const big = borders(new JavaLand(9, 9000, { large: true })), usual = borders(new JavaLand(9, 9000));
    expect(big).toBeLessThan(usual * 0.8); // (rivers are as they were)
    const g = make('single', BIO.CHERRY_GROVE) as OverworldGenerator;
    for (const [x, z] of [[0, 0], [900, -3000], [-7000, 420]]) expect(g.climateAt(x, z).biome).toBe(BIO.CHERRY_GROVE);
    expect(new Set(g.generate(7, 7).biomes)).toEqual(new Set([BIO.CHERRY_GROVE]));
    expect(g.land!.layers(g.land!.spot(40, 40))).toBeNull();
  });

  it('the debug world shows every state of every block once', () => {
    const seen = new Set<number>(), side = Math.ceil(Math.sqrt(B.BLOCK_COUNT - 1));
    for (let x = 0; x < side * 2 + 4; x++) for (let z = 0; z < side * 2 + 4; z++) { const id = debugBlock(x, z); if (id) { expect(seen.has(id)).toBe(false); seen.add(id); } }
    expect(seen.size).toBe(B.BLOCK_COUNT - 1);
    const c = make('debug').generate(0, 0);
    expect([at(c, 1, 70, 1), at(c, 0, 70, 0), at(c, 4, 60, 4)]).toEqual([debugBlock(1, 1), B.AIR, B.BARRIER]);
  });

  it('a bonus chest stands near the beginning with tools and food, and torches about it', () => {
    const w = flatWorld(3, 64), s = new GameServer(w);
    s.spawn = { x: 0.5, y: 64, z: 0.5 };
    expect(s.placeBonusChest(77)).toBe(true);
    let chest = null as { x: number; y: number; z: number } | null, torches = 0;
    for (let x = -1; x <= 17; x++) for (let z = -1; z <= 17; z++) { const n = B.BLOCKS[w.getBlock(x, 64, z)].name; if (/:chest/.test(n)) chest = { x, y: 64, z }; if (/:torch$/.test(n)) torches++; }
    expect(chest).not.toBeNull();
    expect(torches).toBe(4);
    const items = s.blockEntities.chestAt(chest!.x, chest!.y, chest!.z)!.items.filter((i) => i).map((i) => i!.item);
    expect(items.some((i) => /_axe$/.test(i)) && items.some((i) => /_pickaxe$/.test(i))).toBe(true);
  });
});
