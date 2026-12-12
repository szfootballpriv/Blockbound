import { it } from 'vitest';
import { ITEMS } from '../src/inventory/items';
import { BLOCKS } from '../src/world/blocks';
import { CRAFTING, SMELTING } from '../src/inventory/recipes';

/** Content counts for the docs: blocks, items, tools, foods, recipes. */
it('content counts', () => {
  const items = [...ITEMS.values()];
  console.log(JSON.stringify({
    blocks: BLOCKS.length, items: items.length,
    tools: items.filter((i) => i.tool).length, foods: items.filter((i) => i.food).length,
    crafting: CRAFTING.length, smelting: SMELTING.length,
  }));
});
