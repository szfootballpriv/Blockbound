import * as THREE from 'three';

/**
 * The outline of what glows, drawn over everything so that it shows through
 * walls (vanilla's entity outline pass): glowing bodies are drawn once more
 * into a picture of their own, and where that picture ends a bright rim is
 * laid over the view. Costs nothing while nothing glows.
 */
export const GLOW_LAYER = 3;
let marked = new Set<THREE.Object3D>();

export function markGlow(o: THREE.Object3D, on: boolean): void {
  if (!on && !marked.has(o)) return;
  o.traverse((c) => { if (on) c.layers.enable(GLOW_LAYER); else c.layers.disable(GLOW_LAYER); });
  if (on) marked.add(o); else marked.delete(o);
}

const shown = (o: THREE.Object3D): boolean => { let p: THREE.Object3D | null = o; for (; p; p = p.parent) { if (!p.visible) return false; if ((p as THREE.Scene).isScene) return true; } return false; };

export class GlowPass {
  private target: THREE.WebGLRenderTarget | null = null;
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private size = new THREE.Vector2();
  private clear = new THREE.Color();

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uShape: { value: null }, uStep: { value: new THREE.Vector2() } },
      vertexShader: 'out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `precision highp float;
uniform sampler2D uShape; uniform vec2 uStep; in vec2 vUv; layout(location = 0) out vec4 outColor;
void main() {
  float here = step(0.01, texture(uShape, vUv).a), most = 0.0;
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
    float d = length(vec2(i, j));
    if (d < 2.5) most = max(most, step(0.01, texture(uShape, vUv + vec2(i, j) * uStep).a) * (1.0 - d * 0.18));
  }
  float a = here > 0.5 ? 0.0 : most;
  if (a <= 0.0) discard;
  outColor = vec4(1.0, 1.0, 1.0, a);
}`,
    }));
    this.quad.frustumCulled = false;
  }

  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    for (const o of marked) if (!o.parent) marked.delete(o);
    let any = false;
    for (const o of marked) if (shown(o)) { any = true; break; }
    if (!any) return;
    gl.getDrawingBufferSize(this.size);
    const w = this.size.x, h = this.size.y;
    if (!this.target) this.target = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    else if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const alpha = gl.getClearAlpha(), layers = camera.layers.mask, auto = gl.autoClear, background = scene.background;
    gl.getClearColor(this.clear);
    gl.setRenderTarget(this.target);
    gl.setClearColor(0x000000, 0);
    gl.clear();
    camera.layers.set(GLOW_LAYER);
    scene.background = null;
    gl.autoClear = false;
    gl.render(scene, camera);
    camera.layers.mask = layers;
    scene.background = background;
    gl.setRenderTarget(null);
    gl.setClearColor(this.clear, alpha);
    const u = this.quad.material.uniforms, px = Math.max(1, Math.round(h / 540));
    u.uShape.value = this.target.texture;
    u.uStep.value.set(px / w, px / h);
    gl.render(this.quad, this.flat);
    gl.autoClear = auto;
  }

  dispose(): void { this.target?.dispose(); this.quad.geometry.dispose(); this.quad.material.dispose(); marked = new Set(); }
}
