import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { WorldStorage, type WorldMeta } from '../../src/save/WorldStorage';
import { decodeChunk, encodeChunk } from '../../src/save/chunkCodec';
import { Chunk } from '../../src/world/Chunk';
import { OverworldGenerator } from '../../src/world/gen/TerrainGenerator';
import { Inventory } from '../../src/inventory/Inventory';
import * as B from '../../src/world/blocks';
import { hashSections } from './helpers';

const meta = (id: string, lastPlayed = Date.now()): WorldMeta => ({
  id, name: `World ${id}`, seedText: 'abc', seed: 96354, gameMode: 'survival', dimension: 'blockbound:overworld',
  created: 1, lastPlayed, playTime: 0, spawn: { x: 0.5, y: 70, z: 0.5 }, version: 1,
});

describe('chunk codec', () => {
  it('round-trips generated and modified chunks exactly', () => {
    const g = new OverworldGenerator(4242);
    const r = g.generate(-3, 8);
    const c = new Chunk(-3, 8, r.sections, r.biomes);
    c.set(1, 100, 1, B.GLASS);
    c.set(5, 3, 5, B.AIR);
    const enc = encodeChunk(c);
    const dec = decodeChunk(structuredClone(enc));
    expect(hashSections(dec.sections)).toBe(hashSections(c.sections));
    expect(Array.from(dec.biomes)).toEqual(Array.from(c.biomes));
    expect(Array.from(dec.heightmap)).toEqual(Array.from(c.heightmap));
    // Compression: a whole column fits in a few KB.
    expect(enc.runs.byteLength).toBeLessThan(40_000);
  });

  it('writes long runs in pieces, and air between sections as part of them', () => {
    const c = new Chunk(2, 2);
    // Twenty sections of one block, with a hole of whole sections: longer than one run may be.
    for (let y = -64; y < 256; y++) if (y < 0 || y >= 64) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) c.set(x, y, z, B.STONE);
    const enc = encodeChunk(c), dec = decodeChunk(structuredClone(enc));
    expect([...enc.runs]).toEqual([0, 64 * 256, 1, 64 * 256, 0, 192 * 256]);
    expect(hashSections(dec.sections)).toBe(hashSections(c.sections));
    for (let y = 0; y < 64; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) c.set(x, y, z, B.STONE);
    const whole = encodeChunk(c);
    expect([...whole.runs]).toEqual([0, 65535, 0, 320 * 256 - 65535]);
    expect(hashSections(decodeChunk(whole).sections)).toBe(hashSections(c.sections));
  });

  it('maps unknown block ids to air instead of failing', () => {
    const c = new Chunk(0, 0);
    c.set(0, 0, 0, B.STONE);
    const enc = encodeChunk(c);
    enc.palette = enc.palette.map((n) => (n === 'blockbound:stone' ? 'mod:removed_block' : n));
    expect(decodeChunk(enc).get(0, 0, 0)).toBe(B.AIR);
  });
});

describe('world storage (IndexedDB)', () => {
  it('creates, lists (most recent first) and deletes worlds with all their data', async () => {
    const s = await WorldStorage.open('test-db-1');
    await s.saveWorld(meta('a', 100));
    await s.saveWorld(meta('b', 200));
    expect((await s.listWorlds()).map((w) => w.id)).toEqual(['b', 'a']);
    const c = new Chunk(1, 2);
    c.set(0, 10, 0, B.DIRT);
    await s.saveChunks('a', [c]);
    await s.saveChunks('b', [c]);
    await s.savePlayer('a', { x: 1, y: 2, z: 3, yaw: 0.5, pitch: -0.25, flying: false, inventory: new Inventory().snapshot() });
    await s.deleteWorld('a');
    expect((await s.listWorlds()).map((w) => w.id)).toEqual(['b']);
    expect(await s.loadChunk('a', 1, 2)).toBeNull();
    expect(await s.loadPlayer('a')).toBeUndefined();
    expect((await s.loadChunk('b', 1, 2))!.get(0, 10, 0)).toBe(B.DIRT);
    s.close();
  });

  it('packs a world into one file and makes a world of its own of that again', async () => {
    const s = await WorldStorage.open('test-db-backup'), c = new Chunk(-4, 7);
    await s.saveWorld({ ...meta('a', 100), name: 'Home' });
    c.set(3, 70, 9, B.DIRT);
    await s.saveChunks('a', [c]);
    await s.savePlayer('a', { x: 1, y: 2, z: 3, yaw: 0.5, pitch: -0.25, flying: false, inventory: new Inventory().snapshot() });
    const file = await s.backup('a');
    await s.deleteWorld('a');
    const w = await s.restore(file), again = await s.restore(file);
    expect(new Set(['a', w.id, again.id]).size).toBe(3);
    expect((await s.listWorlds()).map((x) => x.name)).toEqual(['Home', 'Home']);
    for (const id of [w.id, again.id]) {
      expect((await s.loadChunk(id, -4, 7))!.get(3, 70, 9)).toBe(B.DIRT);
      expect((await s.loadPlayer(id))!.y).toBe(2);
    }
    expect(await s.loadChunk('a', -4, 7)).toBeNull();
    await expect(s.restore(new Blob(['something else']))).rejects.toThrow('not a backup');
    s.close();
  });

  it('persists player position, rotation and inventory', async () => {
    const s = await WorldStorage.open('test-db-2');
    const inv = new Inventory();
    inv.add('blockbound:bricks', 20);
    inv.select(3);
    await s.savePlayer('w', { x: 10.25, y: 71, z: -5.5, yaw: 1.2, pitch: -0.4, flying: true, inventory: inv.snapshot() });
    s.close();
    const s2 = await WorldStorage.open('test-db-2');
    const p = (await s2.loadPlayer('w'))!;
    expect([p.x, p.y, p.z, p.yaw, p.pitch, p.flying]).toEqual([10.25, 71, -5.5, 1.2, -0.4, true]);
    const restored = new Inventory();
    restored.load(p.inventory);
    expect(restored.count('blockbound:bricks')).toBe(20);
    expect(restored.selected).toBe(3);
    s2.close();
  });

  it('stores and reloads many modified chunks with key listing scoped per world', async () => {
    const s = await WorldStorage.open('test-db-3');
    const g = new OverworldGenerator(1);
    const chunks: Chunk[] = [];
    for (let i = 0; i < 40; i++) {
      const r = g.generate(i - 20, -i);
      const c = new Chunk(i - 20, -i, r.sections, r.biomes);
      c.set(8, 200, 8, B.BRICKS);
      chunks.push(c);
    }
    await s.saveChunks('big', chunks);
    await s.saveChunks('other', [chunks[0]]);
    const keys = await s.listChunkKeys('big');
    expect(keys.size).toBe(40);
    expect(keys.has('big/-20,0')).toBe(true);
    for (const c of [chunks[0], chunks[17], chunks[39]]) {
      const back = (await s.loadChunk('big', c.cx, c.cz))!;
      expect(hashSections(back.sections)).toBe(hashSections(c.sections));
      expect(back.get(8, 200, 8)).toBe(B.BRICKS);
    }
    const size = await s.worldSize('big');
    expect(size.chunks).toBe(40);
    expect(size.bytes / 40).toBeLessThan(20_000);
    s.close();
  });
});

describe('a database the browser closed under the page', () => {
  it('is opened again, once, by whatever needs it next', async () => {
    const st = await WorldStorage.open('closed-under');
    await st.saveWorld(meta('a'));
    const inner = st as unknown as { db: IDBDatabase };
    inner.db.close();
    const [worlds, keys] = await Promise.all([st.listWorlds(), st.listChunkKeys('a'), st.saveWorld(meta('b')), st.saveChunks('a', [new Chunk(1, 2)])]);
    expect(worlds.map((w) => w.id)).toContain('a');
    expect(keys.size).toBeLessThanOrEqual(1);
    inner.db.close();
    expect((await st.listWorlds()).map((w) => w.id).sort()).toEqual(['a', 'b']);
    expect((await st.listChunkKeys('a')).size).toBe(1);
    // Closed by the game itself it stays closed.
    st.close();
    await expect(st.listWorlds()).rejects.toThrow();
  });
});
