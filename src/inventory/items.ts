import { BLOCKS, getBlock } from '../world/blocks';

/**
 * Item registry. Items are referenced by stable string ids everywhere
 * (inventory, saves, network). Every placeable block has an item form; some
 * block variants share one item (both halves of a tall plant, the four vine
 * orientations). Plain items such as ore drops have no block.
 */
export interface ItemDef {
  id: string;
  displayName: string;
  maxStack: number;
  /** Numeric block id this item places, if any (the default variant). */
  block: number | null;
  /** Texture tile used for a flat icon (plain items and plant-like blocks). */
  icon: string | null;
  creative: boolean;
}

export const ITEMS = new Map<string, ItemDef>();

for (const b of BLOCKS) {
  if (!b.item || b.item !== b.name) continue; // variants are registered through their default block
  ITEMS.set(b.name, { id: b.name, displayName: b.displayName, maxStack: 64, block: b.id, icon: null, creative: b.creative });
}
// Vines: the item places an orientation chosen from the clicked face.
{
  const north = BLOCKS.find((b) => b.name === 'blockbound:vine_north')!;
  ITEMS.set('blockbound:vine', { id: 'blockbound:vine', displayName: 'Vines', maxStack: 64, block: north.id, icon: 'vine', creative: true });
}

const PLAIN_ITEMS: [string, string][] = [
  ['coal', 'Coal'], ['raw_iron', 'Raw Iron'], ['raw_copper', 'Raw Copper'], ['raw_gold', 'Raw Gold'],
  ['redstone', 'Redstone Dust'], ['lapis_lazuli', 'Lapis Lazuli'], ['diamond', 'Diamond'], ['emerald', 'Emerald'],
];
for (const [id, name] of PLAIN_ITEMS) {
  ITEMS.set(`blockbound:${id}`, { id: `blockbound:${id}`, displayName: name, maxStack: 64, block: null, icon: id, creative: true });
}

export function getItem(id: string): ItemDef | undefined {
  return ITEMS.get(id);
}

/** Item that represents a block (for pick block); variants map to their shared item. */
export function itemForBlock(blockId: number): ItemDef | undefined {
  const item = getBlock(blockId).item;
  return item ? ITEMS.get(item) : undefined;
}

export function creativeItems(): ItemDef[] {
  return [...ITEMS.values()].filter((i) => i.creative);
}
