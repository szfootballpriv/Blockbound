import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MemberInfo, ServerInfo } from '../../src/net/wire';
import { refusal, testApp } from './app';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>, owner: NetPlayer, ann: NetPlayer, bob: NetPlayer;
const easy = { difficulty: 'peaceful' };
beforeAll(async () => { app = await testApp(); [owner, ann, bob] = await Promise.all(['Owner_1', 'Ann_1', 'Bob_1'].map((n) => NetPlayer.signUp(app.url, n))); });
afterAll(() => app.stop());

describe('servers', () => {
  it('a private one lets in nobody without an invitation', async () => {
    const s = await owner.ask<ServerInfo>('createServer', { name: 'Hidden valley', rules: easy });
    expect(s).toMatchObject({ visibility: 'private', password: false, online: 0, capacity: 8, state: 'asleep', role: 'owner' });
    expect(await refusal(ann.ask('server', { id: s.id }))).toBe('denied');
    expect(await refusal(ann.join(s.id))).toBe('denied');
    expect((await ann.ask('servers', {})).servers.map((x: ServerInfo) => x.name)).not.toContain('Hidden valley');
    await owner.ask('invite', { id: s.id, username: 'Ann_1' }).then(() => { throw new Error('strangers cannot be invited'); }, (e) => expect(e.code).toBe('denied'));
    await ann.ask('profile', { privacy: { messages: 'everyone' } });
    await owner.ask('invite', { id: s.id, username: 'Ann_1' });
    await until(() => ann.notice('invite').length);
    await ann.join(s.id, { view: 2 });
    expect(ann.info.server).toMatchObject({ name: 'Hidden valley', role: 'member' });
    expect(await refusal(bob.join(s.id))).toBe('denied');
    // No longer a member: out, and not in again.
    await owner.ask('dismiss', { id: s.id, username: 'Ann_1' });
    await until(() => ann.notice('left').length);
    expect(await refusal(ann.join(s.id))).toBe('denied');
  }, 20_000);

  it('a password opens it, a wrong one does not, and it is asked for once', async () => {
    const s = await owner.ask<ServerInfo>('createServer', { name: 'Locked door', password: 'sesame', rules: easy });
    expect(JSON.stringify(s)).not.toContain('sesame');
    expect(await bob.ask('server', { id: s.id })).toEqual({ id: s.id, password: true, closed: true });
    expect(await refusal(bob.join(s.id))).toBe('password');
    expect(await refusal(bob.join(s.id, { password: 'Sesame' }))).toBe('password');
    await bob.join(s.id.toLowerCase(), { password: 'sesame', view: 2 });
    await bob.leave();
    await bob.join(s.id, { view: 2 });
    await bob.leave();
  }, 20_000);

  it('owners, administrators and members can do what is theirs to do', async () => {
    await owner.ask('deleteServer', { id: (await owner.ask<ServerInfo[]>('myServers')).find((x) => x.name === 'Hidden valley')!.id });
    const s = await owner.ask<ServerInfo>('createServer', { name: 'Town square', visibility: 'public', description: 'Come in', capacity: 4, rules: { mode: 'survival', ...easy } });
    await owner.join(s.id, { view: 2 }); await ann.join(s.id, { view: 2 }); await bob.join(s.id, { view: 2 });
    for (const [op, d] of [['kick', { username: 'Ann_1' }], ['ban', { username: 'Ann_1' }], ['editServer', { rules: { mode: 'creative' } }], ['stopServer', {}], ['members', {}], ['role', { username: 'Bob_1', role: 'admin' }], ['mode', { username: 'Bob_1', mode: 'creative' }], ['deleteServer', {}], ['silence', { username: 'Ann_1', minutes: 5 }], ['reports', {}]] as const) {
      expect(await refusal(bob.ask(op, { id: s.id, ...d })), op).toBe('denied');
    }
    await owner.ask('role', { id: s.id, username: 'Ann_1', role: 'admin' });
    await until(() => ann.notice('role').some((n) => n.role === 'admin'));
    await ann.ask('mode', { id: s.id, username: 'Bob_1', mode: 'creative' });
    await until(() => bob.mode === 'creative');
    await ann.ask('mode', { id: s.id, username: 'Bob_1', mode: 'survival' });
    await until(() => bob.mode === 'survival');
    expect(await refusal(ann.ask('kick', { id: s.id, username: 'Owner_1' }))).toBe('denied');
    expect(await refusal(ann.ask('role', { id: s.id, username: 'Bob_1', role: 'admin' }))).toBe('denied');
    expect(await refusal(ann.ask('editServer', { id: s.id, name: 'Mine now' }))).toBe('denied');
    expect(await refusal(ann.ask('deleteServer', { id: s.id }))).toBe('denied');
    await ann.ask('kick', { id: s.id, username: 'Bob_1', reason: 'standing about' });
    expect((await until(() => bob.notice('left')[0])).text).toContain('standing about');
    await bob.join(s.id, { view: 2 }); // kicked is not banned
    await ann.ask('ban', { id: s.id, username: 'Bob_1', minutes: 0.02, reason: 'digging' });
    await until(() => bob.notice('left').length === 2);
    expect(await refusal(bob.join(s.id))).toBe('banned');
    const ms = await owner.ask<MemberInfo[]>('members', { id: s.id });
    expect(ms.map((m) => [m.username, m.role, m.online])).toEqual(expect.arrayContaining([['Owner_1', 'owner', true], ['Ann_1', 'admin', true], ['Bob_1', 'banned', false]]));
    await wait(1300);
    await bob.join(s.id, { view: 2 }); // that ban was short
    await ann.ask('ban', { id: s.id, username: 'Bob_1' });
    await until(() => bob.notice('left').length === 3);
    expect(await refusal(bob.join(s.id))).toBe('banned');
    await ann.ask('unban', { id: s.id, username: 'Bob_1' });
    await bob.join(s.id, { view: 2 });
    await bob.leave(); await ann.leave();
  }, 30_000);

  it('settings change while people play; stopping, starting and restarting', async () => {
    const s = (await owner.ask<ServerInfo[]>('myServers')).find((x) => x.name === 'Town square')!;
    await owner.ask('editServer', { id: s.id, rules: { mode: 'creative', pvp: false }, description: 'Now for builders', capacity: 2 });
    await until(() => owner.mode === 'creative');
    const room = app.room(s.id);
    expect(room.server.pvp).toBe(false);
    await bob.join(s.id, { view: 2 });
    expect(bob.info.mode).toBe('creative');
    expect(await refusal(NetPlayer.signUp(app.url, 'Third_1').then((t) => t.join(s.id)))).toBe('full');
    await owner.ask('restartServer', { id: s.id });
    expect((await until(() => owner.notice('left').at(-1))).again).toBe(true);
    await owner.join(s.id, { view: 2 });
    await owner.ask('stopServer', { id: s.id });
    await until(() => owner.notice('left').at(-1)!.reason === 'stopped');
    expect(await refusal(bob.join(s.id))).toBe('stopped');
    expect((await bob.ask('servers', {})).servers.map((x: ServerInfo) => x.name)).not.toContain('Town square');
    await owner.ask('startServer', { id: s.id });
    await bob.join(s.id, { view: 2 });
    await bob.leave();
  }, 30_000);

  it('the browser lists what is public, with true counts, and can be searched and sorted', async () => {
    const empty = await ann.ask('servers', { query: 'no such thing anywhere' });
    expect(empty).toEqual({ servers: [], total: 0 });
    const s = await ann.ask<ServerInfo>('createServer', { name: 'Zebra farm', visibility: 'public', rules: { mode: 'creative' } });
    await bob.join(s.id, { view: 2 });
    const all = await ann.ask('servers', {});
    expect(all.servers[0]).toMatchObject({ name: 'Zebra farm', online: 1, state: 'running', owner: 'Ann_1' });
    expect(all.servers.every((x: ServerInfo) => x.visibility === 'public' && !('players' in x))).toBe(true);
    expect((await ann.ask('servers', { mode: 'arena' })).total).toBe(0);
    expect((await ann.ask('servers', { query: 'ZEBRA', sort: 'name' })).total).toBe(1);
    expect((await ann.ask('servers', { sort: 'name' })).servers.map((x: ServerInfo) => x.name)).toEqual(['Town square', 'Zebra farm']);
    await bob.leave();
    expect((await ann.ask('servers', { query: 'zebra' })).servers[0]).toMatchObject({ online: 0, state: 'asleep' });
  }, 20_000);

  it('limits: three servers, names once, worlds used by one server, and kept when it goes', async () => {
    expect(await refusal(owner.ask('createServer', { name: 'zebra FARM' }))).toBe('taken');
    await owner.ask('createServer', { name: 'Third one' });
    expect(await refusal(owner.ask('createServer', { name: 'Fourth one' }))).toBe('limit');
    const worlds = await owner.ask('worlds');
    const used = worlds.find((w: any) => w.usedBy === 'Third one');
    expect(await refusal(owner.ask('deleteWorld', { id: used.id }))).toBe('denied');
    expect(await refusal(ann.ask('deleteWorld', { id: used.id }))).toBe('missing');
    expect(await refusal(ann.ask('createServer', { name: 'Stolen', world: used.id }))).toBe('missing');
    const third = (await owner.ask<ServerInfo[]>('myServers')).find((x) => x.name === 'Third one')!;
    await owner.ask('deleteServer', { id: third.id });
    expect(await refusal(owner.ask('createServer', { name: 'Fourth one', world: used.id }))).toBe(null);
  });
});
