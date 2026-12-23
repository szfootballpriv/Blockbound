import * as THREE from 'three';
import type { BuiltModel, PartDef } from '../mobs/model';
import { FACES } from '../mobs/model';
import { SKIN_BYTES, SKIN_FACES, SKIN_PARTS, SKIN_SIZE, faceRect, partSize, tidySkin, type Rect, type Skin, type SkinFace, type SkinLayer, type SkinPart } from '../../skin/skin';
import { playerModel } from './playerModel';

/** Rotation points and lower corners, as the player's model has them (pixels, facing -Z, the right hand at +X). */
const BODY: Record<SkinPart, { pivot: [number, number, number]; from(slim: boolean): [number, number, number] }> = {
  head: { pivot: [0, 24, 0], from: () => [-4, 24, -4] },
  body: { pivot: [0, 24, 0], from: () => [-4, 12, -2] },
  armR: { pivot: [5, 22, 0], from: () => [4, 12, -2] },
  armL: { pivot: [-5, 22, 0], from: (slim) => [slim ? -7 : -8, 12, -2] },
  legR: { pivot: [1.9, 12, 0], from: () => [-0.1, 0, -2] },
  legL: { pivot: [-1.9, 12, 0], from: () => [-3.9, 0, -2] },
};
/** The box of a part, the outer layer standing off by vanilla's half and quarter pixel. */
export function partBox(part: SkinPart, layer: SkinLayer, slim: boolean): { min: [number, number, number]; max: [number, number, number] } {
  const [x, y, z] = BODY[part].from(slim), [w, h, d] = partSize(part, slim), g = layer ? (part === 'head' ? 0.5 : 0.25) : 0;
  return { min: [x - g, y - g, z - g], max: [x + w + g, y + h + g, z + d + g] };
}

type V3 = [number, number, number];
/** The corner of a face its picture starts at, and which way the picture runs from there (across and down). */
export function faceFrame(face: SkinFace, [x0, y0, z0]: V3, [x1, y1, z1]: V3): { o: V3; u: V3; v: V3; n: V3 } {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  switch (face) {
    case 'front': return { o: [x1, y1, z0], u: [-w, 0, 0], v: [0, -h, 0], n: [0, 0, -1] };
    case 'back': return { o: [x0, y1, z1], u: [w, 0, 0], v: [0, -h, 0], n: [0, 0, 1] };
    case 'right': return { o: [x1, y1, z1], u: [0, 0, -d], v: [0, -h, 0], n: [1, 0, 0] };
    case 'left': return { o: [x0, y1, z0], u: [0, 0, d], v: [0, -h, 0], n: [-1, 0, 0] };
    case 'top': return { o: [x1, y1, z1], u: [-w, 0, 0], v: [0, 0, -d], n: [0, 1, 0] };
    case 'bottom': return { o: [x1, y0, z1], u: [-w, 0, 0], v: [0, 0, -d], n: [0, -1, 0] };
  }
}

const PARTS: PartDef[] = SKIN_PARTS.map((name) => ({ name, pivot: BODY[name].pivot, cubes: [] }));
const INDEX = new Map<string, number>(SKIN_PARTS.map((p, i) => [p, i]));

const shapes = new Map<string, THREE.BufferGeometry>();
/** The shape of a skinned player, its picture coordinates straight in the 64 x 64 of the skin. */
function shape(slim: boolean, arm = false): THREE.BufferGeometry {
  const key = `${slim}:${arm}`, had = shapes.get(key);
  if (had) return had;
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], bone: number[] = [], wool: number[] = [], idx: number[] = [];
  for (const layer of [0, 1] as const) SKIN_PARTS.forEach((part, b) => {
    if (arm && part !== 'armR') return;
    const { min, max } = partBox(part, layer, slim);
    for (const face of SKIN_FACES) {
      const f = faceFrame(face, min, max), r = faceRect(part, layer, face, slim), at = pos.length / 3;
      for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = [0, 1, 2].map((i) => f.o[i] + f.u[i] * a + f.v[i] * c);
        // The bare arm of the first person hangs the other way up, round its own middle.
        if (arm) pos.push((6 - p[0]) / 16, (18 - p[1]) / 16, p[2] / 16); else pos.push(p[0] / 16, p[1] / 16, p[2] / 16);
        nrm.push(...(arm ? [-f.n[0], -f.n[1], f.n[2]] : f.n));
        uv.push((r.x + r.w * a) / SKIN_SIZE, (r.y + r.h * c) / SKIN_SIZE);
        bone.push(arm ? 0 : b);
        // (Marks a baked-in thing for the shader, which leaves it out when told to: here the outer layer.)
        wool.push(layer ? 2 : 0);
      }
      // The picture of the underside is seen from above, so it is wound the other way.
      if (face === 'bottom') idx.push(at, at + 1, at + 2, at, at + 2, at + 3); else idx.push(at, at + 2, at + 1, at, at + 3, at + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  for (const [name, list, n] of [['position', pos, 3], ['normal', nrm, 3], ['uv', uv, 2], ['bone', bone, 1], ['wool', wool, 1]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
  g.setIndex(idx);
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 1.2; // room for reach, and for falling over
  shapes.set(key, g);
  return g;
}

/** The right arm alone, for the first person (see HeldItem). */
export const armShape = (slim: boolean): THREE.BufferGeometry => shape(slim, true);

/** A picture of a skin for the graphics card. (Row 0 is the top one: the coordinates above count the same way.) */
export function skinTexture(px: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(px, SKIN_SIZE, SKIN_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** The player's model in a skin, posed like any other. */
export function skinModel(s: Skin): BuiltModel {
  return { geometry: shape(s.slim), texture: skinTexture(s.px), parts: PARTS, index: INDEX, parents: PARTS.map(() => -1), height: 2 };
}

/** The game's own character, in clothes of any colour, as a skin: something to start a new one from. */
export function skinOfModel(def: ReturnType<typeof playerModel>): Skin {
  const px = new Uint8Array(SKIN_BYTES);
  for (const part of SKIN_PARTS) {
    const { min, max } = partBox(part, 0, false);
    for (const face of FACES) {
      const r = faceRect(part, 0, face, false), f = faceFrame(face, min, max);
      for (let v = 0; v < r.h; v++) for (let u = 0; u < r.w; u++) {
        const a = (u + 0.5) / r.w, b = (v + 0.5) / r.h, p = [0, 1, 2].map((i) => f.o[i] + f.u[i] * a + f.v[i] * b) as V3;
        const c = def.paint(part, 0, face, u, face === 'bottom' ? r.h - 1 - v : v, r.w, r.h, p);
        if (c) px.set([...c.slice(0, 3).map((x) => Math.max(0, Math.min(255, Math.round(x)))), 255], ((r.y + v) * SKIN_SIZE + r.x + u) * 4);
      }
    }
  }
  return tidySkin({ px, slim: false });
}

export interface Hit { part: SkinPart; layer: SkinLayer; face: SkinFace; x: number; y: number; t: number }
/** The pixel of the skin a ray meets first (origin and direction in pixels, in the model's space), of the parts and the layer looked at. */
export function hitSkin(o: V3, d: V3, slim: boolean, layer: SkinLayer, shown: (p: SkinPart) => boolean): Hit | null {
  let best: Hit | null = null;
  for (const part of SKIN_PARTS) {
    if (!shown(part)) continue;
    const { min, max } = partBox(part, layer, slim);
    let near = -Infinity, far = Infinity, axis = 0;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < min[i] || o[i] > max[i]) near = Infinity; continue; }
      const a = (min[i] - o[i]) / d[i], b = (max[i] - o[i]) / d[i];
      if (Math.min(a, b) > near) { near = Math.min(a, b); axis = i; }
      far = Math.min(far, Math.max(a, b));
    }
    if (near > far || near < 0 || (best && best.t <= near)) continue;
    const face: SkinFace = axis === 0 ? (d[0] < 0 ? 'right' : 'left') : axis === 1 ? (d[1] < 0 ? 'top' : 'bottom') : d[2] > 0 ? 'front' : 'back';
    const f = faceFrame(face, min, max), r: Rect = faceRect(part, layer, face, slim), p = [0, 1, 2].map((i) => o[i] + d[i] * near - f.o[i]);
    const along = (e: V3) => { const i = e.findIndex((v) => v !== 0); return p[i] / e[i]; };
    const cell = (k: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(k * n)));
    best = { part, layer, face, x: r.x + cell(along(f.u), r.w), y: r.y + cell(along(f.v), r.h), t: near };
  }
  return best;
}
