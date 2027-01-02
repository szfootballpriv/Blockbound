/**
 * The meat of the wildlife. Each of the great animals has its own; other
 * animals eat it as they find it, raw. People had better cook it: raw it is
 * like raw chicken, three times in ten it makes them hungry for half a
 * minute.
 */
export interface WildMeat {
  name: string;
  /** Hunger points raw and cooked, and the saturation modifier cooked. */
  raw: number;
  cooked: number;
  fill: number;
  /** How many pieces it leaves, at least and at most. */
  drops: readonly [number, number];
}

export const WILD_MEAT = {
  lion: { name: 'Lion Meat', raw: 3, cooked: 7, fill: 0.7, drops: [1, 3] },
  tiger: { name: 'Tiger Meat', raw: 3, cooked: 7, fill: 0.7, drops: [1, 3] },
  bear: { name: 'Bear Meat', raw: 3, cooked: 8, fill: 0.8, drops: [2, 4] },
  elephant: { name: 'Elephant Meat', raw: 4, cooked: 8, fill: 0.8, drops: [5, 9] },
  giraffe: { name: 'Giraffe Meat', raw: 3, cooked: 7, fill: 0.8, drops: [2, 5] },
  bison: { name: 'Bison Meat', raw: 3, cooked: 8, fill: 0.8, drops: [2, 5] },
  hippo: { name: 'Hippo Meat', raw: 4, cooked: 8, fill: 0.7, drops: [3, 6] },
  crocodile: { name: 'Crocodile Meat', raw: 2, cooked: 6, fill: 0.8, drops: [2, 3] },
  shark: { name: 'Shark Meat', raw: 2, cooked: 6, fill: 0.7, drops: [2, 4] },
  rhino: { name: 'Rhino Meat', raw: 3, cooked: 8, fill: 0.8, drops: [3, 6] },
  jaguar: { name: 'Jaguar Meat', raw: 3, cooked: 7, fill: 0.7, drops: [1, 3] },
  anaconda: { name: 'Anaconda Meat', raw: 2, cooked: 6, fill: 0.7, drops: [2, 4] },
  orca: { name: 'Orca Meat', raw: 3, cooked: 8, fill: 0.7, drops: [4, 7] },
  blue_whale: { name: 'Whale Meat', raw: 4, cooked: 8, fill: 0.8, drops: [12, 20] },
  elephant_seal: { name: 'Seal Meat', raw: 3, cooked: 8, fill: 0.8, drops: [3, 6] },
} as const satisfies Record<string, WildMeat>;
export type MeatAnimal = keyof typeof WILD_MEAT;
export const MEAT_ANIMALS = Object.keys(WILD_MEAT) as MeatAnimal[];

/** All of it raw, but for what comes from `but`: hardly any animal eats its own kind. */
export const rawWildMeat = (but = ''): string[] => MEAT_ANIMALS.filter((a) => a !== but).map((a) => `blockbound:${a}_meat`);
export const cookedWildMeat = (): string[] => MEAT_ANIMALS.map((a) => `blockbound:cooked_${a}_meat`);
