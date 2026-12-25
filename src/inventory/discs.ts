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
  // Stage 10: found in structures.
  { item: 'blockbound:music_disc_13', title: 'Tsorthan Grove - Dark Ambient Drone', piece: 'dark_ambient_drone', seconds: 210 },
  { item: 'blockbound:music_disc_cat', title: 'pmiller - Calm Track', piece: 'calm_track', seconds: 200 },
  { item: 'blockbound:music_disc_otherside', title: 'Tsorthan Grove - The Chamber of Celestial Peace', piece: 'celestial_peace', seconds: 208 },
  { item: 'blockbound:music_disc_relic', title: 'congusbongus - Starfield Dreams', piece: 'starfield_dreams', seconds: 194 },
  { item: 'blockbound:music_disc_5', title: 'Tsorthan Grove - The Deeper Caverns', piece: 'deeper_caverns', seconds: 192 },
  { item: 'blockbound:music_disc_precipice', title: 'Tsorthan Grove - Crystal Caverns: Refraction', piece: 'refraction', seconds: 160 },
  { item: 'blockbound:music_disc_creator', title: 'Yoiyami - First Light Particles', piece: 'first_light_particles', seconds: 132 },
  { item: 'blockbound:music_disc_creator_music_box', title: 'Tozan - Simple Piano with Electric Melody', piece: 'simple_piano', seconds: 178 },
  { item: 'blockbound:music_disc_bounce', title: 'Tsorthan Grove - Background Drones Vol 2: Streets', piece: 'streets', seconds: 178 },
  { item: 'blockbound:music_disc_flurry', title: 'Tsorthan Grove - The Winged Forest', piece: 'winged_forest', seconds: 187 },
];
export const discOf = (item: string): Disc | undefined => DISCS.find((d) => d.item === item);
