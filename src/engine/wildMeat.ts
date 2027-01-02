import { Random } from '../world/gen/random';
import { MEAT_ANIMALS, type MeatAnimal } from '../inventory/wildMeat';

type RGB = [number, number, number];

/**
 * The meat of the wildlife, a cut for each: a lion's chop on the bone, a
 * tiger's striped fillet, a bear's roast under its fat, a slab of elephant
 * with the hide on, a slice of a giraffe's neck, bison ribs, a hippo's ham,
 * the tail of a crocodile and a shark steak; a round of rhino under its thick
 * hide, a jaguar's haunch, three slices of anaconda, a black-skinned loin of
 * orca, a block of whale with its blubber and a dark seal steak with a
 * finger of fat round it.
 *
 * One letter a pixel: `o` outline, `l` `m` `d` meat (light, middle, dark),
 * `f` `F` fat, `s` `S` hide, `b` `B` bone.
 */
const CUTS: Record<MeatAnimal, readonly string[]> = {
  lion: [
    '................', '.............bb.', '............bbBb', '...........bbB..',
    '.....oooo.bbB...', '...oofffFobB....', '..offllmmFo.....', '.offllmmmdFo....',
    '.oflmmfmmdFo....', '.oflmmmfmdFo....', '.oflmfmmmdFo....', '.oFmmmfmddFo....',
    '..oFmmmddFo.....', '...oFFFFFo......', '....ooooo.......', '................',
  ],
  tiger: [
    '................', '..........oooo..', '........oolllmo.', '.......ollmmfdo.',
    '.....oollmfmmdo.', '....ollmfmmfddo.', '...ollmfmmfmdo..', '..ollmfmmfmdo...',
    '..olmfmmfmdo....', '.olmfmmfmddo....', '.olfmmfmddo.....', '.olmmfmddo......',
    '.odmfmddo.......', '..oddddo........', '...oooo.........', '................',
  ],
  bear: [
    '................', '................', '.....oooooo.....', '...ooffffffoo...',
    '..offfFfffFffo..', '.offFllfllFlFfo.', '.oFllmmmmmmmlFo.', 'ollmmdmmmmdmmmdo',
    'olmmmmmdmmmmmmdo', 'olmdmmmmmmdmmddo', 'oommmmdmmmmmmdoo', '.odmmmmmmdmmddo.',
    '..oddmmmmmdddo..', '...oooddddooo...', '......oooo......', '................',
  ],
  elephant: [
    '................', '..ooooooooooo...', '.osssssssssSSo..', 'osSssSsssSssSSo.',
    'osfffffffffffSSo', 'osflllmmmllmmfSo', 'oSfllmmfmmmmmfSo', 'osflmmmmmmfmmfSo',
    'osfmmfmmmmmmdfSo', 'oSfmmmmmfmmddfSo', 'osfmmmmmmmmddfo.', '.osfmmfmmmddfo..',
    '.oSsffddddffo...', '..ooSSffffoo....', '....oooooo......', '................',
  ],
  giraffe: [
    '................', '......ooooo.....', '....oosSSssoo...', '...oSSfffffsSo..',
    '..osSfllmmmfSSo.', '..osfllmmmmmfso.', '.oSSflmbbBmmfsSo', '.oSsfmmbBBmmdfSo',
    '.ossflmBbbmmdfso', '.osSfmmmmmmddfSo', '..oSfmmmmmddfSo.', '..osSfmmdddfsso.',
    '...osSffffffSo..', '....oosSSssoo...', '......ooooo.....', '................',
  ],
  bison: [
    '................', '..bb...bb...bb..', '..bB...bB...bB..', '..bBo.obBoo.bBo.',
    '.ofBffffBfffFBo.', '.offlfffllffffFo', '.oflmmmmlmmmmfFo', 'olmmmdmmmmdmmmdo',
    'olmmmmmfmmmmmmdo', 'olmfmmmmmmfmmddo', 'olmmmmdmmmmmmddo', '.odmmmmmmmdmddo.',
    '.oddmmfmmmmdddo.', '..ooddddddddoo..', '....oooooooo....', '................',
  ],
  hippo: [
    '................', '.....oooooo.....', '...oosssssSoo...', '..osffffffffSo..',
    '.osffFllmmFffSo.', '.osfllmmmmmmfFSo', 'osffllmbbmmmmfSo', 'osflmmbBBbmmmfSo',
    'osfmmmmBbmmmdfSo', 'osfmmmmmmmmddfSo', 'oSffmmmmmmddfFSo', '.oSffmmmddddfSo.',
    '.ooSfffddffffo..', '...ooSSffffoo...', '.....oooooo.....', '................',
  ],
  crocodile: [
    '................', '................', '...S.S.S........', '..oSsSsSsSo.....',
    '.osSssSssSsSo...', '.oSsfsssfssSsSo.', '.osfffffffffsSSo', '.offllllllllfsSo',
    '.ofllmmmmmmllfso', '.ofllmmfmmmmmffo', '.oflmmmmmmfmmdfo', '..offmmmmmmmdfo.',
    '...offfmmdddfo..', '....oooffffoo...', '.......oooo.....', '................',
  ],
  shark: [
    '................', '......oooo......', '....oosssSoo....', '...osssssSSSo...',
    '..osslfffflSSo..', '..oslfllllmfSo..', '.osslllffllmfSo.', '.oslllfbbfmmfSo.',
    '.oslllfbBfmmmSo.', '.oflllmffmmmdfo.', '.offllmmmmmddfo.', '.offflmmmmddffo.',
    '..offfmmoddfffo.', '..offfmo.offfo..', '...oooo...ooo...', '................',
  ],
  rhino: [
    '................', '....ooooooo.....', '..oosssssssoo...', '.osSssSsssSssoo.',
    '.osfffffffffSsso', 'osffllllmmmffSso', 'osfllmmmmmmmfsSo', 'oSflmmmbbmmmdfSo',
    'osflmmbBBbmmdfso', 'oSfmmmmBbmmmdfSo', 'osfmmmmmmmmddfSo', '.osfmmmmmmddfSo.',
    '.oSsffddddffSo..', '..ooSSffffSoo...', '....ooooooo.....', '................',
  ],
  jaguar: [
    '................', '...........oo...', '.........oobBo..', '........obbBBo..',
    '....oooofbBoo...', '..oofffffFo.....', '.offllmmmdFo....', '.oflmmdmmmdo....',
    'oflmmmmmdmdFo...', 'oflmdmmmmmdFo...', 'oFmmmmdmmmdFo...', 'oFmmmmmmmddFo...',
    '.oFdmmmdddFo....', '..ooFFFFFoo.....', '....ooooo.......', '................',
  ],
  anaconda: [
    '................', '...oooooo.......', '..ossSssSoo.....', '.osfllllfsSo....',
    '.oSflbblmfSo....', '.osflbBmmfsooo..', '.oSsfmmmfsSssSo.', '..oosffffsfllfSo',
    '...ooosssflbbmfo', '.oossSooSflbBmfo', '.osfllfSosfmmfSo', 'oSflbbmfSosffSo.',
    'osflbBmfsoooooo.', 'oSsfmmfsSo......', '.ooSssSoo.......', '...ooooo........',
  ],
  orca: [
    '................', '.ooooooooooooo..', 'oSSsSSSSsSSSSSo.', 'oSsSSSsSSSSsSSSo',
    'offfffFfffffffFo', 'oFffffffffFffffo', 'ollllmlllllmmffo', 'olmmmmmmlmmmmmdo',
    'olmfmmmmmmfmmmdo', 'olmmmmfmmmmmmddo', 'odmmmmmmmmfmmddo', 'odmmfmmmmmmmdddo',
    '.oddmmmdmmddddo.', '..ooodddddoooo..', '.....ooooo......', '................',
  ],
  blue_whale: [
    '..oooooooooooo..', '.osssSsssssSsso.', 'osSsssssSssssSso', 'oSssSsssssssssSo',
    'offffffffffffffo', 'ofFfffffFfffffFo', 'offfffFfffffffFo', 'ollllllllllllmfo',
    'olmmmlmmmmmlmmdo', 'olmmmmmmmmmmmmdo', 'olmmmmmfmmmmmddo', 'odmmfmmmmmmmmddo',
    'odmmmmmmmmfmmddo', 'oddmmmmmmmmmdddo', '.ooddddddddddoo.', '...oooooooooo...',
  ],
  elephant_seal: [
    '................', '.....ooooooo....', '...oosssSssSoo..', '..ossfffffffsSo.',
    '.osffffFffffFfSo', '.osfflllmmmffFSo', 'osfflmmmmdmmfFSo', 'osflmmfmmmmmdfSo',
    'oSflmmmmmfmmdfSo', 'osfmmmdmmmmmdfSo', 'osffmmmmmmmddfo.', '.osffdmmmmddfSo.',
    '.oSsffdddddfSo..', '..ooSsfffffSo...', '....ooooooo.....', '................',
  ],
};
/** Light, middle and dark of the meat, fat and its shade, hide and its shade; then the meat as it comes off the fire. */
const COLOURS: Record<MeatAnimal, { raw: readonly RGB[]; cooked: readonly RGB[] }> = {
  lion: { raw: [[228, 94, 84], [198, 60, 56], [148, 36, 40], [250, 224, 198], [226, 182, 150]], cooked: [[188, 118, 64], [154, 88, 46], [108, 58, 30]] },
  tiger: { raw: [[212, 60, 46], [174, 36, 34], [118, 20, 26], [246, 192, 142], [226, 160, 110]], cooked: [[176, 98, 50], [140, 70, 36], [94, 44, 24]] },
  bear: { raw: [[180, 54, 60], [142, 32, 42], [98, 18, 30], [248, 238, 222], [222, 202, 182]], cooked: [[146, 84, 50], [112, 58, 34], [76, 38, 24]] },
  elephant: { raw: [[216, 106, 106], [186, 74, 80], [138, 48, 58], [246, 224, 214], [222, 190, 182], [146, 142, 138], [106, 102, 100]], cooked: [[170, 112, 78], [138, 86, 58], [98, 58, 40]] },
  giraffe: { raw: [[232, 112, 92], [206, 78, 66], [156, 48, 46], [250, 226, 206], [228, 188, 162], [240, 212, 158], [158, 92, 44]], cooked: [[196, 126, 70], [162, 96, 50], [116, 64, 34]] },
  bison: { raw: [[178, 46, 42], [140, 26, 28], [94, 14, 20], [244, 224, 190], [214, 184, 148]], cooked: [[140, 76, 42], [106, 52, 28], [70, 34, 20]] },
  hippo: { raw: [[238, 128, 136], [214, 94, 108], [166, 60, 80], [250, 226, 224], [226, 190, 192], [160, 126, 134], [116, 86, 96]], cooked: [[190, 122, 88], [156, 92, 64], [112, 62, 44]] },
  crocodile: { raw: [[250, 208, 194], [238, 178, 164], [208, 136, 128], [252, 236, 222], [230, 204, 186], [114, 130, 66], [72, 86, 42]], cooked: [[236, 196, 136], [214, 164, 102], [172, 120, 68]] },
  shark: { raw: [[248, 200, 192], [234, 164, 158], [202, 122, 124], [252, 242, 236], [228, 208, 204], [122, 142, 158], [82, 100, 118]], cooked: [[238, 206, 158], [218, 176, 124], [178, 132, 88]] },
  rhino: { raw: [[208, 84, 78], [172, 52, 54], [122, 30, 38], [244, 226, 204], [218, 192, 168], [142, 137, 131], [106, 100, 95]], cooked: [[164, 96, 58], [128, 68, 40], [88, 44, 28], [0, 0, 0], [0, 0, 0]] },
  jaguar: { raw: [[222, 78, 66], [188, 48, 46], [134, 28, 34], [250, 216, 176], [228, 178, 132]], cooked: [[184, 110, 58], [148, 80, 40], [102, 52, 28], [0, 0, 0], [0, 0, 0]] },
  anaconda: { raw: [[250, 214, 200], [236, 184, 168], [204, 142, 130], [252, 240, 226], [230, 208, 188], [104, 110, 54], [42, 42, 24]], cooked: [[226, 184, 126], [198, 148, 92], [156, 106, 62], [0, 0, 0], [0, 0, 0]] },
  orca: { raw: [[176, 48, 56], [136, 26, 38], [90, 14, 26], [250, 240, 228], [228, 208, 194], [44, 50, 58], [22, 25, 30]], cooked: [[138, 78, 52], [104, 54, 36], [72, 36, 24], [0, 0, 0], [0, 0, 0]] },
  blue_whale: { raw: [[192, 54, 58], [152, 32, 42], [102, 18, 30], [252, 234, 214], [234, 206, 182], [96, 132, 158], [66, 96, 122]], cooked: [[150, 84, 52], [114, 58, 36], [78, 38, 24], [0, 0, 0], [0, 0, 0]] },
  elephant_seal: { raw: [[158, 40, 46], [118, 20, 30], [76, 10, 20], [252, 236, 212], [232, 204, 170], [122, 101, 83], [84, 68, 55]], cooked: [[128, 72, 46], [96, 50, 32], [64, 32, 20], [0, 0, 0], [0, 0, 0]] },
};
const BROWNED: readonly RGB[] = [[230, 184, 116], [194, 142, 82]], BONE: readonly RGB[] = [[244, 238, 220], [204, 194, 168]];
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k].map((v) => Math.max(0, Math.min(255, Math.round(v)))) as RGB;
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** Each cut, raw and cooked: `put` gets its name and the colour of every pixel, null where there is nothing. */
export function paintWildMeat(put: (name: string, pixels: (RGB | null)[]) => void): void {
  const r = new Random(0x3ea7);
  for (const a of MEAT_ANIMALS) for (const cooked of [false, true]) {
    const { raw, cooked: done } = COLOURS[a], meat = cooked ? done : raw;
    const hide = (i: number): RGB => (cooked ? scale(mix(raw[i], [96, 60, 34], 0.45), 0.85) : raw[i]);
    const look: Record<string, RGB> = {
      o: scale(meat[2], 0.5), l: meat[0], m: meat[1], d: meat[2], f: cooked ? BROWNED[0] : raw[3], F: cooked ? BROWNED[1] : raw[4],
      ...(raw[5] ? { s: hide(5), S: hide(6) } : {}), b: BONE[0], B: BONE[1],
    };
    put(cooked ? `cooked_${a}_meat` : `${a}_meat`, CUTS[a].flatMap((row, y) => [...row].map((c, x) => {
      if (c === '.') return null;
      const rim = c === 'o' || c === 'b' || c === 'B';
      // Off the grill it has the bars on it.
      const bar = cooked && 'lmf'.includes(c) && (x + y) % 5 === 0;
      return scale(look[c], (bar ? 0.62 : 1) * (rim ? 1 : 0.96 + r.next() * 0.08));
    })));
  }
}
