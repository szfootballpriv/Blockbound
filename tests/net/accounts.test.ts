import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDb } from '../../server/db';
import { Hub } from '../../server/hub';
import { Connection } from '../../src/net/connection';
import { CLOSE_REPLACED, type OwnProfile, type PublicProfile } from '../../src/net/wire';
import { refusal, testApp } from './app';
import { NetPlayer, until } from './player';

let app: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { app = await testApp(); });
afterAll(() => app.stop());

describe('accounts', () => {
  it('sign up, log out, log in and come back with a token', async () => {
    const a = await NetPlayer.signUp(app.url, 'Nora');
    expect(a.me).toMatchObject({ username: 'Nora', tag: 'Nora', stats: { joins: 0, deaths: 0 } });
    expect(a.recovery).toMatch(/^([A-Z0-9]{5}-){3}[A-Z0-9]{5}$/);
    const b = await a.again(app.url);
    expect(b.me.username).toBe('Nora');
    await until(() => a.closed, 2000, 'the first connection to end');
    expect(a.closed!.code).toBe(CLOSE_REPLACED);
    await b.ask('logout');
    await until(() => b.closed);
    expect(await refusal(b.again(app.url))).toBe('auth'); // the token is worth nothing now
    const c = await Connection.to(app.url);
    expect(await refusal(c.ask('login', { username: 'nora', password: 'wrong-password' }))).toBe('auth');
    expect(await refusal(c.ask('login', { username: 'nobody-here', password: 'wrong-password' }))).toBe('auth');
    const r = await c.ask<{ me: OwnProfile }>('login', { username: 'NORA', password: 'Nora-secret-1' });
    expect(r.me.username).toBe('Nora');
    c.close();
  });

  it('names are unique whatever their case, and have to be decent; passwords have to be some good', async () => {
    const c = await Connection.to(app.url), up = (username: string, password = 'a-long-password', more = {}) => refusal(c.ask('signup', { username, password, ...more }));
    expect(await up('NoRa')).toBe('taken');
    for (const n of ['ab', 'seventeen_letters', 'with space', 'emoji😀x', 'admin', 'Sh1tHead', 'x\u0000yz', '']) expect(await up(n), n).toBe('bad');
    for (const p of ['short', 'password', '12345678', 'aaaaaaaaaaa', 'x'.repeat(200), 'Fresh_Name']) expect(await up('Fresh_Name', p), p).toBe('bad');
    expect(await up('Fresh_Name', 'a-long-password', { tag: 'nora' })).toBe('taken'); // nobody goes by someone else's name
    expect(await up('Fresh_Name')).toBe(null);
    c.close();
  });

  it('two of the same name at the same moment: one gets it', async () => {
    const cs = await Promise.all([1, 2, 3].map(() => Connection.to(app.url)));
    const r = await Promise.all(cs.map((c) => refusal(c.ask('signup', { username: 'Twin', password: 'a-long-password' }))));
    expect(r.filter((x) => x === null)).toHaveLength(1);
    expect(r.filter((x) => x === 'taken')).toHaveLength(2);
    cs.forEach((c) => c.close());
  });

  it('a forgotten password is replaced with the recovery code, once, and every device is logged out', async () => {
    const a = await NetPlayer.signUp(app.url, 'Rosa'), c = await Connection.to(app.url);
    expect(await refusal(c.ask('recover', { username: 'Rosa', code: 'AAAAA-AAAAA-AAAAA-AAAAA', password: 'the-new-password' }))).toBe('auth');
    const r = await c.ask<{ recovery: string; token: string }>('recover', { username: 'rosa', code: a.recovery.toLowerCase(), password: 'the-new-password' });
    expect(r.recovery).not.toBe(a.recovery);
    c.close();
    const d = await Connection.to(app.url);
    expect(await refusal(d.ask('recover', { username: 'Rosa', code: a.recovery, password: 'yet-another-one' }))).toBe('auth');
    expect(await refusal(d.ask('login', { username: 'Rosa', password: 'Rosa-secret-1' }))).toBe('auth');
    expect(await refusal(d.ask('login', { username: 'Rosa', password: 'the-new-password' }))).toBe(null);
    d.close();
  });

  it('changing the password needs the old one and ends other sessions', async () => {
    const a = await NetPlayer.signUp(app.url, 'Petra');
    expect(await refusal(a.ask('password', { old: 'not-it-at-all', password: 'brand-new-pass' }))).toBe('auth');
    const { token } = await a.ask('password', { old: 'Petra-secret-1', password: 'brand-new-pass' });
    expect(await refusal(a.again(app.url))).toBe('auth');
    a.token = token;
    expect((await a.again(app.url)).me.username).toBe('Petra');
  });

  it('profiles: tag, bio, clothes; and others see only what they may', async () => {
    const a = await NetPlayer.signUp(app.url, 'Vera'), b = await NetPlayer.signUp(app.url, 'Will');
    const me = await a.ask<OwnProfile>('profile', { tag: 'Vera the Builder', bio: 'I like  towers.\u200b', outfit: { shirt: 'purple', hair: 'red', skin: 'nonsense' } });
    expect(me).toMatchObject({ tag: 'Vera the Builder', bio: 'I like towers.', outfit: { shirt: 'purple', hair: 'red', skin: 'tan' } });
    expect(await refusal(a.ask('profile', { tag: 'Will' }))).toBe('taken');
    const seen = await b.ask<PublicProfile>('player', { username: 'vera' });
    expect(seen).toMatchObject({ username: 'Vera', tag: 'Vera the Builder' });
    expect(seen.stats).toBeUndefined();
    expect(JSON.stringify(seen)).not.toMatch(/pass|hash|token|recovery|"id"/);
    await a.ask('profile', { privacy: { profile: 'everyone' } });
    expect((await b.ask<PublicProfile>('player', { username: 'vera' })).stats).toBeDefined();
    a.close(); b.close();
  });

  it('nothing in the database is a password, a token or a code', async () => {
    const a = await NetPlayer.signUp(app.url, 'Secret_Keeper', 'very-hidden-words-9');
    const db = (app.hub as unknown as { db: { all(q: string): Promise<Record<string, unknown>[]> } }).db;
    const all = JSON.stringify([await db.all('SELECT * FROM accounts'), await db.all('SELECT * FROM sessions')]);
    for (const s of ['very-hidden-words-9', a.token, a.recovery, a.recovery.replace(/-/g, '')]) expect(all).not.toContain(s);
    a.close();
  });

  it('guessing is slowed down', async () => {
    await NetPlayer.signUp(app.url, 'Target').then((t) => t.close());
    const c = await Connection.to(app.url), r: (string | null)[] = [];
    for (let i = 0; i < 16; i++) r.push(await refusal(c.ask('login', { username: 'Target', password: `guess-${i}` })));
    expect(r.slice(0, 12).every((x) => x === 'auth')).toBe(true);
    expect(r.slice(13).every((x) => x === 'slow')).toBe(true);
    c.close();
  });

  it('a deleted account is gone with its servers and worlds', async () => {
    const a = await NetPlayer.signUp(app.url, 'Leaving'), b = await NetPlayer.signUp(app.url, 'Staying');
    const s = await a.ask('createServer', { name: 'Soon gone', visibility: 'public', rules: { difficulty: 'peaceful' } });
    await b.join(s.id, { view: 2 });
    expect(await refusal(a.ask('deleteAccount', { password: 'nope-nope-nope' }))).toBe('auth');
    await a.ask('deleteAccount', { password: 'Leaving-secret-1' });
    await until(() => b.notice('left').length);
    expect(await refusal(b.ask('player', { username: 'Leaving' }))).toBe('missing');
    expect(await refusal(b.ask('server', { id: s.id }))).toBe('missing');
    b.close();
  });

  it('without logging in there is nothing to be had', async () => {
    const c = await Connection.to(app.url);
    expect(await refusal(c.ask('servers'))).toBe('auth');
    expect(await refusal(c.ask('constructor'))).toBe('auth');
    c.close();
    const a = await NetPlayer.signUp(app.url, 'Prober');
    for (const op of ['constructor', '__proto__', 'toString', 'nonsense']) expect(await refusal(a.ask(op))).toBe('bad');
    a.close();
  });

  it('signing up is limited for each address', async () => {
    const hub = new Hub(await openDb(':memory:'), { signupsPerHour: 3 }), r: (string | null)[] = [];
    for (let i = 0; i < 5; i++) r.push(await refusal(hub.enter('signup', { username: `Many_${i}`, password: 'a-long-password' }, '1.2.3.4')));
    expect(r).toEqual([null, null, null, 'slow', 'slow']);
    expect(await refusal(hub.enter('signup', { username: 'Other_1', password: 'a-long-password' }, '5.6.7.8'))).toBe(null);
    await hub.shutdown();
  });
});
