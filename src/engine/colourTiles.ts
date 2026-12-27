import { Random } from '../world/gen/random';
import { PAINTS, type Paint16 } from '../world/colourBlocks';
import { mixc, scale, type Make, type RGB } from './TexturePainter';

/** Concrete is as good as flat; its powder is the same colour, lighter and full of grains. */
export const CONCRETE_RGB: Readonly<Record<Paint16, RGB>> = {
  white: [207, 213, 214], orange: [224, 97, 1], magenta: [169, 48, 159], light_blue: [36, 137, 199], yellow: [241, 175, 21], lime: [94, 169, 24], pink: [214, 101, 143], gray: [55, 58, 62],
  light_gray: [125, 125, 115], cyan: [21, 119, 136], purple: [100, 32, 156], blue: [45, 47, 143], brown: [96, 60, 32], green: [73, 91, 36], red: [142, 33, 33], black: [8, 10, 15],
};
export function paintColours(make: Make): void {
  for (const c of PAINTS) {
    const r = new Random(0xc0c + PAINTS.indexOf(c)), base = CONCRETE_RGB[c], pale = mixc(base, [255, 255, 255], c === 'white' ? 0.3 : 0.12), dark = c === 'black' ? [16, 18, 24] as RGB : base;
    make(`${c}_concrete`, (t) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, scale(base, 0.985 + r.next() * 0.03)); });
    make(`${c}_concrete_powder`, (t) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const k = r.next(); t.set(x, y, scale(k < 0.22 ? pale : k > 0.84 ? scale(dark, 0.86) : mixc(dark, pale, 0.45), 0.96 + r.next() * 0.08)); } });
  }
}
