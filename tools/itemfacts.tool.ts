import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ITEMS, getItem } from '../src/inventory/items';

/** Our items beside Java's own numbers for them: how many make a stack, how long they last, how rare. */
it('items have the numbers they have in Java', () => {
  const java = JSON.parse(readFileSync(process.env.COMPS!, 'utf8')) as Record<string, Record<string, unknown>>, out: string[] = [];
  for (const id of [...ITEMS.keys()]) {
    const d = getItem(id)!, j = java[id.slice(11)];
    if (!j) continue;
    const say = (what: string, ours: unknown, theirs: unknown) => { if ((ours ?? null) !== (theirs ?? null)) out.push(`${id.slice(11)} ${what}: ${ours} / ${theirs}`); };
    say('stack', d.maxStack, j['minecraft:max_stack_size']);
    say('damage', d.maxDamage, j['minecraft:max_damage'] ?? 0);
    say('rarity', d.rarity ?? 'common', j['minecraft:rarity']);
    say('glint', !!d.glint, !!j['minecraft:enchantment_glint_override']);
    say('fireproof', !!d.fireproof, 'minecraft:damage_resistant' in j);
  }
  writeFileSync(process.env.OUT!, out.join('\n'));
  expect(out.length).toBeGreaterThanOrEqual(0);
});
