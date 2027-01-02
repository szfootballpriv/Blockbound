import type { CubeDef, ModelDef, PartDef, Pose, RGB } from '../model';
import { grain, hash3, mix, mul, noise3, shade } from '../animals';
import { clamp01, rgb } from './rig';

/**
 * The elephant seal: a sack of blubber five blocks long on two small
 * flippers. The bull has the trunk he is named after and a neck scarred by
 * other bulls; the cow is smaller in front, paler and has a dog's face;
 * the pup is born in a black woolly coat.
 */
const TAU = Math.PI * 2, DARK = rgb(0x14100d);

const fins = (s: 1 | -1, n: 'R' | 'L'): PartDef[] => {
  const at = (x: number, w: number): number => (s > 0 ? x : -x - w);
  return [
    // A short arm at the side of the chest, and a broad hand with claws, laid flat.
    { name: `fin${n}`, parent: 'chest', pivot: [8 * s, 4.5, -12], cubes: [{ from: [at(6.5, 4), 1.2, -14.5], size: [4, 5, 6] }] },
    { name: `hand${n}`, parent: `fin${n}`, pivot: [9.5 * s, 1.4, -12], cubes: [{ from: [at(7, 9), 0.2, -15], size: [9, 1.4, 8], texels: [9, 1, 8] }] },
    { name: `sole${n}`, parent: 'tail2', pivot: [1.2 * s, 3.6, 30], rest: [0, 9 * s, 0], cubes: [{ from: [at(0.3, 6), 3, 29], size: [6, 1.4, 11], texels: [6, 1, 11] }] },
  ];
};

export function sealModel(skin: string): ModelDef {
  const bull = skin === 'bull', pup = skin === 'pup', slim = bull ? 0 : 1;
  const nose: PartDef[] = bull ? [
    { name: 'nose', parent: 'head', pivot: [0, 13.5, -33], cubes: [{ from: [-3, 8.8, -39], size: [6, 6, 7] }] },
    { name: 'nose2', parent: 'nose', pivot: [0, 12, -38], cubes: [{ from: [-2.5, 5.4, -41.5], size: [5, 7, 5] }] },
  ] : [];
  const barrel = (w: number, h: number, z: number, d: number, y = 0.4): CubeDef[] => [
    { from: [-w / 2, y + h * 0.14, z], size: [w, Math.round(h * 0.72), d] },
    { from: [-(w - 4) / 2, y, z], size: [w - 4, h, d] },
  ];
  return {
    parts: [
      { name: 'body', pivot: [0, 6, 2], cubes: barrel(20 - slim * 2, 16 - slim, -6, 14) },
      { name: 'chest', parent: 'body', pivot: [0, 5, -4], cubes: barrel(18 - slim * 2, 15 - slim, -18, 14, 0.8) },
      { name: 'neck', parent: 'chest', pivot: [0, 8, -16], cubes: barrel(14 - slim * 2, 13 - slim, -25, 9, 2.2) },
      { name: 'head', parent: 'neck', pivot: [0, 9.5, -23], cubes: [
        { from: [-5, 6, -32], size: [10, 9, 9] },
        { from: [-4, 6, -36], size: [8, 6, 4], skip: ['back'] },
      ] },
      ...nose,
      { name: 'jaw', parent: 'head', pivot: [0, 6.8, -27], cubes: [{ from: [-3.5, 4, -35], size: [7, 3, 9] }] },
      { name: 'hips', parent: 'body', pivot: [0, 6, 6], cubes: barrel(17 - slim, 14 - slim, 7, 11) },
      { name: 'tail1', parent: 'hips', pivot: [0, 5, 16], cubes: barrel(13, 10, 16, 9) },
      { name: 'tail2', parent: 'tail1', pivot: [0, 4, 24], cubes: [{ from: [-3.5, 1, 24], size: [7, 6, 7] }] },
      ...fins(1, 'R'), ...fins(-1, 'L'),
    ],
    paint(part, cube, face, u, v, w, h, p) {
      const n = noise3(p[0], p[1] * 0.8, p[2], 5, 1401), m = noise3(p[0], p[1], p[2], 1.8, 1402), flat = face === 'left' || face === 'right';
      const [back, belly]: [RGB, RGB] = pup ? [rgb(0x2b2521), rgb(0x3a322c)] : bull ? [rgb(0x6f5b4a), rgb(0x98826a)] : [rgb(0x8c7a66), rgb(0xbba88c)];
      const low = face === 'bottom' ? 1 : face === 'top' ? 0 : clamp01((8.5 - p[1]) / 7);
      let c = mix(mix(back, mul(back, 0.8), n), belly, low * 0.85);
      if (part === 'chest' && face === 'front') c = mix(c, belly, 0.6);
      if (m > 0.66 && !pup) c = mix(c, mix(belly, back, 0.3), 0.35); else if (m < 0.28) c = mul(c, 0.9);
      if (part === 'neck' || part === 'chest') {
        // Rolls of hide round the throat; on a bull cracked and pink with old scars.
        const ring = ((p[2] + Math.sin(p[1] * 0.5) * 0.7) % 3.4 + 3.4) % 3.4;
        if (ring < 0.7 && (part === 'neck' || p[2] < -12) && face !== 'front') c = mul(c, 0.78);
        if (bull && p[2] < -11 && p[1] < 13 && face !== 'back') {
          const s = noise3(p[0] * 1.5, p[1] * 0.7, p[2] * 1.5, 2, 1403);
          if (s > 0.56) c = mix(c, rgb(0xb98a76), clamp01((s - 0.56) * 6) * 0.75); else if (s < 0.25) c = mix(c, rgb(0x54392f), 0.5);
        }
      }
      if (part.startsWith('hand') || part.startsWith('sole')) {
        const x = Math.abs(p[0]) - (part[0] === 'h' ? 7 : 0.3), z = p[2] - (part[0] === 'h' ? -15 : 29);
        c = mul(c, 0.72);
        if (face === 'top' || face === 'bottom') {
          if (part[0] === 'h') {
            // Five fingers, the first the longest, each with a claw.
            if (z > 7.9 - x * 0.35 || z < (x - 5) * 0.35 - 0.3) return null;
            if (x > 8 && Math.floor(z) % 2 === 0) return rgb(0x1a1512);
            if (Math.floor(z) % 2 === 1 && x > 3) c = mul(c, 0.82);
          } else {
            // A sole: two long outer toes and a notch between them.
            if (z > 10.8 - Math.max(0, 2 - Math.abs(x - 3)) * 2.4 || x > 4.4 + z * 0.2 || z < 0) return null;
            if (Math.floor(x) % 2 === 1 && z > 3) c = mul(c, 0.82);
          }
        } else if (face === 'front' || face === 'back' || part[0] === 'h' && x > 8) return part[0] === 's' && face === 'back' ? null : grain(mul(c, 0.85), p, 0.1, 1404);
        return grain(c, p, 0.1, 1404);
      }
      if (part === 'head') {
        if (cube === 0) {
          if (face === 'front') {
            // Large black eyes that shine, set wide.
            const e = Math.min(u, w - 1 - u);
            if (v >= 2 && v <= 3 && e <= 1) return v === 2 && e === 1 ? rgb(0xcfd8dc) : DARK;
            if (v === 1 && e <= 2) c = mul(c, 0.72);
          }
          if (flat && v >= 2 && v <= 3 && (face === 'left' ? u : w - 1 - u) < 1) return DARK;
          if (flat && v === 4 && (face === 'left' ? u : w - 1 - u) === 6) return mul(c, 0.45); // the ear, a mere hole
        } else {
          c = mix(c, belly, 0.3);
          if (!bull && face === 'front' && v <= 1) { const e = Math.min(u, w - 1 - u); if (v === 0 ? e >= 2 : e === 2) return DARK; }
          if (!bull && face === 'top' && v >= h - 1 && u > 1 && u < w - 2) return DARK;
          // Whiskers and the spots they stand in.
          if ((flat || face === 'front') && v >= 2 && v < h - 1 && (u + v) % 2 === 0 && hash3(u, v, face === 'front' ? 1 : 2, 1405) > 0.35) return flat ? rgb(0xe6dcc6) : mul(c, 0.6);
          if (v === h - 1 && face !== 'top' && face !== 'bottom') c = mul(c, 0.65);
        }
        if (face === 'bottom') return shade(rgb(0xb5706c), face, u, v, w, h, 0);
      }
      if (part.startsWith('nose')) {
        // Wrinkled across, with two slits at the end that hang over the mouth.
        c = mix(c, rgb(0x8a6a5a), 0.35);
        if ((part === 'nose' ? Math.floor(p[2] + 60) : Math.floor(p[1] + 20)) % 2 === 0 && face !== 'bottom') c = mul(c, 0.84);
        if (part === 'nose2' && (face === 'bottom' || (face === 'front' && v >= h - 2)) && (u === 1 || u === w - 2)) return DARK;
      }
      if (part === 'jaw') {
        if (face === 'top') return shade(v > h - 3 && (u === 0 || u === w - 1) ? rgb(0xefe6cc) : rgb(0xb5706c), face, u, v, w, h, 0);
        if (face === 'front' && v === 0 && (u === 1 || u === w - 2)) return rgb(0xefe6cc);
        c = mix(c, belly, 0.5);
      }
      return shade(grain(c, p, pup ? 0.22 : 0.07, 1406), face, u, v, w, h, 0.1);
    },
  };
}

export interface SealLook {
  t: number; /** How far it has heaved itself along, and whether it does. */ gait: number; go: number;
  /** Reared up, lying down, afloat, at its food, roaring. */ big: number; lie: number; float: number; feed: number; warn: number;
  head: number; pitch: number; strike: number; rise: number; fall: number; side: number; hurt: number; dying: boolean;
}
/**
 * On land it humps along like a caterpillar, both flippers at once; in the
 * sea it swims with its hind flippers, sole to sole, from side to side. A
 * bull that means it rears up as tall as a man, trunk blown up, and comes
 * down chest first with all he weighs.
 */
export function poseSeal(p: Pose, s: SealLook): void {
  const body = p.get('body'), chest = p.get('chest'), neck = p.get('neck'), head = p.get('head'), jaw = p.get('jaw'), hips = p.get('hips'), t1 = p.get('tail1'), t2 = p.get('tail2');
  const wave = s.gait * TAU, dry = 1 - s.float, go = s.go * dry, breath = Math.sin(s.t * 0.06) * 0.5 + 0.5, hit = s.strike < 0 ? 0 : Math.sin(Math.min(1, s.strike) * Math.PI);
  const up = Math.min(1.15, Math.max(s.big * 0.9, s.warn * 0.85, s.rise * 1.15, hit * 0.55) + s.hurt * 0.02) * (s.dying ? 0 : 1) * (1 - s.fall * 0.9), lie = s.lie * (1 - up);
  // A hump runs through it from the tail to the head, and throws the chest forward.
  const hump = Math.max(0, Math.sin(wave)) * go, throwOut = Math.max(0, Math.sin(wave - 1.5)) * go;
  body.oy = hump * 2.6 - s.fall * 0.3 + breath * 0.1 * dry; body.oz = -hit * 3 - s.fall * 9 + s.rise * 3 + Math.cos(wave) * go * 1.4;
  body.rx = -hump * 0.1 + throwOut * 0.08 + up * 0.2;
  const awake = (0.2 - s.feed * 0.25) * dry * (1 - lie);
  chest.rx = awake + throwOut * 0.16 - hump * 0.1 + up * 0.62 - s.fall * 0.12;
  hips.rx = hump * 0.16 - body.rx * 0.8 - throwOut * 0.05; t1.rx = hump * 0.1 - body.rx * 0.2 + throwOut * 0.06; t2.rx = -throwOut * 0.1;
  neck.rx = (0.14 - s.feed * 0.42) * dry * (1 - lie) + up * 0.38 - lie * 0.16 - throwOut * 0.1 - s.fall * 0.2;
  neck.ry = s.head * 0.5; head.ry = s.head * 0.5;
  // The eyes stay level, but for a roar: that goes up to the sky.
  head.rx = -(chest.rx + body.rx + neck.rx) * (0.85 - Math.max(s.warn, s.rise) * 0.55) - s.pitch * 0.6 - s.feed * 0.1;
  jaw.rx = -Math.max(s.warn * 0.62 + Math.sin(s.t * 0.9) * 0.1 * s.warn, hit * 0.8, s.rise * 0.8, s.fall * 0.25) - (s.feed > 0.1 ? (Math.sin(s.t * 0.9) * 0.5 + 0.5) * 0.3 * s.feed : 0);
  if (p.has('nose')) {
    const roar = Math.max(s.warn, s.rise, s.big * 0.6), n = p.get('nose'), m = p.get('nose2');
    n.rx = roar * 0.35 + Math.sin(s.t * 1.1) * 0.05 * s.warn; m.rx = -0.12 + roar * 0.25 + Math.sin(s.t * 0.8) * 0.12 * s.warn + Math.sin(wave) * 0.12 * go; m.ry = -neck.ry * 0.3 + Math.sin(s.t * 0.05) * 0.04;
    n.scale = 1 + roar * 0.14;
  }
  // Afloat the back of it does the work.
  const beat = s.t * 0.13 + s.gait * 5, much = s.float * (0.07 + s.go * 0.2), sw = (lag: number, k: number): number => Math.sin(beat - lag) * much * k;
  body.ry = sw(0, 0.35); chest.ry = -sw(0.2, 0.3); hips.ry = sw(0.7, 0.9); t1.ry = sw(1.3, 1.2); t2.ry = sw(1.9, 1.5);
  if (s.fall > 0) { const jolt = Math.sin(s.t * 1.7) * 0.05 * s.fall; hips.rx += jolt; t1.rx -= jolt; }
  for (const [n, k] of [['R', 1], ['L', -1]] as const) {
    const fin = p.get(`fin${n}`), hand = p.get(`hand${n}`), sole = p.get(`sole${n}`);
    // They push off together, and prop the chest up; at rest one throws sand over its back now and then.
    const u = (s.t + (k > 0 ? 0 : 140)) % 420, toss = lie > 0.8 && u < 34 ? Math.sin((u / 34) * Math.PI) * Math.abs(Math.sin(u * 0.28)) : 0;
    fin.rx = -(chest.rx + body.rx) * 0.9 * dry + Math.sin(wave + 0.4) * 0.42 * go + s.float * 0.35;
    fin.ry = k * (-toss * 0.9 - s.float * 0.5); fin.rz = k * (toss * 0.5 - s.float * 0.42 - up * 0.5 + sw(k, 0.3));
    hand.rx = -Math.sin(wave + 0.4) * 0.3 * go; hand.rz = k * (toss * 0.4 - up * 0.65);
    sole.rz = k * (s.float * 1.25 + Math.sin(s.t * 0.04 + k) * 0.06 * lie); sole.ry = -k * s.float * 0.1; sole.rx = -s.float * 0.05 + breath * 0.04 * lie;
  }
  if (lie > 0) { chest.scale = 1 + breath * 0.016 * lie; head.rx += lie * 0.1; }
  if (s.hurt > 0 && !s.dying) { neck.rz = Math.sin(s.hurt * 1.3) * 0.09; jaw.rx -= s.hurt * 0.04; }
  if (s.dying) jaw.rx = -0.3;
}
