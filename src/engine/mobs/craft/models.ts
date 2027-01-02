import { BOAT_TYPES, boatOf, type BoatType, type BoatWood, type CraftType } from '../../../mobs/crafts';
import { WOOD_TONES } from '../../craftTiles';
import { hash3, mix, mul, noise3, shade } from '../animals';
import { GLOW, type CubeDef, type Face, type ModelDef, type PartDef, type RGB, type RGBA } from '../model';
import { rgb } from '../wild/rig';

/**
 * The three watercraft. Pixels of 1/16 block, the keel at 0 and the bow
 * towards -Z. Every box names what it is made of, and the painter goes by
 * that. Their glass is a second model, drawn over the first and seen through.
 */
type Mat = 'paint' | 'trim' | 'white' | 'deck' | 'steel' | 'dark' | 'chrome' | 'leather' | 'dash' | 'wood' | 'crate' | 'rope' | 'buoy' | 'lamp' | 'red' | 'green' | 'bell' | 'glass' | 'floor' | 'engine' | 'brass';
type Box = [mat: Mat, x: number, y: number, z: number, w: number, h: number, d: number, more?: Partial<CubeDef>];
interface Piece { name: string; parent?: string; pivot: [number, number, number]; rest?: [number, number, number]; boxes: Box[] }

function assemble(pieces: Piece[], look: Look): ModelDef {
  const mats = new Map(pieces.map((p) => [p.name, p.boxes.map((b) => b[0])]));
  const parts: PartDef[] = pieces.map((p) => ({ name: p.name, parent: p.parent, pivot: p.pivot, rest: p.rest, cubes: p.boxes.map(([, x, y, z, w, h, d, more]) => ({ from: [x, y, z], size: [w, h, d], ...more })) }));
  return { parts, paint: (part, cube, face, u, v, w, h, p) => material(mats.get(part)![cube], look, face, u, v, w, h, p) };
}
/** Both sides alike. */
const pair = (mat: Mat, x: number, y: number, z: number, w: number, h: number, d: number, more?: Partial<CubeDef>): Box[] => [[mat, x, y, z, w, h, d, more], [mat, -x - w, y, z, w, h, d, more]];

/** A craft's own colours: its paint, the band along it, what lies under water, and how high that comes. */
interface Look { paint: RGB; band: RGB; bottom: RGB; water: number; bandAt: [number, number]; rivets: boolean }

function material(mat: Mat, look: Look, face: Face, u: number, v: number, w: number, h: number, p: [number, number, number]): RGB | RGBA | null {
  const n = noise3(p[0], p[1], p[2], 5, 77), fine = hash3(Math.round(p[0] * 2), Math.round(p[1] * 2), Math.round(p[2] * 2), 78);
  const edge = Math.min(u, v, w - 1 - u, h - 1 - v), wall = face !== 'top' && face !== 'bottom';
  const grain = (c: RGB, k: number): RGB => mul(c, 1 - k / 2 + fine * k);
  switch (mat) {
    case 'paint': {
      let c = p[1] < look.water ? look.bottom : wall && p[1] >= look.bandAt[0] && p[1] < look.bandAt[1] ? look.band : look.paint;
      // Spray and weather: paler above the water line, a little grime at it.
      if (wall && Math.abs(p[1] - look.water - 0.5) < 0.6) c = mul(c, 0.82);
      c = mul(c, 0.95 + n * 0.1);
      if (look.rivets) {
        // Plates a dozen pixels long, with their rivets beside each seam.
        const run = Math.round(face === 'front' || face === 'back' ? p[0] + 60 : p[2] + 60), seam = ((run % 12) + 12) % 12;
        if (wall || face === 'top') { if (seam === 0) c = mul(c, 0.8); else if ((seam === 1 || seam === 11) && Math.round(wall ? p[1] : p[0] + 60) % 3 === 0) c = mix(c, [255, 255, 255], 0.22); }
        if (wall && noise3(p[0], p[1] * 0.35, p[2], 2.4, 79) > 0.8 && p[1] < look.bandAt[0]) c = mix(c, rgb(0x8a4a26), 0.38); // rust runs down
      } else if (face === 'top' && edge === 0) c = mix(c, [255, 255, 255], 0.25);
      return grain(shade(c, face, u, v, w, h, 0.1), 0.04);
    }
    case 'trim': return grain(shade(look.band, face, u, v, w, h, 0.1), 0.05);
    case 'white': return grain(shade(rgb(0xe9ebea), face, u, v, w, h, 0.1), 0.04);
    case 'deck': {
      // Teak: narrow planks along the ship, dark caulking between.
      const x = Math.round(face === 'top' ? p[0] + 60 : p[1] + 60), plank = Math.floor(x / 3);
      if (x % 3 === 0 && edge !== 0) return rgb(0x3c2a1a);
      return grain(mul(mix(rgb(0xb98a55), rgb(0x9c6f3f), hash3(plank, Math.floor((p[2] + 100 + plank * 5) / 13), 0, 80)), wall ? 0.78 : 1), 0.12);
    }
    case 'floor': {
      // Ribbed metal underfoot.
      const k = (Math.round(p[0] + 60) + Math.round(p[2] + 60)) % 4 === 0 ? 1.18 : 1;
      return grain(mul(rgb(0x565c61), wall ? 0.75 : k), 0.08);
    }
    case 'steel': return grain(shade(mix(rgb(0x8b949a), rgb(0x79838a), n), face, u, v, w, h, 0.14), 0.06);
    case 'dark': return grain(shade(rgb(0x2b2f33), face, u, v, w, h, 0.1), 0.1);
    case 'chrome': return shade(mix(rgb(0xb9c3c9), rgb(0xf1f6f8), wall ? (v < h / 2 ? 0.9 : 0.25) : 0.8), face, u, v, w, h, 0);
    case 'brass': return shade(mix(rgb(0xa8772c), rgb(0xe6bf62), wall ? (v < h / 2 ? 0.8 : 0.3) : 0.75), face, u, v, w, h, 0.05);
    case 'leather': {
      const tuft = Math.round(face === 'top' ? p[2] + 60 : p[1] + 60) % 4 === 0;
      return grain(shade(mul(look.rivets ? rgb(0x6d4a30) : rgb(0xd9d3c6), tuft ? 0.86 : 1), face, u, v, w, h, 0.12), 0.05);
    }
    case 'dash': {
      if (face !== 'back') return shade(rgb(0x2e3338), face, u, v, w, h, 0.1);
      // Seen by whoever steers: round gauges that glow, and a row of switches.
      const cx = u % 6 - 2.5, cy = v - 2.5;
      if (v < 6 && w - u > 1 && Math.hypot(cx, cy) < 2.3) {
        const lit = Math.hypot(cx, cy) < 1.7 ? (Math.floor(u / 6) % 2 ? rgb(0x7fe3d2) : rgb(0xf4d48a)) : rgb(0xc9d2d6);
        const needle = Math.abs(cx + cy * (Math.floor(u / 6) % 3 - 1)) < 0.5 && cy < 0.6;
        return needle ? rgb(0x20262a) : [lit[0], lit[1], lit[2], GLOW];
      }
      if (v === 7 && u % 2 === 0 && u > 0 && u < w - 1) return hash3(u, w, 3, 81) > 0.6 ? [226, 92, 62, GLOW] : rgb(0xaab2b6);
      return shade(rgb(0x363c42), face, u, v, w, h, 0.1);
    }
    case 'engine': {
      if (wall && v >= 2 && v <= 3) return shade(look.band, face, u, v, w, h, 0);
      if (wall && v > 4 && v < h - 1 && v % 2 === 0 && edge > 0) return rgb(0x15181a); // louvres
      return shade(rgb(0x33383d), face, u, v, w, h, 0.12);
    }
    case 'wood': return grain(shade(mix(rgb(0x7a4f2a), rgb(0x5f3b1e), n), face, u, v, w, h, 0.1), 0.12);
    case 'crate': {
      const c = edge === 0 ? rgb(0x6b4526) : Math.round(face === 'top' ? p[2] + 60 : p[1] + 60) % 4 === 0 ? rgb(0x5a3a20) : rgb(0x9b6f41);
      return grain(shade(c, face, u, v, w, h, 0.1), 0.12);
    }
    case 'rope': return grain(shade((Math.round(p[0] + p[1] + p[2]) & 1) ? rgb(0xcbb387) : rgb(0xa88e62), face, u, v, w, h, 0.1), 0.08);
    case 'buoy': return grain(shade((u + v) % 6 < 3 ? rgb(0xe8622a) : rgb(0xf3efe6), face, u, v, w, h, 0.05), 0.04);
    case 'lamp': return face === 'front' && edge > 0 ? [255, 246, 206, GLOW] : face === 'front' ? rgb(0xc4ccd0) : shade(rgb(0x4a5157), face, u, v, w, h, 0.1);
    case 'red': return [244, 62, 48, GLOW];
    case 'green': return [70, 232, 104, GLOW];
    case 'bell': return shade(rgb(0xd8a63c), face, u, v, w, h, 0.1);
    case 'glass': {
      if (edge === 0) return [214, 238, 244, 120];
      // A slanted glint, and otherwise hardly anything.
      const g = (u + v) % 17;
      return g < 2 ? [240, 252, 255, 92] : g === 4 ? [230, 248, 255, 70] : [168, 214, 226, 34];
    }
  }
}

// --- Motor boat --------------------------------------------------------------------------------

const MOTOR: Look = { paint: rgb(0xf1f1ec), band: rgb(0xd2392f), bottom: rgb(0x23344a), water: 4, bandAt: [5, 8], rivets: false };
const MOTOR_BOAT = assemble([
  { name: 'body', pivot: [0, 4, 6], boxes: [
    ['paint', -10, 0, -10, 20, 5, 32], ['floor', -9, 4.6, -9, 18, 0.5, 30, { skip: ['bottom'] }],
    ...pair('paint', 9, 2, -10, 3, 8, 33), ['paint', -12, 2, 20, 24, 8, 3],
    // The bow, narrower and higher step by step.
    ['paint', -11, 0.6, -15, 22, 10, 5], ['paint', -9, 1.6, -19, 18, 9.4, 4], ['paint', -6, 3, -22.5, 12, 8.4, 3.5], ['paint', -2.5, 5, -25, 5, 6.8, 2.5],
    ['trim', -1, 11, -22, 2, 0.6, 9, { skip: ['bottom'] }],
    // Rubbing strakes and rails.
    ...pair('chrome', 11.6, 9.2, -10, 0.9, 1.2, 33), ...pair('chrome', 7, 13, -19, 0.8, 0.8, 8), ...pair('chrome', 7, 10.8, -18.6, 0.8, 2.4, 0.8), ...pair('chrome', 7, 10.8, -12.4, 0.8, 2.4, 0.8),
    ['chrome', -7.8, 13, -19.4, 15.6, 0.8, 0.8],
    // Dash, seats and what holds the screen.
    ['dash', -9, 5, -10, 18, 7, 2.5], ['white', -9.5, 11.6, -11.5, 19, 1, 4.5],
    ...pair('chrome', 9.4, 12, -11, 0.8, 6, 0.8), ['chrome', -10.2, 18, -11, 20.4, 0.8, 0.8],
    ['leather', -6.5, 5, -3, 13, 4, 7], ['leather', -6.5, 9, 3.4, 13, 6.5, 2], ['leather', -8.5, 5, 10.6, 17, 4, 7], ['leather', -8.5, 9, 17.4, 17, 5, 2],
    // Lights: red to port, green to starboard, one ahead.
    ['red', -8.6, 10.6, -17, 1.4, 1.2, 2], ['green', 7.2, 10.6, -17, 1.4, 1.2, 2], ['lamp', -1.5, 11.6, -21.6, 3, 2.4, 2],
    ...pair('buoy', 12.2, 4.6, 4, 1.6, 4.6, 2), ...pair('rope', 12.4, 8.4, 4.6, 0.6, 1.6, 0.8),
  ] },
  { name: 'wheel', parent: 'body', pivot: [0, 13, -6.6], rest: [-28, 0, 0], boxes: [
    ['dark', -3, 15.2, -7, 6, 0.9, 0.9], ['dark', -3, 10, -7, 6, 0.9, 0.9], ...pair('dark', 2.4, 10.6, -7, 0.9, 5, 0.9), ['chrome', -2.6, 12.6, -6.9, 5.2, 0.8, 0.6], ['chrome', -0.8, 12.2, -7.6, 1.6, 1.6, 1.4],
  ] },
  { name: 'engine', parent: 'body', pivot: [0, 9, 23.5], boxes: [
    ['engine', -4, 8, 22.6, 8, 8, 7], ['dark', -3, 16, 23.4, 6, 1, 5], ['steel', -2.4, 5, 22.8, 4.8, 3.4, 4.4], ['dark', -1.3, -3.4, 24, 2.6, 9, 3.6], ['steel', -3.4, 1.4, 23.6, 6.8, 0.7, 6], ['dark', -0.5, -5.4, 24.6, 1, 2.4, 2.6], ['steel', -1.4, -2.6, 23.4, 2.8, 2.4, 5],
  ] },
  { name: 'prop', parent: 'engine', pivot: [0, -1.4, 29], boxes: [['brass', -0.7, -2.1, 28.4, 1.4, 1.4, 1.8], ['brass', -3.4, -2, 28.8, 6.8, 1.2, 0.6], ['brass', -0.6, -4.8, 28.8, 1.2, 6.8, 0.6]] },
], MOTOR);
const MOTOR_GLASS = assemble([{ name: 'body', pivot: [0, 4, 6], boxes: [['glass', -9.4, 12.6, -10.9, 18.8, 5.4, 0.6], ...pair('glass', 9.5, 12, -10.2, 0.6, 5.4, 6)] }], MOTOR);

// --- Iron expedition boat ------------------------------------------------------------------------

const IRON: Look = { paint: rgb(0x5f7480), band: rgb(0xd98a2b), bottom: rgb(0x7a2f28), water: 7, bandAt: [13, 15], rivets: true };
const EXPEDITION_BOAT = assemble([
  { name: 'body', pivot: [0, 7, 0], boxes: [
    ['paint', -16, 0, -22, 32, 8, 56], ['deck', -15, 7.6, -22, 30, 0.8, 55, { skip: ['bottom'] }],
    ...pair('paint', 15, 4, -22, 3, 13, 58), ['paint', -18, 4, 33, 36, 13, 3],
    // An icebreaker's bow: heavy plates that rise ahead.
    ['paint', -17, 1, -27, 34, 16.6, 5], ['paint', -14, 2, -31.5, 28, 16.4, 4.5], ['paint', -10, 3.4, -35.5, 20, 16, 4], ['paint', -6, 5.4, -38.5, 12, 15, 3], ['steel', -1.5, 4, -41.5, 3, 18, 3.4],
    ['steel', -15, 17.4, -27, 30, 0.8, 4, { skip: ['bottom'] }], ...pair('steel', 17.6, 15.6, -22, 1, 1.8, 58), ['steel', -18.4, 15.6, 35.4, 36.8, 1.8, 1],
    // Rail about the foredeck, anchor and bell.
    ...pair('chrome', 13, 17.6, -26.5, 0.8, 5, 0.8), ...pair('chrome', 8.6, 18.4, -34, 0.8, 4.4, 0.8), ...pair('chrome', 13, 22, -26.5, 0.8, 0.8, 5), ['dark', 14.2, 9, -31.4, 1.6, 6.6, 1.6], ['dark', 14.2, 9, -33.4, 1.6, 1.6, 5.4],
    ['steel', -2, 19.4, -33, 4, 2.4, 3], ['rope', -1.6, 19.8, -33.6, 3.2, 1.8, 4],
    // Bench in the bow, lashed boxes beside it.
    ['wood', -7, 8, -22, 14, 5.4, 6], ['crate', 8.4, 8, -20, 6, 6, 7], ['rope', 8.2, 10.4, -20.2, 6.4, 1, 7.4],
    // The bridge.
    ['paint', -13, 8, -8, 26, 14, 2], ['dash', -9, 14.6, -6, 18, 8, 2.6], ['dark', -10, 22, -6.4, 20, 0.8, 3.6],
    ...pair('steel', 12, 22, -8, 1.8, 18, 1.8), ...pair('steel', 12, 8, 12, 1.8, 32, 1.8), ...pair('paint', 12.2, 8, -6, 1.6, 9, 8), ['paint', -15, 40, -10, 30, 2, 25], ['trim', -15.4, 39.4, -10.4, 30.8, 1, 25.8],
    ['leather', -4, 12, 0, 8, 3.6, 6.6], ['leather', -4, 15.6, 6, 8, 9, 1.8], ['dark', -1.4, 8, 2, 2.8, 4, 2.8],
    // Benches aft, and the cargo behind them.
    ['leather', -14.4, 8, 19, 28.8, 6, 6.6], ['leather', -14.4, 14, 25.2, 28.8, 5, 1.6], ['crate', -14, 8, 27, 11, 10, 6], ['crate', -1, 8, 27, 8, 7.4, 6], ['wood', 8, 8, 27, 6, 9, 6], ['steel', 7.8, 10, 26.8, 6.4, 0.8, 6.4], ['steel', 7.8, 14.4, 26.8, 6.4, 0.8, 6.4], ['rope', -14.2, 12.4, 26.8, 11.4, 1, 6.4],
    // Funnel, mast, lights and lifebuoys.
    ['dark', 7.6, 42, 7, 5, 9, 5], ['trim', 7.4, 47.4, 6.8, 5.4, 1.8, 5.4], ['steel', -9.6, 42, 8, 1.4, 14, 1.4], ['red', -9.8, 56, 7.8, 1.8, 1.8, 1.8],
    ['lamp', -3, 42, -9.6, 6, 5, 4], ['red', -15.8, 36, -9, 1.6, 2, 2.4], ['green', 14.2, 36, -9, 1.6, 2, 2.4], ['bell', 6, 36.6, -9.6, 2.4, 2.4, 2.4],
    ...pair('buoy', 18.2, 8.6, 14, 1.4, 1.8, 7), ...pair('buoy', 18.2, 13.6, 14, 1.4, 1.8, 7), ...pair('buoy', 18.2, 10.4, 14, 1.4, 3.2, 1.8), ...pair('buoy', 18.2, 10.4, 19.2, 1.4, 3.2, 1.8),
    ...pair('dark', 18.2, 7, -14, 1.6, 4.4, 4.4), ...pair('dark', 18.2, 7, 2, 1.6, 4.4, 4.4),
  ] },
  { name: 'wheel', parent: 'body', pivot: [0, 24, -3.2], rest: [-14, 0, 0], boxes: [
    ['wood', -4, 27, -3.6, 8, 1.1, 1], ['wood', -4, 20, -3.6, 8, 1.1, 1], ...pair('wood', 3, 20.8, -3.6, 1.1, 6.6, 1), ['wood', -5.6, 23.6, -3.5, 11.2, 0.9, 0.8], ['wood', -0.45, 18.4, -3.5, 0.9, 11.2, 0.8], ['brass', -1, 23, -4, 2, 2, 1.8],
  ] },
  { name: 'radar', parent: 'body', pivot: [-8.9, 52, 8.7], boxes: [['white', -13, 51.4, 8, 8.4, 1.8, 1.4], ['dark', -9.6, 50.4, 8, 1.4, 1.2, 1.4]] },
  { name: 'rudder', parent: 'body', pivot: [0, 5, 37], boxes: [['steel', -0.8, 0, 36.4, 1.6, 9, 5], ['dark', -1, 9, 36, 2, 3, 2]] },
  { name: 'prop', parent: 'body', pivot: [0, 3, 35], boxes: [['brass', -1, 2, 34, 2, 2, 2], ['brass', -4, 2.2, 34.6, 8, 1.6, 0.8], ['brass', -0.8, -1, 34.6, 1.6, 8, 0.8]] },
], IRON);
const EXPEDITION_GLASS = assemble([{ name: 'body', pivot: [0, 7, 0], boxes: [['glass', -12, 22, -7.4, 24, 17.4, 0.6], ...pair('glass', 12.8, 17, -6, 0.6, 22.4, 8)] }], IRON);

// --- Submarine -----------------------------------------------------------------------------------

const SUB: Look = { paint: rgb(0xe9ae2c), band: rgb(0x2c6e7d), bottom: rgb(0xc98d1c), water: 3, bandAt: [10, 13], rivets: true };
const SUBMARINE = assemble([
  { name: 'body', pivot: [0, 15, 0], boxes: [
    // The tub, open above: you sit in it with the glass before you.
    ['paint', -11, 0.6, -18, 22, 4, 38], ['floor', -10, 4.2, -17, 20, 0.8, 35, { skip: ['bottom'] }], ...pair('paint', 11, 3, -17, 3, 13.4, 36), ...pair('steel', 10.6, 16.2, -17, 3.8, 1.2, 36),
    ['paint', -12, 2.4, -22, 24, 12, 5], ['paint', -9, 4, -25.6, 18, 9.4, 3.6], ['steel', -11.4, 14.2, -22.6, 22.8, 1.2, 5.4],
    // Hoops and roof.
    ...pair('steel', 11.6, 17, -4, 1.6, 14.6, 1.8), ...pair('steel', 11.6, 17, 8, 1.6, 14.6, 1.8), ['paint', -12, 31, -5, 24, 2.6, 24], ['trim', -12.4, 30.4, -5.6, 24.8, 1, 1.4],
    // Bulkhead and tail.
    ['paint', -13, 3, 18, 26, 29, 4], ['paint', -10, 5, 22, 20, 23, 3.6], ['paint', -6.6, 8.6, 25.6, 13.2, 16, 3], ['dark', -3, 12, 28.4, 6, 8, 2],
    // Hatch with its wheel, periscope, tanks along the sides.
    ['steel', -5.4, 33.4, 3, 10.8, 2, 10.8], ['brass', -3.4, 35.4, 5, 6.8, 0.9, 0.9], ['brass', -0.5, 35.4, 5.2, 0.9, 0.9, 6.6], ['steel', 7, 33.4, 14, 1.8, 9, 1.8], ['dark', 6.6, 41.4, 12.4, 2.6, 2.4, 3.4],
    ...pair('trim', 13.4, 3.4, -8, 3.4, 5.4, 22), ...pair('steel', 13.2, 3, -4, 3.9, 6.2, 1.6), ...pair('steel', 13.2, 3, 8, 3.9, 6.2, 1.6),
    ...pair('lamp', 9.6, 4.4, -26.6, 4, 4, 4.4), ['lamp', -2.4, 2, -27, 4.8, 3.4, 3], ['red', -14.8, 17.6, -2, 1.2, 1.6, 2], ['green', 13.6, 17.6, -2, 1.2, 1.6, 2],
    // Claw arms, folded.
    ...pair('steel', 5.6, 0.8, -27, 1.6, 1.8, 6), ...pair('brass', 5.2, 0.2, -30, 2.4, 2.6, 3),
    // Inside.
    ['dash', -9, 8, -21, 18, 10, 3.4], ['dark', -9.6, 18, -21.2, 19.2, 0.9, 4.4], ...pair('steel', 11.2, 15.4, -21.8, 1.1, 16.4, 1.1), ['steel', -12, 31.4, -21.8, 24, 1.1, 1.1], ...pair('steel', 11.2, 31.4, -21, 1.1, 1.1, 17), ['leather', -5, 5, -13, 10, 5, 7], ['leather', -5, 10, -6.4, 10, 8, 1.8], ['leather', -5, 5, 5.4, 10, 5, 7], ['leather', -5, 10, 12, 10, 8, 1.8], ['brass', 8, 20, 17, 2, 6, 1.2], ['red', -9, 26, 17.4, 3, 1.4, 0.7],
  ] },
  { name: 'wheel', parent: 'body', pivot: [0, 18.6, -16.4], rest: [-24, 0, 0], boxes: [...pair('dark', 2.2, 17.6, -16.8, 1, 3.6, 1), ['dark', -3.2, 17, -16.8, 6.4, 0.9, 1], ['steel', -0.6, 13.6, -17, 1.2, 3.8, 1.2]] },
  { name: 'rudder', parent: 'body', pivot: [0, 16, 26.6], boxes: [['trim', -0.8, 24, 23, 1.6, 9.4, 7.4], ['trim', -0.8, -0.6, 23, 1.6, 9, 7.4]] },
  { name: 'planes', parent: 'body', pivot: [0, 16, 25], boxes: [['trim', 6, 15.2, 22, 11, 1.6, 7], ['trim', -17, 15.2, 22, 11, 1.6, 7]] },
  { name: 'prop', parent: 'body', pivot: [0, 16, 31], boxes: [['brass', -1.2, 14.8, 30, 2.4, 2.4, 2.6], ['brass', -7, 15, 30.8, 14, 2, 0.8], ['brass', -1, 9, 30.8, 2, 14, 0.8]] },
], SUB);
const SUB_GLASS = assemble([{ name: 'body', pivot: [0, 15, 0], boxes: [
  ['glass', -12, 15.4, -21.4, 24, 16.6, 17.4], ['glass', -9, 16.6, -25, 18, 13, 3.6], ['glass', -9, 32, -19, 18, 1.8, 14], ...pair('glass', 12, 17.4, -2.2, 0.8, 13, 10.2), ...pair('glass', 12, 17.4, 9.8, 0.8, 13, 8),
] }], SUB);

/** The opening of each hull, as rectangles [x0, z0, x1, z1, height] in pixels: below them there is no sea (MobRenderer.well). */
export const CRAFT_WELLS: Record<CraftType, [number, number, number, number, number][]> = {
  ...(Object.fromEntries(BOAT_TYPES.map((t) => [t, boatOf(t)!.raft ? [] : [[-8, -14, 8, 14, 9]]])) as unknown as Record<BoatType, [number, number, number, number, number][]>),
  motor_boat: [[-9.2, -10, 9.2, 20.5, 9.6]],
  expedition_boat: [[-15.2, -22, 15.2, 33.4, 15.6]],
  submarine: [[-11.4, -21.6, 11.4, 18.4, 16]],
};

// --- Java's boats and rafts ------------------------------------------------------------------------

/** What a boat is made of: boards of its wood along it, a chest like any other. */
function timber(wood: BoatWood, what: 'hull' | 'oar' | 'chest' | 'lock', face: Face, u: number, v: number, w: number, h: number, p: [number, number, number]): RGB {
  const { plank, heart } = WOOD_TONES[wood], fine = hash3(Math.round(p[0] * 2) + 90, Math.round(p[1] * 2) + 90, Math.round(p[2] * 2) + 90, 91);
  const edge = Math.min(u, v, w - 1 - u, h - 1 - v);
  if (what === 'lock') return shade(mix(rgb(0xb9bec2), rgb(0xe8ecee), v < h / 2 ? 0.8 : 0.2), face, u, v, w, h, 0.05);
  if (what === 'chest') {
    const rim = edge === 0 || (face === 'top' ? edge <= 1 : false);
    return mul(shade(rim ? rgb(0x5f4220) : mix(rgb(0xa6762f), rgb(0xb98a3e), hash3(Math.floor(p[1] / 2) + 40, 0, 0, 92)), face, u, v, w, h, 0.06), 0.95 + fine * 0.1);
  }
  if (what === 'oar') return mul(shade(mix(plank, heart[2], 0.35), face, u, v, w, h, 0.1), 0.93 + fine * 0.14);
  const along = face === 'front' || face === 'back' ? p[0] + 64 : p[2] + 64, across = face === 'top' || face === 'bottom' ? p[0] + 64 : p[1] + 64;
  if (wood === 'bamboo') {
    // Canes lashed side by side, with a knot now and then.
    const cane = Math.floor(along / 4), at = ((along % 4) + 4) % 4, knot = Math.abs((((across + cane * 5) % 11) + 11) % 11) < 1;
    const c = knot ? heart[0] : mix(plank, heart[2], at > 1 && at < 2.6 ? 0.9 : 0.25);
    return mul(shade(at < 0.9 ? mul(c, 0.72) : c, face, u, v, w, h, 0.05), 0.95 + fine * 0.1);
  }
  const board = Math.floor(across / 3), seam = ((across % 3) + 3) % 3 < 1, joint = Math.abs((((along + board * 7) % 15) + 15) % 15) < 1;
  let c = mix(plank, heart[2], hash3(board, Math.floor((along + board * 7) / 15), 3, 93) * 0.35);
  if (seam && edge !== 0) c = mul(c, 0.74); else if (joint) c = mul(c, 0.8);
  if (face === 'top' && edge === 0) c = mix(c, heart[2], 0.5);
  return mul(shade(c, face, u, v, w, h, 0.08), 0.94 + fine * 0.12);
}

/** vanilla BoatModel, RaftModel and their chests: the bow towards -Z. */
function woodenBoat(type: BoatType): ModelDef {
  const { wood, chest, raft } = boatOf(type)!, up = raft ? 5.1 : 0;
  const hull: CubeDef[] = raft
    ? [{ from: [-10, 4.1, -14], size: [20, 4, 28] }, { from: [-8, 0.1, -14], size: [16, 4, 28] }]
    : [{ from: [-8, 0, -14], size: [16, 3, 28] }, { from: [-10, 3, -14], size: [2, 6, 28] }, { from: [8, 3, -14], size: [2, 6, 28] }, { from: [-8, 3, -16], size: [16, 6, 2] }, { from: [-9, 3, 14], size: [18, 6, 2] }];
  if (chest) hull.push({ from: [-6, 3 + up, 2], size: [12, 8, 12] }, { from: [-6, 11 + up, 2], size: [12, 4, 12] }, { from: [-1, 9 + up, 1], size: [2, 4, 1] });
  const y = raft ? 10 : 11, n = hull.length, oar = (side: 1 | -1): PartDef => ({
    name: side < 0 ? 'left' : 'right', parent: 'body', pivot: [side * 9, y, -3], order: 'YZX' as const,
    cubes: [{ from: [side < 0 ? 9 * -1 - 13 : 9 - 5, y - 2, -4], size: [18, 2, 2] }, { from: [side < 0 ? -9 - 15 : 9 + 8, y - 3, -3.5], size: [7, 6, 1] }],
  });
  return {
    parts: [{ name: 'body', pivot: [0, 6, 0], cubes: hull }, oar(-1), oar(1)],
    paint: (part, cube, face, u, v, w, h, p) => timber(wood, part !== 'body' ? 'oar' : chest && cube >= n - 3 ? cube === n - 1 ? 'lock' : 'chest' : 'hull', face, u, v, w, h, p),
  };
}

export const CRAFT_MODELS: Record<CraftType, { model: ModelDef; glass: ModelDef | null }> = {
  ...(Object.fromEntries(BOAT_TYPES.map((t) => [t, { model: woodenBoat(t), glass: null }])) as Record<BoatType, { model: ModelDef; glass: null }>),
  motor_boat: { model: MOTOR_BOAT, glass: MOTOR_GLASS },
  expedition_boat: { model: EXPEDITION_BOAT, glass: EXPEDITION_GLASS },
  submarine: { model: SUBMARINE, glass: SUB_GLASS },
};
