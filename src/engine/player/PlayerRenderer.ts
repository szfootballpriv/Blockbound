import type { ArrowTarget } from '../../server/arrows';
import { markGlow } from '../glow';
import * as THREE from 'three';
import {
  PLAYER_DEAD, PLAYER_GLIDING, PLAYER_ON_FIRE, PLAYER_ON_GROUND, PLAYER_PRONE, PLAYER_SLEEPING, PLAYER_SNEAKING, PLAYER_SPINNING, PLAYER_USING, PLAYER_USING_OFF,
  type PlayerEvent, type PlayerLook, type PlayerState,
} from '../../game/protocol';
import { ARMOR_SLOTS, getItem } from '../../inventory/items';
import type { Hand } from '../../inventory/Inventory';
import { rayBox } from '../../interaction/raycast';
import { PLAYER_WIDTH, eyeHeight, poseHeight } from '../../player/physics';
import { FOIL_TIME, type ChunkUniforms } from '../materials';
import type { LightProbe } from '../ItemEntities';
import { crossbowPull, drawnLook } from '../HeldItem';
import { ELYTRA } from '../../player/glide';
import { WHIRL } from './whirl';
import { FOLDED, WINGS, fold, poseWings, wingsFor, type WingAngles } from './wings';
import { createItemMaterial, iconModel, itemModel, lightPerObject } from '../itemModels';
import { NameLabels } from '../mobs/leads';
import { MAX_BONES, MOB_FRAG, MOB_VERT, heldKind, heldMatrix, type HeldKind } from '../mobs/MobRenderer';
import { Pose, buildModel, poseMatrices, type BuiltModel, type ModelDef } from '../mobs/model';
import { wornModel, playerModel, type PlayerSkin } from './playerModel';
import { posePlayer, type ArmPose } from './pose';
import { skinModel } from './skinModel';
import type { OwnSkin } from '../../net/wire';
import type { Struck } from '../../net/blows';
import type { Skin } from '../../skin/skin';

/** vanilla PlayerRenderer.scale. */
const SCALE = 0.9375;
const SWING_TICKS = 6;
/** A body lies this long before it goes up in smoke (vanilla deathTime 20). */
const DEATH_TICKS = 20;
const SHIELD = 'blockbound:shield';
const NAME_RANGE = 64, NAME_RANGE_SNEAKING = 32;

/** An item in a fist. */
interface Held { id: string; mesh: THREE.Mesh; look: string | null }

type Skins = (own: OwnSkin) => Skin | null | Promise<Skin | null>;
interface Replica {
  id: number;
  playerId: string;
  name: string;
  px: number; py: number; pz: number;
  x: number; y: number; z: number;
  pyaw: number; yaw: number;
  ppitch: number; pitch: number;
  /** The way the body faces: it follows the feet and the head lazily (vanilla yBodyRot). */
  pbody: number; body: number;
  flags: number;
  look: PlayerLook;
  walkPos: number; walkSpeed: number; walkSpeedOld: number;
  swing: number; swinging: boolean; swingOff: boolean;
  hurtTime: number;
  deathTime: number;
  /** Ticks the item in use has been used for. */
  use: number;
  age: number;
  light: [number, number];
  moveDist: number; nextStep: number; wet: boolean;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  pose: Pose;
  armor: (THREE.Mesh | null)[];
  armorKey: (string | null)[];
  held: Record<Hand, Held | null>;
  /** Elytra on the back: how far open they are, were, and since when they carry. */
  wings: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; pose: Pose; at: WingAngles; was: WingAngles } | null;
  /** The water about them while Riptide spins them. */
  whirl?: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; pose: Pose };
  aloft: number; lean: number; wasLean: number;
  /** How far stretched out to swim or crawl. */
  swim: number; wasSwim: number;
  labels: NameLabels;
  /** What is written under its name. */
  words: NameLabels | null;
  /** The skin it wears, if one of its own. */
  own?: string;
  /** The one it has, seen or not, and what it is drawn in without. */
  skin?: OwnSkin;
  plain: { model: BuiltModel; material: THREE.ShaderMaterial };
  /** What it rides. */
  seated?: Seated | null;
}

/** On an animal, or in a boat that faces `yaw`, perhaps with the hands at its wheel. */
export interface Seated { boat: boolean; yaw: number; helm: boolean }

const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const HANDS: Record<string, THREE.Matrix4> = {};
const wrap = (a: number) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

/**
 * The other players in the world: where the server says they are, eased
 * between ticks, walking, striking, sneaking, blocking, drawing bows, hurt
 * and dying as vanilla draws them, in the armor and with the items they
 * really carry.
 */
export class PlayerRenderer {
  readonly group = new THREE.Group();
  private players = new Map<number, Replica>();
  private assets = new Map<string, { model: BuiltModel; material: THREE.ShaderMaterial }>();
  private itemMaterial: THREE.ShaderMaterial;
  onStep: ((x: number, y: number, z: number) => void) | null = null;
  /** A stroke through water, or a fall into it (`into`), at a speed. */
  onSwim: ((x: number, y: number, z: number, vx: number, vy: number, vz: number, into: boolean) => void) | null = null;
  inWater: (x: number, y: number, z: number) => boolean = () => false;
  /** Whose outline shows through walls, for this viewer alone (by player id). */
  private outlines: ReadonlySet<string> | null = null;
  outline(ids: readonly string[] | undefined): void {
    const key = ids?.join() ?? '', was = this.outlines ? [...this.outlines].join() : '';
    if (key === was) return;
    this.outlines = ids?.length ? new Set(ids) : null;
    for (const r of this.players.values()) markGlow(r.mesh, !!r.look.glowing || !!this.outlines?.has(r.playerId));
  }
  /** What a player rides, by their id. */
  seats: ((playerId: string) => Seated | null) | null = null;
  onPoof: ((x: number, y: number, z: number, width: number, height: number) => void) | null = null;
  onEffect: ((x: number, y: number, z: number, colour: number) => void) | null = null;
  /** Crumbs from the mouth of someone eating: every fourth tick once started (vanilla shouldTriggerItemUseEffects). */
  onEat: ((item: string, x: number, y: number, z: number, yaw: number, drink: boolean) => void) | null = null;

  constructor(private uniforms: ChunkUniforms, private light: LightProbe) {
    this.itemMaterial = createItemMaterial(uniforms);
  }

  get count(): number { return this.players.size; }
  /** The first other player this is true of. */
  near(test: (p: { x: number; y: number; z: number }) => boolean): { x: number; y: number; z: number } | null {
    for (const p of this.players.values()) if (test(p)) return p;
    return null;
  }

  /** Where the skins of others come from (at once if it has them); null: everybody in the game's own clothes. */
  get skins(): Skins | null { return this.from; }
  set skins(f: Skins | null) {
    const was = this.from;
    this.from = f;
    // Switched on or off: that goes for those who are here already, too.
    if (!was !== !f) for (const r of this.players.values()) if (f) this.clothe(r); else this.unwear(r);
  }
  private from: Skins | null = null;

  private asset(key: string, make: () => ModelDef | BuiltModel): { model: BuiltModel; material: THREE.ShaderMaterial } {
    let a = this.assets.get(key);
    if (!a) {
      const def = make(), model = 'paint' in def ? buildModel(def) : def, u = this.uniforms;
      if ('paint' in def) model.geometry.boundingSphere!.radius += 1.2; // room for reach, and for falling over
      a = { model, material: new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: {
          uSkin: { value: model.texture }, uFogColor: u.uFogColor, uFogNear: u.uFogNear, uFogFar: u.uFogFar, uDaylight: u.uDaylight, uGamma: u.uGamma,
          uLight: { value: new THREE.Vector2(1, 0) }, uTint: { value: new THREE.Color(1, 1, 1) }, uHurt: { value: 0 }, uShade: { value: 1 }, uShine: { value: 0 }, uFoil: FOIL_TIME,
          uHideWool: { value: 0 }, uHideHeld: { value: 0 }, uBones: { value: new Float32Array(MAX_BONES * 16) },
        },
        vertexShader: MOB_VERT, fragmentShader: MOB_FRAG,
      }) };
      this.assets.set(key, a);
    }
    return a;
  }

  /** A mesh of `key`'s model with uniforms of its own; `like` shares light and bones with a body. */
  private mesh(key: string, make: () => ModelDef, like?: THREE.ShaderMaterial): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const a = this.asset(key, make), material = a.material.clone();
    for (const k of ['uSkin', 'uFogColor', 'uFogNear', 'uFogFar', 'uDaylight', 'uGamma', 'uFoil'] as const) material.uniforms[k] = a.material.uniforms[k];
    if (like) for (const k of ['uLight', 'uBones'] as const) material.uniforms[k] = like.uniforms[k];
    else material.uniforms.uBones = { value: new Float32Array(MAX_BONES * 16) };
    const mesh = new THREE.Mesh(a.model.geometry, material);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  /** The colour somebody's name is written in: that of their side. */
  nameColour: ((playerId: string) => string) | null = null;
  /** A line under the name of somebody this far away. */
  below: ((playerId: string, far: number) => string | null) | null = null;
  /** How much higher a name hangs, where many stand side by side. */
  nameLift: ((playerId: string) => number) | null = null;

  add(s: PlayerState): void {
    this.remove(s.id);
    const skin: PlayerSkin = s.skin ?? 'player', make = () => playerModel(skin, s.outfit), look = `skin:${skin}:${s.outfit ? Object.values(s.outfit).join() : ''}`;
    const mesh = this.mesh(look, make);
    const labels = new NameLabels();
    const r: Replica = {
      id: s.id, playerId: s.playerId, name: s.name, px: s.x, py: s.y, pz: s.z, x: s.x, y: s.y, z: s.z, pyaw: s.yaw, yaw: s.yaw, ppitch: s.pitch, pitch: s.pitch, pbody: s.yaw, body: s.yaw,
      flags: s.flags, look: s.look, walkPos: 0, walkSpeed: 0, walkSpeedOld: 0, swing: 0, swinging: false, swingOff: false, hurtTime: 0, deathTime: s.flags & PLAYER_DEAD ? DEATH_TICKS : 0, use: 0, age: 0,
      light: this.light(s.x, s.y + 1, s.z), moveDist: 0, nextStep: 1, wet: false, mesh, material: mesh.material, pose: new Pose(this.asset(look, make).model),
      armor: [null, null, null, null], armorKey: [null, null, null, null], held: { main: null, off: null }, wings: null, aloft: 0, lean: 0, wasLean: 0, swim: 0, wasSwim: 0, labels, words: null, skin: s.outfit?.own, plain: this.asset(look, make),
    };
    this.players.set(s.id, r);
    this.group.add(mesh, labels.group);
    this.dress(r);
    this.clothe(r);
  }

  /** Into their own skin, as soon as it is here. */
  private clothe(r: Replica): void {
    const own = r.skin;
    if (!own?.id || !this.skins) return;
    const wear = (k: Skin | null) => { if (k && this.skins && this.players.get(r.id) === r) this.wear(r, `own:${own.id}`, k); }, got = this.skins(own);
    if (got instanceof Promise) void got.then(wear, () => undefined); else wear(got);
  }

  /** Into a skin of one's own: the same bones, another surface. */
  private wear(r: Replica, key: string, skin: Skin): void {
    const a = this.asset(key, () => skinModel(skin));
    r.own = key;
    r.mesh.geometry = a.model.geometry;
    r.material.uniforms.uSkin = a.material.uniforms.uSkin;
    // (One looks through the holes of a hat at the inside of it.)
    r.material.side = THREE.DoubleSide;
    r.material.needsUpdate = true;
  }
  private unwear(r: Replica): void {
    if (!r.own) return;
    r.mesh.geometry = r.plain.model.geometry;
    r.material.uniforms.uSkin = r.plain.material.uniforms.uSkin;
    r.material.side = THREE.FrontSide;
    r.material.needsUpdate = true;
    const own = r.own;
    r.own = undefined;
    this.letGo(own);
  }

  remove(id: number): void {
    const r = this.players.get(id);
    if (!r) return;
    this.group.remove(r.mesh, r.labels.group);
    if (r.words) this.group.remove(r.words.group);
    r.material.dispose();
    for (const a of r.armor) if (a) (a.material as THREE.Material).dispose();
    r.wings?.mesh.material.dispose();
    this.players.delete(id);
    if (r.own) this.letGo(r.own);
  }
  /** Skins come and go, so one nobody is in any more is not kept. */
  private letGo(own: string): void {
    if ([...this.players.values()].some((o) => o.own === own)) return;
    const a = this.assets.get(own);
    a?.model.texture.dispose();
    a?.material.dispose();
    this.assets.delete(own);
  }

  /** Apply a server move batch: [id, x, y, z, yaw, pitch, ...]. */
  moves(data: number[]): void {
    for (let i = 0; i + 5 < data.length; i += 6) {
      const r = this.players.get(data[i]);
      if (!r) continue;
      [r.x, r.y, r.z, r.yaw, r.pitch] = data.slice(i + 1, i + 6);
      // Carried off somewhere else (a new round): no sliding there.
      if ((r.x - r.px) ** 2 + (r.y - r.py) ** 2 + (r.z - r.pz) ** 2 > 64) { r.px = r.x; r.py = r.y; r.pz = r.z; r.pyaw = r.yaw; r.pbody = r.body = r.yaw; }
    }
  }

  setData(id: number, flags: number, look?: PlayerLook): void {
    const r = this.players.get(id);
    if (!r) return;
    const using = PLAYER_USING | PLAYER_USING_OFF;
    if ((r.flags & using) !== (flags & using)) r.use = 0;
    r.flags = flags;
    if (!(flags & PLAYER_DEAD)) r.deathTime = 0;
    if (look) { r.look = look; this.dress(r); }
  }

  event(id: number, ev: PlayerEvent): void {
    const r = this.players.get(id);
    if (!r) return;
    switch (ev) {
      case 'swing': case 'swingOff':
        // vanilla LivingEntity.swing: a new one starts once the last is half done.
        if (!r.swinging || r.swing >= SWING_TICKS / 2 || r.swing < 0) { r.swing = -1; r.swinging = true; r.swingOff = ev === 'swingOff'; }
        break;
      case 'hurt': r.hurtTime = 10; break;
      case 'death': r.hurtTime = 10; r.flags |= PLAYER_DEAD; break;
      case 'respawn': r.deathTime = 0; r.flags &= ~PLAYER_DEAD; break;
      case 'crit': break;
    }
  }

  /** Where a fishing line leaves the hand of a player (vanilla FishingHookRenderer.getPlayerHandPos, third person). */
  rodTip(playerId: string, off: boolean, a: number): { x: number; y: number; z: number } | null {
    for (const r of this.players.values()) {
      if (r.playerId !== playerId) continue;
      const s = Math.sin(r.body), c = Math.cos(r.body), side = off !== !!r.look.lefty ? -0.35 : 0.35;
      return { x: r.px + (r.x - r.px) * a + c * side - s * 0.8, y: r.py + (r.y - r.py) * a + (r.flags & PLAYER_SNEAKING ? 0.98 : 1.17), z: r.pz + (r.z - r.pz) * a - s * side - c * 0.8 };
    }
    return null;
  }

  /** Whose eyes the player looks out of: that one is not drawn. */
  unseen: number | null = null;
  eyesOf(id: number, a: number): { x: number; y: number; z: number; yaw: number; pitch: number } | null {
    const r = this.players.get(id);
    if (!r) return null;
    const turn = (p: number, q: number) => p + wrap(q - p) * a;
    return { x: r.px + (r.x - r.px) * a, y: r.py + (r.y - r.py) * a + eyeHeight((r.flags & PLAYER_SNEAKING) !== 0, (r.flags & PLAYER_PRONE) !== 0), z: r.pz + (r.z - r.pz) * a, yaw: turn(r.pyaw, r.yaw), pitch: r.ppitch + (r.pitch - r.ppitch) * a };
  }

  /** The feet of the player of this id between two ticks. */
  whereIs(playerId: string, a: number): { x: number; y: number; z: number } | null {
    for (const r of this.players.values()) if (r.playerId === playerId) return { x: r.px + (r.x - r.px) * a, y: r.py + (r.y - r.py) * a, z: r.pz + (r.z - r.pz) * a };
    return null;
  }

  positionOf(id: number): { x: number; y: number; z: number; yaw: number; height: number; name: string } | null {
    const r = this.players.get(id);
    return r ? { x: r.x, y: r.y, z: r.z, yaw: r.yaw, height: this.heightOf(r), name: r.name } : null;
  }

  /** What a blow would meet; null for whoever cannot be hurt just now, or may be holding up a shield. */
  struck(id: number): Struck | null {
    const r = this.players.get(id);
    if (!r || r.flags & PLAYER_DEAD || r.hurtTime > 0) return null;
    if ((r.flags & PLAYER_USING && r.look.main === SHIELD) || (r.flags & PLAYER_USING_OFF && r.look.off === SHIELD)) return null;
    const steady = r.look.armor.reduce((n, a) => n + (getItem(a)?.armor?.steady ?? 0), 0);
    return { mob: false, x: r.x, y: r.y, z: r.z, halfWidth: PLAYER_WIDTH / 2, height: this.heightOf(r), onGround: (r.flags & PLAYER_ON_GROUND) !== 0, steady };
  }

  private heightOf(r: Replica): number { return r.flags & PLAYER_SLEEPING ? 0.2 :  poseHeight((r.flags & PLAYER_SNEAKING) !== 0, (r.flags & PLAYER_PRONE) !== 0); }

  /** The first living player along a ray within `reach`. */
  pick(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number): { id: number; distance: number } | null {
    let best: { id: number; distance: number } | null = null;
    const h = PLAYER_WIDTH / 2;
    for (const r of this.players.values()) {
      if (r.flags & PLAYER_DEAD) continue;
      const hit = rayBox(ox, oy, oz, dx, dy, dz, r.x - h, r.y, r.z - h, r.x + h, r.y + this.heightOf(r), r.z + h);
      if (hit && hit.t <= reach && (!best || hit.t < best.distance)) best = { id: r.id, distance: hit.t };
    }
    return best;
  }

  nameOf(id: number): string | undefined { return this.players.get(id)?.name; }

  /** Everyone a shot or a throw can strike. */
  *targets(): Generator<ArrowTarget> {
    for (const [id, r] of this.players) if (!(r.flags & PLAYER_DEAD)) yield { kind: 'player', id, x: r.x, y: r.y, z: r.z, halfWidth: PLAYER_WIDTH / 2, height: this.heightOf(r) };
  }

  yawOf(id: number): number { return this.players.get(id)?.yaw ?? 0; }

  /** Living bodies that push the local player (vanilla LivingEntity.pushEntities). */
  *bodies(): Generator<{ x: number; y: number; z: number; halfWidth: number; height: number }> {
    for (const r of this.players.values()) if (!(r.flags & PLAYER_DEAD)) yield { x: r.x, y: r.y, z: r.z, halfWidth: PLAYER_WIDTH / 2, height: this.heightOf(r) };
  }

  /** Put somebody somewhere, without a way there. */
  place(id: number, x: number, y: number, z: number): void { const r = this.players.get(id); if (r) { r.x = r.px = x; r.y = r.py = y; r.z = r.pz = z; } }

  /** What they hold, all of them. */
  *carried(): Generator<string> {
    for (const r of this.players.values()) for (const hand of ['main', 'off'] as const) if (r.look[hand]) yield r.look[hand]!;
  }

  /** Give a body the armor and items it carries. */
  private dress(r: Replica): void {
    // (What of a skin's outer layer they do not show: see the shader.)
    r.material.uniforms.uHideHeld.value = (r.look.bare ?? 0) * 2;
    ARMOR_SLOTS.forEach((slot, i) => {
      const worn = wornModel(slot, r.look.armor[i], r.look.trims?.[i] || undefined, r.look.dyes?.[i]), key = worn?.key ?? null;
      if (key === r.armorKey[i]) return;
      r.armorKey[i] = key;
      const old = r.armor[i];
      if (old) { r.mesh.remove(old); (old.material as THREE.Material).dispose(); r.armor[i] = null; }
      if (!worn) return;
      const mesh = this.mesh(worn.key, worn.make, r.material);
      r.armor[i] = mesh;
      r.mesh.add(mesh);
    });
    const winged = r.look.armor[1] === ELYTRA;
    if (winged && !r.wings) {
      const mesh = this.mesh('wings', () => WINGS);
      mesh.material.uniforms.uLight = r.material.uniforms.uLight;
      r.wings = { mesh, pose: new Pose(this.asset('wings', () => WINGS).model), at: FOLDED, was: FOLDED };
      r.mesh.add(mesh);
    } else if (!winged && r.wings) { r.mesh.remove(r.wings.mesh); r.wings.mesh.material.dispose(); r.wings = null; }
    if (r.wings) r.wings.mesh.material.uniforms.uShine.value = (r.look.glint ?? 0) >> 3 & 1;
    r.armor.forEach((a, i) => { if (a) (a.material as THREE.ShaderMaterial).uniforms.uShine.value = (r.look.glint ?? 0) >> (2 + i) & 1; });
    for (const hand of ['main', 'off'] as const) {
      const id = r.look[hand], old = r.held[hand];
      if ((old?.id ?? '') === id) continue;
      if (old) r.mesh.remove(old.mesh);
      r.held[hand] = null;
      if (!id) continue;
      const mesh = new THREE.Mesh(itemModel(id).geometry, this.itemMaterial);
      mesh.matrixAutoUpdate = false;
      lightPerObject(mesh, () => r.light, () => ((r.look.glint ?? 0) & (hand === 'main' ? 1 : 2)) !== 0);
      r.mesh.add(mesh);
      r.held[hand] = { id, mesh, look: null };
    }
    markGlow(r.mesh, !!r.look.glowing || !!this.outlines?.has(r.playerId));
  }

  private usingHand(r: Replica): Hand | null { return r.flags & PLAYER_USING ? (r.flags & PLAYER_USING_OFF ? 'off' : 'main') : null; }

  private loaded(r: Replica, hand: Hand): boolean { return r.look.loaded === hand || r.look.loaded === 'both'; }

  private armPose(r: Replica, hand: Hand): ArmPose {
    const id = r.look[hand];
    if (!id) return 'empty';
    if (this.usingHand(r) !== hand) return this.loaded(r, hand) && !r.swinging ? 'crossbowAim' : 'item';
    if (getItem(id)?.loads) return 'crossbowLoad';
    return id === 'blockbound:bow' ? 'bow' : getItem(id)?.use === 'block' ? 'block' : getItem(id)?.use === 'spear' ? 'spear' : getItem(id)?.use === 'hurl' ? 'hurl' : getItem(id)?.use === 'scope' ? 'scope' : getItem(id)?.use === 'toot' ? 'toot' : 'item';
  }

  /** Once a client tick. */
  tick(): void {
    for (const r of this.players.values()) {
      const dx = r.x - r.px, dy = r.y - r.py, dz = r.z - r.pz;
      r.px = r.x; r.py = r.y; r.pz = r.z;
      r.pyaw = r.yaw; r.ppitch = r.pitch; r.pbody = r.body;
      r.age++;
      const dead = (r.flags & PLAYER_DEAD) !== 0;
      if (dead) {
        if (r.deathTime < DEATH_TICKS && ++r.deathTime === DEATH_TICKS) this.onPoof?.(r.x, r.y, r.z, PLAYER_WIDTH, 1.8);
      }
      if (r.hurtTime > 0) r.hurtTime--;
      if (r.swinging && ++r.swing >= SWING_TICKS) { r.swing = 0; r.swinging = false; }
      // vanilla LivingEntity.tick / tickHeadTurn: the body turns to where the feet go, or to the look in a swing, and never lags the head by more than 50 degrees.
      let to = r.body;
      if (dx * dx + dz * dz > 0.0025) {
        to = Math.atan2(-dx, -dz);
        const off = Math.abs(wrap(r.yaw - to));
        if (off > 95 * Math.PI / 180) to += Math.PI; // walking backwards
      }
      const glides = !dead && (r.flags & PLAYER_GLIDING) !== 0;
      r.aloft = glides ? r.aloft + 1 : 0;
      r.wasSwim = r.swim;
      r.swim = !dead && !glides && r.flags & PLAYER_PRONE && !(r.flags & PLAYER_SPINNING) ? Math.min(1, r.swim + 0.09) : Math.max(0, r.swim - 0.09); // (vanilla updateSwimAmount)
      // Somebody on the wing lies along the look, and into the turn by as much as they still drift out of it (vanilla setupRotations).
      r.wasLean = r.lean;
      const off = glides && dx * dx + dz * dz > 1e-4 ? wrap(Math.atan2(-dx, -dz) - r.yaw) : 0;
      r.lean += (Math.max(-1.2, Math.min(1.2, off)) - r.lean) * 0.4;
      if (glides) to = r.yaw;
      if (r.wings) { r.wings.was = r.wings.at; r.wings.at = fold(r.wings.at, wingsFor(glides ? { x: dx, y: dy, z: dz } : null, (r.flags & PLAYER_SNEAKING) !== 0)); }
      const seat = this.seats?.(r.playerId) ?? null;
      r.seated = seat;
      if (seat?.boat) to = seat.yaw;
      else if (r.swinging) to = r.yaw;
      r.body += wrap(to - r.body) * (seat?.boat ? 1 : 0.3);
      const lag = wrap(r.yaw - r.body), max = 50 * Math.PI / 180;
      if (Math.abs(lag) > max && !seat?.boat) r.body += lag - Math.sign(lag) * max;
      const dist = dead ? 0 : Math.hypot(dx, dz);
      r.walkSpeedOld = r.walkSpeed;
      r.walkSpeed += (Math.min(dist * 4, 1) - r.walkSpeed) * 0.4;
      r.walkPos += r.walkSpeed;
      const wet = !dead && !seat?.boat && this.inWater(r.x, r.y, r.z);
      if (wet !== r.wet) { r.wet = wet; if (wet && r.age > 2 && dy < 0) this.onSwim?.(r.x, r.y, r.z, dx, dy, dz, true); }
      if (wet) {
        r.moveDist += Math.hypot(dx, dy, dz) * 0.6;
        if (r.moveDist > r.nextStep) { r.nextStep = Math.floor(r.moveDist) + 1; this.onSwim?.(r.x, r.y, r.z, dx, dy, dz, false); }
      } else if (!dead && !glides && dist > 0.01 && Math.abs(dy) < 0.02) {
        r.moveDist += dist * 0.6;
        if (r.moveDist > r.nextStep) { r.nextStep = Math.floor(r.moveDist) + 1; if (!(r.flags & PLAYER_SNEAKING)) this.onStep?.(r.x, r.y, r.z); }
      }
      const hand = dead ? null : this.usingHand(r);
      if (hand) {
        r.use++;
        const item = getItem(r.look[hand]);
        if ((item?.food || item?.use === 'drink') && r.use >= 7 && r.use % 4 === 0) this.onEat?.(r.look[hand], r.x, r.y + (r.flags & PLAYER_SNEAKING ? 1.27 : 1.62), r.z, r.yaw, item.use === 'drink');
      }
      for (const h of ['main', 'off'] as const) {
        const it = r.held[h], look = it ? drawnLook(it.id, hand === h ? r.use : null, this.loaded(r, h) && (r.look.rocket ? 'rocket' : true), r.look.load, undefined, r.look.cast === h) : null;
        if (it && it.look !== look) { it.look = look; it.mesh.geometry = (look === null ? itemModel(it.id) : iconModel(look)).geometry; }
      }
      if ((r.age + r.id) % 4 === 0) r.light = this.light(r.x, r.y + 1, r.z);
      if (r.look.effectColour !== undefined && !dead && Math.random() < (r.look.invisible ? 1 / 15 : 0.25)) this.onEffect?.(r.x + (Math.random() - 0.5) * 0.6, r.y + Math.random() * 1.8, r.z + (Math.random() - 0.5) * 0.6, r.look.effectColour);
    }
  }

  /** Per frame: pose and place everyone. `guests` is where shadows and flames are asked for. */
  update(a: number, camX: number, camY: number, camZ: number, guests: { id: number; x: number; y: number; z: number; width: number; height: number; radius: number; burning: boolean }[]): void {
    guests.length = 0;
    const ease = (p: number, q: number) => p + (q - p) * a, turn = (p: number, q: number) => p + wrap(q - p) * a;
    for (const r of this.players.values()) {
      const dead = (r.flags & PLAYER_DEAD) !== 0, gone = (dead && r.deathTime >= DEATH_TICKS) || r.id === this.unseen;
      r.mesh.visible = !gone;
      r.labels.begin();
      r.words?.begin();
      if (!gone) {
        const x = ease(r.px, r.x), y = ease(r.py, r.y), z = ease(r.pz, r.z), body = turn(r.pbody, r.body), sneaking = (r.flags & PLAYER_SNEAKING) !== 0;
        const swing = r.swinging ? Math.max(0, (r.swing + a) / SWING_TICKS) : 0;
        const asleep = !dead && (r.flags & PLAYER_SLEEPING) !== 0, prone = !dead && (r.flags & PLAYER_PRONE) !== 0, swim = dead || r.aloft ? 0 : ease(r.wasSwim, r.swim);
        // (vanilla AvatarRenderer.setupRotations: in the water the body lies along the look.)
        const tilt = r.aloft ? Math.min(1, ((r.aloft + a) / 10) ** 2) * (Math.PI / 2 - ease(r.ppitch, r.pitch)) : swim * (Math.PI / 2 - (r.wet ? ease(r.ppitch, r.pitch) : 0));
        posePlayer(r.pose, {
          pos: r.walkPos - r.walkSpeed * (1 - a), amt: dead || asleep || r.seated || r.aloft ? 0 : Math.min(1, ease(r.walkSpeedOld, r.walkSpeed)), seated: !dead && !!r.seated, helm: !!r.seated?.helm, headYaw: asleep ? 0 : r.seated?.boat ? Math.max(-1.5, Math.min(1.5, wrap(turn(r.pyaw, r.yaw) - body))) : wrap(turn(r.pyaw, r.yaw) - body), pitch: asleep ? 0 : prone ? Math.PI / 4 : ease(r.ppitch, r.pitch),
          time: r.age + a, swim, swing, stab: getItem(r.look[r.swingOff ? 'off' : 'main'])?.use === 'spear', swingLeft: r.swingOff !== !!r.look.lefty, crouching: sneaking, right: this.armPose(r, r.look.lefty ? 'off' : 'main'), left: this.armPose(r, r.look.lefty ? 'main' : 'off'), pull: crossbowPull(r.use + a, r.look.load),
        });
        // Out of sight, all but what they wear and hold (vanilla LivingEntityRenderer.getRenderType).
        r.material.visible = !r.look.invisible || dead;
        poseMatrices(r.pose, r.material.uniforms.uBones.value as Float32Array);
        for (const hand of ['main', 'off'] as const) if (r.held[hand]) this.placeHeld(r, hand);
        if (r.wings) {
          const { pose, was, at, mesh } = r.wings;
          poseWings(pose, r.pose, { x: ease(was.x, at.x), y: ease(was.y, at.y), z: ease(was.z, at.z) }, sneaking);
          poseMatrices(pose, mesh.material.uniforms.uBones.value as Float32Array);
        }
        const m = r.mesh.matrix.makeRotationY(body).setPosition(x, y - (sneaking ? 0.125 : 0), z).multiply(_m.makeScale(SCALE, SCALE, SCALE));
        if (asleep) this.layDown(m, r.look.bed ?? null, body, x, y, z);
        if (tilt) { m.multiply(_m.makeRotationX(-tilt)); if (r.aloft) m.multiply(_m.makeRotationY(-ease(r.wasLean, r.lean))); else if (prone) m.multiply(_m.makeTranslation(0, -1 / SCALE, 0.3 / SCALE)); }
        // vanilla setupRotations of whoever Riptide carries: head first along the look, turning like a drill, in a whirl of water.
        const spins = !dead && (r.flags & PLAYER_SPINNING) !== 0;
        if (spins) { m.multiply(_m.makeRotationX(ease(r.ppitch, r.pitch) - Math.PI / 2)); m.multiply(_m.makeRotationY((r.age + a) * -75 * Math.PI / 180)); }
        this.whirl(r, spins, a);
        if (dead) m.multiply(_m.makeRotationZ(Math.min(1, Math.sqrt(Math.max(0, (r.deathTime + a - 1) / 20 * 1.6))) * Math.PI / 2));
        r.mesh.matrixWorldNeedsUpdate = true;
        (r.material.uniforms.uLight.value as THREE.Vector2).set(r.light[0], r.light[1]);
        r.material.uniforms.uHurt.value = r.hurtTime > 0 || dead ? 1 : 0;
        if (r.wings) r.wings.mesh.material.uniforms.uHurt.value = r.material.uniforms.uHurt.value;
        if (!dead) guests.push({ id: r.id, x, y, z, width: PLAYER_WIDTH, height: prone ? 0.6 : 1.8, radius: 0.5, burning: (r.flags & PLAYER_ON_FIRE) !== 0 });
        const range = sneaking ? NAME_RANGE_SNEAKING : NAME_RANGE;
        const far = Math.hypot(x - camX, y - camY, z - camZ), top = y + this.heightOf(r) + 0.5 + (this.nameLift?.(r.playerId) ?? 0), seen = !dead && !r.look.invisible, words = seen ? this.below?.(r.playerId, far) : null;
        if (words) {
          if (!r.words) this.group.add((r.words = new NameLabels()).group);
          r.words.show(words, x, top, z, undefined, sneaking);
        }
        if (seen && far < range && r.name) r.labels.show(r.name, x, top + (words ? 0.27 : 0), z, this.nameColour?.(r.playerId), sneaking);
      }
      r.labels.end();
      r.words?.end();
    }
  }

  /** On the back, head on the pillow (vanilla LivingEntityRenderer.setupRotations): the middle of the head's half of the bed is where they are. */
  private layDown(m: THREE.Matrix4, bed: number | null, yaw: number, x: number, y: number, z: number): void {
    const to = bed ?? yaw, dx = -Math.sin(to), dz = -Math.cos(to), back = bed === null ? 0 : 1.52;
    // Up the body lies towards the pillow, and the face looks up.
    _x.set(dz, 0, -dx); _y.set(dx, 0, dz); _z.set(0, -1, 0);
    m.makeBasis(_x, _y, _z).setPosition(x - dx * back, y + (bed === null ? 0.125 : 0), z - dz * back).multiply(_m.makeScale(SCALE, SCALE, SCALE));
  }

  /** The water about somebody who spins (vanilla SpinAttackEffectLayer): two boxes round them, one in the other, each turning at a pace of its own. */
  private whirl(r: Replica, on: boolean, a: number): void {
    if (on && !r.whirl) {
      const mesh = this.mesh('whirl', () => WHIRL);
      mesh.material.uniforms.uLight = r.material.uniforms.uLight;
      mesh.material.uniforms.uShade.value = 1.3; // (foam: bright from every side)
      mesh.material.side = THREE.DoubleSide;
      r.whirl = { mesh, pose: new Pose(this.asset('whirl', () => WHIRL).model) };
      r.mesh.add(mesh);
    }
    if (!r.whirl) return;
    r.whirl.mesh.visible = on;
    if (!on) return;
    ['small', 'large'].forEach((name, i) => { r.whirl!.pose.get(name).ry = (r.age + a) * (45 + (i + 1) * 5) * Math.PI / 180; });
    poseMatrices(r.whirl.pose, r.whirl.mesh.material.uniforms.uBones.value as Float32Array);
  }

  private placeHeld(r: Replica, hand: Hand): void {
    const h = r.held[hand]!, left = (hand === 'off') !== !!r.look.lefty, arm = left ? 'armL' : 'armR';
    let kind: HeldKind = heldKind(h.id);
    if (kind === 'shield' && this.usingHand(r) === hand) kind = 'shieldUp';
    if (kind === 'spear' && this.usingHand(r) === hand) kind = 'spearDown';
    if (kind === 'trident' && this.usingHand(r) === hand) kind = 'tridentUp';
    if (kind === 'horn' && this.usingHand(r) === hand) kind = 'hornUp';
    if (kind === 'tube' && this.usingHand(r) === hand) {
      // vanilla PlayerItemInHandLayer.renderArmWithSpyglass: it goes with the head, the thin end at one eye.
      const h = r.pose.model.index.get('head')!, o = r.pose.model.parts[h].pivot;
      HANDS[`tubeUp:${left}`] ??= new THREE.Matrix4().makeTranslation(((left ? -1.7 : 1.7) + o[0]) / 16, (o[1] + 3.6) / 16, (o[2] - 4 - 5.5) / 16).multiply(_m.makeRotationX(Math.PI / 2));
      r.held[hand]!.mesh.matrix.multiplyMatrices(r.pose.world[h], HANDS[`tubeUp:${left}`]);
      r.held[hand]!.mesh.matrixWorldNeedsUpdate = true;
      return;
    }
    const i = r.pose.model.index.get(arm)!;
    const at = HANDS[`${kind}:${left}`] ??= heldMatrix(kind, r.pose.model.parts[i].pivot, new THREE.Matrix4(), left);
    h.mesh.matrix.multiplyMatrices(r.pose.world[i], at);
    h.mesh.matrixWorldNeedsUpdate = true;
  }

  clear(): void { for (const id of [...this.players.keys()]) this.remove(id); }

  dispose(): void {
    this.clear();
    for (const a of this.assets.values()) { a.model.geometry.dispose(); a.model.texture.dispose(); a.material.dispose(); }
    this.itemMaterial.dispose();
  }
}
