import type { HorseArmorMaterial } from '../../mobs/defs';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import type { CubeDef, Face, ModelDef, PartDef, Pose, RGB } from './model';

/**
 * A nautilus: a coiled shell striped red-brown over cream, a leathery hood
 * with pinhole eyes, and a bunch of thin arms before its beak. The dead one is
 * green, with holes in its shell; in warm seas corals grow on it. The saddle
 * is a part of the model, armor a layer over the same bones.
 */
const CREAM: RGB = [240, 228, 206], STRIPE: RGB = [170, 78, 48], STRIPE_DARK: RGB = [122, 48, 34], PEARL: RGB = [228, 214, 224], HOOD: RGB = [206, 128, 92], HOOD_DARK: RGB = [140, 74, 54], ARM: RGB = [238, 186, 156];
const LEATHER: RGB = [138, 84, 48], LEATHER_DARK: RGB = [92, 54, 32], IRON: RGB = [190, 192, 196];
const arm = (x: number, y: number, len: number): CubeDef => ({ from: [x - 0.75, y - 0.75, -13 - len], size: [1.5, 1.5, len] });
const CORALS: readonly (readonly [CubeDef, RGB])[] = [
  [{ from: [-3, 18, 0], size: [1.5, 5, 1.5] }, [226, 84, 160]], [{ from: [-5, 20, 0.2], size: [6, 1.4, 1.2] }, [238, 116, 184]], [{ from: [2, 18, 4], size: [3, 3.5, 3] }, [240, 206, 66]],
  [{ from: [7, 11, 2], size: [2.5, 3, 3] }, [70, 110, 226]], [{ from: [-9, 7, 5], size: [2, 4, 4] }, [168, 60, 190]], [{ from: [-1, 18, 7], size: [1.4, 4, 1.4] }, [226, 60, 60]],
];

const parts = (corals = false): PartDef[] => [
  { name: 'body', pivot: [0, 9, 1], cubes: [
    { from: [-7, 9, -6], size: [14, 9, 15] }, { from: [-7, 1, -4], size: [14, 8, 18] }, { from: [-5, 3, 14], size: [10, 5, 1.6] }, { from: [-5, 18, -3], size: [10, 1, 9] },
  ] },
  ...(corals ? [{ name: 'corals', parent: 'body', pivot: [0, 18, 2], cubes: CORALS.map(([c]) => c) } as PartDef] : []),
  { name: 'saddle', parent: 'body', pivot: [0, 18, 1], cubes: [
    { from: [-4, 18.6, -4], size: [8, 1.6, 9] }, { from: [-3, 20.2, -4], size: [6, 1.4, 1.6] }, { from: [-4, 20.2, 3], size: [8, 1.8, 2] }, { from: [-7.4, 8, -1], size: [14.8, 11, 3], inflate: 0.1 },
  ] },
  { name: 'reins', parent: 'saddle', pivot: [0, 15, -5], cubes: [{ from: [-4.9, 14, -9], size: [0.8, 0.8, 6] }, { from: [4.1, 14, -9], size: [0.8, 0.8, 6] }] },
  { name: 'head', parent: 'body', pivot: [0, 6, -4], cubes: [{ from: [-5, 2, -12], size: [10, 8, 9] }] },
  { name: 'hood', parent: 'head', pivot: [0, 10, -4], cubes: [{ from: [-5.5, 9.5, -13.5], size: [11, 3, 10] }] },
  { name: 'armsUp', parent: 'head', pivot: [0, 8, -12], cubes: [arm(-3.4, 8.2, 4), arm(-1.1, 8.6, 5.5), arm(1.1, 8.6, 5.5), arm(3.4, 8.2, 4)] },
  { name: 'armsMid', parent: 'head', pivot: [0, 6, -12], cubes: [arm(-4, 5.9, 4.5), arm(-1.8, 6.2, 6.5), arm(1.8, 6.2, 6.5), arm(4, 5.9, 4.5)] },
  { name: 'armsLow', parent: 'head', pivot: [0, 4, -12], cubes: [arm(-3.2, 3.6, 5), arm(0, 3.4, 7), arm(3.2, 3.6, 5)] },
];

/** The shell's colour at a point: fans of stripes from the coil's middle, none towards the mouth. */
function shellAt(p: readonly [number, number, number], face: Face, stripe: RGB, ground: RGB): RGB {
  const y = p[1] - 9, z = p[2] - 3, r = Math.hypot(y, z), side = face === 'left' || face === 'right', bend = noise3(p[0], p[1], p[2], 4, 1501) * 0.6;
  const a = Math.atan2(y, z) + r * 0.06;
  if (side && r < 1.6) return mul(stripe, 0.5);
  const fan = Math.sin(a * 6 + (side ? r * 0.22 : Math.abs(p[0]) * 0.12) + bend * 0.7);
  const near = Math.max(0, Math.min(1, (p[2] + 6) / 6));
  const c = fan > 0.1 && near > 0.35 ? mix(stripe, STRIPE_DARK, fan * 0.3 + hash3(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]), 1502) * 0.2) : mix(ground, PEARL, near < 0.3 ? 0.7 : 0.15);
  return c;
}

function living(part: string, cube: number, face: Face, u: number, v: number, w: number, h: number, p: [number, number, number]): RGB | null {
  if (part === 'body') return shade(grain(cube === 2 ? mix(PEARL, STRIPE, 0.25) : shellAt(p, face, STRIPE, CREAM), p, 0.05, 1503), face, u, v, w, h, 0.12);
  if (part === 'saddle') {
    if (cube === 3) return face === 'top' || face === 'bottom' ? null : (face === 'front' || face === 'back') && Math.abs(p[0]) < 6.9 ? null : grain(v === h - 1 ? IRON : LEATHER_DARK, p, 0.07, 1504);
    return shade(grain(cube === 0 ? LEATHER : mul(LEATHER, 0.8), p, 0.08, 1505), face, u, v, w, h, 0.16);
  }
  if (part === 'reins') return grain(LEATHER_DARK, p, 0.06, 1506);
  if (part === 'head') {
    if ((face === 'left' || face === 'right') && Math.hypot(p[2] + 8.5, p[1] - 6) < 2.1) { const d = Math.hypot(p[2] + 8.5, p[1] - 6); return d < 0.8 ? [22, 16, 24] : d < 1.5 ? [250, 226, 150] : mul(HOOD_DARK, 0.8); }
    if (face === 'front') return Math.abs(p[0]) < 1.6 && Math.abs(p[1] - 5) < 1.6 ? [52, 34, 36] : grain(mul(ARM, 0.86), p, 0.06, 1507);
    return shade(grain(mix(ARM, HOOD, 0.3 + (p[1] - 2) * 0.05), p, 0.06, 1508), face, u, v, w, h, 0.12);
  }
  if (part === 'hood') return shade(grain(hash3(Math.floor(p[0] / 2), Math.floor(p[1]), Math.floor(p[2] / 2), 1509) > 0.7 ? HOOD_DARK : mix(HOOD, STRIPE, noise3(p[0], p[1], p[2], 3, 1510) * 0.7), p, 0.07, 1511), face, u, v, w, h, 0.14);
  const tip = (-p[2] - 13) / 7;
  return grain(mix(ARM, [250, 222, 200], tip), p, 0.06, 1512);
}
export const NAUTILUS: ModelDef = { parts: parts(), paint: living };

const SLIME: RGB = [96, 142, 92], SLIME_DARK: RGB = [54, 92, 66], OLD_SHELL: RGB = [178, 190, 164], OLD_STRIPE: RGB = [82, 104, 90];
/** The dead one; `warm`: from a warm sea, overgrown with corals. */
export function zombieNautilus(warm: boolean): ModelDef {
  return {
    parts: parts(warm),
    paint(part, cube, face, u, v, w, h, p) {
      if (part === 'saddle' || part === 'reins') return living(part, cube, face, u, v, w, h, p);
      if (part === 'corals') { const c = CORALS[cube][1]; return shade(grain(hash3(Math.floor(p[0] * 2), Math.floor(p[1] * 2), Math.floor(p[2] * 2), 1520) > 0.8 ? mix(c, [255, 255, 255], 0.3) : c, p, 0.08, 1521), face, u, v, w, h, 0.12); }
      if (part === 'body') {
        const hole = noise3(p[0], p[1], p[2], 5, 1522) + hash3(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]), 1523) * 0.12;
        if (hole > 0.82) return [30, 40, 36];
        if (hole > 0.76) return mul(OLD_SHELL, 0.6);
        const weed = noise3(p[0], p[1] + 40, p[2], 4, 1524) + (p[1] - 9) * 0.02;
        const c = weed > 0.68 ? (warm ? mix([222, 120, 176], [236, 206, 120], hash3(Math.floor(p[0]), 0, Math.floor(p[2]), 1525)) : mix(SLIME_DARK, [82, 124, 60], hash3(Math.floor(p[0]), 1, Math.floor(p[2]), 1526))) : shellAt(p, face, OLD_STRIPE, OLD_SHELL);
        return shade(grain(c, p, 0.07, 1527), face, u, v, w, h, 0.14);
      }
      const c = living(part, cube, face, u, v, w, h, p)!;
      if (part === 'head' && (face === 'left' || face === 'right')) { const d = Math.hypot(p[2] + 8.5, p[1] - 6); if (d < 1.5) return d < 0.8 ? [214, 60, 48] : [36, 34, 34]; }
      const lum = (c[0] + c[1] + c[2]) / 3 / 190;
      return mix(mul(SLIME, lum), SLIME_DARK, hash3(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]), 1528) * 0.4);
    },
  };
}

const METAL: Record<Exclude<HorseArmorMaterial, 'leather'>, { plate: RGB; dark: RGB; light: RGB; gem: RGB }> = {
  copper: { plate: [204, 112, 76], dark: [142, 70, 46], light: [240, 160, 118], gem: [92, 176, 150] },
  iron: { plate: [204, 206, 210], dark: [134, 138, 146], light: [240, 242, 246], gem: [96, 104, 122] },
  golden: { plate: [240, 200, 72], dark: [178, 126, 36], light: [255, 238, 144], gem: [196, 52, 52] },
  diamond: { plate: [92, 214, 206], dark: [40, 144, 146], light: [184, 250, 244], gem: [50, 92, 170] },
  netherite: { plate: [74, 65, 69], dark: [42, 35, 39], light: [126, 112, 114], gem: [196, 120, 60] },
};
/** Armor for it: ribs over the shell with a boss on the coil, and a visor over the hood. */
export function nautilusArmorModel(material: HorseArmorMaterial): ModelDef {
  const c = METAL[material as 'iron'] ?? METAL.iron;
  const worn: Record<string, CubeDef[]> = {
    body: [{ from: [-7, 9, -6], size: [14, 9, 15], inflate: 0.45 }, { from: [-7, 1, -4], size: [14, 8, 18], inflate: 0.42 }],
    hood: [{ from: [-5.5, 9.5, -13.5], size: [11, 3, 10], inflate: 0.4 }],
  };
  return {
    parts: parts().map((p) => ({ ...p, cubes: worn[p.name] ?? [] })),
    paint(part, cube, face, u, v, w, h, p): RGB | null {
      const edge = (e: boolean, lit = false): RGB => shade(grain(e ? c.dark : lit ? c.light : c.plate, p, 0.05, 1530), face, u, v, w, h, 0.08);
      if (part === 'hood') return face === 'bottom' || face === 'back' ? null : face === 'front' && v > 1 ? null : edge(u === 0 || u === w - 1 || v === h - 1, face === 'top' && Math.abs(p[0]) < 1);
      if (face === 'bottom' || (cube === 0 && face === 'front')) return null;
      const r = Math.hypot(p[1] - 9, p[2] - 3);
      if (face === 'left' || face === 'right') {
        if (r < 1.6) return grain(c.gem, p, 0.05, 1531);
        if (r < 3.4) return edge(r > 2.7, r < 2.2);
        // Ribs that run out from the boss to a rim all round.
        const a = Math.atan2(p[1] - 9, p[2] - 3), rib = Math.abs(Math.sin(a * 3)) < 0.32, rim = cube === 0 ? v === 0 || p[2] > 7.6 : p[1] < 2.6 || p[2] > 12.4;
        return rib || rim ? edge(!rim && Math.abs(Math.sin(a * 3)) > 0.22, rim && v === 0) : null;
      }
      return Math.abs(p[0]) < 1.2 ? edge(false, true) : Math.floor(p[2] + 40) % 5 < 2 ? edge(Math.floor(p[2] + 40) % 5 === 1) : Math.abs(p[0]) > 6 ? edge(true) : null;
    },
  };
}

/** Its arms wave, its hood nods as it breathes; at a dash it draws everything in and leans back into the stroke. */
export function poseNautilus(p: Pose, m: { age: number; moving: number; headYaw: number; pitch: number; dash: number; saddle: boolean; ridden: boolean; baby: boolean }): void {
  const body = p.get('body'), head = p.get('head'), hood = p.get('hood'), breath = Math.sin(m.age * 0.09), quick = 0.12 + m.moving * 0.16;
  body.oy = breath * 0.35; body.rx = -m.moving * 0.08 + m.dash * 0.3; body.rz = Math.sin(m.age * 0.05) * 0.03;
  head.ry = m.headYaw * 0.25; head.oz = (breath * 0.2 + 0.2) * (1 - m.dash) + m.dash * 3.4;
  hood.rx = 0.06 + breath * 0.04 - m.dash * 0.2;
  ['armsUp', 'armsMid', 'armsLow'].forEach((n, i) => {
    const a = p.get(n), s = Math.sin(m.age * quick * 1.3 - i * 0.9);
    a.rx = (0.16 - i * 0.16) * (1 - m.dash) + s * (0.12 + m.moving * 0.06); a.ry = Math.sin(m.age * quick + i * 1.7) * 0.1; a.oz = Math.cos(m.age * quick * 1.3 - i) * 0.4 + m.dash * 2.6;
  });
  p.get('saddle').scale = m.saddle ? 1 : 0;
  p.get('reins').scale = m.saddle && m.ridden ? 1 : 0;
  if (m.baby) head.scale = 1.3;
}
