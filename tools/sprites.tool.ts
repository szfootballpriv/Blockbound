/**
 * Writes a contact sheet of texture tiles as a PNG for reviewing pixel art.
 *   SPRITES=stick,apple SPRITES_OUT=sheet.png npx vitest run -c tools/vitest.config.ts sprites
 * With no SPRITES, all tiles are drawn.
 */
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { paintTiles } from '../src/engine/TexturePainter';
import { TILE_NAMES } from '../src/engine/tiles';
import { png } from './png';

it('sprite sheet', () => {
  const tiles = paintTiles();
  const names = process.env.SPRITES ? process.env.SPRITES.split(',') : [...TILE_NAMES];
  const scale = Number(process.env.SPRITES_SCALE ?? 6), cols = 10, cell = 16 * scale + 4;
  const rows = Math.ceil(names.length / cols);
  const W = cols * cell, H = rows * cell;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const c = ((i % W) >> 3) + ((Math.floor(i / W)) >> 3) & 1 ? 150 : 120; out.set([c, c, c, 255], i * 4); }
  names.forEach((n, k) => {
    const t = tiles.get(n);
    if (!t) return;
    const ox = (k % cols) * cell + 2, oy = Math.floor(k / cols) * cell + 2;
    for (let y = 0; y < 16 * scale; y++) for (let x = 0; x < 16 * scale; x++) {
      const si = ((y / scale | 0) * 16 + (x / scale | 0)) * 4;
      const a = t[si + 3];
      if (a === 0) continue;
      const di = ((oy + y) * W + ox + x) * 4;
      out.set([t[si], t[si + 1], t[si + 2], 255], di);
    }
  });
  writeFileSync(process.env.SPRITES_OUT ?? 'sprites.png', png(W, H, out));
});
