import { LIMITS, type FriendInfo, type InviteInfo, type PartyInfo, type SocialState, type TalkLine } from '../src/net/wire';
import { DAY, allows, type Account, type Accounts } from './accounts';
import type { Db } from './db';
import { newId, refuse } from './util';

interface FriendRow { a: string; b: string; asked: number; since: number | null }
interface Party { id: string; leader: string; members: string[]; invited: Map<string, { from: string; at: number }> }
export const INVITE_DAYS = 7;
const PARTY_INVITE_MS = 10 * 60_000;

const pairOf = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

export interface Presence {
  online(account: string): boolean;
  /** The server they are on. */
  where(account: string): { id: string; name: string } | null;
}

/**
 * Friends, blocks, invitations and parties. Friends are kept in the
 * database; parties are for playing now, and end with the process.
 */
export class Social {
  private parties = new Map<string, Party>();
  /** The party each account is in. */
  private partyOf = new Map<string, Party>();
  /** Blocks and friends of those online, since every line of chat asks for them. */
  private blocked = new Map<string, Set<string>>();
  private friends = new Map<string, Set<string>>();

  constructor(private db: Db, private accounts: Accounts, private presence: Presence) {}

  /** Someone came online. */
  async load(id: string): Promise<void> {
    this.blocked.set(id, new Set((await this.db.all<{ b: string }>('SELECT b FROM blocks WHERE a = ?', id)).map((r) => r.b)));
    this.friends.set(id, new Set((await this.rows(id)).filter((r) => r.since !== null).map((r) => (r.a === id ? r.b : r.a))));
  }
  unload(id: string): void { this.blocked.delete(id); this.friends.delete(id); }

  private rows(id: string): Promise<FriendRow[]> { return this.db.all<FriendRow>('SELECT * FROM friends WHERE a = ? OR b = ?', id, id); }
  private between(a: string, b: string): Promise<FriendRow | undefined> { return this.db.one<FriendRow>('SELECT * FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', a, b, b, a); }

  /** Does `a` (who is online) not want to hear from `b`? */
  blocks(a: string, b: string): boolean { return !!this.blocked.get(a)?.has(b); }
  async blocksStored(a: string, b: string): Promise<boolean> { return this.blocked.has(a) ? this.blocks(a, b) : !!(await this.db.one('SELECT a FROM blocks WHERE a = ? AND b = ?', a, b)); }
  areFriends(a: string, b: string): boolean { return !!(this.friends.get(a)?.has(b) ?? this.friends.get(b)?.has(a)); }
  async friendsStored(a: string, b: string): Promise<boolean> { return this.friends.has(a) || this.friends.has(b) ? this.areFriends(a, b) : (await this.between(a, b))?.since != null; }
  /** Everyone who should hear that this one came or went. */
  friendsOf(id: string): string[] { return [...this.friends.get(id) ?? []]; }

  /** May `from` write to or invite `to`? */
  async mayReach(from: string, to: Account): Promise<boolean> {
    if (await this.blocksStored(to.id, from)) return false;
    const p = this.partyOf.get(from);
    return allows(to.privacy.messages, await this.friendsStored(to.id, from)) || (!!p && p === this.partyOf.get(to.id));
  }

  // --- Messages between friends --------------------------------------------------------

  private lastAt = 0;
  /** Keep what one wrote, for when the other looks. Only the latest of a pair stay. */
  async keep(from: string, to: string, text: string): Promise<void> {
    const pair = pairOf(from, to), at = this.lastAt = Math.max(Date.now(), this.lastAt + 1);
    await this.db.run('INSERT INTO messages (id, pair, from_account, to_account, text, at) VALUES (?, ?, ?, ?, ?, ?)', newId(), pair, from, to, text, at);
    await this.db.run('DELETE FROM messages WHERE pair = ? AND at <= (SELECT at FROM messages WHERE pair = ? ORDER BY at DESC LIMIT 1 OFFSET ?)', pair, pair, LIMITS.talk);
  }
  /** What two friends wrote, oldest first; `a` has now seen it. `fresh`: how much of theirs was new. */
  async talk(a: Account, b: Account): Promise<{ lines: TalkLine[]; fresh: number }> {
    const rows = await this.db.all<{ id: string; from_account: string; text: string; at: number; seen: number }>('SELECT id, from_account, text, at, seen FROM messages WHERE pair = ? ORDER BY at', pairOf(a.id, b.id));
    const news = rows.filter((r) => !r.seen && r.from_account !== a.id);
    if (news.length) await this.db.run('UPDATE messages SET seen = 1 WHERE pair = ? AND to_account = ? AND at <= ?', pairOf(a.id, b.id), a.id, news.at(-1)!.at);
    return { lines: rows.map((r) => ({ id: r.id, mine: r.from_account === a.id, text: r.text, at: r.at })), fresh: news.length };
  }

  // --- Friends ----------------------------------------------------------------------

  async ask(a: Account, b: Account): Promise<void> {
    if (a.id === b.id) refuse('bad', 'You cannot be your own friend here.');
    if (await this.blocksStored(a.id, b.id)) refuse('bad', `You have blocked ${b.tag}. Unblock them first.`);
    const r = await this.between(a.id, b.id);
    if (r?.since) return refuse('bad', `${b.tag} is your friend already.`);
    if (r && r.b === a.id) return this.accept(a, b);
    if (r) return refuse('bad', `You have asked ${b.tag} already.`);
    if ((await this.rows(a.id)).length >= LIMITS.friends) refuse('limit', 'Your friends list is full.');
    // Being blocked is not told: it looks as if they have not answered.
    if (await this.blocksStored(b.id, a.id)) return;
    if ((await this.rows(b.id)).length >= LIMITS.friends) refuse('limit', `The friends list of ${b.tag} is full.`);
    await this.db.run('INSERT INTO friends (a, b, asked) VALUES (?, ?, ?) ON CONFLICT (a, b) DO NOTHING', a.id, b.id, Date.now());
  }
  async accept(a: Account, b: Account): Promise<void> {
    const n = await this.db.run('UPDATE friends SET since = ? WHERE a = ? AND b = ? AND since IS NULL', Date.now(), b.id, a.id);
    if (!n) refuse('missing', `${b.tag} has not asked to be your friend.`);
    this.friends.get(a.id)?.add(b.id);
    this.friends.get(b.id)?.add(a.id);
  }
  /** Not friends any more, or a question turned down or taken back. */
  async part(a: Account, b: Account): Promise<void> {
    await this.db.run('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', a.id, b.id, b.id, a.id);
    this.friends.get(a.id)?.delete(b.id);
    this.friends.get(b.id)?.delete(a.id);
  }

  async block(a: Account, b: Account): Promise<void> {
    if (a.id === b.id) refuse('bad', 'You cannot block yourself.');
    await this.part(a, b);
    await this.db.run('INSERT INTO blocks (a, b) VALUES (?, ?) ON CONFLICT (a, b) DO NOTHING', a.id, b.id);
    await this.db.run('DELETE FROM invites WHERE to_account = ? AND from_account = ?', a.id, b.id);
    this.blocked.get(a.id)?.add(b.id);
  }
  async unblock(a: Account, b: Account): Promise<void> {
    await this.db.run('DELETE FROM blocks WHERE a = ? AND b = ?', a.id, b.id);
    this.blocked.get(a.id)?.delete(b.id);
  }

  // --- Invitations to servers -----------------------------------------------------------

  async invite(from: Account, to: Account, server: { id: string; name: string }): Promise<InviteInfo> {
    if (!(await this.mayReach(from.id, to))) refuse('denied', `${to.tag} cannot be invited by you. They may take invitations from friends only.`);
    await this.db.run('DELETE FROM invites WHERE to_account = ? AND server = ?', to.id, server.id);
    const id = newId(), at = Date.now();
    await this.db.run('INSERT INTO invites (id, to_account, from_account, server, at) VALUES (?, ?, ?, ?, ?)', id, to.id, from.id, server.id, at);
    return { id, from: from.username, fromTag: from.tag, kind: 'server', server, at };
  }
  /** What was offered, which is gone from the list from now on. */
  async answer(a: Account, id: unknown, yes: boolean): Promise<{ server?: string; from?: string }> {
    if (typeof id !== 'string') return refuse('missing', 'That invitation is gone.');
    const party = this.parties.get(id.replace(/^party:/, ''));
    if (id.startsWith('party:')) {
      const i = party?.invited.get(a.id);
      if (!party || !i) return refuse('missing', 'That party is over.');
      party.invited.delete(a.id);
      if (yes) { this.leaveParty(a.id); if (party.members.length >= LIMITS.party) refuse('full', 'That party is full.'); party.members.push(a.id); this.partyOf.set(a.id, party); }
      return { from: i.from };
    }
    const r = await this.db.one<{ server: string; from_account: string; at: number }>('SELECT server, from_account, at FROM invites WHERE id = ? AND to_account = ?', id, a.id);
    if (!r || r.at < Date.now() - INVITE_DAYS * DAY) return refuse('missing', 'That invitation is gone.');
    // Accepting makes one a member; that is for whoever lets people in.
    if (!yes) await this.db.run('DELETE FROM invites WHERE id = ?', id);
    return { server: r.server, from: r.from_account };
  }

  // --- Parties ---------------------------------------------------------------------------

  party(id: string): Party | undefined { return this.partyOf.get(id); }
  createParty(a: Account): Party {
    if (this.partyOf.has(a.id)) refuse('bad', 'You are in a party already.');
    const p: Party = { id: newId(), leader: a.id, members: [a.id], invited: new Map() };
    this.parties.set(p.id, p);
    this.partyOf.set(a.id, p);
    return p;
  }
  async inviteToParty(a: Account, to: Account): Promise<InviteInfo> {
    if (a.id === to.id) refuse('bad', 'You are in it already.');
    if (!(await this.mayReach(a.id, to))) refuse('denied', `${to.tag} cannot be invited by you. They may take invitations from friends only.`);
    if (!this.presence.online(to.id)) refuse('missing', `${to.tag} is not online.`);
    const p = this.partyOf.get(a.id) ?? this.createParty(a);
    if (p.members.includes(to.id)) refuse('bad', `${to.tag} is in your party already.`);
    if (p.members.length + p.invited.size >= LIMITS.party) refuse('full', `A party has ${LIMITS.party} members at most.`);
    const at = Date.now();
    p.invited.set(to.id, { from: a.id, at });
    return { id: `party:${p.id}`, from: a.username, fromTag: a.tag, kind: 'party', at };
  }
  /** Everyone who was in it, for telling them. */
  leaveParty(id: string): string[] {
    const p = this.partyOf.get(id);
    if (!p) return [];
    const were = [...p.members, ...p.invited.keys()];
    p.members = p.members.filter((m) => m !== id);
    this.partyOf.delete(id);
    if (p.leader === id && p.members.length) p.leader = p.members[0];
    // Alone and with nobody asked, it is no party.
    if (!p.members.length || (p.members.length === 1 && !p.invited.size)) { for (const m of p.members) this.partyOf.delete(m); this.parties.delete(p.id); }
    return were;
  }
  removeFromParty(a: Account, who: Account): string[] {
    const p = this.partyOf.get(a.id);
    if (!p || p.leader !== a.id) return refuse('denied', 'Only the leader of a party can do that.');
    if (p.invited.delete(who.id)) return [...p.members, who.id];
    if (!p.members.includes(who.id)) refuse('missing', `${who.tag} is not in your party.`);
    return this.leaveParty(who.id);
  }

  // --- What each is shown -----------------------------------------------------------------

  /** Where a friend is, if they let friends see it. */
  private seenAt(a: Account, friend: boolean): { online: boolean; server?: { id: string; name: string } } {
    if (!allows(a.privacy.presence, friend) || !this.presence.online(a.id)) return { online: false };
    return { online: true, server: this.presence.where(a.id) ?? undefined };
  }

  async state(a: Account): Promise<SocialState> {
    const friends: FriendInfo[] = [];
    for (const r of await this.rows(a.id)) {
      const o = await this.accounts.byId(r.a === a.id ? r.b : r.a);
      if (!o) continue;
      if (r.since === null) friends.push({ username: o.username, tag: o.tag, online: false, status: r.a === a.id ? 'asked' : 'asks' });
      else friends.push({ username: o.username, tag: o.tag, status: 'friend', ...this.seenAt(o, true), ...(allows(o.privacy.profile, true) && o.lastPlayed ? { lastPlayed: o.lastPlayed } : {}) });
    }
    const rank = (f: FriendInfo) => (f.status === 'asks' ? 0 : f.online ? 1 : f.status === 'friend' ? 2 : 3);
    friends.sort((x, y) => rank(x) - rank(y) || x.tag.localeCompare(y.tag));
    const blocked: string[] = [];
    for (const b of this.blocked.get(a.id) ?? []) { const o = await this.accounts.byId(b); if (o) blocked.push(o.username); }
    const invites: InviteInfo[] = [];
    for (const r of await this.db.all<{ id: string; from_account: string; server: string; at: number; name: string }>(
      'SELECT i.id, i.from_account, i.server, i.at, s.name FROM invites i JOIN servers s ON s.id = i.server WHERE i.to_account = ? AND i.at > ? ORDER BY i.at DESC LIMIT 50', a.id, Date.now() - INVITE_DAYS * DAY)) {
      const f = await this.accounts.byId(r.from_account);
      if (f) invites.push({ id: r.id, from: f.username, fromTag: f.tag, kind: 'server', server: { id: r.server, name: r.name }, at: r.at });
    }
    for (const p of this.parties.values()) {
      const i = p.invited.get(a.id), f = i && await this.accounts.byId(i.from);
      if (!i || !f) continue;
      if (i.at < Date.now() - PARTY_INVITE_MS) p.invited.delete(a.id); else invites.unshift({ id: `party:${p.id}`, from: f.username, fromTag: f.tag, kind: 'party', at: i.at });
    }
    let party: PartyInfo | null = null;
    const p = this.partyOf.get(a.id);
    if (p) {
      party = { leader: '', members: [], invited: [] };
      for (const m of p.members) {
        const o = await this.accounts.byId(m);
        if (!o) continue;
        if (m === p.leader) party.leader = o.username;
        // Being in a party together is leave enough to see whether they are there; the server only as they allow friends.
        party.members.push({ username: o.username, tag: o.tag, online: this.presence.online(m), server: m === a.id ? this.presence.where(m) ?? undefined : o.privacy.presence === 'nobody' ? undefined : this.presence.where(m) ?? undefined });
      }
      for (const i of p.invited.keys()) { const o = await this.accounts.byId(i); if (o) party.invited.push(o.username); }
    }
    const unread: Record<string, number> = {};
    for (const r of await this.db.all<{ from_account: string; n: number }>('SELECT from_account, COUNT(*) AS n FROM messages WHERE to_account = ? AND seen = 0 GROUP BY from_account', a.id)) {
      const o = await this.friendsStored(a.id, r.from_account) && await this.accounts.byId(r.from_account);
      if (o) unread[o.username] = Number(r.n);
    }
    return { friends, blocked, party, invites, unread };
  }

  async sweep(): Promise<void> { await this.db.run('DELETE FROM invites WHERE at < ?', Date.now() - INVITE_DAYS * DAY); }
}
