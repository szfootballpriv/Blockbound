import { GLOW, type ModelDef, type PartDef, type Pose, type RGB, type RGBA } from './model';
import { COW, grain, hash3, mix, mul, noise3, shade } from './animals';
import { SKELETON, humanoid } from './monsters';

/**
 * The creatures of Stage 12: own designs on vanilla's measures. The creeper
 * is moss and leaf mould with a mouth like a wound, the mooshroom a cow gone
 * to mushrooms, the parched and the frostbite are what a desert and an ice
 * cave make of the dead, the snow golem is three balls of snow under a
 * pumpkin, the ravager a grey mountain of a beast, and the creaking a dead
 * pale oak that has got up.
 */

// --- Creeper ------------------------------------------------------------------------

const LEAF: RGB = [92, 156, 74], LEAF_DARK: RGB = [54, 106, 48], LEAF_PALE: RGB = [150, 196, 128];
const PIT: RGB = [16, 22, 14];
function creeperHide(p: [number, number, number]): RGB {
  // Leaf litter: flecks one pixel wide, over slow blotches.
  const x = Math.floor(p[0]), y = Math.floor(p[1]), z = Math.floor(p[2]);
  const n = hash3(x, y, z, 1201), m = noise3(p[0], p[1], p[2], 4, 1202);
  let c = mix(LEAF, LEAF_DARK, Math.max(0, m - 0.35) * 1.3);
  if (n > 0.8) c = mix(c, LEAF_PALE, 0.6); else if (n < 0.2) c = mix(c, LEAF_DARK, 0.55);
  return grain(c, p, 0.08, 1203);
}
export const CREEPER: ModelDef = {
  parts: [
    { name: 'head', pivot: [0, 18, 0], cubes: [{ from: [-4, 18, -4], size: [8, 8, 8] }] },
    { name: 'body', pivot: [0, 18, 0], cubes: [{ from: [-4, 6, -2], size: [8, 12, 4] }] },
    { name: 'legFR', pivot: [2, 6, -4], cubes: [{ from: [0, 0, -6], size: [4, 6, 4] }] },
    { name: 'legFL', pivot: [-2, 6, -4], cubes: [{ from: [-4, 0, -6], size: [4, 6, 4] }] },
    { name: 'legBR', pivot: [2, 6, 4], cubes: [{ from: [0, 0, 2], size: [4, 6, 4] }] },
    { name: 'legBL', pivot: [-2, 6, 4], cubes: [{ from: [-4, 0, 2], size: [4, 6, 4] }] },
  ],
  paint(part, _cube, face, u, v, w, h, p): RGB {
    if (part === 'head' && face === 'front') {
      const row = ['........', '........', '.##..##.', '.##..##.', '...##...', '..####..', '..####..', '..#..#..'][v] ?? '';
      if (row[u] === '#') return v === 2 && (u === 1 || u === 5) ? [34, 46, 30] : PIT;
    }
    if (part.startsWith('leg') && p[1] < 2) {
      // Feet like roots: dark, with pale toes in front.
      if (face === 'front' && v === h - 1) return u % 2 ? [40, 58, 36] : [176, 190, 156];
      return shade(mul(creeperHide(p), 0.6), face, u, v, w, h, 0.1);
    }
    return shade(creeperHide(p), face, u, v, w, h, 0.12);
  },
};
/** What lightning leaves about one: a skin of blue sparks. */
export const CREEPER_CHARGE: ModelDef = {
  parts: CREEPER.parts.map((q) => ({ ...q, cubes: q.cubes.map((c) => ({ ...c, inflate: 1.6 })) })),
  paint(_part, _cube, face, u, v, _w, _h, p): RGBA {
    const n = Math.abs(Math.sin(p[0] * 0.9 + p[1] * 0.7 + noise3(p[0], p[1], p[2], 2.2, 1207) * 7) + Math.cos(p[2] * 0.9 - p[1] * 0.5));
    if (n < 0.22) return [206, 246, 255, 215];
    if (n < 0.5) return [110, 190, 255, 120];
    return hash3(u, v, face.length, 1208) > 0.9 ? [150, 214, 255, 90] : [60, 120, 230, 34];
  },
};

// --- Mooshroom ----------------------------------------------------------------------

/** Where mushrooms stand on it: part, x, y, z, height. */
const SPOTS: [string, number, number, number, number][] = [['body', 2, 22, -4, 7], ['body', -3, 22, 4, 6], ['head', 0.5, 23, -12, 6]];
const mushrooms = (part: string): PartDef['cubes'] => SPOTS.filter((s) => s[0] === part).flatMap(([, x, y, z, t]) => [
  { from: [x - 1, y - 0.5, z - 1], size: [2, t - 2, 2] },
  { from: [x - 3, y + t - 4, z - 3], size: [6, 3, 6] },
  { from: [x - 2, y + t - 1, z - 2], size: [4, 1, 4] },
] as PartDef['cubes']);
export function mooshroomModel(brown: boolean): ModelDef {
  const coat: RGB = brown ? [138, 104, 82] : [168, 24, 26], cap: RGB = brown ? [152, 112, 84] : [204, 34, 32];
  const own = new Map(COW.parts.map((q) => [q.name, q.cubes.length]));
  return {
    parts: COW.parts.map((q) => (q.name === 'body' || q.name === 'head' ? { ...q, cubes: [...q.cubes, ...mushrooms(q.name)] } : q)),
    paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
      const first = own.get(part) ?? 99;
      if (cube >= first) {
        const k = (cube - first) % 3;
        if (k === 0) return shade(grain([226, 216, 196], p, 0.06, 1210), face, u, v, w, h, 0.1);
        if (face === 'bottom') return shade([198, 170, 146], face, u, v, w, h, 0.25);
        if (!brown && hash3(Math.floor(p[0] / 1.5), Math.floor(p[1]), Math.floor(p[2] / 1.5), 1211) > 0.74) return [244, 232, 222];
        return shade(grain(cap, p, 0.08, 1212), face, u, v, w, h, 0.14);
      }
      const c = COW.paint(part, cube, face, u, v, w, h, p) as RGB | null;
      if (!c) return c;
      // The dark patches of a cow are red (or fawn) on this one; what is pale stays pale.
      const lum = (c[0] + c[1] + c[2]) / 3, warm = c[0] - c[2];
      if (lum < 100 && warm > 10 && !part.startsWith('horn')) return mul(coat, 0.72 + lum / 100 * 0.45);
      return c;
    },
  };
}

// --- The parched and the frostbite -----------------------------------------------------

const DRY: RGB = [206, 184, 140], DRY_DARK: RGB = [150, 122, 82], RAG: RGB = [186, 142, 84];
const dryBone = (p: [number, number, number]): RGB => grain(mix(DRY, DRY_DARK, Math.max(0, noise3(p[0], p[1], p[2], 1.8, 1220) - 0.45) * 1.7), p, 0.1, 1221);
const rag = (p: [number, number, number]): RGB => {
  const fold = Math.abs(Math.sin(p[1] * 1.5 + p[0] * 0.5 + p[2] * 0.4));
  return grain(mul(RAG, fold < 0.25 ? 0.68 : 0.9 + fold * 0.14), p, 0.1, 1222);
};
export const PARCHED: ModelDef = {
  parts: SKELETON.parts,
  paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
    if (part === 'armR' && cube > 0) return SKELETON.paint(part, cube, face, u, v, w, h, p);
    if (part === 'head') {
      if (face === 'front') {
        if (v <= 1) return shade(rag(p), face, u, v, w, h, 0.1);
        if ((v === 3 || v === 4) && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6))) return v === 4 && (u === 2 || u === 5) ? [214, 120, 40, GLOW] : [40, 26, 14];
        if (v === 5 && (u === 3 || u === 4)) return [58, 40, 24];
        if (v === 6 && u >= 1 && u <= 6) return u % 2 ? [226, 208, 166] : [70, 50, 30];
      }
      if (face === 'top' || face === 'back' || ((face === 'left' || face === 'right') && v < 4 + (u % 3))) return shade(rag(p), face, u, v, w, h, 0.1);
      return shade(dryBone(p), face, u, v, w, h, 0.12);
    }
    if (part === 'body') {
      const spine = Math.abs(p[0]) < 1.01, rib = p[1] > 15 && p[1] < 23.5 && Math.floor(p[1]) % 2 === 1;
      // A sash from the shoulder to the hip.
      if (Math.abs(p[0] * 0.9 + (p[1] - 18) * (face === 'back' ? -1 : 1) * 0.75) < 1.6 || p[1] > 23) return shade(rag(p), face, u, v, w, h, 0.1);
      return face === 'top' || face === 'bottom' || spine || rib || p[1] < 14 ? shade(dryBone(p), face, u, v, w, h, 0.12) : null;
    }
    if (part.startsWith('leg') && p[1] > 7 && p[1] < 12.1) return shade(rag(p), face, u, v, w, h, 0.1);
    if (part.startsWith('arm') && p[1] > 20) return shade(rag(p), face, u, v, w, h, 0.1);
    return shade(dryBone(p), face, u, v, w, h, 0.12);
  },
};

const RIME: RGB = [214, 236, 248], ICE: RGB = [120, 176, 220], COLD_SKIN: RGB = [122, 156, 176], COLD_DARK: RGB = [70, 98, 122];
const coldFlesh = (p: [number, number, number]): RGB => {
  const n = noise3(p[0], p[1], p[2], 2.6, 1230);
  let c = mix(COLD_SKIN, COLD_DARK, Math.max(0, n - 0.45) * 1.8);
  if (noise3(p[0], p[1] * 0.6, p[2], 1.4, 1231) > 0.68) c = mix(c, RIME, 0.75);
  return grain(c, p, 0.08, 1232);
};
const FROST_PARTS = humanoid(4).map((q) => (q.name === 'head' ? { ...q, cubes: [...q.cubes, { from: [2, 31.5, -1], size: [2, 3, 2] }, { from: [-3.5, 31.5, 0.5], size: [2, 5, 2] }, { from: [-1, 31.5, 2], size: [2, 2, 2] }] as PartDef['cubes'] }
  : q.name === 'armR' ? { ...q, cubes: [...q.cubes, { from: [5, 23.5, -1], size: [2, 3, 2] }] as PartDef['cubes'] }
    : q.name === 'body' ? { ...q, cubes: [...q.cubes, { from: [-2, 16, 1.5], size: [2, 5, 2] }, { from: [1, 19, 1.5], size: [2, 3, 2] }] as PartDef['cubes'] } : q));
export const FROSTBITE: ModelDef = {
  parts: FROST_PARTS,
  paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
    if (cube > 0) return shade(mix(ICE, [226, 246, 255], v === 0 || face === 'top' ? 0.9 : hash3(u, v, cube, 1233) * 0.5), face, u, v, w, h, 0.1);
    if (part === 'head') {
      let c = coldFlesh(p);
      if (face === 'front') {
        if (v === 2 && u >= 1 && u <= 6) c = RIME; // a brow of rime
        if ((v === 3 || v === 4) && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6))) return v === 4 && (u === 2 || u === 5) ? [176, 236, 255, GLOW] : [22, 36, 52];
        if (v === 5 && (u === 3 || u === 4)) c = mul(c, 0.7);
        if (v === 6 && u >= 2 && u <= 5) c = u % 2 ? [232, 246, 252] : [30, 44, 62];
      }
      if (face === 'top' || (v === 0 && face !== 'bottom')) c = mix(c, RIME, 0.7);
      return shade(c, face, u, v, w, h, 0.1);
    }
    if (part === 'body' || (part.startsWith('arm') && p[1] > 18.5 + hash3(Math.round(p[0]), 1, Math.round(p[2]), 1234) * 2)) {
      // A coat frozen stiff: dark cloth, white along its folds and hem.
      let c: RGB = grain([54, 74, 104], p, 0.12, 1235);
      if (Math.abs(Math.sin(p[0] * 1.1 + p[1] * 0.35)) < 0.2) c = mix(c, RIME, 0.45);
      if (part === 'body' && p[1] < 13.5) c = mix(c, RIME, 0.7);
      if (part === 'body' && face === 'front' && u >= 3 && u <= 4 && v < 5) c = coldFlesh(p);
      return shade(c, face, u, v, w, h, 0.1);
    }
    if (part.startsWith('leg') && p[1] > 3) return shade(grain(p[1] < 5 ? RIME : [62, 66, 82], p, 0.1, 1236), face, u, v, w, h, 0.1);
    return shade(coldFlesh(p), face, u, v, w, h, 0.1);
  },
};

// --- Snow golem ---------------------------------------------------------------------

const SNOWY: RGB = [240, 248, 252];
const snowOf = (p: [number, number, number]): RGB => grain(mix(SNOWY, [198, 218, 232], Math.max(0, noise3(p[0], p[1], p[2], 3, 1240) - 0.5) * 1.6), p, 0.03, 1241);
export const SNOW_GOLEM: ModelDef = {
  parts: [
    { name: 'base', pivot: [0, 0, 0], cubes: [{ from: [-6, 0, -6], size: [12, 12, 12], inflate: -0.5 }] },
    { name: 'body', pivot: [0, 11, 0], cubes: [{ from: [-5, 11, -5], size: [10, 10, 10], inflate: -0.5 }] },
    { name: 'head', pivot: [0, 20, 0], cubes: [{ from: [-4, 20, -4], size: [8, 8, 8], inflate: -0.5 }, { from: [-4, 20, -4], size: [8, 8, 8], inflate: 0.75, wool: true }, { from: [-1, 28, -1], size: [2, 2, 2], wool: true }] },
    { name: 'armR', pivot: [4, 19, 0], cubes: [{ from: [4, 18, -1], size: [12, 2, 2], inflate: -0.5 }, { from: [13, 19, -1], size: [2, 3, 2], inflate: -0.5 }] },
    { name: 'armL', pivot: [-4, 19, 0], cubes: [{ from: [-16, 18, -1], size: [12, 2, 2], inflate: -0.5 }, { from: [-15, 19, -1], size: [2, 3, 2], inflate: -0.5 }] },
  ],
  paint(part, cube, face, u, v, w, h, p): RGB {
    if (part.startsWith('arm')) return shade(grain(Math.floor(p[0]) % 3 === 0 ? [84, 60, 38] : [112, 82, 52], p, 0.14, 1242), face, u, v, w, h, 0.12);
    if (part === 'head' && cube === 2) return shade([92, 108, 50], face, u, v, w, h, 0.15);
    if (part === 'head' && cube === 1) {
      // The pumpkin: ribs, and a face with nothing behind it but the dark.
      if (face === 'front') {
        const row = ['........', '........', '.##..##.', '.#....#.', '........', '.#.##.#.', '.######.', '..#..#..'][v] ?? '';
        if (row[u] === '#') return [54, 30, 12];
      }
      const rib = face === 'top' || face === 'bottom' ? Math.hypot(u - 3.5, v - 3.5) : u % 3;
      const c: RGB = (face === 'top' || face === 'bottom') ? mul([206, 118, 30], 0.84 + (rib % 2) * 0.1) : rib === 0 ? [184, 98, 22] : [222, 132, 36];
      return shade(grain(c, p, 0.07, 1243), face, u, v, w, h, 0.12);
    }
    if (part === 'head' && face === 'front') {
      // Under it: coals for eyes, and a smile of pebbles.
      if (v === 2 && (u === 1 || u === 6)) return [34, 32, 34];
      if ((v === 5 && (u === 1 || u === 6)) || (v === 6 && u >= 2 && u <= 5 && u !== 4)) return [58, 54, 54];
    }
    if (part === 'body' && face === 'front' && u >= 4 && u <= 5 && (v === 2 || v === 6)) return [52, 50, 54];
    return shade(snowOf(p), face, u, v, w, h, 0.1);
  },
};

// --- Ravager ------------------------------------------------------------------------

const HIDE: RGB = [120, 116, 112], HIDE_DARK: RGB = [78, 74, 74], STRAP: RGB = [84, 58, 40], HORN: RGB = [206, 198, 176];
const beast = (p: [number, number, number]): RGB => {
  const n = noise3(p[0], p[1], p[2], 5, 1250) * 0.7 + noise3(p[0], p[1], p[2], 1.6, 1251) * 0.3;
  return grain(mix(HIDE, HIDE_DARK, Math.max(0, n - 0.4) * 1.6), p, 0.1, 1252);
};
export const RAVAGER: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 26, 0], cubes: [{ from: [-7, 17, -10], size: [14, 20, 16] }, { from: [-6, 18, 6], size: [12, 18, 13] }, { from: [-5, 36, -8], size: [10, 3, 12] }] },
    { name: 'neck', pivot: [0, 28, -8], cubes: [{ from: [-5, 23, -17], size: [10, 10, 9] }] },
    { name: 'head', parent: 'neck', pivot: [0, 28, -15], cubes: [
      { from: [-8, 19, -29], size: [16, 17, 14] }, { from: [-2, 18, -33], size: [4, 8, 4] },
      { from: [8, 29, -27], size: [2, 12, 4] }, { from: [-10, 29, -27], size: [2, 12, 4] },
      { from: [8, 39, -30], size: [2, 4, 4] }, { from: [-10, 39, -30], size: [2, 4, 4] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 20, -16], cubes: [{ from: [-8, 16, -29], size: [16, 3, 14], inflate: -0.1 }] },
    { name: 'legFR', pivot: [8, 30, -6], cubes: [{ from: [4, 0, -10], size: [8, 31, 8] }] },
    { name: 'legFL', pivot: [-8, 30, -6], cubes: [{ from: [-12, 0, -10], size: [8, 31, 8] }] },
    { name: 'legBR', pivot: [7, 28, 14], cubes: [{ from: [3, 0, 10], size: [8, 30, 8] }] },
    { name: 'legBL', pivot: [-7, 28, 14], cubes: [{ from: [-11, 0, 10], size: [8, 30, 8] }] },
  ],
  paint(part, cube, face, u, v, w, h, p): RGB | RGBA {
    let c = beast(p);
    if (part === 'body' && cube === 2) c = grain(mix([96, 40, 36], STRAP, (Math.floor(p[2]) % 4 === 0 ? 0.8 : 0)), p, 0.08, 1253); // the saddle cloth
    if (part === 'body' && cube === 0 && (Math.floor(p[2]) === -4 || Math.floor(p[2]) === -5 || Math.floor(p[2]) === 2)) c = grain(STRAP, p, 0.1, 1254);
    if (part === 'head' && cube >= 2) return shade(grain(mix(HORN, [140, 126, 104], Math.max(0, (34 - p[1]) / 10)), p, 0.08, 1255), face, u, v, w, h, 0.1);
    if (part === 'head' && cube === 1) c = mul(c, face === 'front' && v >= 5 && (u === 0 || u === 3) ? 0.45 : 0.92); // nostrils
    if (part === 'head' && cube === 0 && face === 'front') {
      if (v === 5 || v === 6) { if (u >= 2 && u <= 4) return u === 3 && v === 6 ? [196, 60, 44] : [236, 226, 206]; if (u >= 11 && u <= 13) return u === 12 && v === 6 ? [196, 60, 44] : [236, 226, 206]; }
      if (v === 4 && ((u >= 1 && u <= 5) || (u >= 10 && u <= 14))) c = mul(c, 0.5);
      if (v >= 15 && u % 3 === 1) return [226, 216, 190]; // teeth
      if (v === 14 && u > 0 && u < 15) c = [70, 34, 34];
    }
    if (part === 'jaw') { if (face === 'front' && v === 0 && u % 4 === 2) return [232, 222, 196]; if (face === 'top') return shade([124, 58, 58], face, u, v, w, h, 0.2); }
    if (part.startsWith('leg')) {
      if (p[1] < 4) c = mul([66, 60, 58], face === 'front' && u % 3 === 1 ? 1.5 : 1); // hooves
      else if (Math.floor(p[1]) === 11 || Math.floor(p[1]) === 12) c = grain(STRAP, p, 0.1, 1256); // chained once
    }
    return shade(c, face, u, v, w, h, 0.12);
  },
};

// --- Creaking -----------------------------------------------------------------------

const BARK: RGB = [96, 88, 82], BARK_DARK: RGB = [56, 50, 48], PALE: RGB = [206, 196, 184], AMBER: RGB = [255, 142, 34];
const bark = (p: [number, number, number]): RGB => {
  const strip = Math.sin(p[0] * 2.1 + p[2] * 1.7 + noise3(p[0], p[1] * 0.25, p[2], 2, 1260) * 5);
  return grain(mix(BARK, BARK_DARK, strip > 0.35 ? 0.9 : strip > 0 ? 0.4 : 0), p, 0.1, 1261);
};
export function creakingModel(awake: boolean): ModelDef {
  return {
    parts: [
      { name: 'body', pivot: [0, 20, 0], cubes: [{ from: [-3, 19, -2.5], size: [6, 14, 5] }, { from: [3, 26, -2.5], size: [4, 7, 5] }, { from: [-5, 21, -1.5], size: [2, 5, 3] }] },
      { name: 'head', parent: 'body', pivot: [-1, 33, 0], cubes: [
        { from: [-4, 33, -3], size: [6, 9, 6] },
        { from: [2, 38, -1], size: [5, 1, 1] }, { from: [6, 39, -1], size: [1, 5, 1] }, { from: [4, 39, -1], size: [1, 3, 1] },
        { from: [-9, 40, 0], size: [5, 1, 1] }, { from: [-9, 41, 0], size: [1, 4, 1] }, { from: [-7, 41, 0], size: [1, 2, 1] }, { from: [-2, 42, 0], size: [1, 4, 1] },
      ] },
      { name: 'armR', parent: 'body', pivot: [8, 32, 0], cubes: [{ from: [7, 12, -1.5], size: [3, 21, 3] }, { from: [7, 8, -1.5], size: [1, 4, 1] }, { from: [9, 9, 0.5], size: [1, 3, 1] }] },
      { name: 'armL', parent: 'body', pivot: [-4, 31, 0], cubes: [{ from: [-6.5, 15, -1.5], size: [3, 17, 3] }, { from: [-6.5, 11, -1.5], size: [1, 4, 1] }, { from: [-4.5, 12, 0.5], size: [1, 3, 1] }] },
      { name: 'legR', pivot: [2, 19, 0], cubes: [{ from: [0.5, 0, -1.5], size: [3, 19, 3] }, { from: [0.5, 0, -4.5], size: [3, 1, 3] }] },
      { name: 'legL', pivot: [-2, 19, 0], cubes: [{ from: [-3.5, 0, -1.5], size: [3, 19, 3] }, { from: [-3.5, 0, -4.5], size: [3, 1, 3] }] },
    ],
    paint(part, cube, face, u, v, w, h, p): RGB | RGBA {
      let c = bark(p);
      if (part === 'head' && cube === 0) {
        if (face === 'front') {
          // A split face: pale wood where the bark is gone, with eyes that burn when it is awake.
          const eye = (v === 3 && (u === 1 || u === 4)) || (v === 4 && u === 4) || (v === 6 && (u === 2 || u === 3));
          if (eye) return awake ? [...AMBER, GLOW] : [40, 34, 32];
          if (u >= 1 && u <= 4 && v >= 2 && v <= 7) c = grain(PALE, p, 0.1, 1262);
        }
        if (face === 'top') c = grain(mix(PALE, [170, 156, 140], Math.hypot(u - 2.5, v - 2.5) % 2 < 1 ? 0.7 : 0), p, 0.06, 1263);
      }
      if (part === 'body' && face === 'top') c = grain(PALE, p, 0.08, 1264);
      if ((part.startsWith('arm') || part.startsWith('leg')) && face !== 'top' && noise3(p[0], p[1] * 0.3, p[2], 1.6, 1265) > 0.72) c = grain(mix(PALE, BARK, 0.35), p, 0.08, 1266);
      if (awake && part === 'body' && cube === 0 && face === 'front' && hash3(u, v, 3, 1267) > 0.93) return [...AMBER, GLOW]; // resin in its cracks
      return shade(c, face, u, v, w, h, 0.1);
    },
  };
}

// --- How they move -----------------------------------------------------------------------

const swing = (pos: number, amt: number, phase: number) => Math.cos(pos * 0.6662 + phase) * 1.4 * amt;
/** vanilla CreeperModel. */
export function poseCreeper(p: Pose, pos: number, amt: number): void {
  p.get('legFR').rx = p.get('legBL').rx = swing(pos, amt, Math.PI);
  p.get('legFL').rx = p.get('legBR').rx = swing(pos, amt, 0);
}
/** vanilla SnowGolemModel: the middle turns a quarter of the way its head does, and the arms go with it. */
export function poseSnowGolem(p: Pose, age: number, headYaw: number, blow: number): void {
  p.get('body').ry = headYaw * 0.25;
  const R = p.get('armR'), L = p.get('armL');
  R.ry = headYaw * 0.25; L.ry = headYaw * 0.25;
  R.rz = 0.35 + Math.sin(age * 0.06) * 0.05 + blow * 0.9;
  L.rz = -0.35 - Math.sin(age * 0.06 + 1) * 0.05;
  R.rx = blow * 1.2;
}
export interface RavagerMood { age: number; pos: number; amt: number; headYaw: number; pitch: number; /** 1 down to 0 as it bites. */ bite: number; stunned: boolean; roar: boolean }
/** vanilla RavagerModel: a heavy walk, the neck shooting forward for a bite, the head hanging and swaying when it reels. */
export function poseRavager(p: Pose, m: RavagerMood): void {
  const s = (phase: number) => Math.cos(m.pos * 0.6662 + phase) * 0.4 * m.amt;
  p.get('legBR').rx = s(0); p.get('legBL').rx = s(Math.PI); p.get('legFR').rx = s(Math.PI); p.get('legFL').rx = s(0);
  const neck = p.get('neck'), head = p.get('head'), jaw = p.get('jaw');
  head.ry = m.headYaw * 0.6; head.rx = -m.pitch * 0.6;
  jaw.rx = 0;
  if (m.bite > 0) {
    const k = Math.sin(m.bite * Math.PI);
    neck.oz = -6 * k; neck.rx = -0.25 * k;
    jaw.rx = -0.7 * k;
  } else if (m.stunned) {
    neck.rx = -0.45; head.ry = Math.sin(m.age * 0.55) * 0.35; head.rz = Math.sin(m.age * 0.4) * 0.12; jaw.rx = -0.25;
  } else if (m.roar) {
    neck.rx = 0.4; head.rx = 0.25; jaw.rx = -1.0; head.rz = Math.sin(m.age * 2.6) * 0.05;
  } else { neck.rx = Math.sin(m.age * 0.05) * 0.03; }
}
export interface CreakingMood { age: number; pos: number; amt: number; headYaw: number; pitch: number; blow: number; still: boolean; tearing: number; shudder: boolean; awake: boolean }
/** Its walk comes in jerks, and it stops in the middle of a step when somebody looks. */
export function poseCreaking(p: Pose, m: CreakingMood): void {
  const jerk = (x: number) => { const k = Math.floor(x * 3) / 3, f = x * 3 - Math.floor(x * 3); return k + Math.min(1, f * 2.2) / 3; };
  const s = m.awake ? jerk(m.pos * 0.6662 / Math.PI) * Math.PI : m.pos * 0.6662;
  const R = p.get('armR'), L = p.get('armL'), head = p.get('head'), body = p.get('body');
  p.get('legR').rx = -Math.cos(s) * 0.9 * m.amt; p.get('legL').rx = -Math.cos(s + Math.PI) * 0.9 * m.amt;
  R.rx = -Math.cos(s + Math.PI) * 0.7 * m.amt; L.rx = -Math.cos(s) * 0.7 * m.amt;
  head.rx = -m.pitch; head.ry = m.headYaw;
  if (m.awake && !m.still) { body.rx = -0.06; head.rz = Math.sin(m.age * 0.9) > 0.8 ? 0.12 : 0; }
  if (m.blow > 0) {
    const k = Math.sin(m.blow * Math.PI);
    R.rx = 2.1 * k; L.rx = 1.7 * k; body.rx = -0.22 * k;
  }
  if (m.shudder) { const k = Math.sin(m.age * 3.4) * 0.12; body.rz = k; head.rz = -k * 1.4; R.rz = k * 2; L.rz = k * 2; }
  if (m.tearing > 0) {
    // It twists apart: the trunk one way, the head the other, the arms come away.
    const t = m.tearing;
    body.ry = Math.sin(m.age * 1.9) * 0.3 * t; head.ry = -Math.sin(m.age * 2.3) * 0.7 * t; head.rx = 0.5 * t;
    R.rz = -0.9 * t; L.rz = 0.9 * t; body.rx = -0.3 * t;
  }
}
