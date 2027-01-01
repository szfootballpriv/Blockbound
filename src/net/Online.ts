import type { KitLayout } from '../pvp/kit';
import type { MccView } from '../mcc/view';
import type { TeamId } from '../mcc/games';
import { Connection, NetError } from './connection';
import { RemoteLink } from './RemoteLink';
import { CLOSE_FLOOD, CLOSE_REPLACED, type ArenaView, type ChatScope, type InviteInfo, type JoinInfo, type Notice, type OwnProfile, type Role, type ServerRules, type SocialState } from './wire';

/** A line of the chat. */
export interface ChatLine { id: number; kind: ChatScope | 'join' | 'leave' | 'death' | 'info' | 'warn'; from?: string; tag?: string; to?: string; role?: Role; text: string; at: number; mine?: boolean; team?: TeamId; bot?: true; asks?: true }
export type Player = Extract<Notice, { n: 'who' }>['players'][number];
type Left = Extract<Notice, { n: 'left' }>;

const KEY = 'blockbound.online';
const NOBODY: SocialState = { friends: [], blocked: [], party: null, invites: [] };
/** Waits between tries to get back, in seconds. */
const TRIES = [0.5, 1, 2, 4, 8, 8, 15, 15, 15, 30, 30];

interface Kept { address?: string; tokens?: Record<string, string>; name?: string }
function kept(): Kept { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } }
function keep(k: Kept): void { try { localStorage.setItem(KEY, JSON.stringify(k)); } catch { /* storage refused: logged in until the page closes */ } }

/** "example.com", "https://example.com/" or "wss://example.com/ws" as the address of the socket; null if it makes no sense. */
export function socketAddress(text: string, page: { protocol: string } = location): string | null {
  let s = text.trim();
  if (!s) return null;
  if (!/^[a-z]+:\/\//i.test(s)) s = `${/^(localhost|127\.|10\.|192\.168\.|\[)/.test(s) || page.protocol === 'http:' ? 'ws' : 'wss'}://${s}`;
  try {
    const u = new URL(s);
    u.protocol = u.protocol === 'https:' || u.protocol === 'wss:' ? 'wss:' : u.protocol === 'http:' || u.protocol === 'ws:' ? 'ws:' : '';
    if ((u.protocol !== 'ws:' && u.protocol !== 'wss:') || u.username || u.password) return null;
    if (u.pathname === '/' || u.pathname === '') u.pathname = '/ws';
    u.hash = ''; u.search = '';
    return u.href;
  } catch { return null; }
}

/**
 * The page's side of the multiplayer server: the connection, who is logged
 * in, their friends, and what is said. Screens ask it for things and are
 * told when something changed.
 */
export class Online {
  private conn: Connection | null = null;
  me: OwnProfile | null = null;
  social: SocialState = NOBODY;
  /** Everyone on the server being played on. */
  who: Player[] = [];
  role: Role = 'member';
  rules: ServerRules | null = null;
  match: ArenaView | null = null;
  /** The minigames on the server one is on. */
  mcc: MccView | null = null;
  /** In a fight with a player: until when (performance.now), and with whom. */
  combat: { until: number; foe: string } | null = null;
  /** Until when our wings stay shut because of a fight (0: they do not). */
  wingless = 0;
  onWings: (until: number) => void = () => undefined;
  onRules: (r: ServerRules) => void = () => undefined;
  onCombat: (c: { until: number; foe: string } | null) => void = () => undefined;
  lines: ChatLine[] = [];
  /** The game being played, if any. */
  link: RemoteLink | null = null;

  /** Something came in. */
  onTraffic: () => void = () => undefined;
  onChange: () => void = () => undefined;
  /** Logged in, or in again. */
  onEnter: () => void = () => undefined;
  onLine: (l: ChatLine) => void = () => undefined;
  onInvite: (i: InviteInfo) => void = () => undefined;
  onMatch: (v: ArenaView | null) => void = () => undefined;
  onMcc: (v: MccView) => void = () => undefined;
  /** Off the server that was being played on, by its word. */
  onLeft: (n: Left) => void = () => undefined;
  /** The connection broke. `final`: do not try to get back. */
  onLost: (final: string | null) => void = () => undefined;

  private store = kept();
  private opening: Promise<void> | null = null;
  private stray = 0;

  // --- Where the server is ------------------------------------------------------------------

  /** As typed by the player, as written or built into the page, or where the page came from. */
  get address(): string { return this.store.address || document.querySelector<HTMLMetaElement>('meta[name=blockbound-server]')?.content.trim() || (import.meta.env.VITE_SERVER_URL as string | undefined) || (/^https?:$/.test(location.protocol) ? location.host : ''); }
  get custom(): boolean { return !!this.store.address; }
  setAddress(a: string): void {
    this.hangUp();
    this.store.address = a.trim() || undefined;
    keep(this.store);
  }
  private get token(): string | undefined { return this.store.tokens?.[this.address]; }
  private setToken(t: string | null): void {
    this.store.tokens = { ...this.store.tokens };
    if (t) this.store.tokens[this.address] = t; else delete this.store.tokens[this.address];
    keep(this.store);
  }
  /** The name last logged in with. */
  get lastName(): string { return this.store.name ?? ''; }

  // --- Connecting ------------------------------------------------------------------------------

  get connected(): boolean { return !!this.conn?.up; }
  get loggedIn(): boolean { return this.connected && !!this.me; }
  get ping(): number { return this.conn?.ping ?? 0; }

  /** Connect, and log in with what the browser remembers. */
  connect(): Promise<void> {
    if (this.connected) return Promise.resolve();
    return this.opening ??= this.open().finally(() => { this.opening = null; });
  }
  private async open(): Promise<void> {
    const url = socketAddress(this.address);
    if (!url) throw new NetError('offline', 'That is not the address of a server.');
    const c = await Connection.to(url);
    this.conn = c;
    c.onNotice = (n) => this.notice(n);
    c.onTraffic = () => this.onTraffic();
    c.onClose = (code, reason) => this.gone(c, code, reason);
    const token = this.token;
    if (!token) return;
    try { this.enter(await c.ask('resume', { token })); } catch (e) {
      if (!(e instanceof NetError) || e.code !== 'auth') throw e;
      this.setToken(null); // too old, or logged out from elsewhere
    }
  }

  private gone(c: Connection, code: number, reason: string): void {
    if (this.conn !== c) return;
    this.conn = null;
    this.link = null;
    this.me = null;
    this.onLost(code === CLOSE_REPLACED ? 'You logged in somewhere else.' : code === CLOSE_FLOOD ? 'The server ended the connection: too many messages.' : code === 1000 ? reason || 'Logged out.' : null);
    this.onChange();
  }

  /** Try to get back until it works, or `stop` says so. Tells how many seconds each wait is. */
  async restore(say: (attempt: number, seconds: number) => void, stop: () => boolean): Promise<boolean> {
    for (let i = 0; ; i++) {
      if (i >= TRIES.length) return false;
      const wait = TRIES[i];
      say(i + 1, wait);
      for (const end = performance.now() + wait * 1000; performance.now() < end;) { if (stop()) return false; await new Promise((go) => setTimeout(go, 100)); }
      if (stop()) return false;
      try {
        await this.connect();
        if (stop()) return false;
        if (this.loggedIn) return true;
        return false; // the session has ended: only the player can log in again
      } catch (e) { if (e instanceof NetError && e.code === 'version') throw e; }
    }
  }

  hangUp(): void {
    this.conn?.close();
    this.conn = null;
    this.link = null;
    this.me = null;
    this.social = NOBODY;
    this.who = [];
    this.lines = [];
  }

  // --- The account ---------------------------------------------------------------------------------

  private enter(r: { token: string; me: OwnProfile; recovery?: string }): string | undefined {
    this.me = r.me;
    this.store.name = r.me.username;
    this.setToken(r.token);
    this.onEnter();
    void this.ask<SocialState>('friends').then((s) => { this.social = s; this.onChange(); }, () => undefined);
    this.onChange();
    return r.recovery;
  }
  /** Gives back the code to recover the account with. */
  async signUp(username: string, password: string): Promise<string> { await this.connect(); return this.enter(await this.ask('signup', { username, password }))!; }
  async logIn(username: string, password: string): Promise<void> { await this.connect(); this.enter(await this.ask('login', { username, password })); }
  async recover(username: string, code: string, password: string): Promise<string> { await this.connect(); return this.enter(await this.ask('recover', { username, code, password }))!; }
  async logOut(): Promise<void> {
    await this.ask('logout').catch(() => undefined);
    this.setToken(null);
    this.hangUp();
    this.onChange();
  }
  async changePassword(old: string, password: string): Promise<void> { this.setToken((await this.ask<{ token: string }>('password', { old, password })).token); }
  async deleteAccount(password: string): Promise<void> {
    await this.ask('deleteAccount', { password });
    this.setToken(null);
    this.store.name = undefined;
    keep(this.store);
    this.hangUp();
  }
  async editProfile(d: Record<string, unknown>): Promise<void> { this.changed(await this.ask<OwnProfile>('profile', d)); }
  /** The account is like this now. */
  changed(me: OwnProfile): void { this.me = me; this.onChange(); }

  ask<T = unknown>(op: string, d: unknown = {}, ms?: number): Promise<T> {
    return this.conn ? this.conn.ask<T>(op, d, ms) : Promise.reject(new NetError('offline', 'You are not connected to the multiplayer server.'));
  }

  // --- Playing -------------------------------------------------------------------------------------

  /** Go onto a server. Its frames are kept until the game is ready for them. */
  async join(id: string, opts: { password?: string; view: number; layout?: KitLayout }): Promise<RemoteLink> {
    if (!this.conn) throw new NetError('offline', 'You are not connected to the multiplayer server.');
    this.link?.close();
    const link = new RemoteLink(this.conn);
    this.who = [];
    this.lines = [];
    this.match = this.mcc = null;
    // (A server that sleeps has to load its world first.)
    try { link.info = await this.ask<JoinInfo>('join', { id, ...opts }, 40_000); } catch (e) { link.close(); throw e; }
    link.pvp = () => (this.mcc ? this.mcc.match?.phase === 'play' : this.match ? this.match.phase === 'fight' : !!this.rules?.pvp);
    this.link = link;
    this.role = link.info.server.role ?? 'member';
    this.rules = link.info.server.rules;
    return link;
  }
  leave(): void {
    if (!this.link) return;
    this.link = null;
    this.who = [];
    this.match = this.mcc = null;
    void this.ask('leave').catch(() => undefined);
  }

  async say(text: string, scope: ChatScope, to?: string): Promise<void> {
    try { await this.ask('chat', { text, scope, to }); } catch (e) { this.line('warn', e instanceof Error ? e.message : String(e)); }
  }
  /** A line only this player sees. */
  line(kind: ChatLine['kind'], text: string): void { this.add({ id: --this.stray, kind, text, at: Date.now() }); }
  private add(l: ChatLine): void {
    this.lines.push(l);
    if (this.lines.length > 200) this.lines.shift();
    this.onLine(l);
  }

  private notice(n: Notice): void {
    switch (n.n) {
      case 'chat': this.add({ id: n.bot ? --this.stray : n.id, kind: n.scope, team: n.team, bot: n.bot, asks: n.asks, from: n.from, tag: n.tag, to: n.to, role: n.role, text: n.text, at: Date.now(), mine: n.from === this.me?.username }); break;
      case 'system': this.add({ id: --this.stray, kind: n.kind ?? 'info', text: n.text, at: Date.now() }); break;
      case 'social': this.social = n.state; this.onChange(); break;
      case 'invite': this.onInvite(n.invite); break;
      case 'who': this.who = n.players; this.link?.pings.clear(); for (const p of n.players) this.link?.pings.set(p.tag, p.ping); this.onChange(); break;
      case 'role': this.role = n.role; this.onChange(); break;
      case 'rules': this.rules = n.rules; if (this.link) this.link.info.server.rules = n.rules; this.onRules(n.rules); this.onChange(); break;
      case 'mcc': this.mcc = n.view; this.onMcc(n.view); break;
      case 'match': this.match = n.view; this.onMatch(n.view); break;
      case 'combat': this.combat = n.seconds > 0 ? { until: performance.now() + n.seconds * 1000, foe: n.foe ?? '' } : null; this.onCombat(this.combat); break;
      case 'wings': this.wingless = n.seconds > 0 ? performance.now() + n.seconds * 1000 : 0; this.onWings(this.wingless); break;
      case 'left': this.combat = null; this.wingless = 0; this.link = null; this.who = []; this.match = this.mcc = null; this.onLeft(n); break;
    }
  }
}
