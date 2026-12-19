import type { World } from '../../world/World';
import { CLIMBABLE, groundSlipperiness, isInLava, isInWater, moveBox, collectCollisions, type MovingBody } from '../../player/physics';
import { FLUID_KIND, FLUID_WATER, SHEEP_WOOL_COLOURS, type SheepColour } from '../../world/blocks';
import { MOBS, MOB_AGGRESSIVE, MOB_BABY, MOB_CLIMBING, MOB_DRAWING, MOB_ON_FIRE, MOB_SHEARED, type MobDef, type MobType } from '../../mobs/defs';
import type { MobState } from '../../game/protocol';
import { findPath, nodeCentre, type PathNode } from './pathfinding';

const DEG = Math.PI / 180;
const GRAVITY = 0.08;
const JUMP_POWER = 0.42;
/** Vanilla getFlyingSpeed for mobs in the air. */
const AIR_SPEED = 0.02;
/** Ticks a hit makes a mob invulnerable (vanilla invulnerableDuration). */
export const INVULNERABLE_TICKS = 20;
/** Ticks the fall-over death animation runs before the mob vanishes (vanilla tickDeath). */
export const DEATH_TICKS = 20;

/** Wrap an angle to (-PI, PI]. */
export function wrap(a: number): number {
  a %= Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  else if (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/** Turn `from` towards `to` by at most `max` (vanilla Mth.rotlerp / rotateTowards). */
export function rotateTowards(from: number, to: number, max: number): number {
  const d = wrap(to - from);
  return wrap(from + Math.max(-max, Math.min(max, d)));
}

/** Yaw that faces along (dx, dz) in this game's convention (0 looks towards -Z). */
export function yawTowards(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

/** A mob's save record, stored with its chunk. */
export interface SavedMob {
  kind: 'mob';
  mob: MobType;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number;
  health: number;
  fire: number;
  age: number;
  persistent: boolean;
  sheared?: boolean;
  colour?: SheepColour;
  eggTime?: number;
  baby?: boolean;
  /** A zombie's chance to call reinforcements on Hard (vanilla spawn_reinforcements attribute). */
  reinforce?: number;
  air?: number;
  fallDistance?: number;
}

/**
 * A living mob on the server (vanilla Mob / LivingEntity): position and
 * velocity, health, damage immunity, fire, air and falling, plus the
 * controls its AI drives - where to walk (MoveControl), where to look
 * (LookControl), how the body follows the head (BodyRotationControl) and a
 * path to follow (PathNavigation). The goals in goals.ts decide what it does.
 */
export class Mob implements MovingBody {
  readonly kind = 'mob' as const;
  readonly def: MobDef;
  x: number; y: number; z: number;
  vx = 0; vy = 0; vz = 0;
  onGround = false;
  horizontalCollision = false;
  inWater = false;
  inLava = false;
  /** Body yaw (movement direction), head yaw and head pitch, in radians. */
  yaw = 0;
  headYaw = 0;
  pitch = 0;
  health: number;
  /** Red flash after a hit (vanilla hurtTime, 10 ticks). */
  hurtTime = 0;
  invulnerable = 0;
  lastHurt = 0;
  deathTime = 0;
  dead = false;
  removed = false;
  fire = 0;
  air = 300;
  fallDistance = 0;
  age = 0;
  /** Ticks without a player nearby (vanilla noActionTime), for despawning. */
  noActionTime = 0;
  /** Never despawns (animals, named or picked-up mobs). */
  persistent: boolean;
  /** vanilla NoAI: the mob stands still (not saved). */
  noAi = false;
  sheared = false;
  /** Sheep: wool colour (vanilla DyeColor, natural colours only). */
  colour: SheepColour = 'white';
  /** Chicken: ticks until it lays an egg. */
  eggTime = 0;
  /** Sheep: eating-grass animation ticks left (vanilla eatAnimationTick). */
  eatTime = 0;
  /** Ticks counting towards the next ambient sound (vanilla ambientSoundTime). */
  ambientTime = 0;
  /** The player that last hurt it and when (vanilla lastHurtByPlayer / lastHurtByMob). */
  lastHurtBy: string | null = null;
  lastHurtByTime = 0;
  /** The player it is hunting (monsters). */
  target: string | null = null;
  aggressive = false;
  climbing = false;
  /** Baby zombie (vanilla isBaby): half size, faster. */
  baby = false;
  /** Arm swing after a melee attack (vanilla swingTime, 6 ticks). */
  swingTime = 0;
  /** Ticks spent drawing a bow (skeletons), or -1 when not drawing (vanilla useItemRemaining). */
  drawTicks = -1;

  // --- Controls driven by the AI -------------------------------------------
  /** Movement input (vanilla zza / xxa) and the speed it moves at. */
  forward = 0;
  strafe = 0;
  speed = 0;
  jumping = false;
  private jumpDelay = 0;
  private jumpRequested = false;
  /** MoveControl: where it is walking to and the speed multiplier. */
  private move: { x: number; y: number; z: number; speed: number; jumping: boolean } | null = null;
  private strafing: { forward: number; strafe: number; speed: number } | null = null;
  /** LookControl: a point to look at and how long the request lasts. */
  private look: { x: number; y: number; z: number; ticks: number; yawSpeed: number; pitchSpeed: number } | null = null;
  /** BodyRotationControl state. */
  private lastStableHead = 0;
  private headStableTime = 0;
  /** PathNavigation. */
  path: PathNode[] | null = null;
  /** Zombies: the chance a hit on Hard calls another zombie (vanilla spawn_reinforcements, 0..0.1 at spawn). */
  reinforce = 0;
  /**
   * Set while RestrictSunGoal runs (vanilla GroundPathNavigation.avoidSun):
   * a mob standing in shade cuts every new path at its first sunlit cell.
   */
  avoidSun: ((x: number, y: number, z: number) => boolean) | null = null;
  pathIndex = 0;
  pathSpeed = 1;
  private pathProgressTick = 0;
  /** Last state sent to clients. */
  sentX: number; sentY: number; sentZ: number; sentYaw = 0; sentHead = 0; sentPitch = 0; sentFlags = 0;

  constructor(readonly id: number, readonly type: MobType, x: number, y: number, z: number) {
    this.def = MOBS[type];
    this.x = x; this.y = y; this.z = z;
    // Clients learn of a new mob from its full state; moves are sent relative to that.
    this.sentX = x; this.sentY = y; this.sentZ = z;
    this.health = this.def.maxHealth;
    this.persistent = this.def.category === 'creature';
  }

  get width(): number { return this.baby ? this.def.width / 2 : this.def.width; }
  get height(): number { return this.baby ? this.def.height / 2 : this.def.height; }
  get eyeY(): number { return this.y + (this.baby ? this.def.eyeHeight / 2 : this.def.eyeHeight); }
  /** Movement speed attribute (baby zombies get +50%, vanilla SPEED_MODIFIER_BABY). */
  get moveSpeed(): number { return this.baby ? this.def.speed * 1.5 : this.def.speed; }
  get alive(): boolean { return !this.dead && !this.removed; }

  get flags(): number {
    return (this.fire > 0 ? MOB_ON_FIRE : 0) | (this.sheared ? MOB_SHEARED : 0) | (this.aggressive ? MOB_AGGRESSIVE : 0) | (this.climbing ? MOB_CLIMBING : 0)
      | (this.baby ? MOB_BABY : 0) | (this.drawTicks >= 0 ? MOB_DRAWING : 0);
  }

  state(): MobState {
    return {
      id: this.id, mob: this.type, x: this.x, y: this.y, z: this.z, yaw: this.yaw, headYaw: this.headYaw, pitch: this.pitch,
      health: this.health, flags: this.flags, deathTime: this.deathTime,
      colour: this.type === 'sheep' ? SHEEP_WOOL_COLOURS.indexOf(this.colour) : undefined,
    };
  }

  save(): SavedMob {
    const s: SavedMob = {
      kind: 'mob', mob: this.type, x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, yaw: this.yaw,
      health: this.health, fire: this.fire, age: this.age, persistent: this.persistent, air: this.air, fallDistance: this.fallDistance,
    };
    if (this.type === 'sheep') { s.sheared = this.sheared; s.colour = this.colour; }
    if (this.type === 'chicken') s.eggTime = this.eggTime;
    if (this.baby) s.baby = true;
    if (this.type === 'zombie') s.reinforce = this.reinforce;
    return s;
  }

  /** Does this mob's box touch the box given? */
  touches(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): boolean {
    const h = this.width / 2;
    return this.x + h > minX && this.x - h < maxX && this.y + this.height > minY && this.y < maxY && this.z + h > minZ && this.z - h < maxZ;
  }

  // --- AI controls ---------------------------------------------------------

  /** MoveControl.setWantedPosition. */
  moveTo(x: number, y: number, z: number, speed: number): void {
    this.move = { x, y, z, speed, jumping: false };
    this.strafing = null;
  }

  /** MoveControl.strafe (skeletons circling a target). */
  strafeAt(forward: number, strafe: number, speed: number): void {
    this.strafing = { forward, strafe, speed };
    this.move = null;
  }

  /** JumpControl.jump: jump on the next tick. */
  jump(): void {
    this.jumpRequested = true;
  }

  /**
   * Turn the body and head straight towards a point by at most `maxYaw`
   * (vanilla Mob.lookAt, used by attacking skeletons while they strafe).
   */
  faceTowards(x: number, y: number, z: number, maxYaw: number, maxPitch: number): void {
    const dx = x - this.x, dz = z - this.z, dy = y - this.eyeY;
    this.yaw = rotateTowards(this.yaw, yawTowards(dx, dz), maxYaw);
    this.headYaw = this.yaw;
    this.pitch = rotateTowards(this.pitch, -Math.atan2(dy, Math.hypot(dx, dz)), maxPitch);
  }

  /** LookControl.setLookAt. */
  lookAt(x: number, y: number, z: number, yawSpeed = 10 * DEG, pitchSpeed = 40 * DEG): void {
    this.look = { x, y, z, ticks: 2, yawSpeed, pitchSpeed };
  }

  /** PathNavigation.moveTo: find a path to a cell and follow it. */
  navigateTo(world: World, x: number, y: number, z: number, speed: number, maxNodes?: number, reach = 0): boolean {
    const nodes = maxNodes ?? Math.max(64, Math.round(this.def.followRange * 16));
    const p = findPath(world, this, Math.floor(x), Math.floor(y), Math.floor(z), nodes, reach);
    if (p && this.avoidSun && !this.avoidSun(Math.floor(this.x), Math.floor(this.y + 0.5), Math.floor(this.z))) {
      const i = p.nodes.findIndex((n) => this.avoidSun!(n.x, n.y, n.z));
      if (i >= 0) p.nodes.length = i;
    }
    if (!p || p.nodes.length < 2) { this.stopNavigation(); return false; }
    this.path = p.nodes;
    this.pathIndex = 1;
    this.pathSpeed = speed;
    this.pathProgressTick = this.age;
    return true;
  }

  stopNavigation(): void {
    this.path = null;
    this.move = null;
    this.forward = 0;
  }

  get navigating(): boolean {
    return this.path !== null;
  }

  /** The destination of the current path. */
  get pathEnd(): PathNode | null {
    return this.path ? this.path[this.path.length - 1] : null;
  }

  /** PathNavigation.tick: advance along the path and steer towards the next node. */
  private followPath(): void {
    const path = this.path;
    if (!path) return;
    const w = this.width;
    const maxDist = w > 0.75 ? w / 2 : 0.75 - w / 2;
    while (this.pathIndex < path.length) {
      const [cx, cy, cz] = nodeCentre(path[this.pathIndex], w);
      if (Math.abs(this.x - cx) < maxDist && Math.abs(this.z - cz) < maxDist && Math.abs(this.y - cy) < 1) {
        this.pathIndex++;
        this.pathProgressTick = this.age;
      } else break;
    }
    if (this.pathIndex >= path.length) { this.stopNavigation(); return; }
    // Stuck (pushed against something, the world changed): give up after 4 seconds without progress.
    if (this.age - this.pathProgressTick > 80) { this.stopNavigation(); return; }
    const [cx, cy, cz] = nodeCentre(path[this.pathIndex], w);
    this.moveTo(cx, cy, cz, this.pathSpeed);
  }

  /** MoveControl.tick. */
  private tickMove(): void {
    const s = this.strafing;
    if (s) {
      this.speed = s.speed * this.moveSpeed;
      this.forward = s.forward;
      this.strafe = s.strafe;
      this.strafing = null;
      return;
    }
    const m = this.move;
    this.strafe = 0;
    if (!m) { this.forward = 0; return; }
    if (m.jumping) {
      this.speed = m.speed * this.moveSpeed;
      this.forward = this.speed;
      if (this.onGround || this.inWater) this.move = null;
      return;
    }
    const dx = m.x - this.x, dz = m.z - this.z, dy = m.y - this.y;
    if (dx * dx + dy * dy + dz * dz < 2.5e-7) { this.forward = 0; this.move = null; return; }
    this.yaw = rotateTowards(this.yaw, yawTowards(dx, dz), 90 * DEG);
    this.speed = m.speed * this.moveSpeed;
    this.forward = this.speed;
    // Jump up onto the next block (vanilla: more than a step higher and close by).
    if (dy > 0.6 && dx * dx + dz * dz < Math.max(1, this.width)) {
      this.jump();
      m.jumping = true;
    }
    if (this.path === null) this.move = null; // a one-off nudge, not a path
  }

  /** LookControl.tick plus the head-to-body clamp (vanilla max head turn 75 degrees). */
  private tickLook(): void {
    const l = this.look;
    if (l && l.ticks > 0) {
      l.ticks--;
      const dx = l.x - this.x, dz = l.z - this.z, dy = l.y - this.eyeY;
      this.headYaw = rotateTowards(this.headYaw, yawTowards(dx, dz), l.yawSpeed);
      this.pitch = rotateTowards(this.pitch, -Math.atan2(dy, Math.hypot(dx, dz)), l.pitchSpeed);
    } else {
      this.look = null;
      this.headYaw = rotateTowards(this.headYaw, this.yaw, 10 * DEG);
      this.pitch = rotateTowards(this.pitch, 0, 10 * DEG);
    }
  }

  /** BodyRotationControl: the body follows the head when it stands still for a while. */
  private tickBody(dx: number, dz: number): void {
    const max = 75 * DEG;
    if (dx * dx + dz * dz > 2.5e-7) {
      this.headYaw = this.yaw + Math.max(-max, Math.min(max, wrap(this.headYaw - this.yaw)));
      this.lastStableHead = this.headYaw;
      this.headStableTime = 0;
      return;
    }
    if (Math.abs(wrap(this.headYaw - this.lastStableHead)) > 15 * DEG) {
      this.headStableTime = 0;
      this.lastStableHead = this.headYaw;
      this.yaw = this.headYaw - Math.max(-max, Math.min(max, wrap(this.headYaw - this.yaw)));
    } else if (++this.headStableTime > 10) {
      const f = Math.max(0, Math.min(1, (this.headStableTime - 10) / 10));
      const limit = max * (1 - f);
      this.yaw = wrap(this.headYaw - Math.max(-limit, Math.min(limit, wrap(this.headYaw - this.yaw))));
    }
    this.headYaw = wrap(this.headYaw);
  }

  /** The controls' part of a tick (vanilla Mob.serverAiStep after the goals). */
  tickControls(world: World): void {
    this.followPath();
    this.tickMove();
    this.tickLook();
    this.jumping = this.jumpRequested;
    this.jumpRequested = false;
    void world;
  }

  // --- Physics -------------------------------------------------------------

  /** Can the body move by (dx, dy, dz) without hitting anything (vanilla isFree)? */
  private isFree(world: World, dx: number, dy: number, dz: number): boolean {
    const h = this.width / 2;
    const box = { minX: this.x - h + dx, minY: this.y + dy, minZ: this.z - h + dz, maxX: this.x + h + dx, maxY: this.y + this.height + dy, maxZ: this.z + h + dz };
    return collectCollisions(world, box, []).length === 0 && !isInWater(world, { x: this.x + dx, y: this.y + dy, z: this.z + dz }, h) && !isInLava(world, { x: this.x + dx, y: this.y + dy, z: this.z + dz }, h);
  }

  private onClimbable(world: World): boolean {
    if (this.def.climbs && this.climbing) return true;
    return CLIMBABLE[world.getBlockOr(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z), 0)] === 1;
  }

  /** Add movement input to velocity in the facing frame (vanilla Entity.moveRelative). */
  private moveRelative(amount: number): void {
    let f = this.forward * 0.98, s = this.strafe * 0.98;
    const len2 = f * f + s * s;
    if (len2 < 1e-7) return;
    if (len2 > 1) { const l = Math.sqrt(len2); f /= l; s /= l; }
    f *= amount; s *= amount;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    this.vx += -f * sin - s * cos;
    this.vz += -f * cos + s * sin;
  }

  /**
   * Vanilla LivingEntity.aiStep + travel: jumping, then water, lava or
   * ground movement with block friction, gravity and drag. Returns how far
   * it fell this tick (for fall damage) when it landed.
   */
  travel(world: World): number {
    const h = this.width / 2;
    this.inWater = isInWater(world, this, h);
    this.inLava = !this.inWater && isInLava(world, this, h);
    if (this.jumpDelay > 0) this.jumpDelay--;
    if (this.jumping) {
      if (this.inWater || this.inLava) this.vy += 0.04;
      else if (this.onGround && this.jumpDelay === 0) { this.vy = JUMP_POWER; this.jumpDelay = 10; }
    } else this.jumpDelay = 0;
    if (Math.abs(this.vx) < 0.003) this.vx = 0;
    if (Math.abs(this.vz) < 0.003) this.vz = 0;
    if (Math.abs(this.vy) < 0.003) this.vy = 0;
    const oldY = this.y;
    const wasOnGround = this.onGround;
    if (this.inWater || this.inLava) {
      this.moveRelative(0.02);
      moveBox(this, h, this.height, world, this.vx, this.vy, this.vz, true);
      const k = this.inWater ? 0.8 : 0.5;
      this.vx *= k; this.vy *= 0.8 * (this.inWater ? 1 : 0.625); this.vz *= k;
      this.vy -= this.inWater ? GRAVITY / 16 : GRAVITY / 4;
      // Climb out onto a bank (vanilla: free 0.6 above where the move would end).
      if (this.horizontalCollision && this.isFree(world, this.vx, this.vy + 0.6 - this.y + oldY, this.vz)) this.vy = 0.3;
      this.fallDistance = 0;
    } else {
      const slip = this.onGround ? groundSlipperiness(world, this) : 1;
      const friction = this.onGround ? slip * 0.91 : 0.91;
      this.moveRelative(this.onGround ? this.speed * (0.21600002 / (slip * slip * slip)) : AIR_SPEED);
      const climbing = this.onClimbable(world);
      if (climbing) {
        // vanilla handleOnClimbable: slow sideways, fall at most 0.15 a tick.
        this.vx = Math.max(-0.15, Math.min(0.15, this.vx));
        this.vz = Math.max(-0.15, Math.min(0.15, this.vz));
        this.vy = Math.max(this.vy, -0.15);
        this.fallDistance = 0;
      }
      moveBox(this, h, this.height, world, this.vx, this.vy, this.vz, true);
      if ((this.horizontalCollision || this.jumping) && climbing) this.vy = 0.2;
      this.vy = (this.vy - GRAVITY) * 0.98;
      this.vx *= friction;
      this.vz *= friction;
      // Chickens flap their wings and drift down (vanilla Chicken.aiStep).
      if (this.def.noFallDamage && !this.onGround && this.vy < 0) this.vy *= 0.6;
    }
    // Spiders cling to the wall they bump into (vanilla Spider.tick setClimbing).
    if (this.def.climbs) this.climbing = this.horizontalCollision;
    // Falling (vanilla Entity.checkFallDamage).
    const dy = this.y - oldY;
    if (this.inWater) this.fallDistance = 0;
    if (this.onGround) {
      const fell = !wasOnGround || this.fallDistance > 0 ? this.fallDistance : 0;
      this.fallDistance = 0;
      return fell;
    }
    if (dy < 0) this.fallDistance -= dy;
    return 0;
  }

  /** Movement done each tick after the AI (vanilla Mob.tickHeadTurn + body rotation). */
  turnBody(dx: number, dz: number): void {
    this.tickBody(dx, dz);
  }

  /** Are its eyes under water (drowning)? */
  eyesInWater(world: World): boolean {
    const ey = this.eyeY;
    const id = world.getBlockOr(Math.floor(this.x), Math.floor(ey), Math.floor(this.z), 0);
    return FLUID_KIND[id] === FLUID_WATER;
  }

  /** Is its head inside a solid block (suffocation)? */
  inWall(world: World): boolean {
    const r = this.width * 0.4;
    const ey = this.eyeY;
    for (const [ox, oz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
      const b = { minX: this.x + ox - 1e-3, minY: ey - 1e-3, minZ: this.z + oz - 1e-3, maxX: this.x + ox + 1e-3, maxY: ey + 1e-3, maxZ: this.z + oz + 1e-3 };
      if (collectCollisions(world, b, []).length > 0) return true;
    }
    return false;
  }
}
