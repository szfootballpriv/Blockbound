import { enchantLevel } from '../inventory/enchantments';
import type { ServerMessage, StatsSnapshot, PlayerEvent, PlayerLook } from '../game/protocol';
import { PLAYER_DEAD, PLAYER_SNEAKING } from '../game/protocol';
import { InputState } from '../input/InputState';
import { InteractionController } from '../interaction/InteractionController';
import { rayBox } from '../interaction/raycast';
import { Inventory, type InventorySnapshot } from '../inventory/Inventory';
import type { EffectId } from '../inventory/items';
import { slide } from '../player/shove';
import { PLAYER_WIDTH, createPhysicsState, eyeHeight, poseHeight, tickPhysics, type PhysicsState } from '../player/physics';
import { PlayerStats } from '../server/PlayerStats';
import { createServerPlayer, type GameServer, type ServerPlayer } from '../server/GameServer';

/** Another player as this client was last told. */
export interface Rival {
  id: number;
  playerId: string;
  name: string;
  x: number; y: number; z: number;
  yaw: number; pitch: number;
  flags: number;
  look: PlayerLook;
}

/** Something shot or thrown, as this client was last told: where it is and how far it goes in a tick. */
export interface Missile { x: number; y: number; z: number; vx: number; vy: number; vz: number; since: number }

/** Decides what to press. It gets the client it plays through and nothing else. */
export interface Player {
  /** Once a tick: set the client's input and view. */
  play(me: BotClient): void;
  /** Another player did something, or something happened to them. */
  noticed?(id: number, event: PlayerEvent): void;
  hurt?(amount: number): void;
  /** A new round: forget the last one. */
  renewed?(): void;
}

/**
 * A player without a screen. It is a client like the one people play
 * through: the same movement code, the same crosshair, reach, attack clock
 * and item use, the same messages to the server and nothing but the
 * server's messages back. Whatever plays through it presses keys, moves the
 * mouse and is held to every limit a person is.
 */
export class BotClient {
  /** Arrows, eggs and snowballs in the air. */
  readonly missiles = new Map<number, Missile>();
  readonly input = new InputState();
  readonly physics: PhysicsState;
  readonly interaction: InteractionController;
  readonly player: ServerPlayer;
  readonly rivals = new Map<number, Rival>();
  yaw = 0;
  pitch = 0;
  inventory: InventorySnapshot = new Inventory().snapshot();
  stats: StatsSnapshot = new PlayerStats().snapshot();
  /** How far it came in its last tick (up and down only off the ground): what it throws goes on with that. */
  moved = { x: 0, y: 0, z: 0 };
  /** Until which tick each item cools down. */
  private cooldowns = new Map<string, number>();
  private teleportId = 0;
  ticks = 0;
  /** Standing still for the count before a round. */
  held = false;
  dead = false;
  /** The rival's health as the match's bars show it to both sides (health and absorption). */
  rivalHealth: number | null = null;
  /** The same of anybody, by player id. */
  bars: ((playerId: string) => number) | null = null;
  /** Who is on its side, by player id, and the bots among them: they call out whom they are fighting. */
  mates: ReadonlySet<string> = new Set();
  partners: readonly BotClient[] = [];
  /** Bodies do not push one another here (races). */
  passes = false;
  /** Whom it is fighting (entity id), as it calls out to its side. */
  fighting: number | null = null;

  /** `rival`: in the clothes of the other side. */
  constructor(readonly server: GameServer, id: string, name: string, private brain: Player, at: { x: number; y: number; z: number; yaw?: number }, rival = true) {
    this.physics = createPhysicsState(at.x, at.y, at.z);
    this.yaw = at.yaw ?? 0;
    this.player = createServerPlayer({ id, name, x: at.x, y: at.y, z: at.z, yaw: at.yaw, gameMode: 'survival', send: (m) => this.receive(m) });
    if (rival) this.player.skin = 'rival';
    this.interaction = new InteractionController({
      world: server.world,
      send: (m) => server.handle(id, m),
      mode: () => 'survival',
      onGround: () => this.physics.onGround,
      eyesInWater: () => this.physics.inWater,
      inventory: () => this.inventory,
      stats: () => this.stats,
      swing: () => undefined,
      coolingDown: (item) => this.coolingDown(item) > 0,
      sneaking: () => this.physics.crouching,
      haste: () => this.level('haste'),
      fatigue: () => this.level('mining_fatigue'),
      pickEntity: (ex, ey, ez, dx, dy, dz, reach) => this.pick(ex, ey, ez, dx, dy, dz, reach),
      attacked: (_id, strength) => {
        // vanilla Player.attack: a sprinting full-strength hit slows the attacker to 60%.
        const p = this.physics;
        if ((p.sprinting && strength > 0.9) || enchantLevel(this.inventory.slots[this.inventory.selected], 'knockback')) { p.vx *= 0.6; p.vz *= 0.6; }
      },
    });
    server.addPlayer(this.player);
  }

  get eyeY(): number { return this.physics.y + eyeHeight(this.physics.crouching); }

  /** The level of one of its own status effects, 0 without it. */
  level(id: EffectId): number { const e = this.stats.active?.find((x) => x.id === id); return e ? e.amplifier + 1 : 0; }

  /** Its inventory screen, as a person would use it: open, one click at a time, closed. */
  openBag(): void { this.server.handle(this.player.id, { t: 'openInventory' }); }
  clickBag(slot: number): void { this.server.handle(this.player.id, { t: 'inventoryClick', slot, button: 0, shift: false }); }
  closeBag(): void { this.server.handle(this.player.id, { t: 'closeInventory' }); }

  /** The other side, as far as this client knows of it. */
  foes(): Rival[] { if (this.foesAt !== this.ticks || this.foesOf !== this.rivals.size) { this.foesAt = this.ticks; this.foesOf = this.rivals.size; this.foes_ = [...this.rivals.values()].filter((r) => !this.mates.has(r.playerId)); } return this.foes_; }
  private foes_: Rival[] = []; private foesAt = -1; private foesOf = -1;
  isFoe(id: number): boolean { const r = this.rivals.get(id); return !!r && !this.mates.has(r.playerId); }
  /** Is one of its own side within `r` of a place? */
  mateNear(x: number, z: number, r: number): boolean {
    if (!this.mates.size) return false;
    for (const m of this.rivals.values()) if (this.mates.has(m.playerId) && !(m.flags & PLAYER_DEAD) && Math.hypot(m.x - x, m.z - z) < r) return true;
    return false;
  }

  /** Ticks until an item can be used again. */
  coolingDown(item: string): number { return Math.max(0, (this.cooldowns.get(item) ?? 0) - this.ticks); }

  private pick(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number): { id: number; distance: number } | null {
    let best: { id: number; distance: number } | null = null;
    const h = PLAYER_WIDTH / 2;
    for (const r of this.rivals.values()) {
      if (r.flags & PLAYER_DEAD) continue;
      const hit = rayBox(ox, oy, oz, dx, dy, dz, r.x - h, r.y, r.z - h, r.x + h, r.y + poseHeight((r.flags & PLAYER_SNEAKING) !== 0), r.z + h);
      if (hit && hit.t <= reach && (!best || hit.t < best.distance)) best = { id: r.id, distance: hit.t };
    }
    return best;
  }

  private receive(msg: ServerMessage): void {
    switch (msg.t) {
      case 'inventory': this.inventory = msg.inventory; break;
      case 'stats': this.stats = msg.stats; break;
      case 'teleport': {
        Object.assign(this.physics, { x: msg.x, y: msg.y, z: msg.z, onGround: false }, msg.keeps ? {} : { vx: 0, vy: 0, vz: 0 });
        this.moved = { x: 0, y: 0, z: 0 };
        if (msg.yaw !== undefined) this.yaw = msg.yaw;
        this.teleportId = msg.tp;
        break;
      }
      case 'knockback': { const k = msg.add ? 1 : 0, b = this.physics; b.vx = b.vx * k + msg.vx; b.vy = b.vy * k + msg.vy; b.vz = b.vz * k + msg.vz; break; }
      case 'useFinished': this.interaction.useFinished(); break;
      case 'cooldown': if (msg.ticks > 0) this.cooldowns.set(msg.item, this.ticks + msg.ticks); else this.cooldowns.delete(msg.item); break;
      case 'hurt': this.brain.hurt?.(msg.amount); break;
      case 'death': this.dead = true; this.fighting = null; this.interaction.reset(); this.input.releaseAll(); break;
      case 'renewed': this.dead = false; this.missiles.clear(); this.interaction.reset(); this.input.releaseAll(); this.pitch = 0; this.brain.renewed?.(); break;
      case 'hold': this.held = msg.on; if (msg.on) { this.interaction.reset(); this.input.releaseAll(); } break;
      case 'playerAdd': { const { id, playerId, name, x, y, z, yaw, pitch, flags, look } = msg.player; this.rivals.set(id, { id, playerId, name, x, y, z, yaw, pitch, flags, look }); break; }
      case 'playerRemove': this.rivals.delete(msg.id); break;
      case 'playerMoves':
        for (let i = 0; i + 5 < msg.data.length; i += 6) {
          const r = this.rivals.get(msg.data[i]);
          if (r) [r.x, r.y, r.z, r.yaw, r.pitch] = msg.data.slice(i + 1, i + 6);
        }
        break;
      case 'playerData': { const r = this.rivals.get(msg.id); if (r) { r.flags = msg.flags; if (msg.look) r.look = msg.look; } break; }
      case 'entityAdd': { const e = msg.entity; if ((e.kind === 'arrow' || e.kind === 'thrown') && !e.inGround) this.missiles.set(e.id, { x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz, since: this.ticks }); break; }
      case 'entityMoves':
        for (let i = 0; i + 3 < msg.data.length; i += 4) {
          const m = this.missiles.get(msg.data[i]);
          if (!m) continue;
          const [x, y, z] = msg.data.slice(i + 1, i + 4);
          Object.assign(m, { vx: x - m.x, vy: y - m.y, vz: z - m.z, x, y, z });
        }
        break;
      case 'entityRemove': for (const id of msg.ids) this.missiles.delete(id); break;
      case 'playerEvent': this.brain.noticed?.(msg.id, msg.event); break;
    }
  }

  /** Take a hotbar slot in hand. */
  selectSlot(slot: number): void {
    if (slot === this.inventory.selected || slot < 0 || slot > 8) return;
    this.inventory = { ...this.inventory, selected: slot };
    this.server.handle(this.player.id, { t: 'selectSlot', slot });
  }

  private aimCrosshair(): void {
    const c = Math.cos(this.pitch), p = this.physics;
    this.interaction.updateTarget(p.x, this.eyeY, p.z, -Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c);
  }

  /** One tick, in the order the game's own client does things (Game.tick). */
  tick(): void {
    this.ticks++;
    if (this.dead || !this.server.world.isLoadedAt(this.physics.x, this.physics.z)) return;
    const { input, physics: p, interaction } = this;
    if (!this.held) {
      this.brain.play(this);
      this.aimCrosshair();
      interaction.frame(input);
      this.aimCrosshair();
    }
    // (A lowered spear slows nobody.)
    const using = interaction.eating !== null && interaction.useKind !== 'spear', slow = using ? 0.2 : 1;
    this.pushed(p);
    if (this.server.world.gliders.size) this.server.world.gliders.near(p.x, p.z)?.shove(p, poseHeight(p.crouching), (b, dx, dy, dz) => slide(this.server.world, b, PLAYER_WIDTH / 2, poseHeight(p.crouching), dx, dy, dz));
    const { x, y, z } = p;
    tickPhysics(p, {
      forward: input.forward * slow, strafe: input.strafe * slow, jump: input.jump, descend: false, sneak: input.sneak,
      sprint: input.sprint && this.stats.food > 6 && !using, sprintOn: this.stats.food > 6 && input.sprint, yaw: this.yaw, speed: this.stats.speed ?? 1, leap: this.level('jump_boost'), slowFalling: this.level('slow_falling') > 0, strider: enchantLevel(this.inventory.armor?.[3], 'depth_strider'), soul: enchantLevel(this.inventory.armor?.[3], 'soul_speed'),
    }, this.server.world);
    this.moved = { x: p.x - x, y: p.onGround ? 0 : p.y - y, z: p.z - z };
    this.server.handle(this.player.id, {
      t: 'move', x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: this.pitch, onGround: p.onGround, flying: false,
      sprinting: p.sprinting, sneaking: p.crouching, jumped: p.jumped, tp: this.teleportId,
    });
    if (!this.held) interaction.tick(input);
  }

  /** Bodies push one another apart, as in Game.pushFromMobs. */
  private pushed(p: PhysicsState): void {
    if (this.passes) return;
    const ht = poseHeight(p.crouching);
    for (const b of this.rivals.values()) {
      if (b.flags & PLAYER_DEAD || Math.abs(p.x - b.x) >= PLAYER_WIDTH || Math.abs(p.z - b.z) >= PLAYER_WIDTH || b.y >= p.y + ht || b.y + 1.8 <= p.y) continue;
      let dx = b.x - p.x, dz = b.z - p.z, d = Math.max(Math.abs(dx), Math.abs(dz));
      if (d < 0.01) continue;
      d = Math.sqrt(d);
      const e = Math.min(1, 1 / d) * 0.05;
      dx = dx / d * e; dz = dz / d * e;
      p.vx -= dx; p.vz -= dz;
    }
  }

  leave(): void { this.server.removePlayer(this.player.id); }
}
