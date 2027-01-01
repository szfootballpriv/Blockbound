import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import '../src/server/GameServer';
import { PLANS } from '../src/mcc/maps';
import { drawn } from '../src/mcc/world';

/** How long each map takes to draw, and how many sections it has. */
it('draw time', () => {
  const out: string[] = [];
  for (const p of PLANS) { const t = performance.now(), c = drawn(p); out.push(`${p.game.padEnd(16)} ${p.id.padEnd(14)} ${(performance.now() - t).toFixed(0).padStart(5)} ms ${c.chunks.size} chunks`); }
  writeFileSync(process.env.OUT ?? '/dev/stdout', out.join('\n') + '\n');
}, 100000);
