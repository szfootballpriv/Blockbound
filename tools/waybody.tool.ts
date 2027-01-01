import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import '../src/server/GameServer';
import { World } from '../src/world/World';
import { Chunk } from '../src/world/Chunk';
import { stamp } from '../src/mcc/maps/stamp';
import { Canvas } from '../src/mcc/maps/Canvas';
import { Kit, type Look, type Obstacle } from '../src/mcc/maps/wayKit';
import * as P from '../src/mcc/maps/wayPieces';
import { createPhysicsState, tickPhysics, type PhysicsState } from '../src/player/physics';

/** The obstacles bots do not know: can a body get over them, whatever keys it takes? A search over keys held for four ticks each. */
it('body', () => {
  const look: Look = { floor: 'stone', rim: 'stone', pad: 'white_concrete', under: 'dirt', beam: 'oak_planks', wall: 'stone_bricks', cut: 'oak', post: 'oak_fence', light: 'glowstone', root: 'rock', deep: 8 }, out: string[] = [];
  for (const name of (process.env.ONLY ?? 'bounce,honey,diving').split(',')) {
    const t0 = performance.now(), k = new Kit(look, 1, 5), r = ((P as unknown as Record<string, Obstacle>)[name])(k), c = new Canvas(), w = new World();
    for (let cz = -2; cz <= 4; cz++) for (let cx = -2; cx <= 1; cx++) w.addChunk(new Chunk(cx, cz));
    const ends = new Kit(look, 1, 5); ends.pad(-2, 0, -4, 5, 4); ends.pad(-2, r.up ?? 0, r.len, 5, 4);
    stamp(c, ends.c, 0, 100, 0); stamp(c, k.c, 0, 100, 0);
    for (let y = 60; y < 130; y++) for (let z = -10; z < 50; z++) for (let x = -20; x < 20; x++) { const b = c.at(x, y, z); if (b) w.setBlock(x, y, z, b); }
    const low = 100 + Math.min(0, r.up ?? 0, r.low ?? 0) - 4, goal = { y: 100 + (r.up ?? 0), z: r.len };
    interface N { s: PhysicsState; n: number; up: N | null; key: string }
    const seen = new Set<string>(), hash = (s: PhysicsState) => `${Math.round(s.x * 2)},${Math.round(s.y * 5)},${Math.round(s.z * 3)},${Math.round(s.vx * 5)},${Math.round(s.vy * 4)},${Math.round(s.vz * 5)}`;
    let edge: N[] = [{ s: createPhysicsState(0.5, 100, -1.5), n: 0, up: null, key: '' }], end: N | null = null, best = -9, high = 0;
    for (let round = 0; round < 220 && edge.length && !end && performance.now() - t0 < 30000; round++) {
      const next: N[] = [];
      for (const q of edge) for (const yaw of [Math.PI, Math.PI * 0.8, Math.PI * 1.2, Math.PI / 2, -Math.PI / 2, 0]) for (const [f, jump] of [[1, false], [1, true], [0, false], [0, true]] as const) {
        if (!f && yaw !== Math.PI) continue;
        const s = { ...q.s }; let dead = false;
        for (let i = 0; i < 4 && !dead; i++) { tickPhysics(s, { forward: f, strafe: 0, jump, descend: false, sneak: false, sprint: f > 0, sprintOn: f > 0, yaw, speed: 1, leap: 0, slowFalling: false }, w); if (s.y < low) dead = true; }
        if (dead) continue;
        const h = hash(s); if (seen.has(h)) continue; seen.add(h);
        const m: N = { s, n: q.n + 4, up: q, key: `${yaw.toFixed(1)}${f}${jump ? 'J' : ''}` }; next.push(m);
        if (s.onGround && s.z > best) best = s.z; if (s.z > 2 && s.y - 100 > high) high = s.y - 100;
        if (s.onGround && s.z > goal.z && Math.abs(s.y - goal.y) < 0.1) end = m;
      }
      next.sort((a, b) => b.s.z + (b.s.y - 100) * 0.3 - a.s.z - (a.s.y - 100) * 0.3);
      // (Some of the farther ones, and some of all the others.)
      edge = next.length > 1500 ? [...next.slice(0, 900), ...next.slice(900).filter((_, i) => i % Math.ceil((next.length - 900) / 600) === 0)] : next;
    }
    const way: string[] = []; for (let n: N | null = end; n; n = n.up) if (n.s.onGround) way.unshift(`${n.n}:${n.s.x.toFixed(1)},${(n.s.y - 100).toFixed(1)},${n.s.z.toFixed(1)}`);
    out.push(`(edge ${edge.length}, top ${Math.max(...edge.map((e) => e.s.y - 100)).toFixed(1)}) ${name}: ${end ? `done in ${(end.n / 20).toFixed(1)}s by ${way.slice(0, 20).join(' ')}` : `NO, got to z ${best.toFixed(1)} of ${goal.z}, highest ${high.toFixed(1)}`} (${((performance.now() - t0) / 1000).toFixed(0)}s)`);
  }
  writeFileSync(process.env.OUT ?? '/dev/stdout', out.join('\n') + '\n');
}, 110000);
