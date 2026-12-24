import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeChunk, encodeChunk } from '../../src/save/chunkCodec';
import { packChunk, packEncoded, unpackChunk, unpackEncoded } from '../../src/net/chunkPacket';
import { ANGLES, MOVE_KINDS, MoveDecoder, MoveEncoder, type MoveKind } from '../../src/net/moves';
import { Playback } from '../../src/net/playback';
import { readMessage } from '../../src/net/validate';
import { FRAME_MOVES } from '../../src/net/wire';
import { createGenerator } from '../../src/world/gen/TerrainGenerator';
import * as B from '../../src/world/blocks';
import { Chunk } from '../../src/world/Chunk';

describe('chunks on their way', () => {
  const g = createGenerator('blockbound:overworld', 77, 2).generate(3, -5), c = new Chunk(3, -5, g.sections, g.biomes);
  c.set(1, 100, 1, B.BOOKSHELF);
  const same = (o: Chunk) => { for (let i = 0; i < c.sections.length; i++) for (let j = 0; j < 4096; j++) if ((c.sections[i]?.[j] ?? 0) !== (o.sections[i]?.[j] ?? 0)) return `section ${i} at ${j}`; return [...o.biomes].join() === [...c.biomes].join() ? 'same' : 'biomes'; };
  it('arrive as they were, in whatever kind of buffer', () => {
    expect(same(unpackChunk(packChunk(c)))).toBe('same');
    // Node's own buffers: a view into a larger one.
    expect(same(decodeChunk(unpackEncoded(inflateRawSync(deflateRawSync(packEncoded(encodeChunk(c), true))))))).toBe('same');
    const wide = Buffer.alloc(100_000), b = packChunk(c);
    wide.set(b, 7);
    expect(same(unpackChunk(wide.subarray(7, 7 + b.length)))).toBe('same');
  });
  it('tell players nothing of what lies in chests or walks about', () => {
    c.blockEntities = [{ kind: 'chest', x: 49, y: 60, z: -79, secret: 'treasure' } as never];
    const e = encodeChunk(c);
    expect(new TextDecoder().decode(packEncoded(e))).not.toContain('treasure');
    expect(new TextDecoder().decode(packEncoded(e, true))).toContain('treasure');
    c.blockEntities = null as never;
  });
});

describe('movement on its way', () => {
  it('comes out where it went in, to a 512th of a block, however far it goes', () => {
    const enc = new MoveEncoder(), dec = new MoveDecoder(), truth = new Map<number, number[]>(), got = new Map<number, number[]>();
    let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let id = 1; id <= 30; id++) truth.set(id, [rnd() * 2e5 - 1e5, rnd() * 200, rnd() * 2e5 - 1e5, rnd() * 6 - 3, rnd() * 6 - 3, rnd() * 3 - 1.5]);
    const kind = (id: number): MoveKind => MOVE_KINDS[id % 3];
    let bytes = 0;
    for (let k = 0; k < 400; k++) {
      for (const [id, p] of truth) {
        if (rnd() < 0.3) continue;
        const step = rnd() < 0.01 ? 300 : 0.4;
        for (let i = 0; i < 3; i++) p[i] += (rnd() - 0.5) * step;
        for (let i = 3; i < 6; i++) p[i] += (rnd() - 0.5) * 0.3;
        enc.add(kind(id), [id, ...p.slice(0, 3 + ANGLES[kind(id)])]);
      }
      const f = enc.pack(MOVE_KINDS, FRAME_MOVES, k & 255);
      if (!f) continue;
      bytes += f.length;
      dec.read(f.subarray(2), (_k, id, x, y, z, a) => got.set(id, [x, y, z, ...a]));
      for (const [id, g2] of got) for (let i = 0; i < 3; i++) expect(Math.abs(g2[i] - truth.get(id)![i])).toBeLessThan(1 / 512);
    }
    expect(bytes / (400 * 30)).toBeLessThan(12);
  });

  it('is played back smoothly although it arrives in fits and starts', () => {
    let now = 0;
    const pb = new Playback(() => now / 50);
    const arrivals: { at: number; k: number }[] = [];
    let last = 0, seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 600; k += 2) { last = Math.max(last, k * 50 + 100 + rnd() * 60); arrivals.push({ at: last, k }); }
    const shown: number[] = [];
    pb.add(1, 'mob', 0, [0, 0, 0, 0, 0, 0]);
    for (; now < 29_000; now += 50) {
      while (arrivals.length && arrivals[0].at <= now) { const { k } = arrivals.shift()!; pb.heard(k); pb.sample(k, 'mob', 1, k * 0.2, 0, 0, [0, 0, 0]); }
      const m = pb.tick().mob;
      if (m.length) shown.push(m[1]);
    }
    const steps = shown.slice(40).map((x, i, a) => (i ? x - a[i - 1] : 0.2));
    expect(Math.min(...steps)).toBeGreaterThan(0.1); // 0.2 each tick, give or take: never back, never still
    expect(Math.max(...steps)).toBeLessThan(0.3);
    expect(pb.delay).toBeLessThan(6);
  });

  it.each([[5, 100], [12, 200], [20, 400]])('goes on smoothly after a weak host has left out %i ticks, every %i', (lose, every) => {
    let now = 0, t = 0, late = 0, x = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pb = new Playback(() => now / 50), arrivals: { at: number; k: number }[] = [], steps: number[] = [];
    for (let k = 0; t < 60_000; k++, t += 50) {
      if (k && k % every === 0) t += lose * 50;
      if (k % 2 === 0) { late = Math.max(late, t + 60 + rnd() * 30); arrivals.push({ at: late, k }); }
    }
    pb.add(1, 'player', 0, [0, 0, 0, 0, 0]);
    for (; now < 60_000; now += 50) {
      while (arrivals.length && arrivals[0].at <= now) { const { k } = arrivals.shift()!; pb.heard(k); pb.sample(k, 'player', 1, k * 0.28, 0, 0, [0, 0]); }
      const m = pb.tick().player, was = x;
      if (m.length) x = m[1];
      if (now > 3000) steps.push(x - was);
    }
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(steps.filter((s) => s < 0.02).length / steps.length).toBeLessThan(0.08); // it was 4 in 10, for the rest of the game
    expect(steps.filter((s) => s > 0.4).length).toBeLessThan(8);
    expect(pb.delay).toBeLessThan(9);
  });

  it('something that stood still sets off when it did, not from long before', () => {
    let now = 0;
    const pb = new Playback(() => now / 50);
    pb.add(1, 'entity', 0, [5, 0, 0]);
    let x = 5;
    for (let k = 0; k < 200; k++, now += 50) {
      if (k % 2 === 0) { pb.heard(k); if (k >= 100) pb.sample(k, 'entity', 1, 5 + (k - 98) * 0.1, 0, 0, []); }
      const m = pb.tick().entity;
      if (m.length) x = m[1];
      if (k === 99) expect(x).toBe(5);
      if (k === 108) expect(x).toBeLessThan(6);
    }
    expect(x).toBeGreaterThan(14);
  });

  it('angles turn the short way', () => {
    let now = 0;
    const pb = new Playback(() => now / 50), seen: number[] = [];
    pb.add(1, 'player', 0, [0, 0, 0, 3.0, 0]);
    for (let k = 0; k < 20; k++, now += 50) { if (k % 2 === 0) { pb.heard(k); if (k === 4) pb.sample(k, 'player', 1, 0, 0, 0, [-3.0, 0]); } const m = pb.tick().player; if (m.length) seen.push(m[4]); }
    for (const a of seen) expect(Math.abs(Math.cos(a))).toBeGreaterThan(0.98);
  });
});

describe('messages of the game', () => {
  it('are let through with the fields they have, and nothing else', () => {
    expect(readMessage({ t: 'selectSlot', slot: 3, evil: 1 })).toEqual({ t: 'selectSlot', slot: 3 });
    expect(readMessage({ t: 'swing' })).toEqual({ t: 'swing' });
    expect(readMessage({ t: 'move', x: 1, y: 2, z: 3, yaw: 0, pitch: 0, onGround: true, flying: false })).toBeTruthy();
    for (const bad of [null, 1, 'x', [], {}, { t: 'nope' }, { t: 'toString' }, { t: 'selectSlot' }, { t: 'selectSlot', slot: 9 }, { t: 'selectSlot', slot: '3' }, { t: 'selectSlot', slot: NaN }, { t: 'move', x: Infinity, y: 2, z: 3, yaw: 0, pitch: 0, onGround: true, flying: false }, { t: 'creativeSetSlot', slot: 0, stack: { item: 'x', count: 1 } }, { t: 'creativeSetSlot', slot: 0, stack: { item: 'blockbound:dirt', count: 65 } }]) expect(readMessage(bad), JSON.stringify(bad)).toBe(null);
  });
  it('nobody makes up bees', () => {
    const m = readMessage({ t: 'creativeSetSlot', slot: 0, stack: { item: 'blockbound:bee_nest', count: 1, hive: { honey: 5, bees: [{ x: 1 }] } } }) as { stack: { hive: unknown } } | null;
    if (m) expect(m.stack.hive).toEqual({ honey: 5, bees: [] });
  });
});
