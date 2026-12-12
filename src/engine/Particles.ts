import * as THREE from 'three';
import { BLOCKS, GRASS_BLOCK, type BlockDef } from '../world/blocks';
import { getItem } from '../inventory/items';
import { moveBody, type BlockSource, type Body } from '../player/physics';
import { FACE_NORTH, FACE_TILES, FACE_UP, tileIndex } from './tiles';
import type { ChunkUniforms } from './materials';
import type { LightProbe } from './ItemEntities';

/**
 * Block and item particles, following vanilla's TerrainParticle and
 * BreakingItemParticle:
 *
 * - breaking a block bursts a 4x4x4 grid of fragments of its texture;
 * - every tick spent mining chips a small fragment off the hit face;
 * - eating sprays crumbs of the food; a breaking tool shatters.
 *
 * Each fragment shows a random 4x4-texel window of the source texture as a
 * camera-facing square, falls with gravity, collides with blocks and is lit
 * by the world light where it is. All particles are drawn in one instanced
 * draw call; their state lives in flat typed arrays.
 */

/** Hard cap on live particles (vanilla caps at 16384; ours are cheaper to keep few). */
export const MAX_PARTICLES = 4096;

/** Biome tint at a block column for a tint kind (0xRRGGBB). */
export type TintProbe = (x: number, z: number, kind: BlockDef['tint']) => number;

const F = Float32Array;

export class Particles {
  readonly mesh: THREE.Mesh;
  private geometry: THREE.InstancedBufferGeometry;
  private material: THREE.ShaderMaterial;
  private count = 0;
  private x = new F(MAX_PARTICLES); private y = new F(MAX_PARTICLES); private z = new F(MAX_PARTICLES);
  private px = new F(MAX_PARTICLES); private py = new F(MAX_PARTICLES); private pz = new F(MAX_PARTICLES);
  private vx = new F(MAX_PARTICLES); private vy = new F(MAX_PARTICLES); private vz = new F(MAX_PARTICLES);
  private age = new Int32Array(MAX_PARTICLES); private life = new Int32Array(MAX_PARTICLES);
  /** Collision box size (vanilla 0.2, scaled with the particle). */
  private box = new F(MAX_PARTICLES);
  // Render attributes (one entry per particle instance).
  private aPos: THREE.InstancedBufferAttribute;
  private aSize: THREE.InstancedBufferAttribute;
  private aTex: THREE.InstancedBufferAttribute; // u0, v0, layer
  private aColor: THREE.InstancedBufferAttribute;
  private aLight: THREE.InstancedBufferAttribute;
  private body: Body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: false };

  constructor(uniforms: ChunkUniforms, private world: BlockSource, private light: LightProbe, private tint: TintProbe) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const inst = (n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PARTICLES * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.aPos = inst(3); this.aSize = inst(1); this.aTex = inst(3); this.aColor = inst(3); this.aLight = inst(2);
    g.setAttribute('iPos', this.aPos);
    g.setAttribute('iSize', this.aSize);
    g.setAttribute('iTex', this.aTex);
    g.setAttribute('iColor', this.aColor);
    g.setAttribute('iLight', this.aLight);
    g.instanceCount = 0;
    this.geometry = g;
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uAtlas: uniforms.uAtlas, uFogColor: uniforms.uFogColor, uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar,
        uDaylight: uniforms.uDaylight, uGamma: uniforms.uGamma,
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  get liveCount(): number {
    return this.count;
  }

  /**
   * Add one particle and return its index. Velocity is randomised and
   * normalised as in vanilla's Particle(level, x, y, z, xa, ya, za).
   */
  private spawn(x: number, y: number, z: number, xa: number, ya: number, za: number, layer: number,
    r: number, g: number, b: number, size: number): number {
    // Past the cap, overwrite a random particle (they are all short-lived).
    const i = this.count < MAX_PARTICLES ? this.count++ : Math.floor(Math.random() * MAX_PARTICLES);
    let vx = xa + (Math.random() * 2 - 1) * 0.4;
    let vy = ya + (Math.random() * 2 - 1) * 0.4;
    let vz = za + (Math.random() * 2 - 1) * 0.4;
    const speed = (Math.random() + Math.random() + 1) * 0.15;
    const len = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
    vx = vx / len * speed * 0.4; vy = vy / len * speed * 0.4 + 0.1; vz = vz / len * speed * 0.4;
    this.x[i] = this.px[i] = x; this.y[i] = this.py[i] = y; this.z[i] = this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.age[i] = 0;
    this.life[i] = Math.floor(4 / (Math.random() * 0.9 + 0.1));
    this.box[i] = 0.2;
    this.aSize.setX(i, size);
    // A random 4x4-texel window of the 16x16 texture (vanilla uo/vo in 0..3).
    this.aTex.setXYZ(i, Math.random() * 3 / 4, Math.random() * 3 / 4, layer);
    this.aColor.setXYZ(i, r, g, b);
    const [sky, blk] = this.light(x, y, z);
    this.aLight.setXY(i, sky, blk);
    return i;
  }

  /** Texture layer and colour of a block's particles (vanilla "particle" texture). */
  private blockLook(def: BlockDef, x: number, z: number): { layer: number; r: number; g: number; b: number } {
    let layer: number;
    if (def.id === GRASS_BLOCK) layer = tileIndex('dirt');
    else if (def.renderType === 'cross' || def.renderType === 'flat' || def.renderType === 'vine') layer = FACE_TILES[def.id * 6 + FACE_UP];
    else layer = FACE_TILES[def.id * 6 + FACE_NORTH];
    // Terrain particles are 0.6 grey times the block's biome colour (grass blocks show plain dirt).
    let r = 0.6, g = 0.6, b = 0.6;
    if (def.tint !== 'none' && def.id !== GRASS_BLOCK) {
      const c = this.tint(Math.floor(x), Math.floor(z), def.tint);
      r *= ((c >> 16) & 255) / 255; g *= ((c >> 8) & 255) / 255; b *= (c & 255) / 255;
    }
    return { layer, r, g, b };
  }

  /** A block was destroyed: vanilla ParticleEngine.destroy (a grid of fragments over its shape). */
  blockBreak(x: number, y: number, z: number, blockId: number): void {
    const def = BLOCKS[blockId];
    if (!def || def.id === 0 || def.fluid) return;
    const look = this.blockLook(def, x, z);
    const bb = def.selectionBox ?? [0, 0, 0, 1, 1, 1];
    const sx = bb[3] - bb[0], sy = bb[4] - bb[1], sz = bb[5] - bb[2];
    const nx = Math.max(2, Math.ceil(sx / 0.25)), ny = Math.max(2, Math.ceil(sy / 0.25)), nz = Math.max(2, Math.ceil(sz / 0.25));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      const fx = (i + 0.5) / nx, fy = (j + 0.5) / ny, fz = (k + 0.5) / nz;
      const size = 0.1 * (Math.random() * 0.5 + 0.5); // vanilla quadSize 0.2 * (0.5..1), halved for terrain
      this.spawn(x + fx * sx + bb[0], y + fy * sy + bb[1], z + fz * sz + bb[2], fx - 0.5, fy - 0.5, fz - 0.5,
        look.layer, look.r, look.g, look.b, size);
    }
  }

  /** One tick of mining: a small chip off the face being hit (vanilla ParticleEngine.crack). */
  blockHit(x: number, y: number, z: number, blockId: number, face: number): void {
    const def = BLOCKS[blockId];
    if (!def || def.id === 0) return;
    const bb = def.selectionBox ?? [0, 0, 0, 1, 1, 1];
    const look = this.blockLook(def, x, z);
    let px = x + Math.random() * Math.max(0, bb[3] - bb[0] - 0.2) + 0.1 + bb[0];
    let py = y + Math.random() * Math.max(0, bb[4] - bb[1] - 0.2) + 0.1 + bb[1];
    let pz = z + Math.random() * Math.max(0, bb[5] - bb[2] - 0.2) + 0.1 + bb[2];
    // Faces: 0 east, 1 west, 2 up, 3 down, 4 south, 5 north.
    switch (face) {
      case 0: px = x + bb[3] + 0.1; break;
      case 1: px = x + bb[0] - 0.1; break;
      case 2: py = y + bb[4] + 0.1; break;
      case 3: py = y + bb[1] - 0.1; break;
      case 4: pz = z + bb[5] + 0.1; break;
      case 5: pz = z + bb[2] - 0.1; break;
    }
    const size = 0.1 * (Math.random() * 0.5 + 0.5) * 0.6;
    const i = this.spawn(px, py, pz, 0, 0, 0, look.layer, look.r, look.g, look.b, size);
    // setPower(0.2).scale(0.6)
    this.vx[i] *= 0.2; this.vy[i] = (this.vy[i] - 0.1) * 0.2 + 0.1; this.vz[i] *= 0.2;
    this.box[i] = 0.2 * 0.6;
  }

  /**
   * Item fragments in front of the eyes (eating, a tool breaking): vanilla
   * LivingEntity.spawnItemParticles. `fwd`, `right` and `up` are the view axes.
   */
  itemBurst(itemId: string, count: number, eye: THREE.Vector3, fwd: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3): void {
    const item = getItem(itemId);
    if (!item) return;
    let layer: number;
    if (item.block !== null) layer = this.blockLook(BLOCKS[item.block], eye.x, eye.z).layer;
    else if (item.icon) layer = tileIndex(item.icon);
    else return;
    for (let n = 0; n < count; n++) {
      // Velocity: a little sideways scatter and upwards, in view space.
      const vs = (Math.random() - 0.5) * 0.1, vu = Math.random() * 0.1 + 0.1;
      // Position: 0.6 in front of the eyes, a little below them.
      const ps = (Math.random() - 0.5) * 0.3, pu = -Math.random() * 0.6 - 0.3;
      const i = this.spawn(
        eye.x + right.x * ps + up.x * pu + fwd.x * 0.6,
        eye.y + right.y * ps + up.y * pu + fwd.y * 0.6,
        eye.z + right.z * ps + up.z * pu + fwd.z * 0.6,
        0, 0, 0, layer, 1, 1, 1, 0.1 * (Math.random() * 0.5 + 0.5));
      // BreakingItemParticle: own random velocity damped to 10%, plus the given one.
      this.vx[i] = this.vx[i] * 0.1 + right.x * vs + up.x * vu;
      this.vy[i] = this.vy[i] * 0.1 + right.y * vs + up.y * vu + 0.05;
      this.vz[i] = this.vz[i] * 0.1 + right.z * vs + up.z * vu;
    }
  }

  /** Once per client tick: vanilla Particle.tick (gravity 0.04, drag 0.98, ground friction 0.7). */
  tick(): void {
    const b = this.body;
    for (let i = 0; i < this.count; i++) {
      if (++this.age[i] >= this.life[i]) {
        this.removeAt(i);
        i--;
        continue;
      }
      this.px[i] = this.x[i]; this.py[i] = this.y[i]; this.pz[i] = this.z[i];
      this.vy[i] -= 0.04;
      const s = this.box[i];
      b.x = this.x[i]; b.y = this.y[i]; b.z = this.z[i];
      b.vx = this.vx[i]; b.vy = this.vy[i]; b.vz = this.vz[i];
      const { hitY } = moveBody(b, s / 2, s, this.world, b.vx, b.vy, b.vz);
      this.x[i] = b.x; this.y[i] = b.y; this.z[i] = b.z;
      const fr = b.onGround ? 0.98 * 0.7 : 0.98;
      this.vx[i] = b.vx * fr; this.vz[i] = b.vz * fr;
      this.vy[i] = (hitY ? 0 : this.vy[i]) * 0.98;
      if ((this.age[i] & 3) === 0) {
        const [sky, blk] = this.light(this.x[i], this.y[i] + s / 2, this.z[i]);
        this.aLight.setXY(i, sky, blk);
      }
    }
  }

  /** Swap-remove particle i with the last one. */
  private removeAt(i: number): void {
    const last = --this.count;
    if (i === last) return;
    this.x[i] = this.x[last]; this.y[i] = this.y[last]; this.z[i] = this.z[last];
    this.px[i] = this.px[last]; this.py[i] = this.py[last]; this.pz[i] = this.pz[last];
    this.vx[i] = this.vx[last]; this.vy[i] = this.vy[last]; this.vz[i] = this.vz[last];
    this.age[i] = this.age[last]; this.life[i] = this.life[last]; this.box[i] = this.box[last];
    this.aSize.setX(i, this.aSize.getX(last));
    this.aTex.setXYZ(i, this.aTex.getX(last), this.aTex.getY(last), this.aTex.getZ(last));
    this.aColor.setXYZ(i, this.aColor.getX(last), this.aColor.getY(last), this.aColor.getZ(last));
    this.aLight.setXY(i, this.aLight.getX(last), this.aLight.getY(last));
  }

  /** Per frame: interpolated positions into the instance buffer. `a` is the tick fraction. */
  update(a: number): void {
    const n = this.count;
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    const p = this.aPos.array as Float32Array;
    for (let i = 0; i < n; i++) {
      // The collision box's bottom is at y; the quad is centred on the box.
      p[i * 3] = this.px[i] + (this.x[i] - this.px[i]) * a;
      p[i * 3 + 1] = this.py[i] + (this.y[i] - this.py[i]) * a + this.box[i] / 2;
      p[i * 3 + 2] = this.pz[i] + (this.z[i] - this.pz[i]) * a;
    }
    for (const attr of [this.aPos, this.aSize, this.aTex, this.aColor, this.aLight]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, n * attr.itemSize);
      attr.needsUpdate = true;
    }
  }

  clear(): void {
    this.count = 0;
    this.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

const VERT = /* glsl */ `
in vec3 iPos;
in float iSize;
in vec3 iTex;
in vec3 iColor;
in vec2 iLight;
out vec3 vUv;
out vec3 vColor;
out vec2 vLight;
out float vFogDepth;
void main() {
  // Camera-facing square of half-size iSize around iPos.
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  mv.xy += position.xy * iSize;
  gl_Position = projectionMatrix * mv;
  // A quarter-size window of the tile starting at iTex.xy (atlas rows go down).
  vUv = vec3(iTex.xy + vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5) * 0.25, iTex.z);
  vColor = iColor;
  vLight = iLight;
  vFogDepth = length(mv.xyz);
}`;

const FRAG = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uAtlas;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uDaylight;
uniform float uGamma;
in vec3 vUv;
in vec3 vColor;
in vec2 vLight;
in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  // Base level only: tiny quads would otherwise sample blurry mips.
  vec4 c = textureLod(uAtlas, vUv, 0.0);
  if (c.a < 0.1) discard;
  vec2 l = vec2(vLight.x * uDaylight, vLight.y);
  vec2 b = l / (4.0 - 3.0 * l);
  b = mix(b, 1.0 - pow(1.0 - b, vec2(4.0)), uGamma);
  vec3 lightCol = max(vec3(b.x), vec3(b.y) * vec3(1.0, 0.93, 0.82));
  vec3 col = c.rgb * vColor * mix(vec3(0.06), vec3(1.0), lightCol);
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
  outColor = vec4(mix(col, uFogColor, fog), 1.0);
}`;
