import * as THREE from 'three';
import { EYE_SIZE, ROCKET_SHOT, ROCKET_WORN, WIND_SIZE, isRocket } from '../server/thrown';
import type { EntityState } from '../game/protocol';
import type { ItemStack } from '../inventory/Inventory';
import { glints } from '../ui/itemText';
import { createItemMaterial, itemModel, type ItemModel } from './itemModels';
import type { ChunkUniforms } from './materials';

/** Light at a block position as (sky, block) in 0..1. */
export type LightProbe = (x: number, y: number, z: number) => [number, number];

interface Replica {
  id: number;
  stack: ItemStack;
  bob: number;
  /** A falling sand or gravel block: full size, upright, no bob or spin. */
  falling: boolean;
  /** A thrown egg: a flat sprite always facing the camera (vanilla ThrownItemRenderer). */
  thrown: boolean;
  /** TNT that is lit: ticks it had left when the client learned about it; -1 for anything else. */
  fuse: number;
  /** Server positions at the previous and the latest tick (rendered interpolated). */
  px: number; py: number; pz: number;
  x: number; y: number; z: number;
  /** Ticks since the client learned about it (drives bob and spin). */
  age: number;
  model: ItemModel;
  /** Offsets of the extra copies of a stack (model space, before scaling). */
  copies: number[];
  /** Pickup animation: ticks into the flight and who collects it. */
  pickup: { t: number; sx: number; sy: number; sz: number; target: () => { x: number; y: number; z: number } | null } | null;
  light: [number, number];
  /** Enchanted: drawn with a shimmer (the instance's sky light goes up by two to say so). */
  shines: boolean;
}

/** How many copies of the model a stack shows (vanilla ItemEntityRenderer). */
export function renderedCount(count: number): number {
  return count > 48 ? 5 : count > 32 ? 4 : count > 16 ? 3 : count > 1 ? 2 : 1;
}

const PICKUP_TICKS = 3;

/** One InstancedMesh per item type: every copy of that item is one instance. */
interface Pool {
  mesh: THREE.InstancedMesh;
  light: THREE.InstancedBufferAttribute;
  capacity: number;
  used: number;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpO = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1), tmpQ2 = new THREE.Quaternion();

/**
 * Client replica of dropped items: positions from the server, interpolated
 * between ticks, drawn as spinning, bobbing 3D models lit by the world light
 * where they lie. Picked-up items fly into the collecting player. Falling
 * sand and gravel share this path, drawn as full-size upright blocks.
 *
 * Rendering is instanced: all visible copies of one item type are one draw
 * call, with the light at each item as a per-instance attribute.
 */
export class ItemEntities {
  readonly group = new THREE.Group();
  private items = new Map<number, Replica>();
  private pools = new Map<string, Pool>();
  private material: THREE.ShaderMaterial;
  private flatMaterial: THREE.ShaderMaterial;

  constructor(uniforms: ChunkUniforms, private light: LightProbe) {
    this.material = createItemMaterial(uniforms, true, true);
    this.flatMaterial = createItemMaterial(uniforms, true, true, true);
  }

  /** Thrown items draw from their own pool (flat-lit sprites), keyed apart from dropped ones. */
  /** Where each of them lies. */
  *places(): Generator<{ x: number; y: number; z: number }> { for (const r of this.items.values()) yield r; }
  private static key(r: Replica): string {
    return r.thrown ? 'thrown|' + r.stack.item : r.stack.item;
  }

  /** Draw calls the dropped items currently need (one per item type in use). */
  get drawCalls(): number {
    let n = 0;
    for (const p of this.pools.values()) if (p.used > 0) n++;
    return n;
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
      old.shines = glints(s.stack);
      return;
    }
    const r: Replica = {
      id: s.id, stack: s.stack, bob: s.bob, falling: s.kind === 'fallingBlock', thrown: s.kind === 'thrown', fuse: s.fuse ?? -1, px: s.x, py: s.y, pz: s.z, x: s.x, y: s.y, z: s.z, age: 0,
      model: itemModel(s.stack.item), copies: [], pickup: null, light: [1, 0], shines: glints(s.stack),
    };
    r.light = this.light(s.x, s.y + 0.125, s.z);
    this.buildModel(r);
    this.items.set(s.id, r);
  }

  private buildModel(r: Replica): void {
    r.model = itemModel(r.stack.item);
    const n = renderedCount(r.stack.count);
    // Deterministic per-entity scatter of the extra copies (vanilla seeds by item id).
    let seed = (r.id * 2654435761) >>> 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    r.copies = [0, 0, 0];
    for (let i = 1; i < n && !r.falling && !r.thrown; i++) {
      if (r.model.cube) r.copies.push((rnd() * 2 - 1) * 0.15 * 0.5, (rnd() * 2 - 1) * 0.15 * 0.5, (rnd() * 2 - 1) * 0.15 * 0.5);
      else r.copies.push((rnd() * 2 - 1) * 0.15 * 0.5, (rnd() * 2 - 1) * 0.15 * 0.5, -i * 0.09375 * 0.5);
    }
  }

  private pool(item: string, model: ItemModel, need: number, flat = false): Pool {
    let p = this.pools.get(item);
    if (p && p.capacity >= need) return p;
    const capacity = Math.max(16, p ? p.capacity * 2 : 16, need);
    if (p) this.disposePool(p);
    const shape = model.ground ?? model.geometry;
    const mesh = new THREE.InstancedMesh(shape, flat ? this.flatMaterial : this.material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const light = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    light.setUsage(THREE.DynamicDrawUsage);
    // The geometry is shared with other users, so the per-instance light goes on a clone of its attribute set.
    const g = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(shape.attributes)) g.setAttribute(name, attr);
    g.setIndex(shape.index);
    g.setAttribute('iLight', light);
    mesh.geometry = g;
    mesh.frustumCulled = false; // instances span the whole view; per-instance culling is not worth it
    mesh.count = 0;
    this.group.add(mesh);
    p = { mesh, light, capacity, used: 0 };
    this.pools.set(item, p);
    return p;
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

  /** Where an item entity is now, or null if unknown. */
  positionOf(id: number): { x: number; y: number; z: number } | null {
    const r = this.items.get(id);
    return r ? { x: r.x, y: r.y, z: r.z } : null;
  }

  /** The nearest of a ghast's fireballs along a ray, to be hit back (a block wide; vanilla LargeFireball.isPickable). */
  pickFireball(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number): { id: number; distance: number } | null {
    let best: { id: number; distance: number } | null = null;
    for (const r of this.items.values()) {
      if (!r.thrown || r.bob !== 3) continue;
      const cx = r.x - ox, cy = r.y - oy, cz = r.z - oz, along = cx * dx + cy * dy + cz * dz;
      if (along < -0.5 || along - 0.5 > reach) continue;
      const near = Math.max(0, along);
      if (Math.max(Math.abs(cx - dx * near), Math.abs(cy - dy * near), Math.abs(cz - dz * near)) > 0.75) continue;
      if (!best || near < best.distance) best = { id: r.id, distance: near };
    }
    return best;
  }

  /** Lit TNT, for its smoke. */
  *burning(): Generator<{ x: number; y: number; z: number }> { for (const r of this.items.values()) if (r.fuse >= 0) yield r; }

  /** Fireballs in flight, for their smoke. */
  *fireballs(): Generator<{ x: number; y: number; z: number }> { for (const r of this.items.values()) if (r.thrown && r.bob && r.bob !== WIND_SIZE && r.bob !== EYE_SIZE && !isRocket(r.bob)) yield r; }
  /** Eyes of ender on their way. */
  *eyes(): Generator<{ x: number; y: number; z: number; px: number; py: number; pz: number }> { for (const r of this.items.values()) if (r.thrown && r.bob === EYE_SIZE) yield r; }
  /** Firework rockets, on their way or pushing somebody. */
  *rockets(): Generator<{ x: number; y: number; z: number; py: number; bob: number }> { for (const r of this.items.values()) if (r.thrown && isRocket(r.bob)) yield r; }
  /** Balls of wind in flight. */
  *winds(): Generator<{ x: number; y: number; z: number }> { for (const r of this.items.values()) if (r.thrown && r.bob === WIND_SIZE) yield r; }

  /** Start the pickup flight towards whoever collected it. */
  pickup(id: number, target: () => { x: number; y: number; z: number } | null): void {
    const r = this.items.get(id);
    if (!r || r.pickup) return;
    r.pickup = { t: 0, sx: r.x, sy: r.y, sz: r.z, target };
  }

  private drop(r: Replica): void {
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

  /** Per frame: interpolated transforms, bob and spin, written to the instance buffers. `a` is the tick fraction. */
  update(a: number, camera?: THREE.Camera): void {
    // Instances needed per item type this frame.
    const need = new Map<string, number>();
    const first = new Map<string, Replica>();
    for (const r of this.items.values()) {
      const k = ItemEntities.key(r);
      need.set(k, (need.get(k) ?? 0) + r.copies.length / 3);
      if (!first.has(k)) first.set(k, r);
    }
    for (const p of this.pools.values()) p.used = 0;
    for (const [k, n] of need) {
      const r = first.get(k)!;
      this.pool(k, r.model, n, r.thrown);
    }
    for (const r of this.items.values()) {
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
      const pool = this.pools.get(ItemEntities.key(r))!;
      if (r.falling) {
        // vanilla FallingBlockRenderer: the block model at full size, its base at the entity's feet.
        r.light = this.light(x, y + 0.5, z);
        tmpP.set(x, y + 0.5, z);
        tmpQ.identity();
        // vanilla TntRenderer: lit TNT flashes white every five ticks, and swells in its last half second.
        const left = r.fuse - r.age, lit = r.fuse >= 0;
        const swell = lit && left - a + 1 < 10 ? Math.max(0, Math.min(1, 1 - (left - a + 1) / 10)) ** 4 * 0.3 : 0;
        tmpM.compose(tmpP, tmpQ, tmpS.setScalar(1 + swell));
        const i = pool.used++;
        pool.mesh.setMatrixAt(i, tmpM);
        pool.light.setXY(i, r.light[0] + (lit && Math.floor(Math.max(0, left) / 5) % 2 === 0 ? 4 : 0), r.light[1]);
        continue;
      }
      if (r.thrown) {
        if (r.bob === ROCKET_WORN) continue; // (one that pushes somebody is not seen, only its sparks)
        // vanilla ThrownItemRenderer: the item at ground size (0.5), turned to face the camera.
        // Not drawn for its first two ticks while still at the thrower's face (vanilla ThrownItemRenderer).
        if (camera && r.age < 2 && camera.position.distanceToSquared(tmpO.set(x, y, z)) < 12.25) continue;
        if ((r.age + r.id) % 3 === 0) r.light = this.light(x, y, z);
        tmpP.set(x, y, z);
        if (camera) tmpQ.copy(camera.quaternion); else tmpQ.identity();
        if (r.bob === WIND_SIZE) tmpQ.multiply(tmpQ2.setFromAxisAngle(FORWARD, -(r.age + a) * 0.6)); // it whirls
        // vanilla FireworkEntityRenderer: a rocket shot straight points where it goes.
        if (r.bob === ROCKET_SHOT && camera) {
          tmpO.set(r.x - r.px, r.y - r.py, r.z - r.pz).applyQuaternion(tmpQ2.copy(camera.quaternion).invert());
          tmpQ.multiply(tmpQ2.setFromAxisAngle(FORWARD, Math.PI / 2 - Math.atan2(tmpO.y, tmpO.x)));
        }
        // A fireball (`bob` is its size) burns by its own light.
        tmpM.compose(tmpP, tmpQ, tmpS.setScalar(0.5 * (isRocket(r.bob) || r.bob === EYE_SIZE ? 1 : r.bob || 1)));
        const i = pool.used++;
        pool.mesh.setMatrixAt(i, tmpM);
        pool.light.setXY(i, r.light[0] + (r.shines ? 2 : 0), r.bob && !isRocket(r.bob) ? 1 : r.light[1]);
        continue;
      }
      const time = r.age + a;
      const bob = Math.sin(time / 10 + r.bob) * 0.1 + 0.1;
      const cube = r.model.cube;
      // Light is sampled a few times a second (it changes slowly).
      if ((r.age + r.id) % 5 === 0 || r.pickup) r.light = this.light(x, y + 0.2, z);
      tmpP.set(x, y + bob + (cube ? 0.125 : 0.25), z);
      tmpQ.setFromAxisAngle(UP, time / 20 + r.bob);
      tmpS.setScalar(cube ? 0.25 : 0.5);
      for (let c = 0; c < r.copies.length; c += 3) {
        // Group transform (position, spin) then the copy's offset, then the model scale.
        tmpO.set(r.copies[c], r.copies[c + 1], r.copies[c + 2]).applyQuaternion(tmpQ).add(tmpP);
        tmpM.compose(tmpO, tmpQ, tmpS);
        const i = pool.used++;
        pool.mesh.setMatrixAt(i, tmpM);
        pool.light.setXY(i, r.light[0] + (r.shines ? 2 : 0), r.light[1]);
      }
    }
    for (const p of this.pools.values()) {
      p.mesh.count = p.used;
      p.mesh.visible = p.used > 0;
      if (p.used > 0) {
        p.mesh.instanceMatrix.clearUpdateRanges();
        p.mesh.instanceMatrix.addUpdateRange(0, p.used * 16);
        p.mesh.instanceMatrix.needsUpdate = true;
        p.light.clearUpdateRanges();
        p.light.addUpdateRange(0, p.used * 2);
        p.light.needsUpdate = true;
      }
    }
  }

  /**
   * Free a pool. Its geometry shares buffers with the cached item model
   * (also used by the hand), so only the per-instance light is released.
   */
  private disposePool(p: Pool): void {
    this.group.remove(p.mesh);
    const g = p.mesh.geometry;
    for (const name of Object.keys(g.attributes)) if (name !== 'iLight') g.deleteAttribute(name);
    g.setIndex(null);
    g.dispose();
    p.mesh.dispose();
  }

  clear(): void {
    for (const r of [...this.items.values()]) this.drop(r);
  }

  dispose(): void {
    this.clear();
    for (const p of this.pools.values()) this.disposePool(p);
    this.pools.clear();
    this.material.dispose();
    this.flatMaterial.dispose();
  }
}
