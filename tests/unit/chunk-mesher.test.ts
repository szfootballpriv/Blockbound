import { MIN_Y, SECTION_ZERO } from '../../src/world/constants';
import { describe, expect, it } from 'vitest';
import { Chunk } from '../../src/world/Chunk';
import { World } from '../../src/world/World';
import * as B from '../../src/world/blocks';
import { PAD, PAD_VOLUME, decodePos, meshSection, padIndex } from '../../src/engine/mesher';
import { flatWorld } from './helpers';
import { TILE_NAMES, TILE_SIZE, FACE_TILES, LAYER_ANIM } from '../../src/engine/tiles';
import { buildTileArray, paintTiles } from '../../src/engine/TexturePainter';

function emptyWorld(): World {
  const w = new World();
  for (let cz = -1; cz <= 1; cz++) for (let cx = -1; cx <= 1; cx++) w.addChunk(new Chunk(cx, cz));
  return w;
}
const mesh = (w: World, cx: number, sy: number, cz: number, fancyLeaves = true) =>
  meshSection({ ...w.extractPadded(cx, sy, cz), sectionY: sy, fancyLeaves, smoothLighting: true });
const quads = (m: ReturnType<typeof mesh>) => (m.opaque ? m.opaque.vertexCount / 4 : 0);

describe('chunk storage', () => {
  it('stores blocks, frees empty sections and tracks the heightmap', () => {
    const c = new Chunk(0, 0);
    expect(c.sections[4 + SECTION_ZERO]).toBeNull();
    c.set(3, 70, 5, B.STONE);
    expect(c.get(3, 70, 5)).toBe(B.STONE);
    expect(c.getHeight(3, 5)).toBe(71);
    c.set(3, 72, 5, B.GLASS); // not opaque: heightmap unchanged
    expect(c.getHeight(3, 5)).toBe(71);
    c.set(3, 70, 5, B.AIR);
    expect(c.getHeight(3, 5)).toBe(MIN_Y);
    c.set(3, 72, 5, B.AIR);
    expect(c.sections[4 + SECTION_ZERO]).toBeNull();
    c.set(3, MIN_Y, 5, B.BEDROCK);
    expect(c.get(3, -64, 5)).toBe(B.BEDROCK);
    expect(c.sections[0]![5 << 4 | 3]).toBe(B.BEDROCK);
    expect(c.getHeight(3, 5)).toBe(MIN_Y + 1);
    expect(c.get(0, MIN_Y - 1, 0)).toBe(B.AIR);
    expect(c.get(0, 256, 0)).toBe(B.AIR);
  });

  it('world get/set works across negative chunk coordinates and emits events', () => {
    const w = emptyWorld();
    const events: number[][] = [];
    w.onBlockChanged((e) => events.push([e.x, e.y, e.z, e.prev, e.id]));
    expect(w.setBlock(-1, 10, -17, B.DIRT)).toBe(false); // chunk -2 not loaded
    expect(w.setBlock(-1, 10, -16, B.DIRT)).toBe(true);
    expect(w.getBlock(-1, 10, -16)).toBe(B.DIRT);
    expect(w.getChunk(-1, -1)!.get(15, 10, 0)).toBe(B.DIRT);
    expect(events).toEqual([[-1, 10, -16, B.AIR, B.DIRT]]);
    expect(w.getChunk(-1, -1)!.dirty).toBe(true);
  });
});

describe('mesher', () => {
  it('renders a lone cube with 6 faces and two touching cubes with 10', () => {
    const w = emptyWorld();
    w.setBlock(4, 20, 4, B.STONE);
    expect(quads(mesh(w, 0, 1, 0))).toBe(6);
    w.setBlock(5, 20, 4, B.STONE);
    expect(quads(mesh(w, 0, 1, 0))).toBe(10);
  });

  it('culls faces against neighbours in adjacent chunks', () => {
    const w = emptyWorld();
    w.setBlock(15, 20, 4, B.STONE);
    w.setBlock(16, 20, 4, B.STONE);
    expect(quads(mesh(w, 0, 1, 0))).toBe(5);
    expect(quads(mesh(w, 1, 1, 0))).toBe(5);
  });

  it('culls glass against glass, and leaves only in fast mode', () => {
    const w = emptyWorld();
    w.setBlock(2, 20, 2, B.GLASS); w.setBlock(3, 20, 2, B.GLASS);
    expect(quads(mesh(w, 0, 1, 0))).toBe(10);
    const w2 = emptyWorld();
    w2.setBlock(2, 20, 2, B.OAK_LEAVES); w2.setBlock(3, 20, 2, B.OAK_LEAVES);
    expect(quads(mesh(w2, 0, 1, 0, true))).toBe(12);
    expect(quads(mesh(w2, 0, 1, 0, false))).toBe(10);
  });

  it('produces no geometry for fully buried blocks', () => {
    const w = flatWorld(1);
    // Section 1 (y 16-31) is solid stone surrounded by stone: nothing visible.
    expect(mesh(w, 0, 1, 0).opaque).toBeNull();
    // Surface section has exactly 256 top faces.
    expect(quads(mesh(w, 0, 3, 0))).toBe(256);
  });

  it('puts water in a separate translucent mesh with a lowered surface', () => {
    const w = emptyWorld();
    w.setBlock(4, 20, 4, B.WATER);
    const m = mesh(w, 0, 1, 0);
    expect(m.opaque).toBeNull();
    expect(m.water!.vertexCount).toBe(24);
    // A lone source averages its corners with the surrounding air (vanilla), so it sits below 14/16.
    const maxY = Math.max(...Array.from(m.water!.position, decodePos).filter((_, i) => i % 3 === 1));
    expect(maxY).toBeLessThan(4 * 16 + 14);
    expect(maxY).toBeGreaterThan(4 * 16 + 8);
  });

  it('gives a pool of water sources a flat surface at 14/16 and culls shared faces', () => {
    const w = emptyWorld();
    for (let z = 2; z < 7; z++) for (let x = 2; x < 7; x++) { w.setBlock(x, 19, z, B.STONE); w.setBlock(x, 20, z, B.WATER); }
    const m = mesh(w, 0, 1, 0);
    const ys = Array.from(m.water!.position, decodePos).filter((_, i) => i % 3 === 1);
    // The centre block's top corners all sit at 14/16.
    expect(ys.filter((y) => y === 4 * 16 + 14).length).toBeGreaterThan(4);
    // 25 top faces + 20 outer side faces; no faces between water blocks.
    expect(m.water!.vertexCount / 4).toBe(25 + 20);
  });

  it('lowers flowing water by level and tints water with the biome colour', () => {
    const w = emptyWorld();
    for (let x = 0; x < 8; x++) w.setBlock(x, 19, 0, B.STONE);
    w.setBlock(0, 20, 0, B.WATER);
    for (let l = 1; l < 8; l++) w.setBlock(l, 20, 0, B.WATER_LEVELS[l]);
    const m = mesh(w, 0, 1, 0);
    const pos = Array.from(m.water!.position, decodePos);
    const topAt = (x: number) => {
      let max = 0;
      for (let i = 0; i < pos.length; i += 3) if (pos[i] === x * 16 + 8 || (pos[i] > x * 16 && pos[i] < x * 16 + 16)) max = Math.max(max, pos[i + 1]);
      for (let i = 0; i < pos.length; i += 3) if (pos[i] >= x * 16 && pos[i] <= x * 16 + 16) max = Math.max(max, pos[i + 1] - 0);
      return max;
    };
    expect(topAt(6)).toBeLessThan(topAt(1));
    // Water vertices carry the biome water colour and the wave flag.
    expect(m.water!.tint[3]).toBe(255);
    expect(m.water!.tint[2]).toBeGreaterThan(m.water!.tint[0]);
  });

  it('renders plants as two double-sided crossed quads', () => {
    const w = emptyWorld();
    w.setBlock(4, 20, 4, B.DANDELION);
    expect(quads(mesh(w, 0, 1, 0))).toBe(4);
  });

  it('applies ambient occlusion in corners', () => {
    const w = flatWorld(1);
    w.setBlock(4, 64, 4, B.STONE); // block on the surface darkens the ground next to it
    const m = mesh(w, 0, 4, 0).opaque!;
    const shades = new Set<number>();
    for (let v = 0; v < m.vertexCount; v++) shades.add(m.light[v * 4]);
    expect(shades.size).toBeGreaterThan(2);
  });

  it('gives covered spaces less sky light than open ones', () => {
    const w = flatWorld(1);
    // Roof over a 5x5 area at y=67: the ground under it is darker in the middle.
    for (let x = 0; x < 9; x++) for (let z = 0; z < 9; z++) w.setBlock(x, 67, z, B.STONE);
    const m = mesh(w, 0, 3, 0).opaque!;
    let minSky = 255, maxSky = 0;
    for (let v = 0; v < m.vertexCount; v++) { minSky = Math.min(minSky, m.light[v * 4 + 1]); maxSky = Math.max(maxSky, m.light[v * 4 + 1]); }
    expect(maxSky).toBe(255);
    expect(minSky).toBeLessThan(200);
  });
});

describe('textures', () => {
  it('paints every registered tile and every block face has a tile', () => {
    const t = paintTiles();
    expect(t.size).toBe(TILE_NAMES.length);
    for (const b of B.BLOCKS) {
      if (b.renderType === 'none') continue;
      for (let f = 0; f < 6; f++) expect(FACE_TILES[b.id * 6 + f]).toBeLessThan(TILE_NAMES.length);
    }
  });
});

describe('faces without holes', () => {
  it('no whole block has a hole in its picture, so those may be drawn without looking for one', () => {
    const tiles = buildTileArray(), size = TILE_SIZE * TILE_SIZE * 4, holes: string[] = [];
    for (const b of B.BLOCKS) if (B.IS_OPAQUE[b.id] && b.renderType !== 'none') for (let f = 0; f < 6; f++) {
      const t = FACE_TILES[b.id * 6 + f], frames = (LAYER_ANIM[t] & 63) || 1;
      for (let i = t * size + 3; i < (t + frames) * size; i += 4) if (tiles[i] < 77) { holes.push(b.name); break; }
    }
    expect(holes).toEqual([]);
  });

  it('come first in the mesh, with nothing lost', () => {
    const blocks = new Uint16Array(PAD_VOLUME), light = new Uint8Array(PAD_VOLUME).fill(0xf0), id = (n: string) => B.BLOCKS.find((b) => b.name === `blockbound:${n}`)!.id;
    blocks[padIndex(2, 2, 2)] = id('poppy'); blocks[padIndex(4, 2, 2)] = id('stone'); blocks[padIndex(6, 2, 2)] = id('oak_leaves'); blocks[padIndex(8, 2, 2)] = id('stone');
    const m = meshSection({ blocks, light, biomes: new Uint8Array(PAD * PAD), sectionY: 4, fancyLeaves: true, smoothLighting: true }).opaque!;
    expect(m.solid).toBe(2 * 6 * 6);
    expect(m.index.length).toBeGreaterThan(m.solid + 36);
    const stone = new Set([4, 8]);
    for (let i = 0; i < m.index.length; i++) {
      const x = decodePos(m.position[m.index[i] * 3]) / 16;
      expect([...stone].some((s) => x >= s && x <= s + 1), `index ${i}`).toBe(i < m.solid);
    }
  });

  it('fast leaves are drawn without holes, as part of what hides things; fancy ones show the leaves behind', () => {
    const w = emptyWorld();
    for (const [x, y, z] of [[4, 20, 4], [5, 20, 4]]) w.setBlock(x, y, z, B.OAK_LEAVES);
    const fast = mesh(w, 0, 1, 0, false).opaque!, fancy = mesh(w, 0, 1, 0, true).opaque!;
    expect([fast.solid, fast.index.length]).toEqual([10 * 6, 10 * 6]);
    expect([fancy.solid, fancy.index.length]).toEqual([0, 12 * 6]);
  });
});
