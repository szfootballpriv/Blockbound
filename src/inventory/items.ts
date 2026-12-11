import { BLOCKS, getBlock } from '../world/blocks';

/**
 * Item registry. Items are referenced by stable string ids everywhere
 * (inventory, saves, network). Currently every placeable block has an item
 * form; tools, food and other items are registered here in later stages.
 */
export interface ItemDef {
  id: string;
  displayName: string;
  maxStack: number;
  /** Numeric block id this item places, if any. */
  block: number | null;
  creative: boolean;
}

export const ITEMS = new Map<string, ItemDef>();

for (const b of BLOCKS) {
  if (b.renderType === 'none' || b.renderType === 'liquid') continue;
  ITEMS.set(b.name, { id: b.name, displayName: b.displayName, maxStack: 64, block: b.id, creative: b.creative });
}

export function getItem(id: string): ItemDef | undefined {
  return ITEMS.get(id);
}

export function itemForBlock(blockId: number): ItemDef | undefined {
  return ITEMS.get(getBlock(blockId).name);
}

export function creativeItems(): ItemDef[] {
  return [...ITEMS.values()].filter((i) => i.creative);
}
