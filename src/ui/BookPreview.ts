import * as THREE from 'three';
import { BOOK_MODEL, PageTurner } from '../engine/EnchantBooks';
import { MAX_BONES } from '../engine/mobs/MobRenderer';
import { Pose, buildModel, poseMatrices } from '../engine/mobs/model';
import { previewMaterial } from './PlayerPreview';

/** The book on the enchanting screen (vanilla EnchantmentScreen.renderBook): it opens when there is something to offer, and leafs on when that changes. */
export class BookPreview {
  readonly canvas = document.createElement('canvas');
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 10);
  private root = new THREE.Group();
  private bones = new Float32Array(MAX_BONES * 16);
  private pose: Pose | null = null;
  private pages = new PageTurner();
  private opening = false;
  private key = '';
  private raf = 0;
  private last = 0;
  private acc = 0;
  private time = 0;

  constructor() {
    this.canvas.className = 'player-preview-canvas';
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    } catch { return; }
    const model = buildModel(BOOK_MODEL), material = previewMaterial(model.texture, this.bones);
    material.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(model.geometry, material);
    mesh.frustumCulled = false;
    this.pose = new Pose(model);
    this.root.add(mesh);
    this.scene.add(this.root);
    this.camera.position.set(0, 0, -5);
    this.camera.lookAt(0, 0, 0);
  }

  /** `key` names what lies on the table: the leaves turn when it changes. */
  show(host: HTMLElement, key: string, offers: boolean): void {
    if (!this.renderer) return;
    if (this.canvas.parentElement !== host) host.appendChild(this.canvas);
    if (key !== this.key) { this.key = key; if (key) this.pages.turn(); }
    this.opening = offers;
    if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  }

  unmount(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.pages = new PageTurner();
    this.key = '';
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const host = this.canvas.parentElement;
    if (!host?.isConnected || !this.renderer || !this.pose) { this.unmount(); return; }
    this.acc = Math.min(5, this.acc + (now - this.last) / 50);
    this.last = now;
    while (this.acc >= 1) { this.acc--; this.time++; this.pages.tick(this.opening, 0.2); }
    const w = host.clientWidth, h = host.clientHeight;
    if (w <= 0 || h <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
    const tall = 0.92, wide = tall * (w / h);
    this.camera.left = -wide / 2; this.camera.right = wide / 2; this.camera.top = tall / 2; this.camera.bottom = -tall / 2;
    this.camera.updateProjectionMatrix();
    const open = this.pages.pose(this.pose, this.time + this.acc, this.acc), shut = 1 - open;
    // Tipped back a little; shut, it shows its cover.
    this.root.rotation.set(-0.42, Math.PI / 2 - shut * Math.PI * 0.42, 0, 'XYZ');
    this.root.position.set(shut * 0.12, 0.02 + Math.sin((this.time + this.acc) * 0.1) * 0.012, 0);
    poseMatrices(this.pose, this.bones);
    this.renderer.render(this.scene, this.camera);
  };
}
