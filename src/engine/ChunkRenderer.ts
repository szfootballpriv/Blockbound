import * as THREE from 'three';
import { World, type BlockChange } from '../world/World';
import type { Chunk } from '../world/Chunk';
import { AIR, BLOCKS, FLUID_KIND, MOVING } from '../world/blocks';
import { SECTIONS_PER_CHUNK, SECTION_SIZE, SECTION_ZERO, chunkKey, sectionBottom } from '../world/constants';
import type { WorkerPool } from '../world/WorkerPool';
import { padIndex, FULL_VIS, facesConnect, meshSection, type MeshData, type MeshResult } from './mesher';

interface SectionMeshes {
  /** Lower corner, in blocks. */
  x: number; y: number; z: number;
  /** Reached by the occlusion walk; what is drawn is inside the view as well. */
  seen: boolean;
  opaque: THREE.Mesh | null;
  water: THREE.Mesh | null;
  bytes: number;
  triangles: number;
}

export interface MeshOptions {
  fancyLeaves: boolean;
  smoothLighting: boolean;
}

/** Edits this near the eye (squared, in blocks) are on screen in the same frame. */
const NEAR_EDIT = 9 * 9;
/** And what pistons move, which would be seen twice or not at all until then. */
const NEAR_MOVE = 24 * 24;
/** What flows on by itself can wait a frame or two for the workers. */
const flows = (id: number): boolean => id === AIR || FLUID_KIND[id] !== 0;
/** Plants that grow further off are drawn anew together, this long after the first of them in a section (ms): a mangrove swamp has hundreds that grow in a minute. */
const GROWN = 5000;
/** The plant a block is, whatever its age (0: none). */
let plants: Uint16Array | null = null;
const plant = (id: number): number => {
  if (!plants) {
    const names = new Map<string, number>(), all = plants = new Uint16Array(BLOCKS.length);
    for (const b of BLOCKS) if ((/cross|crop/.test(b.renderType) || /propagule/.test(b.name)) && !b.solid && !b.opaque && /_\d+(_wet)?$/.test(b.name)) { const n = b.name.replace(/_\d+(?=_wet$|$)/, ''); if (!names.has(n)) names.set(n, names.size + 1); all[b.id] = names.get(n)!; }
  }
  return plants[id];
};

const SECTION_SPHERE_RADIUS = Math.sqrt(3) * 8 + 0.01;

/**
 * Turns world data into GPU meshes, one per 16^3 section and pass
 * (opaque+cutout, translucent water). Columns are meshed once they and their
 * eight neighbours are loaded. Edits near the eye are remeshed on the main
 * thread before the next picture, each section once however much changed in
 * it; everything else (far edits, flowing water, light) goes through the workers.
 */
export class ChunkRenderer {
  readonly group = new THREE.Group();
  private sections = new Map<number, SectionMeshes>();
  private meshedColumns = new Set<number>();
  private dirty = new Set<number>();
  /**
   * Water that flowed on or light that changed where nobody can see it (caves
   * under the land, mostly): drawn anew only when the way there opens. Neither
   * changes what one can see through, so the walk of `cull` stays right.
   */
  private waiting = new Set<number>();
  /** Where only plants grew, and when: drawn anew after a while. */
  private grown = new Map<number, number>();
  /** To be remeshed on this thread before the next picture. */
  private urgent = new Set<number>();
  private eye = new THREE.Vector3();
  /** How many sections may be with the workers at once, and when `update` last ran. */
  private feed = 12;
  /** Those of them that are on screen already. */
  private again = new Set<number>();
  private updated = 0;
  private inflight = new Set<number>();
  private versions = new Map<number, number>();
  private results: { key: number; version: number; result: MeshResult }[] = [];
  private centerX = 0;
  private centerZ = 0;
  radius = 8;
  options: MeshOptions = { fancyLeaves: true, smoothLighting: true };
  meshedCount = 0;
  /** Face connectivity of meshed sections (missing = fully open). */
  private visibility = new Map<number, number>();
  /** Occlusion (cave) culling on/off. */
  occlusionCulling = true;
  private cullDirty = true;
  private lastCullSection = NaN;
  private lastCullTime = 0;
  private visibleSet = new Set<number>();
  private cullQueue: number[] = [];
  /** Sections drawn at least once since their column was (re)loaded; others fade in. */
  private shown = new Set<number>();
  /** Fade-in time for newly loaded terrain (0 disables). */
  fadeMs = 600;
  /** Sections hidden by occlusion culling in the last pass (for stats). */
  culledSections = 0;

  constructor(private world: World, private pool: WorkerPool, private materials: { solid: THREE.Material; opaque: THREE.Material; water: THREE.Material }) {
    this.group.name = 'chunks';
    // Sections never move: their matrices are set once, when they are made.
    this.group.updateMatrixWorld = noop;
    this.listen();
  }

  private deaf: (() => void)[] = [];
  private listen(): void {
    const w = this.world;
    this.deaf = [
      w.onChunkAdded((c) => this.onChunkAdded(c)), w.onChunkRemoved((c) => this.removeColumn(c.cx, c.cz)),
      w.onBlockChanged((ch) => this.onBlockChanged(ch)), w.onLightChanged((keys) => this.onLightChanged(keys)),
    ];
  }

  /** Show another world from now on: nothing of the one before stays. */
  setWorld(world: World): void {
    for (const f of this.deaf) f();
    for (const ck of [...this.meshedColumns]) this.removeColumn(Math.floor(ck / 0x400000) - 0x200000, (ck % 0x400000) - 0x200000);
    this.dirty.clear();
    this.waiting.clear();
    this.grown.clear();
    this.urgent.clear();
    this.results.length = 0;
    this.visibility.clear();
    this.visibleSet.clear();
    this.cullDirty = true;
    this.world = world;
    this.listen();
    for (const c of world.allChunks()) this.tryScheduleColumn(c.cx, c.cz);
  }

  /** Light changed in these sections (keys match ChunkRenderer.key): remesh them in the workers. */
  private onLightChanged(keys: Set<number>): void {
    for (const k of keys) {
      const [cx, sy, cz] = ChunkRenderer.unkey(k);
      if (!this.meshedColumns.has(chunkKey(cx, cz))) continue;
      const chunk = this.world.getChunk(cx, cz);
      if (chunk && (chunk.sections[sy] || this.sections.has(k))) this.soon(k);
    }
  }

  /** Draw a section anew, when it can be seen: with the next pictures, or once it can. */
  private soon(k: number): void {
    if (this.occlusionCulling && this.visibleSet.size > 0 && !this.visibleSet.has(k)) this.waiting.add(k);
    else this.dirty.add(k);
  }

  /** Those that waited and can be seen now. */
  private wake(all: boolean): void {
    for (const k of this.waiting) if (all || this.visibleSet.has(k)) { this.waiting.delete(k); this.dirty.add(k); }
  }

  private static key(cx: number, sy: number, cz: number): number {
    return chunkKey(cx, cz) * 32 + sy;
  }

  private static unkey(k: number): [number, number, number] {
    const sy = k % 32;
    const ck = (k - sy) / 32;
    const cz = (ck % 0x400000) - 0x200000;
    const cx = Math.floor(ck / 0x400000) - 0x200000;
    return [cx, sy, cz];
  }

  private inRadius(cx: number, cz: number): boolean {
    const dx = cx - this.centerX, dz = cz - this.centerZ;
    const r = this.radius + 0.5;
    return dx * dx + dz * dz <= r * r;
  }

  private columnReady(cx: number, cz: number): boolean {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!this.world.hasChunk(cx + dx, cz + dz)) return false;
    return true;
  }

  private onChunkAdded(c: Chunk): void {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) this.tryScheduleColumn(c.cx + dx, c.cz + dz);
  }

  private tryScheduleColumn(cx: number, cz: number): void {
    const ck = chunkKey(cx, cz);
    if (this.meshedColumns.has(ck) || !this.inRadius(cx, cz) || !this.columnReady(cx, cz)) return;
    this.meshedColumns.add(ck);
    const chunk = this.world.getChunk(cx, cz)!;
    for (let sy = 0; sy < SECTIONS_PER_CHUNK; sy++) if (chunk.sections[sy]) this.dirty.add(ChunkRenderer.key(cx, sy, cz));
  }

  private removeColumn(cx: number, cz: number): void {
    const ck = chunkKey(cx, cz);
    if (!this.meshedColumns.delete(ck)) return;
    for (let sy = 0; sy < SECTIONS_PER_CHUNK; sy++) {
      const k = ChunkRenderer.key(cx, sy, cz);
      this.dirty.delete(k);
      this.waiting.delete(k);
      this.grown.delete(k);
      this.urgent.delete(k);
      this.inflight.delete(k);
      this.versions.set(k, (this.versions.get(k) ?? 0) + 1); // invalidate in-flight work
      this.disposeSection(k);
      this.shown.delete(k);
    }
  }

  /** Update view centre (in chunks). Drops far meshes, schedules near ones. */
  setCenter(cx: number, cz: number, force = false): void {
    if (!force && cx === this.centerX && cz === this.centerZ) return;
    this.centerX = cx;
    this.centerZ = cz;
    for (const ck of [...this.meshedColumns]) {
      const cz2 = (ck % 0x400000) - 0x200000;
      const cx2 = Math.floor(ck / 0x400000) - 0x200000;
      if (!this.inRadius(cx2, cz2)) this.removeColumn(cx2, cz2);
    }
    for (const c of this.world.allChunks()) this.tryScheduleColumn(c.cx, c.cz);
  }

  /** Rebuild everything (e.g. after a graphics setting change). */
  remeshAll(): void {
    for (const ck of [...this.meshedColumns]) {
      const cz = (ck % 0x400000) - 0x200000;
      const cx = Math.floor(ck / 0x400000) - 0x200000;
      const chunk = this.world.getChunk(cx, cz);
      if (!chunk) continue;
      for (let sy = 0; sy < SECTIONS_PER_CHUNK; sy++) {
        const k = ChunkRenderer.key(cx, sy, cz);
        if (chunk.sections[sy] || this.sections.has(k)) this.dirty.add(k);
      }
    }
  }

  private onBlockChanged(ch: BlockChange): void {
    const cx = Math.floor(ch.x / 16), cz = Math.floor(ch.z / 16);
    const lx = ch.x & 15, lz = ch.z & 15, ly = ch.y & 15;
    const xs = [cx], zs = [cz];
    if (lx === 0) xs.push(cx - 1); else if (lx === 15) xs.push(cx + 1);
    if (lz === 0) zs.push(cz - 1); else if (lz === 15) zs.push(cz + 1);
    const sy = (ch.y >> 4) + SECTION_ZERO;
    // The edited section (and neighbours sharing the edited border). Sections
    // whose light changed further away arrive through onLightChanged.
    const e = this.eye, near = (ch.x + 0.5 - e.x) ** 2 + (ch.y + 0.5 - e.y) ** 2 + (ch.z + 0.5 - e.z) ** 2 <= (ch.id === MOVING || ch.prev === MOVING ? NEAR_MOVE : NEAR_EDIT);
    const flowed = flows(ch.prev) && flows(ch.id), grew = !near && plant(ch.id) !== 0 && plant(ch.id) === plant(ch.prev);
    const syMin = Math.max(0, ly === 0 ? sy - 1 : sy), syMax = Math.min(SECTIONS_PER_CHUNK - 1, ly === 15 ? sy + 1 : sy);
    for (const x of xs) for (const z of zs) {
      if (!this.meshedColumns.has(chunkKey(x, z))) continue;
      for (let y = syMin; y <= syMax; y++) {
        const k = ChunkRenderer.key(x, y, z);
        if (grew) { if (!this.dirty.has(k) && !this.waiting.has(k) && !this.grown.has(k)) this.grown.set(k, performance.now()); } else if (flowed) this.soon(k); else if (near) this.urgent.add(k); else this.dirty.add(k);
      }
    }
  }

  /** Cells whose lid is drawn by itself (Lids), by section. */
  private lifted = new Map<number, Set<number>>();
  /** A chest or the like opens, or is shut for good: the land is drawn without its lid, or with it again. */
  lift(x: number, y: number, z: number, up: boolean): void {
    const k = ChunkRenderer.key(Math.floor(x / 16), (y >> 4) + SECTION_ZERO, Math.floor(z / 16)), i = padIndex(x & 15, y & 15, z & 15), s = this.lifted.get(k);
    if (up === !!s?.has(i)) return;
    if (up) { if (s) s.add(i); else this.lifted.set(k, new Set([i])); } else { s!.delete(i); if (!s!.size) this.lifted.delete(k); }
    if (this.sections.has(k)) this.urgent.add(k);
  }
  private openedIn(k: number): { opened?: number[] } { const s = this.lifted.get(k); return s ? { opened: [...s] } : {}; }

  /** Mesh every pending section synchronously (tests and tools). */
  meshAllNow(): void {
    for (const k of [...this.urgent, ...this.dirty, ...this.waiting, ...this.grown.keys()]) this.remeshNow(k);
  }

  /** Synchronous remesh on the main thread. */
  remeshNow(k: number): void {
    const [cx, sy, cz] = ChunkRenderer.unkey(k);
    this.dirty.delete(k);
    this.waiting.delete(k);
    this.grown.delete(k);
    this.urgent.delete(k);
    this.inflight.delete(k);
    const version = (this.versions.get(k) ?? 0) + 1;
    this.versions.set(k, version);
    const chunk = this.world.getChunk(cx, cz);
    if (!chunk) return;
    if (!chunk.sections[sy]) { this.disposeSection(k); return; }
    const p = this.world.extractPadded(cx, sy - SECTION_ZERO, cz);
    const result = meshSection({ ...p, sectionY: sy - SECTION_ZERO, ...this.options, ...this.openedIn(k) });
    this.applyResult(k, result);
  }

  /** Dispatch dirty sections to the workers and upload finished meshes. */
  update(timeBudgetMs = 4): void {
    // An explosion touches many sections: what does not fit into this frame comes with the next.
    const began = performance.now(), since = Math.min(2000, began - this.updated);
    this.updated = began;
    // Where pictures are slow there is more to do for each, or the land would come as slowly as they do.
    const share = Math.max(timeBudgetMs, since * 0.12);
    for (const [k, t] of this.grown) { if (began - t < GROWN) break; this.grown.delete(k); this.soon(k); }
    for (const k of [...this.urgent]) { this.remeshNow(k); if (performance.now() - began > 8) break; }
    // Enough on its way that the workers do not run dry before the next picture.
    const least = this.pool.size * 4;
    if (this.dirty.size > 0) this.feed = this.inflight.size === 0 ? Math.min(least * 8, this.feed * 2) : this.inflight.size * 2 > this.feed ? Math.max(least, this.feed >> 1) : this.feed;
    if (this.dirty.size > 0 && this.inflight.size < this.feed) {
      const dist = (k: number) => {
        const [cx, , cz] = ChunkRenderer.unkey(k);
        return (cx - this.centerX) ** 2 + (cz - this.centerZ) ** 2;
      };
      // One being meshed already waits until that is done: what changes all the time still gets its turn.
      const list = [...this.dirty].filter((k) => !this.inflight.has(k)).map((k) => ({ k, d: dist(k) })).sort((a, b) => a.d - b.d);
      const start = performance.now();
      // While there is land still to come, what is only drawn anew (flowing water, light) must not keep it:
      // what is right here takes some of the workers' turns, never all.
      const land = this.pool.pending > this.inflight.size, mostAgain = land ? 1 : Infinity, mostHere = land ? this.pool.size : Infinity;
      for (const { k, d } of list) {
        if (this.inflight.size >= this.feed || performance.now() - start > share) break;
        const again = this.sections.has(k);
        if (again && this.again.size >= (d > 2 ? mostAgain : mostHere)) continue;
        this.dirty.delete(k);
        this.waiting.delete(k);
        this.grown.delete(k);
        const [cx, sy, cz] = ChunkRenderer.unkey(k);
        const chunk = this.world.getChunk(cx, cz);
        if (!chunk || !this.meshedColumns.has(chunkKey(cx, cz))) continue;
        if (!chunk.sections[sy]) { this.disposeSection(k); continue; }
        const version = (this.versions.get(k) ?? 0) + 1;
        this.versions.set(k, version);
        const p = this.world.extractPadded(cx, sy - SECTION_ZERO, cz);
        this.inflight.add(k);
        if (again) this.again.add(k);
        this.pool.mesh({ ...p, sectionY: sy - SECTION_ZERO, ...this.options, ...this.openedIn(k) }, () => dist(k), () => this.versions.get(k) !== version)
          .then((r) => { if (r) this.results.push({ key: k, version, result: r }); })
          .catch((e) => console.error('Meshing failed', e))
          .finally(() => { this.again.delete(k); if (this.versions.get(k) === version) this.inflight.delete(k); });
      }
    }
    const start = performance.now();
    while (this.results.length > 0 && performance.now() - start < share) {
      const { key, version, result } = this.results.shift()!;
      if (this.versions.get(key) !== version) continue;
      this.applyResult(key, result);
    }
  }

  /**
   * Occlusion culling (Minecraft-style "cave culling"): walk sections outward
   * from the camera's section, crossing from one face of a section to another
   * only if the section's blocks connect those faces, and never turning back
   * toward the camera. Sections that cannot be reached are hidden.
   * `through`: the camera is in the rock itself, where a spectator sees all
   * there is (vanilla LevelRenderer.setupRender).
   */
  cull(camX: number, camY: number, camZ: number, through = false): void {
    this.eye.set(camX, camY, camZ);
    const cx = Math.floor(camX / 16), cz = Math.floor(camZ / 16), sy = Math.floor(camY / 16) + SECTION_ZERO;
    if (!this.occlusionCulling || through || sy < 0 || sy >= SECTIONS_PER_CHUNK) {
      if (this.visibleSet.size > 0 || this.culledSections > 0) {
        this.visibleSet.clear();
        this.culledSections = 0;
        for (const s of this.sections.values()) s.seen = true;
      }
      this.wake(true);
      this.lastCullSection = NaN;
      return;
    }
    const start = ChunkRenderer.key(cx, sy, cz);
    if (start === this.lastCullSection && (!this.cullDirty || performance.now() - this.lastCullTime < 100)) return;
    this.lastCullTime = performance.now();
    this.cullDirty = false;
    this.lastCullSection = start;
    const visible = this.visibleSet;
    visible.clear();
    // Queue entries: key, entered-from face (-1 at start), directions travelled (bitmask).
    const q = this.cullQueue;
    q.length = 0;
    q.push(start, -1, 0);
    visible.add(start);
    const r2 = (this.radius + 1.5) ** 2;
    for (let h = 0; h < q.length; h += 3) {
      const k = q[h], from = q[h + 1], dirs = q[h + 2];
      const vis = this.visibility.get(k) ?? FULL_VIS;
      const [kx, ky, kz] = ChunkRenderer.unkey(k);
      for (let d = 0; d < 6; d++) {
        if (dirs & (1 << (d ^ 1))) continue; // never go back toward the camera
        if (from >= 0 && from !== d && !facesConnect(vis, from, d)) continue;
        const nx = kx + (d === 0 ? 1 : d === 1 ? -1 : 0);
        const ny = ky + (d === 2 ? 1 : d === 3 ? -1 : 0);
        const nz = kz + (d === 4 ? 1 : d === 5 ? -1 : 0);
        if (ny < 0 || ny >= SECTIONS_PER_CHUNK) continue;
        if ((nx - cx) ** 2 + (nz - cz) ** 2 > r2) continue;
        const nk = ChunkRenderer.key(nx, ny, nz);
        if (visible.has(nk)) continue;
        visible.add(nk);
        q.push(nk, d ^ 1, dirs | (1 << d));
      }
    }
    let culled = 0;
    for (const [k, s] of this.sections) {
      const v = visible.has(k);
      if (!v) culled++;
      s.seen = v;
    }
    this.culledSections = culled;
    this.wake(false);
  }

  private planes = new Float64Array(24);
  private viewProjection = new THREE.Matrix4();
  private frustum = new THREE.Frustum();
  /**
   * Show the sections that are inside the camera's view. Much cheaper here,
   * with a few numbers per section, than for three.js one object at a time.
   */
  aim(camera: THREE.PerspectiveCamera): void {
    this.frustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Each plane moved out by what half a section reaches towards it, and to a section's middle.
    const p = this.planes;
    this.frustum.planes.forEach(({ normal: n, constant }, i) => {
      p[i * 4] = n.x; p[i * 4 + 1] = n.y; p[i * 4 + 2] = n.z;
      p[i * 4 + 3] = constant + 8 * (n.x + n.y + n.z) + 8.1 * (Math.abs(n.x) + Math.abs(n.y) + Math.abs(n.z));
    });
    for (const s of this.sections.values()) {
      let v = s.seen;
      for (let i = 0; v && i < 24; i += 4) v = p[i] * s.x + p[i + 1] * s.y + p[i + 2] * s.z + p[i + 3] >= 0;
      if (s.opaque) s.opaque.visible = v;
      if (s.water) s.water.visible = v;
    }
  }

  /** Is the section containing block (x, y, z) drawn when one looks its way? */
  isSectionVisible(x: number, y: number, z: number): boolean {
    const k = ChunkRenderer.key(Math.floor(x / 16), Math.floor(y / 16) + SECTION_ZERO, Math.floor(z / 16));
    const s = this.sections.get(k);
    return !!s?.seen;
  }

  /** Does the mesh of this place show the world as it is now? */
  upToDate(x: number, y: number, z: number): boolean {
    const k = ChunkRenderer.key(Math.floor(x / 16), Math.floor(y / 16) + SECTION_ZERO, Math.floor(z / 16));
    return !this.urgent.has(k) && !this.dirty.has(k) && !this.waiting.has(k) && !this.grown.has(k) && !this.inflight.has(k) && !this.results.some((r) => r.key === k);
  }

  get pendingWork(): number {
    return this.urgent.size + this.dirty.size + this.results.length;
  }

  private buildMesh(data: MeshData, material: THREE.Material | THREE.Material[], cx: number, sy: number, cz: number): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    g.setAttribute('tex', new THREE.BufferAttribute(data.tex, 4));
    g.setAttribute('tint', new THREE.BufferAttribute(data.tint, 4, true));
    g.setAttribute('light', new THREE.BufferAttribute(data.light, 4, true));
    g.setIndex(new THREE.BufferAttribute(data.index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(8, 8, 8), SECTION_SPHERE_RADIUS);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(16, 16, 16));
    if (Array.isArray(material)) { g.addGroup(0, data.solid, 0); g.addGroup(data.solid, data.index.length - data.solid, 1); }
    const m = new THREE.Mesh(g, material);
    m.position.set(cx * 16, sectionBottom(sy), cz * 16);
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    m.matrixWorld.copy(m.matrix);
    m.frustumCulled = false; // see aim
    m.userData.sectionHalf = SECTION_SIZE / 2; // see Renderer's transparent sort
    return m;
  }

  private applyResult(k: number, r: MeshResult): void {
    const [cx, sy, cz] = ChunkRenderer.unkey(k);
    const looked = this.cullDirty, was = this.sections.has(k) ? this.visibility.get(k) ?? FULL_VIS : -1;
    this.disposeSection(k);
    // The walk only has to be done again if one can see through it another way than before.
    if (was === r.visibility) this.cullDirty = looked;
    if (r.visibility !== FULL_VIS) this.visibility.set(k, r.visibility);
    if (!r.opaque && !r.water) return;
    const s: SectionMeshes = { x: cx * 16, y: sectionBottom(sy), z: cz * 16, seen: !this.occlusionCulling || this.visibleSet.size === 0 || this.visibleSet.has(k), opaque: null, water: null, bytes: 0, triangles: 0 };
    // First appearance after the column loaded: fade in (edits and relights do not).
    const bornAt = this.shown.has(k) || this.fadeMs <= 0 ? 0 : performance.now();
    this.shown.add(k);
    for (const [data, mat, slot] of [[r.opaque, this.materials.opaque, 'opaque'], [r.water, this.materials.water, 'water']] as const) {
      if (!data) continue;
      // Whole cubes and what has holes: two draws where there are both.
      const mesh = this.buildMesh(data, slot === 'water' || data.solid === 0 ? mat : data.solid === data.index.length ? this.materials.solid : [this.materials.solid, mat], cx, sy, cz);
      if (slot === 'water') mesh.renderOrder = 1;
      if (bornAt) this.addFade(mesh, bornAt);
      s[slot] = mesh;
      mesh.visible = s.seen;
      this.group.add(mesh);
      s.bytes += data.position.byteLength + data.tex.byteLength + data.tint.byteLength + data.light.byteLength + data.index.byteLength;
      s.triangles += data.index.length / 3;
    }
    this.sections.set(k, s);
    this.meshedCount++;
  }

  /**
   * Fade a new mesh in from the fog colour. Each chunk material has its own
   * uFade uniform; it is set per mesh just before drawing, and the hook is
   * removed once the fade completes, so settled terrain costs nothing.
   */
  private addFade(mesh: THREE.Mesh, bornAt: number): void {
    const fadeMs = this.fadeMs;
    mesh.onBeforeRender = (_r, _s, _c, _g, material) => {
      const m = material as THREE.ShaderMaterial;
      const f = Math.min(1, (performance.now() - bornAt) / fadeMs);
      if (m.uniforms.uFade.value !== f) { m.uniforms.uFade.value = f; m.uniformsNeedUpdate = true; }
      if (f >= 1) { mesh.onBeforeRender = noop; mesh.onAfterRender = noop; return; }
      // Restore full opacity for the next (settled) mesh drawn with this material.
      mesh.onAfterRender = () => { m.uniforms.uFade.value = 1; m.uniformsNeedUpdate = true; };
    };
  }

  private disposeSection(k: number): void {
    this.visibility.delete(k);
    this.cullDirty = true;
    const s = this.sections.get(k);
    if (!s) return;
    for (const m of [s.opaque, s.water]) {
      if (!m) continue;
      this.group.remove(m);
      m.geometry.dispose();
    }
    this.sections.delete(k);
  }

  stats(): { sections: number; meshes: number; triangles: number; bytes: number; columns: number; culled: number } {
    let meshes = 0, triangles = 0, bytes = 0;
    for (const s of this.sections.values()) {
      meshes += (s.opaque ? 1 : 0) + (s.water ? 1 : 0);
      triangles += s.triangles;
      bytes += s.bytes;
    }
    return { sections: this.sections.size, meshes, triangles, bytes, columns: this.meshedColumns.size, culled: this.culledSections };
  }

  /** Is the column at (cx, cz) fully meshed (no pending work)? */
  isColumnMeshed(cx: number, cz: number): boolean {
    if (!this.meshedColumns.has(chunkKey(cx, cz))) return false;
    for (let sy = 0; sy < SECTIONS_PER_CHUNK; sy++) {
      const k = ChunkRenderer.key(cx, sy, cz);
      if (this.urgent.has(k) || this.dirty.has(k) || this.inflight.has(k)) return false;
    }
    return !this.results.some((r) => ChunkRenderer.unkey(r.key)[0] === cx && ChunkRenderer.unkey(r.key)[2] === cz);
  }

  dispose(): void {
    for (const k of [...this.sections.keys()]) this.disposeSection(k);
    this.meshedColumns.clear();
    this.dirty.clear();
    this.waiting.clear();
    this.grown.clear();
    this.urgent.clear();
    this.inflight.clear();
    this.results.length = 0;
    this.visibility.clear();
    this.visibleSet.clear();
  }
}

function noop(): void { /* settled mesh: no per-draw work */ }
