/**
 * Music discs. The pieces on them were written for this game: they share
 * the item names of Java Edition, not its music.
 */
export interface Disc { item: string; title: string; seconds: number }
export const DISCS: readonly Disc[] = [
  { item: 'blockbound:music_disc_pigstep', title: 'Gilded Hall', seconds: 128 },
  { item: 'blockbound:music_disc_tears', title: 'Pale Drifters', seconds: 144 },
  { item: 'blockbound:music_disc_lava_chicken', title: 'Hot Feathers', seconds: 96 },
];
export const discOf = (item: string): Disc | undefined => DISCS.find((d) => d.item === item);
