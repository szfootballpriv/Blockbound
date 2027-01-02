import { parseLook, type Job } from '../../mobs/trades';
import type { Face, ModelDef, PartDef, Pose, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * Villagers: country folk in long belted coats, each trade in its own
 * colours and headgear (a farmer's straw hat, a smith's leather apron and
 * goggles, a cleric's hood), eight faces between them, and a pin on the
 * chest that turns from stone to iron, gold, emerald and diamond with their
 * standing. The first six parts are a zombie's, so a zombie villager moves
 * and wears armor like one. Every look has the same boxes and differs only
 * in paint: what it does not have is painted clear.
 */
type Hat = 'none' | 'straw' | 'felt' | 'cap' | 'hood' | 'band' | 'goggles';
interface Outfit { coat: RGB; trim: RGB; legs: RGB; hat: Hat; hatColour: RGB; apron?: RGB; shawl?: RGB }
const OUTFITS: Record<Job, Outfit> = {
  none: { coat: [128, 98, 68], trim: [96, 72, 50], legs: [78, 68, 58], hat: 'none', hatColour: [0, 0, 0] },
  nitwit: { coat: [86, 132, 62], trim: [60, 96, 44], legs: [78, 68, 58], hat: 'none', hatColour: [0, 0, 0] },
  farmer: { coat: [150, 116, 66], trim: [98, 122, 62], legs: [84, 74, 52], hat: 'straw', hatColour: [214, 178, 92], apron: [186, 160, 112] },
  fisherman: { coat: [78, 108, 126], trim: [214, 204, 178], legs: [62, 66, 74], hat: 'cap', hatColour: [196, 150, 62], shawl: [196, 150, 62] },
  shepherd: { coat: [204, 192, 166], trim: [148, 74, 62], legs: [96, 78, 60], hat: 'felt', hatColour: [122, 92, 64], shawl: [226, 220, 206] },
  fletcher: { coat: [92, 112, 66], trim: [158, 124, 72], legs: [84, 66, 48], hat: 'cap', hatColour: [74, 94, 52] },
  butcher: { coat: [168, 82, 72], trim: [112, 50, 46], legs: [70, 60, 58], hat: 'band', hatColour: [226, 220, 210], apron: [224, 216, 206] },
  leatherworker: { coat: [148, 92, 52], trim: [96, 56, 32], legs: [92, 70, 52], hat: 'none', hatColour: [0, 0, 0], apron: [112, 68, 40] },
  mason: { coat: [142, 136, 128], trim: [92, 84, 78], legs: [82, 78, 76], hat: 'cap', hatColour: [108, 98, 88], apron: [84, 74, 66] },
  toolsmith: { coat: [106, 96, 92], trim: [184, 128, 66], legs: [58, 54, 54], hat: 'band', hatColour: [142, 62, 48], apron: [74, 58, 46] },
  weaponsmith: { coat: [70, 66, 76], trim: [160, 54, 46], legs: [48, 46, 50], hat: 'band', hatColour: [52, 48, 54], apron: [58, 44, 38] },
  armorer: { coat: [88, 94, 106], trim: [174, 180, 188], legs: [56, 56, 62], hat: 'goggles', hatColour: [76, 56, 42], apron: [70, 62, 58] },
  librarian: { coat: [196, 188, 172], trim: [132, 44, 40], legs: [104, 96, 84], hat: 'cap', hatColour: [140, 38, 36], apron: [226, 220, 204], shawl: [150, 46, 42] },
  cartographer: { coat: [82, 98, 116], trim: [206, 176, 104], legs: [74, 66, 58], hat: 'goggles', hatColour: [112, 84, 48], apron: [214, 200, 164], shawl: [142, 58, 48] },
  cleric: { coat: [122, 62, 120], trim: [222, 184, 86], legs: [82, 46, 84], hat: 'hood', hatColour: [106, 50, 106], shawl: [222, 210, 196] },
};
/** Skin, hair, beard and eyes. */
const PEOPLE: { skin: RGB; hair: RGB; eye: RGB; beard: 0 | 1 | 2; long: boolean }[] = [
  { skin: [206, 156, 122], hair: [92, 58, 34], eye: [70, 104, 72], beard: 0, long: false },
  { skin: [156, 106, 74], hair: [40, 28, 22], eye: [64, 42, 28], beard: 1, long: false },
  { skin: [224, 178, 146], hair: [176, 118, 58], eye: [72, 108, 148], beard: 0, long: true },
  { skin: [110, 72, 50], hair: [28, 22, 20], eye: [48, 32, 24], beard: 0, long: true },
  { skin: [214, 164, 134], hair: [168, 162, 156], eye: [84, 98, 112], beard: 2, long: false },
  { skin: [186, 134, 96], hair: [58, 40, 30], eye: [78, 58, 34], beard: 0, long: true },
  { skin: [226, 182, 154], hair: [158, 74, 38], eye: [74, 118, 92], beard: 2, long: false },
  { skin: [132, 88, 60], hair: [96, 88, 84], eye: [58, 40, 30], beard: 1, long: false },
];
/** The pin: stone, iron, gold, emerald, diamond. */
const PINS: RGB[] = [[126, 122, 118], [222, 222, 224], [250, 208, 72], [62, 206, 104], [110, 232, 226]];
const DEAD: RGB = [104, 128, 92], DEAD_DARK: RGB = [78, 94, 66];

const PARTS: PartDef[] = [
  { name: 'head', pivot: [0, 24, 0], cubes: [
    { from: [-4, 24, -4], size: [8, 8, 8] },
    { from: [-4, 24, -4], size: [8, 8, 8], inflate: 0.35 }, // hair
    { from: [-1, 26, -5], size: [2, 2, 1], skip: ['back'] }, // nose
    { from: [-3, 22, -4.75], size: [6, 4, 2] }, // beard
    { from: [-4, 24, -4], size: [8, 8, 8], inflate: 0.75 }, // cap, band or hood
  ] },
  { name: 'body', pivot: [0, 24, 0], cubes: [
    { from: [-4, 12, -2], size: [8, 12, 4] },
    { from: [-4, 11.5, -2.5], size: [8, 2, 5], inflate: 0.2 }, // belt
    { from: [-4.5, 19, -2.5], size: [9, 5, 5], inflate: 0.2 }, // shawl
  ] },
  { name: 'armR', pivot: [5, 22, 0], cubes: [{ from: [4, 12, -2], size: [4, 12, 4] }] },
  { name: 'armL', pivot: [-5, 22, 0], cubes: [{ from: [-8, 12, -2], size: [4, 12, 4] }] },
  { name: 'legR', pivot: [1.9, 12, 0], cubes: [{ from: [-0.1, 0, -2], size: [4, 12, 4] }] },
  { name: 'legL', pivot: [-1.9, 12, 0], cubes: [{ from: [-3.9, 0, -2], size: [4, 12, 4] }] },
  { name: 'skirt', parent: 'body', pivot: [0, 12, 0], cubes: [{ from: [-4, 4, -2.5], size: [8, 8, 5], inflate: 0.3, skip: ['top', 'bottom'] }] },
  { name: 'brim', parent: 'head', pivot: [0, 30, 0], rest: [-3, 0, 1], cubes: [{ from: [-6, 30, -6], size: [12, 1, 12] }, { from: [-7, 30, -4], size: [14, 1, 8] }, { from: [-4, 30, -7], size: [8, 1, 14] }] },
  { name: 'crown', parent: 'brim', pivot: [0, 31, 0], cubes: [{ from: [-4, 31, -4], size: [8, 3, 8], inflate: 0.4 }] },
];

/** A model for a look ("job:face:level", and ":asleep" for shut eyes). `dead`: a zombie villager, its clothes in rags. */
export function villagerModel(look: string, dead = false): ModelDef {
  const { job, face: person, level } = parseLook(look), o = OUTFITS[job], who = PEOPLE[person % PEOPLE.length];
  return folk(o, who, PINS[Math.max(1, Math.min(5, level)) - 1], job === 'none' || job === 'nitwit', dead, look.endsWith(':asleep'));
}

function folk(o: Outfit, who: typeof PEOPLE[number], pin: RGB, plain: boolean, dead: boolean, asleep = false): ModelDef {
  const flesh = (p: [number, number, number]): RGB => {
    if (!dead) return grain(mix(who.skin, mul(who.skin, 0.9), noise3(p[0], p[1], p[2], 2.6, 401)), p, 0.05, 402);
    const c = mix(DEAD, DEAD_DARK, Math.max(0, noise3(p[0], p[1], p[2], 2.4, 403) - 0.4) * 1.7);
    return grain(mix(c, who.skin, 0.12), p, 0.1, 404);
  };
  const hair = (p: [number, number, number]): RGB => {
    const s = hash3(Math.round(p[0] * 2), 1, Math.round(p[2] * 2), 405);
    return grain(mul(who.hair, (0.8 + s * 0.34) * (dead ? 0.7 : 1)), p, 0.08, 406);
  };
  const cloth = (c: RGB, p: [number, number, number], seed: number): RGB => {
    const fold = Math.sin(p[0] * 1.7 + p[2] * 1.4 + noise3(p[0], p[1] * 0.35, p[2], 3, seed) * 3) * 0.5 + 0.5;
    let out = grain(mul(c, 0.86 + fold * 0.17), p, 0.07, seed + 1);
    if (dead) { out = mix(out, [82, 84, 62], 0.3); if (noise3(p[0], p[1], p[2], 1.9, 407) > 0.72) out = mul(out, 0.72); }
    return out;
  };
  const weave = (c: RGB, u: number, v: number, p: [number, number, number]): RGB => grain(mul(c, (u + v) % 2 ? 0.86 : 1.02), p, 0.1, 408);
  const hat = dead ? 'none' : o.hat;
  const rags = (p: [number, number, number], y: number) => dead && p[1] < y + hash3(Math.round(p[0] * 2), 2, Math.round(p[2] * 2), 409) * 3.4;
  const side = (f: Face) => f === 'left' || f === 'right';

  return {
    parts: PARTS,
    paint(part, cube, face, u, v, w, h, p): RGB | null {
      if (part === 'head') {
        const fore = face === 'right' ? w - 1 - u : u; // distance from the front, on the sides
        if (cube === 0) {
          let c = flesh(p);
          if (face === 'front') {
            const eye = (u >= 1 && u <= 2) || (u >= 5 && u <= 6), outer = u === 1 || u === 6;
            if (v === 3 && eye) return mul(who.hair, dead ? 0.55 : 0.85); // brows
            if (v === 4 && eye && asleep) return mul(c, 0.62); // lashes
            if (v === 4 && eye) return dead ? (outer ? [66, 30, 26] : [196, 62, 44]) : outer ? [238, 234, 226] : who.eye;
            if (v === 5 && eye) c = mul(c, 0.9);
            if (v === 5 && (u === 0 || u === 7) && !dead) c = mix(c, [206, 116, 96], 0.22);
            if (v === 6 && u >= 2 && u <= 5) c = dead ? [44, 30, 28] : u === 2 || u === 5 ? mul(c, 0.9) : mix(mul(who.skin, 0.76), [160, 74, 64], 0.4);
          } else if (side(face) && v === 4 && fore >= 3 && fore <= 4) c = mul(c, 0.84); // an ear
          return shade(c, face, u, v, w, h, 0.1);
        }
        if (cube === 1) {
          if (face === 'bottom') return null;
          const drop = hash3(Math.round(p[0] * 2), 3, Math.round(p[2] * 2), 410) * 1.6;
          if (dead && hash3(Math.round(p[0]), Math.round(p[1]), Math.round(p[2]), 411) > 0.72) return null;
          if (face === 'front') { if (v > 0 && !(v === 1 && (u < 3 || u > 5)) && !(who.long && (u === 0 || u === 7) && v < 6)) return null; }
          else if (side(face)) { if (v > (who.long ? 6 : 3 + (fore > 4 ? 2 : 0)) + drop * 0.6 || (fore === 0 && v > (who.long ? 5 : 3))) return null; }
          else if (face === 'back' && v > (who.long ? 7 : 4.6) + drop) return null;
          return shade(hair(p), face, u, v, w, h, 0.16);
        }
        if (cube === 2) return shade(mix(flesh(p), dead ? DEAD_DARK : [206, 120, 98], 0.14), face, u, v, w, h, 0.14);
        if (cube === 3) {
          if (!who.beard || dead || face === 'back' || face === 'top') return null;
          if (v >= (who.beard === 2 ? 3.4 : 2) + hash3(u, 1, face === 'front' ? 1 : 2, 412) * 0.8) return null;
          if (face === 'front' && v === 0 && (u === 2 || u === 3)) return mix(mul(who.skin, 0.74), [150, 70, 62], 0.35); // the mouth
          return shade(mul(hair(p), 1.06), face, u, v, w, h, 0.18);
        }
        const c = cloth(o.hatColour, p, 413);
        if (hat === 'hood') {
          if (face === 'front' && !(v === 0 || u === 0 || u === 7)) return null;
          if (face === 'bottom') return null;
          return face === 'front' || (side(face) && fore === 0) ? shade(grain(o.trim, p, 0.08, 414), face, u, v, w, h) : shade(c, face, u, v, w, h, 0.14);
        }
        if (hat === 'cap') return face === 'bottom' || (face !== 'top' && v > (face === 'back' ? 3 : 1)) ? null : shade(face !== 'top' && v === 1 ? mul(c, 0.78) : c, face, u, v, w, h, 0.14);
        if (hat === 'band') return face === 'top' || face === 'bottom' || v !== 2 ? (face === 'back' && u >= 3 && u <= 4 && v > 2 && v < 5 ? mul(c, 0.8) : null) : c;
        if (hat === 'goggles') {
          if (face === 'top' || face === 'bottom' || v < 1 || v > 2) return null;
          if (face === 'front') {
            const lens = (u >= 1 && u <= 2) || (u >= 5 && u <= 6);
            if (lens) return v === 1 && (u === 1 || u === 5) ? [216, 238, 240] : [96, 146, 158];
            return u === 0 || u === 7 || u === 3 || u === 4 ? grain([186, 142, 70], p, 0.1, 415) : null;
          }
          return v === 2 ? c : null;
        }
        return null;
      }
      if (part === 'brim' || part === 'crown') {
        if (hat !== 'straw' && hat !== 'felt') return null;
        if (part === 'brim') {
          // Rounded: a wide one for straw is a square with a strip along each side. Their tops coincide, so only position colours them.
          if (hat === 'felt' && cube > 0) return null;
          const c = hat === 'straw' ? weave(o.hatColour, Math.floor(p[0] + 20), Math.floor(p[2] + 20), p) : grain(o.hatColour, p, 0.08, 413);
          return mul(c, face === 'bottom' ? 0.66 : face === 'top' ? 1 : 0.86);
        }
        if (part === 'crown' && face !== 'top' && face !== 'bottom' && v === h - 1) return grain(o.trim, p, 0.1, 416); // ribbon
        const c = hat === 'straw' ? weave(o.hatColour, u, v, p) : cloth(o.hatColour, p, 413);
        return shade(face === 'bottom' ? mul(c, 0.82) : c, face, u, v, w, h, 0.12);
      }
      if (part.startsWith('arm')) {
        if (p[1] < 13.6) return shade(flesh(p), face, u, v, w, h, 0.1); // hands
        if (rags(p, 13)) return shade(mul(flesh(p), 0.94), face, u, v, w, h, 0.1);
        if (p[1] < 15) return shade(cloth(o.trim, p, 417), face, u, v, w, h); // cuffs
        return shade(cloth(o.coat, p, 418), face, u, v, w, h, 0.13);
      }
      if (part.startsWith('leg')) {
        if (dead && rags(p, 2.5)) return shade(mul(flesh(p), 0.85), face, u, v, w, h, 0.12);
        if (p[1] < 4 || face === 'bottom') return shade(grain([72, 50, 34], p, 0.14, 419), face, u, v, w, h, 0.18); // boots
        return shade(cloth(o.legs, p, 420), face, u, v, w, h, 0.12);
      }
      const front = face === 'front', mid = Math.abs(p[0]);
      const apron = (): RGB | null => {
        if (!o.apron || !front) return null;
        // A bib that widens over the hips, stitched at the edge, with a pocket.
        if (mid > (p[1] > 15 ? 2.6 : 3.4) || p[1] > 21.5) return null;
        const edge = mid > (p[1] > 15 ? 1.9 : 2.9);
        if (part === 'skirt' && p[1] < 9.2 && p[1] > 8 && mid < 2) return cloth(mul(o.apron, 0.74), p, 421);
        return cloth(edge ? mul(o.apron, 0.84) : o.apron, p, 421);
      };
      if (part === 'skirt') {
        if (rags(p, 4.5) || (dead && hash3(Math.round(p[0]), Math.round(p[1]), Math.round(p[2]), 422) > 0.9)) return null;
        let c = apron() ?? cloth(o.coat, p, 418);
        if (!apron() && p[1] < 5.4) c = cloth(o.trim, p, 417); // hem
        if (front && !o.apron && mid < 0.6) c = mul(c, 0.66); // the opening
        return shade(c, face, u, v, w, h, 0.16);
      }
      if (cube === 1) {
        if (front && u >= 3 && u <= 4 && !o.apron) return grain([206, 170, 92], p, 0.06, 423); // buckle
        return shade(grain(mul([92, 62, 38], dead ? 0.8 : 1), p, 0.12, 424), face, u, v, w, h);
      }
      if (cube === 2) {
        if (!o.shawl || (face !== 'top' && v > 3 - (front ? Math.max(0, 1.4 - mid) : 0) + hash3(u, 0, face === 'back' ? 1 : 2, 425) * 0.9)) return null;
        if (dead && hash3(u, v, 4, 426) > 0.7) return null;
        return shade(cloth((u + v) % 4 === 0 ? mul(o.shawl, 0.88) : o.shawl, p, 427), face, u, v, w, h, 0.14);
      }
      if (dead && noise3(p[0], p[1], p[2], 2, 428) > 0.78) return shade(mul(flesh(p), 0.9), face, u, v, w, h);
      if (front) {
        if (!plain && !dead && u === 1 && v === 4 && !o.shawl) return pin;
        if (!plain && !dead && u === 1 && v === 5 && !o.shawl) return mul(pin, 0.78);
        if (!plain && !dead && o.shawl && u === 1 && (v === 6 || v === 7)) return v === 6 ? pin : mul(pin, 0.78);
        if (p[1] > 21 && mid < (p[1] - 20) * 0.6) return shade(flesh(p), face, u, v, w, h); // open collar
        const a = apron();
        if (a) return shade(a, face, u, v, w, h, 0.12);
        if (mid < 0.6) return p[1] % 3 < 1 ? mul(o.trim, 1.25) : mul(cloth(o.coat, p, 418), 0.72); // buttons
        if (p[1] > 20.5 && mid < (p[1] - 18) * 0.6) return cloth(o.trim, p, 417); // lapels
      }
      if (o.apron && face === 'back' && (u === 1 || u === 6) && v < 9) return mul(o.apron, 0.84); // its straps
      return shade(cloth(o.coat, p, 418), face, u, v, w, h, 0.13);
    },
  };
}

/** The wandering trader: a dusty blue travelling coat with a gold-woven shawl, and a wide felt hat against the sun. */
export const WANDERING_TRADER: ModelDef = folk(
  { coat: [62, 92, 148], trim: [222, 174, 76], legs: [92, 74, 62], hat: 'felt', hatColour: [154, 72, 58], shawl: [214, 160, 74] },
  { skin: [178, 124, 88], hair: [66, 50, 42], eye: [52, 92, 116], beard: 2, long: false }, [250, 208, 72], true, false,
);

export interface FolkPose {
  age: number; pos: number; amt: number; id: number;
  /** 0 to 1 through a stroke of work, a throw (0: none). */
  swing: number;
  /** Goods in hand; drinking; asleep in bed; ticks into shaking its head (-1: not). */
  holding: boolean; drinking: boolean; asleep: boolean; no: number;
}

/** Arms folded into the sleeves; at work, showing goods, drinking and asleep they come out. */
export function poseVillager(p: Pose, s: FolkPose): void {
  const ar = p.get('armR'), al = p.get('armL'), head = p.get('head'), skirt = p.get('skirt'), w = s.pos * 0.6662;
  const breath = Math.sin(s.age * 0.067 + s.id) * 0.03;
  if (s.asleep) {
    // On its back, hands on the blanket, chest rising slowly.
    head.rx = 0.12; head.ry = Math.sin(s.id * 2.3) * 0.35;
    ar.rx = al.rx = 0.35 + Math.sin(s.age * 0.05 + s.id) * 0.03;
    ar.ry = 0.5; al.ry = -0.5;
    return;
  }
  p.get('legR').rx = -Math.cos(w) * 1.1 * s.amt;
  p.get('legL').rx = Math.cos(w) * 1.1 * s.amt;
  // The coat swings after the stride and flares to clear the knees.
  skirt.rx = Math.cos(w * 2) * 0.05 * s.amt;
  skirt.rz = Math.sin(w) * 0.05 * s.amt;
  ar.rx = al.rx = 0.82 + breath; ar.ry = 0.62; al.ry = -0.62;
  ar.rz = Math.cos(w) * 0.04 * s.amt; al.rz = ar.rz;
  if (s.no >= 0) head.ry += Math.sin(s.no * 0.75) * 0.42 * Math.max(0, 1 - s.no / 40);
  if (s.drinking) {
    ar.rx = 1.72 + Math.sin(s.age * 0.8) * 0.06; ar.ry = 0.42;
    head.rx += 0.3 + Math.sin(s.age * 0.8) * 0.05;
  } else if (s.swing > 0) {
    const f = Math.sin(s.swing * Math.PI);
    ar.rx = 1 + f * 1; ar.ry = 0.2 * (1 - f); al.rx = 0.95; al.ry = -0.3;
  } else if (s.holding) {
    ar.rx = 1.15 + breath; ar.ry = 0.35; al.rx = 0.9; al.ry = -0.55;
  }
}
