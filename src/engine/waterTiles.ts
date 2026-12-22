import type { Random } from '../world/gen/random';
import { armorPixel } from './armorShapes';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

const S = 16;
/** Frames of the swaying seagrass, as ANIMATIONS in tiles.ts counts them. */
const FRAMES = 12;

/** One blade: where it is rooted, how tall it grows, how far it leans, when it sways and how light it is. */
interface Blade { x: number; h: number; lean: number; phase: number; light: number; wide: boolean }

/** Blades of a plant up to `top` pixels tall, evenly spread along the floor. */
function blades(r: Random, count: number, low: number, top: number): Blade[] {
  return Array.from({ length: count }, (_, i) => ({
    x: 1 + (i + 0.15 + r.next() * 0.7) * 14 / count, h: low + r.next() * (top - low), lean: (r.next() - 0.5) * 3,
    phase: r.next() * 1.6 + i * 0.35, light: 0.8 + r.next() * 0.4, wide: r.next() < 0.7,
  }));
}

const DEEP: RGB = [20, 62, 24], LEAF: RGB = [48, 118, 36], TIP: RGB = [116, 184, 62];

/** Draw the rows `from` to `from` + 15 of a plant, `t0` of the way through its sway. */
function sway(t: Tile, plant: Blade[], from: number, t0: number, height: number): void {
  clear(t);
  for (const b of plant) {
    for (let h = from; h < Math.min(from + S, b.h); h++) {
      const k = h / height;
      const x = b.x + b.lean * k + Math.sin(t0 * Math.PI * 2 - h * 0.28 + b.phase) * (0.25 + 2 * k);
      const px = Math.round(x), y = S - 1 - (h - from), left = b.h - h;
      // Dark at the root, pale at the tip, with a lit left edge.
      const c = scale(k < 0.55 ? mixc(DEEP, LEAF, k / 0.55) : mixc(LEAF, TIP, (k - 0.55) / 0.45), b.light);
      if (px < 0 || px >= S) continue;
      t.set(px, y, left < 2 ? mixc(c, TIP, 0.4) : c);
      if (b.wide && left > 2.5 && px + 1 < S) t.set(px + 1, y, scale(c, 0.76));
    }
  }
}

/** Speckled eggshell; `cracks` 0 to 2 as it nears hatching. Boxes in the world show the matching part of it. */
function shell(t: Tile, r: Random, cracks: number): void {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // Darker towards the sand it lies in (the texture stands on the bottom row).
    const up = S - 1 - y, k = 0.86 + Math.min(up, 6) * 0.025;
    t.set(x, y, scale([228, 224, 196], k * (0.98 + r.next() * 0.04)));
  }
  for (let i = 0; i < 20; i++) {
    const x = r.nextInt(S), y = r.nextInt(S), c: RGB = i % 3 ? [146, 160, 116] : [112, 128, 88];
    t.set(x, y, c);
    if (i % 4 === 0) t.set((x + 1) % S, y, scale(c, 1.12));
  }
  if (!cracks) return;
  // Zigzag cracks, longer and with side branches the second time.
  const line = (x: number, y: number, n: number, dir: number): void => {
    for (let k = 0; k < n; k++) {
      t.set(((x % S) + S) % S, ((y % S) + S) % S, [58, 52, 44]);
      if (cracks === 2 && k % 3 === 1) t.set((((x + dir) % S) + S) % S, ((y % S) + S) % S, [96, 88, 72]);
      if (k & 1) x += dir; else y++;
      if (k % 5 === 4) dir = -dir;
    }
  };
  for (const [x, y] of [[6, 1], [9, 8], [2, 9], [12, 10], [7, 12]] as const) line(x, y, cracks === 1 ? 4 : 8, x & 1 ? -1 : 1);
}

/** Stage 5 J textures: seagrass, turtle eggs, the scute and the shell, and an axolotl in its bucket. */
export function paintWater(make: Make, r: Random): void {
  const short = blades(r, 7, 5, 13), tall = blades(r, 6, 20, 31);
  for (let f = 0; f < FRAMES; f++) {
    make(`seagrass_${f}`, (t) => sway(t, short, 0, f / FRAMES, 13));
    make(`tall_seagrass_bottom_${f}`, (t) => sway(t, tall, 0, f / FRAMES, 31));
    make(`tall_seagrass_top_${f}`, (t) => sway(t, tall, S, f / FRAMES, 31));
  }
  make('turtle_egg', (t) => shell(t, r, 0));
  make('turtle_egg_slightly_cracked', (t) => shell(t, r, 1));
  make('turtle_egg_very_cracked', (t) => shell(t, r, 2));
  make('turtle_egg_item', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (x - 7.5) / 4.9, dy = (y - 8.4) / (y < 8.4 ? 6.4 : 5.4), d = dx * dx + dy * dy;
      if (d > 1) continue;
      const lit = 1.06 - (dx + dy) * 0.13;
      t.set(x, y, d > 0.74 ? scale([140, 138, 108], lit) : scale([230, 226, 198], lit * (0.97 + r.next() * 0.05)));
    }
    for (const [x, y, dark] of [[6, 5, 1], [9, 6, 0], [10, 7, 1], [5, 8, 0], [7, 9, 1], [8, 9, 0], [10, 10, 0], [6, 11, 1], [8, 12, 1], [8, 3, 0]] as const) t.set(x, y, dark ? [112, 128, 88] : [150, 164, 120]);
    t.set(5, 5, [250, 248, 232]); t.set(5, 6, [246, 244, 226]);
  });
  make('turtle_scute', (t) => {
    // A six-sided plate of shell with growth rings.
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = Math.abs(x - 7.5), dy = Math.abs(y - 7.5), d = Math.max(dy, dx * 0.87 + dy * 0.5);
      if (d > 6.1) continue;
      const lit = 1.1 - (x + y - 15) * 0.018;
      const c: RGB = d > 5 ? [30, 82, 32] : Math.floor(d) % 2 === 0 ? [96, 190, 78] : [66, 154, 58];
      t.set(x, y, scale(c, lit * (0.95 + r.next() * 0.1)));
    }
    t.set(5, 5, [176, 236, 138]); t.set(6, 4, [176, 236, 138]); t.set(6, 5, [150, 222, 118]);
  });
  make('turtle_helmet', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const c = armorPixel('head', 'turtle', x, y);
      if (c) t.set(x, y, c);
    }
  });
}
