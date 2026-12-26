import * as THREE from 'three';
import { GAMMA_GLSL } from '../materials';
import type { ChunkUniforms } from '../materials';
import { hash3 } from './animals';

/** Sky and block light at a place, 0-1 each. */
type LightProbe = (x: number, y: number, z: number) => [number, number];

/** vanilla: 24 lengths, two crossed ribbons, light and dark by turns. */
const SEGMENTS = 24, WIDTH = 0.025;
const ROPE_MAX = 64, KNOT_MAX = 32;
const ROPE_VERTS = SEGMENTS * 2 * 4, KNOT_VERTS = 24 * 2;

const VERT = /* glsl */ `
in vec3 colour;
in vec2 lit;
out vec3 vColour;
out vec2 vLit;
out float vFogDepth;
void main() {
  vColour = colour; vLit = lit;
  vec4 mv = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vFogDepth = length(mv.xyz);
}`;
const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uDaylight;
uniform float uGamma;
in vec3 vColour;
in vec2 vLit;
in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  vec2 l = vec2(vLit.x * uDaylight, vLit.y);
  vec2 b = l / (4.0 - 3.0 * l);
  ${GAMMA_GLSL}
  vec3 col = vColour * mix(vec3(0.06), vec3(1.0), max(vec3(b.x), vec3(b.y) * vec3(1.0, 0.93, 0.82)));
  outColor = vec4(mix(col, uFogColor, smoothstep(uFogNear, uFogFar, vFogDepth)), 1.0);
}`;

/**
 * Leads (vanilla EntityRenderer.renderLeash and LeashKnotRenderer): a
 * sagging rope of short lengths from the animal's neck to the other end,
 * and a knot of the same rope round the post it is tied to. All of them
 * share one buffer, filled anew each frame.
 */
export class LeadRenderer {
  readonly group = new THREE.Group();
  private mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute;
  private col: THREE.BufferAttribute;
  private lit: THREE.BufferAttribute;
  private n = 0;
  private ropes = 0;
  private knots = new Set<string>();

  constructor(uniforms: ChunkUniforms, private light: LightProbe) {
    const max = ROPE_MAX * ROPE_VERTS + KNOT_MAX * KNOT_VERTS;
    const attr = (size: number) => { const a = new THREE.BufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.pos = attr(3); this.col = attr(3); this.lit = attr(2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos); g.setAttribute('colour', this.col); g.setAttribute('lit', this.lit);
    const idx = new Uint32Array(max / 4 * 6);
    for (let q = 0; q < max / 4; q++) idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
      uniforms: { uFogColor: uniforms.uFogColor, uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar, uDaylight: uniforms.uDaylight, uGamma: uniforms.uGamma },
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.group.add(this.mesh);
  }

  begin(): void { this.n = this.ropes = 0; this.knots.clear(); }

  private vertex(x: number, y: number, z: number, c: readonly [number, number, number], k: number, sky: number, blk: number): void {
    const i = this.n++;
    (this.pos.array as Float32Array).set([x, y, z], i * 3);
    (this.col.array as Float32Array).set([c[0] * k, c[1] * k, c[2] * k], i * 3);
    (this.lit.array as Float32Array).set([sky, blk], i * 2);
  }

  /** A rope from a (the animal) to b. */
  rope(ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    if (this.ropes++ >= ROPE_MAX) return;
    const dx = bx - ax, dy = by - ay, dz = bz - az, flat = Math.hypot(dx, dz) || 1e-3;
    const [s0, b0] = this.light(ax, ay, az), [s1, b1] = this.light(bx, by, bz);
    // Slack hangs down in the middle; a tight rope runs straight.
    const len = Math.hypot(dx, dy, dz), sag = Math.max(0, 0.42 * (1 - len / 7)) * Math.min(1, len);
    const px = -dz / flat * WIDTH, pz = dx / flat * WIDTH;
    const at = (t: number): [number, number, number] => [ax + dx * t, ay + (dy > 0 ? dy * t * t : dy - dy * (1 - t) * (1 - t)) - Math.sin(t * Math.PI) * sag, az + dz * t];
    for (let i = 0; i < SEGMENTS; i++) {
      const t0 = i / SEGMENTS, t1 = (i + 1) / SEGMENTS, p = at(t0), q = at(t1), k = i % 2 ? 0.7 : 1;
      const c = [0.55, 0.42, 0.3] as const, sky = s0 + (s1 - s0) * t0, blk = b0 + (b1 - b0) * t0;
      const e = WIDTH;
      this.vertex(p[0] - px, p[1] + e, p[2] - pz, c, k, sky, blk); this.vertex(p[0] + px, p[1] - e, p[2] + pz, c, k, sky, blk);
      this.vertex(q[0] + px, q[1] - e, q[2] + pz, c, k, sky, blk); this.vertex(q[0] - px, q[1] + e, q[2] - pz, c, k, sky, blk);
      this.vertex(p[0] - px, p[1] - e, p[2] - pz, c, k * 0.92, sky, blk); this.vertex(p[0] + px, p[1] + e, p[2] + pz, c, k * 0.92, sky, blk);
      this.vertex(q[0] + px, q[1] + e, q[2] + pz, c, k * 0.92, sky, blk); this.vertex(q[0] - px, q[1] - e, q[2] - pz, c, k * 0.92, sky, blk);
    }
  }

  /** The knot round the post of the fence at (x, y, z): two turns of rope and a loose end. */
  knot(x: number, y: number, z: number): void {
    const id = `${x},${y},${z}`;
    if (this.knots.has(id) || this.knots.size >= KNOT_MAX) return;
    this.knots.add(id);
    const [sky, blk] = this.light(x + 0.5, y + 0.9, z + 0.5);
    for (const [r, y0, y1, k] of [[5.2, 9.6, 12, 1], [5, 7.4, 9.6, 0.8]] as const) {
      const lo = 0.5 - r / 16 / 2 - 0.02, hi = 1 - lo, a = y + y0 / 16, b = y + y1 / 16;
      const turn = 0.94 + hash3(x, y, z, 3) * 0.1, c = [0.56 * turn, 0.43 * turn, 0.3 * turn] as const;
      const face = (v: number[][], shade: number) => { for (const [vx, vy, vz] of v) this.vertex(x + vx, vy, z + vz, c, k * shade, sky, blk); };
      face([[lo, a, hi], [hi, a, hi], [hi, b, hi], [lo, b, hi]], 0.8);
      face([[hi, a, lo], [lo, a, lo], [lo, b, lo], [hi, b, lo]], 0.8);
      face([[hi, a, hi], [hi, a, lo], [hi, b, lo], [hi, b, hi]], 0.6);
      face([[lo, a, lo], [lo, a, hi], [lo, b, hi], [lo, b, lo]], 0.6);
      face([[lo, b, hi], [hi, b, hi], [hi, b, lo], [lo, b, lo]], 1);
      face([[lo, a, lo], [hi, a, lo], [hi, a, hi], [lo, a, hi]], 0.5);
    }
  }

  end(): void {
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.geometry.setDrawRange(0, this.n / 4 * 6);
    for (const a of [this.pos, this.col, this.lit]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }
}

/** The name over the mob looked at (vanilla EntityRenderer.renderNameTag): white letters on a dim plate that faces the viewer. */
export class NameLabels {
  readonly group = new THREE.Group();
  private sprite: THREE.Sprite;
  /** The same seen through whatever is before it, half as strong (vanilla Font.DisplayMode.SEE_THROUGH): else a tag is lost in the ceiling over whoever stands under one. */
  private ghost: THREE.Sprite;
  private canvas = document.createElement('canvas');
  private text = '';
  private colour = '#fff';
  private on = false;
  private hides = false;

  constructor() {
    const t = new THREE.CanvasTexture(this.canvas);
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, depthWrite: false, transparent: true, fog: false }));
    this.sprite.visible = false;
    this.sprite.renderOrder = 8;
    this.ghost = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, fog: false, opacity: 0.5 }));
    this.ghost.visible = false;
    this.ghost.renderOrder = 7;
    this.group.add(this.ghost, this.sprite);
  }

  get shown(): string | null { return this.sprite.visible ? this.text : null; }

  begin(): void { this.on = false; }

  /** `hides`: whoever it is sneaks, and is not seen through walls. */
  show(name: string, x: number, y: number, z: number, colour = '#fff', hides = false): void {
    this.on = true; this.hides = hides;
    if (name !== this.text || colour !== this.colour) {
      this.text = name; this.colour = colour;
      const px = 32, c = this.canvas, font = `${px}px 'Minecraftish', 'Monocraft', ui-monospace, 'DejaVu Sans Mono', monospace`;
      let g = c.getContext('2d')!;
      g.font = font;
      c.width = Math.ceil(g.measureText(name).width) + 16; c.height = px + 12;
      g = c.getContext('2d')!;
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 0, c.width, c.height);
      g.font = font; g.textBaseline = 'middle'; g.fillStyle = colour; g.fillText(name, 8, c.height / 2 + 1);
      const m = this.sprite.material;
      m.map!.dispose();
      m.map!.needsUpdate = true;
      this.sprite.scale.set(c.width / c.height * 0.27, 0.27, 1);
      this.ghost.scale.copy(this.sprite.scale);
    }
    this.sprite.position.set(x, y, z); this.ghost.position.copy(this.sprite.position);
    this.sprite.material.opacity = hides ? 0.5 : 1;
  }

  end(): void { this.sprite.visible = this.on; this.ghost.visible = this.on && !this.hides; }
}
