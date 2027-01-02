import { PAINTS } from '../world/colourBlocks';
import { Random } from '../world/gen/random';
import { art } from './craftTiles';
import { DYE_RGB, mixc, scale, type Make, type RGB } from './TexturePainter';

const WHITE: RGB = [255, 255, 255];

/** What the things that are hung up, stood and laid look like in the hand. */
export function paintProps(make: Make): void {
  const r = new Random(20417);
  const wood = { o: [66, 44, 22] as RGB, W: [172, 132, 80] as RGB, w: [132, 96, 52] as RGB, L: [204, 166, 108] as RGB };
  make('painting', (t) => art(t, r, [
    '................',
    '.oooooooooooooo.',
    '.oLLLLLLLLLLLWo.',
    '.oLsssssssssswo.',
    '.oLssssssyysswo.',
    '.oLssccssyysswo.',
    '.oLscccssssssso.',
    '.oLsssssmmssswo.',
    '.oLssmmmmmmsswo.',
    '.oLmmmmMMmmmmwo.',
    '.oLggggggggggwo.',
    '.oLgggrgggGggwo.',
    '.oLgGggggrgGgwo.',
    '.oWwwwwwwwwwwwo.',
    '.oooooooooooooo.',
    '................',
  ], { ...wood, s: [126, 184, 226], c: [240, 246, 250], y: [252, 214, 92], m: [110, 122, 148], M: [150, 162, 182], g: [104, 160, 62], G: [72, 124, 46], r: [206, 66, 54] }, 0.03));
  const frame = (hide: RGB, glow: RGB | null) => (t: Parameters<Parameters<Make>[1]>[0]) => art(t, r, [
    '................',
    '..oooooooooooo..',
    '.oLLLLLLLLLLLWo.',
    '.oLWWWWWWWWWWwo.',
    '.oLWhhhhhhhhwwo.',
    '.oLWhHHHHHHdwwo.',
    '.oLWhHhhhhhdwwo.',
    '.oLWhHhhhhhdwwo.',
    '.oLWhHhhhhhdwwo.',
    '.oLWhHhhhhhdwwo.',
    '.oLWhhhhhhhdwwo.',
    '.oLWhdddddddwwo.',
    '.oLWwwwwwwwwwwo.',
    '.oWwwwwwwwwwwwo.',
    '..oooooooooooo..',
    '................',
  ], { ...wood, h: hide, H: mixc(hide, glow ?? WHITE, glow ? 0.55 : 0.14), d: scale(hide, 0.74), ...(glow ? { L: mixc(wood.L, glow, 0.35), W: mixc(wood.W, glow, 0.2) } : {}) }, 0.035);
  make('item_frame', frame([152, 88, 52], null));
  make('glow_item_frame', frame([188, 128, 82], [150, 246, 214]));
  make('armor_stand', (t) => art(t, r, [
    '.......oo.......',
    '......oLWo......',
    '......oLWo......',
    '......oLwo......',
    '..oooooLWooooo..',
    '.oLLLLLLWWWWWwo.',
    '..oooowLWwoooo..',
    '.....oLooWo.....',
    '.....oLooWo.....',
    '.....oLWWwo.....',
    '.....oLooWo.....',
    '.....oLooWo.....',
    '..oooLLooWWooo..',
    '.sSSSSSSSSSSSSs.',
    '.sTTTTTTTTTTTTs.',
    '..ssssssssssss..',
  ], { ...wood, s: [74, 74, 78], S: [186, 186, 188], T: [142, 142, 146] }, 0.04));
  for (const c of PAINTS) {
    const base = DYE_RGB[c], dark = c === 'black';
    make(`${c}_cushion`, (t) => art(t, r, [
      '................',
      '................',
      '................',
      '....oooooooo....',
      '..ooLLLLLLLLoo..',
      '.oLLBBBBBBBBLLo.',
      'oLBBBBBdBBBBBBLo',
      'oLBBBdBBBBdBBBBo',
      'oBBBBBBkkBBBBBDo',
      'oBBBdBBkkBBdBBDo',
      'oDBBBBdBBdBBBDDo',
      '.oDDBBBBBBBBDDo.',
      '.osDDDDDDDDDDso.',
      '..oossssssssoo..',
      '....oooooooo....',
      '................',
    ], { o: dark ? [8, 8, 12] : scale(base, 0.42), L: mixc(base, WHITE, dark ? 0.2 : 0.32), B: dark ? mixc(base, WHITE, 0.06) : base, d: scale(base, 0.86), D: scale(base, 0.76), s: scale(base, 0.62), k: scale(base, 0.52) }, 0.03));
  }
}
