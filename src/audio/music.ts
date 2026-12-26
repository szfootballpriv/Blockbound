// Written by tools/sounds/music.py; do not edit.
/** The music of the game: all of it CC0, credits in docs/AUDIO_CREDITS.md. */
export interface Piece { id: string; title: string; author: string; group: 'overworld' | 'nether' | 'menu' | 'disc' | 'end' | 'dragon'; seconds: number }
export const MUSIC: readonly Piece[] = [
  { id: 'first_light_particles', title: 'First Light Particles', author: 'Yoiyami', group: 'overworld', seconds: 131.8 },
  { id: 'yoiyami_core_theme', title: 'Yoiyami Core Theme', author: 'Yoiyami', group: 'overworld', seconds: 234.6 },
  { id: 'simple_piano', title: 'Simple Piano with Electric Melody', author: 'Tozan', group: 'overworld', seconds: 178.1 },
  { id: 'dreamlike_state', title: 'Dreamlike State', author: 'Tarush Singhal', group: 'overworld', seconds: 170.0 },
  { id: 'midnights_dream', title: 'A Midnight\'s Dream', author: 'Tsorthan Grove', group: 'overworld', seconds: 112.5 },
  { id: 'winged_forest', title: 'The Winged Forest', author: 'Tsorthan Grove', group: 'overworld', seconds: 187.3 },
  { id: 'starfield_dreams', title: 'Starfield Dreams', author: 'congusbongus', group: 'overworld', seconds: 194.3 },
  { id: 'calm_piano', title: 'Calm Piano 1 (Vaporware)', author: 'cynicmusic', group: 'overworld', seconds: 161.3 },
  { id: 'dark_ambient_drone', title: 'Dark Ambient Drone', author: 'Tsorthan Grove', group: 'nether', seconds: 210.1 },
  { id: 'deeper_caverns', title: 'The Deeper Caverns', author: 'Tsorthan Grove', group: 'nether', seconds: 192.4 },
  { id: 'refraction', title: 'Crystal Caverns: Refraction', author: 'Tsorthan Grove', group: 'nether', seconds: 160.2 },
  { id: 'streets', title: 'Background Drones Vol 2: Streets', author: 'Tsorthan Grove', group: 'nether', seconds: 178.1 },
  { id: 'celestial_peace', title: 'The Chamber of Celestial Peace', author: 'Tsorthan Grove', group: 'menu', seconds: 208.0 },
  { id: 'calm_track', title: 'Calm Track', author: 'pmiller', group: 'menu', seconds: 200.0 },
  { id: 'day_jobs', title: 'Day Jobs', author: 'Holizna', group: 'disc', seconds: 137.2 },
  { id: 'boredom', title: 'Boredom', author: 'Holizna', group: 'disc', seconds: 170.4 },
  { id: 'pixel_party', title: 'Pixel Party', author: 'Holizna', group: 'disc', seconds: 111.9 },
  { id: 'far_shore', title: 'The Far Shore', author: 'BLOCKBOUND (played by tools/sounds/compose.py)', group: 'end', seconds: 231.2 },
  { id: 'last_wing', title: 'Last Wing', author: 'BLOCKBOUND (played by tools/sounds/compose.py)', group: 'dragon', seconds: 135.6 },
];
