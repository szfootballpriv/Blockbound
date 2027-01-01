import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { PLANS } from '../src/mcc/maps/index';
import { Canvas } from '../src/mcc/maps/Canvas';
import { BLOCKS } from '../src/world/blocks';
import { CELLS, cellOf, chance, HARD, FLOOR } from '../src/mcc/walls';
it('maps', () => {
  const out: string[] = [];
  for (const p of PLANS.filter((q) => q.game === 'hole_in_the_wall')) {
    const c = new Canvas(), t0 = performance.now();
    p.draw(c);
    const ms = Math.round(performance.now() - t0), solid = (x: number, y: number, z: number) => { const b = BLOCKS[c.at(x, y, z)]; return !!b.solid; };
    const cells = c.marks.cell, n = [0, 1, 2, 3, 4].map((s) => cells.filter((q) => q.of === s).length);
    let lane = 0; const where: string[] = [];
    for (let y = 80; y <= 86; y++) for (let a = -10; a <= 10; a++) for (let d = -30; d <= 30; d++) for (const [x, z] of [[a, d], [d, a]]) if (c.at(x, y, z)) { lane++; if (where.length < 5) where.push(`${x},${y},${z} ${BLOCKS[c.at(x, y, z)].name.slice(11)}`); }
    // What could be stood on above the kill line near the platform: a run-up jump, and then falling.
    const safe: string[] = [];
    for (let z = -40; z <= 40; z++) for (let x = -40; x <= 40; x++) for (let y = Math.floor(p.kill); y < 84; y++) {
      if (!solid(x, y, z) || solid(x, y + 1, z) || (Math.abs(x) <= 8 && Math.abs(z) <= 8 && y === 79)) continue;
      const h = 80 - (y + 1); if (y + 1 <= p.kill) continue;
      let best = 99; for (const q of cells) best = Math.min(best, Math.max(0, Math.hypot(q.x - 0.5 - x, q.z - 0.5 - z) - 1.1));
      // Ticks in the air of a jump to that height.
      let vy = 0.42, yy = 0, t = 0; while (t < 80) { yy += vy; vy = (vy - 0.08) * 0.98; t++; if (vy < 0 && yy <= -h) break; }
      if (h < -1.2) continue;
      if (best < t * 0.36) safe.push(`${x},${y},${z} ${BLOCKS[c.at(x, y, z)].name.slice(11)} off ${best.toFixed(1)} reach ${(t * 0.36).toFixed(1)}`);
    }
    out.push(`${p.id}: ${ms} ms, cells ${n}, lane ${lane} ${where.join(' | ')}, size ${c.min.x}..${c.max.x}/${c.min.z}..${c.max.z}, safe ${safe.length}: ${safe.slice(0, 6).join(' | ')}`);
    void CELLS; void cellOf; void chance; void HARD; void FLOOR;
  }
  writeFileSync(process.env.OUT!, out.join('\n'));
});
