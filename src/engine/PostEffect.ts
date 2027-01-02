import * as THREE from 'three';

/**
 * The whole picture, seen otherwise (vanilla's post effects): in the green of
 * a creeper, with the many eyes of a spider, or the wrong way round like an
 * enderman. The picture is copied once it is drawn and laid over itself.
 */
export const POST_EFFECTS = ['none', 'creeper', 'spider', 'invert'] as const;
export type PostEffectKind = (typeof POST_EFFECTS)[number];

const FRAGMENT = /* glsl */ `
uniform sampler2D uMap; uniform int uKind; uniform vec2 uSize; varying vec2 vUv;
vec3 at(vec2 p) { return texture2D(uMap, clamp(p, 0.0, 1.0)).rgb; }
// An eye of its own: where it lies, how much it takes in, and turned a little.
vec4 eye(vec2 mid, float wide, float turn) {
  vec2 d = (vUv - mid) * vec2(uSize.x / uSize.y, 1.0);
  float c = cos(turn), s = sin(turn);
  vec2 q = vec2(c * d.x - s * d.y, s * d.x + c * d.y) / wide;
  float in_ = 1.0 - smoothstep(0.42, 0.5, length(q));
  return vec4(at(q * vec2(uSize.y / uSize.x, 1.0) * 1.5 + 0.5), in_);
}
void main() {
  vec3 c;
  if (uKind == 1) {
    // Coarse dots and few colours, all of them green.
    vec2 cell = vec2(uSize.x / uSize.y, 1.0) * 180.0, p = (floor(vUv * cell) + 0.5) / cell;
    float l = dot(at(p), vec3(0.3, 0.59, 0.11));
    l = floor(l * 12.0 + 0.5) / 12.0;
    float line = 0.86 + 0.14 * step(0.5, fract(vUv.y * cell.y));
    c = vec3(0.16, 1.0, 0.16) * pow(l, 0.9) * 1.25 * line;
  } else if (uKind == 2) {
    vec3 far = vec3(0.0);
    for (int i = -2; i <= 2; i++) far += at(vUv + vec2(float(i) * 0.006, 0.0)) * 0.2;
    c = far * vec3(0.95, 0.72, 0.72);
    vec4 e;
    e = eye(vec2(0.18, 0.72), 0.42, 0.16); c = mix(c, e.rgb * vec3(1.0, 0.82, 0.82), e.a);
    e = eye(vec2(0.82, 0.72), 0.42, -0.16); c = mix(c, e.rgb * vec3(1.0, 0.82, 0.82), e.a);
    e = eye(vec2(0.2, 0.26), 0.34, 0.24); c = mix(c, e.rgb * vec3(1.0, 0.82, 0.82), e.a);
    e = eye(vec2(0.8, 0.26), 0.34, -0.24); c = mix(c, e.rgb * vec3(1.0, 0.82, 0.82), e.a);
    e = eye(vec2(0.5, 0.5), 0.74, 0.0); c = mix(c, e.rgb, e.a);
  } else {
    c = 1.0 - at(vUv);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

export class PostEffect {
  kind: PostEffectKind = 'none';
  private copy: THREE.FramebufferTexture | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  private material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uMap: { value: null }, uKind: { value: 0 }, uSize: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAGMENT,
  });
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
  constructor() { this.quad.frustumCulled = false; this.scene.add(this.quad); }

  render(gl: THREE.WebGLRenderer): void {
    if (this.kind === 'none') { if (this.copy) { this.copy.dispose(); this.copy = null; } return; }
    const size = gl.getDrawingBufferSize(this.material.uniforms.uSize.value as THREE.Vector2);
    if (!this.copy || this.copy.image.width !== size.x || this.copy.image.height !== size.y) {
      this.copy?.dispose();
      this.copy = new THREE.FramebufferTexture(size.x, size.y);
      this.copy.minFilter = this.copy.magFilter = THREE.LinearFilter;
      this.copy.colorSpace = THREE.NoColorSpace;
      this.material.uniforms.uMap.value = this.copy;
    }
    gl.copyFramebufferToTexture(this.copy);
    this.material.uniforms.uKind.value = POST_EFFECTS.indexOf(this.kind);
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.render(this.scene, this.camera);
    gl.autoClear = auto;
  }
  dispose(): void { this.copy?.dispose(); this.material.dispose(); this.quad.geometry.dispose(); }
}
