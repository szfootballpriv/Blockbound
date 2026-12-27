import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ChunkRenderer } from '../../src/engine/ChunkRenderer';
import type { WorkerPool } from '../../src/world/WorkerPool';
import { World } from '../../src/world/World';
import { Chunk } from '../../src/world/Chunk';
import * as B from '../../src/world/blocks';
import { computeVisibility, facesConnect, padIndex, PAD_VOLUME, FULL_VIS } from '../../src/engine/mesher';

function stoneWorld(radius: number, groundY: number): World {
  const w = new World();
  for (let cz = -radius; cz <= radius; cz++) for (let cx = -radius; cx <= radius; cx++) {
    const c = new Chunk(cx, cz);
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) for (let y = 0; y < groundY; y++) c.set(x, y, z, y === 0 ? B.BEDROCK : B.STONE);
    c.relight();
    w.addChunk(c);
  }
  return w;
}

describe('section visibility graph', () => {
  it('is fully open for air and closed for solid stone', () => {
    const blocks = new Uint16Array(PAD_VOLUME);
    expect(computeVisibility(blocks)).toBe(FULL_VIS);
    blocks.fill(B.STONE);
    expect(computeVisibility(blocks)).toBe(0);
  });

  it('connects only the faces a tunnel touches', () => {
    const blocks = new Uint16Array(PAD_VOLUME).fill(B.STONE);
    for (let x = 0; x < 16; x++) blocks[padIndex(x, 8, 8)] = B.AIR; // east-west tunnel
    const v = computeVisibility(blocks);
    expect(facesConnect(v, 0, 1)).toBe(true);
    expect(facesConnect(v, 2, 3)).toBe(false);
    expect(facesConnect(v, 0, 2)).toBe(false);
  });
});

describe('occlusion (cave) culling', () => {
  it('hides a sealed cave from the surface and shows it once a shaft opens it', () => {
    const w = stoneWorld(2, 100);
    const r = new ChunkRenderer(w, {} as WorkerPool, { solid: new THREE.MeshBasicMaterial(), opaque: new THREE.MeshBasicMaterial(), water: new THREE.MeshBasicMaterial() });
    r.radius = 2;
    r.setCenter(0, 0, true);
    // A cave room filling y 33..46 of chunk (0,0), sealed by stone.
    for (let y = 33; y <= 46; y++) for (let z = 1; z < 15; z++) for (let x = 1; x < 15; x++) w.setBlock(x, y, z, B.AIR);
    r.meshAllNow();
    r.cull(8, 110, 8);
    expect(r.isSectionVisible(8, 105, 8)).toBe(true); // surface section
    expect(r.isSectionVisible(8, 40, 8)).toBe(false); // the cave
    expect(r.stats().culled).toBeGreaterThan(0);
    // Dig a shaft from the surface into the cave: it becomes reachable.
    for (let y = 46; y < 100; y++) w.setBlock(8, y, 8, B.AIR);
    r.meshAllNow();
    r.cull(8, 110, 8.01);
    // Force a recompute (cull is throttled for an unchanged camera section).
    r.cull(8, 130, 8);
    r.cull(8, 110, 8);
    expect(r.isSectionVisible(8, 40, 8)).toBe(true);
    // Standing inside the cave, the cave is drawn.
    r.cull(8, 40, 8);
    expect(r.isSectionVisible(8, 40, 8)).toBe(true);
  }, 20000); // builds and lights real chunks: about 4 s here, close to the 5 s default

  it('water that flows where nobody sees it is drawn anew only once the way there opens', () => {
    const w = stoneWorld(2, 100);
    for (let y = 33; y <= 46; y++) for (let z = 1; z < 15; z++) for (let x = 1; x < 15; x++) w.setBlock(x, y, z, B.AIR);
    const r = new ChunkRenderer(w, {} as WorkerPool, { solid: new THREE.MeshBasicMaterial(), opaque: new THREE.MeshBasicMaterial(), water: new THREE.MeshBasicMaterial() });
    r.radius = 2;
    r.setCenter(0, 0, true);
    r.cull(8, 110, 8);
    r.meshAllNow();
    r.cull(8, 130, 8); r.cull(8, 110, 8);
    expect(r.isSectionVisible(8, 40, 8)).toBe(false);
    expect(r.pendingWork).toBe(0);
    // In the cave: no work. On top of the land: work.
    w.setBlock(8, 40, 8, B.WATER);
    expect(r.pendingWork).toBe(0);
    w.setBlock(8, 100, 8, B.WATER);
    expect(r.pendingWork).toBeGreaterThan(0);
    r.remeshNow((r as unknown as { constructor: { key(x: number, y: number, z: number): number } }).constructor.key(0, 10, 0));
    // A block that is no water is never put off: it may open a way.
    const before = r.pendingWork;
    w.setBlock(8, 38, 8, B.STONE);
    expect(r.pendingWork).toBeGreaterThan(before);
    r.cull(8, 40, 8);
    // From inside the cave its water is due.
    const dirty = (r as unknown as { dirty: Set<number>; waiting: Set<number> });
    expect(dirty.waiting.size).toBe(0);
    expect(dirty.dirty.size).toBeGreaterThan(0);
  }, 20000);

  it('plants that grow further off are drawn anew together after a while, those close by at once', () => {
    const w = stoneWorld(3, 100), id = B.blockIdByName;
    const r = new ChunkRenderer(w, { size: 1, pending: 0, mesh: () => new Promise(() => {}) } as unknown as WorkerPool, { solid: new THREE.MeshBasicMaterial(), opaque: new THREE.MeshBasicMaterial(), water: new THREE.MeshBasicMaterial() });
    r.radius = 3;
    for (const x of [8, 40, 42]) w.setBlock(x, 103, 8, id('blockbound:mangrove_propagule_hanging_1'));
    r.setCenter(0, 0, true);
    r.cull(8, 105, 8); r.meshAllNow(); r.cull(8, 130, 8); r.cull(8, 105, 8);
    expect(r.pendingWork).toBe(0);
    w.setBlock(40, 103, 8, id('blockbound:mangrove_propagule_hanging_2'));
    w.setBlock(42, 103, 8, id('blockbound:mangrove_propagule_hanging_2'));
    expect(r.pendingWork).toBe(0);
    expect(r.upToDate(40, 103, 8)).toBe(false);
    w.setBlock(8, 103, 8, id('blockbound:mangrove_propagule_hanging_2'));
    expect(r.pendingWork).toBe(1);
    r.meshAllNow();
    expect(r.upToDate(40, 103, 8)).toBe(true);
    // One that is picked is gone at once, however far.
    w.setBlock(42, 103, 8, B.AIR);
    expect(r.pendingWork).toBe(1);
    r.meshAllNow();
    // And left alone, the grown one's turn comes by itself.
    const now = performance.now; let t = now.call(performance);
    performance.now = () => t;
    try {
      w.setBlock(40, 103, 8, id('blockbound:mangrove_propagule_hanging_3'));
      const inner = r as unknown as { inflight: Set<number> };
      t += 1000; r.update(); expect(inner.inflight.size).toBe(0);
      t += 4500; r.update(); expect(inner.inflight.size).toBe(1);
    } finally { performance.now = now; }
  }, 20000);
});
