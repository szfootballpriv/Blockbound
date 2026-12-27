import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { company } from '../tests/unit/crew';

/** Errands of a companion in the land of new worlds: SEEDS=1,2 OUT=file npx vitest run -c tools/vitest.config.ts errand. How long each takes, and what did not come. */
test('errands', () => {
  const out: string[] = [];
  for (const seed of (process.env.SEEDS ?? '1,2').split(',').map(Number)) {
    const c = company({ seed, version: 6 }), has = (re: RegExp) => c.me.inventory.slots.reduce((k, s) => k + (s && re.test(s.item) ? s.count : 0), 0);
    let line = `seed ${seed}:`;
    for (const [say, re, n] of [['bring me 5 wood', /_log$/, 5], ['get me a stone pickaxe', /stone_pickaxe/, 1], ['get 2 iron', /iron_ingot/, 2]] as const) {
      const t = c.ask(say, 9000); c.run(300, () => has(re) >= n);
      line += ` ${say}: ${has(re) >= n ? 'yes' : 'NO'} ${Math.round(t / 20)} s;`;
      if (has(re) < n) line += ` (${c.lines.slice(-3).join(' / ')})`;
    }
    out.push(line);
  }
  writeFileSync(process.env.OUT!, out.join('\n'));
}, 600_000);
