import * as THREE from 'three';
import type { EntityState } from '../game/protocol';
import type { ItemStack } from '../inventory/Inventory';
import { createItemMaterial, itemModel, lightPerObject } from './itemModels';
import type { ChunkUniforms } from './materials';

/** Light at a block position as (sky, block) in 0..1. */
export type LightProbe = (x: number, y: number, z: number) => [number, number];

interface Replica {
  id: number;
  stack: ItemStack;
  bob: number;
  /** Server positions at the previous and the latest tick (rendered interpolated). */
  px: number; py: number; pz: number;
  x: number; y: number; z: number;
  /** Ticks since the client learned about it (drives bob and spin). */
  age: number;
  group: THREE.Group;
  /** Pickup animation: ticks into the flight and who collects it. */
  pickup: { t: number; sx: number; sy: number; sz: number; target: () => { x: number; y: number; z: number } | null } | null;
  light: [number, number];
}

/** How many copies of the model a stack shows (vanilla ItemEntityRenderer). */
export function renderedCount(count: number): number {
  return count > 48 ? 5 : count > 32 ? 4 : count > 16 ? 3 : count > 1 ? 2 : 1;
}

const PICKUP_TICKS = 3;

/**
 * Client replica of dropped items: positions from the server, interpolated
 * between ticks, drawn as spinning, bobbing 3D models lit by the world light
 * where they lie. Picked-up items fly into the collecting player.
 */
export class ItemEntities {
  readonly group = new THREE.Group();
  private items = new Map<number, Replica>();
  private material: THREE.ShaderMaterial;

  constructor(uniforms: ChunkUniforms, private light: LightProbe) {
    this.material = createItemMaterial(uniforms);
  }

  get count(): number {
    return this.items.size;
  }

  add(s: EntityState): void {
    const old = this.items.get(s.id);
    if (old) {
      // Known entity: the stack changed (merge, partial pickup).
      if (old.stack.item !== s.stack.item || renderedCount(old.stack.count) !== renderedCount(s.stack.count)) {
        old.stack = s.stack;
        this.buildModel(old);
      } else old.stack = s.stack;
      return;
    }
    const r: Replica = {
      id: s.id, stack: s.stack, bob: s.bob, px: s.x, py: s.y, pz: s.z, x: s.x, y: s.y, z: s.z, age: 0,
      group: new THREE.Group(), pickup: null, light: [1, 0],
    };
    r.light = this.light(s.x, s.y + 0.125, s.z);
    this.buildModel(r);
    this.items.set(s.id, r);
    this.group.add(r.group);
  }

  private buildModel(r: Replica): void {
    for (const c of [...r.group.children]) r.group.remove(c);
    const model = itemModel(r.stack.item);
    const copies = renderedCount(r.stack.count);
    // Deterministic per-entity scatter of the extra copies (vanilla seeds by item id).
    let seed = (r.id * 2654435761) >>> 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < copies; i++) {
      const m = new THREE.Mesh(model.geometry, this.material);
      lightPerObject(m, () => r.light);
      if (model.cube) {
        m.scale.setScalar(0.25);
        if (i > 0) m.position.set((rnd() * 2 - 1) * 0.15 * 0.5, (rnd() * 2 - 1) * 0.15 * 0.5, (rnd() * 2 - 1) * 0.15 * 0.5);
      } else {
        m.scale.setScalar(0.5);
        if (i > 0) m.position.set((rnd() * 2 - 1) * 0.15 * 0.5, (rnd() * 2 - 1) * 0.15 * 0.5, -i * 0.09375 * 0.5);
      }
      m.matrixAutoUpdate = true;
      r.group.add(m);
    }
    r.group.userData.cube = model.cube;
  }

  /** Apply a server move batch: [id, x, y, z, ...]. */
  moves(data: number[]): void {
    for (let i = 0; i + 3 < data.length; i += 4) {
      const r = this.items.get(data[i]);
      if (!r || r.pickup) continue;
      r.x = data[i + 1]; r.y = data[i + 2]; r.z = data[i + 3];
    }
  }

  remove(ids: number[]): void {
    for (const id of ids) {
      const r = this.items.get(id);
      if (!r || r.pickup) continue; // a pickup flight removes itself when done
      this.drop(r);
    }
  }

  /** Start the pickup flight towards whoever collected it. */
  pickup(id: number, target: () => { x: number; y: number; z: number } | null): void {
    const r = this.items.get(id);
    if (!r || r.pickup) return;
    r.pickup = { t: 0, sx: r.x, sy: r.y, sz: r.z, target };
  }

  private drop(r: Replica): void {
    this.group.remove(r.group);
    this.items.delete(r.id);
  }

  /** Once per client tick: advance ages and the previous positions. */
  tick(): void {
    for (const r of this.items.values()) {
      r.age++;
      r.px = r.x; r.py = r.y; r.pz = r.z;
      if (r.pickup && ++r.pickup.t > PICKUP_TICKS) this.drop(r);
    }
  }

  /** Per frame: interpolated transforms, bob and spin. `a` is the tick fraction. */
  update(a: number): void {
    for (const r of this.items.values()) {
      const g = r.group;
      let x = r.px + (r.x - r.px) * a, y = r.py + (r.y - r.py) * a, z = r.pz + (r.z - r.pz) * a;
      if (r.pickup) {
        // vanilla ItemPickupParticle: ease towards the collector over 3 ticks.
        const tgt = r.pickup.target();
        const t = Math.min(1, (r.pickup.t + a) / PICKUP_TICKS);
        const k = t * t;
        if (tgt) {
          x = r.pickup.sx + (tgt.x - r.pickup.sx) * k;
          y = r.pickup.sy + (tgt.y + 0.5 - r.pickup.sy) * k;
          z = r.pickup.sz + (tgt.z - r.pickup.sz) * k;
        }
      }
      const time = r.age + a;
      const bob = Math.sin(time / 10 + r.bob) * 0.1 + 0.1;
      const cube = g.userData.cube as boolean;
      g.position.set(x, y + bob + (cube ? 0.125 : 0.25), z);
      g.rotation.y = time / 20 + r.bob;
      // Light is sampled a few times a second (it changes slowly).
      if ((r.age + r.id) % 5 === 0 || r.pickup) r.light = this.light(x, y + 0.2, z);
    }
  }

  clear(): void {
    for (const r of [...this.items.values()]) this.drop(r);
  }

  dispose(): void {
    this.clear();
    this.material.dispose();
  }
}
