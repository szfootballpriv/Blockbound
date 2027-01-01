import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Drop } from '../mcc/view';
import { AIRDROP_CRATE, blockByName } from '../world/blocks';
import { WaypointBeams } from './WaypointBeams';
import { blockModel, createItemMaterial, lightPerObject } from './itemModels';
import type { ChunkUniforms } from './materials';

/** What the beam over a crate says: on its way, there to be opened, opened. */
const BEAM = { falling: '#ffffff', landed: '#4dff5e', broken: '#ff3b30' } as const;
/** How long the cloth takes to come down on the ground, in seconds. */
const SETTLES = 2.4;

/** The cloth: a shallow dome of wool in red and white, sixteen sixteenths to a block, and the strings down to the crate. */
function parachute(): THREE.BufferGeometry {
  const red = blockModel(blockByName('blockbound:red_wool')!.id).geometry, white = blockModel(blockByName('blockbound:white_wool')!.id).geometry, parts: THREE.BufferGeometry[] = [], m = new THREE.Matrix4();
  const put = (from: THREE.BufferGeometry, x: number, y: number, z: number, w: number, h: number, d: number, turn?: THREE.Quaternion) => parts.push(from.clone().applyMatrix4(m.compose(new THREE.Vector3(x, y, z), turn ?? new THREE.Quaternion(), new THREE.Vector3(w, h, d))));
  const top = (r: number) => Math.round((3.1 + Math.sqrt(Math.max(0, 18 - r * r)) * 0.55) * 8) / 8;
  for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) {
    const r = Math.hypot(x, z);
    if (r > 3.7) continue;
    // (Gores, as cloth is sewn together: eight of them round the top.)
    const gore = r < 0.5 ? 0 : Math.floor((Math.atan2(z, x) + Math.PI) / (Math.PI / 4) + 0.5) % 2;
    put(gore ? white : red, x, top(r), z, 1, r > 2.9 ? 0.75 : 0.375, 1);
  }
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 4, far = new THREE.Vector3(Math.cos(a) * 3.1, top(3.2) - 0.3, Math.sin(a) * 3.1), near = new THREE.Vector3(Math.sign(Math.cos(a)) * 0.45, 0.5, Math.sign(Math.sin(a)) * 0.45), line = far.clone().sub(near), mid = far.clone().add(near).multiplyScalar(0.5);
    put(white, mid.x, mid.y, mid.z, 0.05, line.length(), 0.05, new THREE.Quaternion().setFromUnitVectors(up, line.normalize()));
  }
  const all = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return all;
}

interface Shown { d: Drop; /** The server's tick when it was first heard of, and when that was here. */ tick: number; at: number; crate: THREE.Mesh; cloth: THREE.Mesh; landed: number }

/**
 * The crates of the Survival Games: one hangs from a parachute while it comes
 * down, and a beam of light shows from far where that is: white while it is in
 * the air, green once it can be opened, red when somebody has done so.
 */
export class Airdrops {
  readonly group = new THREE.Group();
  private readonly beams = new WaypointBeams(2.2);
  private readonly material: THREE.ShaderMaterial;
  private cloth: THREE.BufferGeometry | null = null;
  private shown = new Map<string, Shown>();

  constructor(uniforms: ChunkUniforms, private readonly light: (x: number, y: number, z: number) => [number, number]) {
    this.material = createItemMaterial(uniforms);
    this.material.side = THREE.DoubleSide;
    this.group.add(this.beams.group);
  }

  /** `tick`: the server's when this was said. */
  set(list: readonly Drop[], tick: number, key: string): void {
    const now = performance.now(), here = new Set<string>();
    let beams = this.shown.size !== list.length;
    for (const d of list) {
      const k = `${key}:${d.n}`, s = this.shown.get(k);
      here.add(k);
      if (!s) {
        const crate = new THREE.Mesh(blockModel(AIRDROP_CRATE).geometry, this.material), cloth = new THREE.Mesh(this.cloth ??= parachute(), this.material);
        for (const o of [crate, cloth]) { o.frustumCulled = false; lightPerObject(o, () => this.light(Math.floor(o.position.x), Math.floor(o.position.y + 0.5), Math.floor(o.position.z))); this.group.add(o); }
        this.shown.set(k, { d, tick, at: now, crate, cloth, landed: d.state === 'falling' ? 0 : -1 });
        beams = true;
      } else {
        if (s.d.state !== d.state) { beams = true; if (d.state === 'landed') s.landed = now; }
        s.d = d;
      }
    }
    for (const [k, s] of this.shown) if (!here.has(k)) { this.group.remove(s.crate, s.cloth); this.shown.delete(k); beams = true; }
    if (beams) this.beams.set([...this.shown.values()].map(({ d }) => ({ x: d.x + 0.5, y: d.state === 'landed' ? d.y + 1 : d.y, z: d.z + 0.5, colour: BEAM[d.state] })));
  }

  update(x: number, z: number, time: number): void {
    this.group.visible = this.shown.size > 0;
    if (!this.group.visible) return;
    this.beams.update(x, z, time);
    const now = performance.now();
    for (const s of this.shown.values()) {
      const { d, crate, cloth } = s, t = s.tick + (now - s.at) / 50, left = Math.max(0, d.lands - t) / (d.lands - d.since), falling = d.state === 'falling';
      crate.visible = falling;
      const settled = s.landed > 0 ? (now - s.landed) / 1000 / SETTLES : 2;
      cloth.visible = falling || settled < 1;
      if (falling) {
        const y = d.y + d.high * left, sway = Math.sin(time * 1.3 + d.n) * 0.09, lean = Math.cos(time * 0.9 + d.n * 2) * 0.06;
        for (const o of [crate, cloth]) { o.rotation.set(lean, d.n * 1.3 + time * 0.12, sway, 'YXZ'); o.position.set(d.x + 0.5 - sway * 1.5, y + 0.5, d.z + 0.5 + lean * 1.5); o.scale.setScalar(1); }
      } else if (cloth.visible) {
        // The air goes out of it, and it comes down beside the crate.
        const f = settled * settled * (3 - 2 * settled);
        cloth.position.set(d.x + 0.5 + f * 1.2, d.y + 0.5 - f * 0.6, d.z + 0.5 + f * 0.7);
        cloth.rotation.z = f * 0.5;
        cloth.scale.set(1 - f * 0.35, Math.max(0.05, 1 - f), 1 - f * 0.35);
      }
    }
  }

  dispose(): void { this.beams.dispose(); this.cloth?.dispose(); this.material.dispose(); this.shown.clear(); }
}
