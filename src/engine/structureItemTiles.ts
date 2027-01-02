import { SHERDS } from '../inventory/structureItems';
import { Random } from '../world/gen/random';
import { disc, sheet, template } from './findTiles';
import { mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

/** Pictures of what is found in the structures of Stage 10. */
const art = (t: Tile, rows: string[], c: Record<string, RGB>, x0 = 0, y0 = 0): void => { t.data.fill(0); rows.forEach((row, y) => [...row].forEach((k, x) => { if (c[k]) t.set(x0 + x, y0 + y, c[k]); })); };
/** Four tones of a colour, d dark to h light. */
const tones = (c: RGB): Record<string, RGB> => ({ d: scale(c, 0.42), s: scale(c, 0.72), b: c, l: mixc(c, [255, 255, 255], 0.3), h: mixc(c, [255, 255, 255], 0.65) });

const CLAY: RGB[] = [[84, 40, 28], [124, 62, 44], [152, 82, 58], [178, 104, 76]];
const MARKS: Record<(typeof SHERDS)[number], string[]> = {
  angler: ['...##', '..#.#', '.#..#', '#...#', '...##'], archer: ['##...', '#.#..', '..##.', '#..##', '.##.#'], arms_up: ['#.#.#', '#.#.#', '.###.', '..#..', '.#.#.'], blade: ['....#', '...#.', '#.#..', '.#...', '#.#..'],
  brewer: ['..#..', '..#..', '.###.', '#####', '.###.'], burn: ['..#..', '.##..', '.##.#', '#####', '.###.'], danger: ['.###.', '#.#.#', '#####', '.#.#.', '.###.'], explorer: ['###..', '#.###', '#.#.#', '###.#', '..###'],
  flow: ['.####', '#....', '#.##.', '#..#.', '.##..'], friend: ['.....', '.#.#.', '.....', '#...#', '.###.'], guster: ['##.##', '..#..', '#####', '..#..', '##.##'], heart: ['.#.#.', '#####', '#####', '.###.', '..#..'],
  heartbreak: ['.#.#.', '##.##', '###.#', '.#.#.', '..#..'], howl: ['#..#.', '####.', '#.###', '####.', '.##..'], miner: ['.###.', '#.#.#', '..#..', '..#..', '..#..'], mourner: ['.###.', '#.#.#', '#####', '.#.#.', '.#.#.'],
  plenty: ['.###.', '#...#', '#####', '#.#.#', '#####'], prize: ['..#..', '.###.', '##.##', '.###.', '..#..'], scrape: ['###..', '#.#..', '###..', '..##.', '...##'], sheaf: ['#.#.#', '#.#.#', '.###.', '..#..', '.###.'],
  shelter: ['..#..', '.###.', '#####', '#.#.#', '#.#.#'], skull: ['.###.', '#.#.#', '#####', '.###.', '.#.#.'], snort: ['#...#', '#####', '##.##', '#####', '.#.#.'],
};
/** Broken shapes the sherds come in. */
const SHAPES = [
  ['', '', '..oooooooo', '.ollllllllo', '.olbbbbbbbbo', '.olbbbbbbbbso', '..obbbbbbbbso', '..obbbbbbbbbso', '.olbbbbbbbbso', '.olbbbbbbbbso', '.obbbbbbbbso', '..ssbbbbbso', '....osssoo', '......oo'],
  ['', '....oooooo', '...ollllllo', '..olbbbbbbbo', '.olbbbbbbbbso', '.olbbbbbbbbso', '.olbbbbbbbbbso', '.obbbbbbbbbbso', '..obbbbbbbbso', '..olbbbbbbbso', '...obbbbbbso', '...osbbbbso', '....ossssso', '.....ooooo'],
];

export function paintStructureItems(make: Make): void {
  const r = new Random(0x17e35);
  SHERDS.forEach((s, i) => make(`${s}_pottery_sherd`, (t) => {
    art(t, SHAPES[i % 2], { o: CLAY[0], l: CLAY[3], b: CLAY[2], s: CLAY[1] }, 1);
    MARKS[s].forEach((row, y) => [...row].forEach((k, x) => { if (k === '#') t.set(5 + x, 5 + y, scale(CLAY[0], 0.72)); }));
  }));
  make('prismarine_shard', (t) => art(t, ['...........dd', '..........dhd', '.........dhbd', '........dhlbd', '.......dhlbd', '......dhlbsd', '.....dhlbsd', '....dhlbbd', '...dhlbbsd', '..dhbbbsd', '..dbbssd', '..dsddd', '..dd'], tones([108, 180, 160]), 1, 1));
  make('prismarine_crystals', (t) => art(t, ['.....h', '....hlb', '..h.lbs', '.hlb.s..h', '.lbs...hlb', '..s...hllbs', '.....hllbbs.h', '..h...lbbs.hlb', '.hlb...bs..lbs', '.lbbs......bs', '..bs..hl', '......bs'], tones([172, 220, 206]), 1, 2));
  make('nautilus_shell', (t) => art(t, ['....dddddd', '..ddhhllssd', '.dhhllbbbssd', '.dhlssddssbsd', 'dhlsdllbdsbsd', 'dhlsdbddbdbsd', 'dhlbsdbbddbsd', 'dhhlbsdddbbsd', '.dhllbbbbbsd', '.ddhllbbssdd', '...dddsssd', '......ddd'], tones([222, 190, 158]), 1, 2));
  make('heart_of_the_sea', (t) => art(t, ['....dddd', '..ddllbbdd', '.dlhhlbbbsd', '.dhhlbssbsd', 'dlhlbsddsbsd', 'dllbsdhhdbsd', 'dbbbsdhldbsd', 'dbbbbsddbbsd', '.dbbbbbbbsd', '.dsbbbbbssd', '..ddssssdd', '....dddd'], tones([48, 122, 190]), 2, 2));
  make('echo_shard', (t) => { art(t, ['.........d', '........dhd', '.......dhld', '.d....dhlbd', 'dhd..dhlbd', 'dlhddhlbsd', '.dlbhlbsd', '..dblbssd', '..dsbbsd', '...dssd', '...dsd', '....d'], { d: [6, 22, 28], s: [10, 44, 54], b: [16, 78, 88], l: [34, 142, 150], h: [146, 236, 226] }, 2, 2); });
  make('disc_fragment_5', (t) => art(t, ['..dddd', '.dssbbd', 'dsslbbbd', 'dslhlbbsd', 'dsblbbssd', '.dbbbssd', '..dsssd', '...ddd'], { d: [14, 18, 22], s: [28, 34, 40], b: [44, 52, 58], l: [32, 142, 148], h: [140, 232, 222] }, 3, 4));
  make('recovery_compass', (t) => { art(t, ['....dddd', '..ddllbbdd', '.dlhhhhhhsd', '.dhkkkkkksd', 'dlhkkkcckhsd', 'dlhkkcckkhsd', 'dbhkcckkkhsd', 'dbhkkkkkkhsd', '.dhkkkkkksd', '.dshhhhhssd', '..ddssssdd', '....dddd'], { ...tones([32, 108, 118]), k: [8, 26, 32], c: [104, 236, 226] }, 2, 2); });
  make('totem_of_undying', (t) => { art(t, ['....dddddd', '...dhllbbsd', '...dlgblgbd', '...dlgblgbd', '...dlbssbbd', '.dddsbddbsddd', 'dhlldssssdbbsd', 'dllbbdlbsdbbsd', '.ddbdhllbsdsd', '...ddlbbbsdd', '....dlggsd', '....dlbbsd', '.....dbsd', '.....dddd'], { ...tones([232, 190, 74]), g: [36, 150, 84] }, 1, 1); });
  make('ender_eye', (t) => { art(t, ['....dddd', '..ddllbbdd', '.dlhlbbbbsd', '.dhlbyybbsd', 'dlhbyykybbsd', 'dllbyykyybsd', 'dbbbyykyybsd', 'dbbbbykybbsd', '.dbbbyybbsd', '.dsbbbbbssd', '..ddssssdd', '....dddd'], { ...tones([42, 144, 112]), y: [222, 230, 116], k: [14, 40, 32] }, 2, 2); });
  const key = (c: RGB, face: RGB) => (t: Tile): void => art(t, ['..ddddd', '.dhllbsd', 'dhlkkbsd', 'dlkffkbd', 'dlkffkbd', 'dbbkkbsd', '.dbbbsddd', '..ddddhlbd', '......dlbbd', '.......dbbsdd', '........dbblbd', '........dsbdsd', '.........dsbd', '..........dd'], { ...tones(c), k: scale(c, 0.3), f: face }, 1, 1);
  make('trial_key', key([190, 118, 70], [116, 196, 170])); make('ominous_trial_key', key([72, 92, 116], [70, 232, 240]));
  make('ominous_bottle', (t) => art(t, ['....dd', '...dwwd', '...dhsd', '...dhsd', '..dhggsd', '.dhgggggd', '.dgkkgkkd', 'dhgkkgkkgsd', 'dhgggggggsd', 'dhgggkgggsd', '.dggkkkgsd', '.ddggggsdd', '...ddddd'], { d: [30, 34, 44], w: [120, 84, 52], h: [212, 226, 236], s: [96, 112, 128], g: [58, 96, 108], k: [18, 24, 34] }, 2, 1));
  make('breeze_rod', (t) => art(t, ['..........dd', '.........dhld', '........dlhbd', '.......dhlbd', '......dlbsd', '.....dhlsd', '....dlhbd', '...dhlbd', '..dlbsd', '.dhlsd', '.dlbd', '..dd'], tones([146, 166, 214]), 1, 2));
  make('wind_charge', (t) => art(t, ['...dddddd', '.ddhhhlllbd', 'dhhlldddlbsd', 'dhldddhldbbsd', 'dlldhlldbbsd', 'dlddlbbdbssd', 'dbdlbbddbsd', 'dbsddddbbsd', '.dssbbbbsd', '..ddssssd', '....dddd'], tones([158, 180, 226]), 1, 3));
  // A burst of wind: rings that turn as they widen and tear apart.
  for (let f = 0; f < 8; f++) make(`gust_${f}`, (t) => {
    t.data.fill(0);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy), a = (Math.atan2(dy, dx) / (Math.PI * 2) + 1 + f * 0.13) % 1;
      for (const [at, part, turn] of [[1.5 + f * 0.85, 0.72 - f * 0.05, 0], [0.4 + f * 0.62, 0.6 - f * 0.05, 0.4]] as const) {
        const b = (a + turn + d * 0.03) % 0.5;
        if (Math.abs(d - at) < 0.75 && b < part / 2 && d < 8) { const lit = b / (part / 2); t.set(x, y, mixc([176, 190, 232], [255, 255, 255], lit)); }
      }
    }
  });
  // A warden's shout: a ring of light that bursts open and breaks into pieces.
  for (let f = 0; f < 8; f++) make(`sonic_boom_${f}`, (t) => {
    t.data.fill(0);
    const at = 1.4 + f * 0.86, thick = 1.7 - f * 0.12;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy), off = Math.abs(d - at), a = Math.atan2(dy, dx);
      if (off > thick / 2 || d > 8 || (f > 4 && Math.sin(a * 7 + f * 1.7) > 1.5 - (f - 4) * 0.35)) continue;
      t.set(x, y, off < thick / 6 ? [230, 255, 255] : d < at ? [72, 214, 224] : [14, 118, 138]);
    }
  });
  // A shrieker's ring, seen a little from above.
  for (let f = 0; f < 4; f++) make(`shriek_${f}`, (t) => {
    t.data.fill(0);
    const rx = 3.6 + f * 1.25, ry = rx * 0.42;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot((x - 7.5) / rx, (y - 7.5) / ry), w = 1.15 / rx;
      if (Math.abs(d - 1) < w) t.set(x, y, y > 7 ? [186, 246, 240] : [60, 176, 178]);
    }
  });
  make('vibration', (t) => {
    t.data.fill(0);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d < 5.4 && !(d > 2.6 && d < 3.6)) t.set(x, y, d < 1.6 ? [238, 255, 255] : d < 2.7 ? [92, 232, 236] : [18, 128, 146]); }
  });
  make('mace', (t) => art(t, ['......dddddd', '.....dhlllbbd', '.....dlkbbkbsd', '....dhlbbbbbsd', '....dlbbkkbbsd', '....dlbkkbbbsd', '....dbkbbbkbsd', '.....dbbbbssd', '....ododddddd', '...ohlod', '..ohlwo', '.ohlwo', 'ohlwo', 'olwo', '.oo'], { ...tones([104, 112, 128]), k: [44, 50, 62], o: [48, 52, 78], l: [140, 150, 172], w: [98, 112, 168] }, 1, 0));
  // A trident of sea-green metal: three barbed points, a collar, and a long shaft bound with cord.
  make('trident', (t) => art(t, ['..........d.dd', '.........ddldld', '........dl.dlld', '.......dls.dldd', '.......dlddldbd', '........dbldbld', '........obbbldb', '.......obkbddb', '......owcbo', '.....owbo', '....owbo', '...owco', '..owbo', '.owbo', 'owbo', '.oo'],
    { d: [22, 74, 76], l: [132, 214, 196], s: [86, 164, 152], b: [58, 138, 130], k: [36, 104, 102], o: [20, 52, 58], w: [104, 172, 160], c: [196, 168, 104] }));
  // Its colours, a texel each: along the shaft in the first row, of the head in the second (see tridentModel).
  make('trident_held', (t) => {
    t.data.fill(0);
    for (let i = 0; i < 16; i++) t.set(i, 0, ([[54, 122, 118], [68, 142, 134], [60, 130, 124], [80, 156, 146], [64, 136, 130], [48, 112, 110]] as RGB[])[i * 5 % 6]);
    ([[26, 82, 84], [44, 112, 110], [74, 154, 144], [110, 190, 174], [160, 228, 210], [186, 158, 98], [146, 118, 70], [20, 58, 64]] as RGB[]).forEach((c, i) => t.set(i, 1, c));
  });
  const PAPER = { o: [110, 92, 58] as RGB, p: [226, 208, 164] as RGB, l: [242, 230, 194] as RGB, s: [192, 172, 126] as RGB };
  const paper = (t: Tile, on: string[], c: Record<string, RGB>) => { art(t, ['.ooooooooooooo.', 'ollllllllllllso', 'olppppppppppsso', 'olppppppppppppo', '.oppppppppppppo', 'olppppppppppppo', 'olpppppppppppso', 'olppppppppppppo', 'olpppppppppppo.', 'olppppppppppppo', 'olppppppppppppo', '.osppppppppppso', 'ossssssssssssso', '.oooooooooooooo'], PAPER, 0, 1); on.forEach((row, y) => [...row].forEach((k, x) => { if (c[k]) t.set(2 + x, 3 + y, c[k]); })); };
  make('map', (t) => paper(t, [], {}));
  const LAND = { g: [118, 150, 84] as RGB, w: [92, 134, 176] as RGB, r: [190, 36, 30] as RGB, k: [96, 80, 54] as RGB };
  make('filled_map', (t) => paper(t, ['wwgggggg..', 'wwwggggggg', '.wwwgggggg', 'wwwwwggkgg', 'wwwwggggg.', 'wwwggggwww', 'wwgggwwwww', '.wggwwwwww'], LAND));
  make('treasure_map', (t) => paper(t, ['kk........', '..k..ggg..', '..k.ggggg.', '...kk.r.r.', '......kr..', '..gg..r.r.', '.ggg......', '..g..wwww.'], LAND));
  make('explorer_map', (t) => paper(t, ['....k.....', '...k.k....', '..k...k...', '..kkkkk...', '..k.r.k.gg', '..k.r.kggg', '.ggggggggg', '..gg..ggg.'], LAND));

  const trim = (id: string, plate: [RGB, RGB, RGB, RGB], ink: RGB, mark: string[]) => make(`${id}_armor_trim_smithing_template`, (t) => template(t, r, plate, ink, mark));
  const by = (c: RGB): [RGB, RGB, RGB, RGB] => [scale(c, 0.45), scale(c, 0.72), c, mixc(c, [255, 255, 255], 0.28)];
  const stone = by([128, 128, 130]), sand = by([210, 192, 142]), clay = by([152, 94, 68]), slate = by([72, 74, 84]);
  trim('sentry', stone, [62, 66, 72], ['########', '#......#', '#.####.#', '#.#++#.#', '#.#++#.#', '#.####.#', '#......#', '########']);
  trim('dune', sand, [138, 96, 48], ['...##...', '..####..', '.##++##.', '##++++##', '........', '########', '.######.', '..####..']);
  trim('coast', by([150, 126, 92]), [54, 92, 124], ['.##..##.', '#..##..#', '........', '.##..##.', '#..##..#', '........', '.##..##.', '#..##..#']);
  trim('wild', by([106, 132, 78]), [44, 66, 36], ['##....##', '.##..##.', '..####..', '#..##..#', '#..##..#', '..####..', '.##..##.', '##....##']);
  trim('ward', slate, [70, 196, 198], ['#.#..#.#', '#.####.#', '#.#++#.#', '..#++#..', '#.#..#.#', '#.####.#', '#......#', '.#....#.']);
  trim('silence', slate, [28, 126, 138], ['...##...', '.######.', '#..++..#', '#.+##+.#', '#.+##+.#', '#..++..#', '.######.', '...##...']);
  trim('eye', by([218, 220, 160]), [38, 112, 84], ['........', '..####..', '.#++++#.', '#++##++#', '#++##++#', '.#++++#.', '..####..', '........']);
  trim('vex', by([150, 152, 160]), [70, 108, 140], ['#......#', '##.##.##', '.######.', '..#++#..', '..#++#..', '.######.', '..#..#..', '.#....#.']);
  trim('tide', by([98, 160, 146]), [30, 74, 76], ['..#..#..', '.##..##.', '##.##.##', '#..##..#', '...##...', '#.####.#', '########', '.#.##.#.']);
  trim('wayfinder', clay, [226, 196, 150], ['...##...', '...##...', '..#++#..', '##+##+##', '##+##+##', '..#++#..', '...##...', '...##...']);
  trim('shaper', clay, [84, 42, 28], ['######..', '#....#..', '#.#####.', '#.#..#.#', '###..#.#', '..#..###', '..####..', '........']);
  trim('raiser', clay, [230, 170, 84], ['...##...', '..####..', '.##..##.', '##.##.##', '..####..', '.##..##.', '##....##', '........']);
  trim('host', clay, [240, 226, 200], ['########', '#..##..#', '#..##..#', '########', '#..##..#', '#..##..#', '########', '........']);
  trim('spire', by([170, 126, 170]), [92, 40, 104], ['...##...', '...##...', '..#++#..', '..#++#..', '.##++##.', '.#.++.#.', '##.##.##', '#..##..#']);
  trim('flow', by([92, 108, 150]), [190, 206, 246], ['..#####.', '.#.....#', '#..###.#', '#.#..#.#', '#.#..#.#', '#..##..#', '.#....#.', '..####..']);
  trim('bolt', by([178, 104, 76]), [88, 182, 156], ['....##..', '...##...', '..##....', '.######.', '....##..', '...##...', '..##....', '.#......']);
  const looks: Record<string, [RGB, RGB]> = { 13: [[240, 200, 90], [250, 244, 210]], cat: [[72, 220, 70], [190, 250, 160]], otherside: [[82, 86, 214], [120, 230, 220]], relic: [[210, 110, 70], [96, 210, 196]], 5: [[20, 88, 98], [130, 240, 228]], precipice: [[190, 116, 80], [92, 170, 140]], creator: [[120, 220, 200], [230, 150, 100]], creator_music_box: [[230, 160, 110], [120, 220, 200]], bounce: [[250, 120, 180], [120, 200, 250]], flurry: [[190, 230, 250], [250, 252, 255]] };
  for (const [id, look] of Object.entries(looks)) make(`music_disc_${id}`, (t) => disc(t, look));
  make('flow_banner_pattern', (t) => sheet(t, r, ['.######.', '#......#', '#.####.#', '#.#..#.#', '#.##.#.#', '#....#.#', '.####..#', '......#.'], [70, 90, 150]));
  make('guster_banner_pattern', (t) => sheet(t, r, ['##....##', '#.#..#.#', '.######.', '..#++#..', '.######.', '..####..', '...##...', '.##..##.'], [90, 110, 170]));
}
