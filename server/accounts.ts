import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import {
  DEFAULT_OUTFIT, DEFAULT_PRIVACY, HAIRS, LIMITS, SHIRTS, SKINS, noTotals,
  type Audience, type Outfit, type OwnProfile, type PlayerTotals, type Privacy, type PublicProfile,
} from '../src/net/wire';
import type { Db } from './db';
import { clean, decent } from './filter';
import { packSkin, unpackSkin } from '../src/skin/pack';
import { Buckets, isPlain, newId, oneOf, refuse, tidy } from './util';

/**
 * Who people are. Nothing is asked for but a name and a password: no email,
 * no age, no phone. Passwords are kept only as salted scrypt hashes, and
 * session tokens and recovery codes only as hashes too, so that even the
 * whole database gives nobody a way in.
 */
export interface Account {
  id: string;
  username: string;
  tag: string;
  bio: string;
  outfit: Outfit;
  privacy: Privacy;
  filter: boolean;
  totals: PlayerTotals;
  created: number;
  lastPlayed: number | null;
}

interface AccountRow {
  id: string; username: string; tag: string; pass: string; recovery: string; bio: string; outfit: string; privacy: string; filter: number; totals: string; created: number; last_played: number | null;
}

export const DAY = 86_400_000;
const SESSION_DAYS = 30, MAX_SESSIONS = 10;
const RESERVED = /^(admin|administrator|moderator|mod|system|server|owner|staff|support|blockbound|everyone|here|null|undefined|you|console)$/i;
const COMMON = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', '11111111', '00000000', 'qwertyui', 'qwerty123', 'qwertyuiop', 'abcdefgh', 'iloveyou', 'minecraft', 'minecraft1', 'blockbound', 'letmein1', 'sunshine', 'football', 'princess', 'baseball', 'asdfghjk']);

// scrypt with 16 MB and about 50 ms on one ordinary core; at most two at a time, so logins cannot crowd the game out.
const COST = { N: 16384, r: 8, p: 1 } as const;
let hashing = 0;
const waiting: (() => void)[] = [];
async function stretch(password: string, salt: Buffer): Promise<Buffer> {
  if (hashing >= 2) {
    if (waiting.length > 50) refuse('busy', 'The server is busy. Try again in a moment.');
    await new Promise<void>((go) => waiting.push(go));
  }
  hashing++;
  try {
    return await new Promise((done, fail) => scrypt(password.normalize('NFKC'), salt, 32, COST, (e, k) => (e ? fail(e) : done(k))));
  } finally {
    hashing--;
    waiting.shift()?.();
  }
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `s1$${salt.toString('base64')}$${(await stretch(password, salt)).toString('base64')}`;
}
export async function matches(password: string, stored: string): Promise<boolean> {
  const [, salt, key] = stored.split('$'), want = Buffer.from(key ?? '', 'base64'), got = await stretch(password, Buffer.from(salt ?? '', 'base64'));
  return want.length === got.length && timingSafeEqual(want, got);
}
/** Tokens are long and random: one round of hashing is enough for them. */
const digest = (secret: string) => createHash('sha256').update(secret).digest('base64url');

/** Letters and digits that cannot be mistaken for one another, 100 bits of them. */
function recoveryCode(): string {
  const abc = 'ABCDEFGHJKMNPQRSTVWXYZ23456789', b = randomBytes(40);
  let s = '';
  for (let i = 0; i < b.length && s.length < 20; i++) if (b[i] < 240) s += abc[b[i] % 30];
  return s.replace(/(.{5})(?=.)/g, '$1-');
}
const plainCode = (v: unknown) => (typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '') : '');

const parse = <T>(s: string, or: T): T => { try { return { ...or, ...JSON.parse(s) }; } catch { return or; } };
const fromRow = (r: AccountRow): Account => ({
  id: r.id, username: r.username, tag: r.tag, bio: r.bio, outfit: parse(r.outfit, DEFAULT_OUTFIT), privacy: parse(r.privacy, DEFAULT_PRIVACY),
  filter: Number(r.filter) !== 0, totals: parse(r.totals, noTotals()), created: r.created, lastPlayed: r.last_played,
});

const AUDIENCES: readonly Audience[] = ['everyone', 'friends', 'nobody'];
export const nameKey = (name: string) => name.toLowerCase();

export interface Entry { account: Account; token: string; recovery?: string }

export class Accounts {
  /** Those in use, so that everyone sees the same one. */
  private cache = new Map<string, Account>();
  private signups = new Buckets(6, 6 / 3600);
  private guesses = new Buckets(12, 12 / 900);
  private guessesAt = new Buckets(40, 40 / 900);

  constructor(private db: Db, opts: { signupsPerHour?: number } = {}) {
    if (opts.signupsPerHour) this.signups = new Buckets(opts.signupsPerHour, opts.signupsPerHour / 3600);
  }

  /** Is there a way in at all? A name to compare against when there is no such account, so that both take as long. */
  private nobody = hashPassword(randomBytes(16).toString('hex'));

  private keep(r: AccountRow): Account {
    let a = this.cache.get(r.id);
    if (!a) this.cache.set(r.id, a = fromRow(r));
    return a;
  }
  /** How many connections use an account: one, or for a moment two when its player logs in somewhere else. */
  private users = new Map<string, number>();
  hold(a: Account): void { this.cache.set(a.id, a); this.users.set(a.id, (this.users.get(a.id) ?? 0) + 1); }
  /** Its connection is gone. It stays in memory a while: whoever comes straight back, or is looked up, has the same account, with all that was counted. */
  release(a: Account): void {
    const left = (this.users.get(a.id) ?? 1) - 1;
    if (left > 0) { this.users.set(a.id, left); return; }
    this.users.delete(a.id);
    this.saveTotals(a).catch((e) => console.error('Statistics could not be saved:', e));
    setTimeout(() => { if (!this.users.has(a.id) && this.cache.get(a.id) === a) this.cache.delete(a.id); }, 60_000).unref();
  }

  async byId(id: string): Promise<Account | null> {
    const a = this.cache.get(id);
    if (a) return a;
    const r = await this.db.one<AccountRow>('SELECT * FROM accounts WHERE id = ?', id);
    return r ? this.cache.get(id) ?? fromRow(r) : null;
  }
  async byName(name: unknown): Promise<Account> {
    const key = typeof name === 'string' ? nameKey(name.trim().replace(/^@/, '')) : '';
    const r = key && key.length <= LIMITS.username.max ? await this.db.one<AccountRow>('SELECT * FROM accounts WHERE name_key = ?', key) : undefined;
    if (!r) return refuse('missing', `There is no player called "${tidy(name, LIMITS.username.max)}".`);
    return this.cache.get(r.id) ?? fromRow(r);
  }

  private checkPassword(password: unknown, username: string): string {
    const { min, max } = LIMITS.password;
    if (typeof password !== 'string' || [...password].length < min) return refuse('bad', `Passwords need at least ${min} characters.`);
    if (password.length > max) return refuse('bad', `Passwords can have at most ${max} characters.`);
    if (COMMON.has(password.toLowerCase()) || nameKey(password) === nameKey(username) || /^(.)\1+$/.test(password)) return refuse('bad', 'That password is too easy to guess.');
    return password;
  }

  private async checkTag(v: unknown, own: { id?: string; username: string }): Promise<string> {
    const tag = tidy(v, LIMITS.tag.max) || own.username;
    if (!decent(tag)) refuse('bad', 'That gamer tag is not allowed.');
    if (RESERVED.test(tag)) refuse('bad', 'That gamer tag is reserved.');
    // Nobody goes by the username of somebody else.
    const r = await this.db.one<{ id: string }>('SELECT id FROM accounts WHERE name_key = ?', nameKey(tag).replace(/\s/g, ''));
    if (r && r.id !== own.id) refuse('taken', 'That gamer tag is the username of another player.');
    return tag;
  }

  async signUp(d: Record<string, unknown>, ip: string): Promise<Entry> {
    const name = typeof d.username === 'string' ? d.username.trim() : '', { min, max } = LIMITS.username;
    if (name.length < min || name.length > max) refuse('bad', `Usernames have ${min} to ${max} characters.`);
    if (!/^[A-Za-z0-9_]+$/.test(name)) refuse('bad', 'Usernames can have letters, digits and _ only.');
    if (RESERVED.test(name) || !decent(name)) refuse('bad', 'That username is not allowed.');
    const password = this.checkPassword(d.password, name);
    if (await this.db.one('SELECT id FROM accounts WHERE name_key = ?', nameKey(name))) refuse('taken', 'That username is taken.');
    const tag = await this.checkTag(d.tag, { username: name });
    if (!this.signups.take(ip)) refuse('slow', 'Too many new accounts from your network. Try again later.');
    const id = newId(), code = recoveryCode(), pass = await hashPassword(password), now = Date.now();
    try {
      await this.db.run('INSERT INTO accounts (id, username, name_key, tag, pass, recovery, outfit, privacy, filter, totals, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)',
        id, name, nameKey(name), tag, pass, digest(plainCode(code)), JSON.stringify(DEFAULT_OUTFIT), JSON.stringify(DEFAULT_PRIVACY), JSON.stringify(noTotals()), now);
    } catch (e) {
      // Two of the same name at the same moment: the database lets one in.
      if (await this.db.one('SELECT id FROM accounts WHERE name_key = ?', nameKey(name))) refuse('taken', 'That username is taken.');
      throw e;
    }
    const r = await this.db.one<AccountRow>('SELECT * FROM accounts WHERE id = ?', id);
    return { account: this.keep(r!), token: await this.newSession(id), recovery: code };
  }

  private async newSession(account: string): Promise<string> {
    const token = randomBytes(32).toString('base64url'), now = Date.now();
    await this.db.run('INSERT INTO sessions (hash, account, created, used, expires) VALUES (?, ?, ?, ?, ?)', digest(token), account, now, now, now + SESSION_DAYS * DAY);
    const all = await this.db.all<{ hash: string }>('SELECT hash FROM sessions WHERE account = ? ORDER BY used DESC', account);
    for (const s of all.slice(MAX_SESSIONS)) await this.db.run('DELETE FROM sessions WHERE hash = ?', s.hash);
    return token;
  }

  private guess(key: string, ip: string): void {
    if (!this.guesses.take(`${ip}|${key}`) || !this.guessesAt.take(ip)) refuse('slow', 'Too many tries. Wait a few minutes and try again.');
  }

  async logIn(d: Record<string, unknown>, ip: string): Promise<Entry> {
    const key = typeof d.username === 'string' ? nameKey(d.username.trim()) : '', password = typeof d.password === 'string' ? d.password.slice(0, LIMITS.password.max) : '';
    this.guess(key.slice(0, 32), ip);
    const r = await this.db.one<AccountRow>('SELECT * FROM accounts WHERE name_key = ?', key);
    const ok = await matches(password, r?.pass ?? await this.nobody);
    if (!r || !ok) return refuse('auth', 'Wrong username or password.');
    return { account: this.keep(r), token: await this.newSession(r.id) };
  }

  /** Come back with the token from last time. */
  async resume(token: unknown): Promise<Entry> {
    if (typeof token !== 'string' || token.length > 100) return refuse('auth', 'Please log in again.');
    const now = Date.now(), s = await this.db.one<{ hash: string; account: string; expires: number; used: number }>('SELECT * FROM sessions WHERE hash = ?', digest(token));
    const r = s && s.expires > now ? await this.db.one<AccountRow>('SELECT * FROM accounts WHERE id = ?', s.account) : undefined;
    if (!r || !s) return refuse('auth', 'You have been logged out. Please log in again.');
    if (now - s.used > 3_600_000) await this.db.run('UPDATE sessions SET used = ?, expires = ? WHERE hash = ?', now, now + SESSION_DAYS * DAY, s.hash);
    return { account: this.keep(r), token };
  }

  async logOut(token: unknown): Promise<void> { if (typeof token === 'string') await this.db.run('DELETE FROM sessions WHERE hash = ?', digest(token)); }

  /** A forgotten password: the code shown when the account was made lets its owner choose another. */
  async recover(d: Record<string, unknown>, ip: string): Promise<Entry> {
    const key = typeof d.username === 'string' ? nameKey(d.username.trim()) : '';
    this.guess(key.slice(0, 32), ip);
    const r = await this.db.one<AccountRow>('SELECT * FROM accounts WHERE name_key = ?', key);
    const got = Buffer.from(digest(plainCode(d.code))), want = Buffer.from(r?.recovery ?? digest('-'));
    if (!r || got.length !== want.length || !timingSafeEqual(got, want)) return refuse('auth', 'Wrong username or recovery code.');
    const code = recoveryCode(), pass = await hashPassword(this.checkPassword(d.password, r.username));
    await this.db.run('UPDATE accounts SET pass = ?, recovery = ? WHERE id = ?', pass, digest(plainCode(code)), r.id);
    await this.db.run('DELETE FROM sessions WHERE account = ?', r.id);
    return { account: this.keep(r), token: await this.newSession(r.id), recovery: code };
  }

  private async confirm(a: Account, password: unknown, ip: string): Promise<void> {
    this.guess(nameKey(a.username), ip);
    const r = await this.db.one<{ pass: string }>('SELECT pass FROM accounts WHERE id = ?', a.id);
    if (!r || typeof password !== 'string' || !(await matches(password.slice(0, LIMITS.password.max), r.pass))) refuse('auth', 'That is not your password.');
  }

  /** Every other device is logged out. */
  async changePassword(a: Account, d: Record<string, unknown>, ip: string): Promise<string> {
    await this.confirm(a, d.old, ip);
    await this.db.run('UPDATE accounts SET pass = ? WHERE id = ?', await hashPassword(this.checkPassword(d.password, a.username)), a.id);
    await this.db.run('DELETE FROM sessions WHERE account = ?', a.id);
    return this.newSession(a.id);
  }

  /** Gone for good, with everything that says who it was. (What servers it owned is for the caller to end first.) */
  async remove(a: Account, password: unknown, ip: string, first: () => Promise<void>): Promise<void> {
    await this.confirm(a, password, ip);
    await first();
    await this.db.tx(async (q) => {
      for (const [table, ...columns] of [['sessions', 'account'], ['skins', 'account'], ['players', 'account'], ['members', 'account'], ['friends', 'a', 'b'], ['blocks', 'a', 'b'], ['invites', 'to_account', 'from_account'], ['messages', 'to_account', 'from_account'], ['reports', 'by_account']]) {
        for (const c of columns) await q.run(`DELETE FROM ${table} WHERE ${c} = ?`, a.id);
      }
      await q.run('DELETE FROM accounts WHERE id = ?', a.id);
    });
    this.cache.delete(a.id);
  }

  async editProfile(a: Account, d: Record<string, unknown>): Promise<void> {
    if (d.tag !== undefined) a.tag = await this.checkTag(d.tag, a);
    if (d.bio !== undefined) {
      const bio = tidy(d.bio, LIMITS.bio);
      if (clean(bio) !== bio) refuse('bad', 'Please keep your profile friendly.');
      a.bio = bio;
    }
    if (isPlain(d.outfit)) a.outfit = { shirt: oneOf(d.outfit.shirt, SHIRTS, a.outfit.shirt), hair: oneOf(d.outfit.hair, HAIRS, a.outfit.hair), skin: oneOf(d.outfit.skin, SKINS, a.outfit.skin), ...(a.outfit.own ? { own: a.outfit.own } : {}) };
    if (isPlain(d.privacy)) for (const k of ['profile', 'presence', 'messages'] as const) a.privacy[k] = oneOf(d.privacy[k], AUDIENCES, a.privacy[k]);
    if (typeof d.filter === 'boolean') a.filter = d.filter;
    await this.db.run('UPDATE accounts SET tag = ?, bio = ?, outfit = ?, privacy = ?, filter = ? WHERE id = ?', a.tag, a.bio, JSON.stringify(a.outfit), JSON.stringify(a.privacy), a.filter ? 1 : 0, a.id);
  }

  /** Put on a skin of one's own, or take it off. What is kept is made anew from its pixels, never what was sent. */
  async wearSkin(a: Account, d: Record<string, unknown>): Promise<void> {
    let own: { id: string; slim: boolean; data: string } | null = null;
    if (d.data !== null) {
      const skin = unpackSkin(d.data, d.slim === true);
      if (!skin) return refuse('bad', 'That is not a skin.');
      own = { id: createHash('sha256').update(skin.slim ? 'slim' : 'wide').update(skin.px).digest('hex').slice(0, 32), slim: skin.slim, data: packSkin(skin) };
    }
    const outfit = { ...a.outfit, own: { id: own?.id ?? null, at: Math.max(Date.now(), (a.outfit.own?.at ?? 0) + 1) } };
    await this.db.tx(async (q) => {
      await q.run('DELETE FROM skins WHERE account = ?', a.id);
      if (own) await q.run('INSERT INTO skins (account, id, slim, data) VALUES (?, ?, ?, ?)', a.id, own.id, own.slim ? 1 : 0, own.data);
      await q.run('UPDATE accounts SET outfit = ? WHERE id = ?', JSON.stringify(outfit), a.id);
    });
    a.outfit = outfit;
  }
  /** Logging in: is the skin they are said to wear really here? What is not is not said any more, so that the page that has it sends it again. */
  async mendSkin(a: Account): Promise<void> {
    const { own, ...rest } = a.outfit;
    if (!own?.id) return;
    const r = await this.db.one<{ id: string }>('SELECT id FROM skins WHERE account = ?', a.id);
    if (r?.id === own.id || a.outfit.own !== own) return;
    a.outfit = r ? { ...rest, own: { id: r.id, at: own.at } } : rest;
    await this.db.run('UPDATE accounts SET outfit = ? WHERE id = ?', JSON.stringify(a.outfit), a.id);
  }
  async skin(id: unknown): Promise<{ data: string; slim: boolean }> {
    const r = typeof id === 'string' ? await this.db.one<{ data: string; slim: number }>('SELECT data, slim FROM skins WHERE id = ? LIMIT 1', id) : undefined;
    return r ? { data: r.data, slim: !!r.slim } : refuse('missing', 'Nobody wears that skin any more.');
  }

  async saveTotals(a: Account): Promise<void> {
    await this.db.run('UPDATE accounts SET totals = ?, last_played = ? WHERE id = ?', JSON.stringify(a.totals), a.lastPlayed, a.id);
  }

  own(a: Account): OwnProfile {
    return { username: a.username, tag: a.tag, bio: a.bio, outfit: a.outfit, created: a.created, lastPlayed: a.lastPlayed ?? undefined, stats: a.totals, privacy: a.privacy, filter: a.filter };
  }
  /** What somebody else sees: the rest only if its owner lets them. */
  seen(a: Account, friend: boolean): PublicProfile {
    const p: PublicProfile = { username: a.username, tag: a.tag, bio: a.bio, outfit: a.outfit, created: a.created };
    if (allows(a.privacy.profile, friend)) { p.stats = a.totals; p.lastPlayed = a.lastPlayed ?? undefined; }
    return p;
  }

  /** Forget sessions that ran out. */
  async sweep(): Promise<void> { await this.db.run('DELETE FROM sessions WHERE expires < ?', Date.now()); }
}

export const allows = (who: Audience, friend: boolean): boolean => who === 'everyone' || (who === 'friends' && friend);
