import * as THREE from 'three';
import type { World } from '../world/World';
import { CHEST_STATE, FACING_STEP, IS_BARREL, stOf } from '../world/blocks';
import { columnIndex } from '../world/constants';
import type { ChunkRenderer, MeshOptions } from './ChunkRenderer';
import { PAD, PAD_AREA, PAD_VOLUME, meshSection, padIndex } from './mesher';
import { blockGeometry } from './MovingView';

interface Lid {
  x: number; y: number; z: number; id: number;
  /** How far open it is, last tick and now, and where it goes. */
  was: number; now: number; open: boolean;
  mesh: THREE.Mesh | null;
  /** Shut again: since when (ms), until the land is drawn with it closed. */
  over: number;
}
/** What opens, and how one hears it. */
const HEARD = /^block\.(?:(?:ender_)?chest|copper_chest\w*|shulker_box|barrel)\.(open|close)$/;
/** Further off one no longer hears them shut: they are shut then. */
const FAR = 24, PATIENCE_MS = 600;
const HINGE = new THREE.Vector3(), SPIN = new THREE.Matrix4(), BACK = new THREE.Matrix4().makeTranslation(-1, -1, -1), AXIS = new THREE.Vector3();

/**
 * Lids of chests, ender chests and shulker boxes (vanilla ChestRenderer and
 * ShulkerBoxRenderer) and the tops of barrels. What is heard to open opens:
 * the land is then drawn with the lower part alone, and the lid is a small
 * mesh of its own that turns on its hinge.
 */
export class Lids {
  readonly group = new THREE.Group();
  private lids = new Map<string, Lid>();
  constructor(private material: THREE.Material, private chunks: ChunkRenderer) { this.group.name = 'lids'; }

  get open(): number { let n = 0; for (const l of this.lids.values()) if (l.open) n++; return n; }
  clear(): void { for (const [k, l] of this.lids) this.free(k, l); }

  /** A sound of the world, where it was heard. */
  heard(world: World, name: string, x: number, y: number, z: number): void {
    const m = HEARD.exec(name);
    if (!m) return;
    // (In the middle of a double chest it is heard from between the two.)
    const split = (v: number) => (Math.abs(v - Math.round(v)) < 0.01 ? [Math.round(v) - 1, Math.round(v)] : [Math.floor(v)]);
    for (const cx of split(x)) for (const cz of split(z)) {
      const cy = Math.floor(y), id = world.getBlock(cx, cy, cz), k = `${cx},${cy},${cz}`, l = this.lids.get(k);
      if (!CHEST_STATE[id] && !IS_BARREL[id] && !stOf(id, 'ender_chest') && !stOf(id, 'shulker_box')) continue;
      if (l) { l.open = m[1] === 'open'; l.over = 0; if (l.open) this.chunks.lift(cx, cy, cz, true); } else if (m[1] === 'open') {
        this.lids.set(k, { x: cx, y: cy, z: cz, id, was: 0, now: 0, open: true, mesh: null, over: 0 });
        this.chunks.lift(cx, cy, cz, true);
      }
    }
  }

  tick(world: World, px: number, py: number, pz: number): void {
    for (const [k, l] of this.lids) {
      if (world.getBlock(l.x, l.y, l.z) !== l.id || Math.hypot(l.x - px, l.y - py, l.z - pz) > FAR) { this.free(k, l); continue; }
      l.was = l.now;
      l.now = Math.max(0, Math.min(1, l.now + (l.open ? 0.1 : -0.1)));
    }
  }

  /** Before each picture, after the chunks have been brought up to date. */
  update(world: World, partial: number, options: MeshOptions): void {
    for (const [k, l] of this.lids) {
      const at = l.was + (l.now - l.was) * partial;
      if (!l.open && l.now === 0 && l.was === 0) {
        if (!l.over) { l.over = performance.now(); this.chunks.lift(l.x, l.y, l.z, false); }
        if (performance.now() - l.over > PATIENCE_MS || this.chunks.upToDate(l.x, l.y, l.z)) { this.free(k, l); continue; }
      }
      if (IS_BARREL[l.id]) continue;
      const mesh = l.mesh ??= this.make(world, l, options), m = mesh.matrix, box = stOf(l.id, 'shulker_box');
      if (box) {
        // vanilla ShulkerBoxBlockEntity.getProgress: half a block up, and three quarters of a turn.
        const [dx, dy, dz] = ({ up: [0, 1, 0], down: [0, -1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] } as Record<string, [number, number, number]>)[box.facing];
        m.makeRotationAxis(AXIS.set(dx, dy, dz), at * Math.PI * 1.5);
        HINGE.set(0.5, 0.5, 0.5);
        m.setPosition(l.x + 0.5 + dx * at * 0.5, l.y + 0.5 + dy * at * 0.5, l.z + 0.5 + dz * at * 0.5);
      } else {
        // vanilla ChestRenderer: fast at first, a quarter turn about its back edge.
        const [fx, fz] = FACING_STEP[(CHEST_STATE[l.id] ?? stOf(l.id, 'ender_chest')!).facing], f = 1 - (1 - at) ** 3;
        m.makeRotationAxis(AXIS.set(fz, 0, -fx), -f * Math.PI / 2);
        HINGE.set(0.5 - fx * 0.4375, 0.5625, 0.5 - fz * 0.4375);
        m.setPosition(l.x + HINGE.x, l.y + HINGE.y, l.z + HINGE.z);
      }
      m.multiply(SPIN.makeTranslation(-HINGE.x, -HINGE.y, -HINGE.z)).multiply(BACK);
      mesh.matrixWorld.copy(m);
    }
  }

  private make(world: World, l: Lid, options: MeshOptions): THREE.Mesh {
    const blocks = new Uint16Array(PAD_VOLUME), light = new Uint8Array(PAD_VOLUME), biomes = new Uint8Array(PAD_AREA), i = padIndex(1, 1, 1);
    blocks[i] = l.id;
    light.fill(world.getSkyLight(l.x, l.y, l.z) << 4 | world.getBlockLight(l.x, l.y, l.z));
    biomes.fill(world.getChunk(Math.floor(l.x / 16), Math.floor(l.z / 16))?.biomes[columnIndex(l.x & 15, l.z & 15)] ?? 0, 0, PAD * PAD);
    const mesh = new THREE.Mesh(blockGeometry(meshSection({ blocks, light, biomes, sectionY: 0, ...options, opened: [i], lid: true }).opaque!), this.material);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.userData.sectionHalf = 0;
    this.group.add(mesh);
    return mesh;
  }

  private free(k: string, l: Lid): void {
    this.lids.delete(k);
    this.chunks.lift(l.x, l.y, l.z, false);
    if (l.mesh) { this.group.remove(l.mesh); l.mesh.geometry.dispose(); }
  }
}
