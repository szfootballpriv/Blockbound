import * as THREE from 'three';
import type { MobEvent, MobState } from '../../game/protocol';
import { MOBS, MOB_AGGRESSIVE, MOB_CLIMBING, MOB_ON_FIRE, MOB_SHEARED, type MobType } from '../../mobs/defs';
import type { ChunkUniforms } from '../materials';
import type { LightProbe } from '../ItemEntities';
import { buildModel, Pose, poseMatrices, type BuiltModel, type ModelDef } from './model';
import { CHICKEN, COW, PIG, SHEEP, WOOL_TINTS } from './animals';
import { COLLISION, BEDROCK } from '../../world/blocks';
import type { BlockSource } from '../../player/physics';

const MAX_BONES = 16;
const DEG = Math.PI / 180;

/** Vanilla shadow radius per renderer (EntityRenderer.shadowRadius). */
const SHADOW_RADIUS: Record<MobType, number> = { pig: 0.7, cow: 0.7, sheep: 0.7, chicken: 0.3, zombie: 0.5, spider: 0.8, skeleton: 0.5 };

const VERT = /* glsl */ `
uniform mat4 uBones[${MAX_BONES}];
uniform float uHideWool;
in float bone;
in float wool;
out vec2 vUv;
out float vWool;
out float vShade;
out float vFogDepth;
void main() {
  if (wool > 0.5 && uHideWool > 0.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  mat4 b = uBones[int(bone + 0.5)];
  vec4 mv = viewMatrix * modelMatrix * (b * vec4(position, 1.0));
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vWool = wool;
  // Vanilla entity lighting: two fixed lights from above plus ambient.
  vec3 n = normalize(mat3(modelMatrix) * (mat3(b) * normal));
  vec3 l0 = normalize(vec3(0.2, 1.0, -0.7));
  vec3 l1 = normalize(vec3(-0.2, 1.0, 0.7));
  vShade = min(1.0, 0.4 + 0.6 * (max(dot(n, l0), 0.0) + max(dot(n, l1), 0.0)));
  vFogDepth = length(mv.xyz);
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSkin;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uDaylight;
uniform float uGamma;
uniform vec2 uLight;
uniform vec3 uTint;
uniform float uHurt;
in vec2 vUv;
in float vWool;
in float vShade;
in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  vec4 c = texture(uSkin, vUv);
  if (c.a < 0.5) discard;
  if (vWool > 0.5) c.rgb *= uTint;
  // Hurt and dying: a red overlay mixed in before lighting (vanilla OverlayTexture, 30% red).
  c.rgb = mix(c.rgb, vec3(1.0, 0.0, 0.0), uHurt * 0.3);
  vec2 l = vec2(uLight.x * uDaylight, uLight.y);
  vec2 b = l / (4.0 - 3.0 * l);
  b = mix(b, 1.0 - pow(1.0 - b, vec2(4.0)), uGamma);
  vec3 lightCol = max(vec3(b.x), vec3(b.y) * vec3(1.0, 0.93, 0.82));
  vec3 col = c.rgb * vShade * mix(vec3(0.06), vec3(1.0), lightCol);
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
  outColor = vec4(mix(col, uFogColor, fog), 1.0);
}`;

const SHADOW_VERT = /* glsl */ `
in vec4 iShadow; // x, y, z, radius
in float iAlpha;
out vec2 vP;
out float vA;
out float vFogDepth;
void main() {
  vP = position.xz;
  vA = iAlpha;
  vec3 w = iShadow.xyz + vec3(position.x * iShadow.w, 0.0, position.z * iShadow.w);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  vFogDepth = length(mv.xyz);
}`;

const SHADOW_FRAG = /* glsl */ `
precision highp float;
uniform float uFogNear;
uniform float uFogFar;
in vec2 vP;
in float vA;
in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  float d = length(vP);
  if (d > 1.0) discard;
  // A soft disc, darkest in the middle, faded in fog.
  float a = vA * (1.0 - smoothstep(0.45, 1.0, d)) * (1.0 - smoothstep(uFogNear, uFogFar, vFogDepth));
  outColor = vec4(0.0, 0.0, 0.0, a);
}`;

interface Replica {
  id: number;
  type: MobType;
  /** Server positions at the previous and the latest tick. */
  px: number; py: number; pz: number;
  x: number; y: number; z: number;
  pyaw: number; yaw: number;
  phead: number; head: number;
  ppitch: number; pitch: number;
  flags: number;
  colour: number;
  hurtTime: number;
  /** Ticks into the death animation (0 = alive). */
  deathTime: number;
  dying: boolean;
  /** Vanilla WalkAnimationState: position along the cycle and swing amount. */
  walkPos: number;
  walkSpeed: number;
  walkSpeedOld: number;
  /** Sheep grazing animation (vanilla eatAnimationTick, 40 down to 0). */
  eat: number;
  /** Arm swing of an attacking monster (ticks). */
  attack: number;
  /** Chicken wing flapping (vanilla flap, flapSpeed, flapping). */
  flap: number; oFlap: number; flapSpeed: number; oFlapSpeed: number; flapping: number;
  onGround: boolean;
  age: number;
  light: [number, number];
  /** Footstep tracking (vanilla moveDist / nextStep). */
  moveDist: number;
  nextStep: number;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  pose: Pose;
  bones: Float32Array;
}

interface TypeAssets {
  model: BuiltModel;
  material: THREE.ShaderMaterial;
}

const MODELS: Partial<Record<MobType, ModelDef>> = { pig: PIG, cow: COW, sheep: SHEEP, chicken: CHICKEN };

/** Linear interpolation of angles the short way round. */
function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/**
 * Client replica of the mobs the server tracks for this player: positions
 * and head turns interpolated between ticks, the vanilla walk cycle from
 * the distance moved, head look, grazing, wing flapping, the red hurt flash
 * and the fall-over death, plus round shadows on the ground beneath them.
 * Each mob is one draw call (its parts are posed in the vertex shader).
 */
export class MobRenderer {
  readonly group = new THREE.Group();
  private mobs = new Map<number, Replica>();
  private assets = new Map<MobType, TypeAssets>();
  private shadowMesh: THREE.Mesh;
  private shadowGeo: THREE.InstancedBufferGeometry;
  private aShadow: THREE.InstancedBufferAttribute;
  private aAlpha: THREE.InstancedBufferAttribute;
  private shadowCap = 64;
  /** Sounds and particles the renderer leaves to the game. */
  onStep: ((type: MobType, x: number, y: number, z: number) => void) | null = null;
  onPoof: ((x: number, y: number, z: number, width: number, height: number) => void) | null = null;
  /** Shadows on/off (vanilla "Entity Shadows"). */
  shadows = true;

  constructor(private uniforms: ChunkUniforms, private light: LightProbe, private world: BlockSource) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    this.aShadow = new THREE.InstancedBufferAttribute(new Float32Array(this.shadowCap * 4), 4);
    this.aAlpha = new THREE.InstancedBufferAttribute(new Float32Array(this.shadowCap), 1);
    this.aShadow.setUsage(THREE.DynamicDrawUsage);
    this.aAlpha.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iShadow', this.aShadow);
    g.setAttribute('iAlpha', this.aAlpha);
    g.instanceCount = 0;
    this.shadowGeo = g;
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar },
      vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    });
    this.shadowMesh = new THREE.Mesh(g, mat);
    this.shadowMesh.frustumCulled = false;
    this.shadowMesh.renderOrder = 1;
    this.group.add(this.shadowMesh);
  }

  get count(): number {
    return this.mobs.size;
  }

  private assetsFor(type: MobType): TypeAssets | null {
    const hit = this.assets.get(type);
    if (hit) return hit;
    const def = MODELS[type];
    if (!def) return null;
    const model = buildModel(def);
    // Room for poses and the death roll beyond the rest shape.
    model.geometry.boundingSphere!.radius += 0.75;
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uSkin: { value: model.texture },
        uFogColor: this.uniforms.uFogColor, uFogNear: this.uniforms.uFogNear, uFogFar: this.uniforms.uFogFar,
        uDaylight: this.uniforms.uDaylight, uGamma: this.uniforms.uGamma,
        uLight: { value: new THREE.Vector2(1, 0) }, uTint: { value: new THREE.Color(1, 1, 1) }, uHurt: { value: 0 },
        uHideWool: { value: 0 }, uBones: { value: new Float32Array(MAX_BONES * 16) },
      },
      vertexShader: VERT, fragmentShader: FRAG,
    });
    const a = { model, material };
    this.assets.set(type, a);
    return a;
  }

  add(s: MobState): void {
    const old = this.mobs.get(s.id);
    if (old) { this.drop(old); }
    const a = this.assetsFor(s.mob);
    if (!a) return;
    // Each mob gets its own uniforms (bones, light, flash) on a clone sharing the program and skin.
    const material = a.material.clone();
    material.uniforms.uSkin = a.material.uniforms.uSkin;
    for (const k of ['uFogColor', 'uFogNear', 'uFogFar', 'uDaylight', 'uGamma'] as const) material.uniforms[k] = a.material.uniforms[k];
    material.uniforms.uBones = { value: new Float32Array(MAX_BONES * 16) };
    const mesh = new THREE.Mesh(a.model.geometry, material);
    mesh.matrixAutoUpdate = false;
    const r: Replica = {
      id: s.id, type: s.mob, px: s.x, py: s.y, pz: s.z, x: s.x, y: s.y, z: s.z,
      pyaw: s.yaw, yaw: s.yaw, phead: s.headYaw, head: s.headYaw, ppitch: s.pitch, pitch: s.pitch,
      flags: s.flags, colour: s.colour ?? 0, hurtTime: 0, deathTime: s.deathTime, dying: s.deathTime > 0,
      walkPos: 0, walkSpeed: 0, walkSpeedOld: 0, eat: 0, attack: 0,
      flap: 0, oFlap: 0, flapSpeed: 0, oFlapSpeed: 0, flapping: 1, onGround: true, age: 0, light: this.light(s.x, s.y + 0.5, s.z),
      moveDist: 0, nextStep: 1, mesh, material, pose: new Pose(a.model), bones: material.uniforms.uBones.value as Float32Array,
    };
    const tint = WOOL_TINTS[r.colour] ?? WOOL_TINTS[0];
    (material.uniforms.uTint.value as THREE.Color).setRGB(tint[0] / 255, tint[1] / 255, tint[2] / 255);
    this.mobs.set(s.id, r);
    this.group.add(mesh);
  }

  /** Apply a server move batch: [id, x, y, z, yaw, headYaw, pitch, ...]. */
  moves(data: number[]): void {
    for (let i = 0; i + 6 < data.length; i += 7) {
      const r = this.mobs.get(data[i]);
      if (!r) continue;
      r.x = data[i + 1]; r.y = data[i + 2]; r.z = data[i + 3];
      r.yaw = data[i + 4]; r.head = data[i + 5]; r.pitch = data[i + 6];
    }
  }

  setFlags(id: number, flags: number): void {
    const r = this.mobs.get(id);
    if (r) r.flags = flags;
  }

  event(id: number, ev: MobEvent): void {
    const r = this.mobs.get(id);
    if (!r) return;
    switch (ev) {
      case 'hurt': r.hurtTime = 10; break;
      case 'death': r.dying = true; r.deathTime = 0; r.hurtTime = 10; break;
      case 'eatGrass': r.eat = 40; break;
      case 'attack': r.attack = 10; break;
    }
  }

  /** Where a mob is now (for sounds and particles), or null. */
  positionOf(id: number): { x: number; y: number; z: number; type: MobType } | null {
    const r = this.mobs.get(id);
    return r ? { x: r.x, y: r.y, z: r.z, type: r.type } : null;
  }

  remove(ids: number[]): void {
    for (const id of ids) {
      const r = this.mobs.get(id);
      if (!r) continue;
      // A body that finished dying vanishes in a puff of smoke (vanilla entity event 60).
      if (r.dying) this.onPoof?.(r.x, r.y, r.z, MOBS[r.type].width, MOBS[r.type].height);
      this.drop(r);
    }
  }

  private drop(r: Replica): void {
    this.group.remove(r.mesh);
    r.material.dispose();
    this.mobs.delete(r.id);
  }

  /**
   * The mob the ray from (ox, oy, oz) along (dx, dy, dz) hits first within
   * `reach` (vanilla ProjectileUtil.getEntityHitResult on the boxes), or null.
   */
  pick(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number): { id: number; distance: number } | null {
    let best: { id: number; distance: number } | null = null;
    for (const r of this.mobs.values()) {
      if (r.dying) continue;
      const d = MOBS[r.type];
      const h = d.width / 2;
      const t = rayBox(ox, oy, oz, dx, dy, dz, r.x - h, r.y, r.z - h, r.x + h, r.y + d.height, r.z + h);
      if (t !== null && t <= reach && (!best || t < best.distance)) best = { id: r.id, distance: t };
    }
    return best;
  }

  /** Once per client tick: previous positions, walk cycle, timers and footsteps. */
  tick(): void {
    for (const r of this.mobs.values()) {
      const dx = r.x - r.px, dy = r.y - r.py, dz = r.z - r.pz;
      r.px = r.x; r.py = r.y; r.pz = r.z;
      r.pyaw = r.yaw; r.phead = r.head; r.ppitch = r.pitch;
      r.age++;
      // vanilla LivingEntity.calculateEntityAnimation: speed eases towards min(distance * 4, 1).
      const dist = Math.hypot(dx, dz);
      r.walkSpeedOld = r.walkSpeed;
      r.walkSpeed += (Math.min(dist * 4, 1) - r.walkSpeed) * 0.4;
      r.walkPos += r.walkSpeed;
      r.onGround = Math.abs(dy) < 1e-3 || (dy < 0 && Math.abs(dy) < 0.02);
      if (r.hurtTime > 0) r.hurtTime--;
      if (r.dying) r.deathTime++;
      if (r.eat > 0) r.eat--;
      if (r.attack > 0) r.attack--;
      if (r.type === 'chicken') {
        // vanilla Chicken.aiStep wing flapping.
        r.oFlap = r.flap; r.oFlapSpeed = r.flapSpeed;
        r.flapSpeed = Math.max(0, Math.min(1, r.flapSpeed + (r.onGround ? -1 : 4) * 0.3));
        if (!r.onGround && r.flapping < 1) r.flapping = 1;
        r.flapping *= 0.9;
        r.flap += r.flapping * 2;
      }
      // Footsteps: one every block-and-a-bit walked on the ground (vanilla moveDist * 0.6).
      if (!r.dying && r.onGround && dist > 0.01) {
        r.moveDist += dist * 0.6;
        if (r.moveDist > r.nextStep) { r.nextStep = r.moveDist + 1; this.onStep?.(r.type, r.x, r.y, r.z); }
      }
      if ((r.age + r.id) % 4 === 0) r.light = this.light(r.x, r.y + MOBS[r.type].height * 0.5, r.z);
    }
  }

  /** Per frame: pose and place every mob, and lay their shadows. `a` is the tick fraction. */
  update(a: number, camX: number, camY: number, camZ: number): void {
    let shadows = 0;
    if (this.mobs.size > this.shadowCap) this.growShadows(this.mobs.size);
    const sh = this.aShadow.array as Float32Array, al = this.aAlpha.array as Float32Array;
    for (const r of this.mobs.values()) {
      const x = r.px + (r.x - r.px) * a, y = r.py + (r.y - r.py) * a, z = r.pz + (r.z - r.pz) * a;
      const yaw = lerpAngle(r.pyaw, r.yaw, a);
      const head = lerpAngle(r.phead, r.head, a);
      const pitch = r.ppitch + (r.pitch - r.ppitch) * a;
      this.animate(r, a, head - yaw, pitch);
      poseMatrices(r.pose, r.bones);
      const m = r.mesh.matrix;
      m.makeRotationY(yaw);
      m.setPosition(x, y, z);
      if (r.dying) {
        // vanilla setupRotations: fall onto its side over the first ~13 ticks of dying.
        const f = Math.min(1, Math.sqrt(Math.max(0, (r.deathTime + a - 1) / 20 * 1.6)));
        m.multiply(new THREE.Matrix4().makeRotationZ(f * 90 * DEG));
      }
      r.mesh.matrixWorldNeedsUpdate = true;
      const u = r.material.uniforms;
      (u.uLight.value as THREE.Vector2).set(r.light[0], r.light[1]);
      u.uHurt.value = r.hurtTime > 0 || r.dying ? 1 : 0;
      u.uHideWool.value = r.flags & MOB_SHEARED ? 1 : 0;
      if (this.shadows && !r.dying) {
        const s = this.shadowFor(r.type, x, y, z, camX, camY, camZ);
        if (s) {
          sh[shadows * 4] = x; sh[shadows * 4 + 1] = s.y; sh[shadows * 4 + 2] = z; sh[shadows * 4 + 3] = SHADOW_RADIUS[r.type];
          al[shadows] = s.alpha;
          shadows++;
        }
      }
    }
    this.shadowGeo.instanceCount = shadows;
    this.shadowMesh.visible = shadows > 0;
    if (shadows > 0) {
      this.aShadow.clearUpdateRanges(); this.aShadow.addUpdateRange(0, shadows * 4); this.aShadow.needsUpdate = true;
      this.aAlpha.clearUpdateRanges(); this.aAlpha.addUpdateRange(0, shadows); this.aAlpha.needsUpdate = true;
    }
  }

  private growShadows(n: number): void {
    this.shadowCap = Math.max(n, this.shadowCap * 2);
    this.aShadow = new THREE.InstancedBufferAttribute(new Float32Array(this.shadowCap * 4), 4);
    this.aAlpha = new THREE.InstancedBufferAttribute(new Float32Array(this.shadowCap), 1);
    this.aShadow.setUsage(THREE.DynamicDrawUsage);
    this.aAlpha.setUsage(THREE.DynamicDrawUsage);
    this.shadowGeo.setAttribute('iShadow', this.aShadow);
    this.shadowGeo.setAttribute('iAlpha', this.aAlpha);
  }

  /**
   * Where the shadow lies and how dark (vanilla EntityRenderer.renderShadow):
   * on the first surface within 2 blocks below, fading with the height above
   * it, with distance from the camera and in the dark.
   */
  private shadowFor(type: MobType, x: number, y: number, z: number, cx: number, cy: number, cz: number): { y: number; alpha: number } | null {
    const d2 = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2;
    if (d2 > 256) return null;
    const bx = Math.floor(x), bz = Math.floor(z);
    for (let by = Math.floor(y + 0.01); by >= Math.floor(y) - 2; by--) {
      const o = this.world.getBlockOr(bx, by, bz, BEDROCK) * 6;
      if (Number.isNaN(COLLISION[o])) continue;
      const top = by + COLLISION[o + 4];
      if (top > y + 0.01) continue;
      const fall = y - top;
      const [sky, block] = this.light(x, top + 0.5, z);
      // vanilla: strength (1 - distance^2 / 256) * 0.5 * brightness, less the height above the ground / 2.
      const lightF = Math.max(sky * Math.max(0.2, this.uniforms.uDaylight.value as number), block);
      const alpha = 0.6 * Math.max(0, 1 - fall / 2) * (1 - d2 / 256) * (0.35 + 0.65 * Math.sqrt(lightF));
      return alpha > 0.01 ? { y: top + 0.002, alpha } : null;
    }
    void type;
    return null;
  }

  /** Pose the parts for this frame (vanilla model setupAnim for each mob). */
  private animate(r: Replica, a: number, headYaw: number, pitch: number): void {
    const p = r.pose;
    p.reset();
    const pos = r.dying ? 0 : r.walkPos - r.walkSpeed * (1 - a);
    const amt = r.dying ? 0 : Math.min(1, r.walkSpeedOld + (r.walkSpeed - r.walkSpeedOld) * a);
    const head = p.get('head');
    head.rx = -pitch;
    head.ry = headYaw;
    const swing = (phase: number) => Math.cos(pos * 0.6662 + phase) * 1.4 * amt;
    switch (r.type) {
      case 'pig': case 'cow': case 'sheep': {
        p.get('legBR').rx = swing(0);
        p.get('legBL').rx = swing(Math.PI);
        p.get('legFR').rx = swing(Math.PI);
        p.get('legFL').rx = swing(0);
        if (r.type === 'cow') p.get('tail').rz = Math.sin(r.age * 0.1 + r.id) * 0.08 + swing(0) * 0.1;
        if (r.type === 'pig') p.get('tail').ry = Math.sin((r.age + a) * 0.3 + r.id) * 0.4 * (0.3 + amt);
        if (r.type === 'sheep' && r.eat > 0) {
          // vanilla Sheep getHeadEatPositionScale / getHeadEatAngleScale.
          const t = r.eat - a;
          const posScale = t <= 0 ? 0 : t >= 4 && t <= 36 ? 1 : t < 4 ? t / 4 : -(t - 40) / 4;
          let ang: number;
          if (t > 4 && t <= 36) { const f = (t - 4) / 32; ang = Math.PI / 5 + 0.21991149 * Math.sin(f * 28.7); }
          else ang = t > 0 ? Math.PI / 5 : 0;
          head.oy = -9 * posScale;
          head.rx = -ang;
        }
        break;
      }
      case 'chicken': {
        p.get('legR').rx = swing(0);
        p.get('legL').rx = swing(Math.PI);
        const flap = r.oFlap + (r.flap - r.oFlap) * a;
        const speed = r.oFlapSpeed + (r.flapSpeed - r.oFlapSpeed) * a;
        const bob = (Math.sin(flap) + 1) * speed;
        p.get('wingR').rz = bob;
        p.get('wingL').rz = -bob;
        break;
      }
    }
    void MOB_AGGRESSIVE; void MOB_CLIMBING; void MOB_ON_FIRE;
  }

  clear(): void {
    for (const r of [...this.mobs.values()]) this.drop(r);
  }

  dispose(): void {
    this.clear();
    for (const a of this.assets.values()) { a.model.geometry.dispose(); a.model.texture.dispose(); a.material.dispose(); }
    this.assets.clear();
    this.shadowGeo.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
  }
}

/** Ray vs box: distance along the (unit) ray to the entry point, or null. */
function rayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
  x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number | null {
  let tmin = 0, tmax = Infinity;
  const o = [ox, oy, oz], d = [dx, dy, dz], lo = [x0, y0, z0], hi = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) { if (o[i] < lo[i] || o[i] > hi[i]) return null; continue; }
    let t1 = (lo[i] - o[i]) / d[i], t2 = (hi[i] - o[i]) / d[i];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}
