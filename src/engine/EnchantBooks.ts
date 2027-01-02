import { sectionBottom } from '../world/constants';
import * as THREE from 'three';
import type { World } from '../world/World';
import type { Chunk } from '../world/Chunk';
import { BLOCK_COUNT, ENCHANTING_TABLE, ST_STATE, stOf } from '../world/blocks';
import type { ChunkUniforms } from './materials';
import type { LightProbe } from './ItemEntities';
import { MAX_BONES, MOB_FRAG, MOB_VERT } from './mobs/MobRenderer';
import { Pose, buildModel, poseMatrices, type BuiltModel, type ModelDef, type RGB } from './mobs/model';
import { grain } from './mobs/animals';

/** Books are only drawn (and only turn their pages) this near. */
const SIGHT = 48;

/** The book (vanilla BookModel): two covers on a spine, two stacks of pages, and two loose leaves. It stands on end, opening toward +X. */
export const BOOK_MODEL: ModelDef = {
  parts: [
    { name: 'leftLid', pivot: [0, 0, -1], cubes: [{ from: [-6, -5, -1.2], size: [6, 10, 0.4] }] },
    { name: 'rightLid', pivot: [0, 0, 1], cubes: [{ from: [0, -5, 0.8], size: [6, 10, 0.4] }] },
    { name: 'spine', pivot: [0, 0, 0], cubes: [{ from: [-0.3, -5, -1.2], size: [0.4, 10, 2.4] }] },
    { name: 'leftPages', pivot: [0, 0, 0], cubes: [{ from: [0, -4, -0.99], size: [5, 8, 1] }] },
    { name: 'rightPages', pivot: [0, 0, 0], cubes: [{ from: [0, -4, -0.01], size: [5, 8, 1] }] },
    { name: 'flip1', pivot: [0, 0, 0], cubes: [{ from: [0, -4, -0.02], size: [5, 8, 0.04] }] },
    { name: 'flip2', pivot: [0, 0, 0], cubes: [{ from: [0, -4, -0.02], size: [5, 8, 0.04] }] },
  ],
  paint(part, _cube, face, u, v, w, h, p) {
    if (part.endsWith('Lid') || part === 'spine') {
      const rim = u === 0 || v === 0 || u === w - 1 || v === h - 1, corner = (u <= 1 || u >= w - 2) && (v <= 1 || v >= h - 2);
      if (part !== 'spine' && (face === 'front' || face === 'back')) {
        if (corner && rim) return [222, 178, 74];
        // A gem set in gold, on the outside of the covers.
        const d = Math.abs(u - w / 2 + 0.5) + Math.abs(v - h / 2 + 0.5);
        if (d < 1.1) return [92, 224, 214];
        if (d < 2.1) return [214, 168, 66];
      }
      return grain(rim ? [94, 46, 22] : [140, 72, 34], p, 0.14, 71);
    }
    // Paper: lines of writing on the open sides, the edges of many leaves elsewhere.
    if (face === 'front' || face === 'back') {
      const c: RGB = [240, 230, 204];
      const line = v > 0 && v < h - 1 && v % 2 === 1 && u > 0 && u < w - (v % 3 === 0 ? 2 : 1);
      return grain(line ? [152, 136, 118] : c, p, 0.05, 72);
    }
    return (u + v) % 2 ? [222, 210, 180] : [240, 230, 206];
  },
};

/** vanilla BookModel.setupAnim: `open` 0 to 1, the leaves turned `a` and `b` (0 to 1) of the way over. */
export function poseBook(pose: Pose, time: number, a: number, b: number, open: number): void {
  const f = (Math.sin(time * 0.02) * 0.1 + 1.25) * open, out = Math.sin(f);
  pose.reset();
  pose.get('leftLid').ry = Math.PI + f;
  pose.get('rightLid').ry = -f;
  pose.get('leftPages').ry = f;
  pose.get('rightPages').ry = -f;
  pose.get('flip1').ry = f - f * 2 * a;
  pose.get('flip2').ry = f - f * 2 * b;
  for (const n of ['leftPages', 'rightPages', 'flip1', 'flip2']) pose.get(n).ox = out;
}

/** Leaves turning by themselves (vanilla EnchantingTableBlockEntity.bookAnimationTick and EnchantmentScreen.tickBook). */
export class PageTurner {
  open = 0; openO = 0;
  private flip = 0; private flipO = 0; private flipTo = 0; private flipV = 0;

  /** Turn to some other page. */
  turn(): void {
    const at = this.flipTo;
    do this.flipTo += Math.floor(Math.random() * 4) - Math.floor(Math.random() * 4); while (this.flipTo === at);
  }
  tick(opening: boolean, step: number): void {
    this.openO = this.open; this.flipO = this.flip;
    this.open = Math.max(0, Math.min(1, this.open + (opening ? step : -step)));
    this.flipV += (Math.max(-0.2, Math.min(0.2, (this.flipTo - this.flip) * 0.4)) - this.flipV) * 0.9;
    this.flip += this.flipV;
  }
  pose(pose: Pose, time: number, a: number): number {
    const at = this.flipO + (this.flip - this.flipO) * a, open = this.openO + (this.open - this.openO) * a;
    const leaf = (shift: number) => { const x = at + shift; return Math.max(0, Math.min(1, (x - Math.floor(x)) * 1.6 - 0.3)); };
    poseBook(pose, time, leaf(0.25), leaf(0.75), open);
    return open;
  }
}

/** What has a book over it or on it: an enchanting table, a lectern that was given one. */
const SHOWS = new Uint8Array(BLOCK_COUNT);
SHOWS[ENCHANTING_TABLE] = 1;
for (let id = 0; id < BLOCK_COUNT; id++) { const st = ST_STATE[id]; if (st?.kind === 'lectern' && st.book) SHOWS[id] = 2; }
const SHOWN = [...SHOWS.keys()].filter((id) => SHOWS[id]);
/** How far about it is turned on a lectern that faces this way (vanilla LecternRenderer: minus the turn of the side to its right). */
const LAID = { south: -Math.PI / 2, west: -Math.PI, north: -Math.PI * 1.5, east: 0 } as const;

interface Book {
  /** It lies open on a lectern, turned like this; missing: it hovers. */
  laid?: number;
  x: number; y: number; z: number;
  pages: PageTurner;
  rot: number; rotO: number; rotTo: number;
  time: number;
  light: [number, number];
  mesh: THREE.Mesh | null;
  bones: Float32Array;
}

const TURN = Math.PI * 2;
const wrap = (r: number): number => r - TURN * Math.floor((r + Math.PI) / TURN);

/** The books that hover over enchanting tables (vanilla EnchantTableRenderer): they open and turn to whoever comes near. And those that lie on lecterns (vanilla LecternRenderer). */
export class EnchantBooks {
  readonly group = new THREE.Group();
  private books = new Map<string, Book>();
  private model: BuiltModel | null = null;
  private pose: Pose | null = null;

  constructor(world: World, private uniforms: ChunkUniforms, private light: LightProbe) { this.setWorld(world); }

  private deaf: (() => void)[] = [];
  /** Look for them in this world from now on. */
  setWorld(world: World): void {
    for (const f of this.deaf) f();
    for (const [k, b] of this.books) this.drop(k, b);
    const scan = (c: Chunk) => c.sections.forEach((s, si) => {
      if (!s || !SHOWN.some((id) => s.includes(id))) return;
      for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { const id = c.get(x, sectionBottom(si) + y, z); if (SHOWS[id]) this.add(c.cx * 16 + x, sectionBottom(si) + y, c.cz * 16 + z, id); }
    });
    this.deaf = [world.onChunkAdded(scan), world.onChunkRemoved((c) => { for (const [k, b] of this.books) if (b.x >> 4 === c.cx && b.z >> 4 === c.cz) this.drop(k, b); }),
    world.onBlockChanged(({ x, y, z, prev, id }) => {
      if (SHOWS[id] && SHOWS[prev] === SHOWS[id] && stOf(id, 'lectern')?.facing === stOf(prev, 'lectern')?.facing) return;
      if (SHOWS[prev]) { const k = `${x},${y},${z}`, b = this.books.get(k); if (b) this.drop(k, b); }
      if (SHOWS[id]) this.add(x, y, z, id);
    })];
    for (const c of world.allChunks()) scan(c);
  }

  get count(): number { return this.books.size; }

  private add(x: number, y: number, z: number, id: number): void {
    const k = `${x},${y},${z}`, desk = stOf(id, 'lectern');
    if (!this.books.has(k)) this.books.set(k, { ...(desk ? { laid: LAID[desk.facing] } : {}), x, y, z, pages: new PageTurner(), rot: 0, rotO: 0, rotTo: 0, time: (x * 31 + z * 17) % 200, light: [1, 0], mesh: null, bones: new Float32Array(MAX_BONES * 16) });
  }

  private drop(k: string, b: Book): void {
    if (b.mesh) { this.group.remove(b.mesh); (b.mesh.material as THREE.Material).dispose(); }
    this.books.delete(k);
  }

  /** Once a tick; `near` is whoever stands within three blocks of a point, if anyone does. */
  tick(near: (x: number, y: number, z: number) => { x: number; z: number } | null, px: number, pz: number): void {
    for (const b of this.books.values()) {
      if (Math.abs(b.x - px) > SIGHT || Math.abs(b.z - pz) > SIGHT) continue;
      b.time++;
      if (b.laid !== undefined) { if (b.time % 10 === 0) b.light = this.light(b.x + 0.5, b.y + 1, b.z + 0.5); continue; }
      b.rotO = b.rot;
      const who = near(b.x + 0.5, b.y + 0.5, b.z + 0.5);
      if (who) {
        b.rotTo = Math.atan2(who.z - (b.z + 0.5), who.x - (b.x + 0.5));
        if (b.pages.open < 0.5 || Math.random() < 1 / 40) b.pages.turn();
      } else b.rotTo += 0.02;
      b.pages.tick(!!who, 0.1);
      b.rotTo = wrap(b.rotTo);
      b.rot = wrap(b.rot);
      b.rot += wrap(b.rotTo - b.rot) * 0.4;
      if (b.time % 10 === 0) b.light = this.light(b.x + 0.5, b.y + 1, b.z + 0.5);
    }
  }

  update(a: number, cx: number, cy: number, cz: number): void {
    for (const b of this.books.values()) {
      const seen = (b.x - cx) ** 2 + (b.y - cy) ** 2 + (b.z - cz) ** 2 < SIGHT * SIGHT;
      if (!seen) { if (b.mesh) b.mesh.visible = false; continue; }
      const mesh = b.mesh ??= this.mesh(b);
      mesh.visible = true;
      const m = mesh.matrix;
      if (b.laid !== undefined) {
        poseBook(this.pose!, 0, 0.1, 0.9, 1.2);
        m.makeRotationFromEuler(_e.set(0, b.laid, 67.5 * Math.PI / 180, 'YXZ'));
        // (An eighth of a block down along the slope.)
        m.setPosition(b.x + 0.5 - 0.125 * m.elements[4], b.y + 1.0625 - 0.125 * m.elements[5], b.z + 0.5 - 0.125 * m.elements[6]);
      } else {
        b.pages.pose(this.pose!, b.time + a, a);
        m.makeRotationFromEuler(_e.set(0, -(b.rotO + wrap(b.rot - b.rotO) * a), 80 * Math.PI / 180, 'YXZ'));
        m.setPosition(b.x + 0.5, b.y + 0.85 + Math.sin((b.time + a) * 0.1) * 0.01, b.z + 0.5);
      }
      poseMatrices(this.pose!, b.bones);
      mesh.matrixWorldNeedsUpdate = true;
      ((mesh.material as THREE.ShaderMaterial).uniforms.uLight.value as THREE.Vector2).set(b.light[0], b.light[1]);
    }
  }

  private mesh(b: Book): THREE.Mesh {
    this.model ??= buildModel(BOOK_MODEL);
    this.pose ??= new Pose(this.model);
    b.light = this.light(b.x + 0.5, b.y + 1, b.z + 0.5);
    const u = this.uniforms;
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uSkin: { value: this.model.texture }, uFogColor: u.uFogColor, uFogNear: u.uFogNear, uFogFar: u.uFogFar, uDaylight: u.uDaylight, uGamma: u.uGamma,
        uLight: { value: new THREE.Vector2(1, 0) }, uTint: { value: new THREE.Color(1, 1, 1) }, uHurt: { value: 0 }, uShade: { value: 1 }, uHideWool: { value: 0 }, uHideHeld: { value: 0 }, uBones: { value: b.bones },
      },
      vertexShader: MOB_VERT, fragmentShader: MOB_FRAG, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.model.geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  dispose(): void {
    for (const [k, b] of this.books) this.drop(k, b);
    this.model?.geometry.dispose();
    this.model?.texture.dispose();
  }
}
const _e = new THREE.Euler();
