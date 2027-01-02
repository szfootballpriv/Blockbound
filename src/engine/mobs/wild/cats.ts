import type { Face, ModelDef, PartDef, RGB } from '../model';
import { grain, hash3, mix, mul, noise3, shade } from '../animals';
import { around, clamp01, hipHeight, legs, rgb, side, spots, type P3, type Rig } from './rig';

/**
 * The six big cats: one build in six sets of proportions. The lion is
 * heavy in front, the male with a mane; the tiger the longest, striped and
 * bearded; the leopard low and stocky with rosettes and a long tail; the
 * snow leopard the same in a thick smoky coat, with broad paws and a tail
 * as thick as an arm and nearly as long as the rest of it; the
 * jaguar heavier, its head and jaws broad, now and then black; the
 * cheetah all legs, chest and waist, small-headed, with tear lines.
 */
type Coat = (part: string, face: Face, p: P3) => RGB;
interface Cat {
  rig: Rig;
  /** Chest and loins: width, height, length and the height of the back. */
  chest: [number, number, number]; loins: [number, number, number]; back: number;
  neck: [number, number, number];
  /** Skull, muzzle and how high the head is carried. */
  head: [number, number, number]; muzzle: [number, number, number]; carry: number;
  tail: [thick: number, first: number, second: number]; tuft: boolean;
  ear: [number, number]; round: boolean;
}

const LION_RIG: Rig = {
  front: { x: 3, z: -8.5, upper: [6, 4, 5], lower: [5, 3, 3], foot: [2, 4, 5], over: 3, toe: 1, bend: 1 },
  back: { x: 2.8, z: 8.5, upper: [6, 4, 6], lower: [5, 3, 3], foot: [2, 4, 5], over: 4, toe: 1, bend: -1 },
};
export const CATS: Record<'lion' | 'tiger' | 'leopard' | 'snow_leopard' | 'cheetah' | 'jaguar', Cat> = {
  lion: { rig: LION_RIG, chest: [9, 10, 12], loins: [8, 9, 12], back: 19, neck: [6, 7, 6], head: [7, 7, 7], muzzle: [5, 3, 4], carry: 2, tail: [1, 8, 7], tuft: true, ear: [3, 3], round: true },
  tiger: { rig: { front: { ...LION_RIG.front, x: 3.2, z: -9.5 }, back: { ...LION_RIG.back, x: 3, z: 9.5 } }, chest: [10, 10, 13], loins: [9, 9, 14], back: 19, neck: [7, 7, 5], head: [8, 7, 7], muzzle: [5, 3, 4], carry: 1, tail: [2, 8, 8], tuft: false, ear: [3, 2], round: true },
  leopard: {
    rig: { front: { x: 2.4, z: -7, upper: [5, 3, 4], lower: [4, 3, 3], foot: [2, 3, 4], over: 3, toe: 0.5, bend: 1 }, back: { x: 2.2, z: 7, upper: [5, 3, 5], lower: [4, 2, 3], foot: [2, 3, 4], over: 3, toe: 0.5, bend: -1 } },
    chest: [7, 8, 10], loins: [6, 7, 10], back: 16, neck: [5, 6, 4], head: [6, 6, 6], muzzle: [4, 3, 3], carry: 1, tail: [1, 9, 9], tuft: false, ear: [2, 2], round: true,
  },
  snow_leopard: {
    rig: { front: { x: 2.7, z: -7, upper: [5, 4, 5], lower: [3, 4, 4], foot: [2, 5, 5], over: 3, toe: 0.5, bend: 1 }, back: { x: 2.5, z: 7, upper: [5, 4, 6], lower: [3, 4, 4], foot: [2, 5, 5], over: 4, toe: 0.5, bend: -1 } },
    chest: [8, 9, 10], loins: [7, 8, 10], back: 16, neck: [6, 7, 4], head: [7, 6, 6], muzzle: [4, 3, 2], carry: 0, tail: [3, 11, 10], tuft: false, ear: [2, 2], round: true,
  },
  jaguar: {
    rig: { front: { x: 3, z: -7.5, upper: [5, 4, 5], lower: [4, 3, 3], foot: [2, 4, 5], over: 3, toe: 1, bend: 1 }, back: { x: 2.8, z: 7.5, upper: [5, 4, 6], lower: [4, 3, 3], foot: [2, 4, 5], over: 4, toe: 1, bend: -1 } },
    chest: [9, 9, 11], loins: [8, 8, 11], back: 17, neck: [6, 7, 4], head: [7, 7, 7], muzzle: [5, 3, 3], carry: 0, tail: [2, 7, 6], tuft: false, ear: [2, 2], round: true,
  },
  cheetah: {
    rig: { front: { x: 2, z: -7, upper: [7, 3, 4], lower: [6, 2, 2], foot: [1, 3, 4], over: 2, toe: 0.5, bend: 1 }, back: { x: 2, z: 7.5, upper: [7, 3, 5], lower: [6, 2, 2], foot: [1, 3, 4], over: 2, toe: 0.5, bend: -1 } },
    chest: [6, 8, 10], loins: [5, 6, 10], back: 18, neck: [4, 5, 4], head: [6, 5, 5], muzzle: [3, 2, 2], carry: 3, tail: [1, 9, 8], tuft: false, ear: [2, 2], round: true,
  },
};

function feline(c: Cat, coat: Coat, mane: 'male' | null, eye: RGB): ModelDef {
  const { chest, loins, back, neck, head, muzzle, rig } = c;
  const zf = rig.front.z, x0 = zf - 3.5, mid = x0 + chest[2];
  const ny = back - 1.2 + c.carry * 0.5, hz = x0 - neck[2] + 2, hy = back + c.carry * 0.5, ez = mane ? 2.2 : 3.5;
  const top = hy + head[1] / 2, z1 = hz - head[2] + 1, jawY = top - head[1];
  const [t, t1, t2] = c.tail, ty = back - 1.5, tz = mid - 1 + loins[2];
  const parts: PartDef[] = [
    { name: 'body', pivot: [0, hipHeight(rig.back), rig.back.z], cubes: [
      { from: [-chest[0] / 2, back - chest[1], x0], size: chest },
      { from: [-loins[0] / 2, back - 0.5 - loins[1], mid - 1], size: loins, skip: ['front'] },
    ] },
    { name: 'neck', parent: 'body', pivot: [0, back - 3, x0 + 2], cubes: [{ from: [-neck[0] / 2, ny - neck[1] + 1, hz - 0.5], size: [neck[0], neck[1], neck[2] + 2] }] },
    { name: 'head', parent: 'neck', pivot: [0, hy, hz], cubes: [
      { from: [-head[0] / 2, jawY, z1], size: head },
      { from: [-muzzle[0] / 2, jawY + 0.5, z1 - muzzle[2]], size: muzzle, skip: ['back'] },
      ...(c.head[0] === 8 ? [{ from: [-5, jawY - 1, hz - 3] as P3, size: [10, 6, 2] as P3 }] : []), // a tiger's ruff
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, jawY + 0.8, z1 + 1], cubes: [{ from: [-(muzzle[0] - 1) / 2, jawY - 1, z1 - muzzle[2] + 0.5], size: [muzzle[0] - 1, 2, muzzle[2] + 1] }] },
    { name: 'earR', parent: 'head', pivot: [head[0] / 2 - 1, top, z1 + ez + 0.5], rest: [0, 0, -12], cubes: [{ from: [head[0] / 2 - c.ear[0] + 0.5, top - 0.5, z1 + ez], size: [c.ear[0], c.ear[1], 1] }] },
    { name: 'earL', parent: 'head', pivot: [-head[0] / 2 + 1, top, z1 + ez + 0.5], rest: [0, 0, 12], cubes: [{ from: [-head[0] / 2 - 0.5, top - 0.5, z1 + ez], size: [c.ear[0], c.ear[1], 1] }] },
    { name: 'tail1', parent: 'body', pivot: [0, ty, tz - 0.5], cubes: [{ from: [-t / 2, ty - t / 2, tz - 0.5], size: [t, t, t1] }] },
    { name: 'tail2', parent: 'tail1', pivot: [0, ty, tz - 0.5 + t1], cubes: [
      { from: [-t / 2, ty - t / 2, tz - 0.5 + t1], size: [t, t, t2] },
      ...(c.tuft ? [{ from: [-1.5, ty - 1.5, tz + t1 + t2 - 2.5] as P3, size: [3, 3, 4] as P3 }] : []),
    ] },
    ...(mane ? [{ name: 'mane', parent: 'neck', pivot: [0, ny - 2, hz + 1] as P3, cubes: [
      { from: [-5.5, jawY - 2, hz - 3] as P3, size: [11, head[1] + 4, 3] as P3 },
      { from: [-6.5, jawY - 4.5, hz - 0.5] as P3, size: [13, head[1] + 7.5, 4] as P3 },
      { from: [-5.5, jawY - 5, hz + 3] as P3, size: [11, head[1] + 6.5, 4] as P3 },
      { from: [-4, jawY - 8, hz + 0.5] as P3, size: [8, 5, 5] as P3, skip: ['top'] as Face[] },
    ] }] : []),
    ...legs(rig),
  ];
  const tz2 = tz - 0.5 + t1 + t2;
  return {
    parts,
    paint(part, cube, face, u, v, w, h, p) {
      let k = coat(part, face, p);
      if (part === 'mane') {
        // Tawny round the face, near black at the chest and behind; it hangs in uneven locks.
        const lock = hash3(Math.round(p[0] * 2), Math.round(p[2] * 2), cube, 903);
        if (v >= h - 2 && face !== 'top' && face !== 'bottom' && lock > (v === h - 1 ? 0.45 : 0.75)) return null;
        const low = clamp01((jawY + 4 - p[1]) / 8), n = noise3(p[0], p[1] * 0.45, p[2], 1.7, 904);
        let m = mix([rgb(0xb8783a), rgb(0x8a5427), rgb(0x5c3519), rgb(0x3a2113)][cube], rgb(0x36200f), low * 0.75);
        m = mix(m, rgb(0x2c1a0e), clamp01(n * 1.6 - 0.75) * 0.7);
        return shade(grain(m, p, 0.24, 905), face, u, v, w, h, 0.16);
      }
      if (c.tuft && part === 'tail2' && cube === 1) return shade(grain(rgb(0x2e1c12), p, 0.3, 906), face, u, v, w, h, 0.1);
      if (part === 'tail2' && !c.tuft && p[2] > tz2 - 2) k = part === 'tail2' && c === CATS.cheetah ? rgb(0xf4ead6) : mix(k, rgb(0x191310), 0.85);
      if (part.startsWith('ear')) {
        const corner = (v === 0 && (u === 0 || u === w - 1)) && w > 2;
        if (corner) return null;
        if (face === 'front') k = v === h - 1 || w <= 2 ? mix(k, rgb(0x6d4636), 0.5) : (u > 0 && u < w - 1 ? rgb(0x7d5344) : k);
        else if (face === 'back') k = v === 0 || u === 0 ? k : rgb(0x1c1512);
        return shade(grain(k, p, 0.1, 907), face, u, v, w, h, 0.05);
      }
      if (part === 'head' && cube === 0 && face === 'front') {
        const m = (w - 1) / 2, du = Math.abs(u - m), iris = w === 7 ? 2 : 2.5;
        if (v === 2 && du === iris) return eye;
        if (v === 2 && du === iris - 1) return rgb(0x120d0b);
        if (v === 1 && du >= iris - 1 && du <= iris) k = mul(k, 0.8);
      }
      if (part === 'head' && cube === 0 && w === 5 + (c === CATS.leopard ? 1 : 0) && v === 2 && (face === 'left' ? u === 0 : face === 'right' && u === w - 1)) return rgb(0x120d0b);
      if (part === 'head' && cube === 1) {
        if (face === 'front') {
          const m = (w - 1) / 2, du = Math.abs(u - m);
          if (v === 0 && du <= 1) return shade(grain(c === CATS.cheetah ? rgb(0x2a1b18) : rgb(0xa35a50), p, 0.1, 908), face, u, v, w, h, 0);
          if (v === 1 && du < 0.6) return rgb(0x3a211c);
          if (v === h - 1) k = mul(k, 0.72);
        }
        if ((face === 'left' || face === 'right') && v >= 1 && (u + v) % 2 === 0 && hash3(u, v, 1, 909) > 0.4) k = mul(k, 0.62); // whisker spots
      }
      if (part === 'jaw') {
        if (face === 'top') return shade(rgb(0x9c4a48), face, u, v, w, h, 0);
        if (face === 'front' && v === 0 && (u === 0 || u === w - 1)) return rgb(0xf2ead6); // fangs
      }
      if (part.endsWith('3')) {
        if (face === 'bottom') return grain(rgb(0x4a3530), p, 0.14, 910);
        if (face === 'front' && v === h - 1) k = u % 2 ? mul(k, 0.6) : k;
      }
      return shade(grain(k, p, 0.09, 911), face, u, v, w, h, 0.14);
    },
  };
}

/** The pale parts of a cat: belly, throat, inner legs, lips and chin. */
function pale(part: string, face: Face, p: P3, belly: number): number {
  if (part === 'jaw') return 1;
  if (part === 'body') return face === 'bottom' ? 1 : clamp01((belly + 2.5 - p[1]) / 3);
  if (part === 'neck') return face === 'bottom' ? 1 : 0;
  if (part.startsWith('leg')) return (face === 'left' && p[0] > 0) || (face === 'right' && p[0] < 0) ? 0.6 : 0;
  return 0;
}

const lionCoat = (male: boolean, cub = false): Coat => (part, face, p) => {
  const n = noise3(p[0], p[1], p[2], 3.5, 921);
  let c = mix(male ? rgb(0xc08a45) : rgb(0xcf9c57), male ? rgb(0xa87034) : rgb(0xb98443), n);
  if (part === 'body' && face === 'top') c = mix(c, rgb(0x8d5b2a), 0.35);
  // Cubs are born spotted, faintly.
  if (cub && (part === 'body' || part.startsWith('leg') || part === 'head') && noise3(p[0], p[1], p[2], 1.7, 922) > 0.68) c = mix(c, rgb(0x7d4f24), 0.45);
  return mix(c, rgb(0xe9cfa0), pale(part, face, p, 10) * 0.8 + (part === 'head' && p[1] < 18.6 && p[2] < -22 ? 0.55 : 0));
};
export const lionModel = (variant: string): ModelDef => feline(CATS.lion, lionCoat(variant === 'male', variant === 'cub'), variant === 'male' ? 'male' : null, rgb(0xe2a93a));

const BLACK = rgb(0x1a1310);
const tigerCoat: Coat = (part, face, p) => {
  const n = noise3(p[0], p[1], p[2], 4, 931);
  let c = mix(rgb(0xe07b27), rgb(0xc25f18), n), white = pale(part, face, p, 10);
  if (part === 'head') white = Math.max(white, p[2] < -22.1 || p[1] < 17.6 || (face === 'front' && p[1] > 21 && p[1] < 22 && Math.abs(p[0]) > 1.4) ? 0.95 : 0);
  if (part === 'head' && Math.abs(p[0]) > 4.1) white = Math.max(white, 0.7);
  c = mix(c, rgb(0xf3e7cf), white);
  const [a, b] = around(face, p, 19, 5);
  if (part === 'body' || part === 'neck') {
    // Stripes run down the sides from the back, forking and tapering towards the belly, at odds on either side.
    const wob = (noise3(b * 0.8, a * 0.5, side(p) * 9, 3, 932) - 0.5) * 3.4;
    const s = ((a + wob + side(p) * 1.7) % 3.4 + 3.4) % 3.4, wide = 1.45 - clamp01((14 - b) / 7) * 0.8 + (noise3(a, b, 5, 2.2, 933) - 0.5) * 0.9;
    if (face !== 'front' && s < wide) return BLACK;
  } else if (part.startsWith('tail')) {
    if (Math.floor(p[2] * 0.55 + 0.3) % 2 === 0) return BLACK;
  } else if (part.startsWith('leg') && !part.endsWith('3')) {
    if (((p[1] + noise3(p[0], p[1], p[2], 2, 934) * 1.6) % 3.2 + 3.2) % 3.2 < 1.05 && !(face === 'front')) return BLACK;
  } else if (part === 'head') {
    if (face === 'top' && Math.floor(p[2] + 40) % 2 === 0 && Math.abs(p[0]) > 0.6 + (Math.floor(p[2] + 40) % 4) * 0.5) return BLACK;
    if ((face === 'left' || face === 'right') && Math.floor(p[2] + 40) % 3 === 0 && p[1] > 17.5) return BLACK;
    if (face === 'front' && p[1] > 22 && p[2] > -22.1 && Math.abs(Math.abs(p[0]) - 1.5) < 0.6) return BLACK;
  }
  return c;
};
export const TIGER = feline(CATS.tiger, tigerCoat, null, rgb(0xd9c04a));

const leopardCoat: Coat = (part, face, p) => {
  const n = noise3(p[0], p[1], p[2], 3.5, 941), [a, b] = around(face, p, 16, 3.5);
  const c = mix(mix(rgb(0xd9a04c), rgb(0xc4863a), n), rgb(0xf0e2c2), pale(part, face, p, 9) * 0.85 + (part === 'head' && p[2] < -17.4 && p[1] < 15.6 ? 0.7 : 0) + (face === 'front' && part === 'body' ? 0.4 : 0));
  if (part === 'body' || part === 'neck') {
    // Rosettes: a broken black ring round a darker middle.
    const s = spots(a + side(p) * 5.3, b, 3.1, 942);
    if (s.d < 0.75) return mix(c, rgb(0x9a6126), 0.75);
    if (s.d < 1.5 && hash3(p[0] * 2, p[1] * 2, p[2] * 2, 943) > 0.2) return mix(BLACK, c, 0.08);
    return c;
  }
  if (part.startsWith('tail')) return Math.floor(p[2] * 0.5) % 2 === 0 && hash3(p[0] * 3, p[1] * 3, p[2] * 3, 944) > 0.2 ? BLACK : c;
  // Solid spots on the head and legs.
  const [q, r] = part === 'head' ? around(face, p, 21, 3) : [p[2] + p[0] * 1.3, p[1]];
  if (part !== 'jaw' && !(part === 'head' && p[2] < -17.4 && p[1] < 18) && spots(q, r, 2, 945).d < 0.62 && hash3(Math.floor(q), Math.floor(r), 3, 946) > 0.15) return BLACK;
  return c;
};
export const LEOPARD = feline(CATS.leopard, leopardCoat, null, rgb(0xb9c65a));

const SMOKE = rgb(0x3b3a3c);
const snowCoat: Coat = (part, face, p) => {
  const n = noise3(p[0], p[1], p[2], 3.5, 971), [a, b] = around(face, p, 16, 4);
  // Pale smoke over cream, white below, longer hair at the belly and the throat.
  const c = mix(mix(rgb(0xcbc7bd), rgb(0xaeaaa2), n), rgb(0xf6f3ea), pale(part, face, p, 9.5) * 0.95 + (part === 'head' && p[2] < -16.4 && p[1] < 16 ? 0.85 : 0) + (face === 'front' && part === 'body' ? 0.7 : 0));
  if (part === 'body' || part === 'neck') {
    // Wide, open, blurred rings, in rows; along the spine they run into two dark lines.
    if (face === 'top' && Math.abs(Math.abs(p[0]) - 1.2) < 0.55 && hash3(Math.floor(p[2] * 0.7), 1, 2, 972) > 0.25) return mix(SMOKE, c, 0.25);
    const s = spots(a + side(p) * 4.7, b, 4.1, 973);
    if (s.d < 0.95) return mix(c, rgb(0x8d8a85), 0.55);
    if (s.d < 1.75 && hash3(p[0] * 2, p[1] * 2, p[2] * 2, 974) > 0.24) return mix(SMOKE, c, 0.2 + (b < 10 ? 0.35 : 0));
    return c;
  }
  if (part.startsWith('tail')) return Math.floor(p[2] * 0.42) % 2 === 0 && hash3(p[0] * 3, p[1] * 3, p[2] * 3, 975) > 0.14 ? mix(SMOKE, c, 0.12) : c;
  const [q, r] = part === 'head' ? around(face, p, 20, 3.5) : [p[2] + p[0] * 1.3, p[1]];
  if (part !== 'jaw' && !part.endsWith('3') && !(part === 'head' && p[2] < -16.4 && p[1] < 18) && spots(q, r, 2.2, 976).d < 0.6 && hash3(Math.floor(q), Math.floor(r), 3, 977) > 0.15) return mix(SMOKE, c, 0.12);
  return c;
};
export const SNOW_LEOPARD = feline(CATS.snow_leopard, snowCoat, null, rgb(0xa9c9b8));

const jaguarCoat = (dark: boolean): Coat => (part, face, p) => {
  const n = noise3(p[0], p[1], p[2], 3.5, 961), [a, b] = around(face, p, 17, 4.5);
  const c = dark ? mix(rgb(0x211d20), rgb(0x171417), n)
    : mix(mix(rgb(0xdd9334), rgb(0xc47a24), n), rgb(0xf3e6cb), pale(part, face, p, 9) * 0.85 + (part === 'head' && p[2] < -20.4 && p[1] < 15.4 ? 0.7 : 0) + (face === 'front' && part === 'body' ? 0.35 : 0));
  // On a black one they are still there, only just.
  const ink = dark ? rgb(0x0a090a) : BLACK, core = dark ? rgb(0x2a2528) : rgb(0xa4611f);
  if (part === 'body' || part === 'neck') {
    // Rosettes larger than a leopard's, and dots inside them.
    const s = spots(a + side(p) * 6.1, b, 4.3, 962);
    if (s.d < 0.62) return ink;
    if (s.d < 1.35) return mix(c, core, 0.7);
    if (s.d < 2.15 && hash3(p[0] * 2, p[1] * 2, p[2] * 2, 963) > 0.16) return ink;
    return c;
  }
  if (part.startsWith('tail')) return Math.floor(p[2] * 0.45) % 2 === 0 ? ink : c;
  const [q, r] = part === 'head' ? around(face, p, 21, 3.5) : [p[2] + p[0] * 1.3, p[1]];
  if (part !== 'jaw' && !(part === 'head' && p[2] < -20.4 && p[1] < 18) && spots(q, r, 2.3, 964).d < 0.78 && hash3(Math.floor(q), Math.floor(r), 3, 965) > 0.15) return ink;
  return c;
};
export const jaguarModel = (skin: string): ModelDef => feline(CATS.jaguar, jaguarCoat(skin === 'black'), null, skin === 'black' ? rgb(0xe3c63a) : rgb(0xc9b04a));

const cheetahCoat: Coat = (part, face, p) => {
  const n = noise3(p[0], p[1], p[2], 3.5, 951), [a, b] = around(face, p, 18, 3);
  const c = mix(mix(rgb(0xe8c380), rgb(0xd8ab62), n), rgb(0xf7edd8), pale(part, face, p, 10.5) + (part === 'head' && p[1] < 19 && p[2] < -14 ? 0.7 : 0) + (face === 'front' && part === 'body' ? 0.6 : 0));
  // Tear lines, from the inner corners of the eyes down to the mouth.
  if (part === 'head' && face === 'front' && p[1] < 19 && Math.abs(Math.abs(p[0]) - 1.5) < 0.55 && p[2] > -17) return BLACK;
  if (part === 'head' && (face === 'left' || face === 'right') && p[2] < -16.6 && p[1] < 18.6) return BLACK;
  if (part === 'tail2') return Math.floor(p[2] * 0.6) % 2 === 0 ? BLACK : c;
  if (part === 'jaw' || (part === 'head' && (face === 'front' || p[2] < -16)) || (part === 'body' && face === 'bottom')) return c;
  const s = spots(a + side(p) * 3.1 + (part.startsWith('leg') ? p[0] : 0), b, 2.05, 952);
  return s.d < (face === 'front' ? 0.45 : 0.66) && s.n > 0.12 ? BLACK : c;
};
export const CHEETAH = feline(CATS.cheetah, cheetahCoat, null, rgb(0xd98f2c));
