import type { PlayOptions, SoundCategory, SoundEngine } from '../audio/SoundEngine';
import { HALLS, Soundscape } from '../audio/Soundscape';
import { blockSounds } from '../audio/blocks';
import { fxSounds } from '../audio/effects';
import { ALWAYS, soundsOfBlock, soundsOfItem } from '../audio/foresee';
import { mobCategory, mobSays, mobSound, mobStep, mobSwim, mobTurns, type Speaker } from '../audio/voices';
import type { SoundName } from '../audio/names';
import { CRAFTS, type CraftType, type EngineType } from '../mobs/crafts';
import { MOB_AGGRESSIVE, MOB_ANGRY, MOB_BABY, MOBS, familyOf, slimeSize, type MobType } from '../mobs/defs';
import { biomeById, isColdAt } from '../world/biomes';
import * as B from '../world/blocks';
import { CURRENT } from '../world/bubbles';
import { CHUNK_SIZE, MAX_Y } from '../world/constants';
import type { PhysicsState } from '../player/physics';
import type { World } from '../world/World';
import type { DamageCause, FxKind, MobEvent } from './protocol';

/** A mob as the renderer knows it, as far as the ear cares. */
export interface HeardMob extends Speaker { id: number; x: number; y: number; z: number }
/** What a mob does with its body that the server says nothing of. */
export type MobMove = 'step' | 'swim' | 'splash' | 'land' | 'flap' | 'burn';

const jitter = (spread: number): number => 1 + (Math.random() - Math.random()) * spread;
/** Blocks a fortress and a bastion are known by, among what lies around. */
const MASONRY = new Uint8Array(B.BLOCKS.length);
for (const b of B.BLOCKS) MASONRY[b.id] = /nether_brick/.test(b.name) && !/red_/.test(b.name) ? 1 : /polished_blackstone|gilded_blackstone|chiseled_polished/.test(b.name) ? 2 : 0;
const WOOD = new Uint8Array(B.BLOCKS.length);
for (const b of B.BLOCKS) WOOD[b.id] = /planks|_log|_wood|_stem|_hyphae/.test(b.name) ? 1 : 0;
/** Those whose feet are seldom on the ground, and make nothing of it when they are. */
const FLIERS: ReadonlySet<MobType> = new Set<MobType>(['bat', 'bee', 'parrot', 'ghast', 'happy_ghast', 'blaze', 'phantom']);
/** What a mob is heard to do most. */
const VOICED: readonly MobEvent[] = ['ambient', 'hurt', 'death', 'attack', 'warn', 'shoot'];
/** Buzzing bees heard at once. */
const BUZZING = 4;

/**
 * Everything one hears in the world: turns what happens there into sounds,
 * at the volumes and pitches of vanilla. Blocks sound of their material,
 * mobs of themselves, and one's own body from within.
 */
export class GameSounds {
  readonly scape: Soundscape | null;
  private mineKey = '';
  private mineTicks = 0;
  private moveDist = 0;
  private nextStep = 1;
  private wasInWater = false;
  private current = 0;
  private lava = false;
  /** How much of a fortress and of a bastion there is around, smoothed. */
  private around = [0, 0];
  private masonry: 'nether_fortress' | 'bastion_remnant' | null = null;
  /** The structure of the Overworld one is in, as the server says. */
  place: string | null = null;
  private hum = 0;

  constructor(private snd: SoundEngine | undefined, private world: () => World) {
    this.scape = snd ? new Soundscape(snd) : null;
  }

  play(name: SoundName, o?: PlayOptions): void { this.snd?.play(name, o); }
  silence(name?: string, category?: SoundCategory): void { this.snd?.hush(name, category); }

  // ---- What the server tells of ----

  fx(kind: FxKind, x: number, y: number, z: number, id?: string, power?: number): void {
    for (const s of fxSounds(kind, id, power)) this.play(s.name, { x, y, z, volume: s.volume, pitch: s.pitch, ...(/^attack|^shield/.test(kind) ? { category: 'player' as const } : {}) });
  }

  /** vanilla level event 2001. */
  blockBreak(id: number, x: number, y: number, z: number): void {
    const b = blockSounds(id);
    this.play(b.break, { x: x + 0.5, y: y + 0.5, z: z + 0.5, volume: (b.volume + 1) / 2, pitch: b.pitch * 0.8 });
  }

  /** Every fourth tick of mining (vanilla MultiPlayerGameMode.continueDestroyBlock). */
  mining(id: number, x: number, y: number, z: number): void {
    const key = `${x},${y},${z}`;
    if (key !== this.mineKey) { this.mineKey = key; this.mineTicks = 0; }
    if (this.mineTicks++ % 4 !== 0) return;
    const b = blockSounds(id);
    this.play(b.hit, { x: x + 0.5, y: y + 0.5, z: z + 0.5, volume: (b.volume + 1) / 8, pitch: b.pitch * 0.5 });
  }

  explosion(x: number, y: number, z: number): void { this.play('entity.generic.explode', { x, y, z, volume: 4, pitch: jitter(0.2) * 0.7 }); }

  /** Thunder is heard everywhere, the crack of it for 32 blocks. */
  lightning(x: number, y: number, z: number): void {
    this.play('entity.lightning_bolt.thunder', { x, y, z, volume: 10000, pitch: 0.8 + Math.random() * 0.2 });
    this.play('entity.lightning_bolt.impact', { x, y, z, volume: 2, pitch: 0.5 + Math.random() * 0.2 });
  }

  mob(m: HeardMob, ev: MobEvent): void {
    const height = MOBS[m.type].height * (m.flags & MOB_BABY ? MOBS[m.type].babyScale : 1);
    for (const s of mobSays(m, ev)) this.of(m, s.name, s.volume, s.pitch, s.spread, height * 0.5);
  }

  private of(m: HeardMob, name: SoundName, volume = 1, pitch = 1, spread = 0.2, up = 0): void {
    this.play(name, { x: m.x, y: m.y + up, z: m.z, volume, pitch: pitch * jitter(spread), category: mobCategory(m.type) });
  }

  /** What a mob's body does: it walks, swims, falls in, lands, beats its wings. `force` is a speed in blocks a tick, or how far it fell. */
  moves(m: HeardMob, what: MobMove, force: number): void {
    const w = this.world(), bx = Math.floor(m.x), bz = Math.floor(m.z), type = m.type, own = m.flags & MOB_BABY ? 1.5 : 1;
    const below = () => w.getBlockOr(bx, Math.floor(m.y - 0.2), bz, B.AIR);
    if (what === 'step') {
      if (type === 'strider' && B.FLUID_KIND[w.getBlockOr(bx, Math.floor(m.y + 0.1), bz, B.AIR)]) { this.of(m, 'entity.strider.step_lava', 0.6, own, 0.1); return; }
      const under = below(), s = mobStep(m, WOOD[under] === 1);
      if (familyOf(type) === 'horse' && !MOBS[type].undead && force > 0.2) {
        // vanilla AbstractHorse.playGallopSound: hooves at a run, and a snort one time in ten.
        this.of(m, 'entity.horse.gallop', 0.3, own, 0.1);
        if (type === 'horse' && Math.random() < 0.1) this.of(m, 'entity.horse.breathe', 0.6, own, 0.1);
        return;
      }
      if (s) { this.of(m, s.name, s.volume, s.pitch, s.spread); return; }
      if (under === B.AIR || FLIERS.has(type) || familyOf(type) === 'slime' || type === 'sulfur_cube') return;
      const b = blockSounds(under);
      this.play(b.step, { x: m.x, y: m.y, z: m.z, volume: b.volume * 0.15, pitch: b.pitch, category: mobCategory(type) });
    } else if (what === 'swim') {
      const s = mobSwim(type);
      if (s) this.of(m, s, Math.min(1, force * 0.35 + 0.03), own, 0.4);
    } else if (what === 'splash') {
      this.of(m, mobSound(type, 'splash') ?? 'entity.generic.splash', Math.max(0.05, Math.min(1, force * 0.4)), own, 0.4);
    } else if (what === 'land') {
      if (type === 'sulfur_cube') { if (!m.extra?.offhand) this.of(m, 'entity.sulfur_cube.squish', 0.4, own, 0.2); return; }
      if (familyOf(type) === 'slime') {
        const size = slimeSize(m.extra?.variant), small = size <= 1 ? '_small' : '';
        this.of(m, `entity.${type === 'magma_cube' ? 'magma_cube' : 'slime'}.squish${small}` as SoundName, Math.min(1, 0.4 * size), 1 / 0.8, 0.2);
        return;
      }
      if (force < 1.2) return;
      const thud = familyOf(type) === 'horse' && !MOBS[type].undead ? 'entity.horse.land' : type === 'armadillo' ? 'entity.armadillo.land' : null;
      if (thud) this.of(m, thud, 0.4, own, 0.1);
      const under = below();
      if (force > 3 && under !== B.AIR) { const b = blockSounds(under); this.play(b.fall, { x: m.x, y: m.y, z: m.z, volume: b.volume * 0.5, pitch: b.pitch * 0.75, category: mobCategory(type) }); }
    } else if (what === 'flap' && type === 'parrot') this.of(m, 'entity.parrot.fly', 0.15, own, 0.2);
    else if (what === 'flap' && type === 'eagle') this.of(m, 'entity.eagle.fly', 0.5, own, 0.2);
    else if (what === 'flap') this.play('entity.phantom.flap', { x: m.x, y: m.y, z: m.z, volume: 0.95 + Math.random() * 0.05, pitch: 0.95 + Math.random() * 0.05 });
    else if (what === 'burn') this.play('entity.blaze.burn', { x: m.x, y: m.y + 0.5, z: m.z, volume: 1 + Math.random(), pitch: Math.random() * 0.7 + 0.3 });
  }

  /** It shut, sat, blew itself up or began to load. */
  turns(m: HeardMob, was: number, puffWas = 0): void {
    const s = mobTurns(m.type, was, m.flags, puffWas, m.extra?.puff ?? 0);
    if (s) this.of(m, s, 1, 1, 0.1, 0.5);
  }

  // ---- Boats ----

  /** Which of them have someone aboard, by id. */
  private readonly manned = new Map<number, boolean>();
  /** What a boat is heard to do in a tick: the engine starts or stops, a hatch falls shut, the sea closes over it. */
  sails(m: HeardMob & { id: number }, s: { crew: boolean; part: number; mine: boolean; dived: boolean }): void {
    const was = this.manned.get(m.id), sub = m.type === 'submarine', say = (name: SoundName, volume: number) => this.play(name, { x: m.x, y: m.y + 0.6, z: m.z, volume });
    if (was !== undefined && was !== s.crew) {
      if (sub) say('entity.submarine.hatch', 0.8);
      else say(`entity.${m.type as 'motor_boat' | 'expedition_boat'}.${s.crew ? 'start' : 'stop'}`, 0.8);
    }
    this.manned.set(m.id, s.crew);
    if (s.dived) { say('entity.submarine.dive', 0.8); this.ping = 100; }
    if (sub && s.mine && m.wet && this.ping-- <= 0) { this.ping = 280; say('entity.submarine.ping', 0.25); }
  }
  /** An oar comes down in the water, or on land (vanilla AbstractBoat.getPaddleSound). */
  oar(x: number, y: number, z: number, wet: boolean): void { this.play(wet ? 'entity.boat.paddle_water' : 'entity.boat.paddle_land', { x, y, z, volume: 1, pitch: 0.8 + Math.random() * 0.4 }); }
  private ping = 60;
  forget(id: number): void { this.manned.delete(id); }
  /** How fast each engine turns, smoothed (0 to 1). */
  private revs = 0;
  private engineOf = -1;

  /** The nearest engine that runs, one's own before any other. */
  engines(crewed: Iterable<{ id: number; type: MobType; x: number; y: number; z: number; px: number; pz: number; under: boolean }>, mine: number | null, at: { x: number; y: number; z: number }): void {
    let best = null, near = 40;
    for (const c of crewed) { const r = c.id === mine ? -1 : Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z); if (r < near) { near = r; best = c; } }
    if (!best) { this.snd?.setLoop('engine', null, 0, 0.6); this.engineOf = -1; return; }
    if (this.engineOf !== best.id) { this.engineOf = best.id; this.revs = 0; }
    const top = CRAFTS[best.type as CraftType].top;
    this.revs += (Math.min(1, Math.hypot(best.x - best.px, best.z - best.pz) / top) - this.revs) * 0.12;
    const loud = near < 0 ? 0.5 : Math.max(0, 1 - near / 40) ** 1.6 * 0.6;
    this.snd?.setLoop('engine', `entity.${best.type as EngineType}.engine`, loud * (0.55 + 0.45 * this.revs), 0.5, 0.72 + 0.55 * Math.round(this.revs * 40) / 40);
  }

  private rolls = 0;
  private aboard = 0;
  /** Carts on the rails: the nearest that rolls, the louder the faster (vanilla MinecartSoundInstance), and what one hears who sits in one. */
  carts(all: Iterable<{ id: number; x: number; y: number; z: number; px: number; py: number; pz: number; extra: { riders?: string[] } | null }>, mine: number | null, at: { x: number; y: number; z: number }, wet: boolean): void {
    let loud = 0, own = 0;
    for (const c of all) {
      const pace = Math.hypot(c.x - c.px, c.z - c.pz);
      if (pace < 0.01) continue;
      if (c.id === mine) { own = Math.min(1, pace / 0.4); continue; }
      const far = Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z);
      loud = Math.max(loud, Math.min(0.5, pace) * 1.4 * Math.max(0, 1 - far / 16));
    }
    this.rolls += (loud - this.rolls) * 0.25; this.aboard += (own - this.aboard) * 0.2;
    this.snd?.setLoop('cart', this.rolls > 0.01 ? 'entity.minecart.riding' : null, Math.round(this.rolls * 50) / 50, 0.3, 0.8 + 0.2 * Math.round(Math.min(1, this.rolls * 2) * 20) / 20);
    this.snd?.setLoop('aboard', this.aboard > 0.02 ? (wet ? 'entity.minecart.inside.underwater' : 'entity.minecart.inside') : null, Math.round(this.aboard * 37) / 50, 0.3, 0.75 + 0.25 * Math.round(this.aboard * 20) / 20);
  }

  /** Those that buzz: the nearest few bees, again and again. */
  buzz(near: (type: MobType, most: number) => HeardMob[]): void {
    if (++this.hum % 26 !== 0) return;
    for (const b of near('bee', BUZZING)) this.of(b, b.flags & (MOB_ANGRY | MOB_AGGRESSIVE) ? 'entity.bee.loop_aggressive' : 'entity.bee.loop', 0.35, b.flags & MOB_BABY ? 1.4 : 1, 0.12, 0.3);
    if (this.hum % 52 === 0) for (const b of near('bat', 2)) this.of(b, 'entity.bat.loop', 0.12, 1, 0.1);
  }

  /** What a block murmurs by itself (vanilla animateTick volumes and pitches). */
  ambientBlock(kind: string, x: number, y: number, z: number): void {
    const r = Math.random, at = { x, y, z }, w = this.world(), id = w.getBlockOr(Math.floor(x), Math.floor(y), Math.floor(z), B.AIR), name = B.BLOCKS[id]?.name ?? '';
    if (kind === 'fire') this.play(/soul/.test(name) ? 'block.soul_fire.ambient' : 'block.fire.ambient', { ...at, volume: 1 + r(), pitch: r() * 0.7 + 0.3 });
    else if (kind === 'lavaPop') this.play('block.lava.pop', { ...at, volume: 0.2 + r() * 0.2, pitch: 0.9 + r() * 0.15 });
    else if (kind === 'lava') this.play('block.lava.ambient', { ...at, volume: 0.2 + r() * 0.2, pitch: 0.9 + r() * 0.15 });
    else if (kind === 'water') this.play('block.water.ambient', { ...at, volume: r() * 0.25 + 0.75, pitch: r() + 0.5 });
    else if (kind === 'furnace') this.play(/blast/.test(name) ? 'block.blastfurnace.fire_crackle' : /smoker/.test(name) ? 'block.smoker.smoke' : 'block.furnace.fire_crackle', at);
    else if (kind === 'campfire') this.play('block.campfire.crackle', { ...at, volume: 0.5 + r(), pitch: r() * 0.7 + 0.6 });
    else if (kind === 'portal') this.play('block.portal.ambient', { ...at, volume: 0.5, pitch: r() * 0.4 + 0.8 });
    else if (kind === 'upwelling') this.play('block.bubble_column.upwards_ambient', { ...at, volume: 0.2 + r() * 0.2, pitch: 0.9 + r() * 0.15 });
    else if (kind === 'whirlpool') this.play('block.bubble_column.whirlpool_ambient', { ...at, volume: 0.2 + r() * 0.2, pitch: 0.9 + r() * 0.15 });
    else if (kind === 'anchor') this.play('block.respawn_anchor.ambient', at);
    else if (kind === 'ghast') this.play(B.GHAST_STATE[id]?.wet ? 'block.dried_ghast.ambient_water' : 'block.dried_ghast.ambient', at);
    else if (kind === 'drip') this.play('block.beehive.drip', at);
    else if (kind === 'candle') this.play('block.candle.ambient', { ...at, volume: 1 + r(), pitch: r() * 0.7 + 0.3 });
  }

  private aloft = 0;
  /** The air past open wings (`speed2`: speed squared, blocks a tick; null: folded), growing in the second second (vanilla ElytraOnPlayerSoundInstance). */
  flight(speed2: number | null): void {
    if (speed2 === null) { if (this.aloft) this.snd?.setLoop('elytra', null, 0, 0.4); this.aloft = 0; return; }
    const loud = Math.min(1, speed2 / 4) * Math.max(0, Math.min(1, (++this.aloft - 20) / 20));
    this.snd?.setLoop('elytra', loud > 0.01 ? 'item.elytra.flying' : null, Math.round(loud * 50) / 50, 0.3, 1 + Math.max(0, loud - 0.8));
  }

  /** The wind about a happy ghast one rides (`speed` in blocks a tick). */
  soaring(speed: number): void {
    if (speed < 0.05) { this.wind = 0; return; }
    if (this.wind-- <= 0) { this.wind = 42; this.play('entity.happy_ghast.riding', { volume: Math.min(1, 0.35 + speed * 2) }); }
  }
  private wind = 0;

  /** Have the voice of a mob at hand before it speaks. */
  expect(m: HeardMob): void {
    if (!this.snd?.started) return;
    for (const ev of VOICED) for (const s of mobSays(m, ev)) this.snd.ready(s.name);
    const step = mobStep(m, false), swim = m.wet ? mobSwim(m.type) : null;
    if (step) this.snd.ready(step.name);
    if (swim) this.snd.ready(swim);
  }
  private ticks = 0;
  /** Set by the game: one of each kind of mob about (within hearing), and what is in people's hands here. */
  about: { kinds(within: number): Iterable<HeardMob>; items(): Iterable<string> } | null = null;

  /**
   * Once a second: what lies underfoot is about to be walked on, or dug, or
   * opened; what stands about will speak; what is in the hand will be used.
   * Said again each time, so that it is not thrown out while it is here.
   */
  private foresee(w: World, x: number, y: number, z: number): void {
    if (!this.snd || this.ticks++ % 20) return;
    const names = new Set<SoundName>(this.ticks % 200 === 1 ? ALWAYS : []);
    for (const item of this.about?.items() ?? []) for (const n of soundsOfItem(item)) names.add(n);
    for (let dy = -2; dy <= 1; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const id = w.getBlockOr(x + dx, y + dy - 1, z + dz, B.AIR);
      if (id === B.AIR || B.FLUID_KIND[id]) continue;
      const s = blockSounds(id);
      names.add(s.step).add(s.hit).add(s.break).add(s.place);
      for (const n of soundsOfBlock(id)) names.add(n);
    }
    for (const n of names) this.snd.ready(n);
    for (const m of this.about?.kinds(28) ?? []) this.expect(m);
  }

  // ---- One's own body ----

  /** vanilla Player.getHurtSound and causeFallDamage. */
  hurt(cause: DamageCause, amount: number, p: { x: number; y: number; z: number }): void {
    const burning = cause === 'onFire' || cause === 'inFire' || cause === 'lava' || (cause as string) === 'hotFloor' || cause === 'sulfurCubeHot';
    this.play(burning ? 'entity.player.hurt_on_fire' : cause === 'drown' ? 'entity.player.hurt_drown' : /berr/i.test(cause) ? 'entity.player.hurt_sweet_berry_bush' : 'entity.player.hurt', { pitch: jitter(0.2) });
    if (cause !== 'fall') return;
    this.play(amount > 4 ? 'entity.player.big_fall' : 'entity.player.small_fall');
    this.landed(p.x, p.y, p.z, 'player');
  }

  private landed(x: number, y: number, z: number, category: 'player'): void {
    const below = this.world().getBlockOr(Math.floor(x), Math.floor(y - 0.2), Math.floor(z), B.AIR);
    if (below === B.AIR) return;
    const b = blockSounds(below);
    this.play(b.fall, { x, y, z, volume: b.volume * 0.5, pitch: b.pitch * 0.75, category });
  }

  /** A player's foot on whatever it is on (others at once, oneself by the distance walked). */
  footstep(x: number, y: number, z: number): boolean {
    const below = this.world().getBlockOr(Math.floor(x), Math.floor(y - 0.2), Math.floor(z), B.AIR);
    if (below === B.AIR || B.FLUID_KIND[below]) return false;
    const b = blockSounds(below);
    this.play(b.step, { x, y, z, volume: b.volume * 0.15, pitch: b.pitch, category: 'player' });
    return true;
  }

  swim(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    this.play('entity.player.swim', { x, y, z, volume: Math.min(1, Math.sqrt(vx * vx * 0.2 + vy * vy + vz * vz * 0.2) * 0.35), pitch: jitter(0.4) });
  }

  splash(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const f = Math.min(1, Math.sqrt(vx * vx * 0.2 + vy * vy + vz * vz * 0.2) * 0.2);
    this.play(f < 0.25 ? 'entity.player.splash' : 'entity.player.splash.high_speed', { x, y, z, volume: Math.max(0.05, f), pitch: jitter(0.4) });
  }

  /**
   * Steps, strokes and splashes of one's own (vanilla Entity.move and
   * doWaterSplashEffect): moveDist grows 0.6 a block, and each time it
   * passes the next whole number there is one. Sneaking makes none.
   */
  body(p: PhysicsState, dx: number, dy: number, dz: number): void {
    if (p.inWater && !this.wasInWater) this.splash(p.x, p.y, p.z, p.vx, p.vy, p.vz);
    this.wasInWater = p.inWater;
    const feet = this.world().getBlockOr(Math.floor(p.x), Math.floor(p.y + 0.4), Math.floor(p.z), B.AIR), current = CURRENT[feet] ?? 0;
    if (current && current !== this.current) this.play(current > 0 ? 'block.bubble_column.upwards_inside' : 'block.bubble_column.whirlpool_inside', { volume: 0.6 });
    this.current = current;
    this.lava = p.inLava;
    const up = p.inWater || p.climbing ? dy : 0;
    this.moveDist += Math.sqrt(dx * dx + up * up + dz * dz) * 0.6;
    if (this.moveDist <= this.nextStep || p.flying) return;
    if (p.inWater) { this.nextStep = Math.floor(this.moveDist) + 1; this.swim(p.x, p.y, p.z, p.vx, p.vy, p.vz); return; }
    if (p.climbing && !p.onGround) {
      const b = blockSounds(this.world().getBlockOr(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z), B.AIR));
      this.nextStep = Math.floor(this.moveDist) + 1;
      this.play(b.step, { x: p.x, y: p.y, z: p.z, volume: b.volume * 0.15, pitch: b.pitch, category: 'player' });
      return;
    }
    if (p.crouching && p.onGround) { this.nextStep = Math.floor(this.moveDist) + 1; return; }
    if (this.lava || !this.footstep(p.x, p.y, p.z)) return;
    this.nextStep = Math.floor(this.moveDist) + 1;
  }

  /** Eating or drinking, by whoever does it; `at` null: oneself. */
  mouthful(item: string, drink: boolean, at: { x: number; y: number; z: number } | null): void {
    const o = { ...(at ?? {}), category: 'player' as const };
    if (/honey_bottle/.test(item)) this.play('item.honey_bottle.drink', { ...o, volume: 0.5, pitch: 0.9 + Math.random() * 0.1 });
    else if (drink) this.play('entity.generic.drink', { ...o, volume: 0.5, pitch: 0.9 + Math.random() * 0.1 });
    else this.play('entity.generic.eat', { ...o, volume: 0.5 + 0.5 * Math.floor(Math.random() * 2), pitch: jitter(0.2) });
  }

  /** Portals, heard from within: on stepping in, and on coming out at the other end. */
  portal(what: 'trigger' | 'travel'): void { this.play(`block.portal.${what}`, { volume: what === 'trigger' ? 0.4 : 0.35, pitch: Math.random() * 0.4 + 0.8, patience: 3000 }); }

  // ---- The air ----

  /** Once a frame. */
  listen(cam: { x: number; y: number; z: number }, yaw: number, pitch: number, underwater: boolean): void {
    this.snd?.setListener(cam.x, cam.y, cam.z, yaw, pitch);
    this.snd?.setUnderwater(underwater);
  }

  /** Once a tick; `rain` is how hard it rains, 0 to 1. */
  air(x: number, y: number, z: number, underwater: boolean, rain: number): void {
    if (!this.scape) return;
    const w = this.world(), bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z), c = w.getChunk(Math.floor(bx / CHUNK_SIZE), Math.floor(bz / CHUNK_SIZE));
    if (!c) return;
    const biome = biomeById(c.getBiome(bx & 15, bz & 15)), nether = w.dimension.ultraWarm, end = !!w.dimension.starless, inside = (v: number) => v >= w.minY && v < MAX_Y;
    this.foresee(w, bx, by, bz);
    if (nether) this.survey(w, bx, by, bz); else { this.masonry = null; this.around = [0, 0]; }
    this.scape.tick({
      x, y, z, biome: biome.name.replace('blockbound:', ''), nether, end, underwater, masonry: nether ? this.masonry : (this.place && HALLS[this.place]) || null,
      rain: biome.precipitation === 'rain' && !isColdAt(biome, by) ? rain : 0,
      sky: w.getSkyLight(bx, Math.min(MAX_Y - 1, Math.max(w.minY, by)), bz) / 15,
      light: (lx, ly, lz) => (inside(ly) ? { sky: w.getSkyLight(lx, ly, lz), block: w.getBlockLight(lx, ly, lz) } : { sky: 15, block: 15 }),
      solid: (lx, ly, lz) => inside(ly) && B.IS_SOLID[w.getBlockOr(lx, ly, lz, B.AIR)] === 1,
    });
  }

  /** Looks at a few blocks each tick: enough bricks about, and one is in a fortress or a bastion. */
  private survey(w: World, x: number, y: number, z: number): void {
    const seen = [0, 0], r = () => Math.floor(Math.random() * 21) - 10;
    for (let i = 0; i < 24; i++) {
      const by = y + r();
      if (by < w.minY || by >= MAX_Y) continue;
      const m = MASONRY[w.getBlockOr(x + r(), by, z + r(), B.AIR)];
      if (m) seen[m - 1]++;
    }
    for (const k of [0, 1]) this.around[k] += (seen[k] / 24 - this.around[k]) * 0.04;
    const [f, b] = this.around, was = this.masonry;
    if (was && (was === 'nether_fortress' ? f : b) > 0.006) return;
    this.masonry = f > 0.018 && f >= b ? 'nether_fortress' : b > 0.018 ? 'bastion_remnant' : null;
  }

  /** The world falls silent: paused, left, or on the way elsewhere. */
  hush(): void { this.scape?.hush(); }
  leave(): void { this.place = null; this.snd?.stopWorld(); }
}

