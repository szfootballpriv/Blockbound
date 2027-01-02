import { statSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCENES, shuffled } from '../../src/ui/Backdrop';

describe('the views behind the menus', () => {
  it('every view comes once before any comes again, and never twice in a row', () => {
    for (let n = 1; n < 9; n++) for (let last = -1; last < n; last++) for (let k = 0; k < 20; k++) {
      const a = shuffled(n, last);
      expect([...a].sort((x, y) => x - y)).toEqual(Array.from({ length: n }, (_, i) => i));
      if (n > 1) expect(a[0]).not.toBe(last);
    }
    const first = new Set(Array.from({ length: 200 }, () => shuffled(8, -1)[0]));
    expect(first.size).toBe(8);
  });
  it('there are at least eight, wide enough to glide by and small enough for a phone', () => {
    expect(SCENES.length).toBeGreaterThanOrEqual(8);
    for (const { name } of SCENES) {
      const f = `src/ui/scenes/${name}.webp`, b = readFileSync(f);
      expect(statSync(f).size, name).toBeLessThan(480_000);
      // VP8 frame header: width and height, 14 bits each.
      const w = b.readUInt16LE(26) & 0x3fff, h = b.readUInt16LE(28) & 0x3fff;
      expect([b.toString('latin1', 0, 4), b.toString('latin1', 8, 15)], name).toEqual(['RIFF', 'WEBPVP8']);
      expect(w, name).toBeGreaterThanOrEqual(1200);
      expect(w / h, name).toBeCloseTo(20 / 9, 2);
    }
  });
});
