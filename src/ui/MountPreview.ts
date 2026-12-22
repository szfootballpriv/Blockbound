import * as THREE from 'three';
import type { MobExtra } from '../game/protocol';
import { MOBS, type MobType } from '../mobs/defs';
import { buildModel, Pose, poseMatrices, type BuiltModel, type ModelDef } from '../engine/mobs/model';
import { MAX_BONES, bodyArmorOf, modelFor, poseMount, skinOf } from '../engine/mobs/MobRenderer';
import { previewMaterial } from './PlayerPreview';

/** What a mount looks like now. */
export interface MountLook { type: MobType; flags: number; extra: MobExtra | null }

interface Layer { mesh: THREE.Mesh; model: BuiltModel; key: string }

/**
 * The mount in its inventory screen (vanilla HorseInventoryScreen): a live
 * model wearing its gear, seen from the front corner and turning towards
 * the mouse. It has its own small canvas, drawn only while the screen is open.
 */
export class MountPreview {
  readonly canvas = document.createElement('canvas');
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  private root = new THREE.Group();
  private bones = new Float32Array(MAX_BONES * 16);
  private body: Layer | null = null;
  private armor: Layer | null = null;
  private pose: Pose | null = null;
  private raf = 0;
  private mouse = { x: 0, y: 0 };
  private start = performance.now();
  private onMove = (e: PointerEvent) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; };

  constructor(private look: () => MountLook | null) {
    this.canvas.className = 'player-preview-canvas';
    this.scene.add(this.root);
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    } catch { this.renderer = null; }
  }

  mount(host: HTMLElement): void {
    if (!this.renderer) return;
    if (this.canvas.parentElement !== host) host.appendChild(this.canvas);
    window.addEventListener('pointermove', this.onMove);
    const r = host.getBoundingClientRect();
    this.mouse.x = r.left + r.width / 2;
    this.mouse.y = r.top + r.height * 0.4;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  unmount(): void {
    window.removeEventListener('pointermove', this.onMove);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Show `key`'s model on a layer, building it only when it changed. */
  private layer(old: Layer | null, key: string | null, make: () => ModelDef): Layer | null {
    if (key === (old?.key ?? null)) return old;
    if (old) {
      const m = old.mesh.material as THREE.ShaderMaterial;
      this.root.remove(old.mesh);
      old.mesh.geometry.dispose();
      (m.uniforms.uSkin.value as THREE.Texture).dispose();
      m.dispose();
    }
    if (!key) return null;
    const model = buildModel(make());
    const mesh = new THREE.Mesh(model.geometry, previewMaterial(model.texture, this.bones));
    mesh.frustumCulled = false;
    this.root.add(mesh);
    return { mesh, model, key };
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const host = this.canvas.parentElement, look = this.look();
    if (!host || !this.renderer || !host.isConnected) { this.unmount(); return; }
    const w = host.clientWidth, h = host.clientHeight;
    if (!look || w <= 0 || h <= 0) return;
    const skin = skinOf(look.type, look.flags, look.extra);
    const body = this.layer(this.body, `${look.type}:${skin}`, () => modelFor(look.type, skin))!;
    if (body !== this.body) { this.body = body; this.pose = new Pose(body.model); }
    const worn = bodyArmorOf(look.type, look.extra);
    this.armor = this.layer(this.armor, worn?.key ?? null, worn?.make ?? (() => modelFor(look.type, skin)));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
    const r = host.getBoundingClientRect();
    const gui = parseFloat(getComputedStyle(host).getPropertyValue('--px')) || r.height / 54;
    const f = Math.atan((r.left + r.width / 2 - this.mouse.x) / gui / 40);
    const g = Math.atan((r.top + r.height * 0.35 - this.mouse.y) / gui / 40);
    // Tall enough for the ears, with the hooves near the bottom of the box.
    const d = MOBS[look.type], view = Math.max(2.75, d.height * d.scale * 1.62), wide = view * (w / h);
    this.camera.left = -wide / 2; this.camera.right = wide / 2;
    this.camera.top = view * 0.9; this.camera.bottom = -view * 0.1;
    this.camera.position.set(0, 0, -8);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.root.scale.setScalar(d.scale);
    this.root.rotation.set(0.12 + g * 0.12, 0.62 - f * 0.45, 0, 'XYZ');
    const pose = this.pose!;
    pose.reset();
    poseMount(pose, look.type, { time: (now - this.start) / 50, headYaw: -f * 0.45, pitch: -g * 0.35, extra: look.extra });
    poseMatrices(pose, this.bones);
    this.renderer.render(this.scene, this.camera);
  };
}
