import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { PAINTING_IDS } from '../src/mobs/props';
import { paintingDots } from '../src/engine/paintings';
import { png } from './png';

/** All paintings side by side: OUT=<file> */
it('paintings', () => {
  const K = 6, W = 16 * 20 * K, rows: { id: string; x: number; y: number }[] = [];
  let x = 0, y = 0, high = 0;
  const sorted = [...PAINTING_IDS].sort((a, b) => paintingDots(b).h - paintingDots(a).h || paintingDots(b).w - paintingDots(a).w);
  for (const id of sorted) { const p = paintingDots(id); if ((x + p.w + 2) * K > W) { x = 0; y += high + 2; high = 0; } rows.push({ id, x, y }); x += p.w + 2; high = Math.max(high, p.h); }
  const H = (y + high) * K, out = new Uint8Array(W * H * 4).fill(255);
  for (const r of rows) { const p = paintingDots(r.id as never); for (let j = 0; j < p.h * K; j++) for (let i = 0; i < p.w * K; i++) { const c = p.px[Math.floor(j / K) * p.w + Math.floor(i / K)], o = ((r.y * K + j) * W + r.x * K + i) * 4; out[o] = c >> 16; out[o + 1] = c >> 8 & 255; out[o + 2] = c & 255; } }
  writeFileSync(process.env.OUT ?? 'paintings.png', png(W, H, out));
});
