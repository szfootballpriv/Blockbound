/**
 * Lets two animals have it out, many times over, and says who won how often:
 *   FIGHTS='polar_bear:rhino,jaguar/black:lion' N=20 npx vitest run -c tools/vitest.config.ts beasts
 * To the death, both set down well apart; what runs away has lost.
 */
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { GameServer } from '../src/server/GameServer';
import { flatWorld } from '../tests/unit/helpers';
import type { MobType } from '../src/mobs/defs';

it('beasts', () => {
  const out: string[] = [], N = Number(process.env.N ?? 20);
  for (const pair of (process.env.FIGHTS ?? 'polar_bear:rhino').split(',')) {
    const [a, b] = pair.split(':'), won = [0, 0, 0];
    let time = 0;
    for (let i = 0; i < N; i++) {
      const server = new GameServer(flatWorld(3, 64), { seed: 100 + i, spawn: { x: 40, y: 64, z: 40 } });
      server.mobs.spawning = false;
      const both = [a, b].map((t, k) => {
        const [type, variant] = t.split('/'), m = server.mobs.spawn(type as MobType, (k ^ (i & 1)) * 7, 64, 0.5, 0);
        if (variant) m.variant = variant;
        m.health = m.maxHealth; m.huntWait = 1e6; m.jumpWait = 1e6; m.rivalWait = 1e6;
        return m;
      });
      for (const k of [0, 1]) { both[k].target = `mob:${both[1 - k].id}`; both[k].mortal = both[k].target; both[k].eager = true; }
      let t = 0;
      for (; t < 3000 && both.every((m) => m.alive); t++) {
        for (const k of [0, 1]) if (both[k].target === null && !both[k].fleeing) { both[k].target = `mob:${both[1 - k].id}`; both[k].mortal = both[k].target; }
        server.tick();
      }
      time += t;
      won[both[0].alive === both[1].alive ? 2 : both[0].alive ? 0 : 1]++;
    }
    out.push(`${a} ${won[0]} : ${won[1]} ${b}${won[2] ? `, ${won[2]} undecided` : ''}, ${(time / N / 20).toFixed(1)} s each`);
  }
  writeFileSync(process.env.OUT ?? 'beasts.txt', `${out.join('\n')}\n`);
}, 600_000);
