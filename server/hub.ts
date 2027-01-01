import { Strain } from './strain';
import type { House } from '../src/server/commands/Commands';
import { LIMITS, type JoinInfo, type MemberInfo, type Notice, type Role, type ServerRules } from '../src/net/wire';
import { Accounts, type Account, type Entry } from './accounts';
import type { Db } from './db';
import { Directory, readCode, readRules, type Place, type ServerRecord } from './directory';
import { clean } from './filter';
import { Lease } from './lease';
import { Room, TICK_MS, type RoomHost, type Wire } from './room';
import { MccBook } from './mccBook';
import type { Ask } from '../src/mcc/view';
import { Social } from './social';
import { Bucket, isPlain, newId, oneOf, refuse, tidy } from './util';
import { ChunkWorkers } from './workers';

/** Someone who is logged in. */
export interface Session {
  account: Account;
  token: string;
  ip: string;
  wire: Wire;
  /** Round trip in ms, as last measured. */
  ping: number;
  /** The server they are on, and since when it knows them. */
  on: { server: ServerRecord; room: Room; place: Place } | null;
  /** Coming in just now: a later join or leave makes it void. */
  joining: number;
  chat: Bucket;
  asks: Bucket;
  skins: Bucket;
  lastLine: string; repeats: number;
  /** What it heard others say lately, for reports. */
  heard: { from: string; text: string; at: number }[];
  close(code: number, why: string): void;
}

export interface HubOptions {
  /** Open servers at once, and players on all of them. */
  maxRooms?: number;
  /** Matches and bots of the minigames at once, on one server. */
  mccMatches?: number;
  mccBots?: number;
  maxPlayers?: number;
  /** A server with nobody on it closes after this long. */
  idleMs?: number;
  /** How far, in chunks, anybody may ask to see. */
  maxView?: number;
  /** How far a player may see at most, in chunks, while there is time and room for it. */
  farView?: number;
  signupsPerHour?: number;
  workers?: ChunkWorkers;
}

type Data = Record<string, unknown>;
type Op = (s: Session, d: Data) => unknown;

/**
 * Everything behind the connections: who is logged in, which servers are
 * open, and what people ask for. The gateway hands it messages; rooms run
 * the games.
 */
export class Hub {
  readonly accounts: Accounts;
  readonly directory: Directory;
  readonly social: Social;
  readonly lease: Lease;
  readonly mccBook: MccBook;
  readonly workers: ChunkWorkers;
  /** One for each account: a second one takes the place of the first. */
  readonly sessions = new Map<string, Session>();
  readonly rooms = new Map<string, Room>();
  private opening = new Map<string, Promise<Room>>();
  private closing = new Map<string, Promise<void>>();
  private lines = 1;
  private timer: NodeJS.Timeout | null = null;
  private sweeper: NodeJS.Timeout;
  private down = false;
  private opts: Required<Omit<HubOptions, 'workers' | 'signupsPerHour' | 'mccMatches' | 'mccBots'>>;

  private viewFor(asked: unknown): number { return Math.min(this.opts.farView, Number(asked) || 6); }

  constructor(private db: Db, opts: HubOptions = {}) {
    const near = Math.max(LIMITS.view.min, Math.min(10, opts.maxView ?? 10)), far = Math.max(near, Math.min(LIMITS.view.max, opts.farView ?? LIMITS.view.max));
    this.opts = { maxRooms: opts.maxRooms ?? 8, maxPlayers: opts.maxPlayers ?? 60, idleMs: opts.idleMs ?? 60_000, maxView: near, farView: far };
    Object.assign(Room.mcc, { matches: opts.mccMatches ?? Room.mcc.matches, bots: opts.mccBots ?? Room.mcc.bots });
    this.workers = opts.workers ?? new ChunkWorkers();
    this.accounts = new Accounts(db, { signupsPerHour: opts.signupsPerHour });
    this.directory = new Directory(db, this.accounts, (id) => {
      const r = this.rooms.get(id);
      return { online: r?.online ?? 0, running: !!r && r.online > 0, players: r ? [...r.seats.values()].filter((s) => s.p).map((s) => s.account.username) : [] };
    });
    this.social = new Social(db, this.accounts, {
      online: (a) => this.sessions.has(a),
      where: (a) => { const on = this.sessions.get(a)?.on; return on ? { id: on.server.id, name: on.server.name } : null; },
    });
    this.mccBook = new MccBook(db);
    this.lease = new Lease(db, () => {
      console.error('Another server process has taken over the worlds.');
      for (const r of [...this.rooms.values()]) this.drop(r, 'error', 'The server moved elsewhere. Join again.');
    });
    this.sweeper = setInterval(() => void this.sweep(), 3_600_000);
    this.sweeper.unref();
  }

  private async sweep(): Promise<void> {
    try { await this.accounts.sweep(); await this.social.sweep(); } catch (e) { console.warn('Tidying up failed:', (e as Error).message); }
  }

  // --- Coming and going ----------------------------------------------------------------

  /** Before anyone is logged in. */
  enter(op: string, d: Data, ip: string): Promise<Entry> {
    if (this.down) refuse('busy', 'The server is restarting. Try again in a minute.');
    switch (op) {
      case 'signup': return this.accounts.signUp(d, ip);
      case 'login': return this.accounts.logIn(d, ip);
      case 'resume': return this.accounts.resume(d.token);
      case 'recover': return this.accounts.recover(d, ip);
      default: return refuse('auth', 'Please log in first.');
    }
  }

  async open(e: Entry, ip: string, wire: Wire, close: Session['close'], replaced: number): Promise<Session> {
    this.accounts.hold(e.account);
    const old = this.sessions.get(e.account.id);
    if (old) { this.end(old); old.close(replaced, 'Logged in from somewhere else.'); }
    const s: Session = {
      account: e.account, token: e.token, ip, wire, ping: 0, on: null, joining: 0, chat: new Bucket(5, 0.8), asks: new Bucket(40, 8), skins: new Bucket(8, 0.1), lastLine: '', repeats: 0, heard: [], close,
    };
    this.sessions.set(s.account.id, s);
    await Promise.all([this.social.load(s.account.id), this.accounts.mendSkin(s.account).catch((e) => console.warn('A skin could not be looked for:', (e as Error).message))]);
    this.around(s.account.id);
    return s;
  }

  /** The connection is gone. */
  end(s: Session): void {
    if (this.sessions.get(s.account.id) !== s) return;
    const id = s.account.id, friends = this.social.friendsOf(id);
    this.away(s, true, 'lost');
    this.sessions.delete(id);
    const party = this.social.leaveParty(id);
    this.social.unload(id);
    this.accounts.release(s.account);
    this.push([...friends, ...party]);
  }

  /** Off the server they are on, if any. */
  private away(s: Session, tell = true, how: 'quit' | 'lost' | 'out' = tell ? 'quit' : 'out'): void {
    s.joining++;
    const on = s.on;
    if (!on) return;
    s.on = null;
    if (how === 'out') on.room.leave(s.account.id); else on.room.quit(s.account.id, how === 'lost');
    if (tell) this.system(on.room, `${s.account.tag} left the game`, 'leave');
    this.who(on.room);
  }

  notice(account: string, n: Notice): void { this.sessions.get(account)?.wire.text(JSON.stringify({ n })); }

  /** New lists for these, if they are there. Several changes at once make one. */
  private due = new Set<string>();
  private push(ids: Iterable<string>): void {
    const first = !this.due.size;
    for (const id of ids) if (this.sessions.has(id)) this.due.add(id);
    if (!first || !this.due.size) return;
    setTimeout(() => {
      const all = [...this.due];
      this.due.clear();
      for (const id of all) {
        const s = this.sessions.get(id);
        if (s) this.social.state(s.account).then((state) => this.notice(id, { n: 'social', state }), (e) => console.warn('Social lists failed:', (e as Error).message));
      }
    }, 100);
  }
  /** This one's friends and party see something new. */
  private around(id: string): void { this.push([id, ...this.social.friendsOf(id), ...this.social.party(id)?.members ?? []]); }

  // --- Rooms -------------------------------------------------------------------------

  private async room(s: ServerRecord): Promise<Room> {
    for (;;) {
      const r = this.rooms.get(s.id);
      if (r && !r.closed && !this.closing.has(s.id)) return r;
      if (this.down) refuse('busy', 'The server is restarting. Try again in a minute.');
      const busy = this.closing.get(s.id) ?? this.opening.get(s.id);
      if (busy) { await busy.catch(() => undefined); if (this.rooms.has(s.id) && !this.closing.has(s.id)) return this.rooms.get(s.id)!; continue; }
      if (this.rooms.size + this.opening.size >= this.opts.maxRooms) {
        // One that nobody is on makes way.
        const idle = [...this.rooms.values()].filter((o) => o.emptySince && !this.closing.has(o.id)).sort((a, b) => a.emptySince - b.emptySince)[0];
        if (!idle) refuse('busy', 'Too many servers are running just now. Try again later.');
        await this.shut(idle);
        continue;
      }
      const start = (async () => {
        if (!(await this.lease.take())) refuse('busy', 'The server is just being moved. Try again in a minute.');
        const host: RoomHost = {
          notice: (id, n) => this.notice(id, n),
          system: (text, kind) => { const room = this.rooms.get(s.id); if (room) this.system(room, text, kind); },
          ours: (q) => this.lease.check(q),
          ruled: (change) => { const room = this.rooms.get(s.id); if (room) void this.ruled(room, change).catch((e) => console.error('A rule could not be kept:', e)); },
          outOfHearts: (id, name) => void this.outOfHearts(s.id, id, name).catch((e) => console.error('Shutting somebody out failed:', e)),
          party: (id) => { const m = this.social.party(id)?.members ?? []; return m.includes(id) ? m : [id, ...m]; },
          outcome: (id, o) => this.mccBook.record(id, o),
          failed: () => { const room = this.rooms.get(s.id); if (room) this.drop(room, 'error', 'The server ran into a problem and closed. What was built has been kept. Try joining again.'); },
        };
        const room = await Room.open(s.id, s.rules, await this.directory.meta(s), s.rules.mode === 'arena' ? s.rules.arena! : s.rules.mode === 'mcc' ? 'mcc' : null, this.db, this.workers, host);
        room.reach(this.opts.maxView);
        this.rooms.set(s.id, room);
        room.server.commands.house = this.house(room);
        this.run();
        return room;
      })();
      this.opening.set(s.id, start);
      try { return await start; } finally { this.opening.delete(s.id); }
    }
  }

  /** The clock all rooms go by. It catches up a little after a pause, and never tries to make up for a long one. */
  readonly strain = new Strain();
  private run(): void {
    if (this.timer) return;
    let next = performance.now() + TICK_MS;
    const step = () => {
      const now = performance.now();
      this.strain.step(Math.max(0, now - next));
      this.workers.pause(this.strain.pause);
      for (const r of this.rooms.values()) r.strained(this.strain.level, this.strain.pause);
      if (now - next > 10 * TICK_MS) next = now;
      for (let i = 0; next <= now && i < 3; i++, next += TICK_MS) for (const r of [...this.rooms.values()]) r.tick();
      for (const r of [...this.rooms.values()]) if (r.emptySince && Date.now() - r.emptySince > this.opts.idleMs && !this.closing.has(r.id)) void this.shut(r).catch(() => undefined);
      this.timer = this.rooms.size ? setTimeout(step, Math.max(0, next - performance.now())) : null;
    };
    this.timer = setTimeout(step, TICK_MS);
  }

  private shut(r: Room): Promise<void> {
    const busy = this.closing.get(r.id);
    if (busy) return busy;
    const p = (async () => {
      try { await r.close(); } catch (e) { console.error(`Server ${r.id} could not be saved:`, e); } finally {
        this.rooms.delete(r.id);
        this.closing.delete(r.id);
        if (!this.rooms.size && !this.opening.size && !this.down) await this.lease.drop().catch(() => undefined);
      }
    })();
    this.closing.set(r.id, p);
    return p;
  }

  /** Everyone off, told why, and closed. */
  private drop(r: Room, reason: Extract<Notice, { n: 'left' }>['reason'], text: string, again = false): Promise<void> {
    for (const s of this.sessions.values()) {
      if (s.on?.room !== r) continue;
      this.away(s, false);
      this.notice(s.account.id, { n: 'left', reason, text, again });
      this.around(s.account.id);
    }
    return this.shut(r);
  }

  private on(r: Room): Session[] { return [...this.sessions.values()].filter((s) => s.on?.room === r); }
  private system(r: Room, text: string, kind: Extract<Notice, { n: 'system' }>['kind']): void { for (const s of this.on(r)) this.notice(s.account.id, { n: 'system', text, kind }); }
  /** Who is on, for the player list. */
  private who(r: Room): void {
    const here = this.on(r), players = here.map((s) => ({ username: s.account.username, tag: s.account.tag, role: roleOf(s.on!.place), ping: Math.round(s.ping) }));
    for (const s of here) this.notice(s.account.id, { n: 'who', players });
  }

  // --- What can be asked for -------------------------------------------------------------

  async ask(s: Session, op: string, d: unknown): Promise<unknown> {
    const f = Object.hasOwn(this.ops, op) ? this.ops[op] : undefined;
    if (!f) return refuse('bad', 'Unknown request.');
    if (!s.asks.take()) refuse('slow', 'Slow down a little.');
    return f(s, isPlain(d) ? d : {});
  }

  private async administered(s: Session, id: unknown, ownerOnly = false): Promise<{ server: ServerRecord; role: 'owner' | 'admin' }> {
    const server = await this.directory.byId(id), { role } = await this.directory.place(server, s.account.id);
    if (role !== 'owner' && (role !== 'admin' || ownerOnly)) refuse('denied', ownerOnly ? 'Only the owner of the server can do that.' : 'You are not an administrator of this server.');
    return { server, role: role as 'owner' | 'admin' };
  }
  private changed(room: Room, was: ServerRecord, now: ServerRecord): void {
    room.applyRules(now.rules);
    room.server.commands.house!.capacity = now.capacity;
    for (const o of this.on(room)) { o.on!.server = now; this.notice(o.account.id, { n: 'rules', rules: now.rules }); }
    for (const line of changes(was.rules, now.rules)) this.system(room, line, 'info');
  }
  /** A command has changed what is one of the server's settings, too. */
  private async ruled(room: Room, change: Partial<ServerRules>): Promise<void> {
    const was = await this.directory.byId(room.id), now = await this.directory.edit(was, { rules: { ...was.rules, ...change } });
    if (!room.closed) this.changed(room, was, now);
  }
  /** What commands may do about who is on a server; everything goes the way it goes from its screens, with the same checks. */
  private house(room: Room): House {
    let all: MemberInfo[] = [], at = 0;
    const look = async () => { at = Date.now(); all = await this.directory.members(await this.directory.byId(room.id)); return all; }, seat = (id: string) => this.sessions.get(id);
    void look().catch(() => undefined);
    return {
      capacity: LIMITS.capacity.usual,
      known: () => { if (Date.now() - at > 5000) void look().catch(() => undefined); return all.filter((m) => m.role !== 'invited').map((m) => ({ name: m.tag, banned: m.role === 'banned' })); },
      bans: async () => (await look()).filter((m) => m.role === 'banned').map((m) => ({ name: m.tag, reason: m.reason ?? '', until: m.until })),
      act: async (what, name, by, more) => {
        const s = by === null ? undefined : seat(by);
        if (!s) return refuse('denied', 'Only a player can do that.');
        const same = (o: { username: string; tag: string }) => o.tag === name || o.username.toLowerCase() === name.toLowerCase();
        const who = this.on(room).map((o) => o.account).find(same) ?? (await look()).find(same), username = who?.username ?? name, tag = who?.tag ?? name, d = { id: room.id, username, reason: more };
        switch (what) {
          case 'kick': await this.ops.kick(s, d); return `Kicked ${tag}: ${more || 'Kicked by an operator'}`;
          case 'ban': await this.ops.ban(s, d); await look(); return `Banned ${tag}: ${more || 'Banned by an operator.'}`;
          case 'pardon': await this.ops.unban(s, d); await look(); return `Unbanned ${tag}`;
          case 'op': await this.ops.role(s, { ...d, role: 'admin' }); await look(); return `Made ${tag} a server operator`;
          case 'deop': await this.ops.role(s, { ...d, role: 'member' }); await look(); return `Made ${tag} no longer a server operator`;
        }
      },
      mayWrite: (from, to) => {
        const s = seat(from);
        if (!s) return null;
        if ((s.on?.place.muted ?? 0) > Date.now()) return 'You are muted on this server.';
        if (to !== null && this.social.blocks(to, from)) return `${seat(to)?.account.tag ?? 'That player'} cannot be reached right now.`;
        return s.chat.take() ? null : 'You are writing too fast.';
      },
      hears: (to, from, text) => {
        if (this.social.blocks(to, from)) return false;
        const o = seat(to);
        if (o) { o.heard.push({ from, text, at: Date.now() }); if (o.heard.length > 60) o.heard.shift(); }
        return true;
      },
      tame: (text, to) => (seat(to)?.account.filter ? clean(text) : text),
    };
  }

  /** Someone an administrator may act on: not the owner, and admins only by the owner. */
  private async below(s: Session, d: Data): Promise<{ server: ServerRecord; who: Account; place: Place }> {
    const { server, role } = await this.administered(s, d.id), who = await this.accounts.byName(d.username), place = await this.directory.place(server, who.id);
    if (who.id === s.account.id) refuse('bad', 'You cannot do that to yourself.');
    if (place.role === 'owner' || (place.role === 'admin' && role !== 'owner')) refuse('denied', 'Only the owner can do that to an administrator.');
    return { server, who, place };
  }
  private async refresh(server: ServerRecord, who: Account): Promise<void> {
    const t = this.sessions.get(who.id);
    if (t?.on?.server.id !== server.id) return;
    t.on.place = await this.directory.place(server, who.id);
    this.notice(who.id, { n: 'role', role: roleOf(t.on.place) });
    t.on.room.promote(who.id, RANKS[roleOf(t.on.place)]);
    this.who(t.on.room);
  }
  /** The last heart is gone: banned, until the owner says otherwise. */
  private async outOfHearts(id: string, account: string, tag: string): Promise<void> {
    const server = await this.directory.byId(id), room = this.rooms.get(id);
    if (server.owner === account) { room?.lookOn(account); this.notice(account, { n: 'system', text: 'You have no hearts left. This server is yours, so you may look on. Set yourself to Survival under Server to begin anew.', kind: 'warn' }); return; }
    const who = await this.accounts.byId(account);
    if (!who) return;
    await this.directory.ban(server, who, null, 'Out of hearts');
    if (room) this.system(room, `${tag} has no hearts left and is out`, 'warn');
    this.putOut(server, who, 'banned', 'You have no hearts left. You are banned from this server until its owner lets you back in.');
    this.push([account]);
  }

  private putOut(server: ServerRecord, who: Account, reason: 'kicked' | 'banned', text: string): boolean {
    const t = this.sessions.get(who.id);
    if (t?.on?.server.id !== server.id) return false;
    const room = t.on.room;
    this.away(t, false);
    this.notice(who.id, { n: 'left', reason, text });
    this.system(room, `${who.tag} was ${reason}`, 'leave');
    this.around(who.id);
    return true;
  }

  private ops: Record<string, Op> = {
    ping: () => Date.now(),

    // Accounts
    me: (s) => this.accounts.own(s.account),
    logout: async (s) => { await this.accounts.logOut(s.token); setTimeout(() => s.close(1000, 'Logged out.'), 50); },
    profile: async (s, d) => {
      await this.accounts.editProfile(s.account, d);
      const p = s.on?.room.seats.get(s.account.id)?.p;
      if (p) s.on!.room.dress(p, s.account.outfit);
      this.around(s.account.id);
      return this.accounts.own(s.account);
    },
    skin: async (s, d) => {
      if (!s.skins.take()) refuse('slow', 'You are changing your skin very often. Wait a minute.');
      await this.accounts.wearSkin(s.account, d);
      const p = s.on?.room.seats.get(s.account.id)?.p;
      if (p) s.on!.room.dress(p, s.account.outfit);
      this.around(s.account.id);
      return this.accounts.own(s.account);
    },
    skinOf: (_s, d) => this.accounts.skin(d.id),
    password: async (s, d) => ({ token: s.token = await this.accounts.changePassword(s.account, d, s.ip) }),
    deleteAccount: (s, d) => this.accounts.remove(s.account, d.password, s.ip, async () => {
      this.away(s);
      for (const server of await this.directory.owned(s.account)) { const r = this.rooms.get(server.id); if (r) await this.drop(r, 'stopped', 'The owner of this server is gone.'); }
      await this.directory.forget(s.account);
      await this.mccBook.forget(s.account.id);
      setTimeout(() => s.close(1000, 'The account is deleted.'), 50);
    }),
    player: async (s, d) => {
      const a = await this.accounts.byName(d.username), friend = a.id !== s.account.id && await this.social.friendsStored(s.account.id, a.id);
      return { ...(a.id === s.account.id ? this.accounts.seen(a, true) : this.accounts.seen(a, friend)), friend, blocked: this.social.blocks(s.account.id, a.id), self: a.id === s.account.id };
    },

    /** How the player wants the kit of an arena laid out. */
    kit: (s, d) => {
      if (!s.on) return refuse('bad', 'You are not on a server.');
      s.on.room.layKit(s.account.id, d.layout);
    },

    // The minigames
    mcc: (s, d) => (s.on ? { why: s.on.room.askMcc(s.account.id, d as unknown as Ask) } : refuse('bad', 'You are not on a server.')),
    mccStats: async (s, d) => { const a = d.username === undefined ? s.account : await this.accounts.byName(d.username); return this.mccBook.stats(a.id, a.tag); },
    mccRecords: (_s, d) => this.mccBook.records(d.game, d.map),

    // Finding servers
    servers: (_s, d) => this.directory.list(d),
    myServers: (s) => this.directory.mine(s.account),
    server: async (s, d) => {
      const server = await this.directory.byId(d.id), place = await this.directory.place(server, s.account.id);
      // Of a private server, strangers learn no more than that it is one.
      if (server.visibility === 'private' && (!place.role || place.role === 'banned' || place.role === 'guest') && !(await this.db.one('SELECT id FROM invites WHERE to_account = ? AND server = ?', s.account.id, server.id))) {
        return server.pass ? { id: server.id, password: true, closed: true } : refuse('denied', 'This server is private. You need an invitation to join it.');
      }
      return this.directory.info(server, place);
    },

    // Running servers
    createServer: async (s, d) => { const server = await this.directory.create(s.account, d); return this.directory.info(server, await this.directory.place(server, s.account.id)); },
    editServer: async (s, d) => {
      const { server, role } = await this.administered(s, d.id);
      // Administrators see to the game; what the server is called and who gets in is the owner's.
      if (role !== 'owner' && ['name', 'visibility', 'password', 'capacity'].some((k) => d[k] !== undefined)) refuse('denied', 'Only the owner of the server can change that.');
      const asked = isPlain(d.rules) ? d.rules : {};
      if (role !== 'owner' && ((asked.commands !== undefined && JSON.stringify(readRules(asked, server.rules).commands) !== JSON.stringify(server.rules.commands)) || (asked.commandBlocks !== undefined && (asked.commandBlocks !== false) !== (server.rules.commandBlocks !== false)))) refuse('denied', 'Only the owner of the server can change who may use commands.');
      const now = await this.directory.edit(server, d), room = this.rooms.get(server.id);
      if (room && !room.closed) {
        if (now.rules.mode === 'arena' && JSON.stringify(now.rules.arena) !== JSON.stringify(server.rules.arena)) await this.drop(room, 'restart', 'The arena is being changed. Join again.', true);
        else this.changed(room, server, now);
      }
      return this.directory.info(now, await this.directory.place(now, s.account.id));
    },
    deleteServer: async (s, d) => {
      const { server } = await this.administered(s, d.id, true);
      await this.directory.setStopped(server, true);
      const room = this.rooms.get(server.id);
      if (room) await this.drop(room, 'stopped', 'This server was deleted by its owner.');
      await this.directory.remove(server);
    },
    stopServer: async (s, d) => {
      const { server } = await this.administered(s, d.id);
      await this.directory.setStopped(server, true);
      const room = this.rooms.get(server.id);
      if (room) await this.drop(room, 'stopped', 'The server was stopped.');
    },
    startServer: async (s, d) => { await this.directory.setStopped((await this.administered(s, d.id)).server, false); },
    restartServer: async (s, d) => {
      const { server } = await this.administered(s, d.id), room = this.rooms.get(server.id);
      if (room) await this.drop(room, 'restart', 'The server is restarting.', true);
      await this.directory.setStopped(server, false);
    },
    members: async (s, d) => this.directory.members((await this.administered(s, d.id)).server),
    role: async (s, d) => {
      const { server } = await this.administered(s, d.id, true), who = await this.accounts.byName(d.username), place = await this.directory.place(server, who.id);
      if (place.role === 'owner') refuse('bad', 'The owner stays the owner.');
      if (place.role === 'banned') refuse('bad', `${who.tag} is banned. Lift the ban first.`);
      if (!place.role || place.role === 'invited') refuse('missing', `${who.tag} has not been on this server yet.`);
      await this.directory.promote(server, who, oneOf(d.role, ['member', 'admin'] as const, 'member'));
      await this.refresh(server, who);
    },
    kick: async (s, d) => {
      const { server, who } = await this.below(s, d), reason = clean(tidy(d.reason, LIMITS.reason));
      if (!this.putOut(server, who, 'kicked', `You were kicked from the server.${reason ? ` Reason: ${reason}` : ''}`)) refuse('missing', `${who.tag} is not on the server.`);
    },
    ban: async (s, d) => {
      const { server, who } = await this.below(s, d), reason = clean(tidy(d.reason, LIMITS.reason));
      await this.directory.ban(server, who, d.minutes, reason);
      this.putOut(server, who, 'banned', `You were banned from the server.${reason ? ` Reason: ${reason}` : ''}`);
      this.push([who.id]);
    },
    unban: async (s, d) => { const { server, who, place } = await this.below(s, d); if (place.role !== 'banned') refuse('bad', `${who.tag} is not banned.`); await this.directory.dismiss(server, who); },
    /** A member no longer, or an invitation taken back. */
    dismiss: async (s, d) => {
      const { server, who } = await this.below(s, d);
      await this.directory.dismiss(server, who);
      if (server.visibility === 'private') this.putOut(server, who, 'kicked', 'You are no longer a member of this server.');
      this.push([who.id]);
    },
    silence: async (s, d) => {
      const { server, who } = await this.below(s, d), until = await this.directory.mute(server, who, d.minutes);
      await this.refresh(server, who);
      if (this.sessions.get(who.id)?.on?.server.id === server.id) this.notice(who.id, { n: 'system', text: until ? 'An administrator has muted you here.' : 'You may speak here again.', kind: 'warn' });
    },
    mode: async (s, d) => {
      const { server } = await this.administered(s, d.id), who = await this.accounts.byName(d.username), room = this.rooms.get(server.id), mode = oneOf(d.mode, ['survival', 'creative', 'adventure', 'spectator'] as const, 'survival');
      if (!room?.seats.has(who.id)) return refuse('missing', `${who.tag} is not on the server.`);
      room.setMode(who.id, mode);
      this.system(room, `${who.tag} is now in ${mode} mode (set by ${s.account.tag})`, 'info');
    },
    reports: async (s, d) => {
      const { server } = await this.administered(s, d.id);
      const rows = await this.db.all<{ id: string; by_account: string; about: string; reason: string; context: string; at: number }>('SELECT * FROM reports WHERE server = ? AND handled = 0 ORDER BY at DESC LIMIT 50', server.id);
      return Promise.all(rows.map(async (r) => ({ id: r.id, by: (await this.accounts.byId(r.by_account))?.username ?? '', about: (await this.accounts.byId(r.about))?.username ?? '', reason: r.reason, context: JSON.parse(r.context) as string[], at: r.at })));
    },
    reportDone: async (s, d) => { const { server } = await this.administered(s, d.id); await this.db.run('UPDATE reports SET handled = 1 WHERE id = ? AND server = ?', String(d.report), server.id); },
    invite: async (s, d) => {
      const server = await this.directory.byId(d.id), { role } = await this.directory.place(server, s.account.id);
      if (role !== 'owner' && role !== 'admin' && (server.visibility === 'private' || !role || role === 'banned' || role === 'invited')) refuse('denied', 'Only the owner and administrators can invite players to this server.');
      const who = await this.accounts.byName(d.username), theirs = await this.directory.place(server, who.id);
      if (theirs.role === 'banned') refuse('bad', `${who.tag} is banned from this server.`);
      const invite = await this.social.invite(s.account, who, { id: server.id, name: server.name });
      if (this.sessions.has(who.id)) { this.notice(who.id, { n: 'invite', invite }); this.push([who.id]); }
    },
    forgetServer: async (s, d) => { await this.directory.forgetPlace(await this.directory.byId(d.id), s.account); },

    worlds: (s) => this.directory.worlds(s.account),
    renameWorld: (s, d) => this.directory.renameWorld(s.account, d),
    deleteWorld: (s, d) => this.directory.deleteWorld(s.account, d.id),

    // Playing
    join: (s, d) => this.join(s, d),
    leave: (s) => { this.away(s); this.around(s.account.id); },
    view: (s, d) => s.on?.room.setView(s.account.id, this.viewFor(d.view)) ?? 0,
    chat: (s, d) => this.chat(s, d),

    // Friends
    friends: (s) => this.social.state(s.account),
    friend: async (s, d) => { const who = await this.accounts.byName(d.username); await this.social.ask(s.account, who); this.around(s.account.id); this.push([who.id]); },
    accept: async (s, d) => { const who = await this.accounts.byName(d.username); await this.social.accept(s.account, who); this.push([s.account.id, who.id]); },
    unfriend: async (s, d) => { const who = await this.accounts.byName(d.username); await this.social.part(s.account, who); this.push([s.account.id, who.id]); },
    block: async (s, d) => { const who = await this.accounts.byName(d.username); await this.social.block(s.account, who); this.push([s.account.id, who.id]); },
    /** What was written between friends; it counts as read from then on. */
    talk: async (s, d) => {
      const who = await this.accounts.byName(d.username);
      if (!(await this.social.friendsStored(s.account.id, who.id))) return refuse('denied', `You and ${who.tag} are not friends.`);
      const { lines, fresh } = await this.social.talk(s.account, who);
      if (fresh) this.push([s.account.id]);
      // (A report goes with the last things somebody wrote, these too.)
      for (const l of fresh ? lines.filter((x) => !x.mine).slice(-fresh) : []) if (!s.heard.some((h) => h.from === who.id && h.text === l.text)) s.heard.push({ from: who.id, text: l.text, at: l.at });
      while (s.heard.length > 60) s.heard.shift();
      return s.account.filter ? lines.map((l) => ({ ...l, text: clean(l.text) })) : lines;
    },
    unblock: async (s, d) => { await this.social.unblock(s.account, await this.accounts.byName(d.username)); this.push([s.account.id]); },
    report: async (s, d) => {
      const who = await this.accounts.byName(d.username), reason = tidy(d.reason, LIMITS.reason);
      if (who.id === s.account.id) refuse('bad', 'You cannot report yourself.');
      if (!reason) refuse('bad', 'Please say what happened.');
      const today = await this.db.all('SELECT id FROM reports WHERE by_account = ? AND at > ?', s.account.id, Date.now() - 86_400_000);
      if (today.length >= 20) refuse('limit', 'You have sent many reports today. Block the player to hear no more from them.');
      const context = s.heard.filter((h) => h.from === who.id).slice(-10).map((h) => h.text);
      await this.db.run('INSERT INTO reports (id, by_account, about, server, reason, context, at) VALUES (?, ?, ?, ?, ?, ?, ?)', newId(), s.account.id, who.id, s.on?.server.id ?? null, reason, JSON.stringify(context), Date.now());
      if (s.on) for (const o of this.on(s.on.room)) if (roleOf(o.on!.place) !== 'member' && o.account.id !== who.id) this.notice(o.account.id, { n: 'system', text: `New report about ${who.tag}. See the server's settings.`, kind: 'warn' });
    },
    answer: async (s, d) => {
      const yes = d.yes === true, r = await this.social.answer(s.account, d.invite, yes);
      if (r.server && yes) { const server = await this.directory.byId(r.server); await this.directory.admit(server, s.account, null); }
      this.around(s.account.id);
      if (r.from) { this.push([r.from]); if (!yes) this.notice(r.from, { n: 'system', text: `${s.account.tag} declined your invitation.`, kind: 'info' }); }
      return r.server ? { server: r.server } : {};
    },
    partyInvite: async (s, d) => {
      const who = await this.accounts.byName(d.username), invite = await this.social.inviteToParty(s.account, who);
      this.notice(who.id, { n: 'invite', invite });
      this.push([...this.social.party(s.account.id)!.members, who.id]);
    },
    partyLeave: (s) => this.push([...this.social.leaveParty(s.account.id), s.account.id]),
    partyRemove: async (s, d) => { const who = await this.accounts.byName(d.username); this.push([...this.social.removeFromParty(s.account, who), who.id, s.account.id]); },
  };

  private async join(s: Session, d: Data): Promise<JoinInfo> {
    const server = await this.directory.byId(readCode(d.id)), mine = ++s.joining;
    const place = await this.directory.admit(server, s.account, d.password);
    if (server.stopped) refuse('stopped', 'This server is stopped. Its owner has to start it.');
    // Owners and administrators always get in; for everyone else there is a limit.
    const full = () => { const r = this.rooms.get(server.id); return !!r && !r.seats.has(s.account.id) && r.seats.size >= server.capacity && place.role !== 'owner' && place.role !== 'admin'; };
    if (full()) refuse('full', 'This server is full.');
    let players = 0;
    for (const r of this.rooms.values()) players += r.seats.size;
    if (players >= this.opts.maxPlayers) refuse('busy', 'All places on this host are taken just now. Try again later.');
    if (s.on) { this.away(s); s.joining = mine; }
    const room = await this.room(server);
    if (s.joining !== mine || this.sessions.get(s.account.id) !== s) return refuse('stopped', 'You left before the world was ready.');
    if (full()) refuse('full', 'This server is full.');
    const j = await room.join({ account: s.account, wire: s.wire, view: this.viewFor(d.view), rank: RANKS[roleOf(place)], layout: d.layout, ping: () => s.ping });
    if (s.joining !== mine || this.sessions.get(s.account.id) !== s) { room.leave(s.account.id); return refuse('stopped', 'You left before the world was ready.'); }
    s.on = { server, room, place };
    // (Put on something else while the world was loading.)
    const p = room.seats.get(s.account.id)?.p;
    if (p && p.outfit !== s.account.outfit) room.dress(p, s.account.outfit);
    room.server.commands.house!.capacity = server.capacity;
    s.account.totals.joins++;
    place.visited = Date.now();
    await this.directory.visited(server, s.account);
    this.system(room, `${s.account.tag} joined the game`, 'join');
    this.who(room);
    this.around(s.account.id);
    return { playerId: s.account.id, server: await this.directory.info(server, place), ...j, view: room.setView(s.account.id, this.viewFor(d.view)), farthest: this.opts.farView };
  }

  private async chat(s: Session, d: Data): Promise<void> {
    const text = tidy(d.text, LIMITS.chat), scope = oneOf(d.scope, ['server', 'party', 'private', 'team'] as const, 'server');
    if (!text) return;
    if (!s.chat.take()) refuse('slow', 'You are writing too fast.');
    s.repeats = text === s.lastLine ? s.repeats + 1 : 0;
    s.lastLine = text;
    if (s.repeats >= 3) refuse('slow', 'You have said that already.');
    let to: Session[] = [], name: string | undefined, role: Role | undefined, side: ReturnType<NonNullable<Room['mcc']>['side']> = null;
    if (scope === 'server') {
      if (!s.on) return refuse('bad', 'You are not on a server.');
      if ((s.on.place.muted ?? 0) > Date.now()) refuse('denied', 'You are muted on this server.');
      to = this.on(s.on.room);
      role = roleOf(s.on.place);
    } else if (scope === 'team') {
      side = s.on?.room.mcc?.side(s.account.id) ?? null;
      if (!s.on || !side) return refuse('bad', 'You have no team to talk to right now.');
      if ((s.on.place.muted ?? 0) > Date.now()) refuse('denied', 'You are muted on this server.');
      to = side.people.map((p) => this.sessions.get(p)).filter((o) => !!o);
    } else if (scope === 'party') {
      const p = this.social.party(s.account.id);
      if (!p) return refuse('bad', 'You are not in a party.');
      to = p.members.map((m) => this.sessions.get(m)).filter((o) => !!o);
    } else {
      const who = await this.accounts.byName(d.to), there = this.sessions.get(who.id);
      if (who.id === s.account.id) refuse('bad', 'That is you.');
      // Whether they are away, or do not want to hear from you, is theirs to know. What friends write waits for them.
      const friend = await this.social.friendsStored(s.account.id, who.id);
      if ((!there && !friend) || !(await this.social.mayReach(s.account.id, who))) return refuse('denied', `${who.tag} cannot be reached right now.`);
      if (friend) { await this.social.keep(s.account.id, who.id, text); this.push([who.id]); }
      to = there ? [s, there] : [s];
      name = who.tag;
    }
    const id = this.lines++, tame = clean(text);
    for (const o of to) {
      if (o !== s && this.social.blocks(o.account.id, s.account.id)) continue;
      if (o !== s) { o.heard.push({ from: s.account.id, text, at: Date.now() }); if (o.heard.length > 60) o.heard.shift(); }
      this.notice(o.account.id, { n: 'chat', scope, id, from: s.account.username, tag: s.account.tag, text: o.account.filter ? tame : text, ...(name ? { to: name } : {}), ...(role && role !== 'member' ? { role } : {}), ...(side ? { team: side.team } : {}) });
    }
    // The bots of the side hear it too.
    if (side) s.on?.room.mcc?.heard(s.account.id, text);
  }

  // --- The end ------------------------------------------------------------------------------

  /** Save and close everything. */
  async shutdown(text = 'The server is restarting. You will be back in a moment.'): Promise<void> {
    this.down = true;
    clearInterval(this.sweeper);
    await Promise.all([...this.opening.values()].map((p) => p.catch(() => undefined)));
    await Promise.all([...this.rooms.values()].map((r) => this.drop(r, 'shutdown', text, true)));
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.mccBook.flush();
    this.mccBook.stop();
    await this.lease.drop().catch(() => undefined);
    await this.workers.close();
  }
}

const roleOf = (p: Place): Role => (p.role === 'owner' || p.role === 'admin' ? p.role : 'member');

/** What a role may do with commands (see Source.level). */
const RANKS: Record<Role, number> = { member: 0, admin: 3, owner: 4 };

function changes(a: ServerRules, b: ServerRules): string[] {
  const out: string[] = [], on = (v: boolean) => (v ? 'on' : 'off');
  if (a.mode !== b.mode) out.push(`The game mode is now ${b.mode}`);
  if (a.difficulty !== b.difficulty) out.push(`The difficulty is now ${b.difficulty}`);
  if (a.pvp !== b.pvp) out.push(`Player combat is now ${on(b.pvp)}`);
  if (a.keepInventory !== b.keepInventory) out.push(`Keeping items on death is now ${on(b.keepInventory)}`);
  if (a.maces !== b.maces) out.push(b.maces ? `Only ${b.maces} mace${b.maces > 1 ? 's' : ''} can be crafted here` : 'Any number of maces can be crafted');
  if ((a.commandBlocks !== false) !== (b.commandBlocks !== false)) out.push(`Command blocks are now ${on(b.commandBlocks !== false)}`);
  return out;
}
