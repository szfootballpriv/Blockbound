import * as THREE from 'three';
import type { EntityState } from '../../game/protocol';
import type { ChunkUniforms } from '../materials';
import type { LightProbe } from '../ItemEntities';
import { buildModel, type BuiltModel, type ModelDef, type RGB } from './model';
import { MAX_BONES, MOB_FRAG, MOB_VERT } from './MobRenderer';
import { grain, shade } from './animals';
import { createItemMaterial, iconModel, lightPerObject } from '../itemModels';
import { getItem } from '../../inventory/items';

const DEG = Math.PI / 180;

/**
 * The arrow: a thin shaft with a knapped flint head and crossed feather
 * fletching, 0.9 blocks long like vanilla's (16 texels at 1/18 block).
 * Modelled pointing along -Z.
 */
export const ARROW_MODEL: ModelDef = {
  parts: [{
    name: 'arrow', pivot: [0, 0, 0], cubes: [
      { from: [-0.375, -0.375, -6.5], size: [0.75, 0.75, 14] },
      { from: [-0.25, -1.25, -8.5], size: [0.5, 2.5, 2] },
      { from: [-0.25, -0.6, -9.6], size: [0.5, 1.2, 1.1] },
      { from: [0, -1.75, 3.5], size: [0, 3.5, 4] },
      { from: [-1.75, 0, 3.5], size: [3.5, 0, 4] },
    ],
  }],
  paint(_part, cube, face, u, v, w, h, p) {
    if (cube === 0) {
      // Pale wood, a dark binding behind the head and a nock at the back.
      let c: RGB = [176, 136, 86];
      if (p[2] < -5.5) c = [70, 52, 40];
      if (p[2] > 6.5) c = [120, 92, 60];
      return grain(shade(c, face, u, v, w, h, 0.2), p, 0.12, 51);
    }
    if (cube === 1 || cube === 2) {
      // Knapped flint: dark grey with lighter flake edges.
      const edge = Math.abs(p[1]) > (cube === 1 ? 0.9 : 0.4);
      return grain(edge ? [128, 128, 134] : [62, 62, 70], p, 0.2, 52);
    }
    // Fletching: a swept feather, trimmed to a slope at the front, white with a grey quill line.
    const span = cube === 3 ? Math.abs(p[1]) : Math.abs(p[0]);
    const back = p[2] - 3.5;
    if (span > 0.25 + back * 0.45) return null;
    if (span < 0.3) return [150, 150, 156];
    return grain([238, 236, 230], p, 0.08, 53);
  },
};

/** A spectral arrow: the same one, with a head and feathers of glowing gold. */
export const SPECTRAL_MODEL: ModelDef = { ...ARROW_MODEL, paint(part, cube, face, u, v, w, h, p) {
  const c = ARROW_MODEL.paint(part, cube, face, u, v, w, h, p);
  if (!c || cube === 0) return c;
  const k = (c[0] + c[1] + c[2]) / 3 / (cube === 1 || cube === 2 ? 128 : 236);
  return [Math.min(255, 120 + 150 * k), Math.min(255, 84 + 140 * k), 20 + 60 * k];
} };

/** From the trident as it is held, upright, to one that flies along -Z. */
const UPRIGHT = new THREE.Matrix4().makeRotationX(-Math.PI / 2).multiply(new THREE.Matrix4().makeTranslation(0.5, 0.5, 0.5));

interface ArrowReplica {
  id: number;
  px: number; py: number; pz: number;
  x: number; y: number; z: number;
  pyaw: number; yaw: number;
  ppitch: number; pitch: number;
  inGround: boolean;
  /** Wobble after sticking (vanilla shakeTime, 7 ticks). */
  shake: number;
  age: number;
  /** Tipped arrows: their effect's swirl colour. */
  colour: number | null;
  spectral: boolean;
  light: [number, number];
  mesh: THREE.Mesh;
  /** Null for a trident, which is drawn as the item it is. */
  material: THREE.ShaderMaterial | null;
  /** A trident on its way back flies tail first; enchanted, it shines. */
  back: boolean; shines: boolean;
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/**
 * Client replicas of flying and stuck arrows: positions interpolated
 * between ticks, turned to face along their flight while airborne, and a
 * short quiver when they stick (vanilla ArrowRenderer).
 */
export class ArrowRenderer {
  readonly group = new THREE.Group();
  private arrows = new Map<number, ArrowReplica>();
  private itemMaterial: THREE.ShaderMaterial | null = null;
  private made: { model: BuiltModel; base: THREE.ShaderMaterial }[] = [];

  /** A spectral arrow's sparkle. */
  onSpark: ((x: number, y: number, z: number) => void) | null = null;
  /** A tipped arrow's swirl particle. */
  onEffect: ((x: number, y: number, z: number, colour: number) => void) | null = null;

  constructor(private uniforms: ChunkUniforms, private light: LightProbe) {}

  get count(): number {
    return this.arrows.size;
  }

  has(id: number): boolean {
    return this.arrows.has(id);
  }

  private assets(spectral: boolean): { model: BuiltModel; base: THREE.ShaderMaterial } {
    const i = spectral ? 1 : 0;
    if (!this.made[i]) {
      const model = buildModel(spectral ? SPECTRAL_MODEL : ARROW_MODEL);
      const bones = new Float32Array(MAX_BONES * 16);
      new THREE.Matrix4().toArray(bones, 0);
      const base = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: {
          uSkin: { value: model.texture },
          uFogColor: this.uniforms.uFogColor, uFogNear: this.uniforms.uFogNear, uFogFar: this.uniforms.uFogFar,
          uDaylight: this.uniforms.uDaylight, uGamma: this.uniforms.uGamma,
          uLight: { value: new THREE.Vector2(1, 0) }, uTint: { value: new THREE.Color(1, 1, 1) }, uHurt: { value: 0 }, uShade: { value: 1 },
          uHideWool: { value: 0 }, uHideHeld: { value: 0 }, uBones: { value: bones },
        },
        vertexShader: MOB_VERT, fragmentShader: MOB_FRAG, side: THREE.DoubleSide,
      });
      this.made[i] = { model, base };
    }
    return this.made[i];
  }

  add(s: EntityState): void {
    const old = this.arrows.get(s.id);
    if (old) {
      // Re-sent when it sticks or drops out of a block.
      if (s.inGround && !old.inGround) old.shake = 7;
      old.inGround = !!s.inGround;
      old.x = s.x; old.y = s.y; old.z = s.z;
      if (s.yaw !== undefined) old.yaw = s.yaw;
      if (s.pitch !== undefined) old.pitch = s.pitch;
      old.back = !!s.back;
      return;
    }
    let material: THREE.ShaderMaterial | null = null, mesh: THREE.Mesh;
    if (getItem(s.stack?.item)?.use === 'hurl') mesh = new THREE.Mesh(iconModel('trident_held').geometry, this.itemMaterial ??= createItemMaterial(this.uniforms));
    else {
      const { model, base } = this.assets(s.stack?.item === 'blockbound:spectral_arrow');
      material = base.clone();
      for (const k of ['uSkin', 'uFogColor', 'uFogNear', 'uFogFar', 'uDaylight', 'uGamma', 'uBones'] as const) material.uniforms[k] = base.uniforms[k];
      material.uniforms.uLight = { value: new THREE.Vector2(1, 0) };
      mesh = new THREE.Mesh(model.geometry, material);
    }
    mesh.matrixAutoUpdate = false;
    const yaw = s.yaw ?? 0, pitch = s.pitch ?? 0;
    const r: ArrowReplica = {
      id: s.id, px: s.x, py: s.y, pz: s.z, x: s.x, y: s.y, z: s.z, pyaw: yaw, yaw, ppitch: pitch, pitch,
      inGround: !!s.inGround, shake: 0, age: 0, colour: s.colour ?? null, spectral: s.stack?.item === 'blockbound:spectral_arrow', light: this.light(s.x, s.y, s.z), mesh, material, back: !!s.back, shines: !!s.stack?.ench,
    };
    if (!material) lightPerObject(mesh, () => r.light, () => r.shines);
    this.arrows.set(s.id, r);
    this.group.add(mesh);
  }

  /** Server move batch [id, x, y, z, ...]: ids that are not arrows are ignored. */
  moves(data: number[]): void {
    for (let i = 0; i + 3 < data.length; i += 4) {
      const r = this.arrows.get(data[i]);
      if (!r) continue;
      const dx = data[i + 1] - r.x, dy = data[i + 2] - r.y, dz = data[i + 3] - r.z;
      r.x = data[i + 1]; r.y = data[i + 2]; r.z = data[i + 3];
      if (!r.inGround && dx * dx + dy * dy + dz * dz > 1e-6) {
        const way = r.back ? -1 : 1;
        r.yaw = Math.atan2(-dx * way, -dz * way);
        r.pitch = Math.atan2(dy * way, Math.hypot(dx, dz));
      }
    }
  }

  remove(ids: number[]): void {
    for (const id of ids) {
      const r = this.arrows.get(id);
      if (!r) continue;
      this.group.remove(r.mesh);
      r.material?.dispose();
      this.arrows.delete(id);
    }
  }

  positionOf(id: number): { x: number; y: number; z: number } | null {
    const r = this.arrows.get(id);
    return r ? { x: r.x, y: r.y, z: r.z } : null;
  }

  tick(): void {
    for (const r of this.arrows.values()) {
      r.px = r.x; r.py = r.y; r.pz = r.z;
      r.pyaw = r.yaw; r.ppitch = r.pitch;
      if (r.shake > 0) r.shake--;
      if (++r.age % 4 === 0) r.light = this.light(r.x, r.y, r.z);
      // vanilla SpectralArrow.tick: sparkles behind it while it flies.
      if (r.spectral && !r.inGround) this.onSpark?.(r.x, r.y, r.z);
      // vanilla Arrow.tick: two swirls a tick in flight, one every 5 ticks once stuck (0.5 x 0.5 box).
      if (r.colour !== null && this.onEffect) {
        const n = r.inGround ? (r.age % 5 === 0 ? 1 : 0) : 2;
        for (let k = 0; k < n; k++) this.onEffect(r.x + (Math.random() - 0.5) * 0.5, r.y + Math.random() * 0.5, r.z + (Math.random() - 0.5) * 0.5, r.colour);
      }
    }
  }

  update(a: number): void {
    for (const r of this.arrows.values()) {
      const x = r.px + (r.x - r.px) * a, y = r.py + (r.y - r.py) * a, z = r.pz + (r.z - r.pz) * a;
      const yaw = lerpAngle(r.pyaw, r.yaw, a);
      let pitch = r.ppitch + (r.pitch - r.ppitch) * a;
      const f = r.shake - a;
      if (f > 0) pitch += -Math.sin(f * 3) * f * DEG;
      const m = r.mesh.matrix;
      m.makeRotationFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
      m.setPosition(x, y, z);
      if (!r.material) m.multiply(UPRIGHT);
      r.mesh.matrixWorldNeedsUpdate = true;
      if (r.material) (r.material.uniforms.uLight.value as THREE.Vector2).set(r.light[0], r.light[1]);
    }
  }

  clear(): void {
    this.remove([...this.arrows.keys()]);
  }

  dispose(): void {
    this.clear();
    this.itemMaterial?.dispose();
    for (const { model, base } of this.made) { model?.geometry.dispose(); model?.texture.dispose(); base?.dispose(); }
  }
}
