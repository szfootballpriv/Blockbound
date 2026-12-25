import type { ArmorSlot } from '../../inventory/items';

/**
 * What the armor trims look like (drawn for this game; each goes with what
 * it is called). Fronts are the same on both sides: a row begins in the
 * middle and ends at the edge. `#` bright, `+` softer, `-` faint, `.` none.
 * The back is the same; the sides carry the pattern on from the edge.
 */
interface Marks {
  /** The front of the breastplate, twelve rows; of the helmet, from the brow down. */
  chest: string[]; head: string[];
  /** Round a sleeve from the shoulder down, and round a trouser leg; and a boot from its rim down. */
  arm: string[]; leg: string[]; foot: string[];
  /** The middle of the top of the head: a crest of so many texels to each side. */
  crest?: number;
}
const MARKS: Record<string, Marks> = {
  sentry: { chest: ['...#', '..##', '....', '....', '#+..', '#+..', '....', '....', '....', '####', '#+#+', '....'], head: ['####', '+..#', '...#'], arm: ['####', '#..#', '####'], leg: ['....', '....', '....', '.##.', '.##.', '.##.'], foot: ['####', '....', '#+..'] },
  dune: { chest: ['....', '...#', '..#+', '.#+.', '#+.#', '+.#+', '.#+.', '#+..', '....', '+#+#', '####', '....'], head: ['#..+', '##.+', '+###'], arm: ['#..#', '.##.', '#..#', '.##.'], leg: ['....', '#..#', '.##.', '....', '#..#', '.##.'], foot: ['#+#+', '....', '.##.'], crest: 1 },
  coast: { chest: ['####', '+..#', '....', '....', '.##.', '#..#', '+..+', '....', '....', '.##.', '#..#', '++++'], head: ['.##.', '#..#', '+..+'], arm: ['.##.', '#..#', '++++'], leg: ['....', '....', '.##.', '#..#', '++++'], foot: ['.#.#', '####'] },
  wild: { chest: ['..#.', '.#..', '#..#', '..#.', '.#..', '#..#', '..#.', '.#..', '#...', '....', '#.#.', '.#.#'], head: ['#.#.', '.#.#', '...#', '...#'], arm: ['#..#', '.#..', '..#.', '...#'], leg: ['.#..', '..#.', '...#', '.#..', '..#.', '...#'], foot: ['.#.#', '#.#.'], crest: 1.6 },
  ward: { chest: ['#..#', '#.#+', '##+.', '#.##', '#.#+', '##+.', '#.##', '#.#+', '##+.', '+...', '....', '####'], head: ['..##', '.##+', '#..#', '...#', '..#+'], arm: ['####', '+##+', '.##.', '.++.'], leg: ['####', '.##.', '+##+', '.##.', '.++.'], foot: ['#..#', '####', '.++.'], crest: 2 },
  eye: { chest: ['....', '....', '..++', '###.', '..+#', '#.+#', '#.+#', '..+#', '###.', '..++', '....', '++++'], head: ['###.', '..+#', '#.+#', '###.'], arm: ['.##.', '#++#', '.##.'], leg: ['....', '....', '.##.', '#++#', '.##.'], foot: ['....', '.##.', '#++#'] },
  vex: { chest: ['...#', '...#', '..##', '..#+', '.#+.', '#+..', '.#+.', '#.#.', '...#', '....', '....', '#+..'], head: ['...#', '..##', '+.#+', '#...'], arm: ['#...', '##..', '+##.', '..##'], leg: ['....', '#..#', '##.#', '+#..', '..#.'], foot: ['#...', '.##.', '...#'], crest: 0.6 },
  tide: { chest: ['#..#', '#..#', '#.##', '###+', '#+..', '#...', '#...', '#...', '+...', '..#.', '##.#', '.+##'], head: ['#..#', '#.##', '##+.', '#...'], arm: ['..#.', '##.#', '.+##'], leg: ['....', '..#.', '##.#', '....', '..#.', '##.#'], foot: ['.#.#', '#+#+'], crest: 0.6 },
  spire: { chest: ['#...', '#...', '##..', '#+..', '##..', '#+..', '##.#', '#+.#', '##.#', '####', '+#+#', '....'], head: ['#..#', '##.#', '#+..', '#...'], arm: ['.##.', '.##.', '####'], leg: ['.##.', '.##.', '.#+.', '.##.', '####'], foot: ['.##.', '####'], crest: 0.6 },
  wayfinder: { chest: ['....', '#...', '#...', '#+..', '##.#', '####', '##.#', '#+..', '#...', '#...', '....', '#.#.'], head: ['#...', '##.#', '####', '+...'], arm: ['.##.', '####', '.##.', '....', '#..#'], leg: ['....', '.##.', '####', '.##.'], foot: ['#..#', '.##.'], crest: 0.6 },
  shaper: { chest: ['####', '#..+', '#...', '#...', '#...', '....', '..##', '..#+', '..##', '....', '####', '+.+.'], head: ['####', '#..#', '#...'], arm: ['####', '+..+', '####', '+..+'], leg: ['####', '....', '#..#', '#..#', '####'], foot: ['####', '#..#'] },
  silence: { chest: ['##.#', '+#.#', '.##+', '#.##', '##.#', '+#..', '.###', '#+.#', '##.#', '+##+', '..##', '####'], head: ['##.#', '+###', '...#', '#..#', '+.##'], arm: ['####', '#.#.', '.#.#', '####', '+..+'], leg: ['##.#', '#.##', '.##.', '##.#', '#.##', '+..+'], foot: ['####', '#.#.', '+#+#'], crest: 2.6 },
  raiser: { chest: ['...#', '...#', '..+#', '..##', '.+##', '.#.#', '+#.#', '#..#', '#...', '....', '####', '....'], head: ['...#', '..+#', '.+#.', '.#..'], arm: ['####', '....', '+..+', '####'], leg: ['#..#', '#..#', '+##+', '.##.'], foot: ['#..#', '+##+'] },
  host: { chest: ['.###', '.#.+', '.#..', '.###', '...#', '#..#', '#..#', '...#', '.###', '.#..', '.###', '....'], head: ['.###', '.#.#', '...#'], arm: ['####', '#..#', '#..#', '####'], leg: ['....', '####', '#..#', '#..#', '####'], foot: ['####', '....', '+..+'], crest: 1 },
  flow: { chest: ['..##', '.#+.', '#+.#', '#.#+', '#.+.', '+#..', '..##', '##.+', '..#.', '.#+.', '#+.#', '..##'], head: ['.##+', '#..#', '#.#+', '....'], arm: ['.##.', '#..#', '#.##', '.#..'], leg: ['....', '.##.', '#..#', '#.#.', '+#..'], foot: ['.##+', '#..#'], crest: 1.6 },
  bolt: { chest: ['..##', '..##', '.##.', '.##.', '####', '..##', '.##.', '.#+.', '##..', '#+..', '....', '#..#'], head: ['..##', '.##.', '####', '.#..'], arm: ['..##', '.##.', '####', '.##.', '##..'], leg: ['..##', '.##.', '####', '.##.', '##..'], foot: ['#..#', '####'], crest: 0.6 },
};
const GLOW: Record<string, number> = { '#': 1, '+': 0.75, '-': 0.5 };
/** From which row of its part a piece begins, as the eye sees it. */
const FROM: Record<ArmorSlot, number> = { head: 0, chest: 0, legs: 1, feet: 7 };

/** How bright a trim is at a texel, or null when it is not one of these. `mid`: how far from the middle of the face, from 0.5 on. */
export function markAt(pattern: string, slot: ArmorSlot, part: string, face: string, u: number, v: number, w: number, waist: boolean): number | null {
  const m = MARKS[pattern];
  if (!m) return null;
  const mid = Math.abs(u - (w - 1) / 2);
  if (face === 'top') return slot === 'head' && m.crest && mid < m.crest ? (v % 2 ? 0.8 : 1) : 0;
  if (face === 'bottom') return 0;
  if (slot === 'legs' && part === 'body') return waist ? (u % 2 ? 0.75 : 1) : 0;
  const rows = slot === 'head' ? m.head : slot === 'legs' ? m.leg : slot === 'feet' ? m.foot : part === 'body' ? m.chest : m.arm, row = rows[v - FROM[slot]];
  if (!row) return 0;
  if (slot !== 'head' && part !== 'body') return GLOW[row[u % 4]] ?? 0; // sleeves and legs: all the way round
  // The back is drawn like the front; round a side the pattern runs on from the front's edge, and comes back to the back's.
  return GLOW[row[face === 'front' || face === 'back' ? Math.min(3, Math.floor(mid)) : 3 - Math.min(3, Math.round((w - 1) / 2 - mid))]] ?? 0;
}
export const MARKED = Object.keys(MARKS);
