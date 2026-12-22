import { scale, type RGB, type Tile } from './TexturePainter';

/** Materials and small tools, drawn out pixel by pixel: o rim, d shade, b base, l light, s shine, others as given. */
type Tones = Record<string, RGB>;
const tones = (o: RGB, d: RGB, b: RGB, l: RGB, s: RGB, more: Tones = {}): Tones => ({ o, d, b, l, s, ...more });

function draw(t: Tile, rows: string[], colours: Tones): void {
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] !== '.') t.set(x, y, colours[row[x]]); });
}

/** A bar lying away to the right: a bright top, a long shaded side and its near end. */
const INGOT = [
  '', '', '', '',
  '..........ooo...',
  '.......ooolllo..',
  '....ooossllllbo.',
  '..ooslllllllbddo',
  '.osllllllllbdddo',
  '.oblllllbbdddddo',
  '.obbbllbdddddoo.',
  '.odbbbbddddoo...',
  '..odbbbddoo.....',
  '...oooooo.......',
];
const CUT = [
  '', '', '',
  '....oooooooo....',
  '...ossllbbldo...',
  '..osslbbbblddo..',
  '.osllssbbllbddo.',
  '.oobbbbbbdddooo.',
  '..oolllbbbddoo..',
  '...ollbbbbddo...',
  '....olbbbddo....',
  '.....olbddo.....',
  '......obdo......',
  '.......oo.......',
];
const TALL = [
  '',
  '......oooo......',
  '.....osslbo.....',
  '....osslbbdo....',
  '...osslllbbdo...',
  '...oslobbdbdo...',
  '...oslobbdbdo...',
  '...oslobbdbdo...',
  '...osllbbdbdo...',
  '...obllbbdddo...',
  '...oobdddddoo...',
  '....oobbddoo....',
  '.....oobdoo.....',
  '......oooo......',
];
const CHUNK = [
  '', '',
  '......oooo......',
  '....oollbbo.....',
  '...osllbgbboo...',
  '..osllbbbbbbdo..',
  '..olbbbdbbgbddo.',
  '..obbgbbbdbbddo.',
  '..obbbbbbbbdddo.',
  '...obdbbgbbddo..',
  '...oddbbbbdddo..',
  '....ooddgdddo...',
  '......oooooo....',
];
const COAL = [
  '', '',
  '.....ooooo......',
  '...oosllbboo....',
  '..osslllbbddo...',
  '..osllbbdbbbdo..',
  '.obllbbdlslbddo.',
  '.obbbddbsllbddo.',
  '.oddddblllbbddo.',
  '.oddbbbblbbbddo.',
  '..odbbbdbbbddo..',
  '..oddbddddddoo..',
  '...ooddoooooo...',
  '.....ooo........',
];
const CHARCOAL = [
  '', '',
  '.........ooo....',
  '.....oooosllo...',
  '....osllbslbdo..',
  '...oslbbdlbbddo.',
  '..oslbbdolbbddo.',
  '.osllbdolbbddo..',
  '.oslbbdlbbbddo..',
  '.obbbdlbbbdddo..',
  '.obddobbbdddo...',
  '..ooodbbdddo....',
  '.....odddoo.....',
  '......ooo.......',
];
const RAW = [
  '',
  '.......ooo......',
  '.....oosllo.....',
  '....ossllbdoo...',
  '....osllbbdslo..',
  '...oollbbdslbdo.',
  '..osbddbdollbdo.',
  '.osslbdddobbbddo',
  '.oslbbdosldbddo.',
  '.olbbddslbbdddo.',
  '..obbdolbbbdoo..',
  '..oddobbbdddo...',
  '...oo.odddoo....',
  '.......ooo......',
];
const FEATHER = [
  '',
  '............ooo.',
  '..........oosslo',
  '.........osslqlo',
  '........osslqbo.',
  '.......osslqbbo.',
  '......osslqbbdo.',
  '.....osslqbbdo..',
  '....osslqbbdo...',
  '....osoqbbdo....',
  '....ooqobdo.....',
  '....oqbdoo......',
  '....qooo........',
  '...q............',
  '..o.............',
];
const STRING = [
  '', '',
  '..........lls...',
  '.........sb.bl..',
  '.........l...l..',
  '.........b..sb..',
  '..........llb...',
  '.....lsllllb....',
  '...slbb..b......',
  '..sb....sb......',
  '..l.....l.......',
  '..b....sb.......',
  '...llslb........',
  '....bbb.........',
];
const SHEARS = [
  '..........oo....',
  '.........oslo...',
  '.........oslo...',
  '........oslo.oo.',
  '........osloollo',
  '.......oslollbbo',
  '.......osllbboo.',
  '..hhh..okbboo...',
  '.hHHhhhkooo.....',
  '.hH.HHhh........',
  '.hHHhhhh........',
  '..hhhhHHh.......',
  '....hH.Hh.......',
  '....hHHHh.......',
  '.....hhh........',
];
const STRIKER = [
  '',
  '....oooooo......',
  '..oosslllboo....',
  '.osslllbbbbdo...',
  '.oslbdoooobdo...',
  '.olbdo...obdo...',
  '.olbo....oddo...',
  '.olbo.....oo....',
  '.olbdo..........',
  '.obbbdoooo......',
  '..oddbbbdo......',
  '...ooddddo......',
  '.....oooo.......',
];

const IRON = tones([84, 84, 90], [158, 158, 164], [208, 208, 212], [234, 234, 236], [255, 255, 255]);
const COPPER = tones([112, 50, 32], [180, 88, 56], [222, 120, 78], [246, 158, 114], [255, 206, 170]);
const GOLD = tones([128, 80, 12], [208, 148, 30], [244, 200, 52], [255, 232, 106], [255, 252, 200]);

/** Every tile painted here, by name. */
export const ITEM_ART: Record<string, (t: Tile) => void> = {
  iron_ingot: (t) => draw(t, INGOT, IRON),
  copper_ingot: (t) => draw(t, INGOT, COPPER),
  gold_ingot: (t) => draw(t, INGOT, GOLD),
  brick: (t) => draw(t, INGOT, tones([82, 36, 26], [128, 60, 44], [162, 82, 62], [188, 106, 84], [208, 134, 112])),
  diamond: (t) => draw(t, CUT, tones([14, 92, 92], [36, 166, 160], [80, 224, 214], [150, 246, 238], [236, 255, 253])),
  emerald: (t) => draw(t, TALL, tones([8, 78, 32], [18, 132, 58], [38, 190, 88], [100, 236, 142], [218, 255, 228])),
  lapis_lazuli: (t) => draw(t, CHUNK, tones([14, 30, 92], [26, 56, 146], [40, 84, 196], [86, 130, 232], [150, 184, 250], { g: [214, 188, 92] })),
  coal: (t) => draw(t, COAL, tones([14, 14, 16], [32, 32, 35], [50, 50, 54], [76, 76, 82], [116, 116, 124])),
  charcoal: (t) => draw(t, CHARCOAL, tones([24, 17, 12], [46, 35, 27], [68, 53, 42], [94, 75, 60], [128, 106, 88])),
  raw_iron: (t) => draw(t, RAW, tones([98, 70, 54], [156, 120, 96], [204, 164, 136], [228, 194, 168], [246, 224, 204])),
  raw_copper: (t) => draw(t, RAW, tones([98, 44, 26], [160, 78, 48], [212, 112, 70], [236, 150, 104], [124, 190, 160])),
  raw_gold: (t) => draw(t, RAW, tones([122, 78, 10], [198, 142, 26], [240, 194, 48], [254, 226, 98], [255, 250, 186])),
  feather: (t) => draw(t, FEATHER, tones([132, 132, 144], [186, 186, 198], [222, 222, 230], [242, 242, 246], [255, 255, 255], { q: [160, 154, 146] })),
  string: (t) => draw(t, STRING, tones([0, 0, 0], [0, 0, 0], [172, 172, 180], [228, 228, 232], [252, 252, 252])),
  shears: (t) => draw(t, SHEARS, { ...IRON, h: [70, 48, 38], H: [122, 86, 66], k: scale(IRON.o, 0.8) }),
  flint_and_steel: (t) => draw(t, STRIKER, tones([58, 58, 66], [112, 112, 122], [158, 158, 168], [196, 196, 204], [236, 236, 242])),
};
