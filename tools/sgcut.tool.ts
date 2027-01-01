import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { drawn } from '../src/mcc/world';
import { PLANS } from '../src/mcc/maps/index';
import { BLOCKS, COLLISION, FLUID_KIND } from '../src/world/blocks';
import { CLIMBABLE } from '../src/player/physics';

/** A cut through a map, in letters: MAP, and CUT="x0,z0,x1,z1,h0,h1[;…]": one column or one row of it wide, or level (h0 = h1). */
it('sg cut', () => {
  const plan = PLANS.find((p) => p.id === process.env.MAP)!, c = drawn(plan) as unknown as { at(x: number, y: number, z: number): number }, out: string[] = [];
  const letter = (x: number, h: number, z: number): string => { const id = c.at(x, 64 + h, z); if (!id) return '.'; const n = BLOCKS[id].name.slice(10); return FLUID_KIND[id] ? '~' : CLIMBABLE[id] ? 'H' : /stairs/.test(n) ? (/_north|_west|_east|_south/.exec(n)?.[0][1] ?? 'n') : /_top$/.test(n) && /slab/.test(n) ? '"' : /slab/.test(n) ? '_' : /^chest/.test(n) ? 'C' : /fence|bars/.test(n) ? '|' : /glass/.test(n) ? 'g' : Number.isNaN(COLLISION[id * 6]) ? ',' : '#'; };
  for (const cut of process.env.CUT!.split(';')) {
    const [x0, z0, x1, z1, h0, h1] = cut.split(',').map(Number);
    out.push(`-- ${cut}`);
    if (h0 === h1) for (let z = z0; z <= z1; z++) out.push(`z ${String(z).padStart(4)} ` + Array.from({ length: x1 - x0 + 1 }, (_, i) => letter(x0 + i, h0, z)).join(''));
    else for (let h = h1; h >= h0; h--) out.push(`h ${String(h).padStart(4)} ` + (x0 === x1 ? Array.from({ length: z1 - z0 + 1 }, (_, i) => letter(x0, h, z0 + i)) : Array.from({ length: x1 - x0 + 1 }, (_, i) => letter(x0 + i, h, z0))).join(''));
  }
  writeFileSync(process.env.OUT ?? 'cut.txt', out.join('\n') + '\n');
});
