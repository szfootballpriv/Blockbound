/**
 * What the newest Java Edition has and this game has not, by name (names.json: the names in Java's own registries).
 *   npx vitest run -c tools/vitest.config.ts parity      prints to /tmp or OUT, as JSON
 */
import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import '../src/server/GameServer';
import { BLOCKS } from '../src/world/blocks';
import { ITEMS } from '../src/inventory/items';
import { BIOMES } from '../src/world/biomes';
import { BODY_TYPES } from '../src/mobs/defs';

const java = JSON.parse(readFileSync('tools/java/names.json', 'utf8')) as Record<string, string[]>;
const bare = (s: string): string => s.replace(/^\w+:/, '');

it('parity', () => {
  const blocks = new Set<string>(), items = new Set([...ITEMS.keys()].map(bare));
  for (const b of BLOCKS) { blocks.add(bare(b.name)); if (b.item) blocks.add(bare(b.item)); }
  const has: Record<string, Set<string>> = { blocks, items, biomes: new Set(BIOMES.map((b) => bare(b.name))), entities: new Set<string>(BODY_TYPES) };
  const out: Record<string, string[]> = {};
  for (const k in has) out[k] = java[k].filter((n) => !has[k].has(n));
  writeFileSync(process.env.OUT ?? '/tmp/parity.json', JSON.stringify(out));
});
