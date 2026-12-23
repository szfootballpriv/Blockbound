import * as THREE from 'three';
import type { EntityState } from '../game/protocol';
import { createItemMaterial, iconModel, lightPerObject } from './itemModels';
import type { ChunkUniforms } from './materials';

/**
 * Fishing bobbers and the lines they hang from (vanilla
 * FishingHookRenderer): a picture that always faces the eye, and a line in
 * sixteen lengths that sags a little on its way to the rod.
 */
interface Bob { id: number; owner: string; off: boolean; px: number; py: number; pz: number; x: number; y: number; z: number; tx: number; ty: number; tz: number; light: [number, number]; mesh: THREE.Mesh }
type Tip = { x: number; y: number; z: number } | null;
const LENGTHS = 16;

export class Bobbers {
  readonly group = new THREE.Group();
  private bobs = new Map<number, Bob>();
  private material: THREE.ShaderMaterial;
  private line: THREE.Mesh;
  private pos = new THREE.BufferAttribute(new Float32Array(64 * (LENGTHS + 1) * 6), 3);
  private ageTicks = 0;

  constructor(uniforms: ChunkUniforms, private light: (x: number, y: number, z: number) => [number, number]) {
    this.material = createItemMaterial(uniforms);
    const geo = new THREE.BufferGeometry(), idx: number[] = [];
    for (let l = 0; l < 64; l++) for (let i = 0; i < LENGTHS; i++) { const n = (l * (LENGTHS + 1) + i) * 2; idx.push(n, n + 1, n + 3, n, n + 3, n + 2); }
    this.pos.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setIndex(idx);
    this.line = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x0c0c0e, side: THREE.DoubleSide }));
    this.line.frustumCulled = false;
    this.group.add(this.line);
  }

  add(s: EntityState): void {
    this.drop(s.id);
    const mesh = new THREE.Mesh(iconModel('fishing_bobber').geometry, this.material), b: Bob = { id: s.id, owner: s.owner ?? '', off: !!s.off, px: s.x, py: s.y, pz: s.z, x: s.x, y: s.y, z: s.z, tx: s.x, ty: s.y, tz: s.z, light: [1, 0], mesh };
    mesh.scale.setScalar(0.5);
    lightPerObject(mesh, () => b.light, () => false);
    this.bobs.set(s.id, b);
    this.group.add(mesh);
  }
  moves(d: number[]): void { for (let i = 0; i < d.length; i += 4) { const b = this.bobs.get(d[i]); if (b) { b.tx = d[i + 1]; b.ty = d[i + 2]; b.tz = d[i + 3]; } } }
  remove(ids: number[]): void { for (const id of ids) this.drop(id); }
  private drop(id: number): void { const b = this.bobs.get(id); if (b) { this.group.remove(b.mesh); this.bobs.delete(id); } }
  clear(): void { this.remove([...this.bobs.keys()]); }
  /** The hand whose rod a player has out, or null. */
  handOf(player: string): 'main' | 'off' | null { for (const b of this.bobs.values()) if (b.owner === player) return b.off ? 'off' : 'main'; return null; }
  get count(): number { return this.bobs.size; }

  tick(): void {
    this.ageTicks++;
    for (const b of this.bobs.values()) {
      b.px = b.x; b.py = b.y; b.pz = b.z;
      b.x += (b.tx - b.x) * 0.6; b.y += (b.ty - b.y) * 0.6; b.z += (b.tz - b.z) * 0.6;
      if (this.ageTicks % 4 === 0) b.light = this.light(b.x, b.y + 0.3, b.z);
    }
  }

  update(a: number, cam: THREE.Camera, tip: (owner: string, off: boolean) => Tip): void {
    const p = this.pos.array as Float32Array, eye = cam.position, dir = new THREE.Vector3(), to = new THREE.Vector3(), side = new THREE.Vector3();
    let n = 0;
    for (const b of this.bobs.values()) {
      const x = b.px + (b.x - b.px) * a, y = b.py + (b.y - b.py) * a, z = b.pz + (b.z - b.pz) * a;
      b.mesh.position.set(x, y + 0.12, z);
      b.mesh.quaternion.copy(cam.quaternion);
      const t = n < 64 ? tip(b.owner, b.off) : null;
      if (!t) continue;
      const dx = t.x - x, dy = t.y - y - 0.25, dz = t.z - z;
      for (let i = 0; i <= LENGTHS; i++) {
        const f = i / LENGTHS, lx = x + dx * f, ly = y + dy * (f * f + f) * 0.5 + 0.25, lz = z + dz * f, o = (n * (LENGTHS + 1) + i) * 6;
        // As wide as it takes to be seen at any distance, about a pixel and a half.
        side.crossVectors(dir.set(dx, dy * (f + 0.5), dz), to.set(eye.x - lx, eye.y - ly, eye.z - lz)).setLength(Math.max(0.0012, to.length() * 0.0011));
        p[o] = lx - side.x; p[o + 1] = ly - side.y; p[o + 2] = lz - side.z;
        p[o + 3] = lx + side.x; p[o + 4] = ly + side.y; p[o + 5] = lz + side.z;
      }
      n++;
    }
    this.pos.needsUpdate = n > 0;
    this.line.visible = n > 0;
    this.line.geometry.setDrawRange(0, n * LENGTHS * 6);
  }

  dispose(): void { this.clear(); this.material.dispose(); this.line.geometry.dispose(); (this.line.material as THREE.Material).dispose(); }
}
