import * as THREE from 'three';
import { createItemMaterial, iconModel, itemModel, lightPerObject } from './itemModels';
import { tileIndex } from './tiles';
import type { ChunkUniforms } from './materials';

const DEG = Math.PI / 180;
/** Vanilla swing duration in ticks. */
const SWING_TICKS = 6;

/** Animation inputs from the game for one frame. */
export interface HandFrame {
  /** Tick fraction for interpolation. */
  a: number;
  /** View bobbing: distance walked (vanilla walkDist) and bob amount, or amount 0 when off. */
  bobPhase: number;
  bob: number;
  /** Hurt shake: 0..1 through vanilla's hurt animation (1 just hit, 0 none), and the hit's direction in degrees. */
  hurt: number;
  hurtDir: number;
  /** World light at the eyes (sky, block) in 0..1. */
  light: [number, number];
  /**
   * Field of view (degrees) and aspect ratio. Vanilla draws the hand at a
   * fixed 70 degrees, whatever the FOV setting (only fluids narrow it).
   */
  fov: number;
  aspect: number;
}

const _t = new THREE.Matrix4();
/**
 * Vanilla GameRenderer.bobHurt and bobView, multiplied onto `m` in view
 * space. The same shake moves the hand and (inverted, as a camera transform)
 * the world view.
 * @param hurt 0..1 through the hurt animation (hurtTime - a) / 10, 0 for none
 * @param hurtDir direction of the hit in degrees (vanilla getHurtDir; 0 for undirected damage)
 * @param death death ticks so far (+a, capped at 20), 0 while alive
 * @param walked distance walked (vanilla walkDist, interpolated)
 * @param bob bob amount (0 when view bobbing is off)
 */
export function viewBob(m: THREE.Matrix4, hurt: number, hurtDir: number, death: number, walked: number, bob: number): THREE.Matrix4 {
  const rz = (d: number) => m.multiply(_t.makeRotationZ(d * DEG));
  const ry = (d: number) => m.multiply(_t.makeRotationY(d * DEG));
  if (death > 0) rz(40 - 8000 / (Math.min(death, 20) + 200));
  if (hurt > 0) {
    const h = Math.sin(hurt ** 4 * Math.PI);
    ry(-hurtDir);
    rz(-h * 14);
    ry(hurtDir);
  }
  if (bob > 0) {
    const p = -walked * Math.PI; // vanilla: -(walkDist + delta * a)
    m.multiply(_t.makeTranslation(Math.sin(p) * bob * 0.5, -Math.abs(Math.cos(p) * bob), 0));
    rz(Math.sin(p) * bob * 3);
    m.multiply(_t.makeRotationX(Math.abs(Math.cos(p - 0.2) * bob) * 5 * DEG));
  }
  return m;
}

/** Vanilla GameRenderer.getFov(useFovSetting = false): the hand's field of view. */
export const HAND_FOV = 70;

/**
 * The first-person hand: the held item (or the bare arm) with vanilla's
 * equip, swing, eat and sway animations (ItemInHandRenderer). Drawn in its
 * own scene after the world, with a cleared depth buffer, so it never clips
 * into blocks.
 */
export class HeldItem {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 10);
  private material: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;
  private armGeo: THREE.BufferGeometry;
  private light: [number, number] = [1, 0];
  /** Item currently drawn and the one the player switched to. */
  private shown: string | null = null;
  private wanted: string | null = null;
  private height = 1;
  private prevHeight = 1;
  private swingTime = 0;
  private swinging = false;
  private prevSwing = 0;
  private swing = 0;
  /** Eating: ticks used so far and the item's use duration, or null. */
  private use: { ticks: number; duration: number; kind: 'eat' | 'bow' } | null = null;
  /** Bow pulling stage shown (-1 = the plain bow). */
  private pullStage = -1;
  /** Smoothed view angles for the hand's sway (vanilla xBob/yBob). */
  private swayYaw = 0;
  private swayPitch = 0;
  private prevSwayYaw = 0;
  private prevSwayPitch = 0;
  private yaw = 0;
  private pitch = 0;
  /** Attack strength 0-1 (vanilla getAttackStrengthScale(1)); the hand rises with it. */
  private strength = 1;
  private m = new THREE.Matrix4();
  private t = new THREE.Matrix4();
  visible = true;

  constructor(uniforms: ChunkUniforms) {
    this.material = createItemMaterial(uniforms, false);
    this.armGeo = armGeometry();
    this.mesh = new THREE.Mesh(this.armGeo, this.material);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    lightPerObject(this.mesh, () => this.light);
    this.scene.add(this.mesh);
  }

  /** The selected hotbar item changed (null = empty hand). */
  setItem(item: string | null): void {
    this.wanted = item;
  }

  /** Start (or restart) the swing animation (vanilla LivingEntity.swing). */
  swingHand(): void {
    if (!this.swinging || this.swingTime >= SWING_TICKS / 2 || this.swingTime < 0) {
      this.swingTime = -1;
      this.swinging = true;
    }
  }

  /** Eating progress, or null when not using an item. */
  setUse(ticks: number | null, duration = 32, kind: 'eat' | 'bow' = 'eat'): void {
    this.use = ticks === null ? null : { ticks, duration, kind };
  }

  /** Attack strength 0-1 for the next tick (the item dips after a swing and rises as it recharges). */
  setAttackStrength(f: number): void {
    this.strength = f;
  }

  /** Current view angles (radians); the hand lags behind them slightly. */
  setView(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.pitch = pitch;
  }

  /** 20 Hz: equip height, swing progress and sway. */
  tick(): void {
    this.prevHeight = this.height;
    // Lower the hand, swap the model at the bottom, raise it again as the
    // attack strength recharges (vanilla ItemInHandRenderer.tick: target f^3).
    const same = this.wanted === this.shown;
    const f = this.strength;
    this.height += Math.max(-0.4, Math.min(0.4, (same ? f * f * f : 0) - this.height));
    if (!same && this.height < 0.1) {
      this.shown = this.wanted;
      this.pullStage = -1;
      this.mesh.geometry = this.shown ? itemModel(this.shown).geometry : this.armGeo;
    }
    this.prevSwing = this.swing;
    if (this.swinging) {
      this.swingTime++;
      if (this.swingTime >= SWING_TICKS) { this.swingTime = 0; this.swinging = false; }
    } else this.swingTime = 0;
    this.swing = this.swingTime / SWING_TICKS;
    if (this.use) this.use.ticks++;
    // vanilla bow model overrides: pulling_0 while drawn, pulling_1 from 0.65, pulling_2 from 0.9 (pull = ticks / 20).
    const bowDrawn = this.shown === 'blockbound:bow' && this.use?.kind === 'bow';
    const pull = bowDrawn ? this.use!.ticks / 20 : 0;
    const stage = !bowDrawn ? -1 : pull >= 0.9 ? 2 : pull >= 0.65 ? 1 : 0;
    if (stage !== this.pullStage && this.shown) {
      this.pullStage = stage;
      this.mesh.geometry = stage < 0 ? itemModel(this.shown).geometry : iconModel(`bow_pulling_${stage}`).geometry;
    }
    this.prevSwayYaw = this.swayYaw;
    this.prevSwayPitch = this.swayPitch;
    this.swayYaw += (this.yaw - this.swayYaw) * 0.5;
    this.swayPitch += (this.pitch - this.swayPitch) * 0.5;
  }

  private mul(m: THREE.Matrix4): void {
    this.m.multiply(m);
  }
  private tr(x: number, y: number, z: number): void {
    this.mul(this.t.makeTranslation(x, y, z));
  }
  private rx(d: number): void { this.mul(this.t.makeRotationX(d * DEG)); }
  private ry(d: number): void { this.mul(this.t.makeRotationY(d * DEG)); }
  private rz(d: number): void { this.mul(this.t.makeRotationZ(d * DEG)); }

  render(gl: THREE.WebGLRenderer, f: HandFrame): void {
    if (!this.visible) return;
    this.light = f.light;
    const cam = this.camera;
    if (cam.fov !== f.fov || cam.aspect !== f.aspect) { cam.fov = f.fov; cam.aspect = f.aspect; cam.updateProjectionMatrix(); }
    const a = f.a;
    const equip = 1 - (this.prevHeight + (this.height - this.prevHeight) * a);
    // Vanilla getAttackAnim: when the swing wraps back to 0 (it ended, or was
    // restarted part-way), the old swing is carried on to 1 rather than snapping.
    let dSwing = this.swing - this.prevSwing;
    if (dSwing < 0) dSwing += 1;
    const swing = this.prevSwing + dSwing * a;
    this.m.identity();

    // Vanilla GameRenderer.renderItemInHand: bobHurt and bobView, then the sway.
    viewBob(this.m, f.hurt, f.hurtDir, 0, f.bobPhase, f.bob);
    // Sway (renderHandsWithItems). Vanilla's pitch (xRot) and yaw (yRot) run
    // the other way to ours, hence the negated angles.
    const sy = this.prevSwayYaw + (this.swayYaw - this.prevSwayYaw) * a;
    const sp = this.prevSwayPitch + (this.swayPitch - this.prevSwayPitch) * a;
    this.rx(-(this.pitch - sp) / DEG * 0.1);
    this.ry(-(this.yaw - sy) / DEG * 0.1);

    const item = this.shown;
    if (!item) this.armPose(equip, swing);
    else {
      const bow = this.use?.kind === 'bow';
      if (this.use && !bow) this.eatPose(a);
      else if (!bow) {
        const g = Math.sqrt(swing);
        this.tr(-0.4 * Math.sin(g * Math.PI), 0.2 * Math.sin(g * Math.PI * 2), -0.2 * Math.sin(swing * Math.PI));
      }
      // applyItemArmTransform
      this.tr(0.56, -0.52 + equip * -0.6, -0.72);
      if (bow) this.bowPose(a);
      else if (!this.use) {
        // applyItemArmAttackTransform
        const s = Math.sin(swing * swing * Math.PI);
        this.ry(45 + s * -20);
        const g = Math.sin(Math.sqrt(swing) * Math.PI);
        this.rz(g * -20);
        this.rx(g * -80);
        this.ry(-45);
      }
      // Display transform firstperson_righthand (vanilla ItemTransform.apply:
      // translate, rotate XYZ, scale), then the model centred on the origin.
      // block/block: rotation [0, 45, 0], scale 0.4. item/generated and
      // item/handheld (tools): rotation [0, -90, 25], translation
      // [1.13, 3.2, 1.13] px, scale 0.68.
      if (itemModel(item).cube) {
        this.ry(45);
        this.mul(this.t.makeScale(0.4, 0.4, 0.4));
      } else {
        this.tr(1.13 / 16, 3.2 / 16, 1.13 / 16);
        this.mul(this.t.makeRotationFromEuler(new THREE.Euler(0, -90 * DEG, 25 * DEG, 'XYZ')));
        this.mul(this.t.makeScale(0.68, 0.68, 0.68));
      }
    }
    this.mesh.matrix.copy(this.m);
    this.mesh.matrixWorldNeedsUpdate = true;
    gl.clearDepth();
    gl.render(this.scene, cam);
  }

  /**
   * vanilla ItemInHandRenderer, UseAnim.BOW: the bow swings across in front
   * of the eyes, is pulled back and stretched as the draw builds up, and
   * trembles once drawn past a tenth.
   */
  private bowPose(a: number): void {
    const u = this.use!;
    this.tr(-0.2785682, 0.18344387, 0.15731531);
    this.rx(-13.935);
    this.ry(35.3);
    this.rz(-9.785);
    const t = u.ticks + a;
    let f = t / 20;
    f = Math.min(1, (f * f + f * 2) / 3);
    if (f > 0.1) this.tr(0, Math.sin((t - 0.1) * 1.3) * (f - 0.1) * 0.004, 0);
    this.tr(0, 0, f * 0.04);
    this.mul(this.t.makeScale(1, 1, 1 + f * 0.2));
    this.ry(-45);
  }

  /** vanilla applyEatTransform: bob at the mouth while eating. */
  private eatPose(a: number): void {
    const u = this.use!;
    const remaining = u.duration - (u.ticks + a) + 1;
    const g = remaining / u.duration;
    if (g < 0.8) this.tr(0, Math.abs(Math.cos((remaining / 4) * Math.PI) * 0.1), 0);
    const h = 1 - Math.pow(Math.max(0, Math.min(1, g)), 27);
    this.tr(h * 0.6, h * -0.5, 0);
    this.ry(h * 90);
    this.rx(h * 10);
    this.rz(h * 30);
  }

  /** The bare arm reaching in from the lower right (vanilla renderPlayerArm). */
  private armPose(equip: number, swing: number): void {
    const g = Math.sqrt(swing);
    const h = -0.3 * Math.sin(g * Math.PI);
    const i = 0.4 * Math.sin(g * Math.PI * 2);
    const j = -0.4 * Math.sin(swing * Math.PI);
    this.tr(h + 0.64, i - 0.6 + equip * -0.6, j - 0.72);
    this.ry(45);
    const k = Math.sin(swing * swing * Math.PI);
    const l = Math.sin(g * Math.PI);
    this.ry(l * 70);
    this.rz(k * -20);
    this.tr(-1, 3.6, 3.5);
    this.rz(120);
    this.rx(200);
    this.ry(-135);
    this.tr(5.6, 0, 0);
    // The arm model part (renderHand draws it without the entity flip, so
    // model y 0..12 runs up towards the hand): pivot (-5, 2, 0) px, cube
    // x -8..-4, y 0..12; its centre is (-6, 6, 0).
    this.tr(-6 / 16, 6 / 16, 0);
  }

  dispose(): void {
    this.armGeo.dispose();
    this.material.dispose();
  }
}

/** A 4x12x4-texel arm (sleeve at the top), centred on its long axis, hand end at +Y. */
function armGeometry(): THREE.BufferGeometry {
  const layer = tileIndex('player_arm');
  const w = 4 / 16 / 2, len = 12 / 16;
  const y0 = -len / 2, y1 = len / 2;
  const pos: number[] = [], nrm: number[] = [], uvl: number[] = [], tint: number[] = [], idx: number[] = [];
  const quad = (pts: number[][], n: number[], uv: number[][]) => {
    const base = pos.length / 3;
    // The atlas stores tiles bottom-up (v = 0 is the bottom row), so flip v: uv here is in image space.
    pts.forEach((p, k) => { pos.push(...p); nrm.push(...n); uvl.push(uv[k][0], 1 - uv[k][1], layer); tint.push(1, 1, 1); });
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  // Sides: the sleeve rows (top of the tile) sit at the shoulder end (-Y).
  const sideUv = (u0: number) => [[u0, 0], [u0 + 0.25, 0], [u0 + 0.25, 1], [u0, 1]];
  quad([[-w, y0, w], [w, y0, w], [w, y1, w], [-w, y1, w]], [0, 0, 1], sideUv(0));
  quad([[w, y0, -w], [-w, y0, -w], [-w, y1, -w], [w, y1, -w]], [0, 0, -1], sideUv(0.25));
  quad([[w, y0, w], [w, y0, -w], [w, y1, -w], [w, y1, w]], [1, 0, 0], sideUv(0.5));
  quad([[-w, y0, -w], [-w, y0, w], [-w, y1, w], [-w, y1, -w]], [-1, 0, 0], sideUv(0.75));
  // Hand end (+Y) is skin, shoulder end (-Y) is sleeve.
  quad([[-w, y1, w], [w, y1, w], [w, y1, -w], [-w, y1, -w]], [0, 1, 0], [[0.3, 0.95], [0.55, 0.95], [0.55, 0.7], [0.3, 0.7]]);
  quad([[-w, y0, -w], [w, y0, -w], [w, y0, w], [-w, y0, w]], [0, -1, 0], [[0.3, 0.2], [0.55, 0.2], [0.55, 0.05], [0.3, 0.05]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uvl', new THREE.Float32BufferAttribute(uvl, 3));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
  g.setIndex(idx);
  return g;
}
