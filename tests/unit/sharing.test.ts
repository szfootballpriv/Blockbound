import { describe, expect, it } from 'vitest';
import { BLOCKS, BLOCK_BOXES, MODEL_QUADS } from '../../src/world/blocks';
import { sharer } from '../../src/world/sharing';
import type { Quad } from '../../src/world/models';

/** The tables of the blocks' shapes are in every worker and server thread: what is alike is there once. */
const quad = (more: Partial<Quad> = {}): Quad => ({ p: [0, 0, 0, 16, 0, 0, 16, 16, 0, 0, 16, 0], uv: [0, 0, 16, 0, 16, 16, 0, 16], tile: 'stone', n: [0, 0, -1], glow: false, both: false, tint: false, cull: -1, ...more });

describe('shapes kept once', () => {
  it('gives back what it was given, and the same thing for the same shape', () => {
    const s = sharer(), a = s.quads([quad(), quad({ tile: 'dirt' })]), b = s.quads([quad(), quad({ tile: 'dirt' })]);
    expect(a).toEqual([quad(), quad({ tile: 'dirt' })]);
    expect(b).toBe(a);
  });
  it('tells apart what differs in anything at all', () => {
    const s = sharer(), all = [quad(), quad({ tile: 'dirt' }), quad({ glow: true }), quad({ both: true }), quad({ tint: true }), quad({ cull: 2 }), quad({ n: [0, 0, 1] }), quad({ uv: [0, 0, 8, 0, 8, 16, 0, 16] }), quad({ p: [0, 0, 1, 16, 0, 1, 16, 16, 1, 0, 16, 1] })];
    const got = all.map((q) => s.quads([structuredClone(q)]));
    got.forEach((g, i) => expect(g).toEqual([all[i]]));
    expect(new Set(got.map((g) => g[0])).size).toBe(all.length);
    expect(s.quads([quad(), quad()])).toHaveLength(2);
  });
  it('is used for every block, and thousands of alike faces are gone', () => {
    const faces = MODEL_QUADS.flatMap((m) => m ?? []), once = new Set(faces);
    expect(faces.length).toBeGreaterThan(24_000);
    expect(once.size).toBeLessThan(5000);
    expect(new Set([...once].map((q) => JSON.stringify(q))).size).toBe(once.size);
    const boxes = BLOCKS.flatMap((d) => [d.collisionBox, d.selectionBox]).concat(BLOCK_BOXES.flatMap((l) => (l ?? []).map((b) => b.box))).filter((b) => !!b);
    expect(new Set(boxes).size).toBe(new Set(boxes.map((b) => b!.join())).size);
  });
});
