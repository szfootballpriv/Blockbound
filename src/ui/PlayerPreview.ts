import * as THREE from 'three';
import type { ItemStack } from '../inventory/Inventory';
import { ARMOR_SLOTS, type ArmorSlot } from '../inventory/items';
import { buildModel, Pose, poseMatrices, type BuiltModel } from '../engine/mobs/model';
import { MAX_BONES, MOB_FRAG, MOB_VERT } from '../engine/mobs/MobRenderer';
import { PLAYER, wornModel, playerModel } from '../engine/player/playerModel';
import type { Outfit } from '../net/wire';
import type { Skin } from '../skin/skin';
import { skinModel } from '../engine/player/skinModel';
import { FOIL_TIME } from '../engine/materials';
import { glints } from './itemText';
import { createItemMaterial, iconModel, itemModel, lightPerObject } from '../engine/itemModels';
import { drawnLook, loadOf } from '../engine/HeldItem';
import { FOLDED, WINGS, poseWings } from '../engine/player/wings';
import { ELYTRA } from '../player/glide';
import { heldKind, heldMatrix } from '../engine/mobs/MobRenderer';
import type { ChunkUniforms } from '../engine/materials';

/**
 * The mob shader with inventory lighting (vanilla
 * Lighting.setupForEntityInInventory): a key light from the front-left above
 * and a fill from the front-right, so the face is well lit.
 */
const PREVIEW_VERT = MOB_VERT
  .replace('vec3 l0 = normalize(vec3(0.2, 1.0, -0.7));', 'vec3 l0 = normalize(vec3(0.45, 0.55, -1.0));')
  .replace('vec3 l1 = normalize(vec3(-0.2, 1.0, 0.7));', 'vec3 l1 = normalize(vec3(-0.6, 0.15, -0.5));')
  .replace('vShade = min(1.0, 0.4 + 0.6 * (max(dot(n, l0), 0.0) + max(dot(n, l1), 0.0)));', 'vShade = min(1.0, 0.42 + 0.5 * max(dot(n, l0), 0.0) + 0.3 * max(dot(n, l1), 0.0));');

/** The mob shader lit for a screen, on `texture` and `bones`. */
export function previewMaterial(texture: THREE.Texture, bones: Float32Array): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      uSkin: { value: texture },
      uFogColor: { value: new THREE.Color(0, 0, 0) }, uFogNear: { value: 1000 }, uFogFar: { value: 2000 },
      uDaylight: { value: 1 }, uGamma: { value: 0 }, uLight: { value: new THREE.Vector2(1, 1) },
      uTint: { value: new THREE.Color(1, 1, 1) }, uHurt: { value: 0 }, uShade: { value: 1 }, uShine: { value: 0 }, uFoil: FOIL_TIME, uHideWool: { value: 0 }, uHideHeld: { value: 0 },
      uBones: { value: bones },
    },
    vertexShader: PREVIEW_VERT, fragmentShader: MOB_FRAG,
  });
  }

/**
 * The 3D player in the inventory screen (vanilla
 * InventoryScreen.renderEntityInInventoryFollowsMouse): the body turns
 * towards the mouse, the head turns and nods further, the arms sway gently
 * and the chest breathes. Worn armor is drawn on its layers. It has its own
 * small canvas and renders only while the screen is open.
 */
export class PlayerPreview {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  private root = new THREE.Group();
  private player: { model: BuiltModel; pose: Pose; mesh: THREE.Mesh; bones: Float32Array } | null = null;
  private armor = new Map<string, THREE.Mesh>();
  private worn: (string | null)[] = [null, null, null, null];
  private raf = 0;
  private mouse = { x: 0, y: 0 };
  private start = performance.now();
  private onMove = (e: PointerEvent) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; };
  /** False when WebGL is unavailable (the caller shows a flat picture instead). */
  readonly ok: boolean;

  /** What the hands hold. */
  private held: ({ id: string; look: string | null; mesh: THREE.Mesh; shines: boolean } | null)[] = [null, null];
  private itemMaterial: THREE.ShaderMaterial | null = null;

  /** `world` is where the block and item pictures come from (without it the hands stay empty). */
  constructor(world: ChunkUniforms | null = null) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'player-preview-canvas';
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    } catch {
      this.renderer = null;
    }
    this.ok = !!this.renderer;
    if (!this.ok) return;
    const model = buildModel(PLAYER);
    const pose = new Pose(model);
    const bones = new Float32Array(MAX_BONES * 16);
    const mesh = new THREE.Mesh(model.geometry, this.material(model.texture, bones));
    mesh.frustumCulled = false;
    this.root.add(mesh);
    this.player = { model, pose, mesh, bones };
    this.scene.add(this.root);
    if (world) this.itemMaterial = createItemMaterial({ ...world, uDaylight: { value: 1 }, uGamma: { value: 0 } }, false);
    this.camera.position.set(0, 0.95, -4);
    this.camera.lookAt(0, 0.95, 0);
  }

  private material(texture: THREE.Texture, bones: Float32Array): THREE.ShaderMaterial { return previewMaterial(texture, bones); }

  private look: unknown = '';
  /** Another set of clothes, or a skin over them all. */
  setLook(o: Outfit | null, skin: Skin | null = null, hide = 0): void {
    if (this.player) (this.player.mesh.material as THREE.ShaderMaterial).uniforms.uHideHeld.value = hide * 2;
    const key = skin ?? (o ? `${o.shirt},${o.hair},${o.skin}` : '');
    if (!this.player || key === this.look) return;
    this.look = key;
    const model = skin ? skinModel(skin) : buildModel(o ? playerModel('player', o) : PLAYER), m = this.player.mesh.material as THREE.ShaderMaterial;
    (m.uniforms.uSkin.value as THREE.Texture).dispose();
    m.uniforms.uSkin.value = model.texture;
    m.side = skin ? THREE.DoubleSide : THREE.FrontSide;
    m.needsUpdate = true;
    // The bones are the same ones in the same order.
    this.player.mesh.geometry = model.geometry;
  }

  /** Show the armor worn in `armor` (head to feet). */
  setArmor(armor: readonly (ItemStack | null)[]): void {
    if (!this.player) return;
    ARMOR_SLOTS.forEach((slot: ArmorSlot, i) => {
      const s = armor[i];
      if (slot === 'chest') this.setWings(s?.item === ELYTRA, !!s && glints(s));
      const look = wornModel(slot, s?.item, s?.trim ? `${s.trim.pattern}:${s.trim.material}` : undefined, s?.dye), m = look?.key ?? null;
      if (m && m === this.worn[i]) (this.armor.get(m)!.material as THREE.ShaderMaterial).uniforms.uShine.value = glints(s) ? 1 : 0;
      if (m === this.worn[i]) return;
      const old = this.worn[i] ? this.armor.get(this.worn[i]!) : undefined;
      if (old) old.visible = false;
      this.worn[i] = m;
      if (!look) return;
      const key = look.key;
      let mesh = this.armor.get(key);
      if (!mesh) {
        const built = buildModel(look.make());
        mesh = new THREE.Mesh(built.geometry, this.material(built.texture, this.player!.bones));
        mesh.frustumCulled = false;
        this.armor.set(key, mesh);
        this.root.add(mesh);
      }
      (mesh.material as THREE.ShaderMaterial).uniforms.uShine.value = glints(s) ? 1 : 0;
      mesh.visible = true;
    });
  }

  private wings: { mesh: THREE.Mesh; pose: Pose; bones: Float32Array } | null = null;
  private setWings(on: boolean, shines: boolean): void {
    if (on && !this.wings) {
      const model = buildModel(WINGS), bones = new Float32Array(MAX_BONES * 16), mesh = new THREE.Mesh(model.geometry, this.material(model.texture, bones));
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.wings = { mesh, pose: new Pose(model), bones };
    }
    if (!this.wings) return;
    this.wings.mesh.visible = on;
    (this.wings.mesh.material as THREE.ShaderMaterial).uniforms.uShine.value = shines ? 1 : 0;
  }

  /** Show what the right hand and the left hold. */
  setHeld(main: ItemStack | null, off: ItemStack | null): void {
    if (!this.player || !this.itemMaterial) return;
    [main, off].forEach((s, i) => {
      const old = this.held[i], id = s?.item ?? null, look = drawnLook(id, null, loadOf(s), undefined, s?.lodestone);
      if ((old?.id ?? null) === id && (old?.look ?? null) === look && (old?.shines ?? false) === glints(s)) return;
      if (old) this.root.remove(old.mesh);
      this.held[i] = null;
      if (!id) return;
      const mesh = new THREE.Mesh((look ? iconModel(look) : itemModel(id)).geometry, this.itemMaterial!);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      const shines = glints(s);
      lightPerObject(mesh, () => [1, 1], () => shines);
      this.root.add(mesh);
      this.held[i] = { id, look, mesh, shines };
    });
  }

  /** Begin rendering into `host` (sized by CSS). */
  mount(host: HTMLElement): void {
    if (!this.ok) return;
    if (this.canvas.parentElement !== host) host.appendChild(this.canvas);
    window.addEventListener('pointermove', this.onMove);
    const r = host.getBoundingClientRect();
    this.mouse.x = r.left + r.width / 2;
    this.mouse.y = r.top + r.height * 0.3;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  unmount(): void {
    window.removeEventListener('pointermove', this.onMove);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const host = this.canvas.parentElement;
    if (!host || !this.renderer || !this.player || !host.isConnected) { this.unmount(); return; }
    const w = host.clientWidth, h = host.clientHeight;
    if (w <= 0 || h <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
    // Frame the 1.8-block player with a little room above, feet near the bottom (vanilla scale 30 in a 49x70 box).
    const viewH = 2.55, viewW = viewH * (w / h);
    this.camera.left = -viewW / 2; this.camera.right = viewW / 2;
    this.camera.top = 2.2; this.camera.bottom = 2.2 - viewH;
    this.camera.position.set(0, 0, -4);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    // vanilla: f = atan((cx - mouseX) / 40), g = atan((cy - mouseY) / 40), in GUI pixels.
    const r = host.getBoundingClientRect();
    const gui = parseFloat(getComputedStyle(host).getPropertyValue('--px')) || r.height / 72;
    const f = Math.atan((r.left + r.width / 2 - this.mouse.x) / gui / 40);
    const g = Math.atan((r.top + r.height * 0.28 - this.mouse.y) / gui / 40);
    const t = (now - this.start) / 50; // ticks
    const { pose, bones } = this.player;
    pose.reset();
    // Body yaw f*20 deg, head yaw f*40 deg (so the head turns 20 deg past the body), head pitch -g*20 deg.
    this.root.rotation.set(g * 10 * Math.PI / 180, -f * 20 * Math.PI / 180, 0);
    const head = pose.get('head');
    head.ry = -f * 20 * Math.PI / 180;
    head.rx = g * 20 * Math.PI / 180;
    // vanilla AnimationUtils.bobArms: a slow sway, plus a breath in the chest.
    const armR = pose.get('armR'), armL = pose.get('armL');
    armR.rz = Math.cos(t * 0.09) * 0.05 + 0.05;
    armL.rz = -(Math.cos(t * 0.09) * 0.05 + 0.05);
    armR.rx = Math.sin(t * 0.067) * 0.05;
    armL.rx = -Math.sin(t * 0.067) * 0.05;
    // vanilla poseRightArm / poseLeftArm: an arm with something in its hand is held out a little.
    if (this.held[0]) armR.rx += Math.PI / 10;
    if (this.held[1]) armL.rx += Math.PI / 10;
    const breath = Math.sin(t * 0.05) * 0.15;
    pose.get('body').oy = 0;
    head.oy = breath * 0.4;
    armR.oy = breath * 0.4;
    armL.oy = breath * 0.4;
    poseMatrices(pose, bones);
    if (this.wings?.mesh.visible) { poseWings(this.wings.pose, pose, FOLDED, false); poseMatrices(this.wings.pose, this.wings.bones); }
    this.held.forEach((h, k) => {
      if (!h) return;
      const at = pose.model.index.get(k ? 'armL' : 'armR')!;
      h.mesh.matrix.multiplyMatrices(pose.world[at], heldMatrix(heldKind(h.id), pose.model.parts[at].pivot, new THREE.Matrix4(), k === 1));
      h.mesh.matrixWorldNeedsUpdate = true;
    });
    this.renderer.render(this.scene, this.camera);
  };
}
