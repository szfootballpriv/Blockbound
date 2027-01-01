import * as THREE from 'three';
import { blockByName } from '../world/blocks';
import { GO_X, GO_Z, placeAt, type Glider, type GliderField, type Gliders, type Side } from '../world/gliding';
import { PALETTES } from '../mcc/walls';
import type { MeshOptions } from './ChunkRenderer';
import { blockGeometry } from './MovingView';
import { PAD, PAD_AREA, PAD_VOLUME, meshSection, padIndex } from './mesher';

type Materials = { solid: THREE.Material; opaque: THREE.Material; water: THREE.Material };
/** So many ticks a wall takes to rise out of nothing, and to go again. */
const RISE = 9, SINK = 7;
/** As light as a wall is, wherever it is: one has to see it. */
const LIGHT = 15 << 4 | 11, BRIGHT = 15 << 4 | 15;

/** What happens to a wall that one should hear or see something of. */
export type Turnout = 'comes' | 'enters' | 'stops' | 'goes on' | 'jumps' | 'changes' | 'swings' | 'passes' | 'gone';
export interface WallNews { what: Turnout; glider: Glider; x: number; y: number; z: number; /** Across it: from the one end to the other. */ ax: number; az: number; half: number }

interface Shown {
  g: Glider; field: GliderField;
  /** As it is, and as it will be after it has changed. */
  first: THREE.Mesh[]; next: THREE.Mesh[] | null;
  /** The last tick that was looked at for news. */
  heard: number;
  still: boolean;
}

/**
 * The walls of Hole in the Wall (world/gliding.ts), drawn between two ticks:
 * each is made once of the same blocks as the world, and then only moved.
 */
export class GliderView {
  readonly group = new THREE.Group();
  private shown = new Map<Glider, Shown>();
  private readonly m = new THREE.Matrix4();
  private readonly turn = new THREE.Matrix4();
  onNews: ((n: WallNews) => void) | null = null;
  constructor(private materials: Materials) { this.group.name = 'gliding walls'; }

  get count(): number { return this.shown.size; }
  clear(): void { for (const s of this.shown.values()) this.free(s); this.shown.clear(); }

  /** Before each picture. `partial`: how far it is from the last tick to this one. */
  update(all: Gliders, partial: number, eye: { x: number; z: number }, options: MeshOptions): void {
    if (!this.shown.size && !all.size) return;
    const here = new Set<Glider>();
    for (const f of all.fields.values()) {
      if (Math.abs(f.x - eye.x) > 120 || Math.abs(f.z - eye.z) > 120) continue;
      for (const g of f.all) {
        if (f.tick < g.way[0]) continue;
        here.add(g);
        if (!this.shown.has(g)) this.shown.set(g, { g, field: f, first: this.make(f, g.side, g.rows, g.look, options), next: null, heard: Math.max(g.way[0] - 1, f.tick - 2), still: false });
      }
    }
    for (const [g, s] of this.shown) {
      const f = s.field, t = f.was + (f.tick - f.was) * partial, end = g.way[g.way.length - 2];
      if (t > end + SINK || (!here.has(g) && t < end) || t < g.way[0] - 2) { this.free(s); this.shown.delete(g); continue; }
      this.news(s, options);
      const d = placeAt(g, Math.min(t, end)) ?? g.way[1], swings = g.turn && t >= g.turn.from && t < g.turn.to ? (t - g.turn.from) / (g.turn.to - g.turn.from) : null;
      const changed = !!g.next && t >= g.next.at, turned = !!g.turn && t >= g.turn.to, side: Side = turned ? g.turn!.side : g.side;
      for (const m of s.first) m.visible = !changed;
      for (const m of s.next ?? []) m.visible = changed;
      // It rises out of the ground where it begins, and sinks where it ends.
      const tall = Math.min(1, Math.max(0.02, (t - g.way[0]) / RISE), t > end ? Math.max(0.02, 1 - (t - end) / SINK) : 1), squeeze = g.next && !g.turn ? Math.max(0, 1 - Math.abs(t - g.next.at) / 5) : 0;
      this.m.makeTranslation(f.x + GO_X[side] * d, f.y, f.z + GO_Z[side] * d).scale(new THREE.Vector3(1, tall * (1 - squeeze * 0.35), 1));
      if (swings !== null) {
        // Round the middle of the floor, all of a piece.
        const way = (g.turn!.side - g.side + 4) % 4 === 1 ? -1 : 1, k = swings * swings * (3 - 2 * swings);
        this.turn.makeTranslation(f.x, 0, f.z).multiply(new THREE.Matrix4().makeRotationY(way * k * Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(-f.x, 0, -f.z));
        this.m.premultiply(this.turn);
      }
      for (const m of [...s.first, ...(s.next ?? [])]) { m.matrix.copy(this.m).multiply(m.userData.at as THREE.Matrix4); m.matrixWorld.copy(m.matrix); }
    }
  }

  /** What there is to be told of since it was last looked at; and the other mesh, if one is needed soon. */
  private news(s: Shown, options: MeshOptions): void {
    const { g, field: f } = s, end = g.way[g.way.length - 2];
    if (g.next && !s.next && f.tick > g.next.at - 40) s.next = this.make(f, g.turn ? g.turn.side : g.side, g.next.rows, g.look, options);
    for (let t = s.heard + 1; t <= Math.min(f.tick, end + 1); t++) {
      s.heard = t;
      if (!this.onNews || f.tick - t > 4) continue;
      const d = placeAt(g, t), b = placeAt(g, t - 1), side: Side = g.turn && t >= g.turn.to ? g.turn.side : g.side, at = d ?? b ?? 0;
      const tell = (what: Turnout): void => this.onNews!({ what, glider: g, x: f.x + GO_X[side] * at, y: f.y, z: f.z + GO_Z[side] * at, ax: side % 2 === 0 ? 1 : 0, az: side % 2 === 0 ? 0 : 1, half: f.half });
      if (t === g.way[0]) tell(Math.abs(g.way[1]) < 20 ? 'jumps' : 'comes');
      if (t === end + 1) { tell('gone'); continue; }
      if (g.next && t === g.next.at && !g.turn) tell('changes');
      if (g.turn && t === g.turn.from) tell('swings');
      if (d === null || b === null) continue;
      const v = d - b, still = Math.abs(v) < 0.01;
      if (still !== s.still && t > g.way[0] + 1) { tell(still ? 'stops' : 'goes on'); s.still = still; }
      if (Math.sign(b + 9) !== Math.sign(d + 9) || Math.sign(b - 9) !== Math.sign(d - 9)) tell(Math.abs(d) < Math.abs(b) ? 'enters' : 'passes');
    }
  }

  /** Its blocks, each cell beside a hole in the lighter of its two. */
  private make(f: GliderField, side: Side, rows: readonly number[], look: number, options: MeshOptions): THREE.Mesh[] {
    const wide = f.half * 2 + 1, [main, trim] = PALETTES[look % PALETTES.length].map((n) => blockByName(`blockbound:${n}`)!.id), alongX = side % 2 === 0, out: THREE.Mesh[] = [];
    const solid = (i: number, y: number): boolean => i >= 0 && i < wide && y >= 0 && y < rows.length && !!(rows[y] >> i & 1), hole = (i: number, y: number): boolean => i >= 0 && i < wide && y >= 0 && y < rows.length && !solid(i, y);
    for (let from = 0; from < wide; from += 14) {
      const blocks = new Uint16Array(PAD_VOLUME), around = new Uint16Array(PAD_VOLUME), light = new Uint8Array(PAD_VOLUME).fill(LIGHT), biomes = new Uint8Array(PAD_AREA);
      let any = false;
      for (let y = 0; y < rows.length; y++) for (let k = 0; k < 14 && from + k < wide; k++) {
        const i = from + k;
        if (!solid(i, y)) continue;
        const rim = hole(i - 1, y) || hole(i + 1, y) || hole(i, y - 1) || hole(i, y + 1), c = padIndex(alongX ? k + 1 : 1, y + 1, alongX ? 1 : k + 1);
        blocks[c] = rim ? trim : main; any = true;
        if (rim) for (const o of [0, 1, -1, PAD, -PAD, PAD * PAD, -PAD * PAD]) light[c + o] = BRIGHT;
      }
      if (!any) continue;
      const r = meshSection({ blocks, around, light, biomes, sectionY: 0, ...options, shortArm: false });
      for (const [data, clear] of [[r.opaque, false], [r.water, true]] as const) {
        if (!data) continue;
        const mesh = new THREE.Mesh(blockGeometry(data), clear ? this.materials.water : data.solid === 0 ? this.materials.opaque : data.solid === data.index.length ? this.materials.solid : [this.materials.solid, this.materials.opaque]);
        if (Array.isArray(mesh.material)) { mesh.geometry.addGroup(0, data.solid, 0); mesh.geometry.addGroup(data.solid, data.index.length - data.solid, 1); }
        mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = mesh.frustumCulled = false;
        // (Its middle is where the wall is: the cells begin half a block before it.)
        mesh.userData.at = new THREE.Matrix4().makeTranslation((alongX ? from - f.half - 1.5 : -1.5), -1, (alongX ? -1.5 : from - f.half - 1.5));
        mesh.userData.sectionHalf = 0;
        if (clear) mesh.renderOrder = 1;
        this.group.add(mesh); out.push(mesh);
      }
    }
    return out;
  }
  private free(s: Shown): void { for (const m of [...s.first, ...(s.next ?? [])]) { this.group.remove(m); m.geometry.dispose(); } }
}
