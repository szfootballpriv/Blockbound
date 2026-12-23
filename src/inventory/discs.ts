/**
 * Music discs. They share the item names of Java Edition, not its music: on
 * them are pieces by Holizna, given to the public domain (see
 * docs/AUDIO_CREDITS.md). `piece` is the id in src/audio/music.ts.
 */
export interface Disc { item: string; title: string; piece: string; seconds: number }
export const DISCS: readonly Disc[] = [
  { item: 'blockbound:music_disc_pigstep', title: 'Holizna - Day Jobs', piece: 'day_jobs', seconds: 137 },
  { item: 'blockbound:music_disc_tears', title: 'Holizna - Boredom', piece: 'boredom', seconds: 170 },
  { item: 'blockbound:music_disc_lava_chicken', title: 'Holizna - Pixel Party', piece: 'pixel_party', seconds: 112 },
];
export const discOf = (item: string): Disc | undefined => DISCS.find((d) => d.item === item);
