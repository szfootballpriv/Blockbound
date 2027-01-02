import {
  PLAYER_DEAD, PLAYER_GLIDING, PLAYER_ON_GROUND, PLAYER_PRONE, PLAYER_SLEEPING, PLAYER_SNEAKING,
  type MobEvent, type MobExtra, type PlayerLook,
} from '../../game/protocol';
import { ARMOR_EQUIP_SLOTS, MOBS, MOB_INVISIBLE } from '../../mobs/defs';
import { NPC, faceFor } from '../../mobs/mannequin';
import { DEFAULT_OUTFIT } from '../../net/wire';
import type { Dummies, DummyBody } from '../mobs/MobRenderer';
import type { ChunkUniforms } from '../materials';
import type { LightProbe } from '../ItemEntities';
import { PlayerRenderer } from './PlayerRenderer';

const ME = 'mob:';
/** So near one reads what is written under a name (vanilla AvatarRenderer.extractRenderState). */
const WORDS_SEEN = 10;
const POSES: Partial<Record<string, number>> = { crouching: PLAYER_SNEAKING, swimming: PLAYER_PRONE, fall_flying: PLAYER_GLIDING, sleeping: PLAYER_SLEEPING };

function lookOf(extra: MobExtra | null, flags: number): PlayerLook {
  const e = extra?.equip, man = extra?.man, of = <T>(from: Partial<Record<string, T>> | undefined, none: T): T[] | undefined => (from ? ARMOR_EQUIP_SLOTS.map((s) => from[s] ?? none) : undefined);
  const trims = of(extra?.trims, ''), dyes = of(extra?.dyes, -1);
  return {
    main: e?.mainhand ?? '', off: extra?.offhand ?? '', armor: ARMOR_EQUIP_SLOTS.map((s) => e?.[s] ?? '') as PlayerLook['armor'],
    ...(extra?.lefty ? { lefty: true } : {}), ...(man?.bare ? { bare: man.bare & 63 } : {}), ...(trims ? { trims } : {}), ...(dyes ? { dyes } : {}), ...(extra?.glint ? { glint: extra.glint } : {}),
    ...(extra?.glowing ? { glowing: true } : {}), ...(extra?.effectColour !== undefined ? { effectColour: extra.effectColour } : {}), ...(flags & MOB_INVISIBLE ? { invisible: true } : {}),
  };
}

/** Draws mannequins: they are mobs in all they do, but have the bodies of players. */
export class Mannequins implements Dummies {
  readonly people: PlayerRenderer;
  /** What each was last dressed as. */
  private worn = new Map<number, { body: string; look: string; flags: number; says: string | null }>();

  constructor(uniforms: ChunkUniforms, light: LightProbe) {
    this.people = new PlayerRenderer(uniforms, light);
    this.people.below = (playerId, far) => (far < WORDS_SEEN ? this.worn.get(Number(playerId.slice(ME.length)))?.says ?? null : null);
  }

  get group() { return this.people.group; }

  /** As it is now: once a tick, and when it comes. */
  put(r: DummyBody): void {
    const man = r.extra?.man ?? {}, name = r.extra?.name ?? MOBS.mannequin.displayName, outfit = man.outfit ?? (man.of ? faceFor(man.of) : DEFAULT_OUTFIT);
    const body = `${name}|${JSON.stringify(outfit)}`, l = lookOf(r.extra, r.flags), look = JSON.stringify(l), says = man.says === undefined ? NPC : man.says;
    const flags = (POSES[man.pose ?? ''] ?? 0) | PLAYER_ON_GROUND | (r.dying ? PLAYER_DEAD : 0), at = this.worn.get(r.id);
    if (at?.body !== body) this.people.add({ id: r.id, playerId: `${ME}${r.id}`, name, x: r.x, y: r.y, z: r.z, yaw: r.head, pitch: -r.pitch, flags, look: l, outfit });
    else {
      this.people.moves([r.id, r.x, r.y, r.z, r.head, -r.pitch]);
      if (at.look !== look || at.flags !== flags) this.people.setData(r.id, flags, at.look === look ? undefined : l);
    }
    this.worn.set(r.id, { body, look, flags, says });
  }
  remove(id: number): void { this.worn.delete(id); this.people.remove(id); }
  event(id: number, ev: MobEvent): void {
    if (ev === 'hurt' || ev === 'death') this.people.event(id, ev);
    else if (ev === 'attack') this.people.event(id, 'swing');
  }
  tick(): void { this.people.tick(); }
  update(a: number, camX: number, camY: number, camZ: number, unseen: number | null): void { this.people.unseen = unseen; this.people.update(a, camX, camY, camZ, []); }
}
