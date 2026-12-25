import { SHARED_MAX, WAYPOINTS_MAX, WAYPOINT_COLOURS, WAYPOINT_NAME_MAX, type SavedWaypoints, type SharedWaypoint, type Waypoint } from '../game/waypoints';
import { MIN_Y } from '../world/constants';
import type { ClientMessage } from '../game/protocol';
import type { GameServer, ServerPlayer } from './GameServer';

const LIMIT = 30_000_000;
const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One read from storage, or null if it makes no sense. */
function clean(v: unknown): Waypoint | null {
  if (!plain(v) || !Number.isInteger(v.id) || typeof v.name !== 'string' || typeof v.dimension !== 'string' || ![v.x, v.y, v.z].every((n) => typeof n === 'number' && Math.abs(n) <= LIMIT)) return null;
  const c = v.colour as number;
  return {
    id: v.id as number, name: nameOf(v.name), x: v.x as number, y: v.y as number, z: v.z as number, dimension: v.dimension, colour: Number.isInteger(c) && WAYPOINT_COLOURS[c] ? c : 0,
    ...(v.hidden ? { hidden: true } : {}), ...(v.death ? { death: true } : {}),
  };
}
/** Printable, without the sign that begins a colour, and not too long. */
const nameOf = (s: string): string => s.replace(/[\u0000-\u001f\u007f\u00a7\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, WAYPOINT_NAME_MAX) || 'Waypoint';

/**
 * Everybody's waypoints in a world, in all its dimensions: each player's own,
 * which nobody else is told of, and those shared with all. The server keeps
 * them, so that they are there again wherever one plays from.
 */
export class Waypoints {
  /** None in a world that is only for a fight. */
  on = true;
  private own = new Map<string, { list: Waypoint[]; off: Set<number> }>();
  private shared: SharedWaypoint[] = [];

  constructor(private server: GameServer) {}

  // --- Storage ---

  load(shared: unknown): void {
    if (Array.isArray(shared)) for (const s of shared.slice(0, SHARED_MAX)) { const w = clean(s); if (w && w.id < 0) this.shared.push({ ...w, by: String((s as Waypoint).by ?? '').slice(0, 40), owner: String((s as SharedWaypoint).owner ?? '') }); }
  }
  save(): SharedWaypoint[] | undefined { return this.shared.length ? this.shared.map((w) => ({ ...w })) : undefined; }
  loadPlayer(id: string, saved: unknown): void {
    const s = plain(saved) ? saved : {}, list = (Array.isArray(s.list) ? s.list : []).slice(0, WAYPOINTS_MAX + 1).map(clean).filter((w): w is Waypoint => !!w && w.id > 0);
    this.own.set(id, { list, off: new Set((Array.isArray(s.off) ? s.off : []).filter((n) => Number.isInteger(n)).slice(0, SHARED_MAX) as number[]) });
  }
  savePlayer(id: string): SavedWaypoints | undefined {
    const o = this.own.get(id);
    if (!o || (!o.list.length && !o.off.size)) return undefined;
    const off = [...o.off].filter((n) => this.shared.some((w) => w.id === n));
    return { list: o.list.map((w) => ({ ...w })), ...(off.length ? { off } : {}) };
  }

  // --- Telling ---

  /** All a player has, as they see it. */
  of(p: ServerPlayer): Waypoint[] {
    const o = this.mine(p.id);
    return [...o.list, ...this.shared.map(({ owner, ...w }) => ({ ...w, hidden: o.off.has(w.id) || undefined, mine: owner === p.id || this.rules(p) || undefined }))];
  }
  tell(p: ServerPlayer): void { if (this.on) p.send({ t: 'waypoints', list: this.of(p), go: this.mayGo(p) }); }
  private tellAll(): void { for (const p of this.server.commands.everyone()) this.tell(p); }
  private mine(id: string): { list: Waypoint[]; off: Set<number> } { let o = this.own.get(id); if (!o) this.own.set(id, o = { list: [], off: new Set() }); return o; }
  /** Whoever looks after the server may tidy up what others shared. */
  private rules(p: ServerPlayer): boolean { return p.rank >= 2; }
  /** To go there at once takes what `/tp` takes. */
  private mayGo(p: ServerPlayer): boolean { const { commands } = this.server; return commands.allows(commands.source(this.server, p), 'tp'); }

  // --- What players ask for ---

  handle(p: ServerPlayer, m: Extract<ClientMessage, { t: 'waypoint' }>): void {
    if (!this.on) return;
    const o = this.mine(p.id), own = o.list.find((w) => w.id === m.id), all = this.shared.find((w) => w.id === m.id);
    if (m.do === 'remove') {
      if (own) o.list = o.list.filter((w) => w !== own);
      else if (all && this.may(p, all)) { this.shared = this.shared.filter((w) => w !== all); this.tellAll(); return; }
    } else if (m.do === 'go') {
      const w = own ?? all;
      if (w && this.mayGo(p) && !p.stats.dead) this.server.commands.typed(this.serverOf(p), p, `execute in ${w.dimension} run tp @s ${w.x.toFixed(2)} ${w.y.toFixed(2)} ${w.z.toFixed(2)}`);
      return;
    } else if (own) { if (m.do === 'show') delete own.hidden; else own.hidden = true; }
    else if (all) { if (m.do === 'show') o.off.delete(all.id); else o.off.add(all.id); }
    this.tell(p);
  }
  private serverOf(p: ServerPlayer): GameServer { return this.server.dimensions?.of(p.id)?.server ?? this.server; }
  private may(p: ServerPlayer, w: SharedWaypoint): boolean { return w.owner === p.id || this.rules(p); }

  put(p: ServerPlayer, m: Extract<ClientMessage, { t: 'setWaypoint' }>): void {
    if (!this.on) return;
    const o = this.mine(p.id), old = m.id === undefined ? undefined : m.id > 0 ? o.list.find((w) => w.id === m.id) : this.shared.find((w) => w.id === m.id);
    if (m.id !== undefined && (!old || (old.id < 0 && !this.may(p, old as SharedWaypoint)))) { this.tell(p); return; }
    const known = this.server.dimensions?.get(m.dimension) ? m.dimension : p.dimension;
    const w: Waypoint = { id: 0, name: nameOf(m.name), x: m.x, y: m.y, z: m.z, dimension: known, colour: m.colour, ...(old && !m.shared && old.id > 0 && old.hidden ? { hidden: true } : {}) };
    const was = old && old.id < 0;
    if (m.shared ? !was && this.shared.length >= SHARED_MAX : (!old || was) && o.list.filter((v) => !v.death).length >= WAYPOINTS_MAX) { p.send({ t: 'message', text: m.shared ? 'There is no room for more shared waypoints.' : 'There is no room for more waypoints.' }); this.tell(p); return; }
    if (m.shared) {
      const s = old as SharedWaypoint | undefined;
      w.id = was ? old.id : Math.min(0, ...this.shared.map((v) => v.id)) - 1;
      const next: SharedWaypoint = { ...w, by: was ? s!.by : p.name, owner: was ? s!.owner : p.id };
      if (was) this.shared = this.shared.map((v) => (v.id === old.id ? next : v)); else { this.shared.push(next); if (old) o.list = o.list.filter((v) => v !== old); }
    } else {
      // (One that was shared is taken back: it is its owner's alone again, or whoever's who tidied it away.)
      w.id = old && !was ? old.id : Math.max(0, ...o.list.map((v) => v.id)) + 1;
      if (old && !was) o.list = o.list.map((v) => (v === old ? w : v)); else { o.list.push(w); if (was) this.shared = this.shared.filter((v) => v.id !== old.id); }
    }
    if (m.shared || was) this.tellAll(); else this.tell(p);
  }

  /** Where somebody died is where their things lie. */
  died(p: ServerPlayer): void {
    if (!this.on) return;
    const o = this.mine(p.id), old = o.list.find((w) => w.death);
    o.list = o.list.filter((w) => w !== old);
    o.list.unshift({ id: old?.id ?? Math.max(0, ...o.list.map((v) => v.id)) + 1, name: 'Last Death', x: p.x, y: Math.max(p.y, MIN_Y), z: p.z, dimension: p.dimension, colour: 0, death: true });
    this.tell(p);
  }
}
