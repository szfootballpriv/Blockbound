import * as THREE from 'three';
import type { World } from '../world/World';
import { IS_OPAQUE } from '../world/blocks';
import { heading, headOf, offsetAt, openBase, type Moving } from '../world/moving';
import { columnIndex } from '../world/constants';
import { DX, DY, DZ } from '../world/signals';
import type { ChunkRenderer, MeshOptions } from './ChunkRenderer';
import { PAD, PAD_AREA, PAD_VOLUME, meshSection, padIndex, type MeshData } from './mesher';

type Materials = { solid: THREE.Material; opaque: THREE.Material; water: THREE.Material };
/** What one piston moves at once, as it is drawn. */
interface Shown {
  all: Moving[];
  /** Where the meshes begin, in blocks. */
  x: number; y: number; z: number;
  moves: THREE.Mesh[];
  /** The head with its short arm and with its long one: one of the two is seen. */
  short: THREE.Mesh[]; long: THREE.Mesh[];
  stays: THREE.Mesh[];
  /** Since when nothing of it moves any more (ms), or 0. */
  over: number;
}
/** What is there is left to the chunk's own mesh as soon as that has it; or after this long anyway. */
const PATIENCE_MS = 600;
/** Further away than this blocks simply appear where they go. */
const FAR = 96;

/**
 * Blocks on their way from cell to cell (world/moving.ts), drawn between two
 * ticks. The world has an empty cell where they are; each piston's load is
 * one small mesh, made like a section of a chunk with the light of the place,
 * and slid along.
 */
export class MovingView {
  readonly group = new THREE.Group();
  private shown = new Map<number, Shown>();
  constructor(private materials: Materials, private chunks: ChunkRenderer) { this.group.name = 'moving blocks'; }

  get count(): number { return this.shown.size; }
  clear(): void { for (const [k, s] of this.shown) { this.free(s); this.shown.delete(k); } }

  /** Before each picture, after the chunks have been brought up to date. */
  update(world: World, partial: number, eye: { x: number; y: number; z: number }, options: MeshOptions): void {
    if (!world.moving.size && !this.shown.size) return;
    const groups = new Map<number, Moving[]>();
    for (const m of world.moving) {
      if (Math.max(Math.abs(m.x - eye.x), Math.abs(m.y - eye.y), Math.abs(m.z - eye.z)) > FAR) continue;
      const g = groups.get(m.group);
      if (g) g.push(m); else groups.set(m.group, [m]);
    }
    for (const [k, all] of groups) {
      const s = this.shown.get(k);
      if (s && s.all.length === all.length && s.all.every((m, i) => m === all[i])) continue;
      if (s) this.free(s);
      this.shown.set(k, this.make(world, all, options));
    }
    for (const [k, s] of this.shown) {
      const goes = groups.has(k);
      if (!goes) {
        s.over ||= performance.now();
        if (performance.now() - s.over > PATIENCE_MS || s.all.every((m) => this.chunks.upToDate(m.x, m.y, m.z))) { this.free(s); this.shown.delete(k); continue; }
      }
      const m = s.all[0], p = goes ? m.was + (m.now - m.was) * partial : 1, o = offsetAt(m, p);
      for (const mesh of [...s.moves, ...s.short, ...s.long]) { mesh.position.set(s.x + DX[m.dir] * o, s.y + DY[m.dir] * o, s.z + DZ[m.dir] * o); mesh.updateMatrix(); mesh.matrixWorld.copy(mesh.matrix); }
      const short = m.extending ? p <= 0.5 : p >= 0.5;
      for (const mesh of s.short) mesh.visible = short;
      for (const mesh of s.long) mesh.visible = !short;
    }
  }

  private make(world: World, all: Moving[], options: MeshOptions): Shown {
    const x = Math.min(...all.map((m) => m.x)), y = Math.min(...all.map((m) => m.y)), z = Math.min(...all.map((m) => m.z));
    const s: Shown = { all, x, y, z, moves: [], short: [], long: [], stays: [], over: 0 }, load = all.filter((m) => !m.source), source = all.find((m) => m.source);
    if (load.length) s.moves = this.mesh(world, s, load.map((m) => ({ m, id: m.id })), options);
    if (source) {
      const head = [{ m: source, id: source.extending ? source.id : headOf(source.id) }];
      s.short = this.mesh(world, s, head, options, true); s.long = this.mesh(world, s, head, options);
      if (!source.extending) s.stays = this.mesh(world, s, [{ m: source, id: openBase(source.id) }], options);
    }
    return s;
  }

  /** Mesh some blocks by themselves: they hide each other's sides, and what stands around only shades them. */
  private mesh(world: World, at: { x: number; y: number; z: number }, cells: { m: Moving; id: number }[], options: MeshOptions, shortArm = false): THREE.Mesh[] {
    const blocks = new Uint16Array(PAD_VOLUME), around = new Uint16Array(PAD_VOLUME), light = new Uint8Array(PAD_VOLUME), biomes = new Uint8Array(PAD_AREA);
    const lit = (x: number, y: number, z: number): number => world.getSkyLight(x, y, z) << 4 | world.getBlockLight(x, y, z);
    for (const { m, id } of cells) {
      const lx = m.x - at.x, ly = m.y - at.y, lz = m.z - at.z;
      if (lx > 15 || ly > 15 || lz > 15) continue; // (no piston moves that much)
      const i = padIndex(lx, ly, lz);
      blocks[i] = id;
      const back = heading(m) ^ 1;
      for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const k = i + (dy * PAD + dz) * PAD + dx, x = m.x + dx, y = m.y + dy, z = m.z + dz;
        around[k] = world.getBlock(x, y, z);
        let l = lit(x, y, z);
        // Beside a wall it is as light as where the block comes from.
        if (IS_OPAQUE[around[k]]) { const o = lit(m.x + DX[back], m.y + DY[back], m.z + DZ[back]), c = lit(m.x, m.y, m.z); l = Math.max(l >> 4, o >> 4, c >> 4) << 4 | Math.max(l & 15, o & 15, c & 15); }
        light[k] = l;
        if (dy === 0) biomes[(lz + dz + 1) * PAD + lx + dx + 1] = world.getChunk(Math.floor(x / 16), Math.floor(z / 16))?.biomes[columnIndex(x & 15, z & 15)] ?? 0;
      }
    }
    const r = meshSection({ blocks, around, light, biomes, sectionY: 0, ...options, shortArm }), out: THREE.Mesh[] = [];
    for (const [data, water] of [[r.opaque, false], [r.water, true]] as const) {
      if (!data) continue;
      const mesh = new THREE.Mesh(blockGeometry(data), water ? this.materials.water : data.solid === 0 ? this.materials.opaque : data.solid === data.index.length ? this.materials.solid : [this.materials.solid, this.materials.opaque]);
      if (Array.isArray(mesh.material)) { mesh.geometry.addGroup(0, data.solid, 0); mesh.geometry.addGroup(data.solid, data.index.length - data.solid, 1); }
      mesh.matrixAutoUpdate = false;
      mesh.position.set(at.x, at.y, at.z);
      mesh.updateMatrix(); mesh.matrixWorld.copy(mesh.matrix);
      if (water) mesh.renderOrder = 1;
      mesh.userData.sectionHalf = 0;
      this.group.add(mesh);
      out.push(mesh);
    }
    return out;
  }

  private free(s: Shown): void {
    for (const m of [...s.moves, ...s.short, ...s.long, ...s.stays]) { this.group.remove(m); m.geometry.dispose(); }
  }
}

/** What the mesher made, in the form the materials of chunks want. */
export function blockGeometry(data: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
  g.setAttribute('tex', new THREE.BufferAttribute(data.tex, 4));
  g.setAttribute('tint', new THREE.BufferAttribute(data.tint, 4, true));
  g.setAttribute('light', new THREE.BufferAttribute(data.light, 4, true));
  g.setIndex(new THREE.BufferAttribute(data.index, 1));
  // (The numbers in it are not blocks: three.js could not work out how far it goes.)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(8, 8, 8), 16);
  return g;
}
