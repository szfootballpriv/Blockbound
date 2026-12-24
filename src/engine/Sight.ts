import * as THREE from 'three';

/** What the sight shows: nothing, or the crosshair with, under it, the attack bar filled so far (0 to 16), or the plus of a full hit (17); -1 without either. */
export interface SightLook { shown: boolean; bar: number }

const CROSS = 0, EMPTY = 1, FILL = 2, READY = 3;
/** Where each lies, in GUI pixels from the middle of the screen, y down (x, y, w, h). */
const PLACE = [[-5, -5, 9, 9], [-8, 9, 16, 4], [-8, 9, 16, 4], [-1, 13, 3, 3]] as const;

/**
 * The crosshair and the attack bar, which turn the colours behind them round
 * (vanilla's inverting blend, s + d - 2sd). Drawn with the world and not laid
 * over it by the page: for a page to blend with a canvas the browser has to
 * put the whole screen together once more for every picture, which on a
 * screen of many pixels costs more than some of the world does.
 */
export class Sight {
  look: SightLook = { shown: false, bar: -1 };
  /** Screen pixels to a GUI pixel, times the size of the drawn picture to the screen's. */
  private px = 2;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  private quads: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[];

  constructor(bars: { empty: string; fill: string; ready: string }) {
    const cross = new Uint8Array(9 * 9 * 4);
    for (let i = 0; i < 9; i++) for (const at of [i * 9 + 4, 4 * 9 + i]) cross.fill(255, at * 4, at * 4 + 4);
    const first = new THREE.DataTexture(cross, 9, 9);
    first.needsUpdate = true;
    const textures = [first, ...[bars.empty, bars.fill, bars.ready].map((url) => new THREE.TextureLoader().load(url))];
    this.quads = textures.map((t) => {
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.colorSpace = THREE.NoColorSpace;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneMinusSrcColorFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        uniforms: { uMap: { value: t }, uPart: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D uMap; uniform float uPart; varying vec2 vUv; void main() { vec4 c = texture2D(uMap, vUv); if (c.a < 0.5 || vUv.x > uPart) discard; gl_FragColor = vec4(c.rgb, 1.0); }',
      }));
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return mesh;
    });
  }

  /** `w` by `h` pixels are drawn, `px` of them to a GUI pixel. */
  resize(w: number, h: number, px: number): void {
    this.px = px;
    const c = this.camera;
    c.left = -w / 2; c.right = w / 2; c.top = h / 2; c.bottom = -h / 2;
    c.updateProjectionMatrix();
    // The middle of the screen lies between two pixels, or in one: whole pixels either way.
    const dx = w % 2 ? 0.5 : 0, dy = h % 2 ? 0.5 : 0;
    this.quads.forEach((q, i) => {
      const [x, y, qw, qh] = PLACE[i], left = Math.round(x * px), top = Math.round(y * px), wide = Math.round(qw * px), high = Math.round(qh * px);
      q.scale.set(wide, high, 1);
      q.position.set(left + wide / 2 + dx, -(top + high / 2) + dy, 0);
    });
  }
  get scale(): number { return this.px; }

  render(gl: THREE.WebGLRenderer): void {
    const { shown, bar } = this.look;
    if (!shown) return;
    this.quads[CROSS].visible = true;
    this.quads[EMPTY].visible = bar >= 0 && bar < 17;
    this.quads[FILL].visible = bar > 0 && bar < 17;
    this.quads[READY].visible = bar === 17;
    this.quads[FILL].material.uniforms.uPart.value = bar / 16;
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.render(this.scene, this.camera);
    gl.autoClear = auto;
  }

  dispose(): void { for (const q of this.quads) { q.geometry.dispose(); (q.material.uniforms.uMap.value as THREE.Texture).dispose(); q.material.dispose(); } }
}
