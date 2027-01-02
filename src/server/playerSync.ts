import { isEnchanted, loadTicks } from '../inventory/enchantments';
import { CROSSBOW_LOAD_TICKS, getItem, type EffectId } from '../inventory/items';
import {
  PLAYER_DEAD, PLAYER_GLIDING, PLAYER_ON_FIRE, PLAYER_ON_GROUND, PLAYER_PRONE, PLAYER_SLEEPING, PLAYER_SNEAKING, PLAYER_SPINNING, PLAYER_SPRINTING, PLAYER_USING, PLAYER_USING_OFF,
  type PlayerEvent, type PlayerLook, type PlayerState,
} from '../game/protocol';
import { effectColour, type EffectInstance } from '../mobs/effects';
import type { Hand, ItemStack } from '../inventory/Inventory';
import type { GameServer, ServerPlayer } from './GameServer';

const FLAGS = PLAYER_SNEAKING | PLAYER_SPRINTING | PLAYER_ON_FIRE | PLAYER_ON_GROUND | PLAYER_USING | PLAYER_USING_OFF | PLAYER_DEAD | PLAYER_GLIDING | PLAYER_PRONE | PLAYER_SLEEPING | PLAYER_SPINNING;

/** How far off other players are told of, in blocks: as far as anyone sees online (vanilla: 32 chunks, or the view distance). */
const PLAYER_RANGE = 176;

function flagsOf(p: ServerPlayer): number {
  return FLAGS & ((p.sneaking ? PLAYER_SNEAKING : 0) | (p.sprinting ? PLAYER_SPRINTING : 0) | (p.stats.fire > 0 ? PLAYER_ON_FIRE : 0)
    | (p.onGround ? PLAYER_ON_GROUND : 0) | (p.using ? PLAYER_USING : 0) | (p.using?.hand === 'off' ? PLAYER_USING_OFF : 0) | (p.stats.dead ? PLAYER_DEAD : 0) | (p.gliding ? PLAYER_GLIDING : 0) | (p.prone ? PLAYER_PRONE : 0) | (p.sleeping ? PLAYER_SLEEPING : 0) | (p.spin?.seen ? PLAYER_SPINNING : 0));
}

function lookOf(p: ServerPlayer): PlayerLook {
  const look = lookFrom(p.inventory.selectedStack(), p.inventory.offhand, p.inventory.armor, p.stats.effects, p.bobber && !p.bobber.removed ? p.bobber.hand : null, p.lefty, p.bare);
  if (p.sleeping) look.bed = p.bedYaw ?? 0;
  return look;
}
/** What can be seen of somebody with these things in hand and on, and these effects. */
export function lookFrom(hand: ItemStack | null, offhand: ItemStack | null, armor: readonly (ItemStack | null)[], effects: ReadonlyMap<EffectId, EffectInstance>, cast: Hand | null, lefty = false, bare = 0): PlayerLook {
  const inv = { selectedStack: () => hand, offhand, armor };
  const look: PlayerLook = {
    main: inv.selectedStack()?.item ?? '', off: inv.offhand?.item ?? '',
    armor: [0, 1, 2, 3].map((i) => inv.armor[i]?.item ?? '') as PlayerLook['armor'],
  };
  if (lefty) look.lefty = true;
  if (bare) look.bare = bare;
  const c = effects.size ? effectColour(effects) : null;
  if (c !== null) look.effectColour = c;
  if (effects.has('invisibility')) look.invisible = true;
  if (effects.has('glowing')) look.glowing = true;
  if (inv.armor.some((s) => s?.trim)) look.trims = [0, 1, 2, 3].map((i) => { const t = inv.armor[i]?.trim; return t ? `${t.pattern}:${t.material}` : ''; });
  if (inv.armor.some((s) => s?.dye !== undefined)) look.dyes = [0, 1, 2, 3].map((i) => inv.armor[i]?.dye ?? -1);
  const main = !!inv.selectedStack()?.loaded, off = !!inv.offhand?.loaded;
  for (const s of [inv.selectedStack(), inv.offhand]) if (s && getItem(s.item)?.loads && loadTicks(s) !== CROSSBOW_LOAD_TICKS) look.load = loadTicks(s);
  const shines = [inv.selectedStack(), inv.offhand, ...inv.armor].reduce((n, s, i) => (s && (isEnchanted(s) || getItem(s.item)?.glint) ? n | (1 << i) : n), 0);
  if (shines) look.glint = shines;
  if (cast) look.cast = cast;
  if ([inv.selectedStack(), inv.offhand].some((s) => /rocket/i.test(s?.loaded ?? ''))) look.rocket = true;
  if (main || off) look.loaded = main && off ? 'both' : main ? 'main' : 'off';
  return look;
}

/** Where a player was in one of their own ticks, and the server's tick when it heard of it. */
export interface Step { k: number; tick: number; x: number; y: number; z: number; yaw: number; pitch: number }
const STEPS = 40;
/** Nobody sees others as they were longer ago than this (ticks), whatever they say. */
/** By what number somebody sees themself. */
const MIRROR = -999;
const LONG_AGO = 24;

/**
 * Tells every player what the others look like and do. With one player
 * there is nobody to tell, and it costs nothing.
 */
export class PlayerSync {
  private swung = new Map<string, number>();
  constructor(private server: GameServer) {}

  /** The player an attack names. */
  byEntity(id: number): ServerPlayer | undefined {
    for (const p of this.server.players.values()) if (p.entityId === id) return p;
    return undefined;
  }

  /**
   * A move of a player's own, online: passed on at once, and with the number
   * of their own tick, so that it is shown as evenly as it was made, however
   * the server's ticks fall.
   */
  moved(p: ServerPlayer): void {
    if (p.k === undefined || this.server.players.size < 2 || !this.step(p)) return;
    for (const v of this.server.players.values()) if (v !== p && v.others.has(p.entityId)) this.show(v, p);
  }
  /** They are somewhere else than was last passed on. */
  private step(p: ServerPlayer): boolean {
    const all = p.steps ??= [], l = all.at(-1), s = { k: p.k!, tick: this.server.tickCount, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch };
    if (l && l.x === s.x && l.y === s.y && l.z === s.z && l.yaw === s.yaw && l.pitch === s.pitch) return false;
    if (l?.k === s.k) all.pop();
    all.push(s);
    if (all.length > STEPS) all.shift();
    return true;
  }
  private show(v: ServerPlayer, p: ServerPlayer): void { v.send({ t: 'playerStep', k: p.k!, data: [p.entityId, p.x, p.y, p.z, p.yaw, p.pitch] }); }

  /** Where `p` is on the screen of someone who aims at them. */
  seenBy(v: ServerPlayer, p: ServerPlayer): { x: number; y: number; z: number } | null {
    if (v.who?.[0] !== p.entityId) return null;
    const s = p.steps?.filter((q) => q.k <= v.who![1]).at(-1);
    return s && this.server.tickCount - s.tick <= LONG_AGO ? { x: s.x, y: s.y, z: s.z } : null;
  }

  /** Somebody sees themself standing there, as the others do (looked at from outside, at the end of a minigame). */
  mirror(p: ServerPlayer, x: number, y: number, z: number, yaw: number): void {
    p.send({ t: 'playerAdd', player: { id: MIRROR, playerId: p.id, name: p.name, x, y, z, yaw, pitch: 0, flags: 0, look: lookOf(p), ...(p.skin ? { skin: p.skin } : {}), ...(p.outfit ? { outfit: p.outfit } : {}) } });
  }
  unmirror(p: ServerPlayer): void { p.send({ t: 'playerRemove', id: MIRROR }); }

  tick(): void {
    const ps = this.server.players;
    if (ps.size < 2) return;
    const looks = new Map([...ps.values()].map((p) => { const look = lookOf(p); return [p, { flags: flagsOf(p), look, key: JSON.stringify(look) }] as const; }));
    // Whoever was moved by something else than themselves: carried, or put somewhere.
    const moved = new Set([...ps.values()].filter((p) => p.k !== undefined && this.step(p)));
    for (const viewer of ps.values()) {
      const moves: number[] = [];
      for (const o of ps.values()) {
        if (o === viewer) continue;
        const known = viewer.others.get(o.entityId);
        // Only spectators see spectators.
        // And nobody sees those far off.
        const far = PLAYER_RANGE * (known ? 1.1 : 1);
        if ((o.gameMode === 'spectator' && (viewer.gameMode !== 'spectator' || this.server.rules?.hidesWatchers)) || (o.x - viewer.x) ** 2 + (o.z - viewer.z) ** 2 > far * far) {
          if (known) { viewer.others.delete(o.entityId); viewer.send({ t: 'playerRemove', id: o.entityId }); }
          continue;
        }
        const { flags, look, key } = looks.get(o)!;
        if (!known) {
          viewer.others.set(o.entityId, { flags, look: key });
          const player: PlayerState = { id: o.entityId, playerId: o.id, name: o.name, x: o.x, y: o.y, z: o.z, yaw: o.yaw, pitch: o.pitch, flags, look, ...(o.k === undefined ? {} : { k: o.k }), ...(o.skin ? { skin: o.skin } : {}), ...(o.outfit ? { outfit: o.outfit } : {}) };
          viewer.send({ t: 'playerAdd', player });
          continue;
        }
        if (known.flags !== flags || known.look !== key) {
          viewer.send({ t: 'playerData', id: o.entityId, flags, ...(known.look !== key ? { look } : {}) });
          known.flags = flags;
          known.look = key;
        }
        if (o.k !== undefined) { if (moved.has(o)) this.show(viewer, o); continue; }
        moves.push(o.entityId, o.x, o.y, o.z, o.yaw, o.pitch);
      }
      if (moves.length) viewer.send({ t: 'playerMoves', data: moves });
    }
  }

  /** Tell the others about something a player did or that happened to them. */
  event(p: ServerPlayer, event: PlayerEvent): void {
    if (this.server.players.size < 2 || p.gameMode === 'spectator') return;
    if (event === 'swing') {
      if (this.swung.get(p.id) === this.server.tickCount) return;
      this.swung.set(p.id, this.server.tickCount);
    }
    for (const o of this.server.players.values()) if (o !== p && o.others.has(p.entityId)) o.send({ t: 'playerEvent', id: p.entityId, event });
  }

  left(p: ServerPlayer): void {
    this.swung.delete(p.id);
    p.others.clear();
    for (const o of this.server.players.values()) if (o.others.delete(p.entityId)) o.send({ t: 'playerRemove', id: p.entityId });
  }
}
