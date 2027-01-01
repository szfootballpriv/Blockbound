import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import '../src/server/GameServer';
import { World } from '../src/world/World';
import { Chunk } from '../src/world/Chunk';
import { BLOCKS } from '../src/world/blocks';
import { Ground, flood, findWay } from '../src/mcc/bots/legs';
import { stamp } from '../src/mcc/maps/stamp';
import { Canvas } from '../src/mcc/maps/Canvas';
import { Kit, type Look, type Obstacle } from '../src/mcc/maps/wayKit';
import * as P from '../src/mcc/maps/wayPieces';
import { OWN } from '../src/mcc/maps/wayCourses';

/** Every obstacle by itself: can one get over it? ONLY=names, SHOW=1 (the way), DRAW=1 (layers). */
it('parts', () => {
  const look: Look = { floor: 'stone', rim: 'stone', pad: 'white_concrete', under: 'dirt', beam: 'oak_planks', wall: 'stone_bricks', cut: 'oak', post: 'oak_fence', light: 'glowstone', root: 'rock', deep: 8 };
  const out: string[] = [], all: Record<string, Obstacle> = { ...(P as unknown as Record<string, Obstacle>), ...OWN }, only = process.env.ONLY?.split(',');
  for (const [name, ob] of Object.entries(all)) for (const side of [1, -1] as const) {
    if (only && !only.includes(name)) continue;
    const k = new Kit(look, side, 5), r = ob(k), c = new Canvas(), w = new World();
    for (let cz = -2; cz <= 4; cz++) for (let cx = -2; cx <= 1; cx++) w.addChunk(new Chunk(cx, cz));
    const ends = new Kit(look, 1, 5); ends.pad(-2, 0, -4, 5, 4); ends.pad(-2, r.up ?? 0, r.len, 5, 4);
    stamp(c, ends.c, 0, 100, 0); stamp(c, k.c, 0, 100, 0);
    for (let y = 60; y < 130; y++) for (let z = -10; z < 50; z++) for (let x = -20; x < 20; x++) { const b = c.at(x, y, z); if (b) w.setBlock(x, y, z, b); }
    const g = new Ground(w, 60, 130, 14), s = g.under(0.5, 100, -1.5)!, to = { x: 0.5, y: 100 + (r.up ?? 0), z: r.len + 2.5 }, t = g.under(to.x, to.y, to.z), low = 100 + Math.min(0, r.up ?? 0, r.low ?? 0) - 4, far = flood(g, s, 200, 14, (q) => q.h >= low);
    if (!t) { out.push(`${name} ${side}: no floor at its end`); continue; }
    const lowest = Math.min(...k.tops.map((q) => q[1]));
    if (lowest < (r.low ?? Math.min(0, r.up ?? 0))) out.push(`${name} ${side}: its lowest is ${lowest}, not ${r.low ?? 0}`);
    if (far.of(t) === Infinity) { let m = s, best = 1e9; for (const o of far.spots) { const e = Math.hypot(o.x - t.x, o.z - t.z) + Math.abs(o.h - t.h); if (e < best) { best = e; m = o; } } out.push(`${name} ${side}${r.tricky ? ' (tricky)' : ''}: NO WAY on from ${m.x * side},${m.h - 100},${m.z} (len ${r.len}, up ${r.up ?? 0}); highest ${Math.max(...far.spots.map((o) => o.h)) - 100}, farthest z ${Math.max(...far.spots.map((o) => o.z))}`); }
    else { const way = findWay(g, s, to, { drop: 14, most: 20000, avoid: (q) => q.h < low }); const jumps = way.steps.filter((q) => q.how === 'jump').length, hard = way.steps.map((q, i) => (q.how === 'jump' ? Math.hypot(q.x - way.steps[i - 1].x, q.z - way.steps[i - 1].z) : 0)).filter((d) => d > 4.3).length; if (process.env.SHOW) out.push(`${name} ${side}: ${jumps} jumps, ${hard} far: ${way.steps.filter((q, i) => q.how !== 'walk' || way.steps[i + 1]?.how !== 'walk').map((q) => `${q.how[0]}${q.x * side},${q.h - 100},${q.z}`).join(' ')}`); else if (side === 1) out.push(`${name}: ok, ${jumps} jumps, ${hard} far`); }
  }
  void BLOCKS;
  writeFileSync(process.env.OUT ?? '/dev/stdout', out.join('\n') + '\n');
}, 110000);
