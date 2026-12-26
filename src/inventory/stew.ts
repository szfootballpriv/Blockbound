/** What a small flower puts into a stew: the effect and for how many ticks (vanilla SuspiciousEffectHolder). */
export const STEW_FLOWERS: Readonly<Record<string, readonly [effect: string, ticks: number]>> = Object.fromEntries(([
  ['allium', 'fire_resistance', 60], ['azure_bluet', 'blindness', 220], ['blue_orchid', 'saturation', 7], ['dandelion', 'saturation', 7], ['golden_dandelion', 'saturation', 7],
  ['cornflower', 'jump_boost', 100], ['lily_of_the_valley', 'poison', 220], ['oxeye_daisy', 'regeneration', 140], ['poppy', 'night_vision', 100], ['torchflower', 'night_vision', 100],
  ['red_tulip', 'weakness', 140], ['orange_tulip', 'weakness', 140], ['white_tulip', 'weakness', 140], ['pink_tulip', 'weakness', 140], ['wither_rose', 'wither', 140],
  ['open_eyeblossom', 'blindness', 220], ['closed_eyeblossom', 'nausea', 140],
] as const).map(([f, e, t]) => [`blockbound:${f}`, [e, t]] as const));
