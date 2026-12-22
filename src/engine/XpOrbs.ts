import * as THREE from 'three';
import type { EntityState } from '../game/protocol';
import { orbIcon } from '../player/xp';
import type { ChunkUniforms } from './materials';
import type { LightProbe } from './ItemEntities';

/**
 * Experience orbs as clients see them (vanilla ExperienceOrbRenderer):
 * little glass beads turned to the camera, larger the more they hold, that
 * pulse between green and yellow and always glow a little. All of them are
 * one instanced draw call.
 */

const CELL = 16, COLS = 4;
/** Radius in pixels of the eleven sizes. */
const RADII = [1.6, 2.1, 2.6, 3.1, 3.6, 4.2, 4.8, 5.4, 6.1, 6.8, 7.5];

/** Paint the eleven orbs into a 64x64 sheet: a bright rim, a deeper middle and a gleam at the upper left. Grey, for the pulse to colour. */
export function paintOrbs(): Uint8Array<ArrayBuffer> {
  const size = CELL * COLS, px = new Uint8Array(size * size * 4);
  for (let k = 0; k < RADII.length; k++) {
    const R = RADII[k], ox = (k % COLS) * CELL, oy = Math.floor(k / COLS) * CELL, c = CELL / 2 - (k % 2 ? 0 : 0.5);
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.hypot(dx, dy) / R;
      if (d > 1) continue;
      // Light falls from the upper left; the far side catches a second, softer glow from inside.
      const lit = (-dx - dy) / (R * Math.SQRT2);
      let v = d > 0.8 ? 0.72 + 0.12 * lit : d > 0.55 ? 0.86 + 0.14 * lit : 0.8 - 0.1 * lit;
      const gleam = Math.hypot(dx + R * 0.38, dy + R * 0.38);
      if (R > 2.4 && gleam < Math.max(0.75, R * 0.24)) v = 1.25;
      else if (R > 4 && Math.hypot(dx - R * 0.4, dy - R * 0.4) < R * 0.17) v = 1.05;
      const i = ((size - 1 - (oy + y)) * size + ox + x) * 4;
      const g = Math.round(Math.min(1, v) * 255), white = v > 1 ? 255 : 0;
      px[i] = g; px[i + 1] = g; px[i + 2] = white; // blue marks the gleam: it stays white whatever the pulse
      px[i + 3] = d > 0.8 ? 235 : d > 0.55 ? 205 : 165;
    }
  }
  return px;
}

interface Replica {
  id: number;
  icon: number;
  px: number; py: number; pz: number;
  x: number; y: number; z: number;
  age: number;
  /** On its way into someone: ticks into the flight. */
  fly: { t: number; target: () => { x: number; y: number; z: number } | null } | null;
  light: [number, number];
}

const FLY_TICKS = 3;

export class XpOrbs {
  readonly mesh: THREE.Mesh;
  private orbs = new Map<number, Replica>();
  /** Copies flying into a collector; the orb itself may stay behind, one of many in the same spot. */
  private flying: Replica[] = [];
  private geometry = new THREE.InstancedBufferGeometry();
  private material: THREE.ShaderMaterial;
  private texture: THREE.DataTexture;
  private capacity = 0;
  private pos!: THREE.InstancedBufferAttribute;
  private look!: THREE.InstancedBufferAttribute;

  constructor(uniforms: ChunkUniforms, private light: LightProbe) {
    const size = CELL * COLS;
    this.texture = new THREE.DataTexture(paintOrbs(), size, size, THREE.RGBAFormat);
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.grow(64);
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, transparent: true, // drawn before the water, which must not cover them: they keep their depth
      uniforms: { uOrbs: { value: this.texture }, uFogColor: uniforms.uFogColor, uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar, uDaylight: uniforms.uDaylight },
      vertexShader: VERT, fragmentShader: FRAG,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  private grow(n: number): void {
    this.capacity = n;
    const attr = (k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.pos = attr(3); this.look = attr(4);
    this.geometry.setAttribute('iPos', this.pos);
    this.geometry.setAttribute('iLook', this.look);
  }

  get count(): number { return this.orbs.size; }
  has(id: number): boolean { return this.orbs.has(id); }
  positionOf(id: number): { x: number; y: number; z: number } | null { const r = this.orbs.get(id); return r ? { x: r.x, y: r.y, z: r.z } : null; }

  add(s: EntityState): void {
    if (this.orbs.has(s.id)) return;
    // vanilla starts each orb at a random point of its pulse.
    this.orbs.set(s.id, { id: s.id, icon: orbIcon(s.stack.count), px: s.x, py: s.y, pz: s.z, x: s.x, y: s.y, z: s.z, age: (s.id * 37) % 97, fly: null, light: this.light(s.x, s.y + 0.25, s.z) });
  }

  moves(data: number[]): void {
    for (let i = 0; i + 3 < data.length; i += 4) {
      const r = this.orbs.get(data[i]);
      if (r) { r.x = data[i + 1]; r.y = data[i + 2]; r.z = data[i + 3]; }
    }
  }

  remove(ids: number[]): void { for (const id of ids) this.orbs.delete(id); }

  /** One orb's worth is taken: a copy of it flies to the collector. */
  pickup(id: number, target: () => { x: number; y: number; z: number } | null): void {
    const r = this.orbs.get(id);
    if (r) this.flying.push({ ...r, fly: { t: 0, target } });
  }

  tick(): void {
    for (const r of this.orbs.values()) { r.age++; r.px = r.x; r.py = r.y; r.pz = r.z; if ((r.age + r.id) % 5 === 0) r.light = this.light(r.x, r.y + 0.25, r.z); }
    for (const r of this.flying) { r.age++; r.fly!.t++; }
    if (this.flying.length) this.flying = this.flying.filter((r) => r.fly!.t <= FLY_TICKS);
  }

  /** Per frame; `a` is how far into the tick. */
  update(a: number): void {
    const n = this.orbs.size + this.flying.length;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    if (n > this.capacity) this.grow(Math.max(n, this.capacity * 2));
    let i = 0;
    const put = (r: Replica, x: number, y: number, z: number) => {
      const t = (r.age + a) / 2;
      this.pos.setXYZ(i, x, y + 0.18, z);
      this.look.setXYZW(i, r.icon, t, r.light[0], Math.min(1, r.light[1] + 7 / 15)); // vanilla getBlockLightLevel: 7 brighter than where it lies
      i++;
    };
    for (const r of this.orbs.values()) put(r, r.px + (r.x - r.px) * a, r.py + (r.y - r.py) * a, r.pz + (r.z - r.pz) * a);
    for (const r of this.flying) {
      const k = Math.min(1, (r.fly!.t + a) / FLY_TICKS) ** 2, to = r.fly!.target() ?? r;
      put(r, r.x + (to.x - r.x) * k, r.y + (to.y + 0.5 - r.y) * k, r.z + (to.z - r.z) * k);
    }
    this.geometry.instanceCount = i;
    for (const attr of [this.pos, this.look]) { attr.clearUpdateRanges(); attr.addUpdateRange(0, i * attr.itemSize); attr.needsUpdate = true; }
  }

  clear(): void { this.orbs.clear(); this.flying.length = 0; }

  dispose(): void { this.clear(); this.geometry.dispose(); this.material.dispose(); this.texture.dispose(); }
}

const VERT = /* glsl */ `
in vec3 iPos;
in vec4 iLook;
out vec2 vUv;
out vec3 vColor;
out vec2 vLight;
out float vFogDepth;
void main() {
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  mv.xy += position.xy * 0.15; // vanilla: 0.3 blocks across
  gl_Position = projectionMatrix * mv;
  float cx = mod(iLook.x, 4.0), cy = floor(iLook.x / 4.0);
  vUv = (vec2(cx, 3.0 - cy) + position.xy * 0.5 + 0.5) / 4.0;
  // vanilla ExperienceOrbRenderer: red swings all the way, blue only a little, green stays full.
  vColor = vec3((sin(iLook.y) + 1.0) * 0.5, 1.0, (sin(iLook.y + 4.18879) + 1.0) * 0.1);
  vLight = iLook.zw;
  vFogDepth = length(mv.xyz);
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uOrbs;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uDaylight;
in vec2 vUv;
in vec3 vColor;
in vec2 vLight;
in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  vec4 c = texture(uOrbs, vUv);
  if (c.a < 0.1) discard;
  vec2 l = vec2(vLight.x * uDaylight, vLight.y);
  l = l / (4.0 - 3.0 * l);
  float light = mix(0.35, 1.0, max(l.x, l.y));
  vec3 col = mix(c.r * vColor, vec3(1.0, 1.0, 0.85), c.b) * light;
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
  outColor = vec4(mix(col, uFogColor, fog), c.a * 0.85);
}`;
