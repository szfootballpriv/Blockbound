import { mix32 } from '../world/gen/random';

/**
 * The writing on an enchanting table: an alphabet of its own for this game,
 * 26 signs of 5x7 pixels. The offers are written in it, and its signs drift
 * from the bookshelves to the table.
 */
const SIGNS = `
#...# .###. ##... ..#.. #.#.# ..##. #...# #.... .#.#. ####. ..#.. #...# .#... ...#. ##.## .#.#. #.... .##.. #..#. ..#.. .#... #.#.. ###.. ..#.. #.... ...##
#..#. #...# .#..# .#.#. #.#.# .#... .#.#. #.### ..... #..#. ..#.. ##..# .###. ..#.. .#.#. ##### ##... #..#. #.#.. .###. .#.#. #.#.. #...# .#.#. .#..# ..#..
#.#.. #.#.# ..##. #...# ..... .#... ..#.. #..#. ##### ...#. .###. #.#.# .#..# .#... ..#.. .#.#. #.#.. ...#. ##... #.#.# .##.# ..### ..##. #.#.# ..##. .#...
##... #...# ..... ..#.. ##### ####. ..#.. ###.. ..#.. .###. #.#.# #...# .#.#. ##### ..#.. ..... #.... .#### #.#.# ..#.. .#... ..#.. .#... #...# .##.. #####
#.#.. .###. .###. .#.#. ..#.. ...#. .#.#. ..#.. #.#.# .#... ..#.. ##### .##.. ..#.. .#.#. ##### #.##. .#... #..#. ..#.. ##### #.#.. .#.#. .###. #..#. ..#..
#..#. ..#.. #...# #...# ..#.. #..#. #...# .#.#. #...# .#... .#.#. ..... .#... .#.#. #...# #...# #..#. #.... ..#.. .#.#. ....# #.#.. #...# ..#.. ..#.# .#..#
#...# .###. ##.## ##.## .###. .##.. ##.## #...# .###. ####. #...# #...# ####. #...# ##### .###. .##.. ####. .##.. #...# .###. .##.# .###. .###. ##... ##.#.
`.trim().split('\n').map((l) => l.split(' '));
export const RUNES: readonly (readonly string[])[] = Array.from({ length: 26 }, (_, i) => SIGNS.map((row) => row[i]));

/** Words written in runes, the same for the same number: signs by index, -1 for the gaps between words. */
export function runeWords(seed: number, most: number): number[] {
  let s = seed | 0;
  const next = (n: number) => { s = mix32(s + 0x9e3779b9); return s % n; };
  const out: number[] = [];
  for (let w = 3 + next(2); w > 0; w--) {
    const n = 3 + next(6);
    if (out.length + n + 1 > most) break;
    if (out.length) out.push(-1);
    for (let i = 0; i < n; i++) out.push(next(26));
  }
  return out;
}
