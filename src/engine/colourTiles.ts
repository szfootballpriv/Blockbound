import { Random } from '../world/gen/random';
import { PAINTS, type Paint16 } from '../world/colourBlocks';
import { mixc, scale, type Make, type RGB } from './TexturePainter';

/** Concrete is as good as flat; its powder is the same colour, lighter and full of grains. */
export const CONCRETE_RGB: Readonly<Record<Paint16, RGB>> = {
  white: [207, 213, 214], orange: [224, 97, 1], magenta: [169, 48, 159], light_blue: [36, 137, 199], yellow: [241, 175, 21], lime: [94, 169, 24], pink: [214, 101, 143], gray: [55, 58, 62],
  light_gray: [125, 125, 115], cyan: [21, 119, 136], purple: [100, 32, 156], blue: [45, 47, 143], brown: [96, 60, 32], green: [73, 91, 36], red: [142, 33, 33], black: [8, 10, 15],
};
/** A crate of pale planks in an iron frame, with a golden band round it and a coin on each side. */
function paintCrate(make: Make): void {
  const r = new Random(0xc4a7e), iron: RGB = [96, 104, 116], wood: RGB = [214, 184, 132], gold: RGB = [244, 190, 54];
  const body = (t: Parameters<Parameters<Make>[1]>[0], lid: boolean) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const e = Math.min(x, y, 15 - x, 15 - y), plank = Math.floor((lid ? x : y) / 4), seam = (lid ? x : y) % 4 === 3, n = 0.95 + r.next() * 0.09;
      let c: RGB = scale(wood, (0.93 + (plank % 2) * 0.08) * (seam ? 0.74 : 1) * n);
      if (e === 0) c = scale(iron, (x === 0 || y === 0 ? 1.25 : 0.72) * n); else if (e === 1) c = scale(iron, (x === 1 || y === 1 ? 0.95 : 0.85) * n);
      // (The corners are bolted.)
      if ((x === 2 || x === 13) && (y === 2 || y === 13)) c = scale(iron, 1.5);
      if (!lid && e > 1 && (y === 4 || y === 11)) c = scale(gold, (y === 4 ? 1.02 : 0.78) * n);
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d < 3.1) c = d > 2.2 ? scale(gold, x + y < 14 ? 1.12 : 0.66) : scale(gold, x + y < 15 ? 0.98 : 0.86);
      if (d < 3.1 && x >= 7 && x <= 8 && y >= 6 && y <= 9) c = scale(gold, 0.55);
      t.set(x, y, c);
    }
  };
  make('airdrop_crate_side', (t) => body(t, false));
  make('airdrop_crate_top', (t) => body(t, true));
}
export function paintColours(make: Make): void {
  paintCrate(make);
  for (const c of PAINTS) {
    const r = new Random(0xc0c + PAINTS.indexOf(c)), base = CONCRETE_RGB[c], pale = mixc(base, [255, 255, 255], c === 'white' ? 0.3 : 0.12), dark = c === 'black' ? [16, 18, 24] as RGB : base;
    make(`${c}_concrete`, (t) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, scale(base, 0.985 + r.next() * 0.03)); });
    make(`${c}_concrete_powder`, (t) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const k = r.next(); t.set(x, y, scale(k < 0.22 ? pale : k > 0.84 ? scale(dark, 0.86) : mixc(dark, pale, 0.45), 0.96 + r.next() * 0.08)); } });
  }
}
