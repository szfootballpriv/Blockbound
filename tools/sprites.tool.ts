/**
 * Writes a contact sheet of texture tiles as a PNG for reviewing pixel art.
 *   SPRITES=stick,apple SPRITES_OUT=sheet.png npx vitest run -c tools/vitest.config.ts sprites
 * With no SPRITES, all tiles are drawn.
 */
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { paintTiles } from '../src/engine/TexturePainter';
import { TILE_NAMES } from '../src/engine/tiles';

function png(w: number, h: number, rgba: Uint8Array): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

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
