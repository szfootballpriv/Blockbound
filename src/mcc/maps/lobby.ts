import { GAME_IDS, GAMES, type GameId } from '../games';
import { Canvas, dice, hills } from './Canvas';

const Y = 80;
/** The look of each game's gate: frame, floor, light, and colour of its name. */
const LOOK: Record<GameId, { frame: string; floor: string; back: string; word: string; short: string }> = {
  battle_box: { frame: 'red_wool', floor: 'red_terracotta', back: 'white_wool', word: 'red_wool', short: 'BOX' },
  parkour_tag: { frame: 'lime_wool', floor: 'lime_terracotta', back: 'moss_block', word: 'lime_wool', short: 'TAG' },
  sky_battle: { frame: 'light_blue_wool', floor: 'light_blue_terracotta', back: 'white_stained_glass', word: 'white_wool', short: 'SKY' },
  parkour_warrior: { frame: 'orange_wool', floor: 'orange_terracotta', back: 'yellow_wool', word: 'orange_wool', short: 'RUN' },
  tgttos: { frame: 'yellow_wool', floor: 'yellow_terracotta', back: 'hay_block', word: 'yellow_wool', short: 'TGT' },
  survival_games: { frame: 'dark_oak_planks', floor: 'podzol', back: 'spruce_planks', word: 'orange_wool', short: 'SG' },
  hole_in_the_wall: { frame: 'magenta_wool', floor: 'magenta_terracotta', back: 'slime_block', word: 'magenta_wool', short: 'WALL' },
};

/** A round island in the sky: a plaza with a fountain of light, and seven gates in a half circle, in the order of the games. */
export function drawLobby(c: Canvas): void {
  c.biome = () => 'cherry_grove';
  const R = 37, green = (x: number, _y: number, z: number) => (Math.hypot(x, z) > R - 2 ? 'moss_block' : 'grass_block');
  c.isle(0, Y, 0, R + 4, green, 'dirt', (x, y, z) => (dice(x, y, z, 1) < 0.5 ? 'stone' : dice(x, y, z, 2) < 0.6 ? 'calcite' : 'andesite'), 4, 0.62);
  // The plaza in rings.
  c.disc(0, Y, 0, 24, (x, _y, z) => { const d = Math.hypot(x, z); return d < 6 ? 'polished_diorite' : d < 7 ? 'dark_prismarine' : d < 15 ? ((x + z) & 1 ? 'smooth_stone' : 'polished_andesite') : d < 16 ? 'dark_prismarine' : (x + z) % 3 === 0 ? 'stone_bricks' : 'polished_andesite'; });
  // The middle: water round a crystal.
  c.disc(0, Y + 1, 0, 4, 'polished_diorite', 3); c.disc(0, Y + 1, 0, 3, 'water'); c.disc(0, Y, 0, 3, 'sea_lantern');
  c.pillar(0, Y + 1, Y + 6, 0, (_x, y) => (y < Y + 4 ? 'amethyst_block' : 'purple_stained_glass'));
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) c.pillar(x, Y + 1, Y + 3 + (x + z > 0 ? 1 : 0), z, 'amethyst_block');
  c.set(0, Y + 7, 0, 'glowstone');
  // Seven gates.
  GAME_IDS.forEach((g, i) => {
    const l = LOOK[g], a = Math.PI + (i + 0.5) * Math.PI / 7 * 1.0 + 0, cx = Math.round(Math.cos(a) * 27), cz = Math.round(Math.sin(a) * 27);
    const ux = Math.cos(a), uz = Math.sin(a), px = -uz, pz = ux;
    const at = (o: number, s: number): [number, number] => [Math.round(ux * o + px * s), Math.round(uz * o + pz * s)];
    c.disc(cx, Y, cz, 4.6, l.floor);
    c.disc(cx, Y, cz, 3, 'smooth_quartz', 2);
    c.disc(cx, Y, cz, 1.2, 'glowstone');
    // A wall behind it with its colours, and a roof beam.
    for (let s = -5; s <= 5; s += 0.5) for (let y = 1; y <= 9; y++) { const [x, z] = at(32.5, s), rim = Math.abs(s) > 4.2 || y === 9; c.set(x, Y + y, z, rim ? l.frame : y === 8 ? 'smooth_quartz' : l.back); if (rim) { const [x2, z2] = at(31.6, s); if (y === 9 || Math.abs(s) >= 4.8) c.set(x2, Y + y, z2, l.frame); } }
    for (const s of [-4.6, 4.6]) { const [x, z] = at(30, s); c.pillar(x, Y + 1, Y + 2, z, 'polished_blackstone_brick_wall'); c.set(x, Y + 3, z, 'lantern'); }
    c.mark('pad', cx, Y + 1, cz, { of: i, tag: g, yaw: Math.atan2(ux, uz) });
    c.mark('wait', cx, Y + 1, cz, { of: i, tag: g, yaw: Math.atan2(ux, uz) });
    c.mark('sign', Math.round(ux * 30), Y + 6, Math.round(uz * 30), { of: i, tag: GAMES[g].name });
  });
  // The south: a stand to look from, trees and flowers.
  for (let k = 0; k < 4; k++) for (let a = 0.18; a < 0.82; a += 0.008) { const r = 27 + k, x = Math.round(Math.cos(a * Math.PI) * r), z = Math.round(Math.sin(a * Math.PI) * r); for (let y = 1; y <= k; y++) c.set(x, Y + y, z, 'stripped_cherry_log'); c.set(x, Y + k + 1, z, k % 2 ? 'cherry_slab' : 'birch_slab'); }
  for (const [x, z, h] of [[-22, 4, 6], [22, 4, 6], [-30, 8, 5], [31, 8, 5], [-12, 33, 5], [13, 33, 6]]) if (c.at(x, Y, z)) { c.set(x, Y, z, 'grass_block'); c.tree(x, Y + 1, z, 'cherry', h, 3.3); }
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    if (c.at(x, Y + 1, z) || c.at(x, Y, z) === 0 || Math.hypot(x, z) < 24.6) continue;
    const r = dice(x, 9, z, 6);
    if (hills(x, z, 5, 3) > 0.5 && r < 0.4 && Math.hypot(x, z) > 26) { const under = c.at(x, Y, z); if (under) c.set(x, Y + 1, z, r < 0.12 ? 'pink_petals' : r < 0.22 ? 'short_grass' : r < 0.27 ? 'pink_tulip' : r < 0.31 ? 'white_tulip' : 'short_grass'); }
  }
  for (const [x, z] of [[-2, 14], [0, 14], [2, 14], [-1, 16], [1, 16]]) c.mark('spawn', x, Y + 1, z, { yaw: 0 });
}
