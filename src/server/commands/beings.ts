import type { Rich } from '../../commands/rich';
import { getItem } from '../../inventory/items';
import { poseHeight, eyeHeight, PLAYER_WIDTH } from '../../player/physics';
import type { GameServer, ServerPlayer } from '../GameServer';
import type { Arrow } from '../arrows';
import type { Cloud } from '../clouds';
import type { FallingBlock, ItemEntity } from '../entities';
import type { Bobber } from '../fishing';
import type { Mob } from '../mobs/Mob';
import type { Thrown } from '../thrown';
import type { XpOrb } from '../xpOrbs';

export type Thing = ItemEntity | FallingBlock | Arrow | Thrown | XpOrb | Cloud | Bobber;
export type Body = ServerPlayer | Mob | Thing;

const isPlayer = (b: Body): b is ServerPlayer => 'gameMode' in b;
const isMob = (b: Body): b is Mob => 'kind' in b && b.kind === 'mob';
const BALLS: Record<string, string> = { big: 'fireball', small: 'small_fireball', skull: 'wither_skull', blue: 'wither_skull' };
/** Tags of whatever is not kept for long. */
const TAGS = new WeakMap<Body, Set<string>>();

/** Whoever or whatever a command can be about, in one dimension of the world. */
export class Being {
  constructor(readonly server: GameServer, readonly body: Body) {}
  get player(): ServerPlayer | null { return isPlayer(this.body) ? this.body : null; }
  get mob(): Mob | null { return isMob(this.body) ? this.body : null; }
  get thing(): Thing | null { return isPlayer(this.body) || isMob(this.body) ? null : this.body; }
  same(o: Being | null): boolean { return !!o && o.body === this.body; }

  get x(): number { return this.body.x; }
  get y(): number { return this.body.y; }
  get z(): number { return this.body.z; }
  /** Where it looks, in radians, as the game has it: 0 is north, up is above 0. */
  get yaw(): number { const m = this.mob; return m ? m.lifeless ? m.yaw : m.headYaw : 'yaw' in this.body ? this.body.yaw : 0; }
  get pitch(): number { return 'pitch' in this.body ? this.body.pitch : 0; }
  get height(): number { const { body } = this; return isPlayer(body) ? poseHeight(body.sneaking, body.prone) : isMob(body) ? body.height : body.kind === 'fallingBlock' ? 0.98 : body.kind === 'arrow' || body.kind === 'cloud' || body.kind === 'xp' ? 0.5 : 0.25; }
  get width(): number { const { body } = this; return isPlayer(body) ? PLAYER_WIDTH : isMob(body) ? body.width : body.kind === 'fallingBlock' ? 0.98 : body.kind === 'cloud' ? body.radius * 2 : body.kind === 'arrow' || body.kind === 'xp' ? 0.5 : 0.25; }
  /** How far its eyes are above its feet. */
  get eyes(): number { const { body } = this; return isPlayer(body) ? eyeHeight(body.sneaking, body.prone) : isMob(body) ? body.eyeY - body.y : this.height * 0.85; }

  /** What Java Edition calls its kind. */
  get type(): string {
    const { body } = this;
    if (isPlayer(body)) return 'player';
    if (isMob(body)) return body.type;
    switch (body.kind) {
      case 'item': return 'item';
      case 'xp': return 'experience_orb';
      case 'cloud': return 'area_effect_cloud';
      case 'bobber': return 'fishing_bobber';
      case 'arrow': return body.trident ? 'trident' : body.spectral ? 'spectral_arrow' : 'arrow';
      case 'fallingBlock': return body.fuse >= 0 ? 'tnt' : 'falling_block';
      case 'thrown': {
        if (body.fireball) return BALLS[body.fireball];
        const i = getItem(body.item);
        return i?.lingers ? 'lingering_potion' : i?.potion ? 'splash_potion' : body.item.slice(body.item.indexOf(':') + 1);
      }
    }
  }
  /** What it is called: by the name it was given, or by its kind. */
  get name(): string {
    const { body } = this;
    if (isPlayer(body)) return body.name;
    if (isMob(body)) return body.displayName;
    if (body.kind === 'item') return body.stack.name ?? getItem(body.stack.item)?.displayName ?? 'Item';
    return title(this.type);
  }
  get rich(): Rich {
    const p = this.player, at = `${title(this.type)}${this.mob ? `\n${this.key}` : ''}`;
    return [{ s: this.name, ...(p ? { fill: `/tell ${p.name} ` } : {}), tip: p ? p.name : at }];
  }
  /** What scores and lists know it by: a player's name, or a mark of its own. */
  get key(): string { const p = this.player; if (p) return p.name; const m = this.mob; return m ? m.mark(() => this.server.rand()) : `#${(this.body as Thing).id}`; }

  get tags(): Set<string> {
    const { body } = this;
    if (isPlayer(body) || isMob(body)) return body.tags;
    let t = TAGS.get(body);
    if (!t) TAGS.set(body, t = new Set());
    return t;
  }

  get gone(): boolean { const { body } = this; return isPlayer(body) ? !(this.server.players.get(body.id) === body) : body.removed; }
  get alive(): boolean { const { body } = this; return isPlayer(body) ? !body.stats.dead : isMob(body) ? body.alive : !body.removed; }

  /** Take it out of the world, or kill it if it lives (vanilla Entity.kill). */
  kill(): void {
    const { body, server } = this;
    if (isPlayer(body)) server.slay(body, '', 'genericKill');
    else if (isMob(body)) server.mobs.kill(body);
    else server.entities.remove(body);
  }

  /** Somewhere else in the same dimension. */
  moveTo(x: number, y: number, z: number, yaw?: number, pitch?: number): void {
    const { body, server } = this;
    if (isPlayer(body)) { server.teleport(body, x, y, z, yaw, pitch); return; }
    if (isMob(body)) {
      body.dismount();
      body.x = x; body.y = y; body.z = z;
      if (yaw !== undefined) { body.yaw = yaw; body.headYaw = yaw; }
      if (pitch !== undefined) body.pitch = pitch;
      body.vx = body.vy = body.vz = 0;
      body.fallDistance = 0;
      body.onGround = false;
      body.stopNavigation();
      return;
    }
    const b = body as { x: number; y: number; z: number };
    b.x = x; b.y = y; b.z = z;
  }
}

/** `polar_bear` as "Polar Bear". */
export const title = (id: string): string => id.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/** Everything there is in one dimension. */
export function* beingsOf(server: GameServer): Generator<Being> {
  for (const p of server.players.values()) yield new Being(server, p);
  for (const m of server.mobs.mobs.values()) yield new Being(server, m);
  for (const e of server.entities.all()) yield new Being(server, e);
}
/** Kinds of things that are not mobs. */
export const THING_TYPES = ['item', 'experience_orb', 'area_effect_cloud', 'fishing_bobber', 'arrow', 'spectral_arrow', 'trident', 'tnt', 'falling_block', 'egg', 'snowball', 'ice_ball', 'ender_pearl', 'fireball', 'small_fireball', 'wither_skull', 'splash_potion', 'lingering_potion', 'experience_bottle'] as const;
/** What can be summoned that is not a mob. */
export const SPAWNED_THINGS = ['item', 'experience_orb', 'tnt', 'falling_block', 'arrow', 'spectral_arrow', 'trident', 'egg', 'snowball', 'ice_ball', 'ender_pearl', 'fireball', 'small_fireball', 'wither_skull', 'splash_potion', 'lingering_potion', 'experience_bottle', 'area_effect_cloud', 'lightning_bolt'] as const;
export type SpawnedThing = (typeof SPAWNED_THINGS)[number];
