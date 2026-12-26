import { clear, type Make, type RGB, type Tile } from './TexturePainter';
import { HEAD_ART } from './headArt';

/** Heads as blocks wear the face of the creature itself (headArt.ts is made out of its model). */
export function paintHeads(make: Make): void {
  for (const [name, art] of Object.entries(HEAD_ART)) make(name, (t) => {
    clear(t);
    const wide = art[0].length / 6, x0 = 8 - wide / 2, top = name.endsWith('_top');
    art.forEach((row, y) => { for (let x = 0; x < wide; x++) { const n = parseInt(row.slice(x * 6, x * 6 + 6), 16), c: RGB = [n >> 16, n >> 8 & 255, n & 255]; t.set(x0 + x, y + 8, c); if (top) t.set(x0 + x, y + 4, c); } });
  });
  const PINK: RGB = [236, 168, 132], DARK: RGB = [196, 118, 96];
  make('piglin_head_snout', (t) => { clear(t); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, y >= 13 && (x === 7 || x === 8) ? [120, 62, 56] : (y + x) % 5 === 0 ? DARK : PINK); });
  make('piglin_head_ear', (t) => { clear(t); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, y > 12 ? DARK : (y * 3 + x) % 7 === 0 ? DARK : PINK); });
  // Somebody: brown hair, blue eyes, a plain face.
  const SKIN: RGB = [214, 160, 122], HAIR: RGB = [74, 48, 30];
  const rows = (t: Tile, art: string[]) => {
    clear(t);
    const K: Record<string, RGB> = { h: HAIR, H: [90, 60, 38], s: SKIN, S: [196, 142, 106], w: [246, 246, 246], b: [70, 98, 176], n: [178, 122, 90], m: [142, 84, 68] };
    art.forEach((row, y) => [...row].forEach((k, x) => { t.set(x + 4, y + 8, K[k]); t.set(x + 4, y, K[k]); }));
  };
  make('player_head_front', (t) => rows(t, ['hHhhhHhh', 'hhhHhhhh', 'hsssSssh', 'ssssssss', 'swbssbws', 'sssnnsss', 'ssmmmmss', 'SsssssSS']));
  make('player_head_side', (t) => rows(t, ['hhHhhhHh', 'hhhhHhhh', 'hHhhhhhs', 'hhhhhsss', 'hhhhssss', 'hhHSssss', 'hSssssss', 'SssssSss']));
  make('player_head_top', (t) => rows(t, ['hhHhhhHh', 'hHhhHhhh', 'hhhhhhHh', 'HhhHhhhh', 'hhhhhhhH', 'hhHhhHhh', 'hhhhhhhh', 'HhhhHhhh']));
}
