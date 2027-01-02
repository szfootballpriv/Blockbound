import * as THREE from 'three';
import { sectionBottom } from '../world/constants';
import type { World } from '../world/World';
import type { Chunk } from '../world/Chunk';
import { BEACON } from '../world/blocks';
import { beaconBeam, beaconLevels, type BeamPart } from '../world/beacon';

/** How far up a beam goes on past the top of the world (vanilla: 2048), and how often it is looked at anew (ticks). */
const ON = 1024, EVERY = 20;

interface Lit { x: number; y: number; z: number; parts: BeamPart[] | null; key: string; meshes: THREE.Mesh[] }

/**
 * The beams of beacons (vanilla BeaconRenderer): a core that turns, 6.4
 * sixteenths across, in a shine of 8, a length for each colour the glass
 * over it gives. Whether one shines at all is seen from the world itself.
 */
export class BeaconBeams {
  readonly group = new THREE.Group();
  private uniforms = { uTime: { value: 0 } };
  private geometry = new THREE.BufferGeometry();
  private beacons = new Map<string, Lit>();
  private deaf: (() => void)[] = [];
  private world!: World;
  private ticks = 0;

  constructor(world: World) {
    const at: number[] = [], shine: number[] = [], side: number[] = [];
    // (The shine first: what is nearer and does not hide goes over it.)
    for (const [r, s] of [[0.2, 0], [0.25, 1]] as const) {
      const c = s ? [[-r, -r], [r, -r], [r, r], [-r, r]] : [[0, -r], [r, 0], [0, r], [-r, 0]];
      for (let i = 0; i < 4; i++) {
        const [ax, az] = c[i], [bx, bz] = c[(i + 1) % 4];
        for (const [x, y, z, u] of [[ax, 0, az, 0], [bx, 0, bz, 1], [bx, 1, bz, 1], [ax, 0, az, 0], [bx, 1, bz, 1], [ax, 1, az, 0]]) { at.push(x, y, z); shine.push(s); side.push(u); }
      }
    }
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    this.geometry.setAttribute('shine', new THREE.Float32BufferAttribute(shine, 1));
    this.geometry.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
    this.setWorld(world);
  }

  /** Look for them in this world from now on. */
  setWorld(world: World): void {
    for (const f of this.deaf) f();
    for (const k of [...this.beacons.keys()]) this.drop(k);
    this.world = world;
    const scan = (c: Chunk) => c.sections.forEach((s, si) => {
      if (!s || !s.includes(BEACON)) return;
      for (let i = 0; i < s.length; i++) if (s[i] === BEACON) this.add(c.cx * 16 + (i & 15), sectionBottom(si) + (i >> 8), c.cz * 16 + (i >> 4 & 15));
    });
    this.deaf = [world.onChunkAdded(scan), world.onChunkRemoved((c) => { for (const [k, b] of this.beacons) if (b.x >> 4 === c.cx && b.z >> 4 === c.cz) this.drop(k); }),
      world.onBlockChanged(({ x, y, z, prev, id }) => { if (id === BEACON) this.add(x, y, z); else if (prev === BEACON) this.drop(`${x},${y},${z}`); })];
    for (const c of world.allChunks()) scan(c);
  }
  get shining(): number { let n = 0; for (const b of this.beacons.values()) if (b.parts) n++; return n; }

  private add(x: number, y: number, z: number): void {
    const k = `${x},${y},${z}`;
    if (!this.beacons.has(k)) this.beacons.set(k, { x, y, z, parts: null, key: '', meshes: [] });
  }
  private drop(k: string): void {
    const b = this.beacons.get(k);
    if (!b) return;
    this.bare(b);
    this.beacons.delete(k);
  }
  private bare(b: Lit): void { for (const m of b.meshes) { this.group.remove(m); (m.material as THREE.Material).dispose(); } b.meshes = []; }

  /** Once a tick. */
  tick(): void {
    this.ticks++;
    let n = 0;
    for (const b of this.beacons.values()) {
      if ((this.ticks + n++ * 7) % EVERY) continue;
      const parts = beaconLevels(this.world, b.x, b.y, b.z) ? beaconBeam(this.world, b.x, b.y, b.z) : null, key = JSON.stringify(parts);
      if (key === b.key) continue;
      b.key = key; b.parts = parts;
      this.bare(b);
      parts?.forEach((p, i) => b.meshes.push(this.length(b, p, i === parts.length - 1)));
    }
  }

  private length(b: Lit, p: BeamPart, last: boolean): THREE.Mesh {
    const high = (last ? p.y1 + ON : p.y1) - p.y0, m = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uniforms.uTime, uColour: { value: new THREE.Color().setRGB((p.colour >> 16) / 255, (p.colour >> 8 & 255) / 255, (p.colour & 255) / 255) }, uHigh: { value: high }, uFrom: { value: p.y0 - b.y } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `
        attribute float shine; attribute float side;
        uniform float uTime; uniform float uHigh; uniform float uFrom;
        varying float vShine; varying float vUp; varying float vSide;
        void main() {
          vShine = shine; vSide = side; vUp = uFrom + position.y * uHigh;
          float a = shine > 0.5 ? 0.0 : uTime * 0.7853982, c = cos(a), s = sin(a);
          vec3 p = vec3(position.x * c - position.z * s, position.y * uHigh, position.x * s + position.z * c);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uColour;
        varying float vShine; varying float vUp; varying float vSide;
        float chance(vec2 p) { return fract(sin(dot(p, vec2(41.7, 289.3))) * 43758.5); }
        void main() {
          float up = floor((vUp - uTime * 4.0) * 8.0), across = floor(vSide * 8.0);
          float streak = chance(vec2(across, floor(up / 3.0))) * 0.5 + chance(vec2(across, up)) * 0.5;
          if (vShine > 0.5) gl_FragColor = vec4(uColour, 0.125);
          else gl_FragColor = vec4(mix(uColour, vec3(1.0), 0.18 + 0.5 * streak), 0.72 + 0.28 * streak);
        }`,
    });
    const mesh = new THREE.Mesh(this.geometry, m);
    mesh.position.set(b.x + 0.5, p.y0, b.z + 0.5);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    this.group.add(mesh);
    return mesh;
  }

  update(time: number): void { this.uniforms.uTime.value = time % 1024; }

  dispose(): void { for (const f of this.deaf) f(); for (const k of [...this.beacons.keys()]) this.drop(k); this.geometry.dispose(); }
}
