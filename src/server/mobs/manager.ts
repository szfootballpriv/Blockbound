import type { World } from '../../world/World';
import type { Chunk } from '../../world/Chunk';
import {
  AIR, CACTUS, COLLISION, FIRE_AGE, GRASS_BLOCK, SHEEP_WOOL_COLOURS, BEDROCK, type SheepColour,
} from '../../world/blocks';
import { biomeById } from '../../world/biomes';
import { CHUNK_SIZE, WORLD_HEIGHT } from '../../world/constants';
import { Random } from '../../world/gen/random';
import { MOBS, MOB_TYPES, damageAfterArmor, type MobType } from '../../mobs/defs';
import type { DamageCause, Difficulty, MobEvent } from '../../game/protocol';
import type { ItemStack } from '../../inventory/Inventory';
import { DEATH_TICKS, INVULNERABLE_TICKS, Mob, type SavedMob } from './Mob';
import { GoalSelector, registerGoals, type MobEnv, type MobPlayer } from './goals';
import './monsters'; // hostile AI registers itself with the goal tables
import { NaturalSpawner } from './spawner';

/** What the mob system needs from the server. */
export interface MobHost {
  world: World;
  rand(): number;
  seed: number;
  players(): Iterable<MobPlayer>;
  player(id: string): MobPlayer | null;
  isDay(): boolean;
  /** Vanilla skyDarken (0-11): how much the sky light is dimmed by night and weather. */
  skyDarken(): number;
  /** Is rain falling on this cell? */
  rainingAt(x: number, y: number, z: number): boolean;
  difficulty(): Difficulty;
  thundering(): boolean;
  /** The world spawn (no natural spawning within 24 blocks of it). */
  worldSpawn(): { x: number; z: number };
  /** A monster's melee hit on a player (difficulty scaling, knockback). */
  attackPlayer(m: Mob, p: MobPlayer): boolean;
  /** A skeleton looses an arrow at a player. */
  shootArrow(m: Mob, p: MobPlayer, power: number): void;
  spawnItem(x: number, y: number, z: number, stack: ItemStack, v?: [number, number, number]): void;
  /** Break particles and sound of a block a mob destroyed. */
  blockBroken(x: number, y: number, z: number, block: number): void;
  allocId(): number;
}

/** Who or what hurt a mob. */
export interface MobDamage {
  cause: DamageCause | 'player';
  /** The attacking player (knockback direction, panic, player-only loot). */
  player?: { id: string; x: number; z: number };
  /** Where the knockback comes from when it is not the player's position (an arrow's flight). */
  from?: { x: number; z: number };
}

/** Damage that armor does not reduce (vanilla #bypasses_armor). */
const BYPASSES_ARMOR: ReadonlySet<MobDamage['cause']> = new Set(['fall', 'onFire', 'drown', 'inWall', 'starve', 'outOfWorld', 'magic', 'generic']);

/** Farm animals and their spawn weights (vanilla BiomeDefaultFeatures.farmAnimals, groups of 4). */
const FARM_ANIMALS: [MobType, number][] = [['sheep', 12], ['pig', 10], ['chicken', 10], ['cow', 8]];
/** Biomes and the animals generated with their chunks (vanilla OverworldBiomes creature spawns). */
const BIOME_ANIMALS: Record<string, [MobType, number][]> = {
  plains: FARM_ANIMALS, forest: FARM_ANIMALS, birch_forest: FARM_ANIMALS, dark_forest: FARM_ANIMALS, flower_forest: FARM_ANIMALS,
  taiga: FARM_ANIMALS, snowy_taiga: FARM_ANIMALS, savanna: FARM_ANIMALS, savanna_plateau: FARM_ANIMALS,
  jungle: FARM_ANIMALS, sparse_jungle: FARM_ANIMALS, swamp: FARM_ANIMALS, windswept_hills: FARM_ANIMALS,
  meadow: [['sheep', 1]],
};
/** Chance per attempt that a chunk gets another animal group (vanilla creature generation probability). */
const CREATURE_PROBABILITY = 0.1;

/** Vanilla Sheep.getRandomSheepColor: mostly white, sometimes black, grey, brown, rarely pink. */
export function randomSheepColour(rand: () => number): SheepColour {
  const i = Math.floor(rand() * 100);
  if (i < 5) return 'black';
  if (i < 10) return 'gray';
  if (i < 15) return 'light_gray';
  if (i < 18) return 'brown';
  return Math.floor(rand() * 500) === 0 ? 'pink' : 'white';
}

/** Vanilla dimension brightness curve: raw light 0-15 to 0..1. */
export function brightnessCurve(level: number): number {
  const f = level / 15;
  return f / (4 - 3 * f);
}

/**
 * Every mob in the loaded world: ticks their AI, movement and surroundings
 * (fire, water, falls), applies damage and death, drops loot, spawns
 * animals with newly generated chunks and saves mobs with their chunk.
 * Nothing assumes one player: mobs see every player the host lists.
 */
export class MobManager implements MobEnv {
  readonly mobs = new Map<number, Mob>();
  private ai = new Map<number, { goals: GoalSelector; targets: GoalSelector }>();
  /** Things clients should show this tick (sounds, animations). */
  readonly events: { id: number; event: MobEvent }[] = [];
  griefing = true;
  /** Natural spawning on (vanilla doMobSpawning). */
  spawning = true;
  readonly spawner: NaturalSpawner;
  readonly world: World;

  constructor(private host: MobHost, private removedThisTick: number[]) {
    this.world = host.world;
    this.spawner = new NaturalSpawner({
      world: host.world,
      rand: () => host.rand(),
      players: () => host.players(),
      difficulty: () => host.difficulty(),
      skyDarken: () => host.skyDarken(),
      thundering: () => host.thundering(),
      worldSpawn: () => host.worldSpawn(),
      animalsAt: (x, z) => {
        const c = this.world.getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
        return c ? BIOME_ANIMALS[biomeById(c.getBiome(x & 15, z & 15)).name.replace('blockbound:', '')] ?? null : null;
      },
      count: (cat) => {
        let n = 0;
        for (const m of this.mobs.values()) if (!m.dead && m.def.category === cat && !(cat === 'monster' && m.persistent)) n++;
        return n;
      },
      spawn: (type, x, y, z, yaw) => this.spawn(type, x, y, z, yaw),
    });
  }

  // --- MobEnv --------------------------------------------------------------
  rand(): number { return this.host.rand(); }
  players(): Iterable<MobPlayer> { return this.host.players(); }
  player(id: string): MobPlayer | null { return this.host.player(id); }
  isDay(): boolean { return this.host.isDay(); }
  brightness(x: number, y: number, z: number): number {
    const sky = this.world.getSkyLight(x, y, z) - this.host.skyDarken();
    const block = this.world.getBlockLight(x, y, z);
    return brightnessCurve(Math.max(0, sky, block));
  }
  seesSky(x: number, y: number, z: number): boolean {
    return this.world.getSkyLight(x, y, z) >= 15;
  }
  blockBroken(x: number, y: number, z: number, block: number): void {
    this.host.blockBroken(x, y, z, block);
  }

  event(m: Mob, event: MobEvent): void {
    this.events.push({ id: m.id, event });
  }
  attack(m: Mob, p: MobPlayer): boolean {
    return this.host.attackPlayer(m, p);
  }
  difficulty(): Difficulty {
    return this.host.difficulty();
  }
  shoot(m: Mob, p: MobPlayer, power: number): void {
    this.event(m, 'shoot');
    this.host.shootArrow(m, p, power);
  }
  canSee(m: Mob, x: number, y: number, z: number): boolean {
    // March through the cells on the line (vanilla clips against block colliders).
    const sx = m.x, sy = m.eyeY, sz = m.z;
    const dx = x - sx, dy = y - sy, dz = z - sz;
    const len = Math.hypot(dx, dy, dz);
    const steps = Math.ceil(len * 4);
    let last = -1;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const cx = Math.floor(sx + dx * t), cy = Math.floor(sy + dy * t), cz = Math.floor(sz + dz * t);
      const key = (cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791);
      if (key === last) continue;
      last = key;
      if (!Number.isNaN(COLLISION[this.world.getBlockOr(cx, cy, cz, BEDROCK) * 6])) return false;
    }
    return true;
  }

  get count(): number {
    return this.mobs.size;
  }

  /** Spawn a mob with its feet at (x, y, z). */
  spawn(type: MobType, x: number, y: number, z: number, yaw = this.rand() * Math.PI * 2): Mob {
    const m = new Mob(this.host.allocId(), type, x, y, z);
    m.yaw = yaw; m.headYaw = yaw;
    m.ambientTime = -Math.floor(this.rand() * m.def.ambientInterval);
    if (type === 'sheep') m.colour = randomSheepColour(() => this.rand());
    if (type === 'chicken') m.eggTime = 6000 + Math.floor(this.rand() * 6000);
    if (type === 'zombie') m.reinforce = this.rand() * 0.1; // vanilla Zombie.handleAttributes
    this.add(m);
    return m;
  }

  private add(m: Mob): void {
    this.mobs.set(m.id, m);
    const goals = new GoalSelector(), targets = new GoalSelector();
    registerGoals(m, this, goals, targets);
    this.ai.set(m.id, { goals, targets });
  }

  remove(m: Mob): void {
    if (m.removed) return;
    m.removed = true;
    this.mobs.delete(m.id);
    this.ai.delete(m.id);
    this.removedThisTick.push(m.id);
  }

  tick(): void {
    const players = [...this.host.players()];
    const peaceful = this.host.difficulty() === 'peaceful';
    for (const m of this.mobs.values()) {
      if (m.removed || !this.world.isLoadedAt(m.x, m.z)) continue;
      if (this.checkDespawn(m, players, peaceful)) continue;
      // Far from everyone: frozen, like vanilla entities outside the simulation distance.
      let near = Infinity;
      for (const p of players) near = Math.min(near, (p.x - m.x) ** 2 + (p.z - m.z) ** 2);
      if (near > 128 * 128 && players.length > 0) continue;
      this.tickMob(m, near);
    }
    if (this.spawning) this.spawner.tick();
  }

  /**
   * vanilla Mob.checkDespawn: Peaceful clears monsters; mobs that may
   * despawn vanish beyond 128 blocks from every player, and past 32 blocks
   * have a 1-in-800 chance each tick once idle for 30 seconds.
   */
  private checkDespawn(m: Mob, players: MobPlayer[], peaceful: boolean): boolean {
    if (peaceful && m.def.category === 'monster') { this.remove(m); return true; }
    if (m.persistent || players.length === 0 || m.dead) return false;
    let d2 = Infinity;
    for (const p of players) d2 = Math.min(d2, (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2);
    if (d2 > 128 * 128) { this.remove(m); return true; }
    if (m.noActionTime > 600 && Math.floor(this.rand() * 800) === 0 && d2 > 32 * 32) { this.remove(m); return true; }
    return false;
  }

  private tickMob(m: Mob, nearest2: number): void {
    m.age++;
    if (m.hurtTime > 0) m.hurtTime--;
    if (m.invulnerable > 0) m.invulnerable--;
    if (m.dead) {
      // vanilla tickDeath: fall over for 20 ticks, then vanish in a puff.
      if (++m.deathTime >= DEATH_TICKS) this.remove(m);
      return;
    }
    if (m.lastHurtBy !== null && m.age - m.lastHurtByTime > 100) m.lastHurtBy = null;
    m.noActionTime = nearest2 < 32 * 32 ? 0 : m.noActionTime + 1;
    // Ambient sounds (vanilla Mob.baseTick: chance grows each tick, then resets).
    if (Math.floor(this.rand() * 1000) < m.ambientTime++) {
      m.ambientTime = -m.def.ambientInterval;
      this.event(m, 'ambient');
    }
    this.tickSurroundings(m);
    if (m.dead) return;
    // vanilla NoAI: no goals, no movement of its own (used by tests and screenshots).
    if (m.noAi) { m.forward = m.strafe = 0; m.jumping = false; }
    else {
      const ai = this.ai.get(m.id)!;
      ai.targets.tick();
      ai.goals.tick();
      m.tickControls(this.world);
    }
    const ox = m.x, oz = m.z;
    const fell = m.travel(this.world);
    if (fell > 0 && !m.def.noFallDamage) {
      const dmg = Math.ceil(fell - 3);
      if (dmg > 0) this.hurt(m, dmg, { cause: 'fall' });
    }
    m.turnBody(m.x - ox, m.z - oz);
    if (m.eatTime > 0) m.eatTime--;
    if (m.type === 'chicken' && --m.eggTime <= 0) {
      // vanilla Chicken.aiStep: an egg every 5-10 minutes.
      this.host.spawnItem(m.x, m.y, m.z, { item: 'blockbound:egg', count: 1 });
      this.event(m, 'egg');
      m.eggTime = 6000 + Math.floor(this.rand() * 6000);
    }
  }

  /** Fire, lava, water, air, suffocation, cactus, the void and sunlight (vanilla Entity/LivingEntity.baseTick). */
  private tickSurroundings(m: Mob): void {
    const w = this.world;
    if (m.y < -64) { this.hurt(m, 4, { cause: 'outOfWorld' }); if (m.dead) return; }
    // Cells the body overlaps: fire and cactus.
    const h = m.width / 2, e = 1e-7;
    let inFire = false, cactus = false;
    for (let y = Math.floor(m.y + e); y <= Math.floor(m.y + m.height - e); y++) {
      for (let z = Math.floor(m.z - h + e); z <= Math.floor(m.z + h - e); z++) for (let x = Math.floor(m.x - h + e); x <= Math.floor(m.x + h - e); x++) {
        const id = w.getBlockOr(x, y, z, AIR);
        if (FIRE_AGE[id] >= 0) inFire = true;
        else if (id === CACTUS) cactus = true;
      }
    }
    // Cactus is inset: touching its sides counts too.
    if (!cactus) {
      for (const [ox, oz] of [[h + 0.01, 0], [-h - 0.01, 0], [0, h + 0.01], [0, -h - 0.01]]) {
        if (w.getBlockOr(Math.floor(m.x + ox), Math.floor(m.y + 0.5), Math.floor(m.z + oz), AIR) === CACTUS) cactus = true;
      }
    }
    const bx = Math.floor(m.x), by = Math.floor(m.eyeY), bz = Math.floor(m.z);
    if (m.inWater || this.host.rainingAt(bx, by, bz)) m.fire = 0;
    if (m.inLava) { m.fire = Math.max(m.fire, 300); this.hurt(m, 4, { cause: 'lava' }); }
    if (inFire) { if (!m.inWater) m.fire = Math.max(m.fire, 160); this.hurt(m, 1, { cause: 'inFire' }); }
    if (m.fire > 0) {
      if (m.fire % 20 === 0 && !m.inLava) this.hurt(m, 1, { cause: 'onFire' });
      m.fire--;
    }
    if (m.dead) return;
    // Burning in daylight (vanilla isSunBurnTick).
    if (m.def.sunBurns && this.host.isDay() && m.fire < 20) {
      const b = this.brightness(bx, by, bz);
      if (b > 0.5 && this.rand() * 30 < (b - 0.4) * 2 && !m.inWater && !this.host.rainingAt(bx, by, bz) && this.seesSky(bx, by, bz)) m.fire = 160;
    }
    if (m.eyesInWater(w) && !m.def.undead) {
      if (--m.air <= -20) { m.air = 0; this.hurt(m, 2, { cause: 'drown' }); }
    } else if (m.air < 300) m.air = Math.min(300, m.air + 4);
    if (m.dead) return;
    if (m.inWall(w)) this.hurt(m, 1, { cause: 'inWall' });
    if (cactus) this.hurt(m, 1, { cause: 'cactus' });
  }

  /**
   * Hurt a mob (vanilla LivingEntity.hurt): during the first half of its
   * immunity only a bigger hit deals its excess, without a new flash or
   * knockback; otherwise it flashes red, is knocked back from the attacker
   * and becomes immune for 20 ticks. Armor reduces most damage. Returns the
   * health lost.
   */
  hurt(m: Mob, amount: number, src: MobDamage): number {
    if (!m.alive || amount <= 0) return 0;
    let dealt: number;
    let fresh = false;
    if (m.invulnerable > INVULNERABLE_TICKS / 2) {
      if (amount <= m.lastHurt) return 0;
      dealt = amount - m.lastHurt;
      m.lastHurt = amount;
    } else {
      dealt = amount;
      m.lastHurt = amount;
      m.invulnerable = INVULNERABLE_TICKS;
      m.hurtTime = 10;
      fresh = true;
    }
    if (!BYPASSES_ARMOR.has(src.cause) && m.def.armor > 0) dealt = damageAfterArmor(dealt, m.def.armor);
    const before = m.health;
    m.health = Math.max(0, m.health - dealt);
    if (src.player) {
      m.lastHurtBy = src.player.id;
      m.lastHurtByTime = m.age;
    }
    const from = src.from ?? src.player;
    if (fresh && from) this.knockback(m, 0.4, from.x - m.x, from.z - m.z);
    if (fresh) this.event(m, 'hurt');
    if (m.health <= 0) this.die(m, src);
    if (m.type === 'zombie' && before > m.health) this.callReinforcements(m, src);
    return before - m.health;
  }

  /**
   * vanilla Zombie.hurt: on Hard, a zombie hurt while it has a target (or by
   * a player) may call another zombie within 7-40 blocks on each axis. The
   * spot must pass the zombie's spawn rules (solid floor, room, darkness),
   * fluid-free room, darkness) and have no player within 7 blocks. Caller and callee both
   * lose 0.05 of their own reinforcement chance.
   */
  callReinforcements(m: Mob, src: MobDamage): Mob | null {
    if (this.host.difficulty() !== 'hard' || !this.spawning) return null;
    const target = this.player(m.target ?? src.player?.id ?? '');
    if (!target || !target.attackable) return null;
    if (this.rand() >= m.reinforce) return null;
    const between = (a: number, b: number) => a + Math.floor(this.rand() * (b - a + 1));
    const players = [...this.players()];
    for (let i = 0; i < 50; i++) {
      const x = Math.floor(m.x) + between(7, 40) * between(-1, 1);
      const y = Math.floor(m.y) + between(7, 40) * between(-1, 1);
      const z = Math.floor(m.z) + between(7, 40) * between(-1, 1);
      if (y < 1 || y >= WORLD_HEIGHT - 2 || !this.world.isLoadedAt(x + 0.5, z + 0.5)) continue;
      if (!this.spawner.canSpawnAt('zombie', x, y, z)) continue;
      if (players.some((p) => (p.x - x - 0.5) ** 2 + (p.y - y) ** 2 + (p.z - z - 0.5) ** 2 < 49)) continue;
      const z2 = this.spawn('zombie', x + 0.5, y, z + 0.5);
      if (this.rand() < 0.05) z2.baby = true; // vanilla Zombie.getSpawnAsBabyOdds
      z2.target = target.id;
      m.reinforce = Math.max(0, m.reinforce - 0.05);
      z2.reinforce = Math.max(0, z2.reinforce - 0.05);
      return z2;
    }
    return null;
  }

  /**
   * Vanilla LivingEntity.knockback: push away from (dx, dz) - the direction
   * of the attacker - halving the current motion, and pop up off the ground.
   */
  knockback(m: Mob, strength: number, dx: number, dz: number): void {
    if (strength <= 0) return;
    let len = Math.hypot(dx, dz);
    if (len < 1e-5) { dx = this.rand() - this.rand(); dz = this.rand() - this.rand(); len = Math.hypot(dx, dz) || 1; }
    const nx = dx / len * strength, nz = dz / len * strength;
    m.vx = m.vx / 2 - nx;
    m.vz = m.vz / 2 - nz;
    if (m.onGround) m.vy = Math.min(0.4, m.vy / 2 + strength);
  }

  private die(m: Mob, src: MobDamage): void {
    m.dead = true;
    m.deathTime = 0;
    m.stopNavigation();
    this.ai.get(m.id)?.goals.stopAll();
    this.event(m, 'death');
    const byPlayer = !!src.player || m.lastHurtBy !== null;
    for (const s of this.loot(m, byPlayer)) this.host.spawnItem(m.x, m.y, m.z, s);
  }

  /** Vanilla entity loot tables; meat comes out cooked when the mob died burning. */
  loot(m: Mob, byPlayer: boolean): ItemStack[] {
    const r = () => this.rand();
    const upTo = (n: number) => Math.floor(r() * (n + 1));
    const between = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
    const cook = (raw: string) => (m.fire > 0 ? `blockbound:cooked_${raw}` : `blockbound:${raw}`);
    const out: ItemStack[] = [];
    const add = (item: string, count: number) => { if (count > 0) out.push({ item, count }); };
    switch (m.type) {
      case 'pig': add(cook('porkchop'), between(1, 3)); break;
      case 'cow': add('blockbound:leather', upTo(2)); add(cook('beef'), between(1, 3)); break;
      case 'sheep':
        if (!m.sheared) add(`blockbound:${m.colour}_wool`, 1);
        add(cook('mutton'), between(1, 2));
        break;
      case 'chicken': add('blockbound:feather', upTo(2)); add(cook('chicken'), 1); break;
      case 'zombie':
        add('blockbound:rotten_flesh', upTo(2));
        // Rare drop for a player kill: one of iron, carrot or potato at 2.5% (only iron exists here).
        if (byPlayer && r() < 0.025 && r() < 1 / 3) add('blockbound:iron_ingot', 1);
        break;
      case 'spider':
        add('blockbound:string', upTo(2));
        if (byPlayer) add('blockbound:spider_eye', Math.max(0, between(-1, 1)));
        break;
      case 'skeleton': add('blockbound:arrow', upTo(2)); add('blockbound:bone', upTo(2)); break;
    }
    return out;
  }

  /** Shear a sheep (vanilla Sheep.shear): 1-3 wool popping out, and it is bare until it eats grass. */
  shear(m: Mob): boolean {
    if (m.type !== 'sheep' || m.sheared || !m.alive) return false;
    m.sheared = true;
    const n = 1 + Math.floor(this.rand() * 3);
    for (let i = 0; i < n; i++) {
      const r = () => this.rand();
      this.host.spawnItem(m.x, m.y + 1, m.z, { item: `blockbound:${m.colour}_wool`, count: 1 }, [r() * 0.2 - 0.1 + (r() - r()) * 0.1, 0.2 + r() * 0.05, r() * 0.2 - 0.1 + (r() - r()) * 0.1]);
    }
    this.event(m, 'shear');
    return true;
  }

  /** Mobs whose box touches the box given. */
  *touching(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Generator<Mob> {
    for (const m of this.mobs.values()) if (m.alive && m.touches(minX, minY, minZ, maxX, maxY, maxZ)) yield m;
  }

  // --- Chunks: generation spawns, saving and loading ------------------------

  /**
   * Animals that come with a newly generated chunk (vanilla
   * NaturalSpawner.spawnMobsForChunkGeneration): while a roll of 10%
   * succeeds, a group of 4 of one biome animal spawns on grass in the chunk.
   * Seeded by the chunk, so a chunk regenerated from the seed gets the same
   * animals; the chunk is then kept in storage with them.
   */
  chunkGenerated(chunk: Chunk): number {
    const x0 = chunk.cx * CHUNK_SIZE, z0 = chunk.cz * CHUNK_SIZE;
    const rng = new Random((this.host.seed ^ Math.imul(chunk.cx, 341873128) ^ Math.imul(chunk.cz, 132897987) ^ 0x5eed) | 0);
    const r = () => rng.next();
    const biome = biomeById(chunk.getBiome(8, 8));
    const table = BIOME_ANIMALS[biome.name.replace('blockbound:', '')];
    if (!table) return 0;
    const total = table.reduce((a, [, w]) => a + w, 0);
    let spawned = 0;
    for (let groups = 0; r() < CREATURE_PROBABILITY && groups < 4; groups++) {
      let pick = r() * total;
      let type = table[0][0];
      for (const [t, w] of table) { if ((pick -= w) < 0) { type = t; break; } }
      const def = MOBS[type];
      let lx = Math.floor(r() * 16), lz = Math.floor(r() * 16);
      const sx = lx, sz = lz;
      for (let i = 0; i < 4; i++) {
        for (let tries = 0; tries < 4; tries++) {
          const y = this.groundFor(x0 + lx, z0 + lz, def.height);
          if (y !== null) {
            const m = this.spawn(type, x0 + lx + 0.5, y, z0 + lz + 0.5, r() * Math.PI * 2);
            if (type === 'sheep') m.colour = randomSheepColour(r);
            spawned++;
            break;
          }
          lx += Math.floor(r() * 5) - Math.floor(r() * 5);
          lz += Math.floor(r() * 5) - Math.floor(r() * 5);
          while (lx < 0 || lx >= 16 || lz < 0 || lz >= 16) {
            lx = sx + Math.floor(r() * 5) - Math.floor(r() * 5);
            lz = sz + Math.floor(r() * 5) - Math.floor(r() * 5);
          }
        }
      }
    }
    if (spawned > 0) { chunk.dirty = true; chunk.modified = true; }
    return spawned;
  }

  /** The feet height of an animal standing on the topmost grass block of a column, or null. */
  private groundFor(x: number, z: number, height: number): number | null {
    const w = this.world;
    const top = Math.min(WORLD_HEIGHT - 2, w.getHeight(x, z) + 1);
    for (let y = top; y > Math.max(0, top - 24); y--) {
      if (w.getBlockOr(x, y - 1, z, AIR) !== GRASS_BLOCK) continue;
      let free = true;
      for (let k = 0; k < Math.ceil(height); k++) if (!Number.isNaN(COLLISION[w.getBlockOr(x, y + k, z, BEDROCK) * 6])) { free = false; break; }
      return free ? y : null;
    }
    return null;
  }

  /** Restore a mob saved with a chunk. */
  load(s: SavedMob): Mob | null {
    if (!(MOB_TYPES as readonly string[]).includes(s.mob) || ![s.x, s.y, s.z].every(Number.isFinite)) return null;
    const m = new Mob(this.host.allocId(), s.mob, s.x, s.y, s.z);
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    m.vx = num(s.vx, 0); m.vy = num(s.vy, 0); m.vz = num(s.vz, 0);
    m.yaw = num(s.yaw, 0); m.headYaw = m.yaw;
    m.health = Math.max(0.5, Math.min(m.def.maxHealth, num(s.health, m.def.maxHealth)));
    m.fire = Math.max(0, Math.round(num(s.fire, 0)));
    m.age = Math.max(0, Math.round(num(s.age, 0)));
    m.air = Math.max(-19, Math.min(300, Math.round(num(s.air, 300))));
    m.fallDistance = Math.max(0, num(s.fallDistance, 0));
    m.persistent = s.persistent !== false || m.def.category === 'creature';
    if (m.type === 'sheep') {
      m.sheared = !!s.sheared;
      m.colour = (SHEEP_WOOL_COLOURS as readonly string[]).includes(s.colour ?? '') ? s.colour! : 'white';
    }
    if (m.type === 'chicken') m.eggTime = Math.max(1, Math.round(num(s.eggTime, 6000)));
    if (m.type === 'zombie') {
      m.baby = s.baby === true;
      m.reinforce = Math.max(0, Math.min(1, num(s.reinforce, this.rand() * 0.1)));
    }
    m.ambientTime = -Math.floor(this.rand() * m.def.ambientInterval);
    this.add(m);
    return m;
  }
}
