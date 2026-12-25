import { inflateSync } from 'fflate';
import type { ClientMessage, GameMode, MobExtra, PlayerState, ServerMessage, StatsSnapshot } from '../../src/game/protocol';
import { MOB_BABY, type MobType } from '../../src/mobs/defs';
import { Inventory, type InventorySnapshot } from '../../src/inventory/Inventory';
import { Connection } from '../../src/net/connection';
import { unpackChunk } from '../../src/net/chunkPacket';
import { RemoteLink } from '../../src/net/RemoteLink';
import type { JoinInfo, Notice, OwnProfile } from '../../src/net/wire';
import { createPhysicsState, tickPhysics, type MoveInput } from '../../src/player/physics';
import { computeChunkLight } from '../../src/world/light';
import { World } from '../../src/world/World';
import { dimensionType } from '../../src/world/dimensions';
import type { WorkerPool } from '../../src/world/WorkerPool';

/** Unpacks in place what the browser unpacks in a worker. */
const pool = { unpack: async (b: Uint8Array, hasSky: boolean) => { const c = unpackChunk(inflateSync(b)); return { cx: c.cx, cz: c.cz, sections: c.sections, biomes: c.biomes, light: computeChunkLight(c.sections, hasSky) }; } } as unknown as WorkerPool;

export const wait = (ms: number) => new Promise<void>((go) => setTimeout(go, ms));
export async function until<T>(what: () => T | undefined | null | false, ms = 5000, why = 'it to happen'): Promise<T> {
  for (const end = Date.now() + ms; ;) {
    const v = what();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Waited ${ms} ms in vain for ${why}`);
    await wait(10);
  }
}

/**
 * A player without a screen, over a real WebSocket: the browser's own
 * connection, world copy, prediction and movement code.
 */
export class NetPlayer {
  me!: OwnProfile;
  token = '';
  recovery = '';
  notices: Notice[] = [];
  got: ServerMessage[] = [];
  link: RemoteLink | null = null;
  info!: JoinInfo;
  world = new World();
  p = createPhysicsState(0, 0, 0);
  yaw = 0; pitch = 0; tp = 0;
  mode: GameMode = 'survival';
  inventory: InventorySnapshot = new Inventory().snapshot();
  stats: StatsSnapshot | null = null;
  others = new Map<number, PlayerState>();
  mobs = new Map<number, { x: number; y: number; z: number; yaw: number; type: MobType; baby: boolean; extra: MobExtra | null }>();
  /** What they sit on. */
  riding: number | null = null;
  items = new Map<number, { x: number; y: number; z: number; item: string }>();
  input: Partial<MoveInput> = {};
  closed: { code: number; reason: string } | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;

  constructor(public conn: Connection) { this.listen(conn); }
  private listen(conn: Connection): void {
    conn.onNotice = (n) => { this.notices.push(n); };
    conn.onClose = (code, reason) => { this.closed = { code, reason }; this.stop(); };
  }

  static async signUp(url: string, username: string, password = `${username}-secret-1`): Promise<NetPlayer> {
    const n = new NetPlayer(await Connection.to(url)), r = await n.conn.ask<{ token: string; me: OwnProfile; recovery: string }>('signup', { username, password });
    n.me = r.me; n.token = r.token; n.recovery = r.recovery;
    return n;
  }
  /** The same account on a new connection. */
  async again(url: string): Promise<NetPlayer> {
    const n = new NetPlayer(await Connection.to(url)), r = await n.conn.ask<{ token: string; me: OwnProfile }>('resume', { token: this.token });
    n.me = r.me; n.token = r.token;
    return n;
  }

  ask<T = any>(op: string, d: unknown = {}): Promise<T> { return this.conn.ask<T>(op, d); }

  async join(id: string, more: Record<string, unknown> = {}): Promise<JoinInfo> {
    this.stop();
    this.away = false;
    this.others.clear(); this.mobs.clear(); this.items.clear(); this.got = [];
    const link = new RemoteLink(this.conn);
    try { this.info = link.info = await this.ask<JoinInfo>('join', { id, view: 4, ...more }); } catch (e) { link.close(); throw e; }
    this.link = link;
    this.world = new World(dimensionType(this.info.dimension));
    const me = this;
    Object.assign(this.p, { x: this.info.x, y: this.info.y, z: this.info.z, vx: 0, vy: 0, vz: 0, flying: false, noClip: false });
    this.mode = this.info.mode;
    link.start({
      get world() { return me.world; },
      pool, receive: (m) => this.receive(m), inventory: () => this.inventory, mode: () => this.mode,
      player: () => ({ x: this.p.x, y: this.p.y, z: this.p.z, yaw: this.yaw, pitch: this.pitch, sneaking: this.p.crouching }),
      others: () => [...this.others.values()].map((o) => ({ x: o.x, y: o.y, z: o.z, halfWidth: 0.3, height: 1.8 })),
      mob: (id) => this.mobs.get(id) ?? null,
    });
    await until(() => this.world.isLoadedAt(this.p.x, this.p.z), 15_000, 'the ground under the player');
    this.clock = setInterval(() => this.tick(), 50);
    return this.info;
  }

  /** On the way to another dimension. */
  away = false;
  tick(): void {
    this.link?.tick();
    if (!this.away && this.riding === null && !this.stats?.dead && this.world.isLoadedAt(this.p.x, this.p.z)) {
      tickPhysics(this.p, { forward: 0, strafe: 0, jump: false, descend: false, sneak: false, sprint: false, yaw: this.yaw, speed: this.stats?.speed ?? 1, ...this.input } as MoveInput, this.world);
      this.do({ t: 'move', x: this.p.x, y: this.p.y, z: this.p.z, yaw: this.yaw, pitch: this.pitch, onGround: this.p.onGround, flying: this.p.flying, sprinting: this.p.sprinting, sneaking: this.p.crouching, jumped: this.p.jumped, tp: this.tp });
    }
    this.link?.flush();
  }
  /** As the game does: shown at once, sent with the next flush. */
  do(m: ClientMessage): void { this.link!.send(m); }
  now(m: ClientMessage): void { this.link!.send(m); this.link!.flush(); }

  private receive(m: ServerMessage): void {
    this.got.push(m);
    if (this.got.length > 5000) this.got.splice(0, 2500);
    switch (m.t) {
      case 'inventory': this.inventory = m.inventory; break;
      case 'stats': this.stats = m.stats; break;
      case 'gameMode': this.mode = m.mode; this.p.noClip = m.mode === 'spectator'; if (m.mode === 'spectator') this.p.flying = true; break;
      case 'teleport': Object.assign(this.p, { x: m.x, y: m.y, z: m.z, onGround: false }, m.keeps ? {} : { vx: 0, vy: 0, vz: 0 }); this.away = false; if (m.yaw !== undefined) this.yaw = m.yaw; this.tp = m.tp; break;
      case 'dimension':
        this.away = true;
        this.world = new World(dimensionType(m.id));
        this.others.clear(); this.mobs.clear(); this.items.clear();
        Object.assign(this.p, { x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0 });
        break;
      case 'knockback': this.p.vx = m.vx; this.p.vy = m.vy; this.p.vz = m.vz; break;
      case 'playerAdd': this.others.set(m.player.id, { ...m.player }); break;
      case 'playerRemove': this.others.delete(m.id); break;
      case 'playerMoves': for (let i = 0; i < m.data.length; i += 6) { const o = this.others.get(m.data[i]); if (o) [o.x, o.y, o.z, o.yaw, o.pitch] = m.data.slice(i + 1, i + 6); } break;
      case 'mobAdd': this.mobs.set(m.mob.id, { x: m.mob.x, y: m.mob.y, z: m.mob.z, yaw: m.mob.yaw, type: m.mob.mob, baby: (m.mob.flags & MOB_BABY) !== 0, extra: m.mob.extra ?? null }); break;
      case 'mobData': { const o = this.mobs.get(m.id); if (o && m.extra !== undefined) o.extra = m.extra; break; }
      case 'mount': this.riding = m.id; if (m.yaw !== undefined) this.yaw = m.yaw; break;
      case 'mobMoves': for (let i = 0; i < m.data.length; i += 7) { const o = this.mobs.get(m.data[i]); if (o) [o.x, o.y, o.z, o.yaw] = m.data.slice(i + 1, i + 5); } break;
      case 'entityAdd': if (m.entity.kind === 'item') this.items.set(m.entity.id, { x: m.entity.x, y: m.entity.y, z: m.entity.z, item: m.entity.stack.item }); break;
      case 'entityMoves': for (let i = 0; i < m.data.length; i += 4) { const o = this.items.get(m.data[i]); if (o) [o.x, o.y, o.z] = m.data.slice(i + 1, i + 4); } break;
      case 'entityRemove': for (const id of m.ids) { this.items.delete(id); this.mobs.delete(id); } break;
    }
  }

  /** The other player as this one sees them. */
  sees(o: NetPlayer): PlayerState | undefined { return [...this.others.values()].find((p) => p.playerId === o.info.playerId); }
  of<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }>[] { return this.got.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t); }
  count(item: string): number { return [...this.inventory.slots, this.inventory.offhand, this.inventory.cursor].reduce((n, s) => n + (s?.item === item ? s.count : 0), 0); }
  notice<T extends Notice['n']>(n: T): Extract<Notice, { n: T }>[] { return this.notices.filter((x): x is Extract<Notice, { n: T }> => x.n === n); }

  stop(): void { if (this.clock) clearInterval(this.clock); this.clock = null; }
  async leave(): Promise<void> { this.stop(); await this.ask('leave'); this.link?.close(); this.link = null; }
  /** Gone without a goodbye. */
  cut(): void { this.stop(); (this.conn as unknown as { ws: WebSocket }).ws.close(); }
  close(): void { this.stop(); this.link?.close(); this.conn.close(); }
}
