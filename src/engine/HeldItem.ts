import { liveLook } from './liveLooks';
import { mapMesh, type MapSheets } from './MapSheets';
import type { ItemStack, LodestoneAt } from '../inventory/Inventory';
import * as THREE from 'three';
import { createItemMaterial, iconModel, itemModel, lightPerObject } from './itemModels';
import { tileIndex } from './tiles';
import { CROSSBOW_LOAD_TICKS, getItem } from '../inventory/items';
import type { Hand } from '../inventory/Inventory';
import { FOIL_TIME, type ChunkUniforms } from './materials';
import { MAX_BONES, MOB_FRAG, MOB_VERT } from './mobs/MobRenderer';
import { armShape, skinTexture } from './player/skinModel';
import type { Skin } from '../skin/skin';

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
  tilt: number;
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
 * @param tilt how much of the hurt tilt the player wants (vanilla damageTiltStrength, 0..1)
 */
export function viewBob(m: THREE.Matrix4, hurt: number, hurtDir: number, death: number, walked: number, bob: number, tilt = 1): THREE.Matrix4 {
  const rz = (d: number) => m.multiply(_t.makeRotationZ(d * DEG));
  const ry = (d: number) => m.multiply(_t.makeRotationY(d * DEG));
  if (death > 0) rz(40 - 8000 / (Math.min(death, 20) + 200));
  if (hurt > 0 && tilt > 0) {
    const h = Math.sin(hurt ** 4 * Math.PI) * tilt;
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

/** Vanilla's first-person display transforms: turn (degrees), shift (pixels) and size, for the right hand and the left. */
type Display = { r: [number, number, number]; t: [number, number, number]; s: number };
const TOOL: [Display, Display] = [{ r: [0, -90, 25], t: [1.13, 3.2, 1.13], s: 0.68 }, { r: [0, 90, -25], t: [1.13, 3.2, 1.13], s: 0.68 }];
/** The mace, whose heavy head would stand half outside the picture in a sword's place: held nearer to the middle, and a little lower. */
const MACE: [Display, Display] = [{ r: [0, -90, 25], t: [-1.6, 2.4, -0.6], s: 0.72 }, { r: [0, 90, -25], t: [-1.6, 2.4, -0.6], s: 0.72 }];
/** vanilla trident_in_hand: upright beside the eye, held a third of the way down. */
const TRIDENT: [Display, Display] = [{ r: [0, -90, 25], t: [-3, 17, 1], s: 1 }, { r: [0, 90, -25], t: [13, 17, 1], s: 1 }];
/** vanilla item/handheld_rod: it leans away over the water. */
const ROD: [Display, Display] = [{ r: [0, 90, 25], t: [0, 1.6, 0.8], s: 0.68 }, { r: [0, -90, -25], t: [0, 1.6, 0.8], s: 0.68 }];
/** vanilla spyglass_in_hand: a tube that stands on its end. */
const TUBE: [Display, Display] = [{ r: [0, 0, 0], t: [0, 0, 0], s: 1 }, { r: [0, 0, 0], t: [0, 0, 0], s: 1 }];
/** vanilla tooting_goat_horn: at the mouth. */
const TOOTING: [Display, Display] = [{ r: [0, -55, -5], t: [-1, -2.5, -7.5], s: 1 }, { r: [0, 115, 5], t: [0, -2.5, -7.5], s: 1 }];
const CROSSBOW: [Display, Display] = [{ r: [-90, 0, -55], t: [1.13, 3.2, 1.13], s: 0.68 }, { r: [-90, 0, 35], t: [1.13, 3.2, 1.13], s: 0.68 }];
const FLAT: [Display, Display] = [TOOL[0], TOOL[0]];
const CUBE: [Display, Display] = [{ r: [0, 45, 0], t: [0, 0, 0], s: 0.4 }, { r: [0, 225, 0], t: [0, 0, 0], s: 0.4 }];
const SHIELD: [Display, Display] = [{ r: [0, 180, 5], t: [-10, 2, -10], s: 1.25 }, { r: [0, 180, 5], t: [10, 0, -10], s: 1.25 }];
const SHIELD_UP: [Display, Display] = [{ r: [0, 180, -5], t: [-15, 5, -11], s: 1.25 }, { r: [0, 180, -5], t: [5, 5, -11], s: 1.25 }];

/** One hand: what it shows, what it is changing to, and how far it is raised. */
interface HandState {
  mesh: THREE.Mesh;
  shown: string | null;
  wanted: string | null;
  height: number;
  prevHeight: number;
  /** The picture shown in place of the item's own: a bow or crossbow being drawn, or a loaded crossbow. */
  look: string | null;
  /** A crossbow with an arrow in it. */
  shines: boolean; loaded: Load; lodestone?: LodestoneAt;
  /** The map in it: the one it should show, the one it shows, and its sheet. */
  map: number | null; shownMap: number | null; sheet: ReturnType<typeof mapMesh>;
}

/** Drinking shares the eating pose (vanilla UseAnim.DRINK); a raised shield has its own. */
export type UseKind = 'eat' | 'bow' | 'crossbow' | 'block' | 'spear' | 'trident' | 'scope' | 'toot' | 'pouch';

/** Which bow_pulling picture shows after drawing for so many ticks (vanilla bow model overrides). */
export function bowStage(ticks: number): number {
  const pull = ticks / 20;
  return pull >= 0.9 ? 2 : pull >= 0.65 ? 1 : 0;
}

/** How far back a crossbow is after so many ticks, 0 to 1 (vanilla CrossbowItem.getPowerForTime). */
export const crossbowPull = (ticks: number, needed = CROSSBOW_LOAD_TICKS): number => Math.min(1, Math.max(0, ticks) / Math.max(1, needed));

/**
 * The picture a drawn or loaded weapon shows in place of its own, or null
 * (vanilla bow and crossbow item models). `ticks`: how long it has been
 * drawn, null when it is not; `needed`: how long a crossbow takes to load.
 */
/** What is in a crossbow: an arrow, a rocket, or nothing. */
export type Load = boolean | 'rocket';
export const loadOf = (s: ItemStack | null | undefined): Load => (/rocket/i.test(s?.loaded ?? '') ? 'rocket' : !!s?.loaded);
const aims = (look: string | null): boolean => look === 'crossbow_arrow' || look === 'crossbow_rocket';
export function drawnLook(item: string | null, ticks: number | null, loaded: Load, needed?: number, lodestone?: LodestoneAt, cast = false): string | null {
  if (cast && item === 'blockbound:fishing_rod') return 'fishing_rod_cast';
  if (item !== null && ['spear', 'hurl', 'scope'].includes(getItem(item)?.use ?? '')) return `${item.slice(11)}_held`;
  const live = liveLook(item, lodestone);
  if (live) return live;
  if (item === 'blockbound:bow') return ticks === null ? null : `bow_pulling_${bowStage(ticks)}`;
  if (item === null || !getItem(item)?.loads) return null;
  if (loaded) return loaded === 'rocket' ? 'crossbow_rocket' : 'crossbow_arrow';
  if (ticks === null) return null;
  const pull = crossbowPull(ticks, needed);
  return `crossbow_pulling_${pull >= 1 ? 2 : pull >= 0.58 ? 1 : 0}`;
}

/**
 * The first-person hands: the held item (or the bare arm) on the right and
 * whatever the other hand holds on the left, with vanilla's
 * equip, swing, eat and sway animations (ItemInHandRenderer). Drawn in its
 * own scene after the world, with a cleared depth buffer, so it never clips
 * into blocks.
 */
export class HeldItem {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 10);
  private material: THREE.ShaderMaterial;
  private armGeo: THREE.BufferGeometry;
  private light: [number, number] = [1, 0];
  private hands: Record<Hand, HandState>;
  /** The hand whose fishing rod is out. */
  cast: Hand | null = null;
  private swingTime = 0;
  private swinging = false;
  /** The hand the swing belongs to (vanilla swingingArm). */
  private swingHandIs: Hand = 'main';
  private prevSwing = 0;
  private swing = 0;
  /** What is being used, by which hand: ticks so far and how long it takes; null when nothing is. */
  private use: { ticks: number; duration: number; kind: UseKind; hand: Hand } | null = null;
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
  /** 1 while posing the right hand, -1 for the left. */
  private side = 1;
  /** The main hand is the left one (vanilla Options > Skin Customization > Main Hand). */
  lefty = false;
  /** What of the outer layer of one's skin is not shown (settings SKIN_LAYERS). */
  set hides(bits: number) { this.hidden = bits; if (this.bare) this.bare.material.uniforms.uHideHeld.value = bits & (this.lefty ? 8 : 4) ? 1 : 0; }
  private hidden = 0;
  visible = true;

  /** Where the pictures of maps come from. */
  sheets: MapSheets | null = null;
  /** The left arm, while both hold a map. */
  private helper: THREE.Mesh;

  constructor(private shared: ChunkUniforms) {
    const uniforms = shared;
    this.material = createItemMaterial(uniforms, false);
    this.armGeo = armGeometry();
    const hand = (): HandState => {
      const mesh = new THREE.Mesh(this.armGeo, this.material);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      const h: HandState = { mesh, shown: null, wanted: null, height: 1, prevHeight: 1, look: null, loaded: false, shines: false, map: null, shownMap: null, sheet: mapMesh(shared, () => this.light) };
      lightPerObject(mesh, () => this.light, () => h.shines && h.shown !== null && h.shown === h.wanted);
      this.scene.add(mesh, h.sheet);
      return h;
    };
    this.hands = { main: hand(), off: hand() };
    this.helper = new THREE.Mesh(this.armGeo, this.material);
    this.helper.matrixAutoUpdate = this.helper.frustumCulled = this.helper.visible = false;
    lightPerObject(this.helper, () => this.light, () => false);
    this.scene.add(this.helper);
  }

  /** How far the arm has swung, 0 to 1. */
  swingAt(a: number): number { const d = this.swing - this.prevSwing; return this.prevSwing + (d < 0 ? d + 1 : d) * a; }

  /** What a hand holds changed (null = empty); `loaded`: a crossbow with an arrow in it; `shines`: enchanted. */
  setItem(item: string | null, hand: Hand = 'main', loaded: Load = false, shines = false, lodestone?: LodestoneAt, map: number | null = null): void {
    const h = this.hands[hand];
    h.map = map;
    if (map !== null && h.shown === item) this.fill(h); // (another map in place of this one, or one just finished)
    // Shot: it kicks back and comes up again empty.
    if (h.loaded && !loaded && item === h.wanted && item === h.shown) h.height = h.prevHeight = Math.max(0.35, h.height - 0.45);
    h.wanted = item;
    h.lodestone = lodestone;
    h.shines = shines;
    h.loaded = loaded;
  }

  /** What is drawn in a hand right now (it lags behind while the hand dips to change items). */
  shownIn(hand: Hand): string | null { return this.hands[hand].shown; }

  /** Start (or restart) the swing animation (vanilla LivingEntity.swing). */
  swingHand(hand: Hand = 'main'): void {
    if (!this.swinging || this.swingTime >= SWING_TICKS / 2 || this.swingTime < 0) {
      this.swingTime = -1;
      this.swinging = true;
      this.swingHandIs = hand;
    }
  }

  /** Progress of what is being used, or null when nothing is. */
  setUse(ticks: number | null, duration = 32, kind: UseKind = 'eat', hand: Hand = 'main'): void {
    this.use = ticks === null ? null : { ticks, duration, kind, hand };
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
    // Lower the hand, swap the model at the bottom, raise it again: the main
    // hand as the attack strength recharges (vanilla ItemInHandRenderer.tick:
    // target f^3), the other one at once.
    const f = this.strength;
    for (const hand of ['main', 'off'] as const) {
      const h = this.hands[hand];
      h.prevHeight = h.height;
      const same = h.wanted === h.shown;
      h.height += Math.max(-0.4, Math.min(0.4, (same ? (hand === 'main' ? f * f * f : 1) : 0) - h.height));
      if (!same && h.height < 0.1) {
        h.shown = h.wanted;
        h.look = null;
        this.fill(h);
      }
    }
    this.prevSwing = this.swing;
    if (this.swinging) {
      this.swingTime++;
      if (this.swingTime >= SWING_TICKS) { this.swingTime = 0; this.swinging = false; }
    } else this.swingTime = 0;
    this.swing = this.swingTime / SWING_TICKS;
    if (this.use) this.use.ticks++;
    for (const hand of ['main', 'off'] as const) {
      const h = this.hands[hand];
      const drawn = (this.use?.kind === 'bow' || this.use?.kind === 'crossbow') && this.use.hand === hand;
      const look = drawnLook(h.shown, drawn ? this.use!.ticks : null, h.loaded && h.wanted === h.shown, this.use?.kind === 'crossbow' ? this.use.duration : undefined, h.lodestone, this.cast === hand);
      if (look !== h.look && h.shown && h.shownMap === null) {
        h.look = look;
        h.mesh.geometry = look === null ? itemModel(h.shown).geometry : iconModel(look).geometry;
      }
    }
    this.prevSwayYaw = this.swayYaw;
    this.prevSwayPitch = this.swayPitch;
    this.swayYaw += (this.yaw - this.swayYaw) * 0.5;
    this.swayPitch += (this.pitch - this.swayPitch) * 0.5;
  }

  private mul(m: THREE.Matrix4): void {
    this.m.multiply(m);
  }
  /** Shift and turn, mirrored for the left hand. */
  private tr(x: number, y: number, z: number): void {
    this.mul(this.t.makeTranslation(x * this.side, y, z));
  }
  private rx(d: number): void { this.mul(this.t.makeRotationX(d * DEG)); }
  private ry(d: number): void { this.mul(this.t.makeRotationY(d * this.side * DEG)); }
  private rz(d: number): void { this.mul(this.t.makeRotationZ(d * this.side * DEG)); }

  render(gl: THREE.WebGLRenderer, f: HandFrame): void {
    // (Through a spyglass nothing of oneself is to be seen: vanilla renderHandsWithItems.)
    if (!this.visible || this.use?.kind === 'scope') return;
    this.light = f.light;
    const cam = this.camera;
    if (cam.fov !== f.fov || cam.aspect !== f.aspect) { cam.fov = f.fov; cam.aspect = f.aspect; cam.updateProjectionMatrix(); }
    const a = f.a;
    // Vanilla getAttackAnim: when the swing wraps back to 0 (it ended, or was
    // restarted part-way), the old swing is carried on to 1 rather than snapping.
    let dSwing = this.swing - this.prevSwing;
    if (dSwing < 0) dSwing += 1;
    const swing = this.prevSwing + dSwing * a;
    const drawing = this.use?.kind === 'bow' || this.use?.kind === 'crossbow';
    for (const hand of ['main', 'off'] as const) {
      const h = this.hands[hand];
      // An empty left hand stays out of sight; so does the one not drawing the bow or crossbow, and the left one
      // while the right aims a loaded crossbow (vanilla evaluateWhichHandsToRender).
      h.mesh.visible = (hand === 'main' || h.shown !== null) && !(drawing && this.use!.hand !== hand) && !(hand === 'off' && !this.use && aims(this.hands.main.look));
      if (this.unseen && !h.shown) h.mesh.visible = false; // an invisible player's bare arm
      h.sheet.visible = h.mesh.visible && h.shownMap !== null;
      if (hand === 'main') this.helper.visible = false;
      if (!h.mesh.visible) continue;
      this.side = 1;
      this.m.identity();
      // Vanilla GameRenderer.renderItemInHand: bobHurt and bobView, then the sway.
      viewBob(this.m, f.hurt, f.hurtDir, 0, f.bobPhase, f.bob, f.tilt);
      // Sway (renderHandsWithItems). Vanilla's pitch (xRot) and yaw (yRot) run
      // the other way to ours, hence the negated angles.
      const sy = this.prevSwayYaw + (this.swayYaw - this.prevSwayYaw) * a;
      const sp = this.prevSwayPitch + (this.swayPitch - this.prevSwayPitch) * a;
      this.rx(-(this.pitch - sp) / DEG * 0.1);
      this.ry(-(this.yaw - sy) / DEG * 0.1);
      this.side = (hand === 'main') !== this.lefty ? 1 : -1;
      if (h.shownMap !== null) { this.mapPose(hand, h, 1 - (h.prevHeight + (h.height - h.prevHeight) * a), this.swingHandIs === hand ? swing : 0, this.prevSwayPitch + (this.pitch - this.prevSwayPitch) * a); continue; }
      this.pose(hand, h, 1 - (h.prevHeight + (h.height - h.prevHeight) * a), this.swingHandIs === hand ? swing : 0, a);
      h.mesh.matrix.copy(this.m);
      h.mesh.matrixWorldNeedsUpdate = true;
    }
    gl.clearDepth();
    gl.render(this.scene, cam);
  }

  /** Vanilla ItemInHandRenderer.renderArmWithItem. */
  private pose(hand: Hand, h: HandState, equip: number, swing: number, a: number): void {
    const item = h.shown;
    if (!item) { this.armPose(equip, swing); return; }
    const use = this.use?.hand === hand && this.use.kind !== 'pouch' ? this.use : null;
    if (getItem(item)?.use === 'spear') { this.spearPose(item, use, equip, swing, a); return; }
    if (this.spins) {
      // vanilla: whoever spins along behind a trident has it out before them.
      this.tr(0.56, -0.52 + equip * -0.6, -0.72);
      this.tr(-0.4, 0.8, 0.3);
      this.ry(65);
      this.rz(-85);
      this.display(item);
      return;
    }
    if (use?.kind === 'eat') this.eatPose(use, a);
    else if (!use) {
      const g = Math.sqrt(swing);
      this.tr(-0.4 * Math.sin(g * Math.PI), 0.2 * Math.sin(g * Math.PI * 2), -0.2 * Math.sin(swing * Math.PI));
    }
    // applyItemArmTransform
    this.tr(0.56, -0.52 + equip * -0.6, -0.72);
    if (use?.kind === 'bow') this.bowPose(use, a);
    else if (use?.kind === 'crossbow') this.crossbowPose(use, a);
    else if (use?.kind === 'trident') this.hurlPose(use, a);
    else if (!use) {
      // applyItemArmAttackTransform
      const s = Math.sin(swing * swing * Math.PI);
      this.ry(45 + s * -20);
      const g = Math.sin(Math.sqrt(swing) * Math.PI);
      this.rz(g * -20);
      this.rx(g * -80);
      this.ry(-45);
      // A loaded crossbow is held up in the middle, along the look.
      if (aims(h.look) && hand === 'main' && swing < 0.001) { this.tr(-0.641864, 0, 0); this.ry(10); }
    }
    this.display(item, use?.kind);
  }

  /** Is the player spinning along behind a trident with Riptide? */
  spins = false;

  private display(item: string, using?: UseKind): void {
    // The item's own display transform (vanilla ItemTransform.apply: translate,
    // rotate XYZ, scale; the left hand's is given for the right and mirrored).
    const def = getItem(item), model = itemModel(item);
    const kinds = def?.use === 'block' ? (using === 'block' ? SHIELD_UP : SHIELD) : model.cube ? CUBE : def?.loads ? CROSSBOW : def?.use === 'fish' || def?.use === 'lure' ? ROD : def?.use === 'hurl' ? TRIDENT : def?.use === 'scope' ? TUBE : using === 'toot' ? TOOTING : def?.tool?.kind === 'mace' ? MACE : def?.tool || item === 'blockbound:bow' ? TOOL : FLAT;
    const d = kinds[this.side > 0 ? 0 : 1];
    this.tr(d.t[0] / 16, (d.t[1] + (model.thin ? 4.2 : 0)) / 16, d.t[2] / 16); // (vanilla thin_block: plates and carpets are held higher)
    this.mul(this.t.makeRotationFromEuler(new THREE.Euler(d.r[0] * DEG, d.r[1] * this.side * DEG, d.r[2] * this.side * DEG, 'XYZ')));
    this.mul(this.t.makeScale(d.s, d.s, d.s));
  }

  /**
   * A spear lies along the look, its point ahead. A jab draws it back a
   * little and drives it out; lowered to charge it comes up beside the eye,
   * and sinks again, step by step, as the charge loses its worth.
   */
  private spearPose(item: string, use: { ticks: number } | null, equip: number, swing: number, a: number): void {
    const c = getItem(item)!.tool!.charge!, back = swing < 0.25 ? Math.sin(swing / 0.25 * Math.PI) : 0, out = swing < 0.2 ? 0 : Math.sin(Math.min(1, (swing - 0.2) / 0.8) * Math.PI);
    let low = 0, tired = 0, shake = 0;
    if (use) {
      const t = use.ticks + a, ease = (v: number) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
      low = ease(t / c.delay);
      const s = t - c.delay;
      tired = 0.3 * ease((s - c.unseats[0]) / 8) + 0.3 * ease((s - c.pushes) / 8) + 0.4 * ease((s - c.hurts) / 8);
      shake = low >= 1 ? Math.sin(t * 1.9) * 0.0035 * (1 - tired) : 0;
    }
    // At rest it points up and in, blade turned to the eye; lowered, or thrust, it lies along the line of sight.
    const aim = Math.max(low, out);
    this.tr(0.62 - 0.24 * aim, -0.5 + equip * -0.6 + 0.2 * aim - 0.16 * tired + shake, -0.86 + 0.22 * back - 0.75 * out);
    this.rx(30 - 17 * aim - 16 * tired);
    this.ry(90 + 24 - 9 * aim);
    this.rx(38 - 14 * aim);
    this.rz(-45);
    this.mul(this.t.makeScale(1.12, 1.12, 1.12));
    this.tr(0.14, 0.14, 0);
  }

  /**
   * vanilla ItemInHandRenderer, UseAnim.BOW: the bow swings across in front
   * of the eyes, is pulled back and stretched as the draw builds up, and
   * trembles once drawn past a tenth.
   */
  private bowPose(u: { ticks: number }, a: number): void {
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

  /** vanilla ItemInHandRenderer, UseAnim.TRIDENT: lifted over the shoulder, drawn back in half a second, and then it trembles. */
  private hurlPose(u: { ticks: number }, a: number): void {
    this.tr(-0.5, 0.7, 0.1);
    this.rx(-55);
    this.ry(35.3);
    this.rz(-9.785);
    const t = u.ticks + a, f = Math.min(1, t / 10);
    if (f > 0.1) this.tr(0, Math.sin((t - 0.1) * 1.3) * (f - 0.1) * 0.004, 0);
    this.tr(0, 0, f * 0.2);
    this.mul(this.t.makeScale(1, 1, 1 + f * 0.2));
    this.ry(-45);
  }

  /** vanilla ItemInHandRenderer, UseAnim.CROSSBOW: laid across in front, pulled towards the eyes and trembling as the string comes back. */
  private crossbowPose(u: { ticks: number; duration: number }, a: number): void {
    this.tr(-0.4785682, -0.094387, 0.05731531);
    this.rx(-11.935);
    this.ry(65.3);
    this.rz(-9.785);
    const t = u.ticks + a, f = crossbowPull(t, u.duration);
    if (f > 0.1) this.tr(0, Math.sin((t - 0.1) * 1.3) * (f - 0.1) * 0.004, 0);
    this.tr(0, 0, f * 0.04);
    this.mul(this.t.makeScale(1, 1, 1 + f * 0.2));
    this.ry(-45);
  }

  /** vanilla applyEatTransform: bob at the mouth while eating. */
  private eatPose(u: { ticks: number; duration: number }, a: number): void {
    const remaining = u.duration - (u.ticks + a) + 1;
    const g = remaining / u.duration;
    if (g < 0.8) this.tr(0, Math.abs(Math.cos((remaining / 4) * Math.PI) * 0.1), 0);
    const h = 1 - Math.pow(Math.max(0, Math.min(1, g)), 27);
    this.tr(h * 0.6, h * -0.5, 0);
    this.ry(h * 90);
    this.rx(h * 10);
    this.rz(h * 30);
  }

  /**
   * A map: held out in both hands, and lowered to the lap while one looks
   * ahead; or in one hand, when the other has something too (vanilla
   * renderTwoHandedMap and renderOneHandedMap).
   */
  private mapPose(hand: Hand, h: HandState, equip: number, swing: number, pitch: number): void {
    const g = Math.sqrt(swing), s = Math.sin(g * Math.PI), put = (mesh: THREE.Mesh) => { mesh.matrix.copy(this.m); mesh.matrixWorldNeedsUpdate = true; }, arm = this.bare?.material ?? this.material;
    h.sheet.material.uniforms.uSheet.value = this.sheets?.texture(h.shownMap!) ?? null;
    if (hand === 'main' && this.hands.off.shown === null) {
      this.mul(this.t.makeTranslation(0, 0.1 * Math.sin(swing * Math.PI), -0.4 * s));
      const down = 1 - Math.cos(Math.max(0, Math.min(1, 1.1 + pitch / DEG / 45)) * Math.PI), tilt = down / 2;
      this.mul(this.t.makeTranslation(0, 0.04 - equip * 1.2 - tilt * 0.5, -0.72));
      this.rx(tilt * -85);
      const base = this.m.clone();
      for (const side of [1, -1]) {
        const mesh = side > 0 ? h.mesh : this.helper;
        this.m.copy(base);
        this.mul(this.t.makeRotationY(182 * DEG)); this.rx(45); this.mul(this.t.makeRotationZ(side * -41 * DEG));
        this.mul(this.t.makeTranslation(side * 0.3, -1.1, 0.45));
        this.mul(this.t.makeTranslation(side * -6 / 16, 6 / 16, 0));
        mesh.geometry = this.bare?.geometry ?? this.armGeo; mesh.material = arm;
        mesh.visible = !this.unseen;
        put(mesh);
      }
      this.m.copy(base);
      this.rx(s * 20);
      this.mul(this.t.makeScale(2, 2, 2));
      put(h.sheet);
      return;
    }
    const base = this.m.clone();
    this.tr(0.125, -0.125, 0);
    this.rz(10);
    this.armPose(equip, swing);
    h.mesh.visible = !this.unseen;
    put(h.mesh);
    this.m.copy(base);
    this.tr(0.125, -0.125, 0);
    this.tr(0.51, -0.08 - equip * 1.2, -0.75);
    this.tr(-0.5 * s, 0.4 * Math.sin(g * Math.PI * 2) - 0.3 * s, -0.3 * Math.sin(swing * Math.PI));
    this.rx(s * -45);
    this.ry(s * -30);
    put(h.sheet);
  }

  /** The player is invisible. */
  unseen = false;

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

  /** The bare arm in a skin of one's own; null: the usual sleeve. */
  private bare: { geometry: THREE.BufferGeometry; material: THREE.ShaderMaterial } | null = null;
  setSkin(s: Skin | null): void {
    this.bare?.material.uniforms.uSkin.value.dispose();
    this.bare?.material.dispose();
    this.bare = s && { geometry: armShape(s.slim), material: new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: MOB_VERT, fragmentShader: MOB_FRAG,
      uniforms: {
        uSkin: { value: skinTexture(s.px.slice()) }, uFogColor: this.shared.uFogColor, uFogNear: { value: 1000 }, uFogFar: { value: 2000 }, uDaylight: this.shared.uDaylight, uGamma: this.shared.uGamma,
        uLight: { value: new THREE.Vector2(1, 0) }, uTint: { value: new THREE.Color(1, 1, 1) }, uHurt: { value: 0 }, uShade: { value: 1 }, uShine: { value: 0 }, uFoil: FOIL_TIME, uHideWool: { value: 0 }, uHideHeld: { value: 0 },
        uBones: { value: Float32Array.from({ length: MAX_BONES * 16 }, (_, i) => (i % 16 % 5 === 0 ? 1 : 0)) },
      },
    }) };
    this.hides = this.hidden;
    for (const h of Object.values(this.hands)) this.fill(h);
  }
  /** Put what a hand shows into its mesh. */
  private fill(h: HandState): void {
    h.shownMap = h.shown ? h.map : null;
    const arm = !h.shown || h.shownMap !== null;
    h.mesh.geometry = !arm && h.shown ? itemModel(h.shown).geometry : this.bare?.geometry ?? this.armGeo;
    h.mesh.material = arm && this.bare ? this.bare.material : this.material;
  }

  dispose(): void {
    this.setSkin(null);
    this.armGeo.dispose();
    for (const h of Object.values(this.hands)) { h.sheet.geometry.dispose(); h.sheet.material.dispose(); }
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
