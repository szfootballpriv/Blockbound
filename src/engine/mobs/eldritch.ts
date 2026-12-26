import * as THREE from 'three';
import { buildModel, Pose, poseMatrices, type BuiltModel } from './model';
import { MOB_FRAG, MOB_VERT, MAX_BONES } from './MobRenderer';
import { FANGS, poseFangs } from './illagers';
import { guardianModel, poseGuardian } from './guardian';
import { FOIL_TIME } from '../materials';
import type { ChunkUniforms } from '../materials';

type Light = (x: number, y: number, z: number) => [number, number];

/** What goes with some mobs and is none itself: an evoker's fangs, a guardian's beam, the face of an elder guardian. */

/** Fangs out of the ground. They wait, rise, bite and are gone within a second (vanilla EvokerFangsRenderer). */
export class FangsRenderer {
  readonly group = new THREE.Group();
  private model: BuiltModel | null = null;
  private all: { mesh: THREE.Mesh; m: THREE.ShaderMaterial; pose: Pose; x: number; y: number; z: number; wait: number; t: number }[] = [];
  /** They snap shut here. */
  onBite: ((x: number, y: number, z: number) => void) | null = null;

  constructor(private uniforms: ChunkUniforms, private light: Light) {}

  add(x: number, y: number, z: number, angle: number, wait: number): void {
    this.model ??= buildModel(FANGS);
    if (this.all.length > 120) return;
    const u = this.uniforms, m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
      uniforms: {
        uSkin: { value: this.model.texture }, uFogColor: u.uFogColor, uFogNear: u.uFogNear, uFogFar: u.uFogFar, uDaylight: u.uDaylight, uGamma: u.uGamma, uFoil: FOIL_TIME,
        uLight: { value: new THREE.Vector2(...this.light(x, y + 0.5, z)) }, uTint: { value: new THREE.Color(1, 1, 1) }, uHurt: { value: 0 }, uShade: { value: 1 }, uFlash: { value: 0 }, uShine: { value: 0 }, uHideWool: { value: 0 }, uHideHeld: { value: 0 },
        uBones: { value: new Float32Array(MAX_BONES * 16) },
      },
      vertexShader: MOB_VERT, fragmentShader: MOB_FRAG,
    });
    const mesh = new THREE.Mesh(this.model.geometry, m);
    mesh.position.set(x, y, z); mesh.rotation.y = -angle; mesh.visible = false;
    this.group.add(mesh);
    this.all.push({ mesh, m, pose: new Pose(this.model), x, y, z, wait, t: 0 });
  }

  tick(): void {
    for (const f of this.all) {
      if (f.wait > 0) { f.wait--; continue; }
      if (++f.t === 8) this.onBite?.(f.x, f.y, f.z);
    }
    this.all = this.all.filter((f) => { if (f.t <= 20) return true; this.group.remove(f.mesh); f.m.dispose(); return false; });
  }

  update(a: number): void {
    for (const f of this.all) {
      f.mesh.visible = f.wait <= 0 && f.t > 0;
      if (!f.mesh.visible) continue;
      f.pose.reset();
      poseFangs(f.pose, Math.min(1, (f.t - 1 + a) / 20));
      poseMatrices(f.pose, f.m.uniforms.uBones.value as Float32Array);
    }
  }

  dispose(): void { for (const f of this.all) f.m.dispose(); this.all = []; this.group.clear(); this.model?.geometry.dispose(); this.model?.texture.dispose(); }
}

/**
 * The beam a guardian holds on its prey: a twisted cord of light that runs
 * towards it, violet at first and yellow by the time it strikes (vanilla
 * GuardianRenderer).
 */
export class GuardianBeams {
  readonly mesh: THREE.Mesh;
  private at: THREE.BufferAttribute; private uv: THREE.BufferAttribute; private col: THREE.BufferAttribute;
  private n = 0;
  constructor(private max = 24) {
    const g = new THREE.BufferGeometry(), verts = max * 12;
    const attr = (name: string, size: number) => { const a = new THREE.BufferAttribute(new Float32Array(verts * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.at = attr('position', 3); this.uv = attr('strip', 2); this.col = attr('tone', 3);
    const idx: number[] = [];
    for (let i = 0; i < verts; i += 4) idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: 'attribute vec2 strip; attribute vec3 tone; varying vec2 vS; varying vec3 vT; void main() { vS = strip; vT = tone; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 vS; varying vec3 vT;
        void main() {
          float x = floor(vS.x * 8.0), y = floor(vS.y * 16.0), s = mod(y + (x < 4.0 ? x : 7.0 - x), 8.0);
          if ((x < 1.0 || x > 6.0) && s > 3.0) discard;
          float core = x > 2.0 && x < 5.0 ? 0.55 : 0.0;
          gl_FragColor = vec4(mix(vT * (s < 4.0 ? 1.0 : 0.72), vec3(1.0), core * (s < 4.0 ? 1.0 : 0.6)), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }

  begin(): void { this.n = 0; }

  /** From the eye at (x, y, z) to (tx, ty, tz); `k`: how far it has gathered, 0 to 1; `time` in ticks. */
  add(x: number, y: number, z: number, tx: number, ty: number, tz: number, k: number, time: number): void {
    if (this.n >= this.max) return;
    const dx = tx - x, dy = ty - y, dz = tz - z, d = Math.hypot(dx, dy, dz);
    if (d < 0.01) return;
    const f = k * k, tone = [(64 + f * 191) / 255, (32 + f * 191) / 255, (128 - f * 64) / 255], F = [dx / d, dy / d, dz / d];
    const h = Math.hypot(F[0], F[2]) || 1e-6, R = [F[2] / h, 0, -F[0] / h], U = [F[1] * R[2], F[2] * R[0] - F[0] * R[2], -F[1] * R[0]];
    const turn = time * 0.05 * -1.5, run = time * 0.05 * 0.5 % 1, from = -1 + run, to = d * 2.5 + from;
    for (let i = 0; i < 3; i++) {
      const a = turn + i * Math.PI / 3, c = Math.cos(a) * 0.2, s = Math.sin(a) * 0.2, o = [0, 1, 2].map((j) => R[j] * c + U[j] * s), v = (this.n * 3 + i) * 4;
      const p = [[x, y, z, 1, 0, from], [x, y, z, -1, 1, from], [tx, ty, tz, -1, 1, to], [tx, ty, tz, 1, 0, to]] as const;
      p.forEach(([X, Y, Z, side, u, w], j) => { this.at.setXYZ(v + j, X + o[0] * side, Y + o[1] * side, Z + o[2] * side); this.uv.setXY(v + j, u, w); this.col.setXYZ(v + j, tone[0], tone[1], tone[2]); });
    }
    this.n++;
  }

  end(): void {
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.geometry.setDrawRange(0, this.n * 18);
    this.at.needsUpdate = this.uv.needsUpdate = this.col.needsUpdate = true;
  }

  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/** The elder guardian's face, that rushes at whoever it curses and is gone again (vanilla ElderGuardianParticle). */
export class CurseFace {
  readonly group = new THREE.Group();
  private pose: Pose | null = null;
  private m: THREE.ShaderMaterial | null = null;
  private age = -1;

  show(): void {
    if (!this.m) {
      const model = buildModel(guardianModel(true));
      this.pose = new Pose(model);
      this.m = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false,
        uniforms: { uSkin: { value: model.texture }, uBones: { value: new Float32Array(MAX_BONES * 16) }, uAlpha: { value: 0 } },
        vertexShader: `in vec2 uv; in float bone; uniform mat4 uBones[${MAX_BONES}]; out vec2 vUv; out float vL;
          void main() { mat4 b = uBones[int(bone + 0.5)]; vec4 p = modelMatrix * (b * vec4(position, 1.0)); gl_Position = projectionMatrix * viewMatrix * p; vUv = uv; vL = 0.7 + 0.3 * abs(normalize(mat3(b) * normal).z); }`
          .replace('in vec2 uv; ', ''),
        fragmentShader: 'precision highp float; uniform sampler2D uSkin; uniform float uAlpha; in vec2 vUv; in float vL; layout(location = 0) out highp vec4 o; void main() { vec4 c = texture(uSkin, vUv); if (c.a < 0.5) discard; o = vec4(c.rgb * vL, uAlpha); }',
      });
      const mesh = new THREE.Mesh(model.geometry, this.m);
      mesh.frustumCulled = false; mesh.renderOrder = 50; mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    }
    this.age = 0;
  }

  tick(): void { if (this.age >= 0 && ++this.age > 30) this.age = -1; }

  update(a: number, camera: THREE.Camera): void {
    this.group.visible = this.age >= 0;
    if (this.age < 0 || !this.m) return;
    const f = Math.min(1, (this.age + a) / 30), mesh = this.group.children[0] as THREE.Mesh, k = 1 / 2.35 * 1.4;
    this.m.uniforms.uAlpha.value = 0.05 + 0.5 * Math.sin(f * Math.PI);
    this.pose!.reset();
    poseGuardian(this.pose!, { age: this.age + a, tail: 0, out: 1, lookX: 0, lookY: 0, headYaw: 0, pitch: 0 });
    poseMatrices(this.pose!, this.m.uniforms.uBones.value as Float32Array);
    camera.updateMatrixWorld();
    mesh.matrix.copy(camera.matrixWorld)
      .multiply(new THREE.Matrix4().makeRotationX((60 - 150 * f) * Math.PI / 180))
      .multiply(new THREE.Matrix4().makeTranslation(0, 0, -1.5))
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI))
      .multiply(new THREE.Matrix4().makeScale(k, k, k))
      .multiply(new THREE.Matrix4().makeTranslation(0, -0.5, 0));
    mesh.matrixWorldNeedsUpdate = true;
  }

  dispose(): void { this.m?.dispose(); (this.group.children[0] as THREE.Mesh | undefined)?.geometry.dispose(); }
}
