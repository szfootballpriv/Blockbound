import { type Canvas, dice, mix, type Paint } from './Canvas';
import { Court, only } from './arena';

/**
 * A jungle ravine: nine giant trees with decks on three levels, bridges from
 * one to the next, a dry river bed below, a fallen trunk one runs through,
 * ruins, and a cave under the bank.
 */
export function drawCanopy(c: Canvas): void {
  c.biome = () => 'jungle';
  const o = new Court(c, 30, 30), ruin = mix('mossy_stone_bricks', 5, 'stone_bricks', 3, 'cracked_stone_bricks', 2, 'mossy_cobblestone', 2), earth = mix('dirt', 5, 'coarse_dirt', 2, 'rooted_dirt', 1);
  o.frame({
    floor: mix('grass_block', 8, 'moss_block', 3, 'podzol', 1), under: (x, h, z) => (h > -4 ? earth(x, h, z) : 'stone'), high: 13, trim: 'mossy_stone_bricks',
    wall: (x, h, z) => { const n = dice(Math.floor((x + z) / 3), Math.floor(h / 3), 7, 2); return dice(x, h, z, 4) < 0.16 ? 'moss_block' : n < 0.3 ? 'mossy_cobblestone' : n < 0.55 ? 'andesite' : 'stone'; },
    room: ruin, roomFloor: 'jungle_planks', roof: 'jungle_planks', light: 'shroomlight', runs: [[-9, -27], [9, -27], [-28, -28], [28, -28]],
  });
  // --- The lie of the land --------------------------------------------------------------------------
  const river = (x: number) => 6 * Math.sin(x / 9) + 1, H = (x: number, z: number): number => {
    if (z > 26 && Math.abs(x) < 12) return 0;
    const d = Math.abs(z - river(x)), deep = Math.max(-4, Math.ceil(d - 7));
    if (deep < 0) return deep;
    const hill = Math.max(5.5 - Math.hypot(x + 9, z + 29) * 0.0 - Math.hypot((x - 24) * 0.8, z + 8) * 0.75, 6 - Math.hypot(x + 26, (z - 24) * 0.9) * 0.7, 4.6 - Math.hypot(x - 11, z - 25) * 0.8);
    return Math.max(0, Math.min(5, Math.floor(hill)));
  };
  o.box(-30, -5, -30, 30, 6, 30, (x, h, z) => {
    const top = H(x, z);
    if (h > top) return h <= 0 ? 'air' : null;
    if (top < 0) return h === top ? (top === -4 ? mix('gravel', 4, 'sand', 3, 'clay', 2, 'mossy_cobblestone', 1)(x, h, z) : mix('coarse_dirt', 3, 'moss_block', 3, 'grass_block', 3)(x, h, z)) : earth(x, h, z);
    return h < 1 && top === 0 ? null : h === top ? mix('grass_block', 6, 'moss_block', 3)(x, h, z) : earth(x, h, z);
  });
  const g = (x: number, z: number) => H(x, z);
  // --- A cave from the river bed to the north and one to the south --------------------------------------
  const cave = (x0: number, z0: number, x1: number, z1: number) => { o.box(x0 - 1, -5, z0, x1 + 1, 0, z1, (x, h, z) => (o.there(x, h, z) === 0 ? null : h === -5 ? 'moss_block' : h === 0 ? null : 'stone')); o.box(x0, -4, z0, x1, -2, z1, 'air'); };
  cave(-27, -24, -24, -2); cave(-27, -24, -6, -21); cave(-16, -16, -13, -2); cave(-16, -21, -13, -15);
  o.flight(-5, -5, -24, 'east', 5, 'mossy_stone_brick', { wide: 3, under: 'stone' });
  cave(14, 9, 17, 27); cave(14, 24, 24, 27); o.flight(25, -5, 24, 'east', 5, 'mossy_stone_brick', { wide: 3, under: 'stone' });
  for (const [x, z] of [[-26, -10], [-26, -18], [-20, -22], [-12, -23], [-15, -12], [15, 14], [15, 20], [20, 26]]) { o.set(x, -2, z, 'glow_lichen'); o.set(x, -1, z, 'shroomlight'); }

  // --- Trees as big as houses ------------------------------------------------------------------------------
  const giant = (x: number, z: number, decks: readonly number[], r: number, turn: number, top: number) => {
    const from = Math.min(g(x - 2, z - 2), g(x + 2, z + 2), g(x - 2, z + 2), g(x + 2, z - 2)) - 1;
    o.ball(x, top, z, r + 2.5, (bx, by, bz) => (by < top - 1 || dice(bx, by, bz, 5) < 0.1 ? null : 'persistent_jungle_leaves'), 0.55);
    for (const [a, b] of [[4, 2], [-4, -2], [2, -4], [-2, 4]]) o.ball(x + a, top - 1, z + b, 3.4, (bx, by, bz) => (dice(bx, by, bz, 6) < 0.12 ? null : 'persistent_jungle_leaves'), 0.5);
    for (const h of decks) o.disc(x, h, z, r, (bx, _h, bz) => (Math.hypot(bx - x, bz - z) > r - 1 ? 'stripped_jungle_log' : (bx + bz) % 5 === 0 ? 'spruce_planks' : 'jungle_planks'));
    o.disc(x, from, z, 2.4, 'jungle_wood'); for (let h = from; h <= top; h++) o.disc(x, h, z, h < 2 ? 2.9 : 2.3, 'jungle_wood');
    // Steps on one side after the other, from deck to deck.
    let h = g(x, z); if (h < 0) h = g(x - 3, z + 3);
    decks.forEach((d, i) => {
      const side = (turn + i) % 4, lo = i ? decks[i - 1] : Math.max(0, Math.min(g(x - 3, z + 3), g(x + 3, z - 3), g(x + 3, z + 3), g(x - 3, z - 3))), n = d - lo, k = -Math.floor(n / 2);
      if (side === 0) o.flight(x + k, lo, z + 3, 'east', n, 'jungle', { wide: 1 }); else if (side === 1) o.flight(x + 3, lo, z - k, 'north', n, 'jungle', { wide: 1 });
      else if (side === 2) o.flight(x - k, lo, z - 3, 'west', n, 'jungle', { wide: 1 }); else o.flight(x - 3, lo, z + k, 'south', n, 'jungle', { wide: 1 });
    });
    for (const d of decks) for (const [a, b] of [[r - 1, 1], [-r + 1, -1], [1, -r + 1]]) if (o.there(Math.round(x + a), d, Math.round(z + b)) !== 0) { o.set(Math.round(x + a), d + 1, Math.round(z + b), 'jungle_fence'); o.set(Math.round(x + a), d + 2, Math.round(z + b), 'lantern'); }
  };
  /** A bridge from deck to deck; here and there a plank is missing. */
  const rope = (x0: number, z0: number, x1: number, z1: number, h: number, gap = 0) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)), flat = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + (x1 - x0) * i / n), z = Math.round(z0 + (z1 - z0) * i / n);
      for (const w of [0, 1]) { const bx = flat ? x : x + w, bz = flat ? z + w : z; if ((gap && i > 1 && i < n - 1 && i % gap === 0 && i !== 0) || o.there(bx, h, bz) !== 0) continue; o.set(bx, h, bz, i % 2 ? 'spruce_planks' : 'jungle_planks'); }
    }
  };
  giant(0, 0, [6, 11, 16], 6, 0, 24); giant(1, -20, [6, 11], 4.6, 2, 19); giant(20, -21, [6, 11, 16], 5, 1, 23); giant(-19, -19, [6, 11], 5, 0, 20);
  giant(22, 0, [6, 11], 4.6, 3, 19); giant(-22, 3, [6, 11, 16], 5, 1, 24); giant(19, 18, [6, 11], 5, 2, 19); giant(-19, 20, [6, 11], 4.8, 3, 20); giant(-1, 18, [6, 11, 16], 4.6, 1, 22);
  rope(0, -6, 1, -16, 6); rope(5, 0, 18, 0, 6, 4); rope(-20, -15, -21, -1, 6); rope(14, 18, 3, 18, 6, 3); rope(-15, 20, -5, 19, 6); rope(20, -17, 21, -4, 6, 5);
  rope(-5, 1, -18, 3, 11); rope(-15, -19, -3, -20, 11, 4); rope(5, -20, 16, -21, 11); rope(22, 4, 20, 14, 11); rope(-20, 7, -19, 16, 11, 4); rope(0, 5, -1, 14, 11); rope(4, -4, 17, -17, 11);
  rope(0, 5, -1, 14, 16, 3); rope(-5, 2, -18, 4, 16, 5); rope(4, -3, 16, -19, 16);

  // --- A fallen trunk over the river, open at both ends ------------------------------------------------------
  for (let z = -10; z <= 12; z++) for (let x = -14; x <= -8; x++) for (let h = 0; h <= 5; h++) { const r = Math.hypot(x + 11, h - 2.5); if (r < 3.1) o.set(x, h, z, r < 2.1 ? 'air' : h === 5 && dice(x, h, z) < 0.5 ? 'moss_block' : 'jungle_wood'); }
  o.box(-12, 4, -2, -10, 5, 0, 'air'); o.box(-14, 1, 3, -13, 2, 4, 'air');
  for (const [x, z, h] of [[-13, 14, 2], [-11, 15, 3], [-9, 14, 4]]) { o.box(x, 1, z, x, h, z, 'mossy_cobblestone'); }
  // --- Ruins: a stepped temple with a passage through it, and a broken hall --------------------------------
  const tx = 11, tz = 9;
  for (let i = 0; i < 5; i++) o.box(tx - 6 + i, 1 + i, tz - 5 + i, tx + 6 - i, 1 + i, tz + 5 - i, ruin);
  o.box(tx - 6, -4, tz - 5, tx + 6, 0, tz + 5, (x, h, z) => (o.there(x, h, z) === 0 ? ruin(x, h, z) : null));
  o.box(tx - 6, 1, tz - 1, tx + 6, 3, tz + 1, 'air'); o.box(tx - 1, 1, tz - 5, tx + 1, 3, tz + 5, 'air'); o.box(tx, 4, tz, tx, 5, tz, 'air'); o.ladder(tx, tz, 'south', 1, 5); o.box(tx, 1, tz - 1, tx, 5, tz - 1, 'chiseled_stone_bricks');
  for (const [a, b] of [[-3, -3], [3, 3], [3, -3], [-3, 3]]) { o.box(tx + a, 6 - 3, tz + b, tx + a, 7, tz + b, 'mossy_stone_bricks'); o.set(tx + a, 8, tz + b, 'shroomlight'); }
  o.house({ at: [-9, -16, -3, -8], floors: 1, tall: 4, wall: (x, h, z) => (dice(x, h, z, 8) < 0.14 && h > 1 ? 'air' : ruin(x, h, z)), post: 'chiseled_stone_bricks', floor: 'mossy_stone_bricks', open: 1, kind: 'mossy_stone_brick', up: [[-8, -9, 'north']], doors: [['south', -6], ['south', -5], ['north', -6], ['west', -12], ['east', -12], ['east', -11]] });
  o.posts([[-2, -13, 6], [-10, -18, 6]], 'chiseled_stone_bricks', 'mossy_stone_bricks');
  // --- Mushrooms as tall as people: a way up without steps ----------------------------------------------------
  o.posts([[7, -14, 2], [9, -12, 3], [11, -14, 4], [13, -16, 5], [9, -8, 3], [6, -10, 4], [4, -8, 5]], 'red_mushroom_block', 'mushroom_stem');
  o.posts([[-27, 11, 2], [-25, 10, 4], [-26, 8, 5], [-9, 20, 2], [-10, 22, 3], [-12, 24, 4], [-13, 21, 5], [8, 20, 3], [7, 22, 4], [5, 21, 5]], 'brown_mushroom_block', 'mushroom_stem');
  for (const [x, z] of [[9, -12], [-10, 22]]) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) o.set(x + a, 3, z + b, x > 0 ? 'red_mushroom_block' : 'brown_mushroom_block');
  // Stones in the river, and green of all kinds.
  for (const [x, z, h] of [[6, 7, -2], [10, 2, -3], [-5, -4, -2], [-28, -4, -2], [26, 4, -2], [-17, -7, -3], [28, 8, -3]]) if (o.there(x, -3, z) === 0) { o.box(x, -4, z, x + 1, h, z + 1, 'mossy_cobblestone'); }
  for (const [x, z] of [[12, -27], [-14, -28], [28, -12], [-28, 12], [-8, 27], [27, 22], [12, -5], [5, 26]]) { const h = g(x, z); if (h >= 0) o.ball(x, h + 1, z, 1.7, only('persistent_jungle_leaves', (bx, by, bz) => (bx === x && bz === z) || dice(bx, by, bz, 3) < 0.85)); } // (never hollow in the middle)
  const plants: Paint[] = []; void plants;
  for (let z = -30; z <= 27; z++) for (let x = -30; x <= 30; x++) { const h = g(x, z); if (h > -4) o.scatter(x, z, x, z, h + 1, 7, ['short_grass', 'fern', 'short_grass', 'blue_orchid', 'fern']); }
  // --- The forest beyond -------------------------------------------------------------------------------------
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const z = -30 + i * 10 + Math.floor(dice(i, s, 1) * 4), x = s * (37 + Math.floor(dice(i, s, 2) * 5)), h = 18 + Math.floor(dice(i, s, 3) * 9); for (let k = -2; k < h; k++) o.disc(x, k, z, 1.6, 'jungle_wood'); o.ball(x, h, z, 6, 'persistent_jungle_leaves', 0.5); o.ball(x - s * 2, h - 5, z + 3, 3.5, 'persistent_jungle_leaves', 0.5); }
  for (let i = 0; i < 5; i++) { const x = -28 + i * 14; if (Math.abs(x) < 10) continue; const h = 17 + Math.floor(dice(i, 4, 3) * 8); for (let k = -2; k < h; k++) o.disc(x, k, 36, 1.6, 'jungle_wood'); o.ball(x, h, 36, 5, 'persistent_jungle_leaves', 0.5); }
}
