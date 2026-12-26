/** Armor trims (vanilla trim_pattern and trim_material): what can be found and used in this game. */
export const TRIM_PATTERNS: Record<string, { name: string; /** What a template is copied with. */ copy: string }> = {
  rib: { name: 'Rib', copy: 'netherrack' },
  snout: { name: 'Snout', copy: 'blackstone' },
  sentry: { name: 'Sentry', copy: 'cobblestone' }, dune: { name: 'Dune', copy: 'sandstone' }, coast: { name: 'Coast', copy: 'cobblestone' }, wild: { name: 'Wild', copy: 'mossy_cobblestone' }, ward: { name: 'Ward', copy: 'cobbled_deepslate' },
  eye: { name: 'Eye', copy: 'end_stone' }, vex: { name: 'Vex', copy: 'cobblestone' }, tide: { name: 'Tide', copy: 'prismarine' }, wayfinder: { name: 'Wayfinder', copy: 'terracotta' }, shaper: { name: 'Shaper', copy: 'terracotta' },
  spire: { name: 'Spire', copy: 'purpur_block' }, silence: { name: 'Silence', copy: 'cobbled_deepslate' }, raiser: { name: 'Raiser', copy: 'terracotta' }, host: { name: 'Host', copy: 'terracotta' }, flow: { name: 'Flow', copy: 'breeze_rod' }, bolt: { name: 'Bolt', copy: 'copper_block' },
};
export const TRIM_MATERIALS: Record<string, { name: string; item: string; colour: number; /** Armor of the same stuff takes a darker shade, or it could not be seen. */ on?: string; dark?: number }> = {
  quartz: { name: 'Quartz', item: 'quartz', colour: 0xe3d4c4 },
  iron: { name: 'Iron', item: 'iron_ingot', colour: 0xececec, on: 'iron', dark: 0x8f9a9a },
  netherite: { name: 'Netherite', item: 'netherite_ingot', colour: 0x625859, on: 'netherite', dark: 0x26201f },
  redstone: { name: 'Redstone', item: 'redstone', colour: 0x971607 },
  copper: { name: 'Copper', item: 'copper_ingot', colour: 0xb4684d, on: 'copper', dark: 0x7d4030 },
  gold: { name: 'Gold', item: 'gold_ingot', colour: 0xdeb12d, on: 'golden', dark: 0xa06a14 },
  emerald: { name: 'Emerald', item: 'emerald', colour: 0x11a036 },
  diamond: { name: 'Diamond', item: 'diamond', colour: 0x6eecd2, on: 'diamond', dark: 0x1d8f8c },
  lapis: { name: 'Lapis', item: 'lapis_lazuli', colour: 0x416e97 },
  amethyst: { name: 'Amethyst', item: 'amethyst_shard', colour: 0x9a5cc6 },
  resin: { name: 'Resin', item: 'resin_brick', colour: 0xfc7812 },
};
/** The colour a trim shows in on a piece of armor. */
export function trimColour(material: string, armor: string): number {
  const m = TRIM_MATERIALS[material];
  return m ? (m.on === armor ? m.dark! : m.colour) : 0xffffff;
}
export const trimTemplate = (pattern: string): string => `blockbound:${pattern}_armor_trim_smithing_template`;
