import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { OwnProfile, PublicProfile } from '../../src/net/wire';
import { NetError } from '../../src/net/connection';
import { NetSkins } from '../../src/net/skins';
import type { Online } from '../../src/net/Online';
import { packSkin, unpackSkin } from '../../src/skin/pack';
import { SKIN_BYTES, sameSkin, tidySkin, type Skin } from '../../src/skin/skin';
import { Wardrobe } from '../../src/skin/wardrobe';
import { refusal, testApp } from './app';
import { NetPlayer } from './player';

let app: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { app = await testApp(); });
afterAll(() => app.stop());

let n = 1;
const skin = (slim = false): Skin => { n++; return tidySkin({ px: Uint8Array.from({ length: SKIN_BYTES }, (_, i) => (i % 4 === 3 ? 255 : (i * n) % 251)), slim }); };
const rows = (q: string) => (app.hub as unknown as { db: { all(q: string): Promise<Record<string, unknown>[]> } }).db.all(q);

describe('skins on the server', () => {
  it('one puts it on, everyone can see it, and it is the same to the last pixel', async () => {
    const a = await NetPlayer.signUp(app.url, 'Skye'), b = await NetPlayer.signUp(app.url, 'Moss'), s = skin(true);
    const me = await a.ask<OwnProfile>('skin', { data: packSkin(s), slim: true }), own = me.outfit.own!;
    expect(own.id).toMatch(/^[0-9a-f]{32}$/);
    expect((await b.ask<PublicProfile>('player', { username: 'Skye' })).outfit.own).toEqual(own);
    const r = await b.ask<{ data: string; slim: boolean }>('skinOf', { id: own.id });
    expect(r.slim).toBe(true);
    expect(sameSkin(unpackSkin(r.data, r.slim)!, s)).toBe(true);
    // Editing the rest of the profile leaves it on, and nobody can put a name of another in by the way.
    expect((await a.ask<OwnProfile>('profile', { outfit: { shirt: 'red', own: { id: 'made-up', at: 1 } } })).outfit).toMatchObject({ shirt: 'red', own });
    expect((await a.again(app.url)).me.outfit.own).toEqual(own);
    a.close(); b.close();
  });

  it('nothing else gets in: not junk, not a bomb, not what hides in the corners', async () => {
    const a = await NetPlayer.signUp(app.url, 'Prod');
    for (const data of [undefined, 7, 'xx', '', {}, 'A'.repeat(30_000)]) expect(await refusal(a.ask('skin', { data })), String(data).slice(0, 20)).toBe('bad');
    expect((await a.again(app.url)).me.outfit.own).toBeUndefined();
    const b = await NetPlayer.signUp(app.url, 'Prod_Two'), px = new Uint8Array(SKIN_BYTES).fill(77);
    const { data } = await b.ask('skinOf', { id: (await b.ask<OwnProfile>('skin', { data: packSkin({ px, slim: false }) })).outfit.own!.id });
    const got = unpackSkin(data, false)!;
    expect([...got.px.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
    expect(got.px[(8 * 64 + 8) * 4 + 3]).toBe(255);
    expect(await refusal(b.ask('skinOf', { id: 'nope' }))).toBe('missing');
    expect(await refusal(b.ask('skinOf', { id: { a: 1 } }))).toBe('missing');
    b.close();
  });

  it('is replaced, taken off and gone with the account', async () => {
    const a = await NetPlayer.signUp(app.url, 'Shed'), one = (await a.ask<OwnProfile>('skin', { data: packSkin(skin()) })).outfit.own!.id, two = (await a.ask<OwnProfile>('skin', { data: packSkin(skin()) })).outfit.own!.id;
    expect(two).not.toBe(one);
    expect(await refusal(a.ask('skinOf', { id: one }))).toBe('missing');
    expect((await a.ask<OwnProfile>('skin', { data: null })).outfit.own!.id).toBeNull();
    expect(await refusal(a.ask('skinOf', { id: two }))).toBe('missing');
    await a.ask('skin', { data: packSkin(skin()) });
    const before = (await rows('SELECT account FROM skins')).length;
    await a.ask('deleteAccount', { password: 'Shed-secret-1' });
    expect(await rows('SELECT account FROM skins')).toHaveLength(before - 1);
  });

  it('changing it over and over is slowed down', async () => {
    const a = await NetPlayer.signUp(app.url, 'Flick'), s = packSkin(skin());
    let slow = 0;
    for (let i = 0; i < 12; i++) if (await refusal(a.ask('skin', { data: s })) === 'slow') slow++;
    expect(slow).toBeGreaterThanOrEqual(3);
    a.close();
  });

  it('other players in the world are told of it, and again when it changes', async () => {
    const a = await NetPlayer.signUp(app.url, 'Wendy'), b = await NetPlayer.signUp(app.url, 'Xavi');
    const { id } = await a.ask('createServer', { name: 'Dressing Room', visibility: 'public', rules: { mode: 'creative', difficulty: 'peaceful' } });
    await a.join(id); await b.join(id);
    const own = (await a.ask<OwnProfile>('skin', { data: packSkin(skin()) })).outfit.own!;
    const last = () => (b as unknown as { got: { t: string; player: { name: string; outfit?: { own?: unknown } } }[] }).got.filter((m) => m.t === 'playerAdd').reverse().find((m) => m.player.name === 'Wendy')?.player.outfit?.own;
    for (let i = 0; i < 60 && (last() as { id?: string } | undefined)?.id !== own.id; i++) await new Promise((r) => setTimeout(r, 50));
    expect(last()).toEqual(own);
    a.close(); b.close();
  });
});

describe('the same skin on every device', () => {
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  const device = (p: NetPlayer) => {
    const online = { me: p.me, loggedIn: true, ask: (op: string, d: unknown) => p.ask(op, d), changed(me: OwnProfile) { this.me = me; } }, w = new Wardrobe(memory());
    return { online, w, net: new NetSkins(online as unknown as Online, w) };
  };
  it('what was put on last counts, whichever device it was', async () => {
    const p = await NetPlayer.signUp(app.url, 'Two_Homes'), a = device(p), s = skin(true);
    a.w.wear(a.w.keep(s, 'First').id);
    await a.net.sync();
    expect(a.w.worn!.net).toBe(a.online.me.outfit.own!.id);
    // A new device gets it on logging in.
    const q = await p.again(app.url), b = device(q);
    await b.net.sync();
    expect(b.w.list).toHaveLength(1);
    expect(sameSkin(b.w.wornSkin!, s)).toBe(true);
    await b.net.sync();
    expect(b.w.list).toHaveLength(1);
    // Taken off there: off here too the next time.
    await new Promise((r) => setTimeout(r, 5));
    b.w.wear(null);
    await b.net.sync();
    expect(b.online.me.outfit.own!.id).toBeNull();
    a.online.me = b.online.me;
    await a.net.sync();
    expect(a.w.worn).toBeNull();
    expect(a.w.list).toHaveLength(1);
    q.close();
  });
  it('changes in a row end in the last one', async () => {
    const p = await NetPlayer.signUp(app.url, 'Quick'), a = device(p), ks = [skin(), skin(), skin()].map((s, i) => a.w.keep(s, `${i}`));
    for (const k of ks) a.w.wear(k.id);
    await a.net.sync();
    const { data } = await p.ask('skinOf', { id: a.online.me.outfit.own!.id });
    expect(data).toBe(ks[2].data);
    p.close();
  });
  it('a slow clock here does not bring the old one back', async () => {
    const p = await NetPlayer.signUp(app.url, 'Late'), a = device(p), one = a.w.keep(skin(), 'One'), two = a.w.keep(skin(), 'Two');
    a.w.wear(one.id);
    await a.net.sync();
    const now = Date.now;
    try { Date.now = () => now() - 3_600_000; a.w.wear(two.id); } finally { Date.now = now; }
    await a.net.sync();
    expect(a.w.worn!.name).toBe('Two');
    expect((await p.ask('skinOf', { id: a.online.me.outfit.own!.id })).data).toBe(two.data);
    p.close();
  });
  it('a server too busy to answer is asked again, by the one who wears it and the one who looks', async () => {
    const p = await NetPlayer.signUp(app.url, 'Patient'), q = await NetPlayer.signUp(app.url, 'Onlooker'), a = device(p), b = device(q), s = skin(true), told: string[] = [];
    let deaf = 3;
    for (const d of [a, b]) {
      const ask = d.online.ask;
      d.online.ask = (op, m) => (deaf-- > 0 ? Promise.reject(new NetError(deaf % 2 ? 'timeout' : 'error', 'The server did not answer in time.')) : ask(op, m));
      d.net.second = 5;
      d.net.onTrouble = (t) => told.push(t);
    }
    a.w.wear(a.w.keep(s, 'Mine').id);
    for (let i = 0; i < 100 && !a.w.worn!.net; i++) await new Promise((r) => setTimeout(r, 20));
    expect(a.w.worn!.net).toBe(a.online.me.outfit.own!.id);
    deaf = 3;
    expect(sameSkin((await b.net.get(a.online.me.outfit.own!))!, s)).toBe(true);
    expect(told).toEqual([]);
    // What nobody has any more is not asked for over and over.
    expect([a.net.news, b.net.news]).toEqual(['seen', 'plain']);
    expect(await b.net.get({ id: 'f'.repeat(32), at: 1 })).toBeNull();
    p.close(); q.close();
  });
  it('what the server has lost is sent again on logging in, and those who asked meanwhile get it after all', async () => {
    const p = await NetPlayer.signUp(app.url, 'Loser'), q = await NetPlayer.signUp(app.url, 'Seeker'), a = device(p), s = skin(true), db = (app.hub as unknown as { db: { run(q: string, ...v: unknown[]): Promise<number> } }).db;
    a.w.wear(a.w.keep(s, 'Mine').id);
    await a.net.sync();
    const { own } = a.online.me.outfit;
    expect(await db.run('DELETE FROM skins WHERE id = ?', own!.id)).toBe(1);
    // Both sides still speak of it as if it were there: that is how nobody ever saw it, and nothing was said.
    expect(a.w.worn!.net).toBe(own!.id);
    const b = device(q);
    b.net.second = 100;
    const looks = b.net.get(own!), r = await p.again(app.url), told: string[] = [];
    expect(r.me.outfit.own).toBeUndefined();
    a.online.me = r.me; a.online.ask = (op, d) => r.ask(op, d);
    a.net.onTrouble = (t) => told.push(t);
    await a.net.enter();
    expect(a.net.news).toBe('seen');
    expect(sameSkin((await looks)!, s)).toBe(true);
    // And if it goes missing without the server knowing, the page finds out by asking for it as others do.
    await db.run('DELETE FROM skins WHERE id = ?', own!.id);
    await a.net.enter();
    expect(a.net.news).toBe('seen');
    expect(sameSkin(unpackSkin((await q.ask('skinOf', { id: own!.id })).data, true)!, s)).toBe(true);
    expect(told).toEqual([]);
    r.close(); q.close();
  });
  it('one put on while the world is still loading is the one others see', async () => {
    const a = await NetPlayer.signUp(app.url, 'Hasty'), b = await NetPlayer.signUp(app.url, 'Waiter');
    const { id } = await a.ask('createServer', { name: 'Wardrobe', visibility: 'public', rules: { mode: 'creative', difficulty: 'peaceful' } });
    await b.join(id);
    const joining = a.join(id), own = (await a.ask<OwnProfile>('skin', { data: packSkin(skin()) })).outfit.own!;
    await joining;
    const seen = () => (b as unknown as { got: { t: string; player: { name: string; outfit?: { own?: { id: string } } } }[] }).got.filter((m) => m.t === 'playerAdd' && m.player.name === 'Hasty').at(-1)?.player.outfit?.own?.id;
    for (let i = 0; i < 60 && seen() !== own.id; i++) await new Promise((r) => setTimeout(r, 50));
    expect(seen()).toBe(own.id);
    a.close(); b.close();
  });
});
