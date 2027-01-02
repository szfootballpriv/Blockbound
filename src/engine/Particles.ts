import * as THREE from 'three';
import { BLOCKS, FLUID_KIND, FLUID_WATER, IS_GRASS, type BlockDef } from '../world/blocks';
import { flatIcon, getItem } from '../inventory/items';
import { moveBody, type BlockSource, type Body } from '../player/physics';
import { FACE_NORTH, FACE_TILES, FACE_UP, tileIndex } from './tiles';
import { GAMMA_GLSL } from './materials';
import { ATLAS_GLSL, type ChunkUniforms } from './materials';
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
 * by the world light where it is.
 *
 * Sprite particles show a whole tile instead: smoke (vanilla SmokeParticle
 * and LargeSmoke: rises, slows and shrinks through 8 frames), flames
 * (FlameParticle: full-bright, shrinking) and lava embers (LavaParticle:
 * thrown up, falling, trailing smoke).
 *
 * All particles are drawn in one instanced draw call; their state lives in
 * flat typed arrays.
 */

/** Hard cap on live particles (vanilla caps at 16384; ours are cheaper to keep few). */
export const MAX_PARTICLES = 4096;

/** Biome tint at a block column for a tint kind (0xRRGGBB). */
export type TintProbe = (x: number, z: number, kind: BlockDef['tint']) => number;

const F = Float32Array;

/** Particle kinds (behaviour in tick, size in update). */
const TERRAIN = 0, SMOKE = 1, FLAME = 2, LAVA = 3, CRIT = 4, SWEEP = 5, HEART = 6, EFFECT = 7, DRIP = 8, GLYPH = 9, MOTE = 10, PORTAL = 11, BLAST = 12, PLUME = 13, BUBBLE = 14, SPARK = 15, MARK = 16, GUST = 40;
let GUST_BASE = -1, SMOKE_BASE = -1, BLAST_BASE = -1, FLAME_LAYER = -1, COPPER_FLAME = -1, LAVA_LAYER = -1, CRIT_LAYER = -1, SWEEP_BASE = -1, DAMAGE_LAYER = -1, HAPPY_LAYER = -1, HEART_LAYER = -1, ANGRY_LAYER = -1, EFFECT_BASE = -1;

export class Particles {
  readonly mesh: THREE.Mesh;
  private geometry: THREE.InstancedBufferGeometry;
  private material: THREE.ShaderMaterial;
  private count = 0;
  private x = new F(MAX_PARTICLES + 1); private y = new F(MAX_PARTICLES + 1); private z = new F(MAX_PARTICLES + 1);
  private px = new F(MAX_PARTICLES + 1); private py = new F(MAX_PARTICLES + 1); private pz = new F(MAX_PARTICLES + 1);
  private vx = new F(MAX_PARTICLES + 1); private vy = new F(MAX_PARTICLES + 1); private vz = new F(MAX_PARTICLES + 1);
  private age = new Int32Array(MAX_PARTICLES + 1); private life = new Int32Array(MAX_PARTICLES + 1);
  /** Collision box size (vanilla 0.2, scaled with the particle). */
  private box = new F(MAX_PARTICLES + 1);
  private kind = new Uint8Array(MAX_PARTICLES + 1);
  /** Gravity (vanilla Particle.gravity, applied as vy -= 0.04 * g) and drag per tick. */
  private grav = new F(MAX_PARTICLES + 1); private fric = new F(MAX_PARTICLES + 1);
  private back = new Uint8Array(MAX_PARTICLES + 1);
  /** The colour a spark of a firework turns to, or -1. */
  private fade = new Int32Array(MAX_PARTICLES + 1);
  /** Base half-size of sprite particles (their drawn size changes with age). */
  private size = new F(MAX_PARTICLES + 1);
  // Render attributes (one entry per particle instance).
  private aPos: THREE.InstancedBufferAttribute;
  private aSize: THREE.InstancedBufferAttribute;
  private aTex: THREE.InstancedBufferAttribute; // u0, v0, layer, window size (1/4 for fragments, 1 for sprites)
  private aColor: THREE.InstancedBufferAttribute;
  private aLight: THREE.InstancedBufferAttribute;
  private body: Body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: false };

  constructor(uniforms: ChunkUniforms, public world: BlockSource, private light: LightProbe, private tint: TintProbe) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const inst = (n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array((MAX_PARTICLES + 1) * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.aPos = inst(3); this.aSize = inst(1); this.aTex = inst(4); this.aColor = inst(3); this.aLight = inst(2);
    if (SMOKE_BASE < 0) {
      SMOKE_BASE = tileIndex('smoke_0'); GUST_BASE = tileIndex('gust_0'); BLAST_BASE = tileIndex('explosion_0'); FLAME_LAYER = tileIndex('flame'); COPPER_FLAME = tileIndex('copper_flame'); LAVA_LAYER = tileIndex('lava_spark');
      CRIT_LAYER = tileIndex('crit'); SWEEP_BASE = tileIndex('sweep_0'); DAMAGE_LAYER = tileIndex('damage'); HAPPY_LAYER = tileIndex('happy'); HEART_LAYER = tileIndex('heart'); ANGRY_LAYER = tileIndex('angry'); EFFECT_BASE = tileIndex('effect_0');
    }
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
        uAtlas: uniforms.uAtlas, uAtlasPack: uniforms.uAtlasPack, uFogColor: uniforms.uFogColor, uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar,
        uDaylight: uniforms.uDaylight, uGamma: uniforms.uGamma,
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    for (const name of ['blockBreak', 'blockHit', 'crumbs', 'explosion', 'flash', 'boom'] as const) {
      const show = (this[name] as (...a: unknown[]) => void).bind(this);
      (this as Record<string, unknown>)[name] = (...a: unknown[]) => { this.always = true; show(...a); this.always = false; };
    }
  }

  get liveCount(): number {
    return this.count;
  }

  /** How many the player wants to see (vanilla ParticleStatus). */
  amount: 'all' | 'decreased' | 'minimal' = 'all';
  /** True while what breaks or is hit flies apart: that is always shown. */
  private always = false;
  /** vanilla LevelRenderer.calculateParticleLevel: of fewer, a third is left out; of few, all. */
  /** Where the last one added is. */
  private newest = 0;
  private left(): boolean { return this.amount !== 'all' && !this.always && (this.amount === 'minimal' || Math.random() < 1 / 3); }

  /**
   * Add one particle and return its index. Velocity is randomised and
   * normalised as in vanilla's Particle(level, x, y, z, xa, ya, za).
   */
  private spawn(x: number, y: number, z: number, xa: number, ya: number, za: number, layer: number,
    r: number, g: number, b: number, size: number): number {
    // Past the cap, overwrite a random particle (they are all short-lived). One that is not
    // wanted goes to the place behind the last, where it is neither moved nor drawn.
    const i = this.left() ? MAX_PARTICLES : this.count < MAX_PARTICLES ? this.count++ : Math.floor(Math.random() * MAX_PARTICLES);
    this.newest = i;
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
    this.kind[i] = TERRAIN; this.grav[i] = 1; this.fric[i] = 0.98; this.size[i] = size;
    this.aSize.setX(i, size);
    // A random 4x4-texel window of the 16x16 texture (vanilla uo/vo in 0..3).
    this.aTex.setXYZW(i, Math.random() * 3 / 4, Math.random() * 3 / 4, layer, 0.25);
    this.aColor.setXYZ(i, r, g, b);
    const [sky, blk] = this.light(x, y, z);
    this.aLight.setXY(i, sky, blk);
    return i;
  }

  /** Texture layer and colour of a block's particles (vanilla "particle" texture). */
  private blockLook(def: BlockDef, x: number, z: number): { layer: number; r: number; g: number; b: number } {
    let layer: number;
    if (IS_GRASS[def.id]) layer = tileIndex('dirt');
    else if (def.renderType === 'bed') layer = tileIndex('bed_bottom'); // vanilla: the planks
    else if (def.renderType === 'cross' || def.renderType === 'flat' || def.renderType === 'vine' || def.renderType === 'torch' || def.renderType === 'seagrass') layer = FACE_TILES[def.id * 6 + FACE_UP];
    else layer = FACE_TILES[def.id * 6 + FACE_NORTH];
    // Terrain particles are 0.6 grey times the block's biome colour (grass blocks show plain dirt).
    let r = 0.6, g = 0.6, b = 0.6;
    if (def.tint !== 'none' && !IS_GRASS[def.id]) {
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

  /** Bits of a block that come out of one spot (vanilla BlockParticleOption without a push). */
  crumbs(x: number, y: number, z: number, blockId: number, n: number): void {
    const look = this.blockLook(BLOCKS[blockId], x, z);
    for (let i = 0; i < n; i++) this.spawn(x, y, z, 0, 0, 0, look.layer, look.r, look.g, look.b, 0.1 * (Math.random() * 0.5 + 0.5));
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
    const flat = flatIcon(item);
    if (item.icon && flat) layer = tileIndex(flat);
    else if (item.block !== null) layer = this.blockLook(BLOCKS[item.block], eye.x, eye.z).layer;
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

  /** What cannot be seen shows itself to whoever holds some (vanilla BlockMarker). */
  mark(x: number, y: number, z: number, tile: string): void {
    const i = this.sprite(MARK, x, y, z, 0, 0, 0, tileIndex(tile), 1, 0.5, 80, 0, 1, true);
    this.vx[i] = this.vy[i] = this.vz[i] = 0;
    this.box[i] = 0;
  }

  /** A whole-tile sprite particle with its own physics. */
  private sprite(kind: number, x: number, y: number, z: number, xa: number, ya: number, za: number, layer: number,
    grey: number, size: number, life: number, grav: number, fric: number, fullBright: boolean): number {
    const i = this.spawn(x, y, z, xa, ya, za, layer, grey, grey, grey, size);
    this.kind[i] = kind; this.grav[i] = grav; this.fric[i] = fric; this.size[i] = size;
    this.life[i] = Math.max(1, life);
    this.aTex.setXYZW(i, 0, 0, layer, 1);
    if (fullBright) this.aLight.setXY(i, 1, 1);
    return i;
  }

  /**
   * Smoke (vanilla SmokeParticle; `large` is LargeSmokeParticle, 2.5x):
   * dark grey, rises slowly, slows down and shrinks through 8 frames.
   */
  smoke(x: number, y: number, z: number, xa = 0, ya = 0, za = 0, large = false): void {
    const scale = large ? 2.5 : 1;
    const size = 0.1 * (Math.random() * 0.5 + 0.5) * 2 * 0.75 * scale;
    const life = Math.floor(Math.floor(8 / (Math.random() * 0.8 + 0.2)) * scale);
    const i = this.sprite(SMOKE, x, y, z, 0, 0, 0, SMOKE_BASE + 7, Math.random() * 0.3, size, life, -0.1, 0.96, false);
    // BaseAshSmokeParticle: the random start velocity damped to 10%, plus the given one.
    this.vx[i] = this.vx[i] * 0.1 + xa; this.vy[i] = (this.vy[i] - 0.1) * 0.1 + ya; this.vz[i] = this.vz[i] * 0.1 + za;
    this.box[i] = 0.1;
  }

  /** Smoke of a campfire, that rises for blocks (vanilla CampfireSmokeParticle); over hay (`signal`) three times as high. */
  plume(x: number, y: number, z: number, signal: boolean): void {
    const i = this.sprite(PLUME, x, y, z, 0, 0, 0, SMOKE_BASE + 7, 0.55 + Math.random() * 0.25, 0.3 * (Math.random() * 0.5 + 0.5), Math.floor(Math.random() * 50) + (signal ? 280 : 80), 0, 1, false);
    this.vx[i] = this.vz[i] = 0; this.vy[i] = 0.07 + Math.random() / 500;
    this.box[i] = 0;
  }

  /**
   * The puff a mob leaves when its body vanishes (vanilla POOF, an
   * ExplodeParticle): light grey smoke that drifts with the given motion.
   */
  poof(x: number, y: number, z: number, xa = 0, ya = 0, za = 0): void {
    const size = 0.1 * (Math.random() * Math.random() * 6 + 1);
    const life = Math.floor(16 / (Math.random() * 0.8 + 0.2)) + 2;
    const i = this.sprite(SMOKE, x, y, z, 0, 0, 0, SMOKE_BASE + 7, Math.random() * 0.3 + 0.7, size, life, -0.1, 0.9, false);
    this.vx[i] = xa + (Math.random() * 2 - 1) * 0.05;
    this.vy[i] = ya + (Math.random() * 2 - 1) * 0.05;
    this.vz[i] = za + (Math.random() * 2 - 1) * 0.05;
    this.box[i] = 0.1;
  }

  /**
   * Critical-hit sparks (vanilla CritParticle via a tracking emitter): shot
   * out of the target's box, slowing quickly and falling a little.
   */
  crit(x: number, y: number, z: number, xa: number, ya: number, za: number, damage = false): void {
    const size = 0.1 * 0.75 * (damage ? 1 : 1);
    const life = Math.max(1, Math.floor(6 / (Math.random() * 0.8 + 0.6)));
    const grey = Math.random() * 0.3 + 0.6;
    const i = this.sprite(CRIT, x, y, z, 0, 0, 0, damage ? DAMAGE_LAYER : CRIT_LAYER, damage ? 1 : grey, size * 1.5, life, 0.5, 0.7, false);
    // vanilla: the random start motion is damped to 10% and the emitter's added on top.
    this.vx[i] = this.vx[i] * 0.1 + xa * 0.4;
    this.vy[i] = this.vy[i] * 0.1 + ya * 0.4;
    this.vz[i] = this.vz[i] * 0.1 + za * 0.4;
    if (!damage) this.aColor.setXYZ(i, grey, grey * 0.96, grey * 0.8);
    this.box[i] = 0.05;
  }

  /** The sword's sweep arc (vanilla SweepAttackParticle): a big full-bright slash, 4 frames. */
  sweep(x: number, y: number, z: number): void {
    const grey = Math.random() * 0.4 + 0.6;
    const i = this.sprite(SWEEP, x, y, z, 0, 0, 0, SWEEP_BASE, grey, 1, 4, 0, 0, true);
    this.vx[i] = 0; this.vy[i] = 0; this.vz[i] = 0;
    this.box[i] = 0;
  }

  /**
   * A growth sparkle (vanilla HAPPY_VILLAGER, a SuspendedTownParticle):
   * full-bright green, drifting up slowly and shrinking away.
   */
  happy(x: number, y: number, z: number): void {
    const size = 0.1 * (Math.random() * 0.5 + 0.5) * 2.6;
    const life = Math.floor(8 / (Math.random() * 0.8 + 0.2)) + 4;
    const i = this.sprite(CRIT, x, y, z, 0, 0, 0, HAPPY_LAYER, 1, size, life, -0.02, 0.9, true);
    this.vx[i] = (Math.random() - 0.5) * 0.02;
    this.vy[i] = Math.random() * 0.02 + 0.01;
    this.vz[i] = (Math.random() - 0.5) * 0.02;
    const g = 0.75 + Math.random() * 0.25;
    this.aColor.setXYZ(i, 0.35 * g, 1 * g, 0.4 * g);
    this.box[i] = 0;
  }

  /**
   * A love heart (vanilla HeartParticle): floats up briskly, slows with
   * friction 0.86 and swells in over its first frames; 16 ticks.
   */
  heart(x: number, y: number, z: number, xa = 0, ya = 0, za = 0): number {
    const size = 0.1 * (Math.random() * 0.5 + 0.5) * 2 * 1.5 * 0.75;
    const i = this.sprite(HEART, x, y, z, 0, 0, 0, HEART_LAYER, 1, size, 16, 0, 0.86, false);
    this.vx[i] = this.vx[i] * 0.01 + xa;
    this.vy[i] = this.vy[i] * 0.01 + ya + 0.1;
    this.vz[i] = this.vz[i] * 0.01 + za;
    this.box[i] = 0;
    return i;
  }

  /** A speck of redstone in the air (vanilla DustParticle): it hangs, thins out and glows as much as the place does. */
  dust(x: number, y: number, z: number, colour = 0xff0000, scale = 1): void {
    const r = Math.random, k = r() * 0.4 + 0.6, tone = (v: number) => ((v & 255) / 255) * (r() * 0.2 + 0.8) * k;
    const i = this.sprite(SMOKE, x, y, z, 0, 0, 0, SMOKE_BASE + 7, 1, 0.1 * (r() * 0.5 + 0.5) * 2 * 0.75 * scale, Math.max(1, Math.floor(8 / (r() * 0.8 + 0.2) * scale)), 0, 0.96, false);
    this.aColor.setXYZ(i, tone(colour >> 16), tone(colour >> 8), tone(colour));
    this.vx[i] *= 0.1; this.vy[i] = (this.vy[i] - 0.1) * 0.1; this.vz[i] *= 0.1;
    this.box[i] = 0.1;
  }

  /** A note off a jukebox in any colour there is (vanilla NoteParticle); off a note block in the colour of its note (`k`, 0 to 1). */
  note(x: number, y: number, z: number, k = Math.random()): void {
    const i = this.heart(x, y, z), hue = (o: number) => Math.max(0, Math.sin((k + o) * Math.PI * 2) * 0.65 + 0.35);
    this.aTex.setXYZW(i, 0, 0, tileIndex('note'), 1);
    this.aColor.setXYZ(i, hue(0), hue(1 / 3), hue(2 / 3));
  }

  /** Displeasure (vanilla ANGRY_VILLAGER, a heart in all but its picture): a little thundercloud popping up. */
  angry(x: number, y: number, z: number): void {
    const i = this.heart(x, y + 0.5, z);
    this.aTex.setXYZW(i, 0, 0, ANGRY_LAYER, 1);
  }

  /**
   * A status-effect swirl (vanilla SpellParticle, ENTITY_EFFECT) in the
   * effect's colour: drifts up and slows (gravity -0.1, friction 0.96),
   * passes through blocks and winds down from the full swirl to a spark.
   * `still` damps its sideways drift (vanilla: no motion given, as for arrows).
   */
  effect(x: number, y: number, z: number, colour: number, still = false): number {
    const size = 0.1 * (Math.random() * 0.5 + 0.5) * 2 * 0.75;
    const life = Math.floor(8 / (Math.random() * 0.8 + 0.2));
    const i = this.sprite(EFFECT, x, y, z, 0.5 - Math.random(), 1, 0.5 - Math.random(), EFFECT_BASE + 7, 1, size, life, -0.1, 0.96, false);
    this.vy[i] *= 0.2;
    if (still) { this.vx[i] *= 0.1; this.vz[i] *= 0.1; }
    this.aColor.setXYZ(i, ((colour >> 16) & 255) / 255, ((colour >> 8) & 255) / 255, (colour & 255) / 255);
    this.box[i] = 0;
    return i;
  }

  /** A sign drifting from a bookshelf (dx, dy, dz away) down into the book at (x, y, z) (vanilla ENCHANT, a FlyTowardsPositionParticle). */
  glyph(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    const i = this.sprite(GLYPH, x + dx, y + dy, z + dz, 0, 0, 0, 0, 1, 0.1 * (Math.random() * 0.5 + 0.2), 30 + Math.floor(Math.random() * 10), 0, 0, true);
    const n = Math.floor(Math.random() * 16), k = Math.random() * 0.6 + 0.4;
    this.aTex.setXYZW(i, (n % 2) / 2, (n >> 1) % 2 ? 0 : 0.5, tileIndex('rune_0') + (n >> 2), 0.5);
    this.aColor.setXYZ(i, 0.9 * k, 0.9 * k, k);
    // Its way is fixed: velocity holds the whole of it, and the fields it has no other use for hold where it ends.
    this.vx[i] = dx; this.vy[i] = dy; this.vz[i] = dz;
    this.grav[i] = x; this.fric[i] = y; this.box[i] = z;
  }

  /** A splash potion bursts: a ring of swirls in its colour thrown outwards (vanilla level event 2002). */
  splash(x: number, y: number, z: number, colour: number): void {
    for (let n = 0; n < 100; n++) {
      const d = Math.random() * 4, a = Math.random() * Math.PI * 2, k = 0.75 + Math.random() * 0.25;
      const c = [16, 8, 0].reduce((v, s) => v | (Math.min(255, Math.round(((colour >> s) & 255) * k)) << s), 0);
      const i = this.effect(x + Math.cos(a) * d * 0.1, y + 0.3, z + Math.sin(a) * d * 0.1, c);
      this.vx[i] = Math.cos(a) * d * 0.09;
      this.vy[i] = (0.01 + Math.random() * 0.5) * 0.35;
      this.vz[i] = Math.sin(a) * d * 0.09;
    }
  }

  /**
   * What drifts in the air of the Nether (vanilla AshParticle, WhiteAshParticle
   * and SuspendedParticle): ash sinking slowly through the haze, and spores
   * that hang in it or trickle down.
   */
  mote(kind: 'ash' | 'white_ash' | 'crimson_spore' | 'warped_spore' | 'spore', x: number, y: number, z: number): void {
    const r = Math.random, ash = kind === 'ash' || kind === 'white_ash';
    const life = Math.floor((ash ? 20 : 16) / (r() * 0.8 + 0.2)) + (ash ? 10 : 24);
    const i = this.sprite(MOTE, x, y, z, 0, 0, 0, SMOKE_BASE + 1 + Math.floor(r() * 2), 1, (kind === 'white_ash' ? 0.075 : 0.055) * (r() * 0.6 + 0.7), life, 0, 1, false);
    const g = () => r() + r() + r() - 1.5;
    if (ash) { this.vx[i] = (r() - 0.5) * 0.06; this.vy[i] = -0.012 - r() * 0.03; this.vz[i] = (r() - 0.5) * 0.06; }
    else { this.vx[i] = g() * 0.012; this.vy[i] = kind === 'spore' ? -0.012 - r() * 0.02 : kind === 'warped_spore' ? -r() * r() * 0.09 : g() * 0.004; this.vz[i] = g() * 0.012; }
    const s = r();
    if (kind === 'ash') this.aColor.setXYZ(i, 0.3 + s * 0.25, 0.3 + s * 0.25, 0.3 + s * 0.27);
    else if (kind === 'white_ash') this.aColor.setXYZ(i, 0.73 + s * 0.2, 0.69 + s * 0.2, 0.76 + s * 0.2);
    else if (kind === 'spore') this.aColor.setXYZ(i, 0.32 + s * 0.12, 0.5 + s * 0.18, 0.22);
    else if (kind === 'crimson_spore') this.aColor.setXYZ(i, 0.9, 0.3 + s * 0.15, 0.4 + s * 0.15);
    else this.aColor.setXYZ(i, 0.1 + s * 0.1, 0.45 + s * 0.35, 0.5 + s * 0.3);
    this.box[i] = 0;
  }

  /** Violet sparks drawn into a portal, or anything that came through one (vanilla PortalParticle): from (dx, dy, dz) off they fall in on (x, y, z). */
  portal(x: number, y: number, z: number, dx: number, dy: number, dz: number, back = false): void {
    const k = Math.random() * 0.6 + 0.4;
    const i = this.sprite(PORTAL, x, y, z, 0, 0, 0, SMOKE_BASE + 1 + Math.floor(Math.random() * 6), 1, 0.1 * (Math.random() * 0.2 + 0.5), 40 + Math.floor(Math.random() * 10), 0, 0, true);
    this.aColor.setXYZ(i, k * 0.9, k * 0.3, k);
    this.vx[i] = dx; this.vy[i] = dy; this.vz[i] = dz;
    this.grav[i] = x; this.fric[i] = y; this.box[i] = z;
    this.back[i] = back ? 1 : 0;
  }

  /** A bubble in water (vanilla BubbleColumnUpParticle and WaterCurrentDownParticle): up it hurries, down it goes round and round; at the surface it is gone. */
  bubble(x: number, y: number, z: number, down = false): void {
    const r = Math.random, life = down ? Math.floor(r() * 60) + 30 : Math.floor(40 / (r() * 0.8 + 0.2));
    const i = this.sprite(BUBBLE, x, y, z, 0, 0, 0, tileIndex('bubble'), 1, 0.1 * (r() * 0.5 + 0.5) * (r() * 0.6 + 0.4), life, 0, 1, false);
    this.vx[i] = (r() - 0.5) * 0.02; this.vz[i] = (r() - 0.5) * 0.02; this.vy[i] = down ? -0.05 : 0.04 + r() * 0.02;
    this.back[i] = down ? 1 : 0; this.box[i] = 0; this.grav[i] = r() * 6.28;
  }

  /** Souls stirred up by quick feet (vanilla SOUL, a RisingParticle). */
  soul(x: number, y: number, z: number, dx: number, dz: number): void {
    const r = Math.random, i = this.sprite(MOTE, x, y, z, 0, 0, 0, tileIndex('soul'), 1, 0.15 + r() * 0.05, Math.floor(8 / (r() * 0.8 + 0.2)) + 14, 0, 1, true);
    this.vx[i] = dx + (r() - 0.5) * 0.02; this.vy[i] = 0.05 + r() * 0.03; this.vz[i] = dz + (r() - 0.5) * 0.02; this.box[i] = 0;
  }

  /** What a dragon breathes out (vanilla DragonBreathParticle): violet puffs that spread along the ground. */
  breath(x: number, y: number, z: number, xa = 0, ya = 0, za = 0): void {
    const r = Math.random, i = this.sprite(SMOKE, x, y, z, 0, 0, 0, SMOKE_BASE + 7, 1, 0.1 * (r() * 0.5 + 0.5) * 2 * 0.85, Math.floor(20 / (r() * 0.8 + 0.2)), 0, 0.96, true);
    this.aColor.setXYZ(i, 0.72 + r() * 0.16, 0.02 + r() * 0.08, 0.82 + r() * 0.16);
    this.vx[i] = xa; this.vy[i] = ya; this.vz[i] = za;
    this.box[i] = 0.05;
  }
  /** Green and gold out of a totem of undying (vanilla TotemParticle). */
  totem(x: number, y: number, z: number, xa: number, ya: number, za: number): void {
    const r = Math.random, i = this.sprite(SMOKE, x, y, z, 0, 0, 0, SMOKE_BASE + 7, 1, 0.12 * (r() * 0.5 + 0.5), 60 + Math.floor(r() * 12), 1.25, 0.6, true);
    if (r() < 0.25) this.aColor.setXYZ(i, 0.6 + r() * 0.2, 0.6 + r() * 0.3, r() * 0.2); else this.aColor.setXYZ(i, 0.1 + r() * 0.2, 0.4 + r() * 0.3, r() * 0.2);
    this.vx[i] = xa; this.vy[i] = ya; this.vz[i] = za; this.box[i] = 0.05;
  }
  /** A white spark that hangs in the air, sinks and goes out (vanilla EndRodParticle). */
  rod(x: number, y: number, z: number, xa = 0, ya = 0, za = 0): void {
    const r = Math.random, i = this.sprite(MOTE, x, y, z, 0, 0, 0, SMOKE_BASE + 1 + Math.floor(r() * 2), 1, 0.055 + r() * 0.03, 40 + Math.floor(r() * 12), 0, 1, true);
    this.aColor.setXYZ(i, 0.97, 0.95, 0.9);
    this.vx[i] = xa; this.vy[i] = ya - 0.004; this.vz[i] = za; this.box[i] = 0;
  }

  /** A spark of a firework (vanilla FireworkParticles.SparkParticle): it slows, sinks a little and dies away; with a trail it leaves others behind, and one that twinkles goes on and off at the end. */
  spark(x: number, y: number, z: number, xa: number, ya: number, za: number, colour: number, o: { trail?: boolean; twinkle?: boolean; fade?: number } = {}): number {
    const i = this.sprite(SPARK, x, y, z, 0, 0, 0, SMOKE_BASE + 4, 1, 0.15, 48 + Math.floor(Math.random() * 12), 0.1, 0.91, true);
    const c = (n: number) => (colour >> n & 255) / 255 * 1.2 + 0.04; // (they shine)
    this.aColor.setXYZ(i, c(16), c(8), c(0));
    this.vx[i] = xa; this.vy[i] = ya; this.vz[i] = za; this.box[i] = 0;
    this.back[i] = (o.trail ? 1 : 0) | (o.twinkle ? 2 : 0); this.fade[i] = o.fade ?? -1;
    return i;
  }
  /** The light in the middle of a firework, for a moment. */
  flash(x: number, y: number, z: number, colour: number): void {
    const i = this.spark(x, y, z, 0, 0, 0, colour);
    this.life[i] = 5; this.size[i] = 1.6; this.back[i] = 4;
    for (const [a, k] of [[this.aColor, 0.45]] as const) a.setXYZ(i, a.getX(i) + (1 - a.getX(i)) * k, a.getY(i) + (1 - a.getY(i)) * k, a.getZ(i) + (1 - a.getZ(i)) * k);
  }

  /** A glowing drop that gathers under a block and lets go (vanilla DripParticle: lava, and the tears of crying obsidian). */
  spray(x: number, y: number, z: number, xa: number, ya: number, za: number): void {
    this.drip(x, y, z, 0.62, 0.78, 1);
    const i = this.newest;
    this.vx[i] = xa; this.vy[i] = ya; this.vz[i] = za;
  }
  /** White breath and fine spray, blown up and hanging a moment before it sinks. */
  mist(x: number, y: number, z: number, xa: number, ya: number, za: number, size: number): void {
    const i = this.sprite(SMOKE, x, y, z, 0, 0, 0, SMOKE_BASE + 7, 1, size, 44 + Math.floor(Math.random() * 34), 0.1, 0.88, false);
    this.vx[i] = xa; this.vy[i] = ya; this.vz[i] = za; this.box[i] = 0;
    this.aColor.setXYZ(i, 0.86, 0.96, 1.12); // (the sun's own light is warm)
  }
  drip(x: number, y: number, z: number, red: number, green: number, blue: number): void {
    const i = this.sprite(DRIP, x, y, z, 0, 0, 0, SMOKE_BASE + 2, 1, 0.045, 60 + Math.floor(Math.random() * 40), 0, 0.98, true);
    this.vx[i] = this.vy[i] = this.vz[i] = 0; this.box[i] = 0.05;
    this.aColor.setXYZ(i, red, green, blue);
  }

  /** Crumbs of an item breaking in the world (vanilla ItemParticle: a thrown egg breaking). */
  itemCrumbs(itemId: string, x: number, y: number, z: number, count: number): void {
    const item = getItem(itemId);
    const flat = item ? flatIcon(item) : null;
    if (!flat) return;
    const layer = tileIndex(flat);
    for (let n = 0; n < count; n++) {
      const i = this.spawn(x, y, z, 0, 0, 0, layer, 1, 1, 1, 0.1 * (Math.random() * 0.5 + 0.5));
      this.vx[i] = (Math.random() - 0.5) * 0.08;
      this.vy[i] = (Math.random() - 0.5) * 0.08;
      this.vz[i] = (Math.random() - 0.5) * 0.08;
    }
  }

  /** A flame (vanilla FlameParticle): full-bright, drifts and shrinks. `hue`: true for that of souls. */
  flame(x: number, y: number, z: number, xa = 0, ya = 0, za = 0, hue: boolean | 'copper' = false, small = false): void {
    const size = 0.1 * (Math.random() * 0.5 + 0.5) * 2 * 0.5 * (small ? 0.5 : 1);
    const life = Math.floor(8 / (Math.random() * 0.8 + 0.2)) + 4;
    const i = this.sprite(FLAME, x, y, z, 0, 0, 0, hue === 'copper' ? COPPER_FLAME : hue ? FLAME_LAYER + 2 : FLAME_LAYER, 1, size, life, 0, 0.96, true);
    this.vx[i] = this.vx[i] * 0.01 + xa; this.vy[i] = (this.vy[i] - 0.1) * 0.01 + ya; this.vz[i] = this.vz[i] * 0.01 + za;
    this.box[i] = 0.05;
  }

  /**
   * Honey dripping off a full hive (vanilla DripParticle honey: it hangs,
   * then falls), or a drop of nectar from a bee.
   */
  honey(x: number, y: number, z: number, hangs = true): void {
    const size = 0.1 * (Math.random() * 0.5 + 0.5) * 0.8;
    const i = this.spawn(x, y, z, 0, 0, 0, tileIndex('honeycomb_block'), 1, 1, 1, size);
    this.vx[i] = this.vy[i] = this.vz[i] = 0;
    this.kind[i] = hangs ? DRIP : TERRAIN;
    this.aTex.setXYZW(i, 0.31, 0.06, tileIndex('honeycomb_block'), 0.06);
    if (!hangs) this.aColor.setXYZ(i, 1, 1.25, 1.6);
    this.box[i] = 0.05;
    this.grav[i] = hangs ? 0 : 0.15; this.fric[i] = 0.98;
    this.life[i] = hangs ? 60 + Math.floor(Math.random() * 40) : 24 + Math.floor(Math.random() * 40);
    this.size[i] = size;
  }

  /** A lava ember (vanilla LavaParticle): popped up out of lava, falls, trails smoke. */
  lavaPop(x: number, y: number, z: number): void {
    const size = 0.1 * (Math.random() * 0.5 + 0.5) * 2 * (Math.random() * 2 + 0.2) * 0.5;
    const life = Math.floor(16 / (Math.random() * 0.8 + 0.2));
    const i = this.sprite(LAVA, x, y, z, 0, 0, 0, LAVA_LAYER, 1, size, life, 0.75, 0.999, true);
    this.vx[i] *= 0.8; this.vz[i] *= 0.8;
    this.vy[i] = Math.random() * 0.4 + 0.05;
    this.box[i] = 0.1;
  }

  /** Blasts still going off (vanilla HugeExplosionSeedParticle: eight ticks of clouds). */
  private blasts: { x: number; y: number; z: number; age: number; r: number }[] = [];

  /** An explosion: clouds of white fire bursting one after another, and smoke flung out of what it broke. */
  explosion(x: number, y: number, z: number, power: number, broke: boolean): void {
    if (broke && power >= 2) this.blasts.push({ x, y, z, age: 0, r: Math.min(4, power) });
    else this.cloud(x, y, z, 1.6, 1);
    const n = Math.round(16 * power);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u), out = Math.random() ** 0.5 * power;
      const dx = s * Math.cos(a), dy = u, dz = s * Math.sin(a), k = 0.5 / (out / power + 0.1) * (Math.random() * Math.random() + 0.3) * 0.5;
      if (i & 1) this.poof(x + dx * out * 0.6, y + dy * out * 0.6, z + dz * out * 0.6, dx * k, dy * k, dz * k);
      else this.smoke(x + dx * out, y + dy * out, z + dz * out, dx * k * 0.5, dy * k * 0.5, dz * k * 0.5, i % 4 === 0);
    }
  }
  private cloud(x: number, y: number, z: number, size: number, grey = Math.random() * 0.4 + 0.6): void {
    this.sprite(BLAST, x, y, z, 0, 0, 0, BLAST_BASE, grey, size, 6 + Math.floor(Math.random() * 4), 0, 0, true);
  }

  /** Bursts of wind still going on (vanilla GustSeedParticle). */
  private gusts: { x: number; y: number; z: number; r: number; left: number }[] = [];
  /** A whirl of air (vanilla GustParticle); small ones trail behind a ball of wind and a breeze. */
  whirl(x: number, y: number, z: number, size: number, xa = 0, ya = 0, za = 0): void {
    const i = this.sprite(GUST, x, y, z, 0, 0, 0, GUST_BASE, 0.85 + Math.random() * 0.15, size, 9 + Math.floor(Math.random() * 5), GUST_BASE, 8, false);
    this.vx[i] = xa; this.vy[i] = ya; this.vz[i] = za;
    this.box[i] = 0;
  }
  /** Pictures `tile`_0 … that follow one another where it hangs or drifts, by their own light. */
  private reel(first: number, frames: number, x: number, y: number, z: number, size: number, life: number, xa = 0, ya = 0, za = 0): void {
    const i = this.sprite(GUST, x, y, z, 0, 0, 0, first, 1, size, life, first, frames, true);
    this.vx[i] = xa; this.vy[i] = ya; this.vz[i] = za;
    this.box[i] = 0;
  }
  /** One ring of a warden's shout (vanilla SonicBoomParticle). */
  boom(x: number, y: number, z: number): void { this.reel(tileIndex('sonic_boom_0'), 8, x, y, z, 1.5, 16); }
  /** Something heard, on its way to what heard it (vanilla VibrationSignalParticle). */
  word(x: number, y: number, z: number, tx: number, ty: number, tz: number, ticks: number): void { this.reel(tileIndex('vibration'), 1, x, y, z, 0.3, ticks, (tx - x) / ticks, (ty - y) / ticks, (tz - z) / ticks); }
  /** Rings that rise one after the other over a shrieker (vanilla ShriekParticle: ten, five ticks apart). */
  shriek(x: number, y: number, z: number): void { this.shrieks.push({ x, y, z, age: 0 }); }
  private shrieks: { x: number; y: number; z: number; age: number }[] = [];
  /** A burst of wind `r` blocks wide. */
  gust(x: number, y: number, z: number, r: number): void {
    this.gusts.push({ x, y, z, r, left: r > 2 ? 6 : 3 });
    for (let i = 0; i < 6 + r * 5; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 0.9 - 0.2, v = 0.12 + Math.random() * 0.1 * r;
      this.poof(x, y, z, Math.cos(a) * v, u * v, Math.sin(a) * v);
    }
  }

  /** Once per client tick: vanilla Particle.tick (gravity 0.04, drag 0.98, ground friction 0.7). */
  tick(): void {
    const b = this.body;
    if (this.gusts.length) this.gusts = this.gusts.filter((e) => {
      const g = () => (Math.random() - Math.random()) * e.r * 0.6;
      for (let i = 0; i < 2; i++) this.whirl(e.x + g(), e.y + g(), e.z + g(), 0.55 + Math.min(1, e.r * 0.25));
      return --e.left > 0;
    });
    if (this.shrieks.length) this.shrieks = this.shrieks.filter((e) => { if (e.age % 5 === 0) this.reel(tileIndex('shriek_0'), 4, e.x, e.y, e.z, 0.85, 30, 0, 0.1, 0); return ++e.age < 50; });
    if (this.blasts.length) this.blasts = this.blasts.filter((e) => {
      const g = () => (Math.random() - Math.random()) * e.r;
      for (let i = 0; i < 9; i++) this.cloud(e.x + g(), e.y + g(), e.z + g(), 1.55 * (1 - 0.5 * e.age / 8) + 0.3);
      return ++e.age < 8;
    });
    for (let i = 0; i < this.count; i++) {
      if (++this.age[i] >= this.life[i]) {
        this.removeAt(i);
        i--;
        continue;
      }
      this.px[i] = this.x[i]; this.py[i] = this.y[i]; this.pz[i] = this.z[i];
      const kind = this.kind[i];
      if (kind === SMOKE) {
        // Sprite from age: the big puff first, shrinking to a wisp (vanilla smoke.json lists generic_7..0).
        this.aTex.setZ(i, SMOKE_BASE + 7 - Math.floor(this.age[i] * 7 / this.life[i]));
      } else if (kind === EFFECT) {
        // vanilla setSpriteFromAge over effect_7..effect_0, and no collisions (hasPhysics false).
        this.aTex.setZ(i, EFFECT_BASE + 7 - Math.floor(this.age[i] * 7 / this.life[i]));
        this.vy[i] -= 0.04 * this.grav[i];
        this.x[i] += this.vx[i]; this.y[i] += this.vy[i]; this.z[i] += this.vz[i];
        this.vx[i] *= this.fric[i]; this.vy[i] *= this.fric[i]; this.vz[i] *= this.fric[i];
        if ((this.age[i] & 3) === 0) { const [sky, blk] = this.light(this.x[i], this.y[i], this.z[i]); this.aLight.setXY(i, sky, blk); }
        continue;
      } else if (kind === GLYPH) {
        const left = 1 - this.age[i] / this.life[i], fall = (1 - left) ** 4;
        this.x[i] = this.grav[i] + this.vx[i] * left; this.y[i] = this.fric[i] + this.vy[i] * left - fall * 1.2; this.z[i] = this.box[i] + this.vz[i] * left;
        continue;
      } else if (kind === SPARK) {
        const age = this.age[i], life = this.life[i], f = this.fade[i], c = this.aColor;
        if (f >= 0 && age > life / 2) c.setXYZ(i, c.getX(i) + ((f >> 16 & 255) / 255 - c.getX(i)) * 0.2, c.getY(i) + ((f >> 8 & 255) / 255 - c.getY(i)) * 0.2, c.getZ(i) + ((f & 255) / 255 - c.getZ(i)) * 0.2);
        this.vy[i] -= 0.04 * this.grav[i];
        this.x[i] += this.vx[i]; this.y[i] += this.vy[i]; this.z[i] += this.vz[i];
        this.vx[i] *= this.fric[i]; this.vy[i] *= this.fric[i]; this.vz[i] *= this.fric[i];
        if (this.back[i] & 1 && age < life / 2 && (age + life) % 2 === 0) {
          const j = this.spark(this.x[i], this.y[i], this.z[i], 0, 0, 0, 0, { twinkle: (this.back[i] & 2) !== 0, fade: f });
          if (j !== i) { c.setXYZ(j, c.getX(i), c.getY(i), c.getZ(i)); this.life[j] = Math.ceil(this.life[j] / 2); this.age[j] = Math.floor(this.life[j] / 2); }
        }
        continue;
      } else if (kind === PLUME) {
        this.vx[i] += Math.random() / 5000 * (Math.random() < 0.5 ? 1 : -1); this.vz[i] += Math.random() / 5000 * (Math.random() < 0.5 ? 1 : -1);
        this.x[i] += this.vx[i]; this.y[i] += this.vy[i]; this.z[i] += this.vz[i];
        this.aTex.setZ(i, SMOKE_BASE + Math.max(3, Math.min(7, Math.floor((this.life[i] - this.age[i]) / 8) + 3)));
        if ((this.age[i] & 7) === 0) { const [sky, blk] = this.light(this.x[i], this.y[i], this.z[i]); this.aLight.setXY(i, sky, blk); }
        continue;
      } else if (kind === MOTE) {
        this.x[i] += this.vx[i]; this.y[i] += this.vy[i]; this.z[i] += this.vz[i];
        if ((this.age[i] & 7) === 0) { const [sky, blk] = this.light(this.x[i], this.y[i], this.z[i]); this.aLight.setXY(i, sky, blk); }
        continue;
      } else if (kind === BUBBLE) {
        if (this.back[i]) { const a = this.grav[i] += 0.08 * 4; this.vx[i] = Math.cos(a) * 0.045; this.vz[i] = Math.sin(a) * 0.045; }
        else { this.vy[i] = Math.min(0.32, this.vy[i] + 0.012); this.vx[i] *= 0.9; this.vz[i] *= 0.9; }
        this.x[i] += this.vx[i]; this.y[i] += this.vy[i]; this.z[i] += this.vz[i];
        if (FLUID_KIND[this.world.getBlockOr(Math.floor(this.x[i]), Math.floor(this.y[i] + 0.12), Math.floor(this.z[i]), 0)] !== FLUID_WATER) this.age[i] = this.life[i];
        if ((this.age[i] & 7) === 0) { const [sky, blk] = this.light(this.x[i], this.y[i], this.z[i]); this.aLight.setXY(i, sky, blk); }
        continue;
      } else if (kind === PORTAL) {
        // vanilla: fast at first, then easing in; `back` runs it the other way (REVERSE_PORTAL).
        const t = this.age[i] / this.life[i], f = this.back[i] ? t : 1 + t - 2 * t * t;
        this.x[i] = this.grav[i] + this.vx[i] * f; this.y[i] = this.fric[i] + this.vy[i] * f + (this.back[i] ? 0 : 1 - t); this.z[i] = this.box[i] + this.vz[i] * f;
        continue;
      } else if (kind === GUST) {
        // (grav and fric: the first of its pictures, and how many there are.)
        this.aTex.setZ(i, this.grav[i] + Math.min(this.fric[i] - 1, Math.floor(this.age[i] * this.fric[i] / this.life[i])));
        this.x[i] += this.vx[i]; this.y[i] += this.vy[i]; this.z[i] += this.vz[i];
        continue;
      } else if (kind === BLAST) {
        this.aTex.setZ(i, BLAST_BASE + Math.min(7, Math.floor(this.age[i] * 8 / this.life[i])));
        continue;
      } else if (kind === SWEEP) {
        this.aTex.setZ(i, SWEEP_BASE + Math.min(3, Math.floor(this.age[i] * 4 / this.life[i])));
        continue; // it hangs in the air
      } else if (kind === DRIP) {
        // It swells for a second or two before it lets go.
        if (this.grav[i] === 0) { if (this.age[i] < 40) continue; this.grav[i] = 0.4; }
      } else if (kind === LAVA && Math.random() > this.age[i] / this.life[i]) {
        this.smoke(this.x[i], this.y[i], this.z[i], this.vx[i], this.vy[i], this.vz[i]);
      }
      this.vy[i] -= 0.04 * this.grav[i];
      const s = this.box[i];
      b.x = this.x[i]; b.y = this.y[i]; b.z = this.z[i];
      b.vx = this.vx[i]; b.vy = this.vy[i]; b.vz = this.vz[i];
      const { hitY } = moveBody(b, s / 2, s, this.world, b.vx, b.vy, b.vz);
      this.x[i] = b.x; this.y[i] = b.y; this.z[i] = b.z;
      const f = this.fric[i];
      const fr = b.onGround ? f * 0.7 : f;
      this.vx[i] = b.vx * fr; this.vz[i] = b.vz * fr;
      // Smoke that hits a ceiling spreads out sideways (vanilla speedUpWhenYMotionIsBlocked).
      if (hitY && (kind === SMOKE || kind === HEART) && this.vy[i] > 0) { this.vx[i] *= 1.1; this.vz[i] *= 1.1; }
      this.vy[i] = (hitY ? 0 : this.vy[i]) * f;
      if (kind !== FLAME && kind !== LAVA && (this.age[i] & 3) === 0) {
        const [sky, blk] = this.light(this.x[i], this.y[i] + s / 2, this.z[i]);
        this.aLight.setXY(i, sky, blk);
      }
    }
  }

  /** How large a spark is seen: twinkling ones not at all now and then. */
  private shining(i: number, t: number): number {
    const age = this.age[i], life = this.life[i];
    if (this.back[i] & 4) return Math.sin(Math.min(1, t + 0.15) * Math.PI);
    if (this.back[i] & 2 && age >= life / 3 && Math.floor((age + life) / 3) % 2 !== 0) return 0;
    return t < 0.5 ? 1 : (1 - t) * 2 * 0.8 + 0.2 * (1 - t);
  }

  /** Swap-remove particle i with the last one. */
  private removeAt(i: number): void {
    const last = --this.count;
    if (i === last) return;
    this.x[i] = this.x[last]; this.y[i] = this.y[last]; this.z[i] = this.z[last];
    this.px[i] = this.px[last]; this.py[i] = this.py[last]; this.pz[i] = this.pz[last];
    this.vx[i] = this.vx[last]; this.vy[i] = this.vy[last]; this.vz[i] = this.vz[last];
    this.age[i] = this.age[last]; this.life[i] = this.life[last]; this.box[i] = this.box[last];
    this.fade[i] = this.fade[last]; this.back[i] = this.back[last]; this.kind[i] = this.kind[last]; this.grav[i] = this.grav[last]; this.fric[i] = this.fric[last]; this.size[i] = this.size[last];
    this.aSize.setX(i, this.aSize.getX(last));
    this.aTex.setXYZW(i, this.aTex.getX(last), this.aTex.getY(last), this.aTex.getZ(last), this.aTex.getW(last));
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
    const sz = this.aSize.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const kind = this.kind[i];
      if (kind !== TERRAIN) {
        const t = (this.age[i] + a) / this.life[i];
        // Smoke swells in over its first frames; flames and embers shrink as they die.
        sz[i] = this.size[i] * (kind === SPARK ? this.shining(i, t) : kind === PLUME ? Math.min(1, 0.5 + t * 6, (this.life[i] - this.age[i] - a) / 30) : kind === MOTE ? Math.min(1, t * 8, (1 - t) * 8) : kind === PORTAL ? 1 - (1 - Math.min(1, t + 0.15)) ** 2 : kind === SMOKE || kind === HEART ? Math.min(1, t * 32) : kind === FLAME ? 1 - t * t * 0.5 : kind === SWEEP || kind === BLAST || kind === EFFECT || kind === GLYPH || kind === BUBBLE || kind === MARK ? 1 : kind === DRIP ? Math.min(1, 0.4 + (this.age[i] + a) / 60) : kind === CRIT ? 1 - t * 0.5 : 1 - t * t);
      }
      // The collision box's bottom is at y; the quad is centred on the box.
      p[i * 3] = this.px[i] + (this.x[i] - this.px[i]) * a;
      p[i * 3 + 1] = this.py[i] + (this.y[i] - this.py[i]) * a + (this.kind[i] === GLYPH || this.kind[i] === PORTAL ? 0 : this.box[i] / 2);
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
in vec4 iTex;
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
  // A window of the tile starting at iTex.xy, iTex.w wide (1/4 for fragments, all of it for
  // sprites). Layers are stored bottom row first, so v grows upwards like the quad.
  vUv = vec3(iTex.xy + (position.xy * 0.5 + 0.5) * iTex.w, iTex.z);
  vColor = iColor;
  vLight = iLight;
  vFogDepth = length(mv.xyz);
}`;

const FRAG = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uAtlas;
${ATLAS_GLSL}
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
  vec4 c = textureLod(uAtlas, atlasAt(vUv), 0.0);
  if (c.a < 0.1) discard;
  vec2 l = vec2(vLight.x * uDaylight, vLight.y);
  vec2 b = l / (4.0 - 3.0 * l);
  ${GAMMA_GLSL}
  vec3 lightCol = max(vec3(b.x), vec3(b.y) * vec3(1.0, 0.93, 0.82));
  vec3 col = c.rgb * vColor * mix(vec3(0.06), vec3(1.0), lightCol);
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
  outColor = vec4(mix(col, uFogColor, fog), 1.0);
}`;
