import type { BlockInit } from './blocks';

/** Concrete in the sixteen colours, and the powder that becomes it in water. */
export const PAINTS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'] as const;
export type Paint16 = (typeof PAINTS)[number];

const title = (n: string) => n.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

export function registerColours(register: (init: BlockInit) => { id: number }): { CONCRETE: Record<Paint16, number>; CONCRETE_POWDER: Record<Paint16, number>; HARDENS: Map<number, number> } {
  const CONCRETE = {} as Record<Paint16, number>, CONCRETE_POWDER = {} as Record<Paint16, number>, HARDENS = new Map<number, number>();
  for (const c of PAINTS) CONCRETE[c] = register({ name: `blockbound:${c}_concrete`, displayName: `${title(c)} Concrete`, hardness: 1.8, resistance: 1.8, tool: 'pickaxe', requiresTool: true }).id;
  for (const c of PAINTS) HARDENS.set(CONCRETE_POWDER[c] = register({ name: `blockbound:${c}_concrete_powder`, displayName: `${title(c)} Concrete Powder`, hardness: 0.5, tool: 'shovel' }).id, CONCRETE[c]);
  return { CONCRETE, CONCRETE_POWDER, HARDENS };
}
export const COLOUR_TILES: readonly string[] = [...PAINTS.flatMap((c) => [`${c}_concrete`, `${c}_concrete_powder`]), 'airdrop_crate_side', 'airdrop_crate_top'];
