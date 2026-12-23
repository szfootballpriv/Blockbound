import * as THREE from 'three';
import { Pose, poseMatrices } from '../engine/mobs/model';
import { MAX_BONES } from '../engine/mobs/MobRenderer';
import { hitSkin, skinModel, type Hit } from '../engine/player/skinModel';
import { faceRect, type Skin, type SkinLayer, type SkinPart } from '../skin/skin';
import { previewMaterial } from './PlayerPreview';

export interface SkinViewOptions {
  /** Walk on the spot. */
  walk?: boolean;
  /** A press or a stroke on the character; `start` when it begins. Without it everything turns the character. */
  paint?(hit: Hit, start: boolean): void;
  /** The stroke is over. */
  done?(): void;
}

/** The character in a skin, to be turned round and drawn on. It has a canvas of its own. */
export class SkinView {
  readonly canvas = document.createElement('canvas');
  readonly ok: boolean;
  private gl: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40);
  private root = new THREE.Group();
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private pose: Pose | null = null;
  private skin: Skin | null = null;
  private raf = 0;
  private yaw = -0.45;
  private pitch = 0.12;
  private zoom = 1;
  /** Fingers and buttons down. */
  private down = new Map<number, { x: number; y: number; painting: boolean }>();
  private spread = 0;
  /** What to draw on: the body or what lies over it. The other parts can be put away to get at what is behind them. */
  layer: SkinLayer = 0;
  hidden = new Set<SkinPart>();
  /** The layer over the body is drawn. */
  outer = true;
  grid = false;
  private start = performance.now();

  constructor(private opts: SkinViewOptions = {}) {
    this.canvas.className = 'skin-canvas';
    try {
      this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'low-power', preserveDrawingBuffer: false });
      this.gl.setClearColor(0, 0);
      this.gl.outputColorSpace = THREE.LinearSRGBColorSpace;
    } catch { this.gl = null; }
    this.ok = !!this.gl;
    this.scene.add(this.root);
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => this.press(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    for (const n of ['pointerup', 'pointercancel'] as const) c.addEventListener(n, (e) => this.lift(e));
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.scale(Math.exp(-e.deltaY * 0.0012)); }, { passive: false });
  }

  private scale(by: number): void { this.zoom = Math.max(0.8, Math.min(4, this.zoom * by)); }
  /** Seen from this side (radians; 0 the face). */
  turnTo(yaw: number): void { this.yaw = yaw; this.pitch = 0.08; }
  get facing(): number { return this.yaw; }

  setSkin(s: Skin): void {
    if (!this.ok) return;
    this.skin = s;
    const model = skinModel(s), bones = this.mesh?.material.uniforms.uBones.value as Float32Array | undefined ?? new Float32Array(MAX_BONES * 16);
    if (!this.mesh) {
      const m = previewMaterial(model.texture, bones);
      m.side = THREE.DoubleSide;
      m.uniforms.uGrid = { value: 0 };
      // Thin lines between the pixels.
      m.fragmentShader = m.fragmentShader.replace('uniform sampler2D uSkin;', 'uniform sampler2D uSkin;\nuniform float uGrid;')
        .replace('float fog = ', 'vec2 cell = vUv * 64.0, near = abs(fract(cell - 0.5) - 0.5) / fwidth(cell); float line = 1.0 - min(1.0, min(near.x, near.y)); col = mix(col, vec3(dot(col, vec3(0.33)) > 0.5 ? 0.0 : 1.0), line * uGrid * 0.35);\n  float fog = ');
      this.mesh = new THREE.Mesh(model.geometry, m);
      this.mesh.frustumCulled = false;
      this.root.add(this.mesh);
      this.pose = new Pose(model);
    } else {
      (this.mesh.material.uniforms.uSkin.value as THREE.Texture).dispose();
      this.mesh.geometry = model.geometry;
      this.mesh.material.uniforms.uSkin.value = model.texture;
    }
  }
  /** The pixels of the skin have changed. */
  refresh(): void { if (this.mesh) (this.mesh.material.uniforms.uSkin.value as THREE.Texture).needsUpdate = true; }

  /** What of the skin is under a point of the page. */
  at(x: number, y: number): Hit | null {
    if (!this.skin || !this.mesh) return null;
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    this.root.updateMatrixWorld(true);
    ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), this.camera);
    const back = this.root.matrixWorld.clone().invert(), o = ray.ray.origin.clone().applyMatrix4(back).multiplyScalar(16), d = ray.ray.direction.clone().transformDirection(back);
    const from: [number, number, number] = [o.x, o.y, o.z], to: [number, number, number] = [d.x, d.y, d.z], shown = (p: SkinPart) => !this.hidden.has(p);
    return hitSkin(from, to, this.skin.slim, this.layer, shown);
  }
  /** Where on the page the middle of a pixel of a part's front is (for tests). */
  whereIs(part: SkinPart, u: number, v: number): { x: number; y: number } | null {
    if (!this.skin) return null;
    const w = this.canvas.getBoundingClientRect(), r = faceRect(part, this.layer, 'front', this.skin.slim);
    for (let y = w.top + 1; y < w.bottom; y += 2) for (let x = w.left + 1; x < w.right; x += 2) {
      const h = this.at(x, y);
      if (h && h.part === part && h.face === 'front' && h.x === r.x + u && h.y === r.y + v) { const n = this.at(x + 2, y + 2); if (n && n.x === h.x && n.y === h.y) return { x: x + 1, y: y + 1 }; }
    }
    return null;
  }

  private press(e: PointerEvent): void {
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* gone again already */ }
    // A second finger: both turn and zoom from now on.
    if (this.down.size) for (const d of this.down.values()) { if (d.painting) this.opts.done?.(); d.painting = false; }
    const hit = !this.down.size && e.button === 0 && this.opts.paint ? this.at(e.clientX, e.clientY) : null;
    this.down.set(e.pointerId, { x: e.clientX, y: e.clientY, painting: !!hit });
    this.spread = 0;
    if (hit) this.opts.paint!(hit, true);
  }
  private move(e: PointerEvent): void {
    const d = this.down.get(e.pointerId);
    if (!d) return;
    if (d.painting) {
      // Every pixel on the way, however fast the hand.
      const n = Math.max(1, Math.ceil(Math.hypot(e.clientX - d.x, e.clientY - d.y) / 4));
      for (let i = 1; i <= n; i++) { const hit = this.at(d.x + (e.clientX - d.x) * i / n, d.y + (e.clientY - d.y) * i / n); if (hit) this.opts.paint!(hit, false); }
    } else {
      const k = 0.011 / this.down.size;
      this.yaw += (e.clientX - d.x) * k;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + (e.clientY - d.y) * k));
    }
    d.x = e.clientX; d.y = e.clientY;
    if (this.down.size === 2) {
      const [a, b] = [...this.down.values()], s = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.spread) this.scale(s / this.spread);
      this.spread = s;
    }
  }
  private lift(e: PointerEvent): void {
    const d = this.down.get(e.pointerId);
    this.down.delete(e.pointerId);
    this.spread = 0;
    if (d?.painting) this.opts.done?.();
  }

  mount(host: HTMLElement): void {
    host.appendChild(this.canvas);
    if (this.ok && !this.raf) this.raf = requestAnimationFrame(this.frame);
  }
  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.canvas.remove();
    (this.mesh?.material.uniforms.uSkin.value as THREE.Texture | undefined)?.dispose();
    this.mesh?.material.dispose();
    this.gl?.dispose();
    this.gl?.forceContextLoss();
    this.gl = null;
  }

  private frame = (now: number): void => {
    const c = this.canvas;
    // Its screen was taken away: nobody has to remember to stop it.
    if (!c.isConnected) { this.dispose(); return; }
    this.raf = requestAnimationFrame(this.frame);
    const w = c.clientWidth, h = c.clientHeight, gl = this.gl!;
    if (!w || !h || !this.pose || !this.mesh) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { gl.setPixelRatio(dpr); gl.setSize(w, h, false); }
    // All of it fits at zoom 1, whatever the shape of the canvas.
    const away = 1.16 / Math.tan(this.camera.fov / 2 * Math.PI / 180) * Math.max(1, 0.62 / (w / h));
    this.camera.aspect = w / h;
    this.camera.position.set(0, 0, -away / this.zoom);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.root.rotation.set(-this.pitch, this.yaw, 0);
    this.root.position.set(0, -1, 0).applyEuler(this.root.rotation);
    const t = (now - this.start) / 50, { pose } = this;
    pose.reset();
    if (this.opts.walk) {
      const a = Math.cos(t * 0.3) * 0.55;
      pose.get('legR').rx = a; pose.get('legL').rx = -a; pose.get('armR').rx = -a * 0.8; pose.get('armL').rx = a * 0.8;
      pose.get('armR').rz = 0.05; pose.get('armL').rz = -0.05;
    }
    for (const p of this.hidden) pose.get(p).scale = 0;
    const m = this.mesh.material.uniforms;
    poseMatrices(pose, m.uBones.value as Float32Array);
    m.uHideHeld.value = this.outer ? 0 : 1;
    m.uGrid.value = this.grid ? 1 : 0;
    gl.render(this.scene, this.camera);
  };
}
